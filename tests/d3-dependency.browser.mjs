import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4251), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}/step5/index.html`;
const PAGES = 4, WIDTHS = [375, 1440, 2550], SCHEMES = ['dark', 'light'], ZONE = 'Europe/Berlin';
const NOW = '2026-12-31T12:20:00Z', MADE = '2026-12-31T12:05:00Z';
const PROPS = ['display', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'background-image', 'box-shadow', 'min-height', 'border-radius', 'text-align', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom', 'row-gap', 'column-gap', '--lv'];
const PART = '.nu-part', SHEET = 'dialog .sheet';

// ---------- the drawn states ----------
// act: the owner's steps in the app; before: what is there before the screen opens; ready: what to wait for.
const press = (page, name) => page.locator('#dp-part').getByRole('button', {name, exact: true}).click();
const inSheet = (page, name) => page.locator(SHEET).getByRole('button', {name}).first().click();
const keep = (page, refused) => page.evaluate(async ([at, no]) => {
  const pending = await import('/js/pending.js');
  const line = await pending.keep({kind: 'private', about: 'private n1', state: {at: '2026-12-31T12:05:00.000Z', amount: null}, takenAt: at, detail: {of: 't9', place: 1, name: 'Cigarettes', unit: null, use: null, zone: 'Europe/Berlin'}});
  if (no) await pending.refused(line.id, 'gone');
}, [MADE, refused]);
const offline = async page => { await keep(page, false); await page.context().setOffline(true); await page.waitForSelector('.s1-off'); };
const use = async page => press(page, 'Log a use: Alcohol');
const uses = async page => press(page, 'All uses of Alcohol');
const STATES = {
  ...Object.fromEntries(['track', 'track-first', 'track-fresh', 'track-milestone', 'track-far', 'track-many', 'reduce', 'reduce-over', 'reduce-zero', 'reduce-new', 'two'].map(s => [s, {ready: '.go-two'}])),
  'track-empty': {ready: '.te-empty'},
  'track-ended': {ready: '.te-fold', act: page => page.locator('#dp-part summary').click()},
  use: {part: SHEET, act: page => press(page, 'Log a use: Cigarettes')},
  'use-amount': {part: SHEET, act: use},
  'use-errors': {part: SHEET, act: async page => { await use(page); await inSheet(page, 'Save'); }},
  uses: {part: SHEET, act: page => press(page, 'All uses of Cigarettes')},
  'use-edit': {part: SHEET, act: async page => { await uses(page); await inSheet(page, /^Change the use of/); }},
  'uses-all': {part: SHEET, act: async page => { await uses(page); await inSheet(page, /^Show/); }},
  'track-end': {part: SHEET, act: page => press(page, 'Finish or stop Cigarettes')},
  'track-remove': {part: SHEET, act: page => press(page, 'Remove Cigarettes')},
  'track-loading': {answer: () => {}, ready: '[aria-busy="true"]'},
  'track-failed': {answer: route => route.fulfill({status: 500, contentType: 'application/json', body: '{}'}), ready: '.s1-note h2'},
  'track-offline': {before: offline, ready: '#us-h', dated: true},
  'track-refused': {before: page => keep(page, true), ready: '.go-two', dated: true},
  'track-erased': {none: true, ready: '.te-empty'},
};

// In the drawing's page: its tracks and the results of its rules, in the shape in which the service answers them.
async function answersOf(zone) {
  const {S} = await import('./bits.js'), {TODAY: today, runsOf, periodsOf, shift} = await import('./data.js'), utc = at => new Date(at).toISOString();
  const trackOf = (t, ended) => {
    const own = {id: t.id, versionId: `${t.id}-1`, kind: t.kind, name: t.name, unit: t.unit || null, from: utc(t.from), own: t.own || null, max: t.max ?? null, per: t.per || null, ended};
    if (t.kind === 'stop') { const r = runsOf(t); return {...own, since: utc(r.since), first: r.first, earlier: r.earlier.map(x => ({from: utc(x.from), to: utc(x.to), days: x.days})), longest: r.longest, next: r.next ?? null, passed: r.passed, span: r.span, clear: r.clear}; }
    const p = periodsOf(t), period = x => ({from: x.from, to: x.to, sum: x.sum});
    return {...own, now: period(p.now), past: p.past.map(x => ({...period(x), max: t.max})), late: p.late, early: p.early};
  };
  const tracks = [...S.tracks.map(t => trackOf(t, null)), ...S.endedTracks.map(t => trackOf(t, '2026-12-12T09:00:00Z'))];
  const uses = Object.fromEntries(S.tracks.map(t => [t.id, [...t.uses].sort((a, b) => b.at.localeCompare(a.at)).map(u => ({id: u.id, at: utc(u.at), amount: u.amount ?? null}))]));
  return {all: {today, zone, tracks}, uses, deleteAt: `${shift(today, 7)}T12:20:00Z`};
}

// The start state of the drawing names a kept use without its moment; the drawing's own form, and the app, name the moment.
function nameTheMoment() {
  const from = 'Cigarettes, 1 use', to = `${from}, today at 13:05`, box = document.querySelector('[aria-labelledby="us-h"]');
  for (const el of box.querySelectorAll('strong')) if (el.textContent === from) el.textContent = to;
  for (const el of box.querySelectorAll('[aria-label]')) if (el.getAttribute('aria-label').endsWith(from)) el.setAttribute('aria-label', el.getAttribute('aria-label').replace(from, to));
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
      state: [attr('aria-label'), attr('role'), attr('aria-invalid'), el.disabled ? 'disabled' : '', el.matches('input') ? el.value : ''].join('|'),
      box: {x: r.x - at.x, y: r.y - at.y, width: r.width, height: r.height},
      style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p).trim()])),
    };
  });
}

async function openApp(page, how, data) {
  const json = (route, body) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)});
  await page.clock.setFixedTime(new Date(NOW));
  await page.route('**/api/**', route => route.fulfill({status: 404, contentType: 'application/json', body: '{}'}));
  await page.route('**/api/me', route => json(route, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, {zone: ZONE}));
  await page.route('**/api/data/erases', route => json(route, how.none ? [{id: 'e1', part: 'dependency', erasedAt: NOW, deleteAt: data.deleteAt, state: 'waiting', added: {plans: [], bodyData: false, meals: 0, days: 0, goals: [], habits: []}}] : []));
  await page.route('**/api/dependency/tracks', route => how.answer ? how.answer(route) : json(route, how.none ? {...data.all, tracks: []} : data.all));
  await page.route('**/api/dependency/tracks/*/uses', route => json(route, data.uses[new URL(route.request().url()).pathname.split('/').at(-2)]));
  await page.goto(APP + '/');
  await page.waitForSelector('.s1-app[data-state="home"] #s1-h');
  await how.before?.(page);
  await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'More', exact: true}).click();
  await page.locator('.mo-grid [data-id="dependency"]').click();
  await page.waitForSelector(`#dp-part ${how.ready || '.go-two'}`);
  await how.act?.(page);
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
      if (how.dated) await page.evaluate(nameTheMoment);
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

// The drawing's clock runs, the app's stands still: a level may differ by a second's worth.
const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k) && PX.test(a) && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5) || (k !== '' && a !== '' && Math.abs(Number(k) - Number(a)) <= 0.0005);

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
