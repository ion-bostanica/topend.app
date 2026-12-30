import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4231), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}/step5/index.html`;
const PAGES = 4, WIDTHS = [375, 1440, 2550], SCHEMES = ['dark', 'light'], ZONE = 'Europe/Berlin';
const TODAY = '2026-12-31', NOW = `${TODAY}T12:20:00Z`, EARLIER = `${TODAY}T12:05:00Z`;
const PROPS = ['display', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'background-image', 'box-shadow', 'min-height', 'border-radius', 'text-align', 'padding-left', 'padding-right', 'padding-top', 'row-gap', 'column-gap', 'stroke', 'stroke-width', 'fill', '--lv', '--due'];
const PART = '.nu-part', SHEET = 'dialog .sheet';

// ---------- the drawn states ----------
// answers: what differs from the drawing's own data; act: the owner's steps in the app; both: a step on both sides.
const press = (page, name) => page.locator('#go-part').getByRole('button', {name, exact: true}).click();
const opened = page => page.locator('.nu-part summary').click();
const offline = async page => { await page.context().setOffline(true); await page.waitForSelector('.s1-off'); };
const logged = async page => {
  await page.clock.setFixedTime(new Date(EARLIER));
  await press(page, 'Log weight');
  await page.getByLabel('Weight in kg').fill('79.6');
  await page.locator(SHEET).getByRole('button', {name: 'Save', exact: true}).click();
  await page.locator('#go-part #us-h').waitFor();
};
const refusedTick = page => page.evaluate(async at => {
  const pending = await import('/js/pending.js');
  await pending.keep({kind: 'tick', about: 'tick h9 2026-12-30', state: {done: true}, before: null, after: null, takenAt: at, detail: {of: 'h9', name: 'Read 20 pages', day: '2026-12-30', zone: 'Europe/Berlin'}});
}, EARLIER);
const sendIt = async page => { await page.locator('#go-part').getByRole('button', {name: /^Send/}).click(); await page.locator('#go-part .ca-err').waitFor(); };
const goalAt = {open: ['goal', '.go-two']}, habitAt = {open: ['habit', '.go-two']};
const STATES = {
  goals: {}, empty: {}, ended: {}, 'ended-open': {drawn: 'ended', both: opened},
  order: {part: SHEET, act: page => press(page, 'Change the order of goals')},
  weighins: {part: SHEET, act: page => press(page, 'All weigh-ins')},
  // The start state of the drawing names the weight without its day; the drawing's own form, and the app, name the day.
  unsent: {act: async page => { await offline(page); await logged(page); }, dayed: true},
  offline: {before: offline, ready: '.go-sec', act: logged, dayed: true},
  refused: {before: refusedTick, act: sendIt},
  loading: {answer: () => {}, ready: '[aria-busy="true"]'},
  failed: {answer: route => route.fulfill({status: 500, contentType: 'application/json', body: '{}'}), ready: '.s1-note'},
  erased: {none: true, ready: '.te-empty'},
  ...Object.fromEntries(['goal', 'goal-ahead', 'goal-risk', 'goal-off', 'goal-stalled', 'goal-nodata', 'goal-keep', 'goal-own', 'goal-own-old', 'goal-reached', 'goal-notreached', 'goal-source', 'goal-changed'].map(s => [s, goalAt])),
  'goal-changed-open': {...goalAt, drawn: 'goal-changed', both: opened},
  ...Object.fromEntries(['habit', 'habit-hand', 'habit-training', 'habit-double', 'habit-nodata', 'habit-source', 'habit-changed'].map(s => [s, habitAt])),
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
  return {id: S.id, all: {...base, goals, habits, ended}, weights, now: {now: used.reduce((a, d) => a + S.series.weight[d], 0) / used.length, reason: null, days, used}, one};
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
      text: [...el.childNodes].filter(x => x.nodeType === 3).map(x => x.data).join('').replace(/\s+/g, ' ').trim(),
      state: [attr('aria-label'), attr('aria-pressed'), attr('role'), el.disabled ? 'disabled' : ''].join('|'),
      box: {x: r.x - at.x, y: r.y - at.y, width: r.width, height: r.height},
      style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p).trim()])),
    };
  });
}

function nameTheDay() {
  const from = 'Weight, 79.6 kg', to = `${from}, today`, box = document.querySelector('[aria-labelledby="us-h"]');
  for (const el of box.querySelectorAll('strong')) if (el.textContent === from) el.textContent = to;
  for (const el of box.querySelectorAll('[aria-label]')) if (el.getAttribute('aria-label').endsWith(from)) el.setAttribute('aria-label', el.getAttribute('aria-label') + ', today');
}

async function openApp(page, how, data) {
  const json = (route, body) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)});
  const all = how.none ? {...data.all, goals: [], habits: []} : data.all, last = route => new URL(route.request().url()).pathname.split('/').pop();
  await page.clock.setFixedTime(new Date(NOW));
  await page.route('**/api/**', route => route.fulfill({status: 404, contentType: 'application/json', body: '{}'}));
  await page.route('**/api/me', route => json(route, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, {zone: ZONE}));
  await page.route('**/api/nutrition/weigh-ins', route => json(route, data.weights));
  await page.route('**/api/data/erases', route => json(route, how.none ? [{id: 'e1', part: 'goals', erasedAt: NOW, deleteAt: '2027-01-07T12:20:00Z', state: 'waiting', added: {plans: [], bodyData: false, meals: 0, days: 0, goals: [], habits: []}}] : []));
  await page.route(/\/api\/(goals|habits)\/[^/]+$/, route => json(route, data.one[last(route)]));
  await page.route('**/api/goals/now?*', route => json(route, data.now));
  await page.route('**/api/goals', route => how.answer ? how.answer(route) : json(route, all));
  await page.route('**/api/habits/*/ticks', route => route.fulfill({status: 422, contentType: 'application/json', body: '{"code":"gone"}'}));
  await page.goto(APP + '/');
  await page.waitForSelector('.s1-app[data-state="home"] #s1-h');
  await how.before?.(page);
  await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'Goals', exact: true}).click();
  await page.waitForSelector(`#go-part ${how.ready || '.go-grid'}`);
  if (how.open) {
    await page.locator(`#go-part [data-act="go-${how.open[0]}"][data-id="${data.id}"]`).click();
    await page.waitForSelector(`#go-part ${how.open[1]}`);
  }
  await how.act?.(page);
}

async function shot(browser, state, width, scheme, side, data) {
  const context = await browser.newContext({viewport: {width, height: 1600}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: ZONE});
  try {
    const page = await context.newPage(), how = STATES[state], part = how.part || PART;
    page.setDefaultTimeout(15000);
    let answers = null;
    if (side === 'kit') {
      await page.goto(`${KIT}#${how.drawn || state}.${scheme}`);
      await page.waitForSelector('html[data-ready="1"]');
      answers = await page.evaluate(answersOf, ZONE);
      if (how.dayed) await page.evaluate(nameTheDay);
    } else await openApp(page, how, data);
    await how.both?.(page);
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
    for (const f of ['text', 'state']) if (k[f] !== a[f]) out.push(`${f} drawn="${k[f]}" built="${a[f]}"`);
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
