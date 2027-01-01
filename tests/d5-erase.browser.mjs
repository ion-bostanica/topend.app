import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4201), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = step => `http://127.0.0.1:${KIT_PORT}/step${step}/index.html`;
const PAGES = 4;
const CLOCK = {3: '2026-12-23T12:20:00Z', 4: '2026-12-28T12:20:00Z', 6: '2027-01-07T06:20:00Z'}, ZONE = 'Europe/Berlin';
const PROPS = ['display', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'background-image', 'box-shadow', 'min-height', 'border-radius', 'text-align', 'padding-left', 'padding-top', 'row-gap', 'column-gap'];

const PROFILE = {id: 'p1', heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: ZONE, savedAt: '2026-12-20T08:00:00Z'};
const CURRENT = {id: 's0', effectiveFrom: '2026-12-20', dailyLivingFactor: 1.2, hard: {plannedActivityKcal: 600, proteinGPerKg: 2, fatGPerKg: 1}, easy: {plannedActivityKcal: 300, proteinGPerKg: 1.8, fatGPerKg: 1},
  rest: {plannedActivityKcal: 0, proteinGPerKg: 1.6, fatGPerKg: 1}, week: ['hard', 'easy', 'hard', 'easy', 'rest', 'hard', 'rest'], goalPhase: 'staySteady', phaseShares: {loseFat: -0.2, getStronger: 0.1, staySteady: 0}, fastingWindows: [], edited: [], savedAt: '2026-12-20T08:00:00Z'};
const erase = (id, part, erasedAt, more = {}) => ({id, part, erasedAt, deleteAt: new Date(Date.parse(erasedAt) + 7 * 86400000).toISOString(), state: 'waiting', added: {plans: [], bodyData: false, meals: 0, days: 0, goals: [], habits: []}, ...more});
const care = more => erase('w1', 'care', '2026-12-21T17:40:00Z', more), meals = erase('w2', 'meals', '2026-12-23T08:15:00Z');
const fetched = erase('w1', 'sleep', '2026-12-26T12:20:00Z', {added: {plans: [], bodyData: false, meals: 0, days: 3}});

// Step 5 draws Your data, the erase of targets, of goals and habits, of dependency tracking and of everything (tests/d4-today-goals.browser.mjs). It also writes
// "erases" for "removes" and has two parts more, and step 6 one more, which stays with the others, so the sheets of step 4 are compared with all of it.
function asStep6() {
  const words = document.querySelector('dialog .sheet > p'), all = document.querySelector('dialog .ca-seg label:last-child');
  words.textContent = words.textContent.replace('This removes ', 'This erases ');
  for (const p of document.querySelectorAll('dialog .sheet > p')) p.textContent = p.textContent.replace('medication and care stay.', 'medication, care and plans stay.');
  if (!all) return;
  for (const name of ['Goals and habits', 'Dependency tracking', 'Plans and rules']) {
    const own = all.cloneNode(true);
    own.querySelector('span').textContent = name;
    own.querySelector('input').removeAttribute('name');
    all.before(own);
  }
}

// A list that waits names its day, as step 3 draws it.
function withDay() {
  const row = document.querySelector('.blk article.te-meal'), words = row.querySelector('p');
  words.textContent = words.textContent.replace('Erased today.', 'Erased Thu 7 Jan.');
  for (const button of row.querySelectorAll('button')) button.setAttribute('aria-label', `${button.getAttribute('aria-label')}, Thu 7 Jan`);
}
// Step 6 leaves out what the first sheet says of entries not sent yet (R95), so the app's sheet is compared without it.
const bare = () => document.querySelector('#er-unsent')?.remove();

// ---------- the drawn states: what waits, the steps that lead there, and the parts to compare ----------
const WAITING = {kit: 'section[aria-labelledby="w-h"]', app: 'section[aria-labelledby="w-h"]'};
const SHEET = {kit: 'dialog .sheet', app: 'dialog .sheet', sized: true};
const TOAST = {kit: '.te-toast--done', app: '.te-toast--done', sized: true};
const button = (page, name) => page.locator('dialog').getByRole('button', {name, exact: true});
const choose = part => async page => { await page.locator('[data-act="se-erase"]').click(); await page.locator(`#er-part-${part}`).check(); };
const confirm = (part, name) => async page => { await choose(part)(page); await button(page, name).click(); };
const confirmCare = confirm('care', 'Erase medication and care');
const first = (page, act) => page.locator(`[data-act="${act}"][data-id="w1"]`).click();
const STATES = {
  erase: {step: 4, fix: asStep6, act: choose('sleep'), parts: [SHEET]},
  'erase-ask': {step: 4, fix: asStep6, act: confirm('sleep', 'Erase sleep and training'), parts: [SHEET]},
  'undo-ask': {step: 4, erases: [fetched], act: page => first(page, 'se-undo'), parts: [SHEET]},
  erased: {act: async page => { await confirmCare(page); await button(page, 'Erase medication and care').click(); }, parts: [TOAST, WAITING]},
  waiting: {erases: [care(), meals], parts: [WAITING]},
  'erase-now': {erases: [care(), meals], act: page => first(page, 'se-now'), parts: [SHEET]},
  'undo-ask-plans': {drawn: 'undo-ask', erases: [care({added: {plans: ['Magnesium'], bodyData: false, meals: 0, days: 0}}), meals], act: page => first(page, 'se-undo'), parts: [SHEET]},
  undone: {erases: [care(), meals], act: page => first(page, 'se-undo'), parts: [TOAST, WAITING]},
  'erase-stuck': {erases: [care({state: 'undoing'}), meals], parts: [WAITING]},
  'erase-plans': {step: 6, drawn: 'erase', bare, act: choose('plans'), parts: [SHEET]},
  'erase-plans-sure': {step: 6, drawn: 'erase-sure', act: confirm('plans', 'Erase plans and rules'), parts: [SHEET]},
  'erase-goals': {step: 6, bare, act: choose('goals'), parts: [SHEET]},
  'erase-all': {step: 6, bare, act: choose('all'), parts: [SHEET]},
  'waiting-plans': {step: 6, drawn: 'waiting', fix: withDay, erases: [erase('w1', 'plans', CLOCK[6])], parts: [{kit: '.blk article.te-meal', app: 'section[aria-labelledby="w-h"] article.te-meal'}]},
  // The set-up writes its soft text in full ink, for contrast on its glow (.ob in kit.css).
  again: {erases: [erase('w1', 'targets', '2026-12-23T08:15:00Z')], setup: true, ink: true, parts: [{kit: '.s1-note', app: '.ob .s1-note'}]},
};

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

// Every visible element of one part. The live region inside the sheet has no drawing.
function signature([selector, props]) {
  const box = [...document.querySelectorAll(selector)].find(el => el.getClientRects().length);
  if (!box) return null;
  return [box, ...box.querySelectorAll('*')].filter(el => el.id !== 'er-note' && el.getClientRects().length).map(el => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    return {
      name: `${el.tagName.toLowerCase()}.${[...el.classList].sort().join('.')}`,
      text: [...el.childNodes].filter(x => x.nodeType === 3).map(x => x.data).join('').replace(/\s+/g, ' ').trim(),
      value: el.matches('input') ? String(el.checked) : '',
      label: el.getAttribute('aria-label') || '',
      soft: el.classList.contains('te-soft'),
      box: {width: r.width, height: r.height},
      style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)])),
    };
  });
}

async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await page.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().map(a => a.finished)), new Promise(ok => setTimeout(ok, 1000))]));
}

async function openApp(page, how, data) {
  const json = (route, body, status = 200) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  const now = CLOCK[how.step || 3];
  let erases = structuredClone(how.erases || []);
  await page.clock.setFixedTime(new Date(now));
  const answers = {me: {email: 'owner@example.com'}, 'nutrition/settings': {current: CURRENT, defaults: []}, 'nutrition/settings/history': [CURRENT], 'nutrition/targets?*': [], 'nutrition/days?*': [],
    'nutrition/ai-error': {photo: {count: 0}, typed: {count: 0}}, 'data/backup-copy': {lastCopy: now, late: false}, 'care/plans': {today: now.slice(0, 10), zone: ZONE, plans: data.plans}, 'habits/today': {today: now.slice(0, 10), zone: ZONE, habits: []}, 'dependency/places': []};
  for (const [at, body] of Object.entries(answers)) await page.route(`**/api/${at}`, route => json(route, body));
  await page.route('**/api/nutrition/profile', route => how.setup ? json(route, {}, 404) : json(route, PROFILE));
  await page.route('**/api/data/erases', route => json(route, erases));
  await page.route('**/api/data/erases/*/undo', route => { erases = erases.slice(1); return json(route, {}); });
  await page.route('**/api/nutrition/data/care?*', route => {
    const made = erase('w3', 'care', now);
    erases.push(made);
    return json(route, {...made, erased: data.counts});
  });
  await page.goto(APP + '/');
  if (!how.setup) {
    await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'More'}).click();
    await page.getByRole('button', {name: /^Settings/}).click();
    await page.waitForSelector('.se-grid');
  }
  if (how.erases) await page.waitForSelector(how.setup ? '.ob .s1-note' : 'section[aria-labelledby="w-h"]');
  if (how.act) await how.act(page);
}

async function shot(browser, state, width, scheme, side, data) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: ZONE});
  try {
    const page = await context.newPage(), how = STATES[state];
    page.setDefaultTimeout(15000);
    if (side === 'kit') {
      await page.goto(`${KIT(how.step || 3)}#${how.drawn || state}.${scheme}`);
      await page.waitForSelector('html[data-ready="1"]');
    } else await openApp(page, how, data);
    for (const part of how.parts) await page.waitForSelector(part[side]);
    const change = side === 'kit' ? how.fix : how.bare;
    if (change) await page.evaluate(change);
    await settle(page);
    if (process.env.SHOTS) await page.screenshot({path: path.join(process.env.SHOTS, `${state}-${width}-${scheme}-${side}.png`)});
    return await Promise.all(how.parts.map(part => page.evaluate(signature, [part[side], PROPS])));
  } finally {
    await context.close();
  }
}

const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k) && PX.test(a) && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

function diff(drawn, built, {sized}, ink, where) {
  if (!drawn || !built) return [`${where}: missing (drawn ${!!drawn}, built ${!!built})`];
  const at = drawn.findIndex((k, i) => k.name !== built[i]?.name);
  if (at >= 0 || drawn.length !== built.length) return [`${where}: ${drawn.length} elements drawn, ${built.length} built, apart from #${at}: drawn ${drawn[at]?.name} "${drawn[at]?.text}", built ${built[at]?.name} "${built[at]?.text}"`];
  return drawn.flatMap((k, i) => {
    const a = built[i], out = [];
    for (const f of ['text', 'value', 'label']) if (k[f] !== a[f]) out.push(`${f} drawn="${k[f]}" built="${a[f]}"`);
    for (const p of PROPS) if (!(ink && k.soft && p === 'color') && !equal(k.style[p], a.style[p])) out.push(`${p} drawn=${k.style[p]} built=${a.style[p]}`);
    if (sized) for (const p of ['width', 'height']) if (Math.abs(k.box[p] - a.box[p]) > 1) out.push(`${p} drawn=${k.box[p]} built=${a.box[p]}`);
    return out.map(line => `${where} #${i} ${k.name}: ${line}`);
  });
}

let failures = [];
let browser = null;
try {
  await Promise.all([waitFor(APP + '/index.html'), waitFor(KIT(3))]);
  browser = await chromium.launch({args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean)});
  const page = await browser.newPage({timezoneId: ZONE});
  await page.goto(`${KIT(3)}#data.dark`);
  const data = await page.evaluate(async () => {
    const {PLANS, seedMarks} = await import('./data.js');
    return {plans: PLANS.map(p => ({id: p.id, kind: p.kind, name: p.name, ended: false, versions: []})), counts: {planVersions: PLANS.reduce((k, p) => k + p.versions.length, 0), careMarks: Object.keys(seedMarks('erased')).length, careUses: 2}};
  });
  await page.close();
  const wanted = process.argv.slice(2), jobs = Object.keys(STATES).filter(s => !wanted.length || wanted.includes(s)).flatMap(state => [375, 1440, 2550].flatMap(width => ['dark', 'light'].map(scheme => [state, width, scheme])));
  await Promise.all(Array.from({length: PAGES}, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [state, width, scheme] = job, where = `${state} @${width} ${scheme}`, how = STATES[state];
      let wrong;
      try {
        const [drawn, built] = [await shot(browser, state, width, scheme, 'kit'), await shot(browser, state, width, scheme, 'app', data)];
        wrong = how.parts.flatMap((part, i) => diff(drawn[i], built[i], part, how.ink, `${where} ${part.app}`));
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
