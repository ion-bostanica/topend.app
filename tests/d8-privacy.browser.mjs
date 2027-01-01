import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4205);
const APP = `http://127.0.0.1:${PORT}`, KIT = step => `http://127.0.0.1:${PORT + 1}/step${step}/index.html`;
const WIDTHS = [375, 1440, 2550];
const SCHEMES = ['dark', 'light'];
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'min-height', 'border-radius', 'padding-left'];

// The "Your data" block, the second question of an erase and its toast, against steps 5 and 6 of the kit, and the parts of the privacy page that step 6 draws. The kit's block has no label to find it by.
const DATA = '.blk[aria-labelledby="pd-h"]', KIT_DATA = '.blk:has(.te-btn--danger)';
const STATES = {
  data: [DATA, `${DATA} .heading`, `${DATA} .te-small`, `${DATA} .te-btn:not(.te-btn--danger)`, `${DATA} .te-btn--danger`],
  sheet: ['.sheet', '#sheet-t', '#sheet-x', '.sheet > p:not(.te-small)', '.sheet .te-small.te-soft', '.sheet .te-btn--danger', '.sheet .te-btn--primary'],
  toast: ['.te-toast--done', '.te-toast--done strong', '.te-toast--done .te-small', '.te-toast--done .te-link'],
};

// The parts of steps 5 and 6: the state of the kit, the part the app erases, what it answers, and the step.
const ERASES = [
  ['erase-goals', 'goals', {goalVersions: 2, habitVersions: 3}, 5],
  ['erase-track', 'dependency', {trackVersions: 2, trackUses: 5}, 5],
  ['erase', 'plans', {planRules: 4, trainingPlanVersions: 5}, 6],
];

const PROFILE = {id: 'p1', heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: 'Europe/Berlin', author: 'sub-1', savedAt: '2026-12-20T08:00:00Z'};
const CURRENT = {id: 's0', effectiveFrom: '2026-12-20', dailyLivingFactor: 1.2, hard: {plannedActivityKcal: 600, proteinGPerKg: 2, fatGPerKg: 1}, easy: {plannedActivityKcal: 300, proteinGPerKg: 1.8, fatGPerKg: 1},
  rest: {plannedActivityKcal: 0, proteinGPerKg: 1.6, fatGPerKg: 1}, week: ['hard', 'easy', 'hard', 'easy', 'rest', 'hard', 'rest'], goalPhase: 'staySteady', phaseShares: {loseFat: -0.2, getStronger: 0.1, staySteady: 0}, fastingWindows: [], edited: [], author: 'sub-1', savedAt: '2026-12-20T08:00:00Z'};

const kit = fs.mkdtempSync(path.join(os.tmpdir(), 'topend-kit-'));
execFileSync('sh', [path.join(repo, 'docs/design/kit/build.sh'), kit], {stdio: 'ignore'});
const servers = [[PORT, web], [PORT + 1, kit]].map(([port, cwd]) => spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {cwd, stdio: 'ignore'}));
const stopServers = () => { for (const s of servers) if (!s.killed) s.kill(); fs.rmSync(kit, {recursive: true, force: true}); };
process.on('exit', stopServers);

async function waitFor(url) {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error(`no server at ${url}`);
}

function signature([parts, props, swap]) {
  const seen = el => el.getClientRects().length > 0;
  return Object.fromEntries(parts.map(sel => {
    const el = [...document.querySelectorAll(sel.replace(...swap))].find(seen);
    const cs = el && getComputedStyle(el);
    return [sel, el ? Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)])) : null];
  }));
}

const grab = (page, state, swap = ['', '']) => page.evaluate(signature, [STATES[state], PROPS, swap]);

async function kitStates(browser, width, scheme, [drawn, , , step]) {
  const page = await browser.newPage({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce'});
  const sig = {};
  await page.goto(`${KIT(step)}#${drawn}.${scheme}`);
  await page.waitForSelector('html[data-ready="1"]');
  await page.evaluate(() => document.fonts.ready);
  sig.data = await grab(page, 'data', [DATA, KIT_DATA]);
  await page.locator('dialog [data-act="erase-next"]').click();
  await page.waitForSelector('dialog [data-act="erase-yes"]');
  sig.sheet = await grab(page, 'sheet');
  await page.locator('dialog [data-act="erase-yes"]').click();
  await page.waitForSelector('.te-toast--done');
  sig.toast = await grab(page, 'toast');
  await page.close();
  return sig;
}

async function appStates(browser, width, scheme, [, part, erased]) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block'});
  const page = await context.newPage();
  const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, PROFILE));
  await page.route('**/api/nutrition/settings', route => json(route, 200, {current: CURRENT, defaults: []}));
  await page.route('**/api/nutrition/settings/history', route => json(route, 200, [CURRENT]));
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, []));
  await page.route('**/api/nutrition/days?*', route => json(route, 200, []));
  await page.route('**/api/habits/today', route => json(route, 200, {today: '2026-12-23', zone: 'Europe/Berlin', habits: []}));
  await page.route('**/api/dependency/places', route => json(route, 200, []));
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, {photo: {count: 0}, typed: {count: 0}}));
  await page.route('**/api/nutrition/data/**', route => json(route, 200, {erased}));
  const sig = {};
  await page.goto(APP + '/');
  await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'More'}).click();
  await page.getByRole('button', {name: /^Settings/}).click();
  await page.waitForSelector('#pd-h');
  await page.evaluate(() => document.fonts.ready);
  sig.data = await grab(page, 'data');
  await page.locator('[data-act="se-erase"]').click();
  await page.locator(`#er-part-${part}`).check();
  await page.locator('[data-act="er-next"]').click();
  await page.waitForSelector('[data-act="er-go"]');
  sig.sheet = await grab(page, 'sheet');
  await page.locator('[data-act="er-go"]').click();
  await page.waitForSelector('.te-toast--done');
  sig.toast = await grab(page, 'toast');
  await context.close();
  return sig;
}

// The words, the look and the width of each part of the privacy page that is drawn, from its heading to the next one.
const DRAWN = ['Sleep and training', 'Training and day plans', 'AI providers'];
function page6([names, props]) {
  let on = false;
  return [...document.querySelector('h1.display').parentElement.children].flatMap(el => {
    if (el.matches('h2')) on = names.includes(el.textContent.trim());
    if (!on || el.matches('.small')) return [];
    return [el, ...el.querySelectorAll('b')].map(x => {
      const cs = getComputedStyle(x);
      return {name: `${x.tagName.toLowerCase()}.${[...x.classList].join('.')}`, text: x.textContent.replace(/\s+/g, ' ').trim(), width: Math.round(x.getBoundingClientRect().width), ...Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)]))};
    });
  });
}

async function privacyPage(browser, width, scheme) {
  const seen = [];
  for (const url of [`${KIT(6)}#privacy.${scheme}`, `${APP}/privacy.html`]) {
    const page = await browser.newPage({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce'});
    await page.goto(url);
    await page.waitForSelector('h1.display');
    await page.evaluate(() => document.fonts.ready);
    seen.push(await page.evaluate(page6, [DRAWN, PROPS]));
    await page.close();
  }
  const [drawn, built] = seen, where = `privacy page @${width} ${scheme}`;
  if (!drawn.length || drawn.length !== built.length) return [`${where}: ${drawn.length} elements drawn, ${built.length} built`];
  return drawn.flatMap((k, i) => Object.keys(k).filter(f => f === 'width' ? Math.abs(k[f] - built[i][f]) > 1 : !same(k[f], built[i][f])).map(f => `${where} #${i} ${k.name}: ${f} drawn=${k[f]} built=${built[i][f]}`));
}

const PX = /^-?\d+(\.\d+)?px$/;
const same = (k, a) => k === a || (PX.test(k ?? '') && PX.test(a ?? '') && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

function diff(kit, app, state, where) {
  const out = [];
  for (const sel of STATES[state]) {
    const k = kit[sel], a = app[sel];
    if (!k || !a) { out.push(`${where} ${sel}: missing (kit ${!!k}, app ${!!a})`); continue; }
    for (const p of PROPS) if (!same(k[p], a[p])) out.push(`${where} ${sel}: ${p} kit=${k[p]} app=${a[p]}`);
  }
  return out;
}

let failures = [];
const browser = await chromium.launch();
try {
  await Promise.all([waitFor(APP + '/index.html'), waitFor(KIT(5)), waitFor(KIT(6))]);
  for (const width of WIDTHS) for (const scheme of SCHEMES) {
    const wrong = await privacyPage(browser, width, scheme);
    console.log(`${wrong.length ? 'FAIL' : 'ok  '} privacy page @${width} ${scheme}`);
    failures = failures.concat(wrong);
  }
  for (const width of WIDTHS) for (const scheme of SCHEMES) for (const erase of ERASES) {
    const [kit, app] = [await kitStates(browser, width, scheme, erase), await appStates(browser, width, scheme, erase)];
    for (const state of Object.keys(STATES)) {
      const where = `${state} ${erase[0]} @${width} ${scheme}`;
      const d = diff(kit[state], app[state], state, where);
      console.log(`${d.length ? 'FAIL' : 'ok  '} ${where}`);
      failures = failures.concat(d);
    }
  }
} finally {
  await browser.close();
  stopServers();
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
