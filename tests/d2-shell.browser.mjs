import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4182), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`;
// The menu as step 5 draws it. The notes and the account sheet are drawn in step 1 only.
const FRAME_KIT = `http://127.0.0.1:${KIT_PORT}/step5/index.html`;
const NOTES_KIT = pathToFileURL(path.join(repo, 'docs/design/2026-12-13-first-release-step1/D2-app-shell/index.html')).href + '#home';
const PAGES = 4;
const WIDTHS = [375, 390, 1440, 2550];
const SCHEMES = ['dark', 'light'];
const OWNER = 'owner@example.com';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'min-height', 'border-radius', 'padding-left', 'padding-right'];

const MENU = '.s1-off, .s1-off *, .s1-bar, .s1-bar .s1-who, .s1-side, .s1-side .s1-nav, .s1-side button, .s1-side .s1-who :not(.te-sr), .s1-tabs, .s1-tabs button';
const NOTE = '.s1-main > .s1-note, .s1-main > .s1-note *';
// Since 2026-12-23 (docs/design/2026-12-23-laptop-layouts) the second button in a note stands on the ground colour.
const changed = (name, prop) => name === 'button.te-btn.te-btn--small' && prop === 'background-color';
const SHEET = '.te-sheet h2, .te-sheet .s1-mail, .te-sheet button';
// tab: the part of the app that is open; band: the screen opened from More; drawn: the state of the step 5 kit, or of the step 1 kit for a note or the sheet.
const STATES = {
  nutrition: {drawn: 'nutrition', tab: 'Nutrition', parts: MENU, sized: true},
  body: {drawn: 'body', tab: 'Body', parts: MENU, sized: true},
  goals: {drawn: 'goals', tab: 'Goals', parts: MENU, sized: true},
  more: {drawn: 'more', tab: 'More', parts: MENU, sized: true},
  track: {drawn: 'track', tab: 'More', band: 'dependency', parts: MENU, sized: true},
  offline: {drawn: 'offline', tab: 'Goals', parts: MENU, sized: true},
  unreachable: {note: 'unreachable', parts: NOTE},
  install: {note: 'install', parts: NOTE},
  installios: {note: 'installios', parts: NOTE},
  account: {note: 'home', parts: SHEET},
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

function signature([parts, props]) {
  return [...document.querySelectorAll(parts)].filter(el => el.getClientRects().length).map(el => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    return {
      name: `${el.tagName.toLowerCase()}.${[...el.classList].filter(c => c !== 'te-rise').sort().join('.')}`,
      text: [...el.childNodes].filter(x => x.nodeType === 3).map(x => x.data).join('').replace(/\s+/g, ' ').trim(),
      state: `${el.getAttribute('aria-current') || ''}|${el.getAttribute('aria-label') || ''}`,
      box: {x: r.x, y: r.y, width: r.width, height: r.height},
      style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)])),
    };
  });
}

async function openKit(page, {drawn, note}, width, scheme, state) {
  if (drawn) {
    await page.goto(`${FRAME_KIT}#${drawn}.${scheme}`);
    await page.waitForSelector('html[data-ready="1"]');
    return;
  }
  await page.goto(NOTES_KIT);
  await page.waitForSelector('.s1-app');
  if (width >= 1440) await page.locator('#s1w-wide').check({force: true});
  await page.selectOption(width > 760 ? '#s1-pick-r' : '#s1-pick-m', note);
  await page.waitForSelector('.s1-app');
  if (state === 'account') await page.locator('.s1-who').filter({visible: true}).first().click();
}

async function openApp(page, {tab, band}, state) {
  const json = (route, body, status = 200) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
  await page.addInitScript(email => { localStorage.setItem('topend.signedIn', '1'); localStorage.setItem('topend.email', email); }, OWNER);
  await page.route('**/api/**', route => json(route, {}, 404));
  await page.route('**/api/me', route => state === 'unreachable' ? route.abort('connectionrefused') : json(route, {email: OWNER}));
  await page.route('**/api/nutrition/profile', route => json(route, {zone: 'Europe/Berlin'}));
  await page.goto(APP + '/');
  await page.waitForSelector('.s1-app:not(.s1-app--ob)');
  if (state === 'offline') { await page.context().setOffline(true); await page.waitForSelector('.s1-off'); }
  if (tab) {
    const button = page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: tab, exact: true});
    await button.click();
    await page.locator('nav [aria-current="page"]', {hasText: tab}).filter({visible: true}).waitFor();
  }
  if (band) {
    await page.locator(`.mo-grid [data-id="${band}"]`).click();
    await page.waitForSelector('#dp-part');
  }
  if (state === 'install') await page.evaluate(() => { const e = new Event('beforeinstallprompt', {cancelable: true}); e.prompt = async () => {}; e.userChoice = Promise.resolve({outcome: 'dismissed'}); dispatchEvent(e); });
  if (state === 'account') await page.locator('.s1-who').filter({visible: true}).first().click();
}

async function shot(browser, state, width, scheme, side) {
  const how = STATES[state];
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', userAgent: state === 'installios' ? IPHONE : undefined});
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    if (side === 'kit') await openKit(page, how, width, scheme, state); else await openApp(page, how, state);
    await page.locator(how.parts).filter({visible: true}).first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await page.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().map(a => a.finished)), new Promise(ok => setTimeout(ok, 1000))]));
    return await page.evaluate(signature, [how.parts, PROPS]);
  } finally {
    await context.close();
  }
}

const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k) && PX.test(a) && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

function diff(drawn, built, sized, where) {
  const at = drawn.findIndex((k, i) => k.name !== built[i]?.name);
  if (!drawn.length || at >= 0 || drawn.length !== built.length) return [`${where}: ${drawn.length} elements drawn, ${built.length} built, apart from #${at}: drawn ${drawn[at]?.name} "${drawn[at]?.text}", built ${built[at]?.name} "${built[at]?.text}"`];
  return drawn.flatMap((k, i) => {
    const a = built[i], out = [];
    for (const f of ['text', 'state']) if (k[f] !== a[f]) out.push(`${f} drawn="${k[f]}" built="${a[f]}"`);
    for (const p of PROPS) if (!changed(k.name, p) && !equal(k.style[p], a.style[p])) out.push(`${p} drawn=${k.style[p]} built=${a.style[p]}`);
    if (sized) for (const p of Object.keys(k.box)) if (Math.abs(k.box[p] - a.box[p]) > 1) out.push(`${p} drawn=${k.box[p]} built=${a.box[p]}`);
    return out.map(text => `${where} #${i} ${k.name}: ${text}`);
  });
}

let failures = [];
let browser = null;
try {
  await Promise.all([waitFor(APP + '/index.html'), waitFor(FRAME_KIT)]);
  browser = await chromium.launch({args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean)});
  const wanted = process.argv.slice(2), jobs = Object.keys(STATES).filter(s => !wanted.length || wanted.includes(s)).flatMap(state => WIDTHS.flatMap(width => SCHEMES.map(scheme => [state, width, scheme])));
  await Promise.all(Array.from({length: PAGES}, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [state, width, scheme] = job, where = `${state} @${width} ${scheme}`;
      let wrong;
      try {
        wrong = diff(await shot(browser, state, width, scheme, 'kit'), await shot(browser, state, width, scheme, 'app'), STATES[state].sized, where);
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
