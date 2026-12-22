import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const KIT = pathToFileURL(path.join(repo, 'docs/design/2026-12-13-first-release-step1/D6-log/index.html')).href + '#log-meal';
const PHOTO = path.join(web, 'tests/fixtures/meal.jpg');
const PORT = Number(process.env.WEB_PORT || 4186);
const APP = `http://127.0.0.1:${PORT}`;
const WIDTHS = [375, 1440];
const SCHEMES = ['dark', 'light'];
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'min-height', 'border-radius', 'padding-left'];

// What each designed state is built from. The wait (decision 29) and the typed meal (decision 35) are recorded deviations and are not compared.
const STATES = {
  capture: {title: 'Log a meal', parts: ['.top', '.top .title', '.top p', '.viewfinder', '.plate', '.blk .te-btn--primary.te-btn--block', '.blk > p.te-small']},
  proposal: {title: 'Check the proposal', parts: ['.top .title', '.top p', '.te-level', '.te-top', '.te-light', '.te-layer', '.te-mist', '.te-sheet--dock', '.te-sheet--dock > p.te-small', '.te-item', '.te-item strong', '.te-input--num', '.te-unit', '.te-item__foot', '.te-item__foot .te-btn--small', '.te-field > label', '.te-totals', '.te-lines dt', '.te-lines .is-sum dd', '.te-sheet--dock .te-row .te-btn--primary', '.te-sheet--dock .te-row .te-btn:not(.te-btn--primary)', '.te-sheet--dock > .te-link']},
  cost: {title: 'Working and cost', parts: ['.sheet h2', '.sheet > p', '.te-tubes', '.te-tube__glass', '.te-tube figcaption span', '.sheet .te-lines dt', '.sheet .te-lines dd']},
  saved: {title: 'Added to today', parts: ['.top .title', '.top p', '.te-level', '.te-top', '.te-meal', '.te-meal__top h3', '.te-meal .te-num', '.te-meal p.te-small', '.te-meal .te-link', '.blk .te-row .te-btn--primary']},
};
const VARIES = {'.te-level': ['min-height'], '.te-layer': []};

const ITEMS = [
  {name: 'Eggs, whole, cooked', fdcId: 173424, quantity: 100, unit: 'g', liquid: false, kcal: 155, macros: {fat: {totalG: 10.6, saturatedG: 3.3, monoG: 4.1, polyG: 1.4}, carbs: {totalG: 1.1, sugarsG: 1.1, fiberG: 0, starchG: 0}, proteinG: 12.6}, micros: [], confidence: 0.9},
  {name: 'Bread, whole-wheat, toasted', fdcId: 172688, quantity: 40, unit: 'g', liquid: false, kcal: 110, macros: {fat: {totalG: 1.5, saturatedG: 0.3, monoG: 0.3, polyG: 0.7}, carbs: {totalG: 19, sugarsG: 2, fiberG: 3, starchG: 14}, proteinG: 5}, micros: [], confidence: 0.6},
];
const PROPOSAL = {id: 'p1', source: 'photo', provider: 'Claude', model: 'claude-sonnet', durationMs: 3200, tokens: 9000, items: ITEMS, totals: {kcal: 265}, confidence: 0.8, photo: null, status: 'unconfirmed', createdAt: '2026-12-21T11:41:05Z'};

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
  const title = document.querySelector('.sheet h2') || document.querySelector('.top .title');
  return {title: title ? title.textContent.trim() : '', out};
}

const grab = (page, state) => page.evaluate(signature, [STATES[state].parts, PROPS]);

async function kitStates(browser, width, scheme) {
  const page = await browser.newPage({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce'});
  await page.goto(KIT);
  await page.waitForSelector('.top .title');
  const sig = {capture: await grab(page, 'capture')};
  await page.locator('#screen button[data-act="shoot"]').click();
  await page.getByRole('heading', {level: 1, name: 'Check the proposal'}).waitFor({timeout: 30000});
  sig.proposal = await grab(page, 'proposal');
  await page.locator('.te-sheet--dock > .te-link').click();
  await page.waitForSelector('.sheet .te-tubes');
  sig.cost = await grab(page, 'cost');
  await page.locator('#sheet-x').click();
  await page.locator('button[data-act="p-save"]').click();
  await page.getByRole('heading', {level: 1, name: 'Added to today'}).waitFor();
  sig.saved = await grab(page, 'saved');
  await page.close();
  return sig;
}

async function appStates(browser, width, scheme) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block'});
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-21T12:00:00Z'));
  const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: 'Europe/Berlin'}));
  await page.route('**/api/nutrition/days?*', route => json(route, 200, [{date: '2026-12-21', totals: {kcal: 600}, meals: [{id: 'm0', source: 'typed', eatenAt: '2026-12-21T07:30:00Z', items: [{...ITEMS[1], name: 'Porridge'}], totals: {kcal: 600}}]}]));
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, [{date: '2026-12-21', kcal: 2400}]));
  await page.route('**/api/nutrition/proposals', route => json(route, 201, PROPOSAL));
  await page.route('**/api/nutrition/meals', route => { const b = route.request().postDataJSON(); return json(route, 201, {id: 'm1', proposalId: 'p1', source: 'photo', eatenAt: b.eatenAt, version: 1, items: b.items, totals: {kcal: 265}}); });
  await page.goto(APP + '/');
  await page.waitForSelector('.s1-app[data-state="home"]');
  await page.locator('.tab-log').filter({visible: true}).click();
  await page.getByRole('heading', {level: 1, name: 'Log a meal'}).waitFor();
  await page.evaluate(() => document.fonts.ready);
  const sig = {capture: await grab(page, 'capture')};
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', {name: 'Take or choose a photo'}).click();
  await (await chooser).setFiles(PHOTO);
  await page.getByRole('heading', {level: 1, name: 'Check the proposal'}).waitFor();
  sig.proposal = await grab(page, 'proposal');
  await page.locator('.te-sheet--dock > .te-link').click();
  await page.waitForSelector('.sheet .te-tubes');
  sig.cost = await grab(page, 'cost');
  await page.locator('#sheet-x').click();
  await page.getByRole('button', {name: 'Add to today'}).click();
  await page.getByRole('heading', {level: 1, name: 'Added to today'}).waitFor();
  sig.saved = await grab(page, 'saved');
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
    for (const p of PROPS) {
      if ((VARIES[sel] || []).includes(p)) continue;
      if (!same(k[p], a[p])) out.push(`${where} ${sel}: ${p} kit=${k[p]} app=${a[p]}`);
    }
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
