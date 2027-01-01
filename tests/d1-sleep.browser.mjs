import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4221), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}/step4/index.html`;
const PAGES = 4;
const WIDTHS = [375, 1440, 2550];
const NOW = '2026-12-28T12:20:00Z', ZONE = 'Europe/Berlin', TODAY = '2026-12-28', YESTERDAY = '2026-12-27';
const PROPS = ['display', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'background-image', 'box-shadow', 'min-height', 'border-radius', 'text-align', 'text-decoration-line', 'padding-left', 'padding-right', 'padding-top', 'row-gap', 'column-gap', '--lv'];

// The service's own answers (checked against it by WatchDaysControllerTest), with the whole training loads the drawing invents.
const read = name => JSON.parse(fs.readFileSync(path.join(web, `tests/fixtures/${name}.json`), 'utf8'));
const {'week-none': PLANS} = read('plans');
const FIXTURE = read('sleep-days'), SYNC = read('garmin');
const GARMIN = {...SYNC.connected, lastSyncAt: '2026-12-28T06:08:00Z'}, YESTERDAY_AT = '2026-12-27T06:05:00Z';
const PLAN = {'2026-12-23': ['easy', 300], '2026-12-25': ['rest', 0], [YESTERDAY]: ['easy', 300]};
function dayList() {
  const days = structuredClone([...FIXTURE.week, ...FIXTURE.older]);
  for (const d of days) for (const a of d.activities) a.load = Math.floor(a.load);
  return Object.fromEntries(days.map(d => [d.date, d]));
}
// The rule for a day's training energy (R87), as the service answers it.
function targetOf({date, complete, activities}) {
  const [dayType, planned] = PLAN[date] || ['hard', 600], recorded = activities.reduce((k, a) => k + a.kcal, 0), counts = recorded > 0 && (complete || recorded >= planned);
  return {date, dayType, fast: false, kcal: 2400, proteinG: 140, carbsG: 240, fatG: 80, activityKcal: counts ? recorded : planned, activitySource: counts ? 'recorded' : 'planned', plannedActivityKcal: planned, recordedActivityKcal: recorded, dayComplete: complete};
}

// ---------- the drawn states: what the service answers, the steps that lead there, and the parts to compare ----------
const WHOLE = ['.nu-part'], TOAST = [...WHOLE, '.te-toast'];
const noNight = d => { Object.assign(d[TODAY], {night: null, activities: []}); };
const late = d => { Object.assign(d[YESTERDAY], {complete: false, savedAt: YESTERDAY_AT}); };
const sync = page => page.locator('#sl-part').getByRole('button', {name: 'Sync now', exact: true}).click();
const noZone = route => route.fulfill({status: 409, contentType: 'application/json', body: '{"code":"noZone"}'});
const erase = part => ({id: 'e1', part, erasedAt: NOW, deleteAt: '2027-01-04T12:20:00Z', state: 'waiting', added: {plans: [], bodyData: false, meals: 0, days: 0}});
const bar = date => page => page.locator(`.te-day[data-id="${date}"]`).click();
const older = async page => { await page.locator('#older').fill('2026-11-18'); await page.locator('#sl-older [type="submit"]').click(); };
const STATES = {
  day: {parts: WHOLE},
  'no-night': {change: d => { noNight(d); d[YESTERDAY].complete = false; }, parts: WHOLE},
  workout: {change: d => d[TODAY].activities.push({...d['2026-12-22'].activities[0], start: `${TODAY}T10:30:00Z`}), garmin: {lastSyncAt: '2026-12-28T12:02:00Z'}, parts: WHOLE},
  gaps: {change: d => { d[TODAY].hrv = null; Object.assign(d[TODAY].night, {score: null, awakeMin: 28, unmeasuredMin: 12}); }, parts: WHOLE},
  'gaps-more': {change: d => { d[TODAY].bodyBattery.atBedtime = null; d[TODAY].restingHeartRate = null; }, parts: WHOLE},
  earlier: {act: bar('2026-12-26'), shows: 'Sat 26 Dec', parts: WHOLE},
  'not-worn': {act: bar('2026-12-25'), shows: 'Fri 25 Dec', parts: WHOLE},
  incomplete: {change: d => { noNight(d); d[YESTERDAY].complete = false; }, act: bar(YESTERDAY), shows: 'Sun 27 Dec', parts: WHOLE},
  'not-fetched': {change: d => { Object.assign(d['2026-12-25'], {complete: false, savedAt: null}); }, act: bar('2026-12-25'), shows: 'Fri 25 Dec', parts: WHOLE},
  older: {act: older, shows: 'Wed 18 Nov', parts: WHOLE},
  none: {garmin: SYNC.connect, ready: '.te-empty', parts: WHOLE},
  first: {garmin: {running: true, reachedDay: '2026-08-30'}, parts: WHOLE},
  syncing: {act: sync, ready: '.sl-grid', then: '.sl-sync [aria-disabled="true"]', parts: WHOLE},
  synced: {act: sync, ends: {lastSyncAt: NOW}, then: '.te-toast', parts: TOAST},
  failed: {change: d => { noNight(d); late(d); }, garmin: {...SYNC['connected-failed'], lastSyncAt: YESTERDAY_AT}, parts: WHOLE},
  part: {change: d => { d[TODAY].activities = []; late(d); }, garmin: {...SYNC['connected-part'], lastSyncAt: YESTERDAY_AT}, parts: WHOLE},
  'part-sleep': {change: d => { noNight(d); late(d); }, garmin: {...SYNC['connected-part'], missing: ['sleep', 'hrv'], lastSyncAt: YESTERDAY_AT}, parts: WHOLE},
  limited: {garmin: {trouble: 'limited', againAt: '2026-12-28T13:05:00Z'}, parts: WHOLE},
  refused: {change: d => { noNight(d); late(d); }, garmin: {...SYNC['connected-refused'], lastDay: YESTERDAY, lastSyncAt: YESTERDAY_AT}, parts: WHOLE},
  ends: {garmin: {lastDay: '2027-01-06'}, parts: WHOLE},
  'failed-ends': {change: d => { noNight(d); late(d); }, garmin: {...SYNC['connected-failed'], lastDay: '2027-01-06', lastSyncAt: YESTERDAY_AT}, parts: WHOLE},
  ended: {garmin: {lastDay: YESTERDAY}, parts: WHOLE},
  removed: {garmin: {connected: false, lastDay: null}, parts: WHOLE},
  erased: {garmin: {stoppedBy: 'erase', hasRecords: false}, erases: [erase('sleep')], ready: '.te-empty', parts: WHOLE},
  'erased-late': {garmin: {stoppedBy: 'erase', hasRecords: false}, ready: '.te-empty', parts: WHOLE},
  'erased-all': {state: noZone, days: noZone, erases: [erase('all')], ready: '.te-empty', parts: WHOLE},
  'no-targets': {state: noZone, days: noZone, ready: '.s1-note', parts: WHOLE},
  'stopped-undone': {garmin: {stoppedBy: 'erase'}, parts: WHOLE},
  'stopped-restore': {garmin: {stoppedBy: 'restore'}, parts: WHOLE},
  loading: {days: () => {}, ready: '[aria-busy="true"]', parts: WHOLE},
  'load-failed': {days: route => route.fulfill({status: 500, body: '{}'}), ready: '.s1-note', parts: WHOLE},
  offline: {offline: true, ready: '.blk', parts: WHOLE},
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

// Every visible element of one part.
function signature([selector, props]) {
  const box = [...document.querySelectorAll(selector)].find(el => el.getClientRects().length);
  if (!box) return null;
  return [box, ...box.querySelectorAll('*')].filter(el => el.getClientRects().length).map(el => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), at = name => el.getAttribute(name) || '';
    return {
      name: `${el.tagName.toLowerCase()}.${[...el.classList].sort().join('.')}`,
      text: [...el.childNodes].filter(x => x.nodeType === 3).map(x => x.data).join('').replace(/\s+/g, ' ').trim(),
      value: el.matches('input') ? [at('type'), el.value, at('max'), el.readOnly].join(' ') : at('href'),
      state: [at('aria-label'), at('aria-disabled'), at('aria-invalid'), at('role')].join('|'),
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

// The week plan, new in step 6, stands over the parts that step 4 drew; tests/d1-week-plan.browser.mjs compares it. It is drawn anew, so it is taken out right before the page is read.
const dropWeekPlan = page => page.evaluate(() => { for (const el of document.querySelectorAll('#sl-part > .pl-sec')) el.remove(); });

async function openApp(page, state) {
  const how = STATES[state], days = dayList(), json = (route, body) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)});
  how.change?.(days);
  const span = route => {
    const q = new URL(route.request().url()).searchParams;
    return Object.values(days).filter(d => d.date >= q.get('from') && d.date <= q.get('to')).sort((a, b) => a.date.localeCompare(b.date));
  };
  await page.clock.setFixedTime(new Date(NOW));
  await page.route('**/api/**', route => route.fulfill({status: 404, contentType: 'application/json', body: '{}'}));
  await page.route('**/api/me', route => json(route, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, {zone: ZONE}));
  await page.route('**/api/nutrition/targets?*', route => json(route, span(route).map(targetOf)));
  let standing = {...GARMIN, ...how.garmin};
  await page.route('**/api/data/erases', route => json(route, how.erases || []));
  await page.route('**/api/wearable/garmin', route => how.state ? how.state(route) : json(route, standing));
  await page.route('**/api/wearable/garmin/sync', async route => {
    const running = {...standing, running: true};
    standing = how.ends ? {...standing, ...how.ends} : running;
    await route.fulfill({status: 202, contentType: 'application/json', body: JSON.stringify(running)});
  });
  await page.route('**/api/planning', route => how.state ? how.state(route) : json(route, PLANS));
  await page.route('**/api/planning/rules', route => json(route, {rules: []}));
  await page.route('**/api/wearable/days?*', route => how.days ? how.days(route) : json(route, span(route)));
  await page.goto(APP + '/');
  await page.waitForSelector('.s1-app[data-state="home"] #s1-h');
  if (how.offline) { await page.context().setOffline(true); await page.waitForSelector('.s1-off'); }
  await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'Body', exact: true}).click();
  await page.waitForSelector(`#sl-part > :not(.pl-sec)${how.ready ? `:is(${how.ready}, :has(${how.ready}))` : '.sl-grid'}`);
  await page.waitForSelector('#sl-part > .pl-sec [aria-busy]', {state: 'detached'});
  if (how.act) await how.act(page);
  if (how.shows) await page.locator('#sl-part .nu-sub', {hasText: how.shows}).waitFor();
  if (how.then) await page.waitForSelector(how.then);
}

async function shot(browser, state, width, scheme, side) {
  const context = await browser.newContext({viewport: {width, height: 1600}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: ZONE});
  try {
    const page = await context.newPage(), {parts} = STATES[state];
    page.setDefaultTimeout(15000);
    if (side === 'kit') {
      await page.goto(`${KIT}#${state}.${scheme}`);
      await page.waitForSelector('html[data-ready="1"]');
    } else await openApp(page, state);
    for (const part of parts) await page.waitForSelector(part);
    await settle(page);
    if (side === 'app') await dropWeekPlan(page);
    if (process.env.SHOTS) {
      await page.screenshot({path: path.join(process.env.SHOTS, `${state}-${width}-${scheme}-${side}.png`)});
    }
    return await Promise.all(parts.map(part => page.evaluate(signature, [part, PROPS])));
  } finally {
    await context.close();
  }
}

const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k) && PX.test(a) && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

// Step 5 (docs/design/kit/step5, state body) changes the name of the tab and nothing else on it.
const renamed = k => k.name === 'h1.title' && k.text === 'Sleep and training' ? {...k, text: 'Body'} : k;

function diff(given, built, where) {
  const drawn = given?.map(renamed);
  if (!drawn || !built) return [`${where}: missing (drawn ${!!drawn}, built ${!!built})`];
  const at = drawn.findIndex((k, i) => k.name !== built[i]?.name);
  if (at >= 0 || drawn.length !== built.length) return [`${where}: ${drawn.length} elements drawn, ${built.length} built, apart from #${at}: drawn ${drawn[at]?.name} "${drawn[at]?.text}", built ${built[at]?.name} "${built[at]?.text}"`];
  return drawn.flatMap((k, i) => {
    const a = built[i], out = [];
    for (const f of ['text', 'value', 'state']) if (k[f] !== a[f]) out.push(`${f} drawn="${k[f]}" built="${a[f]}"`);
    for (const p of PROPS) if (!equal(k.style[p], a.style[p])) out.push(`${p} drawn=${k.style[p]} built=${a.style[p]}`);
    for (const p of ['width', 'height']) if (Math.abs(k.box[p] - a.box[p]) > 1) out.push(`${p} drawn=${k.box[p]} built=${a.box[p]}`);
    return out.map(text => `${where} #${i} ${k.name}: ${text}`);
  });
}

let failures = [];
let browser = null;
try {
  await Promise.all([waitFor(APP + '/index.html'), waitFor(KIT)]);
  browser = await chromium.launch({args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean)});
  const wanted = process.argv.slice(2), jobs = Object.keys(STATES).filter(s => !wanted.length || wanted.includes(s)).flatMap(state => WIDTHS.flatMap(width => ['dark', 'light'].map(scheme => [state, width, scheme])));
  await Promise.all(Array.from({length: PAGES}, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [state, width, scheme] = job, where = `${state} @${width} ${scheme}`;
      let wrong;
      try {
        const [drawn, built] = [await shot(browser, state, width, scheme, 'kit'), await shot(browser, state, width, scheme, 'app')];
        wrong = STATES[state].parts.flatMap((part, i) => diff(drawn[i], built[i], `${where} ${part}`));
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
