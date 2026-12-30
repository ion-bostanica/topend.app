import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4243), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}/step5/index.html`;
const PAGES = 4, WIDTHS = [375, 1440, 2550], SCHEMES = ['dark', 'light'], ZONE = 'Europe/Berlin';
const TODAY = '2026-12-31', NOW = `${TODAY}T12:20:00Z`;
const IN_60_DAYS = '2027-03-01';
const PROPS = ['display', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'background-image', 'box-shadow', 'min-height', 'border-radius', 'text-align', 'padding-left', 'padding-right', 'padding-top', 'row-gap', 'column-gap', 'opacity'];
const PART = '.nu-part', SHEET = 'dialog .sheet';

// ---------- the drawn states, reached in the app by the owner's own steps ----------
const part = page => page.locator('#go-part');
const press = (page, name) => part(page).getByRole('button', {name, exact: true}).click();
const started = page => part(page).locator('[data-start]:not([hidden])').waitFor();
const form = (name, ready = async () => {}) => async page => { await press(page, name); await part(page).locator('.go-form').waitFor(); await ready(page); };
const newGoal = form('New goal', started), newHabit = form('New habit');
const pick = (page, label, option) => part(page).getByLabel(label, {exact: true}).selectOption({label: option});
const choose = (page, name) => part(page).getByRole('radio', {name, exact: true}).check();
const filled = async page => { await newGoal(page); await part(page).getByLabel('Number to reach in kg').fill('76'); await part(page).getByLabel('By', {exact: true}).fill(IN_60_DAYS); await press(page, 'Add the goal'); };
const STATES = {
  number: {open: 'goal', part: SHEET, act: page => press(page, 'Log a number')},
  session: {open: 'habit', part: SHEET, act: page => press(page, 'Add a session')},
  'goal-new': {act: newGoal},
  'goal-new-keep': {act: async page => { await newGoal(page); await pick(page, 'What to measure', 'Sleep'); await choose(page, 'Keep a number'); await started(page); }},
  'goal-new-own': {act: async page => { await newGoal(page); await pick(page, 'What to measure', 'A number of my own'); await started(page); }},
  'goal-new-training': {act: async page => { await newGoal(page); await pick(page, 'What to measure', 'Training'); await started(page); }},
  'goal-errors': {act: async page => { await newGoal(page); await press(page, 'Add the goal'); await part(page).locator('.ca-err').first().waitFor(); }},
  'goal-change': {open: 'goal', act: form('Change', started)},
  'goal-end': {open: 'goal', part: SHEET, act: page => press(page, 'Finish or stop')},
  'goal-remove': {open: 'goal', part: SHEET, act: page => press(page, 'Remove')},
  'habit-new': {act: async page => { await newHabit(page); await part(page).getByLabel('Number in g').fill('120'); }},
  'habit-new-hand': {act: async page => { await newHabit(page); await pick(page, 'How it is checked', 'I tick it myself'); await part(page).getByLabel('What you want to do').fill('Phone out of the bedroom'); await choose(page, '6'); }},
  'habit-new-total': {act: async page => { await newHabit(page); await pick(page, 'How it is checked', 'Training'); await choose(page, 'Over the week'); await part(page).getByLabel('How many sessions').fill('3'); }},
  'habit-errors': {act: async page => { await newHabit(page); await press(page, 'Add the habit'); await part(page).locator('.ca-err').first().waitFor(); }},
  'habit-change': {open: 'habit', act: form('Change')},
  saving: {save: () => {}, act: async page => { await filled(page); await part(page).getByRole('button', {name: 'Saving'}).waitFor(); }},
  'save-failed': {save: route => route.abort(), act: async page => { await filled(page); await part(page).locator('#go-problem').waitFor(); }},
};

// In the drawing's page: its data and the results of its rules, in the shape in which the service answers them.
async function answersOf(zone) {
  const {S} = await import('./bits.js'), D = await import('./data.js'), {TODAY: today, shift, monday, judge, weeksOf, streakOf} = D;
  const MEASURE = {own: 'typed', hand: 'tick'}, STATUS = {stop: 'noSource'}, DAY = {y: 'held', n: 'not', '?': 'unknown', '.': 'open'};
  const HABIT = {protein: {op: 'least', amount: 120}, training: {kind: 'yoga', how: 'sessions', op: 'least', amount: 3}, bedtime: {op: 'most', amount: 690}, hand: {}};
  const goalOf = g => {
    const j = judge(g, S.series);
    return {id: g.id, name: g.name || null, measure: MEASURE[g.m] || g.m, kind: null, how: null, plan: null, planName: null, unit: g.unit || null, type: g.keep ? 'keep' : 'reach', from: g.from, start: g.start, target: g.target, end: g.end, ended: null,
      result: {status: STATUS[j.s] || j.s, reason: g.stop ? 'keyRefused' : null, now: j.now, line: j.line, margin: j.margin, days: g.m === 'own' ? [] : j.days, used: j.used, need: j.need, moved: j.moved, asked: j.asked}};
  };
  const habitOf = h => ({id: h.id, text: h.m === 'hand' ? h.text : null, measure: MEASURE[h.m] || h.m, kind: null, how: null, plan: null, planName: null, op: null, amount: null, ...HABIT[h.m], way: h.total ? 'week' : 'days', days: h.total ? null : h.want, made: h.first, ended: null,
    result: {streak: streakOf(h), reason: h.stop ? 'keyRefused' : null, weeks: weeksOf(h).map(w => ({from: w.from, state: w.s, count: w.k, want: w.want, left: w.left, unknown: w.dark || 0, days: w.cells.map(c => DAY[c.w])}))}});
  const goals = S.goals.map(goalOf), habits = S.habits.map(habitOf), base = {today, zone};
  const weights = Object.entries(S.series.weight).sort(([a], [b]) => b.localeCompare(a)).map(([date, kg]) => ({id: `w-${date}`, date, kg, only: false}));
  const days = Array.from({length: 14}, (_, i) => shift(today, i - 13)), used = days.filter(d => S.series.weight[d] != null);
  const one = {};
  for (const g of S.goals) {
    const series = Object.entries(S.series[g.key || g.m]).sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({date, value}));
    one[g.id] = {...base, goal: goalOf(g), series, earlier: g.was ? [{...g.was, start: 84, margin: null, changedOn: g.changed}] : [], numbers: g.m === 'own' ? series.map(p => ({id: `n-${p.date}`, ...p})).reverse() : []};
  }
  for (const h of S.habits) {
    const sessions = (h.sessions || []).filter(s => s.date >= shift(monday(today), -7)).sort((a, b) => b.date.localeCompare(a.date)).map(s => ({id: s.id, date: s.date, minutes: s.min, source: s.src, both: false}));
    one[h.id] = {...base, habit: habitOf(h), sessions, next: h.next ? {from: shift(monday(today), 7), way: 'days', op: 'least', amount: 130, days: 5} : null};
  }
  const [walk, screen] = S.ended, ended = {goals: walk ? [{...goals[0], id: 'e1', name: walk.name, ended: {date: '2026-12-12', reason: 'finished'}, result: null}] : [], habits: screen ? [{...habits.find(h => h.measure === 'tick'), id: 'e2', text: screen.name, ended: {date: '2026-12-03', reason: 'stopped'}, result: null}] : []};
  return {id: S.id, all: {...base, goals, habits, ended}, weights, now: {now: used.reduce((a, d) => a + S.series.weight[d], 0) / used.length, reason: null, days, used}, one, starts: {weight: S.goals.length ? judge(S.goals[0], S.series).now : null, sleep: 447, training: 2.5}};
}

const kit = fs.mkdtempSync(path.join(os.tmpdir(), 'topend-kit-'));
execFileSync('sh', [path.join(repo, 'docs/design/kit/build.sh'), kit], {stdio: 'ignore'});
const servers = [[PORT, web], [KIT_PORT, kit]].map(([port, cwd]) => spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {cwd, stdio: 'ignore'}));
const stop = () => { for (const s of servers) if (!s.killed) s.kill(); fs.rmSync(kit, {recursive: true, force: true}); };
process.on('exit', stop);

async function waitFor(url) {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error(`no server at ${url}`);
}

// Every visible element of the part, placed from the part's own corner.
function signature([selector, props]) {
  const box = [...document.querySelectorAll(selector)].find(el => el.getClientRects().length), at = box.getBoundingClientRect();
  return [box, ...box.querySelectorAll('*')].filter(el => el.getClientRects().length && !el.classList.contains('te-sr')).map(el => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), attr = name => el.getAttribute(name) || '';
    return {
      name: `${el.tagName.toLowerCase()}.${[...el.classList].sort().join('.')}`,
      value: el.matches('select') ? el.selectedOptions[0]?.textContent || '' : el.matches('input[type="radio"]') ? String(el.checked) : el.matches('input') ? el.value : '',
      text: [...el.childNodes].filter(x => x.nodeType === 3).map(x => x.data).join('').replace(/\s+/g, ' ').trim(),
      state: [attr('aria-label'), attr('aria-pressed'), attr('role'), attr('aria-invalid'), attr('aria-disabled'), el.disabled ? 'disabled' : ''].join('|'),
      box: {x: r.x - at.x, y: r.y - at.y, width: r.width, height: r.height},
      style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p).trim()])),
    };
  });
}

async function openApp(page, how, data) {
  const json = (route, body) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)}), last = route => new URL(route.request().url()).pathname.split('/').pop();
  await page.clock.setFixedTime(new Date(NOW));
  await page.route('**/api/**', route => route.fulfill({status: 404, contentType: 'application/json', body: '{}'}));
  await page.route('**/api/me', route => json(route, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, {zone: ZONE}));
  await page.route('**/api/nutrition/weigh-ins', route => json(route, data.weights));
  await page.route('**/api/data/erases', route => json(route, []));
  await page.route(/\/api\/(goals|habits)\/[^/]+$/, route => json(route, data.one[last(route)]));
  await page.route('**/api/goals/now?*', route => json(route, {...data.now, now: data.starts[new URL(route.request().url()).searchParams.get('measure')] ?? null}));
  await page.route('**/api/goals/choices', route => json(route, {kinds: ['yoga', 'strength_training', 'running', 'walking', 'cycling'], plans: []}));
  await page.route('**/api/goals', route => route.request().method() === 'POST' ? how.save(route) : json(route, data.all));
  await page.goto(APP + '/');
  await page.waitForSelector('.s1-app[data-state="home"] #s1-h');
  await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'Goals', exact: true}).click();
  await page.waitForSelector('#go-part .go-grid');
  if (how.open) {
    await page.locator(`#go-part [data-act="go-${how.open}"][data-id="${data.id}"]`).click();
    await page.waitForSelector('#go-part .go-two');
  }
  await how.act(page);
}

async function shot(browser, state, width, scheme, side, data) {
  const context = await browser.newContext({viewport: {width, height: 1600}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: ZONE});
  try {
    const page = await context.newPage(), how = STATES[state], part = how.part || PART;
    page.setDefaultTimeout(15000);
    let answers = null;
    if (side === 'kit') {
      await page.goto(`${KIT}#${state}.${scheme}`);
      await page.waitForSelector('html[data-ready="1"]');
      answers = await page.evaluate(answersOf, ZONE);
    } else await openApp(page, how, data);
    await page.waitForSelector(part);
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await page.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().map(a => a.finished)), new Promise(ok => setTimeout(ok, 1000))]));
    if (process.env.SHOTS) await page.screenshot({path: path.join(process.env.SHOTS, `${state}-${width}-${scheme}-${side}.png`)});
    return {parts: await page.evaluate(signature, [part, PROPS]), answers};
  } finally {
    await context.close();
  }
}

const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k) && PX.test(a) && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5) || (k !== '' && a !== '' && Number(k) === Number(a));

function diff(drawn, built, where) {
  const at = drawn.findIndex((k, i) => k.name !== built[i]?.name);
  if (at >= 0 || drawn.length !== built.length) return [`${where}: ${drawn.length} elements drawn, ${built.length} built, apart from #${at}: drawn ${drawn[at]?.name} "${drawn[at]?.text}", built ${built[at]?.name} "${built[at]?.text}"`];
  return drawn.flatMap((k, i) => {
    const a = built[i], out = [];
    for (const f of ['text', 'value', 'state']) if (k[f] !== a[f]) out.push(`${f} drawn="${k[f]}" built="${a[f]}"`);
    for (const p of PROPS) if (!equal(k.style[p], a.style[p])) out.push(`${p} drawn=${k.style[p]} built=${a.style[p]}`);
    for (const p of ['x', 'y', 'width', 'height']) if (Math.abs(k.box[p] - a.box[p]) > 1) out.push(`${p} drawn=${k.box[p]} built=${a.box[p]}`);
    return out.map(text => `${where} #${i} ${k.name}: ${text}`);
  });
}

let failures = [];
let browser = null;
try {
  await Promise.all([waitFor(APP + '/index.html'), waitFor(KIT)]);
  browser = await chromium.launch({args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean)});
  const wanted = process.argv.slice(2), jobs = Object.keys(STATES).filter(s => !wanted.length || wanted.includes(s)).flatMap(state => WIDTHS.flatMap(width => SCHEMES.map(scheme => [state, width, scheme])));
  await Promise.all(Array.from({length: PAGES}, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [state, width, scheme] = job, where = `${state} @${width} ${scheme}`;
      let wrong;
      try {
        const drawn = await shot(browser, state, width, scheme, 'kit'), built = await shot(browser, state, width, scheme, 'app', drawn.answers);
        wrong = diff(drawn.parts, built.parts, where);
      } catch (e) {
        wrong = [`${where}: ${e.message.split('\n')[0]}`];
      }
      console.log(`${wrong.length ? 'FAIL' : 'ok  '} ${where}`);
      failures = failures.concat(wrong);
    }
  }));
} finally {
  await browser?.close();
  stop();
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
