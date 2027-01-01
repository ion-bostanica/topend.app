import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const KIT = pathToFileURL(path.join(repo, 'docs/design/2026-12-23-laptop-layouts/D1-laptop-layouts/index.html')).href;
const PORT = Number(process.env.WEB_PORT || 4207);
const APP = `http://127.0.0.1:${PORT}`;
const WIDTHS = [375, 1440];
const PLANS = JSON.parse(fs.readFileSync(path.join(web, 'tests/fixtures/plans.json'), 'utf8'))['week-none'];
const SCHEMES = ['dark', 'light'];
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'min-height', 'border-radius', 'padding-left', 'column-gap'];
// The drawing puts its frame of 375 or 1440 px in a window with its own controls around it; at these sizes it is not scaled.
const KIT_WINDOW = {375: {width: 460, height: 1000}, 1440: {width: 1520, height: 1100}};

const same = selectors => selectors.map(s => [s, s]);
const PHONE = 375, LAPTOP = 1440;

// Per state: [drawing's selector, app's selector, only at this width]. The first visible match is read.
const STATES = {
  nutrition: [
    ...same(['.top', '.top .title', '.nu-sub', '.nu-sub .te-tag', '.nu-grid', '.te-level', '.te-level .te-top', '.te-level .te-layer', '.nu-macros .te-band', '.nu-macros .te-band b', '.nu-macros .te-band small', '.nu-macros .te-band i',
      '.nu-meals .heading', '.te-meal', '.te-meal__top h3', '.te-meal .te-num', '.te-meal .te-macros', '.te-meal .te-macros b', '.te-meal p.te-small', '.te-meal .te-link']),
    ['.te-week .te-day', '.te-week .te-day', PHONE], ['.te-week .te-day[aria-pressed="true"] span', '.te-week .te-day[aria-pressed="true"] span', PHONE],
    ['.te-topend', '.te-topend', LAPTOP], ['.te-dayrow', '.te-day', LAPTOP], ['.te-dayrow b', '.te-day:not([aria-pressed="true"]) span', LAPTOP], ['.te-dayrow[aria-pressed="true"] b', '.te-day[aria-pressed="true"] span', LAPTOP],
  ],
  capture: same(['.top .title', '.top .te-small', '.lg-grid', '.viewfinder', '.te-btn--primary.te-btn--block', '.lg-grid .te-stack .blk p', 'form .heading', 'form .te-field label', 'form .te-input', 'form .te-btn']),
  proposal: [
    ...same(['.top .title', '.top .te-small', '.lg-grid', '.te-level', '.te-top', '.te-mist em', '.te-hero > span', '.lg-sheet', '.lg-sheet > p', '.te-item', '.te-item strong', '.te-item__qty .te-input', '.te-item__foot > span', '.te-item .te-link',
      '.lg-sheet .te-field label', '.coach-form .te-input', '.coach-form .te-btn', '.te-totals', '.te-totals .is-sum dd', '.lg-sheet > .te-row .te-btn--primary', '.lg-sheet > .te-row .te-btn:not(.te-btn--primary)']),
    ['.te-layer b', '.te-layer b', LAPTOP], ['.te-layer small', '.te-layer small', LAPTOP],
  ],
  cost: [...same(['.sheet', '.sheet h2', '.sheet > p', '.sheet .te-band', '.sheet .te-band b', '.sheet .te-band small', '.sheet .te-band i', '.sheet .te-lines dt', '.sheet .te-lines dd', '.sheet h3']),
    ['.off b', '.te-off b'], ['.off .te-num', '.te-off .te-num'], ['.off > small', '.te-off > small']],
  settings: [...same(['.top .title', '.se-grid', '.se-grid .blk .heading', '.te-fold', '.te-fold > summary', '.te-fold summary b', '.te-fold summary small']),
    ['.tg', '.se-target'], ['.tg h3', '.se-target h3'], ['.tg .te-seg', '.se-target .te-seg'], ['.tg .te-seg input:checked + span', '.se-target .te-seg input:checked + span'], ['.tg .te-num', '.se-target .te-num'], ['.tg .te-macros', '.se-target .te-macros']],
};
// The layout itself: where each part of the app starts and how wide it is, against the drawing's, from the frame's left edge.
const BOXES = {
  nutrition: [['.nu-week', '.nu-week'], ['.nu-level', '.nu-level'], ['.nu-meals', '.nu-meals'], ['.nu-macros', '.nu-macros']],
  capture: [['.viewfinder', '.viewfinder'], ['form', 'form']],
  proposal: [['.te-level', '.te-level'], ['.lg-sheet', '.lg-sheet']],
  cost: [['.sheet', '.sheet']],
  settings: [['.te-fold', '.te-fold'], ['.tg', '.se-target'], ['.tg .te-seg', '.se-target .te-seg']],
};

const DAYS = ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'];
const WEEK = ['easy', 'hard', 'easy', 'easy', 'rest', 'hard', 'rest'];
const food = (name, kcal, quantity, confidence = 0.9) => ({name, fdcId: 175168, quantity, unit: 'g', kcal, macros: {proteinG: kcal / 15, carbs: {totalG: kcal / 9}, fat: {totalG: kcal / 40}}, micros: [], confidence});
const meal = (id, utc, name, kcal, off, source = 'photo') => ({id, source, eatenAt: `2026-12-23T${utc}:00Z`, items: [food(name, kcal, 100)], totals: {kcal, proteinG: kcal / 15, carbsG: kcal / 9, fatG: kcal / 40}, aiError: {kcal: off}, changedAt: null});
const MEALS = [meal('a', '06:40', 'Porridge, blueberries, yoghurt', 433, 38), meal('b', '11:48', 'Chicken, rice, broccoli', 642, -21), meal('c', '15:10', 'Apple, almonds', 268, 12, 'typed')];
const PROFILE = {heightCm: 178, birthDate: '1988-05-04', sex: 'female', weightKg: 72, weightDate: '2026-12-20', zone: 'Europe/Berlin'};
const day = (activity, protein) => ({plannedActivityKcal: activity, proteinGPerKg: protein, fatGPerKg: 0.9});
const CURRENT = {id: 's0', effectiveFrom: '2026-12-08', dailyLivingFactor: 1.3, hard: day(850, 2), easy: day(550, 1.6), rest: day(250, 1.6), week: WEEK, goalPhase: 'staySteady', phaseShares: {loseFat: -0.15, getStronger: 0.05, staySteady: 0},
  fastingWindows: [{startDay: 'SUNDAY', startTime: '20:00', hours: 36}], savedAt: '2026-12-20T17:02:00Z'};
const PROPOSAL = {id: 'p1', source: 'photo', provider: 'Anthropic', model: 'claude-haiku-4-5', durationMs: 2600, tokens: {input: 3000, output: 412}, createdAt: '2026-12-23T18:05:00Z',
  items: [food('Salmon, baked', 312, 150), food('Potatoes, boiled', 191, 220, 0.6), food('Green beans, cooked', 42, 120, 0.6)]};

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

function signature([parts, boxes, props]) {
  const first = sel => [...document.querySelectorAll(sel)].find(el => el.getClientRects().length > 0);
  const left = document.querySelector('.app').getBoundingClientRect().left;
  const style = Object.fromEntries(parts.map(sel => {
    const el = first(sel), cs = el && getComputedStyle(el);
    return [sel, el ? Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)])) : null];
  }));
  const box = Object.fromEntries(boxes.map(sel => {
    const r = first(sel)?.getBoundingClientRect();
    return [sel, r ? {left: Math.round(r.left - left), width: Math.round(r.width)} : null];
  }));
  return {style, box};
}

const pairsAt = (state, width) => STATES[state].filter(([, , only]) => !only || only === width);
const grab = (page, state, side, width) => page.evaluate(signature, [pairsAt(state, width).map(p => p[side]), BOXES[state].map(p => p[side]), PROPS]);

async function kitStates(browser, width, scheme) {
  const page = await browser.newPage({viewport: KIT_WINDOW[width], colorScheme: scheme, reducedMotion: 'reduce'});
  await page.goto(KIT);
  await page.evaluate(() => document.fonts.ready);
  const show = async (screen, state) => {
    await page.locator(`#pv [data-page="${screen}"]`).click();
    await page.locator(`#pv [data-width="${width === PHONE ? 'phone' : 'laptop'}"]`).click();
    if (state) await page.locator(`#pv [data-state="${state}"]`).click();
  };
  const sig = {};
  await show('nutrition', 'today');
  sig.nutrition = await grab(page, 'nutrition', 0, width);
  await show('log', 'capture');
  sig.capture = await grab(page, 'capture', 0, width);
  await show('log', 'check');
  sig.proposal = await grab(page, 'proposal', 0, width);
  await show('cost', 'in');
  sig.cost = await grab(page, 'cost', 0, width);
  await show('settings', 'folded');
  sig.settings = await grab(page, 'settings', 0, width);
  await page.close();
  return sig;
}

async function appStates(browser, width, scheme) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block'});
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-23T18:05:00Z'));
  const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  const span = route => {
    const q = new URL(route.request().url()).searchParams, out = [];
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += 86400000) out.push(new Date(at).toISOString().slice(0, 10));
    return out;
  };
  await page.route('**/api/me', route => json(route, 200, {email: 'alex@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, PROFILE));
  await page.route('**/api/nutrition/days?*', route => json(route, 200, span(route).map(date => ({date, meals: date === DAYS[6] ? MEALS : []}))));
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, span(route).map(date => ({date, dayType: WEEK[(new Date(date).getUTCDay() + 6) % 7], fast: false, kcal: 2450, proteinG: 115, carbsG: 352, fatG: 65, activityKcal: 300, activitySource: 'planned', plannedActivityKcal: 300, recordedActivityKcal: 0, dayComplete: false, weightKg: 72, weightDate: '2026-12-20'}))));
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, {photo: {count: 14, meanKcal: 12, meanAbsKcal: 29}, typed: {count: 4, meanKcal: 9, meanAbsKcal: 17}}));
  await page.route('**/api/nutrition/settings', route => json(route, 200, {current: CURRENT, defaults: []}));
  await page.route('**/api/nutrition/settings/history', route => json(route, 200, [CURRENT]));
  await page.route('**/api/nutrition/proposals', route => json(route, 201, PROPOSAL));
  await page.route('**/api/planning', route => json(route, 200, PLANS));
  await page.route('**/api/planning/rules', route => json(route, 200, {rules: []}));
  const sig = {};
  await page.goto(APP + '/');
  await page.waitForSelector('.s1-app[data-state="home"] #s1-h');
  await page.getByRole('button', {name: 'Nutrition', exact: true}).filter({visible: true}).click();
  await page.waitForSelector('#nu-part #n-day');
  await page.evaluate(() => document.fonts.ready);
  sig.nutrition = await grab(page, 'nutrition', 1, width);
  await page.locator('.tab-log').filter({visible: true}).click();
  await page.getByRole('heading', {level: 1, name: 'Log a meal'}).waitFor();
  sig.capture = await grab(page, 'capture', 1, width);
  await page.getByLabel('What you ate').fill('salmon, potatoes and beans');
  await page.getByRole('button', {name: 'Send typed meal'}).click();
  await page.waitForSelector('#p-level');
  sig.proposal = await grab(page, 'proposal', 1, width);
  await page.locator('[data-act="lg-cost"]').click();
  await page.waitForSelector('.te-off .te-num');
  sig.cost = await grab(page, 'cost', 1, width);
  await page.keyboard.press('Escape');
  await page.getByRole('button', {name: 'More', exact: true}).filter({visible: true}).click();
  await page.getByRole('button', {name: /^Settings/}).click();
  await page.waitForSelector('.se-target');
  // Step 6 says beside the macros where a day type comes from, which this drawing does not have; tests/d8-settings.browser.mjs compares it with the one of step 6.
  await page.addStyleTag({content: '.se-target .te-macros span:not(:has(b)) { display: none; }'});
  sig.settings = await grab(page, 'settings', 1, width);
  await context.close();
  return sig;
}

const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k ?? '') && PX.test(a ?? '') && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

// An element in a grid or a flex box answers "auto" where one in a plain block answers "0px"; neither sets a least height.
const read = (style, p) => p === 'min-height' && style[p] === 'auto' ? '0px' : style[p];

function diff(state, width, kit, app, where) {
  const out = [];
  for (const [ks, as] of pairsAt(state, width)) {
    const k = kit.style[ks], a = app.style[as];
    if (!k || !a) { out.push(`${where} ${as}: missing (drawing ${!!k}, app ${!!a})`); continue; }
    for (const p of PROPS) if (!equal(read(k, p), read(a, p))) out.push(`${where} ${as}: ${p} drawing=${k[p]} app=${a[p]}`);
  }
  for (const [ks, as] of BOXES[state]) {
    const k = kit.box[ks], a = app.box[as];
    if (!k || !a) { out.push(`${where} ${as}: no box (drawing ${!!k}, app ${!!a})`); continue; }
    for (const p of ['left', 'width']) if (Math.abs(k[p] - a[p]) > 2) out.push(`${where} ${as}: ${p} drawing=${k[p]} app=${a[p]}`);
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
      const where = `${state} @${width} ${scheme}`, d = diff(state, width, kit[state], app[state], where);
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
