import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4193), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}/step3/index.html`;
const PAGES = 4;
const PLANS = JSON.parse(fs.readFileSync(path.join(web, 'tests/fixtures/plans.json'), 'utf8'))['week-none'];
const NOW = '2026-12-23T12:20:00Z', TODAY = '2026-12-23', YESTERDAY = '2026-12-22', SUNDAY = '2026-12-20';
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'background-image', 'box-shadow', 'min-height', 'border-radius', 'text-align', 'padding-left', 'padding-top', 'row-gap', 'column-gap', 'grid-template-columns', 'stroke', 'stroke-width', 'stroke-dasharray', 'fill', 'opacity'];

// ---------- the drawn states, reached in the app by the owner's own steps ----------
const button = (page, name) => page.locator('#td-part').getByRole('button', {name, exact: true});
const tab = (page, name) => page.getByRole('button', {name, exact: true}).filter({visible: true}).first();
const device = (page, name, ...args) => page.evaluate(([fn, given]) => import('/js/pending.js').then(p => p[fn](...given)), [name, args]);
const again = async page => { await tab(page, 'More').click(); await tab(page, 'Today').click(); };
const b12 = date => ({kind: 'mark', about: `b12 ${date} midday`, state: {state: 'done', steps: {}}, takenAt: `${date}T12:18:00Z`, detail: {planId: 'b12', versionId: 'b12-1', date, part: 'midday', name: 'Vitamin B12'}});
const keepBoth = async (page, date) => {
  await page.clock.setFixedTime(new Date(`${date}T12:18:00Z`));
  await device(page, 'keep', b12(date));
  await page.clock.setFixedTime(new Date(`${date}T12:19:00Z`));
  await device(page, 'keep', {kind: 'typed', text: 'Two eggs and toast', takenAt: `${date}T07:05:00Z`});
};
const cutOff = async page => { await page.evaluate(() => { window.name = 'off'; }); await page.clock.setFixedTime(new Date(NOW)); await page.reload(); };
const kept = page => page.waitForFunction(() => import('/js/pending.js').then(p => p.readList()).then(Boolean));

const STATES = {
  today: {},
  morning: {},
  routine: {act: page => button(page, 'Skin care').click()},
  done: {},
  earlier: {act: page => page.locator('.te-day[data-id="2026-12-20"]').click()},
  older: {act: async page => { await page.locator('#older').fill('2026-12-03'); await button(page, 'Show').click(); }, wait: '.td-ring'},
  need: {act: page => button(page, 'Log Ibuprofen').click(), wait: 'dialog'},
  'need-change': {act: page => button(page, 'Change Ibuprofen at 09:10').click(), wait: 'dialog'},
  // Opened before anything was marked, so no part is folded; the marks arrive with a reconnect.
  offline: {first: 'morning', act: async (page, data) => {
    data.seed = 'offline';
    await device(page, 'keep', b12(TODAY));
    await page.context().setOffline(true);
    await page.waitForSelector('.s1-off');
    await page.context().setOffline(false);
    await page.getByText('Done at 07:42').first().waitFor();
    await page.context().setOffline(true);
  }, wait: '.s1-off'},
  'offline-old': {day: YESTERDAY, act: async page => { await kept(page); await cutOff(page); }, wait: '.td-days'},
  'offline-none': {day: SUNDAY, act: async page => { await keepBoth(page, SUNDAY); await cutOff(page); }, wait: '.s1-note .s1-row'},
  unsent: {act: async page => { await keepBoth(page, TODAY); await page.clock.setFixedTime(new Date(NOW)); await again(page); }, wait: '.s1-note .s1-row'},
  refused: {act: async page => {
    await page.evaluate(async line => { const p = await import('/js/pending.js'), {id} = await p.keep(line); await p.sending(id); await p.refused(id, 'notDue'); },
      {kind: 'mark', about: `zinc ${YESTERDAY} bedtime`, state: {state: 'done', steps: {}}, takenAt: '2026-12-22T20:50:00Z', detail: {planId: 'zinc', versionId: 'zinc-1', date: YESTERDAY, part: 'bedtime', name: 'Zinc'}});
    await again(page);
  }, wait: '.ca-err'},
  'nothing-due': {next: {name: 'Vitamin B12', date: '2026-12-25'}},
  empty: {ready: '.te-empty'},
  loading: {read: () => {}, ready: '[aria-busy="true"]'},
  failed: {read: route => route.fulfill({status: 503, body: ''}), ready: '[data-act="td-reload"]'},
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

// The drawing's plans, marks and uses in one state as the service answers them, for every day of the drawing. Runs in the kit's page.
async function daysOf(state) {
  const {PLANS, PARTS, shift, itemsOn, seedMarks, version, doseOn, TODAY: today} = await import('./data.js');
  let plans = structuredClone(PLANS);
  if (state === 'empty') plans = [];
  if (state === 'nothing-due') {
    plans = ['b12', 'ibu'].map(id => plans.find(p => p.id === id));
    plans[0].versions[0].from = plans[0].start = shift(today, -4);
  }
  const marks = seedMarks(state), uses = [{useId: 'u1', on: today, time: '09:10'}, {useId: 'u2', on: shift(today, -4), time: '21:30'}].map(u => ({...u, id: `${u.useId}-1`, amount: 400, unit: 'mg'}));
  const stepsOf = v => v.steps.map(([id, text]) => ({id, text})), order = PARTS.map(p => p[0]);
  const markOf = (m, date) => { const l = Object.values(m.steps); return {id: `m-${date}`, state: !l.length ? m.s : l.every(x => x === l[0]) ? l[0] : 'open', steps: m.steps, madeAt: `${date}T${m.t}:00+01:00`}; };
  const days = Array.from({length: 61}, (_, i) => shift(today, i - 60)).map(date => ({
    date,
    items: itemsOn(plans, date, marks).sort((a, b) => order.indexOf(a.part) - order.indexOf(b.part)).map(it => ({
      plan: it.plan.id, versionId: `${it.plan.id}-1`, kind: it.plan.kind, name: it.name, amount: doseOn(it.v, date) ?? null, unit: it.v.unit || null, part: it.part, parts: it.v.parts.length,
      time: it.at || null, note: it.v.note || null, steps: stepsOf(it.v), mark: marks[it.key] ? markOf(marks[it.key], date) : null,
    })),
    asNeeded: plans.filter(p => version(p, date).freq === 'need' && p.start <= date).map(p => {
      const v = version(p, date), last = uses.filter(u => u.on < date).sort((a, b) => b.on.localeCompare(a.on))[0];
      return {plan: p.id, versionId: `${p.id}-1`, kind: p.kind, name: p.name, amount: doseOn(v, date), unit: v.unit, steps: [], offered: true, notOffered: null, lastUse: last ? {date: last.on, time: last.time} : null, uses: uses.filter(u => u.on === date)};
    }),
  }));
  return {days, firstDay: plans.map(p => p.start).sort()[0] || null};
}

// Every visible element of the screen and the sheet. The screen is measured from its own top, so a scroll does not count.
// Log came with step 5 and is compared in tests/d4-today-goals.browser.mjs, Today's training with step 6 and in tests/d3-day-plan.browser.mjs,
// so both leave the app's page first, each with the list that held nothing else.
function signature(props) {
  for (const id of ['lo-h', 'tt-h']) {
    const later = document.querySelector(`#td-part section[aria-labelledby="${id}"]`), list = later?.parentElement;
    later?.remove();
    if (list && !list.childElementCount) list.closest('.td-grid').remove();
  }
  const part = document.querySelector('.s1-main .nu-part'), top = part.getBoundingClientRect();
  return [part, document.querySelector('dialog')].filter(Boolean).flatMap(box => [box, ...box.querySelectorAll('*')]).filter(el => el.checkVisibility() && el.getClientRects().length).map(el => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), from = part.contains(el) ? top : {x: 0, y: 0};
    return {
      name: `${el.tagName.toLowerCase()}.${[...el.classList].sort().join('.')}`,
      text: el.children.length ? '' : el.textContent.replace(/\s+/g, ' ').trim(),
      value: el.matches('input') ? el.value : el.dataset.sum || '',
      state: ['disabled', 'open'].filter(x => el[x]).concat(['aria-pressed', 'aria-expanded', 'aria-invalid'].map(x => el.getAttribute(x) || '')).join(' ').trim(),
      label: el.getAttribute('aria-label') || '',
      box: {x: r.x - from.x, y: r.y - from.y, width: r.width, height: r.height},
      style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)])),
    };
  });
}

async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await page.evaluate(async () => { document.querySelector('.s1-main').scrollTop = 0; await Promise.race([Promise.allSettled(document.getAnimations().map(a => a.finished)), new Promise(ok => setTimeout(ok, 1000))]); });
}

async function openApp(page, state, all) {
  const how = STATES[state], today = how.day || TODAY, data = {seed: how.first || state};
  const json = (route, body) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)});
  await page.clock.setFixedTime(new Date(`${today}T12:20:00Z`));
  await page.addInitScript(() => { const real = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine').get; Object.defineProperty(Navigator.prototype, 'onLine', {configurable: true, get() { return window.name !== 'off' && real.call(this); }}); });
  await page.route('**/api/me', route => json(route, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, {zone: 'Europe/Berlin'}));
  await page.route('**/api/care/plans', route => json(route, {today, zone: 'Europe/Berlin', plans: []}));
  await page.route('**/api/planning', route => json(route, PLANS));
  await page.route('**/api/planning/rules', route => json(route, {rules: []}));
  await page.route('**/api/habits/today', route => json(route, {today, zone: 'Europe/Berlin', habits: []}));
  await page.route('**/api/care/days?*', route => {
    if (how.read) return how.read(route);
    const q = new URL(route.request().url()).searchParams, {days, firstDay} = all[data.seed];
    return json(route, {today, zone: 'Europe/Berlin', firstDay, next: how.next || {name: 'Cetirizine', date: '2026-12-24'}, days: days.filter(d => d.date >= q.get('from') && d.date <= q.get('to'))});
  });
  await page.goto(APP + '/');
  await page.waitForSelector(`#td-part ${how.ready || '.td-days'}`);
  if (how.act) await how.act(page, data);
  if (how.wait) await page.waitForSelector(how.wait);
}

async function shot(browser, state, width, scheme, side, all) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: 'Europe/Berlin'});
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    if (side === 'kit') {
      await page.goto(`${KIT}#${state}.${scheme}`);
      await page.waitForSelector('html[data-ready="1"]');
      if (state.startsWith('need')) await page.waitForSelector('dialog');
    } else await openApp(page, state, all);
    await settle(page);
    if (process.env.SHOTS) await page.screenshot({path: path.join(process.env.SHOTS, `${state}-${width}-${scheme}-${side}.png`)});
    return await page.evaluate(signature, PROPS);
  } finally {
    await context.close();
  }
}

const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k) && PX.test(a) && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);
const near = (k, a) => { const [x, y] = [k.split(' '), a.split(' ')]; return x.length === y.length && x.every((v, i) => equal(v, y[i])); };

function diff(drawn, built, where) {
  const at = drawn.findIndex((k, i) => k.name !== built[i]?.name);
  if (at >= 0 || drawn.length !== built.length) return [`${where}: ${drawn.length} elements drawn, ${built.length} built, apart from #${at}: drawn ${drawn[at]?.name} "${drawn[at]?.text}", built ${built[at]?.name} "${built[at]?.text}"`];
  return drawn.flatMap((k, i) => {
    const a = built[i], out = [];
    for (const f of ['text', 'value', 'state', 'label']) if (k[f] !== a[f]) out.push(`${f} drawn="${k[f]}" built="${a[f]}"`);
    for (const p of PROPS) if (!near(k.style[p], a.style[p])) out.push(`${p} drawn=${k.style[p]} built=${a.style[p]}`);
    for (const p of ['x', 'y', 'width', 'height']) if (Math.abs(k.box[p] - a.box[p]) > 1) out.push(`${p} drawn=${k.box[p]} built=${a.box[p]}`);
    return out.map(line => `${where} #${i} ${k.name}: ${line}`);
  });
}

let failures = [];
let browser = null;
try {
  await Promise.all([waitFor(APP + '/index.html'), waitFor(KIT)]);
  browser = await chromium.launch({args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean)});
  const page = await browser.newPage({timezoneId: 'Europe/Berlin'}), all = {};
  await page.goto(`${KIT}#today.dark`);
  for (const state of Object.keys(STATES)) all[state] = await page.evaluate(daysOf, state);
  await page.close();
  const wanted = process.argv.slice(2), jobs = Object.keys(STATES).filter(s => !wanted.length || wanted.includes(s)).flatMap(state => [375, 1440, 2550].flatMap(width => ['dark', 'light'].map(scheme => [state, width, scheme])));
  await Promise.all(Array.from({length: PAGES}, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [state, width, scheme] = job, where = `${state} @${width} ${scheme}`;
      let wrong;
      try {
        const [drawn, built] = [await shot(browser, state, width, scheme, 'kit'), await shot(browser, state, width, scheme, 'app', all)];
        wrong = diff(drawn, built, where);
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
