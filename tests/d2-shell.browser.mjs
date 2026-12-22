import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const KIT = pathToFileURL(path.join(repo, 'docs/design/2026-12-13-first-release-step1/D2-app-shell/index.html')).href + '#home';
const PORT = Number(process.env.WEB_PORT || 4182);
const APP = `http://127.0.0.1:${PORT}`;
const WIDTHS = [375, 390, 1440];
const SCHEMES = ['dark', 'light'];
const STATES = ['home', 'offline', 'unreachable', 'install', 'installios', 'account'];
const OWNER = 'owner@example.com';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'min-height', 'border-radius'];

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], {cwd: web, stdio: 'ignore'});
const stopServer = () => { if (!server.killed) server.kill(); };
process.on('exit', stopServer);

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(APP + '/index.html')).ok) return; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('web server did not start');
}

function signature() {
  const app = document.querySelector('.s1-app');
  if (!app) return null;
  const props = window.__props;
  const seen = el => el.getClientRects().length > 0;
  const ownText = el => {
    if (!el.classList.contains('s1-side')) return el.textContent;
    const copy = el.cloneNode(true);
    copy.querySelectorAll('.s1-nav, .tab-log').forEach(n => n.remove());
    return copy.textContent;
  };
  const one = el => {
    const cs = getComputedStyle(el);
    return {
      tag: el.tagName.toLowerCase(),
      cls: [...el.classList].filter(c => /^(te-|s1-|blk|display|heading)/.test(c) && !['te-rise'].includes(c)).sort().join(' '),
      text: ownText(el).replace(/\s+/g, ' ').replace(/now \d\d:\d\d/, 'now').trim(),
      ...(el.classList.contains('te-band') ? {lv: el.style.getPropertyValue('--lv').trim()} : {}),
      style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)])),
    };
  };
  const pick = '.s1-off, .s1-bar, .s1-side, .s1-nav button[aria-current], .s1-who, .s1-note, .s1-note h2, .s1-note p, .s1-main button, .s1-hello h1, .s1-hello p, .s1-ringbox > p, #st-h, .te-band, .te-band b, .te-band small';
  const main = app.querySelector(".s1-main");
  const rows = [...app.querySelectorAll(pick)].filter(seen).map(one);
  const sheet = document.querySelector('.te-sheet');
  if (sheet) for (const el of sheet.querySelectorAll('h2, .s1-mail, button')) rows.push(one(el));

  return {
    rows,
    ring: !!app.querySelector('.s1-ringbox .s1-ring'),
    ground: getComputedStyle(main).color,
    columns: getComputedStyle(app).gridTemplateColumns.split(' ').length,
    mainColumns: getComputedStyle(main).gridTemplateColumns.split(' ').length,
  };
}

async function kitState(browser, width, scheme, state) {
  const page = await browser.newPage({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce'});
  await page.goto(KIT);
  await page.waitForSelector('.s1-app');
  const pick = state === 'account' ? 'home' : state;
  if (width > 760) {
    if (width >= 1440) await page.locator('#s1w-wide').check({force: true});
    await page.selectOption('#s1-pick-r', pick);
  } else {
    await page.selectOption('#s1-pick-m', pick);
  }
  await page.waitForSelector('.s1-app');
  await page.evaluate(() => document.querySelector('.s1-off .te-link')?.remove());
  if (state === 'account') { await page.locator('.s1-who').filter({visible: true}).first().click(); await page.waitForSelector('.te-sheet'); }
  await page.evaluate(p => { window.__props = p; }, PROPS);
  const sig = await page.evaluate(signature);
  await page.close();
  return sig;
}

async function appState(browser, width, scheme, state) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', userAgent: state === 'installios' ? IPHONE : undefined});
  const page = await context.newPage();
  await page.addInitScript(email => { localStorage.setItem('topend.signedIn', '1'); localStorage.setItem('topend.email', email); }, OWNER);
  await page.route('**/api/me', route => (state === 'unreachable' ? route.abort('connectionrefused') : route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({email: OWNER})})));
  const json = (route, body) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)});
  await page.route('**/api/nutrition/profile', route => json(route, {zone: 'Europe/Berlin'}));
  await page.route('**/api/nutrition/days?*', route => json(route, []));
  await page.route('**/api/nutrition/targets?*', route => json(route, []));
  await page.route('**/api/nutrition/ai-error', route => json(route, {photo: {count: 0, meanKcal: 0, meanAbsKcal: 0}, typed: {count: 0, meanKcal: 0, meanAbsKcal: 0}}));
  await page.goto(APP + '/');
  await page.waitForSelector('.s1-app:not(.s1-app--ob)');
  await page.locator('[data-act="part"][data-id="home"]').filter({visible: true}).first().click();
  await page.waitForSelector('.s1-main #s1-h.display');
  if (state === 'offline') { await context.setOffline(true); await page.waitForSelector('.s1-off'); }
  if (state === 'install') {
    await page.evaluate(() => { const e = new Event('beforeinstallprompt', {cancelable: true}); e.prompt = async () => {}; e.userChoice = Promise.resolve({outcome: 'dismissed'}); dispatchEvent(e); });
    await page.waitForSelector('.s1-note--glow');
  }
  if (state === 'account') { await page.locator('.s1-who').filter({visible: true}).first().click(); await page.waitForSelector('.te-sheet'); }
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(p => { window.__props = p; }, PROPS);
  const sig = await page.evaluate(signature);
  await context.close();
  return sig;
}

const SENTENCE = ['TopEnd is set up. Meals and targets come next.', 'Meals and targets are live. Medication, supplements and care come next.'];
const STEP_CHANGES = [
  {step: 'Meals and targets', end: 'Step 2', label: ['Next', 'Live'], lv: ['0.12', '1']},
  {step: 'Medication, supplements and care', end: 'Step 3', label: ['Ahead', 'Next'], lv: ['0', '0.12']},
];

function withLiveSteps(kit, where) {
  if (!kit) return kit;
  const rows = kit.rows.map(r => ({...r}));
  const change = (row, field, [from, to], what) => {
    if (!row || row[field] !== from) throw new Error(`${where}: the kit no longer has ${what} "${from}"`);
    row[field] = to;
  };
  change(rows.find(r => r.tag === 'p' && r.text === SENTENCE[0]), 'text', SENTENCE, 'the sentence');
  for (const {step, end, label, lv} of STEP_CHANGES) {
    const at = rows.findIndex(r => r.lv !== undefined && r.text.startsWith(step));
    change(rows[at], 'text', label.map(l => step + l + end), 'the band');
    change(rows[at], 'lv', lv, 'the level');
    change(rows[at + 2], 'text', label, 'the label');
  }
  return {...kit, rows};
}

const PX = /^-?\d+(\.\d+)?px$/;
function sameValue(k, a) {
  if (k === a) return true;
  if (!PX.test(k ?? '') || !PX.test(a ?? '')) return false;
  return Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5;
}

function diff(kit, app, where) {
  const out = [];
  if (!kit || !app) return [`${where}: screen missing (kit ${!!kit}, app ${!!app})`];
  for (const k of ['ring', 'ground']) if (kit[k] !== app[k]) out.push(`${where}: ${k} kit=${kit[k]} app=${app[k]}`);
  for (const k of ['columns', 'mainColumns']) if (Math.min(kit[k], 2) !== Math.min(app[k], 2)) out.push(`${where}: ${k} kit=${kit[k]} app=${app[k]}`);
  if (kit.rows.length !== app.rows.length) out.push(`${where}: ${kit.rows.length} kit elements vs ${app.rows.length} app elements`);
  kit.rows.forEach((k, i) => {
    const a = app.rows[i];
    if (!a) return;
    for (const f of ['tag', 'cls', 'text', 'lv']) if (k[f] !== a[f]) out.push(`${where} #${i}: ${f} kit="${k[f]}" app="${a[f]}"`);
    for (const p of Object.keys(k.style)) if (!sameValue(k.style[p], a.style[p])) out.push(`${where} #${i} ${k.tag}.${k.cls}: ${p} kit=${k.style[p]} app=${a.style[p]}`);
  });
  return out;
}

let failures = [];
const browser = await chromium.launch();
try {
  await waitForServer();
  for (const width of WIDTHS) for (const scheme of SCHEMES) for (const state of STATES) {
    const where = `${state} @${width} ${scheme}`;
    const [kit, app] = [withLiveSteps(await kitState(browser, width, scheme, state), where), await appState(browser, width, scheme, state)];
    const d = diff(kit, app, where);
    console.log(`${d.length ? 'FAIL' : 'ok  '} ${where}`);
    failures = failures.concat(d);
  }
} finally {
  await browser.close();
  stopServer();
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
