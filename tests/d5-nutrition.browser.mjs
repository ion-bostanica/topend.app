import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const DESIGN = path.join(repo, 'docs/design/2026-12-13-first-release-step1');
const D5 = pathToFileURL(path.join(DESIGN, 'D5-nutrition/index.html')).href + '#nutrition';
const D2 = pathToFileURL(path.join(DESIGN, 'D2-app-shell/index.html')).href + '#home';
const PORT = Number(process.env.WEB_PORT || 4187);
const APP = `http://127.0.0.1:${PORT}`;
const WIDTHS = [375, 1440];
const SCHEMES = ['dark', 'light'];
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'min-height', 'border-radius', 'padding-left'];

// [kit selector, app selector]. The AI error line, the averages, the fast day, Change and Delete and the unsent list are recorded deviations (decision 31) and are not compared.
const NUTRITION = [
  ['.top .title', '.top .title'],
  ['.te-week', '.te-week'],
  ['.te-day', '.te-day'],
  ['.te-day[aria-pressed="true"] span', '.te-day[aria-pressed="true"] span'],
  ['.te-level', '#n-day'],
  ['.te-level .te-top', '#n-day .te-top'],
  ['.te-level .te-layer', '#n-day .te-layer'],
  ['.te-level .te-layer b', '#n-day .te-layer b'],
  ['.te-level .te-layer i', '#n-day .te-layer i'],
  ['.te-level + .te-bands .te-band', '#n-day + .te-bands .te-band'],
  ['.te-level + .te-bands .te-band b', '#n-day + .te-bands .te-band b'],
  ['.te-level + .te-bands .te-band small', '#n-day + .te-bands .te-band small'],
  ['.te-level + .te-bands .te-band i', '#n-day + .te-bands .te-band i'],
  ['#nm-h', '#nm-h'],
  ['.te-meal__top h3', '.te-meal__top h3'],
  ['.te-meal .te-num', '.te-meal .te-num'],
  ['.te-meal p.te-small:not(.te-soft)', '.te-meal p.te-small:not(.te-soft)'],
  ['.te-meal p.te-soft', '.te-meal p.te-soft'],
];
const TABS = [
  ['.te-nav a[aria-current]', '.s1-tabs > button[aria-current]'],
  ['.te-nav a:not([aria-current])', '.s1-tabs > button:not([aria-current]):not(.tab-log)'],
  ['.te-nav .tab-log', '.s1-tabs .tab-log'],
];
const RAIL = [
  ['.s1-side .s1-nav button[aria-current]', '.s1-side .s1-nav button[aria-current]'],
  ['.s1-side .s1-nav button:not([aria-current])', '.s1-side .s1-nav button:not([aria-current])'],
];
const VARIES = {'.te-level': ['min-height'], '#n-day': ['min-height']};

const item = (name, kcal) => ({name, fdcId: 170000, quantity: 100, unit: 'g', liquid: false, kcal, macros: {proteinG: kcal / 20, carbs: {totalG: kcal / 8}, fat: {totalG: kcal / 40}}, micros: [], confidence: 0.8});
const meal = (id, date, utc, name, kcal, source = 'photo') => ({id, source, eatenAt: `${date}T${utc}:00Z`, version: 1, items: [item(name, kcal)], totals: {kcal, proteinG: kcal / 20, carbsG: kcal / 8, fatG: kcal / 40}, aiError: {kcal: -40}, changedAt: null});
const WEEK = ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'];
const MEALS = {'2026-12-22': [meal('a', '2026-12-22', '07:00', 'Oats with yogurt', 520), meal('b', '2026-12-22', '11:30', 'Chicken and rice', 780, 'typed')], '2026-12-21': [meal('c', '2026-12-21', '12:00', 'Lunch', 2300)]};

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
  return out;
}

const grab = (page, pairs, side) => page.evaluate(signature, [pairs.map(p => p[side]), PROPS]);

async function kitSide(browser, width, scheme) {
  const page = await browser.newPage({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce'});
  await page.goto(D5);
  await page.waitForSelector('.top .title');
  await page.waitForSelector('.te-week');
  await page.locator('.te-day[data-id="5"]').click();
  await page.waitForSelector('.te-day[data-id="5"][aria-pressed="true"]');
  const sig = {nutrition: await grab(page, NUTRITION, 0)};
  if (width < 900) sig.tabs = await grab(page, TABS, 0);
  if (width >= 900) {
    await page.goto(D2);
    await page.waitForSelector('.s1-app');
    await page.locator('#s1w-wide').check({force: true});
    await page.waitForSelector('.s1-side .s1-nav button[aria-current]', {state: 'visible'});
    const current = await grab(page, RAIL.slice(0, 1), 0);
    await page.selectOption('#s1-pick-r', 'later');
    await page.waitForSelector(RAIL[1][0], {state: 'visible'});
    sig.rail = {...current, ...await grab(page, RAIL.slice(1), 0)};
  }
  await page.close();
  return sig;
}

async function appSide(browser, width, scheme) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block'});
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-22T09:30:00Z'));
  const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: 'Europe/Berlin'}));
  await page.route('**/api/nutrition/days?*', route => json(route, 200, WEEK.map(date => ({date, meals: MEALS[date] || []}))));
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, WEEK.map(date => ({date, fast: false, energyKcal: 2400, proteinG: 145, carbsG: 290, fatG: 80}))));
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, {photo: {count: 5, meanKcal: -60, meanAbsKcal: 90}, typed: {count: 1, meanKcal: 20, meanAbsKcal: 20}}));
  await page.goto(APP + '/');
  await page.waitForSelector('.s1-app[data-state="home"] #n-day');
  await page.evaluate(() => document.fonts.ready);
  const sig = {nutrition: await grab(page, NUTRITION, 1)};
  if (width < 900) sig.tabs = await grab(page, TABS, 1);
  if (width >= 900) sig.rail = await grab(page, RAIL, 1);
  await context.close();
  return sig;
}

const PX = /^-?\d+(\.\d+)?px$/;
const same = (k, a) => k === a || (PX.test(k ?? '') && PX.test(a ?? '') && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

function diff(pairs, kit, app, where) {
  const out = [];
  for (const [ks, as] of pairs) {
    const k = kit[ks], a = app[as];
    if (!k || !a) { out.push(`${where} ${as}: missing (kit ${!!k}, app ${!!a})`); continue; }
    for (const p of PROPS) {
      if ((VARIES[ks] || VARIES[as] || []).includes(p)) continue;
      if (!same(k[p], a[p])) out.push(`${where} ${as}: ${p} kit=${k[p]} app=${a[p]}`);
    }
  }
  return out;
}

let failures = [];
const browser = await chromium.launch();
try {
  await waitForServer();
  for (const width of WIDTHS) for (const scheme of SCHEMES) {
    const [kit, app] = [await kitSide(browser, width, scheme), await appSide(browser, width, scheme)];
    const checks = [['nutrition', NUTRITION], ...(width < 900 ? [['tabs', TABS]] : [['rail', RAIL]])];
    for (const [name, pairs] of checks) {
      const where = `${name} @${width} ${scheme}`;
      const d = diff(pairs, kit[name], app[name], where);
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
