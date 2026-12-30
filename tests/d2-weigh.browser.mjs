import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4219), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}/step5/index.html`;
const PAGES = 4, WIDTHS = [375, 1440, 2550], SCHEMES = ['dark', 'light'], ZONE = 'Europe/Berlin';
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'background-image', 'box-shadow', 'min-height', 'border-radius', 'text-align', 'padding-left', 'padding-top', 'row-gap', 'column-gap'];
const SHEET = 'dialog .sheet', LOG = 'section[aria-labelledby="lo-h"]';

// ---------- the drawn states, reached in the app by the owner's own steps ----------
const button = (page, name) => page.locator('#td-part, dialog').getByRole('button', {name, exact: true});
const log = page => button(page, 'Log weight').click();
const pick = async (page, date) => { await page.locator('#we-date').fill(date); await page.locator('#we-date').dispatchEvent('change'); };
const says = (page, words) => page.locator('#we-date-h').filter({hasText: words}).waitFor();
// The list of all weigh-ins, which opens the sheet for one of them, belongs to the Goals tab: here the check opens it.
const change = (page, edit, today) => page.evaluate(async ([given, date, zone]) => {
  const weigh = await import('/js/weigh.js');
  weigh.open({ctx: {api: (url, o) => fetch(url, o), SignedOut: class extends Error {}, say() {}, toast() {}, wrote() {}}, root: document.getElementById('td-part'), online: true, today: date, zone, changed: async () => {}}, {edit: given});
}, [edit, today, ZONE]);
const drop = async (page, data) => { await change(page, data.list[0], data.today); await button(page, 'Remove').click(); };

// typed: false where the drawing changes the hint without the field above it, so what the fields hold is not compared.
const STATES = {
  weigh: {act: log},
  'weigh-taken': {typed: false, act: async (page, data) => { await log(page); await pick(page, data.yesterday); await says(page, 'already'); }},
  'weigh-past': {typed: false, act: async (page, data) => { await log(page); await pick(page, data.past); await says(page, 'Food targets'); }},
  'weigh-errors': {act: async page => { await log(page); await button(page, 'Save').click(); }},
  'weigh-remove': {act: drop},
  'weigh-only': {only: true, act: drop},
  // Drawn alone on the page; in the app it stands in the first of Today's columns, so on a laptop its place and width differ.
  'today-bare': {part: LOG, column: true},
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

// Every visible element of the part. A sheet is measured in the window, a section from its own top: what stands above it differs.
function signature([selector, props]) {
  const part = document.querySelector(selector), top = part.closest('dialog') ? 0 : part.getBoundingClientRect().y;
  return [part, ...part.querySelectorAll('*')].filter(el => el.checkVisibility() && el.getClientRects().length).map(el => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    return {
      name: `${el.tagName.toLowerCase()}.${[...el.classList].sort().join('.')}`,
      text: el.children.length ? '' : el.textContent.replace(/\s+/g, ' ').trim(),
      value: el.matches('input') ? el.value : '',
      state: `${el.disabled ? 'disabled ' : ''}${el.getAttribute('aria-invalid') || ''}`,
      label: el.getAttribute('aria-label') || '',
      box: {x: r.x, y: r.y - top, width: r.width, height: r.height},
      style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)])),
    };
  });
}

async function openApp(page, how, data) {
  const json = (route, body) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)}), list = how.only ? [{...data.list[0], only: true}] : data.list;
  await page.clock.setFixedTime(new Date(`${data.today}T12:20:00Z`));
  await page.route('**/api/**', route => route.fulfill({status: 404, contentType: 'application/json', body: '{}'}));
  await page.route('**/api/me', route => json(route, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, {zone: ZONE}));
  await page.route('**/api/nutrition/weigh-ins', route => json(route, list));
  await page.route('**/api/care/days?*', route => {
    const q = new URL(route.request().url()).searchParams, days = [];
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += 86400000) days.push({date: new Date(at).toISOString().slice(0, 10), items: [], asNeeded: []});
    return json(route, {today: data.today, zone: ZONE, firstDay: null, next: null, days});
  });
  await page.goto(APP + '/');
  await page.waitForSelector(`#td-part ${LOG}`);
  if (how.act) await how.act(page, {...data, list});
}

async function shot(browser, state, width, scheme, side, data) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: ZONE});
  try {
    const page = await context.newPage(), how = STATES[state], part = how.part || SHEET;
    page.setDefaultTimeout(15000);
    if (side === 'kit') {
      await page.goto(`${KIT}#${state}.${scheme}`);
      await page.waitForSelector('html[data-ready="1"]');
    } else await openApp(page, how, data);
    await page.waitForSelector(part);
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    if (process.env.SHOTS) await page.screenshot({path: path.join(process.env.SHOTS, `${state}-${width}-${scheme}-${side}.png`)});
    return await page.evaluate(signature, [part, PROPS]);
  } finally {
    await context.close();
  }
}

const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k) && PX.test(a) && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);
const near = (k, a) => { const [x, y] = [k.split(' '), a.split(' ')]; return x.length === y.length && x.every((v, i) => equal(v, y[i])); };

function diff(drawn, built, where, {typed = true, column = false}, width) {
  const at = drawn.findIndex((k, i) => k.name !== built[i]?.name);
  if (at >= 0 || drawn.length !== built.length) return [`${where}: ${drawn.length} elements drawn, ${built.length} built, apart from #${at}: drawn ${drawn[at]?.name} "${drawn[at]?.text}", built ${built[at]?.name} "${built[at]?.text}"`];
  return drawn.flatMap((k, i) => {
    const a = built[i], out = [];
    for (const f of ['text', typed && 'value', 'state', 'label'].filter(Boolean)) if (k[f] !== a[f]) out.push(`${f} drawn="${k[f]}" built="${a[f]}"`);
    for (const p of PROPS) if (!near(k.style[p], a.style[p])) out.push(`${p} drawn=${k.style[p]} built=${a.style[p]}`);
    for (const p of column && width >= 1200 ? ['y', 'height'] : ['x', 'y', 'width', 'height']) if (Math.abs(k.box[p] - a.box[p]) > 1) out.push(`${p} drawn=${k.box[p]} built=${a.box[p]}`);
    return out.map(line => `${where} #${i} ${k.name}: ${line}`);
  });
}

let failures = [];
let browser = null;
try {
  await Promise.all([waitFor(APP + '/index.html'), waitFor(KIT)]);
  browser = await chromium.launch({args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean)});
  const page = await browser.newPage({timezoneId: ZONE});
  await page.goto(`${KIT}#weigh.dark`);
  const data = await page.evaluate(async () => {
    const {WEIGHTS, TODAY, shift} = await import('./data.js');
    return {today: TODAY, yesterday: shift(TODAY, -1), past: shift(TODAY, -10), list: Object.entries(WEIGHTS()).sort(([a], [b]) => b.localeCompare(a)).map(([date, kg]) => ({id: `w-${date}`, date, kg, only: false}))};
  });
  await page.close();
  const wanted = process.argv.slice(2), jobs = Object.keys(STATES).filter(s => !wanted.length || wanted.includes(s)).flatMap(state => WIDTHS.flatMap(width => SCHEMES.map(scheme => [state, width, scheme])));
  await Promise.all(Array.from({length: PAGES}, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [state, width, scheme] = job, where = `${state} @${width} ${scheme}`;
      let wrong;
      try {
        const [drawn, built] = [await shot(browser, state, width, scheme, 'kit'), await shot(browser, state, width, scheme, 'app', data)];
        wrong = diff(drawn, built, where, STATES[state], width);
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
