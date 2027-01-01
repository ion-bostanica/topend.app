import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4241), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}/step5/index.html`, KIT6 = KIT.replace('step5', 'step6');
const PAGES = 4, WIDTHS = [375, 1440, 2550], SCHEMES = ['dark', 'light'], ZONE = 'Europe/Berlin';
const TODAY = '2026-12-31', NOW = `${TODAY}T12:20:00Z`;
const PLANS = JSON.parse(fs.readFileSync(path.join(web, 'tests/fixtures/plans.json'), 'utf8'))['week-none'];
const PROPS = ['display', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'background-image', 'box-shadow', 'min-height', 'border-radius', 'text-align', 'padding-left', 'padding-right', 'padding-top', 'row-gap', 'column-gap', 'stroke', 'stroke-width', 'fill'];
// Pieces with a size of their own; the rest takes the width of its column, which the drawing of Today does not have.
const FIXED = /\.(td-check|go-auto|te-btn)\b/;

// ---------- what the app says beside the drawing ----------
// A list that waits names its day, as step 3 draws it. What an erase takes and leaves names the plans too, in the words of step 6.
const WORDS = [
  ['Erased today.', 'Erased Thu 31 Dec.'],
  ['Undo erasing: Dependency tracking', 'Undo erasing: Dependency tracking, Thu 31 Dec'],
  ['Delete now: Dependency tracking', 'Delete now: Dependency tracking, Thu 31 Dec'],
  ['goals, habits and dependency tracking stay.', 'goals, habits, dependency tracking and plans stay.'],
  ['Your weigh-ins belong to your targets and stay too.', 'Your weigh-ins belong to your targets and stay too. Your plans stay, and say that the goal or habit is no longer there.'],
  ['sleep and training stay. Your goals and habits stay too.', 'sleep, training and plans stay. Your goals and habits stay too.'],
  ['every goal and habit, and everything under', 'every goal and habit, every week and day plan with your plan rules, and everything under'],
];
// An erase of everything also says what an undo leaves out.
const ALSO = {
  'erase-all': [['discarded on this device.', 'discarded on this device. An undo does not bring them back. A meal not sent yet stays on this device until you send or discard it.']],
};

// ---------- the drawn states: the owner's steps in the app, and the parts to compare ----------
const HABITS = {kit: 'section[aria-labelledby="hb-h"]', app: '#td-part section[aria-labelledby="hb-h"]'};
const LOG = {kit: 'section[aria-labelledby="lo-h"]', app: '#td-part section[aria-labelledby="lo-h"]'};
const UNSENT = {kit: 'section[aria-labelledby="us-h"]', app: '#td-part section[aria-labelledby="us-h"]'};
const FAILED = {kit: '.s1-note:has([data-act="reload"])', app: '#td-part .s1-note:has([data-act="td-habits"])'};
const WEIGHT = {kit: '.blk:has([data-act="go"][data-to="goals"])', app: '.se-body'};
// Step 6 draws Your data anew; its drawing leaves out the line about the file and the Garmin key.
const DATA = {kit: '.blk:has(.te-btn--danger)', app: 'section[aria-labelledby="pd-h"]'};
const FILE = 'The export shows everything in readable form, what you track under Dependency tracking too. Your Garmin key is not in the export. Keep the file safe.';
const WAITING = {kit: '.blk article.te-meal', app: 'section[aria-labelledby="w-h"] article.te-meal'};
const SHEET = {kit: 'dialog .sheet', app: 'dialog .sheet', sized: true};
const PHONE = 'Phone out of the bedroom';

// What Today may know of the tracks of the drawing: Cigarettes without a unit, and Alcohol in drinks beside it.
const ONE = [{id: 't1', place: 1, takesAmount: false}], TWO = [...ONE, {id: 't2', place: 2, takesAmount: true}];
const openPrivate = page => page.locator('#td-part').getByRole('button', {name: 'Private entry', exact: true}).click();
const lose = async page => {
  await page.context().setOffline(true);
  await page.waitForSelector('.s1-off');
  await page.clock.setFixedTime(new Date(`${TODAY}T06:10:00Z`));
  await page.locator('#td-part').getByRole('button', {name: 'Log weight', exact: true}).click();
  await page.getByLabel('Weight in kg').fill('79.6');
  await page.locator('dialog').getByRole('button', {name: 'Save', exact: true}).click();
  await page.locator('#td-part #us-h').waitFor();
  await page.clock.setFixedTime(new Date(`${TODAY}T06:12:00Z`));
  await page.locator('#td-part').getByRole('button', {name: `Done today: ${PHONE}`}).click();
  await page.locator('#td-part .s1-row', {hasText: PHONE}).waitFor();
  await page.clock.setFixedTime(new Date(`${TODAY}T12:05:00Z`));
  await openPrivate(page);
  await page.locator('dialog').getByRole('button', {name: 'Save', exact: true}).click();
  await page.locator('#td-part .s1-row', {hasText: 'Private entry'}).waitFor();
};
const choose = part => async page => { await page.locator('[data-act="se-erase"]').click(); await page.locator(`#er-part-${part}`).check(); };
const second = page => page.locator('dialog .te-btn--danger').click();
const STATES = {
  today: {parts: [HABITS, LOG]},
  'today-bare': {none: true, parts: [LOG], absent: HABITS},
  'today-offline': {act: lose, parts: [UNSENT, HABITS, LOG]},
  'today-failed': {down: true, parts: [FAILED, LOG], absent: HABITS},
  'today-private': {act: openPrivate, parts: [SHEET]},
  'today-two': {places: TWO, act: openPrivate, parts: [SHEET]},
  settings: {settings: true, parts: [WEIGHT], absent: {kit: '.blk input', app: '.se-body input'}},
  'settings-data': {step: 6, drawn: 'settings', settings: true, fix: withFile, parts: [DATA]},
  'erase-goals': {settings: true, act: choose('goals'), parts: [SHEET]},
  'erase-goals-ask': {settings: true, drawn: 'erase-goals', act: choose('goals'), both: second, parts: [SHEET]},
  'erase-track': {settings: true, act: choose('dependency'), parts: [SHEET]},
  'erase-track-ask': {settings: true, drawn: 'erase-track', act: choose('dependency'), both: second, parts: [SHEET]},
  'erase-targets': {settings: true, act: choose('targets'), parts: [SHEET]},
  'erase-targets-ask': {settings: true, drawn: 'erase-targets', act: choose('targets'), both: second, parts: [SHEET]},
  'erase-all': {settings: true, act: choose('all'), parts: [SHEET]},
  waiting: {settings: true, waits: true, parts: [WAITING]},
};

// In the drawing's page: its habits and the results of its rules, in the shape of GET /api/habits/today.
async function habitsOf(zone) {
  const {S} = await import('./bits.js'), {TODAY: today, weekOf} = await import('./data.js');
  const MEASURE = {hand: 'tick'}, DAY = {y: 'held', n: 'not', '?': 'unknown', '.': 'open'};
  const HABIT = {protein: {op: 'least', amount: 120}, training: {kind: 'yoga', how: 'sessions', op: 'least', amount: 3}, bedtime: {op: 'most', amount: 690}, hand: {}};
  return {today, zone, habits: S.habits.map(h => {
    const w = weekOf(h, 4);
    return {id: h.id, text: h.m === 'hand' ? h.text : null, measure: MEASURE[h.m] || h.m, kind: null, how: null, plan: null, planName: null, op: null, amount: null, ...HABIT[h.m], way: h.total ? 'week' : 'days', days: h.total ? null : h.want, reason: null, tick: null,
      week: {from: w.from, state: w.s, count: w.k, want: w.want, left: w.left, unknown: w.dark || 0, days: w.cells.map(c => DAY[c.w])}};
  })};
}

function asBuilt(words) {
  const put = text => words.reduce((t, [from, to]) => t.replace(from, to), text);
  for (const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); walk.nextNode();) if (put(walk.currentNode.data) !== walk.currentNode.data) walk.currentNode.data = put(walk.currentNode.data);
  for (const el of document.querySelectorAll('[aria-label]')) el.setAttribute('aria-label', put(el.getAttribute('aria-label')));
  for (const el of document.querySelectorAll('.ca-seg input')) el.disabled = false;
  const last = document.querySelector('dialog .ca-seg label:last-child');
  if (!last) return;
  const plans = last.cloneNode(true), input = plans.querySelector('input');
  input.removeAttribute('name');
  input.checked = false;
  plans.querySelector('span').textContent = 'Plans and rules';
  last.before(plans);
}

function withFile(text) {
  const row = document.querySelector('.blk:has(.te-btn--danger) > .te-row'), line = row.previousElementSibling.cloneNode(true);
  line.textContent = text;
  row.before(line);
}

const PROFILE = {id: 'p1', heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 84, weightDate: '2026-10-29', zone: ZONE, savedAt: '2026-10-29T08:00:00Z'};
const CURRENT = {id: 's0', effectiveFrom: '2026-12-20', dailyLivingFactor: 1.2, hard: {plannedActivityKcal: 600, proteinGPerKg: 2, fatGPerKg: 1}, easy: {plannedActivityKcal: 300, proteinGPerKg: 1.8, fatGPerKg: 1},
  rest: {plannedActivityKcal: 0, proteinGPerKg: 1.6, fatGPerKg: 1}, week: ['hard', 'easy', 'hard', 'easy', 'rest', 'hard', 'rest'], goalPhase: 'staySteady', phaseShares: {loseFat: -0.2, getStronger: 0.1, staySteady: 0}, fastingWindows: [], edited: [], savedAt: '2026-12-20T08:00:00Z'};
const TARGET = {date: TODAY, dayType: 'easy', fast: false, kcal: 2450, proteinG: 144, carbsG: 300, fatG: 80, activityKcal: 300, activitySource: 'planned', plannedActivityKcal: 300, recordedActivityKcal: 0, dayComplete: false, weightKg: 79.9, weightDate: '2026-12-30'};
const WAITS = {id: 'w1', part: 'dependency', erasedAt: NOW, deleteAt: '2027-01-07T12:20:00Z', state: 'waiting', added: {plans: [], bodyData: false, meals: 0, days: 0, goals: [], habits: [], privateEntries: 0}};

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

// Every visible element of one part. The live region inside the sheet and the class that names the app's block have no drawing;
// the kit gives the line under the habits its gutter by itself, the app by a class.
function signature([selector, props]) {
  const box = [...document.querySelectorAll(selector)].find(el => el.getClientRects().length);
  if (!box) return null;
  return [box, ...box.querySelectorAll('*')].filter(el => el.id !== 'er-note' && el.getClientRects().length).map(el => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), attr = name => el.getAttribute(name) || '';
    return {
      name: `${el.tagName.toLowerCase()}.${[...el.classList].filter(c => !['se-body', 'te-pad'].includes(c)).sort().join('.')}`,
      text: [...el.childNodes].filter(x => x.nodeType === 3).map(x => x.data).join('').replace(/\s+/g, ' ').trim(),
      state: [attr('aria-label'), attr('aria-pressed'), attr('role'), el.disabled ? 'disabled' : '', el.matches('input[type="radio"]') ? String(el.checked) : el.matches('input') ? el.value : ''].join('|'),
      box: {width: r.width, height: r.height},
      style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p).trim()])),
    };
  });
}

async function openApp(page, how, answer) {
  const json = (route, body, status = 200) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  const answers = {me: {email: 'owner@example.com'}, 'nutrition/profile': PROFILE, 'nutrition/settings': {current: CURRENT, defaults: []}, 'nutrition/settings/history': [CURRENT], 'nutrition/targets?*': [TARGET], 'nutrition/days?*': [], 'nutrition/weigh-ins': [],
    'nutrition/ai-error': {photo: {count: 0}, typed: {count: 0}}, 'data/backup-copy': {lastCopy: NOW, late: false}, 'data/erases': how.waits ? [WAITS] : [], 'care/plans': {today: TODAY, zone: ZONE, plans: []}};
  await page.clock.setFixedTime(new Date(NOW));
  await page.route('**/api/**', route => json(route, {}, 404));
  for (const [at, body] of Object.entries(answers)) await page.route(`**/api/${at}`, route => json(route, body));
  await page.route('**/api/care/days?*', route => {
    const q = new URL(route.request().url()).searchParams, days = [];
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += 86400000) days.push({date: new Date(at).toISOString().slice(0, 10), items: [], asNeeded: []});
    return json(route, {today: TODAY, zone: ZONE, firstDay: null, next: null, days});
  });
  await page.route('**/api/habits/today', route => how.down ? json(route, {}, 503) : json(route, how.none ? {...answer, habits: []} : answer));
  await page.route('**/api/planning', route => json(route, PLANS));
  await page.route('**/api/planning/rules', route => json(route, {rules: []}));
  const places = how.none ? [] : how.places || ONE;
  await page.route('**/api/dependency/places', route => json(route, places));
  await page.goto(APP + '/');
  await page.waitForSelector('#td-part section[aria-labelledby="lo-h"]');
  if (how.settings) {
    await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'More'}).click();
    await page.getByRole('button', {name: /^Settings/}).click();
    await page.waitForSelector('.se-grid');
  } else {
    if (!how.none && !how.down) await page.waitForSelector(HABITS.app);
    if (places.length) await page.waitForSelector('#td-part [data-act="private"]');
  }
  await how.act?.(page);
}

async function shot(browser, state, width, scheme, side, answer) {
  const context = await browser.newContext({viewport: {width, height: 1600}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: ZONE});
  try {
    const page = await context.newPage(), how = STATES[state];
    page.setDefaultTimeout(15000);
    if (side === 'kit') {
      await page.goto(`${how.step === 6 ? KIT6 : KIT}#${how.drawn || state}.${scheme}`);
      await page.waitForSelector('html[data-ready="1"]');
    } else await openApp(page, how, answer);
    await how.both?.(page);
    if (side === 'kit') await page.evaluate(how.fix || asBuilt, how.fix ? FILE : [...WORDS, ...(ALSO[state] || [])]);
    for (const part of how.parts) await page.locator(part[side]).filter({visible: true}).first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await page.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().map(a => a.finished)), new Promise(ok => setTimeout(ok, 1000))]));
    if (process.env.SHOTS) await page.screenshot({path: path.join(process.env.SHOTS, `${state}-${width}-${scheme}-${side}.png`)});
    const parts = await Promise.all(how.parts.map(part => page.evaluate(signature, [part[side], PROPS])));
    return {parts, extra: how.absent ? await page.locator(how.absent[side]).filter({visible: true}).count() : 0};
  } finally {
    await context.close();
  }
}

const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k) && PX.test(a) && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

function diff(drawn, built, {sized}, where) {
  if (!drawn || !built) return [`${where}: missing (drawn ${!!drawn}, built ${!!built})`];
  const at = drawn.findIndex((k, i) => k.name !== built[i]?.name);
  if (at >= 0 || drawn.length !== built.length) return [`${where}: ${drawn.length} elements drawn, ${built.length} built, apart from #${at}: drawn ${drawn[at]?.name} "${drawn[at]?.text}", built ${built[at]?.name} "${built[at]?.text}"`];
  return drawn.flatMap((k, i) => {
    const a = built[i], out = [];
    for (const f of ['text', 'state']) if (k[f] !== a[f]) out.push(`${f} drawn="${k[f]}" built="${a[f]}"`);
    for (const p of PROPS) if (!equal(k.style[p], a.style[p])) out.push(`${p} drawn=${k.style[p]} built=${a.style[p]}`);
    if (sized || FIXED.test(k.name)) for (const p of ['width', 'height']) if (Math.abs(k.box[p] - a.box[p]) > 1) out.push(`${p} drawn=${k.box[p]} built=${a.box[p]}`);
    return out.map(text => `${where} #${i} ${k.name}: ${text}`);
  });
}

let failures = [];
let browser = null;
try {
  await Promise.all([waitFor(APP + '/index.html'), waitFor(KIT)]);
  browser = await chromium.launch({args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean)});
  const page = await browser.newPage({timezoneId: ZONE});
  await page.goto(`${KIT}#today.dark`);
  await page.waitForSelector('html[data-ready="1"]');
  const answer = await page.evaluate(habitsOf, ZONE);
  await page.close();
  const wanted = process.argv.slice(2), jobs = Object.keys(STATES).filter(s => !wanted.length || wanted.includes(s)).flatMap(state => WIDTHS.flatMap(width => SCHEMES.map(scheme => [state, width, scheme])));
  await Promise.all(Array.from({length: PAGES}, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [state, width, scheme] = job, where = `${state} @${width} ${scheme}`, how = STATES[state];
      let wrong;
      try {
        const [drawn, built] = [await shot(browser, state, width, scheme, 'kit'), await shot(browser, state, width, scheme, 'app', answer)];
        wrong = how.parts.flatMap((part, i) => diff(drawn.parts[i], built.parts[i], part, `${where} ${part.app}`));
        if (drawn.extra || built.extra) wrong.push(`${where}: ${how.absent.app} should not be there (drawn ${drawn.extra}, built ${built.extra})`);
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
