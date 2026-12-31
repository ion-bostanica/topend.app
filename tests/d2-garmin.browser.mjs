import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4211), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}/step4/index.html`;
const PAGES = 4;
const NOW = '2026-12-28T12:20:00Z', ZONE = 'Europe/Berlin', PHONE = 375;
const PROPS = ['display', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'background-image', 'box-shadow', 'min-height', 'border-radius', 'text-align', 'text-decoration-line', 'padding-left', 'padding-top', 'row-gap', 'column-gap'];

const PROFILE = {id: 'p1', heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: ZONE, savedAt: '2026-12-20T08:00:00Z'};
const day = {plannedActivityKcal: 300, proteinGPerKg: 1.8, fatGPerKg: 1};
const CURRENT = {id: 's0', effectiveFrom: '2026-12-20', dailyLivingFactor: 1.2, hard: day, easy: day, rest: day, week: Array(7).fill('easy'), goalPhase: 'staySteady', phaseShares: {loseFat: -0.2, getStronger: 0.1, staySteady: 0}, fastingWindows: [], edited: [], savedAt: '2026-12-20T08:00:00Z'};
// The service's own answers (checked against it by GarminControllerTest), with the days and times the drawing invents.
const ANSWERS = JSON.parse(fs.readFileSync(path.join(web, 'tests/fixtures/garmin.json'), 'utf8'));
const TODAY = {lastDay: '2027-12-04', lastSyncAt: '2026-12-28T06:08:00Z'}, YESTERDAY = {...TODAY, lastSyncAt: '2026-12-27T06:05:00Z'};

// ---------- the drawn states: what the service answers, the steps that lead there, and the parts to compare ----------
const BLOCK = {kit: 'section[aria-labelledby="ga-h"]', app: '#se-garmin section[aria-labelledby="ga-h"]'};
const NOTE = {kit: '.nu-part > .s1-note', app: '#se-garmin > .s1-note'};
const SHEET = {kit: 'dialog .sheet', app: 'dialog .sheet', sized: true};
const press = name => page => page.locator('#se-garmin').getByRole('button', {name, exact: true}).click();
const connect = async page => {
  await page.locator('#g-key').fill('example-key');
  await page.locator('#g-end').fill('2027-12-28');
  await press('Connect Garmin')(page);
};
const STATES = {
  connect: {parts: [BLOCK]},
  'connect-errors': {act: press('Connect Garmin'), ready: '#g-end-e', parts: [BLOCK]},
  checking: {act: connect, ready: '#g-go[aria-disabled]', parts: [BLOCK]},
  'connect-refused': {act: connect, key: [422, 'refused'], ready: '#g-key-e', parts: [BLOCK]},
  'connect-down': {act: connect, key: [503, 'unreachable'], ready: '#se-garmin form .s1-note', parts: [BLOCK]},
  connected: {change: TODAY, parts: [BLOCK]},
  'connected-first': {change: {...TODAY, reachedDay: '2026-08-30'}, parts: [BLOCK]},
  'connected-failed': {change: YESTERDAY, parts: [BLOCK]},
  'connected-part': {change: YESTERDAY, parts: [BLOCK]},
  'connected-limited': {change: TODAY, parts: [BLOCK]},
  'connected-ends': {change: {...TODAY, lastDay: '2027-01-06'}, parts: [NOTE, BLOCK]},
  'connected-refused': {change: {...YESTERDAY, lastDay: '2026-12-27'}, parts: [NOTE, BLOCK]},
  stopped: {change: TODAY, parts: [BLOCK]},
  'connected-restored': {answer: 'connected', change: {...TODAY, stoppedBy: 'restore'}, parts: [BLOCK]},
  'new-key': {answer: 'connected', change: TODAY, act: press('Enter a new key'), parts: [SHEET]},
  'first-day': {answer: 'connected', change: TODAY, act: press('Set an earlier first day'), parts: [SHEET]},
  'remove-key': {answer: 'connected', change: TODAY, act: press('Remove the key'), parts: [SHEET]},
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

async function openApp(page, state) {
  const how = STATES[state], json = (route, body, status = 200) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  await page.clock.setFixedTime(new Date(NOW));
  const answers = {me: {email: 'owner@example.com'}, 'nutrition/profile': PROFILE, 'nutrition/settings': {current: CURRENT, defaults: []}, 'nutrition/settings/history': [CURRENT], 'nutrition/targets?*': [], 'nutrition/days?*': [],
    'nutrition/ai-error': {photo: {count: 0}, typed: {count: 0}}, 'data/backup-copy': {lastCopy: NOW, late: false}, 'data/erases': [], 'care/plans': {today: '2026-12-28', zone: ZONE, plans: []},
    'wearable/garmin': {...(ANSWERS[how.answer || state] || ANSWERS.connect), ...how.change}};
  for (const [at, body] of Object.entries(answers)) await page.route(`**/api/${at}`, route => json(route, body));
  await page.route('**/api/wearable/garmin/key', route => how.key ? json(route, {code: how.key[1]}, how.key[0]) : undefined);
  await page.goto(APP + '/');
  await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'More'}).click();
  await page.getByRole('button', {name: /^Settings/}).click();
  await page.waitForSelector('#se-garmin .te-row');
  if (how.act) await how.act(page);
  if (how.ready) await page.waitForSelector(how.ready);
}

async function shot(browser, state, width, scheme, side) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: ZONE});
  try {
    const page = await context.newPage(), {parts} = STATES[state];
    page.setDefaultTimeout(15000);
    if (side === 'kit') {
      await page.goto(`${KIT}#${state}.${scheme}`);
      await page.waitForSelector('html[data-ready="1"]');
    } else await openApp(page, state);
    for (const part of parts) await page.waitForSelector(part[side]);
    await settle(page);
    if (process.env.SHOTS) {
      await page.locator(parts[0][side]).first().scrollIntoViewIfNeeded();
      await page.screenshot({path: path.join(process.env.SHOTS, `${state}-${width}-${scheme}-${side}.png`)});
    }
    return await Promise.all(parts.map(part => page.evaluate(signature, [part[side], PROPS])));
  } finally {
    await context.close();
  }
}

// Step 5 renamed the tab Sleep & training to Body after this was drawn; only that one sentence reads differently.
const RENAMED = new Map([['As Garmin shows it. TopEnd reminds you in Settings and on Sleep & training.', 'As Garmin shows it. TopEnd reminds you in Settings and under Body.']]);
const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k) && PX.test(a) && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

function diff(drawn, built, sized, where) {
  if (!drawn || !built) return [`${where}: missing (drawn ${!!drawn}, built ${!!built})`];
  const at = drawn.findIndex((k, i) => k.name !== built[i]?.name);
  if (at >= 0 || drawn.length !== built.length) return [`${where}: ${drawn.length} elements drawn, ${built.length} built, apart from #${at}: drawn ${drawn[at]?.name} "${drawn[at]?.text}", built ${built[at]?.name} "${built[at]?.text}"`];
  return drawn.flatMap((k, i) => {
    const a = built[i], out = [];
    const words = {...k, text: RENAMED.get(k.text) ?? k.text};
    for (const f of ['text', 'value', 'state']) if (words[f] !== a[f]) out.push(`${f} drawn="${words[f]}" built="${a[f]}"`);
    for (const p of PROPS) if (!equal(k.style[p], a.style[p])) out.push(`${p} drawn=${k.style[p]} built=${a.style[p]}`);
    if (sized) for (const p of ['width', 'height']) if (Math.abs(k.box[p] - a.box[p]) > 1) out.push(`${p} drawn=${k.box[p]} built=${a.box[p]}`);
    return out.map(text => `${where} #${i} ${k.name}: ${text}`);
  });
}

let failures = [];
let browser = null;
try {
  await Promise.all([waitFor(APP + '/index.html'), waitFor(KIT)]);
  browser = await chromium.launch({args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean)});
  const wanted = process.argv.slice(2), jobs = Object.keys(STATES).filter(s => !wanted.length || wanted.includes(s)).flatMap(state => [PHONE, 1440].flatMap(width => ['dark', 'light'].map(scheme => [state, width, scheme])));
  await Promise.all(Array.from({length: PAGES}, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [state, width, scheme] = job, where = `${state} @${width} ${scheme}`;
      let wrong;
      try {
        const [drawn, built] = [await shot(browser, state, width, scheme, 'kit'), await shot(browser, state, width, scheme, 'app')];
        // On a laptop the block stands in the right column of Settings, which the drawing leaves out, so only its sheets have a size to compare.
        wrong = STATES[state].parts.flatMap((part, i) => diff(drawn[i], built[i], part.sized || width === PHONE, `${where} ${part.app}`));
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
