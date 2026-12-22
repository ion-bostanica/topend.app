import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const KIT = pathToFileURL(path.join(repo, 'docs/design/2026-12-13-first-release-step1/D8-connections-settings/index.html')).href;
const PORT = Number(process.env.WEB_PORT || 4189);
const APP = `http://127.0.0.1:${PORT}`;
const WIDTHS = [375, 1440];
const SCHEMES = ['dark', 'light'];
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'min-height', 'border-radius', 'padding-left'];

// The Privacy page's "Your data" block, the erase sheet and the finished job's toast. The part choice and the second confirm have no kit counterpart (R66).
const STATES = {
  data: ['.blk[aria-labelledby="pd-h"]', '#pd-h', '.blk[aria-labelledby="pd-h"] .te-small', '.blk[aria-labelledby="pd-h"] .te-btn:not(.te-btn--danger)', '.blk[aria-labelledby="pd-h"] .te-btn--danger'],
  sheet: ['.sheet', '#sheet-t', '#sheet-x', '.sheet > p:not(.te-small)', '.sheet .te-small.te-soft', '.sheet .te-btn--danger', '.sheet .te-btn--primary'],
  toast: ['.te-toast--done', '.te-toast--done strong', '.te-toast--done .te-small', '.te-toast--done .te-link'],
};

const PROFILE = {id: 'p1', heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: 'Europe/Berlin', author: 'sub-1', savedAt: '2026-12-20T08:00:00Z'};
const CURRENT = {id: 's0', effectiveFrom: '2026-12-20', dailyLivingFactor: 1.2, hard: {plannedActivityKcal: 600, proteinGPerKg: 2, fatGPerKg: 1}, easy: {plannedActivityKcal: 300, proteinGPerKg: 1.8, fatGPerKg: 1},
  rest: {plannedActivityKcal: 0, proteinGPerKg: 1.6, fatGPerKg: 1}, week: ['hard', 'easy', 'hard', 'easy', 'rest', 'hard', 'rest'], goalPhase: 'staySteady', phaseShares: {loseFat: -0.2, getStronger: 0.1, staySteady: 0}, fastingWindows: [], edited: [], author: 'sub-1', savedAt: '2026-12-20T08:00:00Z'};

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], {cwd: web, stdio: 'ignore'});
const stopServer = () => { if (!server.killed) server.kill(); };
process.on('exit', stopServer);

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(APP + '/index.html')).ok) return; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('web server did not start');
}

function signature([parts, props]) {
  const seen = el => el.getClientRects().length > 0;
  return Object.fromEntries(parts.map(sel => {
    const el = [...document.querySelectorAll(sel)].find(seen);
    const cs = el && getComputedStyle(el);
    return [sel, el ? Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)])) : null];
  }));
}

const grab = (page, state) => page.evaluate(signature, [STATES[state], PROPS]);

async function kitStates(browser, width, scheme) {
  const page = await browser.newPage({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce'});
  const sig = {};
  await page.goto(KIT + '#privacy');
  await page.getByRole('heading', {level: 1, name: 'Privacy'}).waitFor();
  sig.data = await grab(page, 'data');
  await page.locator('[data-act="erase-ask"]').click();
  await page.waitForSelector('#sheet-t');
  sig.sheet = await grab(page, 'sheet');
  await page.locator('[data-act="erase-go"]').click();
  await page.waitForSelector('.te-toast--done');
  sig.toast = await grab(page, 'toast');
  await page.close();
  return sig;
}

async function appStates(browser, width, scheme) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block'});
  const page = await context.newPage();
  const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, PROFILE));
  await page.route('**/api/nutrition/settings', route => json(route, 200, {current: CURRENT, defaults: []}));
  await page.route('**/api/nutrition/settings/history', route => json(route, 200, [CURRENT]));
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, []));
  await page.route('**/api/nutrition/days?*', route => json(route, 200, []));
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, {photo: {count: 0}, typed: {count: 0}}));
  await page.route('**/api/nutrition/data/**', route => json(route, 200, {erased: {meals: 2}}));
  const sig = {};
  await page.goto(APP + '/');
  await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'More'}).click();
  await page.getByRole('button', {name: /^Settings/}).click();
  await page.waitForSelector('#pd-h');
  await page.evaluate(() => document.fonts.ready);
  sig.data = await grab(page, 'data');
  await page.locator('[data-act="se-erase"]').click();
  await page.locator('[data-act="er-next"]').click();
  await page.waitForSelector('[data-act="er-go"]');
  sig.sheet = await grab(page, 'sheet');
  await page.locator('[data-act="er-go"]').click();
  await page.waitForSelector('.te-toast--done');
  sig.toast = await grab(page, 'toast');
  await context.close();
  return sig;
}

const PX = /^-?\d+(\.\d+)?px$/;
const same = (k, a) => k === a || (PX.test(k ?? '') && PX.test(a ?? '') && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

function diff(kit, app, state, where) {
  const out = [];
  for (const sel of STATES[state]) {
    const k = kit[sel], a = app[sel];
    if (!k || !a) { out.push(`${where} ${sel}: missing (kit ${!!k}, app ${!!a})`); continue; }
    for (const p of PROPS) if (!same(k[p], a[p])) out.push(`${where} ${sel}: ${p} kit=${k[p]} app=${a[p]}`);
  }
  return out;
}

let failures = [];
const browser = await chromium.launch();
try {
  await waitForServer();
  for (const width of WIDTHS) for (const scheme of SCHEMES) {
    const [kit, app] = [await kitStates(browser, width, scheme), await appStates(browser, width, scheme)];
    for (const state of Object.keys(STATES)) {
      const where = `${state} @${width} ${scheme}`;
      const d = diff(kit[state], app[state], state, where);
      console.log(`${d.length ? 'FAIL' : 'ok  '} ${where}`);
      failures = failures.concat(d);
    }
  }
} finally {
  await browser.close();
  stopServer();
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
