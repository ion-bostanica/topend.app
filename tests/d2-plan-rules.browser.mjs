import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4261), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}/step6/index.html`;
const PAGES = 4, WIDTHS = [375, 1440, 2550], SCHEMES = ['dark', 'light'], ZONE = 'Europe/Berlin';
const NOW = '2027-01-07T06:20:00Z';
const PROPS = ['display', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'background-image', 'box-shadow', 'min-height', 'border-radius', 'text-align', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom', 'row-gap', 'column-gap', 'opacity', '--lv'];
const {'week-none': PLANS} = JSON.parse(fs.readFileSync(path.join(web, 'tests/fixtures/plans.json'), 'utf8'));
const PART = '.nu-part', SHEET = 'dialog .sheet';

// ---------- the drawn states ----------
// act: the owner's steps in the app, from the open list. read, write: what the service answers in place of the list.
const part = page => page.locator('#ru-part'), sheet = page => page.locator(SHEET);
const press = (page, name) => part(page).getByRole('button', {name, exact: true}).click();
const inSheet = (page, name) => sheet(page).getByRole('button', {name, exact: true}).click();
const type = name => async page => { await press(page, 'New rule'); await sheet(page).getByRole('button', {name}).click(); await sheet(page).locator('#rule-form').waitFor(); };
const HARD = type(/^No two hard/), REST = type(/^Rest days/), MOST_A_WEEK = type(/^Most sessions/), WINDOW = type(/^No session/), WORDS = type(/^Guidance/);
const refused = (open, id = '', value = '') => async page => {
  await open(page);
  if (id) await sheet(page).locator(id).fill(value);
  await inSheet(page, 'Add the rule');
  await sheet(page).locator('.ca-err').waitFor();
};
const change = page => part(page).locator('[data-act="rule"][data-id="r4"]').click();
const clash = async page => {
  await part(page).locator('[data-act="rule"][data-id="r2"]').click();
  await sheet(page).locator('#rule-least').fill('4');
  await inSheet(page, 'Save');
  await part(page).locator('.s1-note').waitFor();
};
const status = (code, body) => route => route.fulfill({status: code, contentType: 'application/json', body: JSON.stringify(body)});
const LIST = '.pl-rulesgrid', nothing = async () => {};
const STATES = {
  rules: {act: nothing},
  'rules-none': {ready: '.blk', act: nothing},
  'rules-noguide': {act: nothing},
  'rules-nocheck': {act: nothing},
  'rules-order': {part: SHEET, act: page => press(page, 'Change the order')},
  'rule-new': {part: SHEET, act: page => press(page, 'New rule')},
  'rule-hard': {part: SHEET, act: HARD},
  'rule-rest': {part: SHEET, act: REST},
  'rule-most': {part: SHEET, act: MOST_A_WEEK},
  'rule-window': {part: SHEET, act: async page => { await WINDOW(page); await sheet(page).getByRole('radio', {name: 'Chosen weekdays'}).check(); await sheet(page).locator('.ca-pick').waitFor(); }},
  'rule-text': {part: SHEET, act: WORDS},
  'rule-most-zero': {part: SHEET, act: refused(MOST_A_WEEK, '#rule-most', '0')},
  'rule-rest-seven': {part: SHEET, act: refused(REST, '#rule-least', '7')},
  'rule-rest-empty': {part: SHEET, act: refused(REST, '#rule-least', '')},
  'rule-window-same': {part: SHEET, act: refused(WINDOW, '#rule-to', '21:00')},
  'rule-text-empty': {part: SHEET, act: refused(WORDS)},
  'rule-change': {part: SHEET, act: change},
  'rule-remove': {part: SHEET, act: async page => { await change(page); await inSheet(page, 'Remove'); }},
  'rules-clash': {write: status(409, {code: 'changed', at: '2027-01-07T06:12:00Z'}), act: clash},
  'rules-loading': {read: () => {}, ready: '[aria-busy="true"]', act: nothing},
  'rules-failed': {read: status(500, {}), ready: '.s1-note', act: nothing},
  'rules-offline': {act: async (page, context) => { await context.setOffline(true); await part(page).locator('.blk').waitFor(); }},
};

// In the drawing's page: its rules, in the shape in which the service answers them.
async function answersOf() {
  const {S} = await import('./bits.js'), {ruleText} = await import('./data.js'), NAMES = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
  return {rules: S.rules.map(r => ({id: r.id, versionId: `${r.id}-1`, type: r.type, least: r.least || null, days: r.days?.map(i => NAMES[i]) || null, most: r.most || null, from: r.from || null, to: r.to || null, text: r.text || null, words: ruleText(r), checked: r.type !== 'text'}))};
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
      state: [attr('aria-label'), attr('role'), attr('aria-invalid'), attr('aria-disabled'), el.disabled ? 'disabled' : '', el.matches('input[type="radio"], input[type="checkbox"]') ? String(el.checked) : el.matches('input, textarea') ? el.value : ''].join('|'),
      box: {x: r.x - at.x, y: r.y - at.y, width: r.width, height: r.height},
      style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p).trim()])),
    };
  });
}

async function openApp(page, how, data, context) {
  const json = (route, body) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)});
  await page.clock.setFixedTime(new Date(NOW));
  await page.route('**/api/**', route => route.fulfill({status: 404, contentType: 'application/json', body: '{}'}));
  await page.route('**/api/me', route => json(route, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, {zone: ZONE}));
  await page.route('**/api/data/erases', route => json(route, []));
  await page.route('**/api/planning', route => json(route, PLANS));
  await page.route(/\/api\/planning\/rules(\/|$|\?)/, route => {
    const own = route.request().method() === 'GET' ? how.read : how.write;
    return own ? own(route) : json(route, data);
  });
  await page.goto(APP + '/');
  await page.waitForSelector('.s1-app[data-state="home"] #s1-h');
  await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'Body', exact: true}).click();
  await page.locator('#sl-part').getByRole('button', {name: 'Plan rules', exact: true}).click();
  await page.waitForSelector(`#ru-part ${how.ready || LIST}`);
  await how.act(page, context);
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
      answers = await page.evaluate(answersOf);
    } else await openApp(page, how, data, context);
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
