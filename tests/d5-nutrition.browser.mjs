import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4215), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}`;
const WIDTHS = [375, 1440, 2550];
const SCHEMES = ['dark', 'light'];
const ZONE = 'Europe/Berlin';
const PROPS = ['display', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'min-height', 'border-radius', 'text-align', 'padding-left', 'padding-right', 'padding-top', 'row-gap', 'column-gap'];

// Step 4 changes the line under the date and the target, step 5 adds the weight, step 6 says where the day type comes from. The menu is compared by d2-shell, the rest of the screen by d1-laptop-layouts.
const TRAINING = {step: 'step4', fix: () => { document.querySelector('.nu-sub .te-tag').append(', from Settings'); }, today: '2026-12-28', parts: ['.nu-part > .top', '.nu-level .te-top']};
const DAY_TYPE = {step: 'step6', today: '2027-01-07', parts: ['.nu-part > .top > .title', '.nu-part .nu-sub']}, PLANNED = {kcal: 3150, activityKcal: 600, activitySource: 'planned', recordedActivityKcal: 0};
const STATES = {
  'nutrition-plan': {...TRAINING, target: {kcal: 2600, activityKcal: 600, activitySource: 'planned', recordedActivityKcal: 64}},
  'nutrition-recorded': {...TRAINING, target: {kcal: 2720, activityKcal: 720, activitySource: 'recorded', recordedActivityKcal: 720}},
  nutrition: {step: 'step5', today: '2026-12-31', parts: ['.nu-part > .go-sec'], target: {kcal: 2600, activityKcal: 600, activitySource: 'planned', recordedActivityKcal: 64, weightKg: 79.9, weightDate: '2026-12-30'}},
  'day-plan': {...DAY_TYPE, drawn: 'nutrition-plan', target: {...PLANNED, dayType: 'hard', dayTypeSource: 'plan'}},
  'day-settings': {...DAY_TYPE, drawn: 'nutrition-settings', target: {...PLANNED, dayType: 'easy', dayTypeSource: 'settings'}},
};
const meal = (today, id, utc, name, kcal) => ({id, source: 'photo', eatenAt: `${today}T${utc}:00Z`, version: 1, items: [{name, quantity: 100, unit: 'g', kcal, macros: {proteinG: 20, carbs: {totalG: 40}, fat: {totalG: 10}}, micros: []}], totals: {kcal, proteinG: 20, carbsG: 40, fatG: 10}, aiError: {kcal: 0}, changedAt: null});
const mealsOf = today => [meal(today, 'a', '06:40', 'Oats, yogurt', 425), meal(today, 'b', '11:30', 'Chicken, rice, olive oil', 745)];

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

function signature([selector, props]) {
  const box = [...document.querySelectorAll(selector)].find(el => el.getClientRects().length);
  if (!box) return null;
  return [box, ...box.querySelectorAll('*')].filter(el => el.getClientRects().length).map(el => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    return {
      name: `${el.tagName.toLowerCase()}.${[...el.classList].sort().join('.')}`,
      text: [...el.childNodes].filter(x => x.nodeType === 3).map(x => x.data).join('').replace(/\s+/g, ' ').trim(),
      box: {x: r.x, width: r.width, height: r.height},
      style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)])),
    };
  });
}

async function openApp(page, state) {
  const {today, target} = STATES[state];
  const json = (route, body) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)});
  const span = route => {
    const q = new URL(route.request().url()).searchParams, out = [];
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += 86400000) out.push(new Date(at).toISOString().slice(0, 10));
    return out;
  };
  await page.clock.setFixedTime(new Date(`${today}T12:20:00Z`));
  await page.route('**/api/**', route => route.fulfill({status: 404, contentType: 'application/json', body: '{}'}));
  await page.route('**/api/me', route => json(route, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, {zone: ZONE}));
  await page.route('**/api/nutrition/days?*', route => json(route, span(route).map(date => ({date, meals: date === today ? mealsOf(today) : []}))));
  await page.route('**/api/nutrition/targets?*', route => json(route, span(route).map(date => ({date, dayType: 'hard', fast: false, proteinG: 140, carbsG: 240, fatG: 80, plannedActivityKcal: 600, dayComplete: date < today, ...target}))));
  await page.goto(APP + '/');
  await page.waitForSelector('.s1-app[data-state="home"] #s1-h');
  await page.getByRole('button', {name: 'Nutrition', exact: true}).filter({visible: true}).click();
  await page.waitForSelector('#nu-part #n-day');
}

async function shot(browser, state, width, scheme, side) {
  const context = await browser.newContext({viewport: {width, height: 1600}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: ZONE});
  try {
    const page = await context.newPage();
    if (side === 'kit') {
      await page.goto(`${KIT}/${STATES[state].step}/index.html#${STATES[state].drawn || state}.${scheme}`);
      await page.waitForSelector('html[data-ready="1"]');
      if (STATES[state].fix) await page.evaluate(STATES[state].fix);
    } else await openApp(page, state);
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    if (process.env.SHOTS) await page.screenshot({path: path.join(process.env.SHOTS, `${state}-${width}-${scheme}-${side}.png`)});
    return await Promise.all(STATES[state].parts.map(part => page.evaluate(signature, [part, PROPS])));
  } finally {
    await context.close();
  }
}

const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k) && PX.test(a) && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

function diff(drawn, built, where) {
  if (!drawn || !built) return [`${where}: missing (drawn ${!!drawn}, built ${!!built})`];
  if (drawn.length !== built.length) return [`${where}: ${drawn.length} elements drawn, ${built.length} built`];
  return drawn.flatMap((k, i) => {
    const a = built[i], out = [];
    for (const f of ['name', 'text']) if (k[f] !== a[f]) out.push(`${f} drawn="${k[f]}" built="${a[f]}"`);
    for (const p of PROPS) if (!equal(k.style[p], a.style[p])) out.push(`${p} drawn=${k.style[p]} built=${a.style[p]}`);
    for (const p of ['x', 'width', 'height']) if (Math.abs(k.box[p] - a.box[p]) > 1) out.push(`${p} drawn=${k.box[p]} built=${a.box[p]}`);
    return out.map(line => `${where} #${i} ${k.name}: ${line}`);
  });
}

let failures = [];
let browser = null;
try {
  await Promise.all([waitFor(APP + '/index.html'), waitFor(`${KIT}/step5/index.html`)]);
  browser = await chromium.launch({args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean)});
  for (const state of Object.keys(STATES)) for (const width of WIDTHS) for (const scheme of SCHEMES) {
    const where = `${state} @${width} ${scheme}`, drawn = await shot(browser, state, width, scheme, 'kit'), built = await shot(browser, state, width, scheme, 'app');
    const wrong = STATES[state].parts.flatMap((part, i) => diff(drawn[i], built[i], `${where} ${part}`));
    console.log(`${wrong.length ? 'FAIL' : 'ok  '} ${where}`);
    failures = failures.concat(wrong);
  }
} finally {
  await browser?.close();
  stop();
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
