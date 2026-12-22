import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const KIT = pathToFileURL(path.join(repo, 'docs/design/2026-12-13-first-release-step1/D8-connections-settings/index.html')).href;
const PORT = Number(process.env.WEB_PORT || 4188);
const APP = `http://127.0.0.1:${PORT}`;
const WIDTHS = [375, 1440];
const SCHEMES = ['dark', 'light'];
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'min-height', 'border-radius', 'padding-left'];

// What each designed state is built from. The onboarding's body fields and the Targets section are recorded deviations (decisions 25, 31) and are not compared.
const STATES = {
  welcome: {title: '', parts: ['.ob', '.ob-mark', '.ob .display', '.ob > p:not(.display)', '.ob .te-btn--primary']},
  goal: {title: 'What are you working toward?', parts: ['.ob', '.ob-step', '.ob .title', '.ob header .te-small', '.ob .te-legend', '.ob .te-seg', '.ob .te-seg input:not(:checked) + span', '.ob .te-seg input:checked + span', '.ob .te-row .te-btn--primary', '.ob .te-row .te-btn:not(.te-btn--primary)']},
  more: {title: 'More', parts: ['.top', '.top .title', '.top p', '.te-bands', '.te-band', '.te-band b', '.te-band small']},
  settings: {title: 'Settings', parts: ['.top', '.top .te-link', '.top .title', '.blk', '.blk .heading', '.blk .te-legend', '.blk .te-seg', '.blk .te-seg input:not(:checked) + span', '.blk .te-seg input:checked + span', '.te-field > label', '.te-input--num', '.te-unit', '.set2']},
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
  const out = {};
  for (const sel of parts) {
    const el = [...document.querySelectorAll(sel)].find(seen);
    if (!el) { out[sel] = null; continue; }
    const cs = getComputedStyle(el);
    out[sel] = Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)]));
  }
  const title = document.querySelector('.ob .title, .top .title');
  return {title: title ? title.textContent.trim() : '', out};
}

const grab = (page, state) => page.evaluate(signature, [STATES[state].parts, PROPS]);

async function kitStates(browser, width, scheme) {
  const page = await browser.newPage({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce'});
  const sig = {};
  await page.goto(KIT + '#onboarding');
  await page.waitForSelector('.ob-mark');
  sig.welcome = await grab(page, 'welcome');
  await page.locator('.ob button[data-act="ob-next"]').click();
  await page.waitForSelector('.ob .ob-step');
  sig.goal = await grab(page, 'goal');
  await page.goto(KIT + '#more');
  await page.getByRole('heading', {level: 1, name: 'More'}).waitFor();
  sig.more = await grab(page, 'more');
  await page.goto(KIT + '#app-settings');
  await page.getByRole('heading', {level: 1, name: 'Settings'}).waitFor();
  sig.settings = await grab(page, 'settings');
  await page.close();
  return sig;
}

async function appStates(browser, width, scheme) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block'});
  const page = await context.newPage();
  const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  let profile = null;
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => profile ? json(route, 200, profile) : json(route, 404, {}));
  await page.route('**/api/nutrition/settings', route => json(route, 200, {current: CURRENT, defaults: ['dailyLivingFactor', 'hard', 'easy', 'rest', 'week', 'goalPhase', 'phaseShares', 'fastingWindows']}));
  await page.route('**/api/nutrition/settings/history', route => json(route, 200, [CURRENT]));
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, []));
  await page.route('**/api/nutrition/days?*', route => json(route, 200, []));
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, {photo: {count: 0}, typed: {count: 0}}));
  const sig = {};
  await page.goto(APP + '/');
  await page.waitForSelector('.ob-mark');
  await page.evaluate(() => document.fonts.ready);
  sig.welcome = await grab(page, 'welcome');
  await page.getByRole('button', {name: 'Set up'}).click();
  await page.waitForSelector('.ob .ob-step');
  sig.goal = await grab(page, 'goal');
  profile = PROFILE;
  await page.reload();
  await page.waitForSelector('.s1-app[data-state="home"] #nu-part');
  await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'More'}).click();
  await page.getByRole('heading', {level: 1, name: 'More'}).waitFor();
  sig.more = await grab(page, 'more');
  await page.getByRole('button', {name: /^Settings/}).click();
  await page.getByRole('heading', {level: 1, name: 'Settings'}).waitFor();
  await page.waitForSelector('#se-part .te-seg');
  sig.settings = await grab(page, 'settings');
  await context.close();
  return sig;
}

const PX = /^-?\d+(\.\d+)?px$/;
const same = (k, a) => k === a || (PX.test(k ?? '') && PX.test(a ?? '') && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

function diff(kit, app, state, where) {
  const out = [];
  if (kit.title !== STATES[state].title || app.title !== STATES[state].title) out.push(`${where}: title kit="${kit.title}" app="${app.title}"`);
  for (const sel of STATES[state].parts) {
    const k = kit.out[sel], a = app.out[sel];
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
