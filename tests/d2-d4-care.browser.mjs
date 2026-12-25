import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4197), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}/step3/index.html`;
const PAGES = 4;
const PROPS = ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'background-image', 'box-shadow', 'min-height', 'border-radius', 'text-align', 'padding-left', 'padding-top', 'row-gap', 'column-gap', 'grid-template-columns'];
const WEEKDAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

// ---------- the drawn states, reached in the app by the owner's own steps ----------
const button = (page, name) => page.locator('#ca-part, dialog').getByRole('button', {name, exact: true});
const pick = (page, role, name) => page.locator('#ca-part').getByRole(role, {name, exact: true}).check();
const fill = async (page, fields) => { for (const [id, value] of Object.entries(fields)) await page.locator('#' + id).fill(value); };
const add = page => button(page, 'Add medication or supplement').click();
const course = async page => {
  await add(page);
  await fill(page, {'f-name': 'Prednisolone', 'f-amount': '10', 'f-purpose': 'Course from the doctor', 'f-note': 'With breakfast', 'tm-morning': '07:30', 'f-end': '2027-01-12'});
  await pick(page, 'checkbox', 'Bedtime');
  await button(page, 'Add a dose step').click();
  await fill(page, {'ma-0': '5'});
};
const STATES = {
  care: {},
  'care-ended': {act: page => page.locator('#ca-fold-ended').click()},
  'care-empty': {plans: () => []},
  'care-loading': {read: () => {}, wait: '[aria-busy="true"]'},
  'care-failed': {read: route => route.fulfill({status: 503, body: ''}), wait: '.s1-note'},
  'care-offline': {act: page => page.context().setOffline(true)},
  stop: {act: page => button(page, 'Stop Magnesium').click(), wait: 'dialog'},
  remove: {act: async page => { await button(page, 'Stop Magnesium').click(); await button(page, 'Remove it instead').click(); }, wait: 'dialog'},
  saved: {act: async page => { await button(page, 'Change Vitamin D').click(); await button(page, 'Save the change').click(); }, wait: '.te-toast'},
  'plan-new': {act: add},
  'plan-days': {act: async page => {
    await add(page);
    await pick(page, 'radio', 'Supplement');
    await fill(page, {'f-name': 'Vitamin K2', 'f-amount': '100', 'f-note': 'With lunch'});
    await page.locator('#f-unit').selectOption('µg');
    await pick(page, 'radio', 'Chosen weekdays');
    for (const day of ['Monday', 'Wednesday', 'Friday']) await pick(page, 'checkbox', day);
    await page.locator('#pt-morning').uncheck();
    await pick(page, 'checkbox', 'Midday');
  }},
  'plan-every': {act: async page => {
    await add(page);
    await pick(page, 'radio', 'Supplement');
    await fill(page, {'f-name': 'Vitamin B12', 'f-amount': '500'});
    await page.locator('#f-unit').selectOption('µg');
    await pick(page, 'radio', 'Every few days');
  }},
  'plan-course': {act: course},
  'plan-need': {act: async page => { await add(page); await fill(page, {'f-name': 'Ibuprofen', 'f-amount': '400', 'f-purpose': 'Headache'}); await pick(page, 'radio', 'As needed'); }},
  'plan-change': {
    plans: plans => plans.map(p => p.id !== 'cet' ? p : {...p, versions: [{...p.versions[0], doses: [{day: p.start, amount: 5}]}, {...p.versions[0], versionId: 'cet-2', from: '2026-11-23'}]}),
    act: async page => { await button(page, 'Change Cetirizine').click(); await page.locator('#ca-fold-versions').click(); },
  },
  'plan-errors': {act: async page => { await add(page); await pick(page, 'radio', 'Chosen weekdays'); await page.locator('#pt-morning').uncheck(); await fill(page, {'f-end': '2026-12-21'}); await button(page, 'Save the plan').click(); }, wait: '.ca-err'},
  'plan-saving': {write: () => {}, act: async page => { await course(page); await button(page, 'Save the plan').click(); }, wait: '[data-act="ca-save"]:disabled'},
  'plan-failed': {write: route => route.fulfill({status: 503, body: ''}), act: async page => { await course(page); await button(page, 'Save the plan').click(); }, wait: '[role="alert"]'},
  'routine-new': {act: page => button(page, 'Add a care routine').click()},
  'routine-change': {act: page => button(page, 'Change Teeth').click()},
  'routine-errors': {act: async page => { await button(page, 'Add a care routine').click(); await button(page, 'Save the routine').click(); }, wait: '.ca-err'},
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

// Every visible element of the screen, the sheet and the message. The screen is measured from its own top, so a scroll does not count.
function signature(props) {
  const part = document.querySelector('.s1-main .nu-part'), top = part.getBoundingClientRect();
  return [part, document.querySelector('dialog'), document.querySelector('.te-toast')].filter(Boolean).flatMap(box => [box, ...box.querySelectorAll('*')]).filter(el => el.checkVisibility() && el.getClientRects().length && el.tagName !== 'OPTION').map(el => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), from = part.contains(el) ? top : {x: 0, y: 0};
    return {
      name: `${el.tagName.toLowerCase()}.${[...el.classList].sort().join('.')}`,
      text: el.children.length ? '' : el.textContent.replace(/\s+/g, ' ').trim(),
      value: el.matches('input[type="radio"], input[type="checkbox"]') ? String(el.checked) : el.matches('input, select') ? `${el.value}|${el.placeholder || ''}` : '',
      state: `${el.disabled ? 'disabled ' : ''}${el.getAttribute('aria-invalid') || ''}`,
      label: el.getAttribute('aria-label') || '',
      box: {x: r.x - from.x, y: r.y - from.y, width: r.width, height: r.height},
      style: Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)])),
    };
  });
}

// The drawing's plans as the service answers them.
const answerOf = (plans, today) => plans.map(p => ({
  id: p.id, kind: p.kind, name: p.name, purpose: p.purpose || null, start: p.start, ended: !!p.versions[0].end && p.versions[0].end < today,
  versions: p.versions.map((v, i) => ({
    versionId: `${p.id}-${i + 1}`, from: v.from, countedFrom: v.freq === 'every' ? v.from : null, kind: p.kind, name: p.name, purpose: p.purpose || null, note: v.note || null, unit: v.unit || null,
    doses: v.doses.map(([day, amount]) => ({day, amount})), schedule: v.freq, weekdays: v.days.map(d => WEEKDAYS[d]), every: v.freq === 'every' ? v.every : null,
    parts: v.parts.map(([part, time]) => ({part, time: time || null})), end: v.end || null, steps: v.steps.map(([id, text]) => ({id, text})),
  })),
}));

async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await page.evaluate(async () => { document.querySelector('.s1-main').scrollTop = 0; await Promise.race([Promise.allSettled(document.getAnimations().map(a => a.finished)), new Promise(ok => setTimeout(ok, 1000))]); });
}

async function shot(browser, state, width, scheme, side, data) {
  const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block'});
  try {
    const page = await context.newPage(), how = STATES[state];
    page.setDefaultTimeout(15000);
    if (side === 'kit') {
      await page.goto(`${KIT}#${state}.${scheme}`);
      await page.waitForSelector('html[data-ready="1"]');
      if (['stop', 'remove', 'saved'].includes(state)) await page.waitForSelector('dialog, .te-toast');
    } else {
      const json = (route, body) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)});
      let opened = false;
      await page.route('**/api/me', route => json(route, {email: 'owner@example.com'}));
      await page.route('**/api/nutrition/profile', route => json(route, {zone: 'Europe/Berlin'}));
      await page.route('**/api/care/plans**', route => {
        if (route.request().method() !== 'GET') return how.write ? how.write(route) : json(route, {});
        if (opened && how.read) return how.read(route);
        return json(route, {today: data.today, zone: 'Europe/Berlin', plans: how.plans ? how.plans(data.plans) : data.plans});
      });
      await page.goto(APP + '/');
      await page.getByRole('button', {name: 'More', exact: true}).filter({visible: true}).click();
      opened = true;
      await page.getByRole('button', {name: /^Plans and care/}).click();
      await page.waitForSelector(how.read ? how.wait : '#ca-part .ca-grid, #ca-part .te-empty');
      if (how.act) await how.act(page);
      if (state === 'care-offline') await page.waitForSelector('.s1-off');
      if (how.wait) await page.waitForSelector(how.wait);
    }
    await settle(page);
    if (process.env.SHOTS) await page.screenshot({path: path.join(process.env.SHOTS, `${state}-${width}-${scheme}-${side}.png`)});
    return await page.evaluate(signature, PROPS);
  } finally {
    await context.close();
  }
}

const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k) && PX.test(a) && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5);
const near = (k, a) => { const [x, y] = [k.split(' '), a.split(' ')]; return x.length === y.length && x.every((v, i) => equal(v, y[i])); };

function diff(drawn, built, where) {
  const at = drawn.findIndex((k, i) => k.name !== built[i]?.name);
  if (at >= 0 || drawn.length !== built.length) return [`${where}: ${drawn.length} elements drawn, ${built.length} built, apart from #${at}: drawn ${drawn[at]?.name} "${drawn[at]?.text}", built ${built[at]?.name} "${built[at]?.text}"`];
  return drawn.flatMap((k, i) => {
    const a = built[i], out = [];
    for (const f of ['text', 'value', 'state', 'label']) if (k[f] !== a[f]) out.push(`${f} drawn="${k[f]}" built="${a[f]}"`);
    for (const p of PROPS) if (!near(k.style[p], a.style[p])) out.push(`${p} drawn=${k.style[p]} built=${a.style[p]}`);
    for (const p of ['x', 'y', 'width', 'height']) if (Math.abs(k.box[p] - a.box[p]) > 1) out.push(`${p} drawn=${k.box[p]} built=${a.box[p]}`);
    return out.map(line => `${where} #${i} ${k.name}: ${line}`);
  });
}

let failures = [];
let browser = null;
try {
  await Promise.all([waitFor(APP + '/index.html'), waitFor(KIT)]);
  browser = await chromium.launch({args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean)});
  const page = await browser.newPage();
  await page.goto(`${KIT}#care.dark`);
  const data = await page.evaluate(async () => { const {PLANS, TODAY} = await import('./data.js'); return {plans: PLANS, today: TODAY}; });
  await page.close();
  data.plans = answerOf(data.plans, data.today);
  const wanted = process.argv.slice(2), jobs = Object.keys(STATES).filter(s => !wanted.length || wanted.includes(s)).flatMap(state => [375, 1440].flatMap(width => ['dark', 'light'].map(scheme => [state, width, scheme])));
  await Promise.all(Array.from({length: PAGES}, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [state, width, scheme] = job, where = `${state} @${width} ${scheme}`;
      let wrong;
      try {
        const [drawn, built] = [await shot(browser, state, width, scheme, 'kit'), await shot(browser, state, width, scheme, 'app', data)];
        wrong = diff(drawn, built, where);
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
