import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const KIT = pathToFileURL(path.join(repo, 'docs/design/2026-12-13-first-release-step1/D1-sign-in/index.html')).href + '#signin';
const PORT = Number(process.env.WEB_PORT || 4181);
const APP = `http://127.0.0.1:${PORT}`;
const WIDTHS = [375, 390, 1440];
const SCHEMES = ['dark', 'light'];
const STATES = ['out', 'signing', 'refused', 'unavailable', 'ended'];
const STRANGER = 'sam.reader@example.com';
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'min-height', 'border-radius', 'width'];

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
  const body = document.querySelector('.s1-in__body');
  if (!body) return null;
  const props = window.__props;
  const one = el => {
    const cs = getComputedStyle(el);
    return {
      tag: el.tagName.toLowerCase(),
      cls: [...el.classList].filter(c => c.startsWith('te-') || c.startsWith('s1-') || ['title', 'display'].includes(c)).sort().join(' '),
      text: el.textContent.replace(/\s+/g, ' ').trim(),
      style: Object.fromEntries(props.filter(p => !(p === 'width' && !el.matches('.s1-mark, .s1-mini'))).map(p => [p, cs.getPropertyValue(p)])),
    };
  };
  const rows = [];
  for (const el of body.children) {
    rows.push(one(el));
    for (const b of el.querySelectorAll('button, .s1-mail')) rows.push(one(b));
  }
  const scr = document.querySelector('.s1-in');
  return {
    rows,
    ring: !!document.querySelector('.s1-in__art .s1-ring'),
    level: getComputedStyle(scr).getPropertyValue('--lv').trim(),
    ground: getComputedStyle(scr).backgroundColor,
    columns: getComputedStyle(scr).gridTemplateColumns.split(' ').length,
  };
}

async function kitState(browser, width, scheme, state) {
  const page = await browser.newPage({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce'});
  await page.goto(KIT);
  await page.waitForSelector('.s1-in');
  if (width > 760) {
    if (width >= 1440) await page.locator('#s1w-wide').check({force: true});
    await page.selectOption('#s1-pick-r', state);
  } else {
    await page.selectOption('#s1-pick-m', state);
  }
  await page.waitForSelector('.s1-in__body');
  await page.evaluate(p => { window.__props = p; }, PROPS);
  const sig = await page.evaluate(signature);
  await page.close();
  return sig;
}

async function appState(browser, width, scheme, state) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce'});
  const page = await context.newPage();
  await page.route('**/api/me', route => (state === 'signing' ? undefined : route.fulfill({status: 401, body: '{}'})));
  if (state === 'ended') await page.addInitScript(() => localStorage.setItem('topend.signedIn', '1'));
  if (state === 'refused') await context.addCookies([{name: 'te_refused', value: encodeURIComponent(STRANGER), url: APP}]);
  const q = state === 'refused' ? '/?signin=refused' : state === 'unavailable' ? '/?signin=unavailable' : '/';
  await page.goto(APP + q);
  await page.waitForSelector(`.s1-in[data-state="${state}"]`);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(p => { window.__props = p; }, PROPS);
  const sig = await page.evaluate(signature);
  await context.close();
  return sig;
}

const PX = /^-?\d+(\.\d+)?px$/;
const PX_TOLERANCE = 0.5;
function sameValue(k, a) {
  if (k === a) return true;
  if (!PX.test(k ?? '') || !PX.test(a ?? '')) return false;
  return Math.abs(parseFloat(k) - parseFloat(a)) <= PX_TOLERANCE;
}

function diff(kit, app, where) {
  const out = [];
  if (!kit || !app) return [`${where}: screen missing (kit ${!!kit}, app ${!!app})`];
  for (const k of ['ring', 'level', 'ground']) if (kit[k] !== app[k]) out.push(`${where}: ${k} kit=${kit[k]} app=${app[k]}`);
  if (Math.min(kit.columns, 2) !== Math.min(app.columns, 2)) out.push(`${where}: layout columns kit=${kit.columns} app=${app.columns}`);
  if (kit.rows.length !== app.rows.length) out.push(`${where}: ${kit.rows.length} kit elements vs ${app.rows.length} app elements`);
  kit.rows.forEach((k, i) => {
    const a = app.rows[i];
    if (!a) return;
    for (const f of ['tag', 'cls', 'text']) if (k[f] !== a[f]) out.push(`${where} #${i}: ${f} kit="${k[f]}" app="${a[f]}"`);
    for (const p of Object.keys(k.style)) if (!sameValue(k.style[p], a.style[p])) out.push(`${where} #${i} ${k.tag}: ${p} kit=${k.style[p]} app=${a.style[p]}`);
  });
  return out;
}

let failures = [];
const browser = await chromium.launch();
try {
  await waitForServer();
  for (const width of WIDTHS) for (const scheme of SCHEMES) for (const state of STATES) {
    const where = `${state} @${width} ${scheme}`;
    const [kit, app] = [await kitState(browser, width, scheme, state), await appState(browser, width, scheme, state)];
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
