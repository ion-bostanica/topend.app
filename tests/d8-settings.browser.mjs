import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const KIT = pathToFileURL(path.join(repo, 'docs/design/2026-12-13-first-release-step1/D8-connections-settings/index.html')).href;
const PORT = Number(process.env.WEB_PORT || 4188);
const APP = `http://127.0.0.1:${PORT}`, KIT6 = `http://127.0.0.1:${PORT + 1}/step6/index.html`;
const WIDTHS = [375, 1440, 2550];
const SCHEMES = ['dark', 'light'];
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'min-height', 'border-radius', 'padding-left'];

// What each designed state is built from. The onboarding's body fields are a recorded deviation (decision 25) and are not compared; Settings follows docs/design/2026-12-23-laptop-layouts (tests/d1-laptop-layouts.browser.mjs), its Garmin block docs/design/kit/step4 (tests/d2-garmin.browser.mjs), and its body weight docs/design/kit/step5 (tests/d4-today-goals.browser.mjs).
const STATES = {
  welcome: {title: '', parts: ['.ob', '.ob-mark', '.ob .display', '.ob > p:not(.display)', '.ob .te-btn--primary']},
  goal: {title: 'What are you working toward?', parts: ['.ob', '.ob-step', '.ob .title', '.ob header .te-small', '.ob .te-legend', '.ob .te-seg', '.ob .te-seg input:not(:checked) + span', '.ob .te-seg input:checked + span', '.ob .te-row .te-btn--primary', '.ob .te-row .te-btn:not(.te-btn--primary)']},
  more: {title: 'More', parts: ['.top', '.top .title', '.top .te-small', '.te-bands', '.te-band', '.te-band b', '.te-band small']},
};

const PROFILE = {id: 'p1', heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: 'Europe/Berlin', author: 'sub-1', savedAt: '2026-12-20T08:00:00Z'};

const kit6 = fs.mkdtempSync(path.join(os.tmpdir(), 'topend-kit-'));
execFileSync('sh', [path.join(repo, 'docs/design/kit/build.sh'), kit6], {stdio: 'ignore'});
const servers = [[PORT, web], [PORT + 1, kit6]].map(([port, cwd]) => spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {cwd, stdio: 'ignore'}));
const stopServer = () => { for (const s of servers) if (!s.killed) s.kill(); fs.rmSync(kit6, {recursive: true, force: true}); };
process.on('exit', stopServer);

async function waitForServer(url) {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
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
  const title = document.querySelector('.ob .title, .top .title');
  return {title: title ? title.textContent.trim() : '', out};
}

const grab = (page, state) => page.evaluate(signature, [STATES[state].parts, PROPS]);

async function kitStates(browser, width, scheme) {
  const page = await browser.newPage({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce'});
  const sig = {};
  await page.goto(KIT + '#onboarding');
  await page.waitForSelector('.ob-mark');
  sig.welcome = await grab(page, 'welcome');
  await page.locator('.ob button[data-act="ob-next"]').click();
  await page.waitForSelector('.ob .ob-step');
  sig.goal = await grab(page, 'goal');
  await page.goto(KIT + '#more');
  await page.getByRole('heading', {level: 1, name: 'More'}).waitFor();
  sig.more = await grab(page, 'more');
  await page.close();
  return sig;
}

async function appStates(browser, width, scheme) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block'});
  const page = await context.newPage();
  const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  let profile = null;
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => profile ? json(route, 200, profile) : json(route, 404, {}));
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, []));
  await page.route('**/api/nutrition/days?*', route => json(route, 200, []));
  await page.route('**/api/habits/today', route => profile ? json(route, 200, {today: '2026-12-23', zone: 'Europe/Berlin', habits: []}) : json(route, 409, {code: 'noZone'}));
  await page.route('**/api/dependency/places', route => profile ? json(route, 200, []) : json(route, 409, {code: 'noZone'}));
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, {photo: {count: 0}, typed: {count: 0}}));
  const sig = {};
  await page.goto(APP + '/');
  await page.waitForSelector('.ob-mark');
  await page.evaluate(() => document.fonts.ready);
  sig.welcome = await grab(page, 'welcome');
  await page.getByRole('button', {name: 'Set up'}).click();
  await page.waitForSelector('.ob .ob-step');
  sig.goal = await grab(page, 'goal');
  profile = PROFILE;
  await page.reload();
  await page.waitForSelector('.s1-app[data-state="home"] #td-part');
  await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'More'}).click();
  await page.getByRole('heading', {level: 1, name: 'More'}).waitFor();
  sig.more = await grab(page, 'more');
  await context.close();
  return sig;
}

// ---------- step 6: the source of each day type, and what the AI provider gets ----------
const NOTE = 'A day type applies to that weekday every week. Days in a confirmed plan use the plan.';
const LOOK = [...PROPS, 'display', 'row-gap', 'column-gap', 'text-align'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Each row up to the source of its day type, then the block Your data. The app also shows the macros of a day and a line about the file and the Garmin key, which the drawing leaves out.
function step6([data, props]) {
  const look = el => {
    const cs = getComputedStyle(el);
    return {name: `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`, text: el.textContent.replace(/\s+/g, ' ').trim(), on: el.matches('input') ? String(el.checked) : '', ...Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)]))};
  };
  const rows = [...document.querySelectorAll('.se-target')], box = document.querySelector(data);
  const parts = rows.flatMap(row => [row.querySelector('h3'), ...row.querySelectorAll('.te-seg input, .te-seg span'), row.querySelector('.te-num'), row.querySelector('.te-macros span'), ...row.querySelectorAll('.te-macros span:first-child b')]);
  const own = [...box.querySelectorAll('*')].filter(el => !el.textContent.startsWith('The export shows everything in readable form'));
  return {note: rows[0].parentElement.querySelector('p').textContent, days: rows.map(row => ({day: row.querySelector('h3').textContent.trim(), kcal: +row.querySelector('.te-num').firstChild.data.replace(/\D/g, ''), source: row.querySelector('.te-macros').textContent.trim(), set: row.querySelector('input:checked').parentElement.textContent.trim().toLowerCase()})), parts: [...parts, ...own].map(look)};
}

async function settings6(browser, width, scheme) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: 'Europe/Berlin'});
  const kitPage = await context.newPage();
  await kitPage.goto(`${KIT6}#settings.${scheme}`);
  await kitPage.waitForSelector('html[data-ready="1"]');
  await kitPage.evaluate(() => document.fonts.ready);
  const drawn = await kitPage.evaluate(step6, ['.blk:has(.te-btn--danger)', LOOK]);
  const page = await context.newPage(), day = {plannedActivityKcal: 300, proteinGPerKg: 1.8, fatGPerKg: 1};
  const week = WEEKDAYS.map(name => drawn.days.find(d => d.day.startsWith(name)).set);
  const current = {id: 's0', effectiveFrom: '2026-12-20', dailyLivingFactor: 1.2, hard: day, easy: day, rest: day, week, goalPhase: 'staySteady', phaseShares: {loseFat: -0.2, getStronger: 0.1, staySteady: 0}, fastingWindows: [], savedAt: '2026-12-20T08:00:00Z'};
  const targets = drawn.days.map((d, i) => ({date: new Date(Date.parse('2027-01-07') + i * 86400000).toISOString().slice(0, 10), dayType: d.source.split(' ')[0].toLowerCase(), dayTypeSource: d.source.endsWith('your plan') ? 'plan' : 'settings', fast: false, kcal: d.kcal, proteinG: 160, carbsG: 310, fatG: 87, weightKg: 80, weightDate: '2026-12-20'}));
  const answers = {me: {email: 'owner@example.com'}, 'nutrition/profile': PROFILE, 'nutrition/settings': {current, defaults: []}, 'nutrition/settings/history': [current], 'nutrition/targets?*': targets, 'data/erases': []};
  await page.clock.setFixedTime(new Date('2027-01-07T06:20:00Z'));
  await page.route('**/api/**', route => route.fulfill({status: 404, contentType: 'application/json', body: '{}'}));
  for (const [at, body] of Object.entries(answers)) await page.route(`**/api/${at}`, route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)}));
  await page.goto(APP + '/');
  await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'More'}).click();
  await page.getByRole('button', {name: /^Settings/}).click();
  await page.waitForSelector('.se-target .te-num');
  await page.evaluate(() => document.fonts.ready);
  const built = await page.evaluate(step6, ['section[aria-labelledby="pd-h"]', LOOK]), where = `settings, step 6 @${width} ${scheme}`, out = [];
  await context.close();
  if (!drawn.note.includes(NOTE) || !built.note.includes(NOTE)) out.push(`${where}: note drawn="${drawn.note}" built="${built.note}"`);
  if (drawn.parts.length !== built.parts.length) return [...out, `${where}: ${drawn.parts.length} elements drawn, ${built.parts.length} built`];
  return [...out, ...drawn.parts.flatMap((k, i) => Object.keys(k).filter(f => !same(k[f], built.parts[i][f])).map(f => `${where} #${i} ${k.name}: ${f} drawn=${k[f]} built=${built.parts[i][f]}`))];
}

const PX = /^-?\d+(\.\d+)?px$/;
const same = (k, a) => k === a || (PX.test(k ?? '') && PX.test(a ?? '') && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

function diff(kit, app, state, where) {
  const out = [];
  if (kit.title !== STATES[state].title || app.title !== STATES[state].title) out.push(`${where}: title kit="${kit.title}" app="${app.title}"`);
  for (const sel of STATES[state].parts) {
    const k = kit.out[sel], a = app.out[sel];
    if (!k || !a) { out.push(`${where} ${sel}: missing (kit ${!!k}, app ${!!a})`); continue; }
    for (const p of PROPS) if (!same(k[p], a[p])) out.push(`${where} ${sel}: ${p} kit=${k[p]} app=${a[p]}`);
  }
  return out;
}

let failures = [];
const browser = await chromium.launch();
try {
  await Promise.all([waitForServer(APP + '/index.html'), waitForServer(KIT6)]);
  for (const width of WIDTHS) for (const scheme of SCHEMES) {
    const [kit, app] = [await kitStates(browser, width, scheme), await appStates(browser, width, scheme)];
    const wrong = await settings6(browser, width, scheme);
    console.log(`${wrong.length ? 'FAIL' : 'ok  '} settings, step 6 @${width} ${scheme}`);
    failures = failures.concat(wrong);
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
