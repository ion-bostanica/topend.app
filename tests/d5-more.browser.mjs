import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const load = createRequire(path.join(web, 'package.json'));
const {chromium} = load('@playwright/test');
const AxeBuilder = load('@axe-core/playwright').default;
const PORT = Number(process.env.WEB_PORT || 4195), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}/step5/index.html`;
const WIDTHS = [375, 1440, 2550];
const SCHEMES = ['dark', 'light'];
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'min-height', 'border-radius', 'text-align', 'padding-left', 'padding-top', 'row-gap', 'column-gap'];
const PARTS = '.s1-main, .s1-main .nu-part, .top, .top .title, .top .te-small, .mo-grid, .mo-grid > nav, .mo-grid > section, .mo-grid .blk, .mo-grid .heading, .mo-grid .blk p, .mo-grid ul, .te-band, .te-band b, .te-band small, .s1-side, .s1-nav button, .s1-tabs, .s1-tabs > button, .tab-log';
// The side rail's own text is left out: the app names the account for screen readers there, the drawing does not.
// The plans the drawing holds: five and two that run, and one that has ended.
const PLANS = [...Array.from({length: 5}, (_, i) => ({id: `p${i}`, kind: i < 3 ? 'medication' : 'supplement', name: `Plan ${i}`, ended: false})),
  ...Array.from({length: 2}, (_, i) => ({id: `r${i}`, kind: 'routine', name: `Routine ${i}`, ended: false})), {id: 'old', kind: 'medication', name: 'Old', ended: true}];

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

// Dependency tracking comes with a plan of its own, and step 5 is live only with it: until then its band is absent and four of seven steps are live (R157).
function asBuilt() {
  document.querySelector('.mo-grid [data-to="track"]').remove();
  // The line break between the two columns is not drawn, but it would count as text.
  for (const x of [...document.querySelector('.mo-grid').childNodes]) if (x.nodeType === 3 && !x.data.trim()) x.remove();
  const put = (el, text) => { el.textContent = text; };
  put(document.querySelector('.mo-grid nav small'), '5 plans and 2 routines');
  put(document.querySelector('.mo-grid .blk p'), '4 of 7 steps are live. Goals, habits and dependencies come next.');
  for (const [i, word, lv] of [[4, 'Next', 0.12], [5, 'Ahead', 0]]) {
    const step = document.querySelectorAll('.mo-grid ul .te-band')[i];
    step.style.setProperty('--lv', lv);
    put(step.querySelector('small'), word);
  }
}

function signature([parts, props]) {
  return [...document.querySelectorAll(parts)].filter(el => el.getClientRects().length > 0).map(el => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    return {
      name: `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`,
      text: el.matches('.s1-side') ? '' : el.textContent.replace(/\s+/g, ' ').trim(),
      now: el.getAttribute('aria-current') || '',
      level: el.classList.contains('te-band') ? cs.getPropertyValue('--lv').trim() : '',
      box: {x: r.x, y: r.y, width: r.width, height: r.height},
      style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)])),
    };
  });
}

async function shot(browser, width, scheme, side) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block'});
  const page = await context.newPage();
  let axe = [];
  if (side === 'kit') {
    await page.goto(`${KIT}#more.${scheme}`);
    await page.waitForSelector('html[data-ready="1"]');
    await page.evaluate(asBuilt);
  } else {
    const json = (route, body) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)});
    await page.route('**/api/me', route => json(route, {email: 'owner@example.com'}));
    await page.route('**/api/nutrition/profile', route => json(route, {zone: 'Europe/Berlin'}));
    await page.route('**/api/care/plans', route => json(route, {today: '2026-12-23', zone: 'Europe/Berlin', plans: PLANS}));
    await page.route('**/api/habits/today', route => json(route, {today: '2026-12-23', zone: 'Europe/Berlin', habits: []}));
    await page.goto(APP + '/');
    await page.waitForSelector('.s1-app[data-state="home"]');
    await page.getByRole('button', {name: 'More', exact: true}).filter({visible: true}).click();
    await page.getByText('5 plans and 2 routines').waitFor();
  }
  await page.waitForSelector('.mo-grid');
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  const sig = await page.evaluate(signature, [PARTS, PROPS]);
  if (side === 'app') axe = (await new AxeBuilder({page}).withTags(WCAG).analyze()).violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`);
  if (process.env.SHOTS) await page.screenshot({path: path.join(process.env.SHOTS, `more-${width}-${scheme}-${side}.png`)});
  await context.close();
  return {sig, axe};
}

const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k) && PX.test(a) && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);

function diff(drawn, built, where) {
  if (drawn.length !== built.length) return [`${where}: ${drawn.length} elements drawn, ${built.length} built`];
  return drawn.flatMap((k, i) => {
    const a = built[i], out = [];
    for (const f of ['name', 'text', 'now', 'level']) if (k[f] !== a[f]) out.push(`${f} drawn="${k[f]}" built="${a[f]}"`);
    for (const p of PROPS) if (!equal(k.style[p], a.style[p])) out.push(`${p} drawn=${k.style[p]} built=${a.style[p]}`);
    for (const p of ['x', 'y', 'width', 'height']) if (Math.abs(k.box[p] - a.box[p]) > 1) out.push(`${p} drawn=${k.box[p]} built=${a.box[p]}`);
    return out.map(line => `${where} #${i} ${k.name}: ${line}`);
  });
}

let failures = [];
let browser = null;
try {
  await Promise.all([waitFor(APP + '/index.html'), waitFor(KIT)]);
  browser = await chromium.launch({args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean)});
  for (const width of WIDTHS) for (const scheme of SCHEMES) {
    const where = `more @${width} ${scheme}`, drawn = await shot(browser, width, scheme, 'kit'), built = await shot(browser, width, scheme, 'app');
    const wrong = [...diff(drawn.sig, built.sig, where), ...built.axe.map(v => `${where} accessibility ${v}`)];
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
