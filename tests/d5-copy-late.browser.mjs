import {createRequire} from 'node:module';
import {execFileSync, spawn} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4191);
const KIT_PORT = PORT + 1;
const WIDTHS = [375, 1440];
const SCHEMES = ['dark', 'light'];
const PROPS = ['display', 'row-gap', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'box-shadow', 'border-radius', 'padding-top', 'padding-left', 'margin-left', 'margin-right'];
const PARTS = ['.s1-note', '.s1-note h2', '.s1-note p'];
const NOW = new Date('2026-12-23T12:20:00Z');

const PROFILE = {id: 'p1', heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: 'Europe/Berlin', author: 'sub-1', savedAt: '2026-12-20T08:00:00Z'};
const CURRENT = {id: 's0', effectiveFrom: '2026-12-20', dailyLivingFactor: 1.2, hard: {plannedActivityKcal: 600, proteinGPerKg: 2, fatGPerKg: 1}, easy: {plannedActivityKcal: 300, proteinGPerKg: 1.8, fatGPerKg: 1},
  rest: {plannedActivityKcal: 0, proteinGPerKg: 1.6, fatGPerKg: 1}, week: ['hard', 'easy', 'hard', 'easy', 'rest', 'hard', 'rest'], goalPhase: 'staySteady', phaseShares: {loseFat: -0.2, getStronger: 0.1, staySteady: 0}, fastingWindows: [], edited: [], author: 'sub-1', savedAt: '2026-12-20T08:00:00Z'};

const built = mkdtempSync(path.join(os.tmpdir(), 'topend-kit-'));
execFileSync('sh', [path.join(repo, 'docs/design/kit/build.sh'), built], {stdio: 'ignore'});
const serve = (port, cwd) => spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {cwd, stdio: 'ignore'});
const servers = [serve(PORT, web), serve(KIT_PORT, built)];
const cleanUp = () => { for (const s of servers) if (!s.killed) s.kill(); rmSync(built, {recursive: true, force: true}); };
process.on('exit', cleanUp);

async function waitFor(url) {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error(`${url} did not start`);
}

function signature([parts, props]) {
  const out = {};
  for (const sel of parts) {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    out[sel] = Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)]));
  }
  const note = document.querySelector('.s1-note'), before = note.previousElementSibling;
  const n = note.getBoundingClientRect(), b = before.getBoundingClientRect();
  out.place = {under: before.querySelector('h2')?.textContent, gap: `${n.top - b.bottom}px`, inset: `${n.left - b.left}px`};
  out.words = {title: note.querySelector('h2').textContent, text: note.querySelector('p').textContent};
  return out;
}

async function read(page) {
  await page.waitForSelector('.s1-note');
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(signature, [PARTS, PROPS]);
}

async function kitNotice(browser, width, scheme) {
  const page = await browser.newPage({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', timezoneId: 'Europe/Berlin'});
  await page.goto(`http://127.0.0.1:${KIT_PORT}/step3/index.html#copy-late.${scheme}`);
  const out = await read(page);
  await page.close();
  return out;
}

async function appNotice(browser, width, scheme) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: 'Europe/Berlin'});
  const page = await context.newPage();
  await page.clock.setFixedTime(NOW);
  const answers = {'me': {email: 'owner@example.com'}, 'nutrition/profile': PROFILE, 'nutrition/settings': {current: CURRENT, defaults: []}, 'nutrition/settings/history': [CURRENT], 'nutrition/targets?*': [], 'nutrition/days?*': [],
    'nutrition/ai-error': {photo: {count: 0}, typed: {count: 0}}, 'data/backup-copy': {lastCopy: '2026-12-20T03:10:00Z', late: true}};
  for (const [at, body] of Object.entries(answers)) await page.route(`**/api/${at}`, route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)}));
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'More'}).click();
  await page.getByRole('button', {name: /^Settings/}).click();
  await page.waitForSelector('.se-grid');
  const out = await read(page);
  await context.close();
  return out;
}

const PX = /^-?\d+(\.\d+)?px$/;
const same = (k, a) => k === a || (PX.test(k ?? '') && PX.test(a ?? '') && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

const failures = [];
let browser = null;
try {
  browser = await chromium.launch();
  await waitFor(`http://127.0.0.1:${PORT}/index.html`);
  await waitFor(`http://127.0.0.1:${KIT_PORT}/step3/index.html`);
  for (const width of WIDTHS) for (const scheme of SCHEMES) {
    const where = `copy-late @${width} ${scheme}`, before = failures.length;
    const kit = await kitNotice(browser, width, scheme), app = await appNotice(browser, width, scheme);
    if (!kit || !app) failures.push(`${where}: missing (kit ${!!kit}, app ${!!app})`);
    else for (const part of Object.keys(kit)) for (const p of Object.keys(kit[part])) if (!same(kit[part][p], app[part][p])) failures.push(`${where} ${part}: ${p} kit=${kit[part][p]} app=${app[part][p]}`);
    console.log(`${failures.length > before ? 'FAIL' : 'ok  '} ${where}`);
  }
} finally {
  if (browser) await browser.close();
  cleanUp();
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
