import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4271), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}/step6/index.html`;
const PAGES = 4, WIDTHS = [375, 1440, 2550], SCHEMES = ['dark', 'light'], ZONE = 'Europe/Berlin';
const NOW = '2027-01-07T06:20:00Z';
const PROPS = ['display', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'background-image', 'box-shadow', 'min-height', 'border-radius', 'text-align', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom', 'row-gap', 'column-gap', 'opacity', '--lv'];
const BLOCK = '#sl-part .pl-sec, .nu-part > .pl-sec', WHOLE = '.nu-part', SHEET = 'dialog .sheet';
const {week: {confirmed: [{about: {builtFrom: BUILT}}]}} = JSON.parse(fs.readFileSync(path.join(web, 'tests/fixtures/plans.json'), 'utf8'));
const GARMIN = JSON.parse(fs.readFileSync(path.join(web, 'tests/fixtures/garmin.json'), 'utf8')).connected;

// ---------- the drawn states ----------
// act: the owner's steps in the app, from Body. part: what is compared, without it the block. read: what the service answers in place of the plans.
// before: how the answer stood before the last step, write: what that step is answered with.
const body = page => page.locator('#sl-part .pl-sec');
const press = (page, name) => body(page).getByRole('button', {name, exact: true}).click();
const ask = {part: SHEET, act: page => press(page, 'Ask for a week plan')}, block = {act: async () => {}};
const proposal = {part: WHOLE, act: page => press(page, 'Open the plan')};
const unfold = {act: page => body(page).locator('.pl-main summary').click()};
const status = (code, answer) => route => route.fulfill({status: code, contentType: 'application/json', body: JSON.stringify(answer)});
// The session that is changed, the value put in without the focus, as the drawing does it, and the plan as it was before.
const THURSDAY = 'Change Intervals, Thursday 14 January at 18:00';
const edit = async page => { await press(page, 'Open the plan'); await page.locator('#wk-part').getByRole('button', {name: 'Edit', exact: true}).click(); };
const form = name => async page => { await edit(page); await page.locator('#wk-part').getByRole('button', {name, exact: true}).click(); };
const put = (page, values) => page.evaluate(all => { for (const [id, value] of Object.entries(all)) { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('input', {bubbles: true})); } }, values);
const told = (page, text) => page.locator('#ses-rules').getByText(text).waitFor();
const unchanged = plans => { const was = structuredClone(plans); for (const d of was.waiting.week.days) for (const s of d.sessions) if (s.byOwner) Object.assign(s, {start: '18:00', reason: 'As the AI wrote it.', byOwner: null}); return was; };
const STATES = {
  week: block, 'week-none': block, 'week-noaim': block, 'week-careonly': block, 'week-earlier': unfold, 'week-nowatch': unfold, 'week-notoday': block, 'week-norules': block,
  ask, 'ask-first': ask, 'ask-waits': {part: SHEET, act: page => press(page, 'Ask for a week plan')},
  writing: block, 'writing-again': block, 'writing-back': block,
  'proposal-waits': block, proposal, 'proposal-replaces': proposal, 'proposal-first': proposal, 'proposal-planned': proposal,
  'no-rule': block, 'no-part': block, 'no-answer': block, 'no-slow': block, 'no-restart': block,
  'week-next': block, next: {part: WHOLE, act: page => body(page).getByRole('button', {name: /^Next week/}).click()},
  'week-over': block, 'week-gone': block, removed: block,
  clash: {
    before: plans => { const [week] = plans.confirmed; return {...plans, waiting: {week: {about: {...week.about, id: 'prop'}, days: plans.days.filter(d => d.plan && d.date >= plans.today).map(({date, type, sessions}) => ({date, type, sessions}))}}}; },
    write: status(409, {code: 'changed', at: '2027-01-07T06:12:00Z'}),
    act: async page => { await press(page, 'Open the plan'); await page.locator('#wk-part').getByRole('button', {name: 'Confirm', exact: true}).click(); await body(page).locator('.s1-note').waitFor(); },
  },
  'week-loading': {read: () => {}, busy: true, act: async () => {}},
  'week-failed': {read: status(500, {}), act: async () => {}},
  'week-offline': {act: async (page, context) => { await context.setOffline(true); await body(page).getByText('Plans need a connection.').waitFor(); }},
  edit: {part: WHOLE, act: edit},
  'edit-week': {part: WHOLE, act: page => press(page, 'Change the plan')},
  'edit-open': {act: async page => { await press(page, 'Change the plan'); await page.locator('#wk-part').getByRole('button', {name: 'Body', exact: true}).click(); await body(page).getByText('Open the change').waitFor(); }},
  'edit-form': {part: SHEET, act: async page => { await form(THURSDAY)(page); await told(page, 'Keeps every rule'); }},
  'edit-add': {part: SHEET, act: form('Add a session on Friday 15 January')},
  'edit-errors': {part: SHEET, act: async page => { await form(THURSDAY)(page); await put(page, {'ses-kind': '', 'ses-min': '0'}); await page.locator('#ses-save').click(); await page.locator('#ses-min-e').waitFor(); }},
  'edit-form-breaks': {part: SHEET, act: async page => { await form(THURSDAY)(page); await told(page, 'Keeps every rule'); await put(page, {'ses-time': '21:30'}); await told(page, 'This breaks your rule'); }},
  'edit-breaks': {part: WHOLE, before: unchanged, write: status(201, {}), act: async page => { await form(THURSDAY)(page); await put(page, {'ses-time': '21:30'}); await page.locator('#ses-save').click(); await page.locator('#wk-part .pl-two.is-bad').waitFor(); }},
  remove: {part: SHEET, act: page => press(page, 'Remove the plan')},
};

// In the drawing's page: its plans, in the shape in which the service answers them (OverviewController).
async function answersOf(builtFrom) {
  const {S} = await import('./bits.js'), {TODAY, MONDAY, NEXT, shift, typeOf, ruleText} = await import('./data.js'), {recorded} = await import('./week.js');
  const KIND = {Run: 'running', Strength: 'strength_training', Walk: 'walking'}, pad = x => String(x).padStart(2, '0');
  // "Wed 6 Jan at 19:40" and "07:20" of today, by a clock one hour ahead of UTC.
  const iso = text => { const [, d, time] = /(?:(\d+) Jan at )?(\d\d:\d\d)$/.exec(text); return new Date(`2027-01-${pad(d || +TODAY.slice(8))}T${time}:00+01:00`).toISOString(); };
  const aimOf = s => ({kind: S.aims[s.aim]?.kind.toLowerCase() || s.was || 'goal', id: s.aim});
  const session = s => ({start: s.time, kind: s.kind, minutes: +s.min, effort: s.effort, reason: s.why || null, aim: aimOf(s), stays: !!s.stays, byOwner: s.by ? {at: iso(s.by), added: s.by.startsWith('Added')} : null});
  const activity = text => { const parts = text.split(', '), km = parts.find(p => p.endsWith(' km')); return {kind: KIND[parts[0]], start: parts.at(-1), seconds: parseInt(parts[1], 10) * 60, meters: km ? parseFloat(km) * 1000 : null}; };
  const told = d => { const r = recorded(d); return d > TODAY ? null : r === 'wait' || !r ? {state: 'nothingYet', activities: []} : {state: r.length ? 'recorded' : 'nothing', activities: r.map(activity)}; };
  const typed = l => typeOf(l).toLowerCase(), kept = rules => rules.map(r => ({id: r.id, words: ruleText(r), checked: r.type !== 'text'}));
  const aims = Object.entries(S.aims).map(([id, a]) => ({aim: {kind: a.kind.toLowerCase(), id}, state: 'active', name: a.kind === 'Goal' ? a.name : null, text: a.kind === 'Goal' ? null : a.name, measure: 'typed'}));
  const about = (id, p) => { const [, min, s] = /(?:(\d+) min )?(\d+) s/.exec(p.made.took); return {id, kind: 'week', versionId: `${id}-1`, seen: null, rules: kept(p.rules || S.rules), overridden: (p.over || []).map(o => ({id: o.id, at: iso(o.at)})), reason: null, builtFrom, aims: aims.map(a => a.aim), model: p.made.model, seconds: (+min || 0) * 60 + +s, answers: p.made.times, touched: false}; };
  const confirmed = (id, p, days) => ({about: about(id, p), dates: Object.keys(days).sort(), confirmedAt: iso(p.at || '07:20'), changedAt: p.changed ? iso(p.changed) : null, before: null});
  const sure = {...S.past, ...S.week?.days}, next = S.next?.days || {}, {week: asking} = S.asking, {week: none} = S.none, END = {rule: 'rule', part: 'part', silent: 'silent', slow: 'slow', restart: 'restart'};
  const span = of => of === 'next' ? {first: NEXT, last: shift(NEXT, 6)} : {first: TODAY, last: shift(NEXT, -1)};
  return {
    plans: {
      today: TODAY, zone: 'Europe/Berlin', aims, hidden: S.hidden.length > 0,
      days: Array.from({length: 14}, (_, i) => shift(MONDAY, i)).map(date => { const l = sure[date] || next[date]; return {date, plan: l ? (sure[date] ? 'week' : 'next') : null, type: l ? typed(l) : null, sessions: l ? l.map(session) : null, recorded: l || date === TODAY ? told(date) : null}; }),
      confirmed: [...(S.week || S.past ? [confirmed('week', S.week || {made: {model: 'm', took: '1 s', times: 1}}, sure)] : []), ...(S.next ? [confirmed('next', S.next, next)] : [])],
      waiting: S.prop ? {week: {about: about('prop', S.prop), days: Object.keys(S.prop.days).sort().map(date => ({date, type: typed(S.prop.days[date]), sessions: S.prop.days[date].map(session)}))}} : {},
      running: asking ? {week: {id: 'r', ...span(asking.of), askedAt: iso(asking.at)}} : {},
      outcomes: none ? {week: {id: 'r', ...span(none.of), askedAt: iso('07:15'), end: END[none.why], rule: none.why === 'rule' ? ruleText(S.rules.find(r => r.id === none.rule)) : null}} : {},
    },
    rules: {rules: kept(S.rules)},
    goals: {goals: [], habits: S.hidden.map(text => ({text, measure: 'plan'}))},
  };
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

// Every visible element of the part, placed from the part's own corner. What a closed fold holds is not visible.
function signature([selector, props]) {
  const seen = el => el.getClientRects().length && el.checkVisibility(), box = [...document.querySelectorAll(selector)].find(seen), at = box.getBoundingClientRect();
  return [box, ...box.querySelectorAll('*')].filter(el => seen(el) && !el.classList.contains('te-sr')).map(el => {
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
  await page.route('**/api/wearable/garmin', route => json(route, GARMIN));
  await page.route('**/api/wearable/days?*', route => {
    const q = new URL(route.request().url()).searchParams, days = [];
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += 86400000) days.push({date: new Date(at).toISOString().slice(0, 10), savedAt: null, complete: false, night: null, napMin: null, hrv: null, bodyBattery: null, restingHeartRate: null, activities: []});
    return json(route, days);
  });
  await page.route('**/api/goals', route => json(route, data.goals));
  await page.route('**/api/planning/rules', route => json(route, data.rules));
  await page.route('**/api/planning/check', route => {
    const late = route.request().postDataJSON().days.flatMap(d => d.sessions).find(s => s.start === '21:30'), rule = data.rules.rules.find(r => r.id === 'r4');
    return json(route, {broken: late ? [{id: rule.id, words: rule.words, why: `${late.kind} on Thursday 14 January is at 21:30, for ${late.minutes} minutes.`}] : []});
  });
  let plans = how.before ? how.before(data.plans) : data.plans;
  await page.route('**/api/planning', route => how.read ? how.read(route) : json(route, plans));
  await page.route('**/api/planning/plans/*/versions', route => { plans = data.plans; return how.write(route); });
  await page.goto(APP + '/');
  await page.waitForSelector('.s1-app[data-state="home"] #s1-h');
  await page.locator('nav[aria-label="Main"]').filter({visible: true}).getByRole('button', {name: 'Body', exact: true}).click();
  await page.waitForSelector(`#sl-part .pl-sec${how.busy ? '' : ':not(:has([aria-busy]))'}`);
  await how.act(page, context);
}

async function shot(browser, state, width, scheme, side, data) {
  const context = await browser.newContext({viewport: {width, height: 1600}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: ZONE});
  try {
    const page = await context.newPage(), how = STATES[state], part = how.part || BLOCK;
    page.setDefaultTimeout(15000);
    let answers = null;
    if (side === 'kit') {
      await page.goto(`${KIT}#${state}.${scheme}`);
      await page.waitForSelector('html[data-ready="1"]');
      answers = await page.evaluate(answersOf, BUILT);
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
