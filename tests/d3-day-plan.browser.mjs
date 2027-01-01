import {createRequire} from 'node:module';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(repo, 'web');
const {chromium} = createRequire(path.join(web, 'package.json'))('@playwright/test');
const PORT = Number(process.env.WEB_PORT || 4291), KIT_PORT = PORT + 1;
const APP = `http://127.0.0.1:${PORT}`, KIT = `http://127.0.0.1:${KIT_PORT}/step6/index.html`;
const PAGES = 4, WIDTHS = [375, 1440, 2550], SCHEMES = ['dark', 'light'], ZONE = 'Europe/Berlin';
const NOW = '2027-01-07T06:20:00Z';
const PROPS = ['display', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'background-color', 'background-image', 'box-shadow', 'min-height', 'border-radius', 'text-align', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom', 'row-gap', 'column-gap', 'opacity', '--lv'];
const BLOCK = '.pl-today', WHOLE = '.nu-part', SHEET = 'dialog .sheet';
// Today's own layout has other columns than the drawing, which shows the rest of Today in short, so there only these keep their size; on a phone everything does.
const PHONE = 375, FIXED = /\.(te-btn|te-tag|te-link)\b/;
const {week: {confirmed: [{about: {builtFrom: BUILT}}]}} = JSON.parse(fs.readFileSync(path.join(web, 'tests/fixtures/plans.json'), 'utf8'));

// ---------- the drawn states ----------
// act: the owner's steps in the app, from Today. part: what is compared, without it the block on Today. read: what the service answers in place of the plans.
// before: how the answer stood before the last step, write: what that step is answered with.
const part = page => page.locator('.nu-part');
const press = (page, name) => part(page).getByRole('button', {name, exact: true}).click();
const status = (code, answer) => route => route.fulfill({status: code, contentType: 'application/json', body: JSON.stringify(answer)});
const open = name => async page => { await press(page, name); await page.locator('#dy-part .pl-two').waitFor(); await page.waitForFunction(() => !document.querySelector('#dy-part [aria-busy]')); };
const block = {act: async () => {}}, proposal = {part: WHOLE, act: open('Open the day plan')}, done = open('Open my day plan');
// A plan that is written, or that was not, shows when the owner comes back to the day view from the plan that stood before.
const arrive = end => ({
  part: WHOLE, before: plans => ({...plans, running: {}, outcomes: {}}), write: status(201, {id: 'r', first: '2027-01-07', last: '2027-01-07', askedAt: NOW}),
  act: async page => { await press(page, 'Plan my day'); await page.locator('dialog').getByRole('button', {name: 'Plan my day', exact: true}).click(); await page.locator(`#dy-part ${end}`).waitFor(); },
});
const STATES = {
  today: block, 'today-rest': block, 'today-none': block, 'today-noaim': block, 'today-careonly': block, 'today-recorded': block, 'today-writing': block, 'today-waits': block, 'today-confirmed': block,
  'today-loading': {read: () => {}, loading: true},
  'today-failed': {read: status(500, {}), act: async () => {}},
  'today-offline': {act: async (page, context) => { await context.setOffline(true); await part(page).getByText('Plans need a connection.').waitFor(); }},
  'day-ask': {part: SHEET, act: page => press(page, 'Plan my day')},
  'day-writing': arrive('.pl-writing'), 'day-norule': arrive('.s1-note[role="status"]'), 'day-noanswer': arrive('.s1-note[role="status"]'),
  day: proposal, 'day-keeps': proposal, 'day-noweek': proposal, 'day-rest': proposal, 'day-bare': proposal, 'day-planned': proposal, 'day-nocare': proposal,
  'day-confirmed': {part: WHOLE, act: done},
  'day-change': {part: WHOLE, act: async page => { await done(page); await press(page, 'Change the plan'); }},
  'day-remove': {part: SHEET, act: async page => { await done(page); await press(page, 'Remove the plan'); }},
  'day-edit': {part: WHOLE, act: async page => { await proposal.act(page); await press(page, 'Edit'); }},
  'day-breaks': {part: WHOLE, act: async page => { await proposal.act(page); await part(page).locator('.pl-two.is-bad').waitFor(); await press(page, 'Edit'); }},
  'day-clash': {
    part: WHOLE, write: status(409, {code: 'changed', at: '2027-01-07T06:12:00Z'}),
    before: plans => { const day = plans.confirmed.find(p => p.about.kind === 'day'), {date, type, sessions} = plans.days.find(d => d.date === plans.today); return {...plans, confirmed: plans.confirmed.filter(p => p !== day), waiting: {day: {about: {...day.about, id: 'prop'}, days: [{date, type, sessions}]}}}; },
    act: async page => { await proposal.act(page); await press(page, 'Confirm'); await part(page).getByText('was changed on another device').waitFor(); },
  },
};

// In the drawing's page: its plans, its saved items and its day types, in the shape in which the service answers them.
async function answersOf(builtFrom) {
  const {S} = await import('./bits.js'), {TODAY, MONDAY, shift, typeOf, ruleText} = await import('./data.js'), {SETTINGS} = await import('./day.js'), {WALK} = await import('./data.js');
  const KIND = {Run: 'running', Strength: 'strength_training', Walk: 'walking'}, pad = x => String(x).padStart(2, '0');
  // "Wed 6 Jan at 19:40" and "07:20" of today, by a clock one hour ahead of UTC.
  const iso = text => { const [, d, time] = /(?:(\d+) Jan at )?(\d\d:\d\d)$/.exec(text); return new Date(`2027-01-${pad(d || +TODAY.slice(8))}T${time}:00+01:00`).toISOString(); };
  const aimOf = s => ({kind: S.aims[s.aim]?.kind.toLowerCase() || s.was || 'goal', id: s.aim});
  const session = s => ({start: s.time, kind: s.kind, minutes: +s.min, effort: s.effort, reason: s.why || null, aim: aimOf(s), stays: !!s.stays, byOwner: s.by ? {at: iso(s.by), added: s.by.startsWith('Added')} : null});
  const activity = text => { const parts = text.split(', '), km = parts.find(p => p.endsWith(' km')); return {kind: KIND[parts[0]], start: parts.at(-1), seconds: parseInt(parts[1], 10) * 60, meters: km ? parseFloat(km) * 1000 : null}; };
  const typed = l => typeOf(l).toLowerCase(), kept = rules => rules.map(r => ({id: r.id, words: ruleText(r), checked: r.type !== 'text'}));
  const aims = Object.entries(S.aims).map(([id, a]) => ({aim: {kind: a.kind.toLowerCase(), id}, state: 'active', name: a.kind === 'Goal' ? a.name : null, text: a.kind === 'Goal' ? null : a.name, measure: 'typed'}));
  const about = (id, p, kind = 'week') => { const [, min, s] = /(?:(\d+) min )?(\d+) s/.exec(p.made.took); return {id, kind, versionId: `${id}-1`, seen: null, rules: kept(p.rules || S.rules), overridden: (p.over || []).map(o => ({id: o.id, at: iso(o.at)})), reason: p.why?.replace(/^Why: /, '') || null, builtFrom: builtFrom.map(b => b.kind === 'confirmed' ? {...b, number: S.week ? 7 : 0} : b), aims: aims.map(a => a.aim), model: p.made.model, seconds: (+min || 0) * 60 + +s, answers: p.made.times, touched: !!p.touched}; };
  const day = S.day?.status === 'done' ? S.day : S.kept, sure = {...day?.days, ...S.week?.days}, {day: asking} = S.asking, {day: none} = S.none, span = {first: TODAY, last: TODAY};
  const confirmed = (kind, p, dates) => ({about: about(kind, p, kind), dates, confirmedAt: iso(p.at), changedAt: p.changed ? iso(p.changed) : null, before: p.was ? p.was.map(session) : null});
  // "3 steps", "10 mg" and "1 tablet, with breakfast".
  const item = part => ([time, name, sub], i) => {
    const [, amount, unit, note] = /^(\d+) ([^,]+)(?:, (.+))?$/.exec(sub), routine = unit === 'steps';
    return {plan: `${part}${i}`, versionId: 'v', kind: routine ? 'routine' : 'medication', name, amount: routine ? null : +amount, unit: routine ? null : unit, part, parts: 1, time: time || null, note: note || null, steps: routine ? Array.from({length: +amount}, (_, k) => ({id: `s${k}`, text: 'x'})) : [], mark: null};
  };
  return {
    plans: {
      today: TODAY, zone: 'Europe/Berlin', aims, hidden: S.hidden.length > 0,
      days: Array.from({length: 14}, (_, i) => shift(MONDAY, i)).map(date => { const l = sure[date], now = date === TODAY; return {date, plan: l ? (now && day ? 'day' : 'week') : null, type: l ? typed(l) : null, sessions: l ? l.map(session) : null, recorded: now ? S.walk ? {state: 'recorded', activities: [activity(WALK)]} : {state: 'nothingYet', activities: []} : null}; }),
      confirmed: [...(S.week ? [confirmed('week', S.week, Object.keys(S.week.days).sort())] : []), ...(day ? [confirmed('day', day, [TODAY])] : [])],
      waiting: S.day?.status === 'prop' ? {day: {about: about('day', S.day, 'day'), days: [{date: TODAY, type: typed(S.day.days[TODAY]), sessions: S.day.days[TODAY].map(session)}]}} : {},
      running: asking ? {day: {id: 'r', ...span, askedAt: iso(asking.at)}} : {},
      outcomes: none ? {day: {id: 'r', ...span, askedAt: iso('07:15'), end: none.why, rule: none.why === 'rule' ? ruleText(S.rules.find(r => r.id === none.rule)) : null}} : {},
    },
    rules: {rules: kept(S.rules)},
    goals: {goals: [], habits: S.hidden.map(text => ({text, measure: 'plan'}))},
    care: S.saved && S.saved.flatMap(([part, items]) => items.map(item(part.toLowerCase()))),
    settings: {current: {week: SETTINGS.map(t => t.toLowerCase())}, defaults: []},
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
  await page.route('**/api/nutrition/settings', route => json(route, data.settings));
  // The day plan asks for today alone; Today itself asks for the seven days, which it always gets.
  await page.route('**/api/care/days?*', route => {
    const q = new URL(route.request().url()).searchParams, days = [];
    if (q.get('from') === q.get('to') && !data.care) return route.fulfill({status: 500, contentType: 'application/json', body: '{}'});
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += 86400000) days.push({date: new Date(at).toISOString().slice(0, 10), items: data.care || [], asNeeded: []});
    return how.loading ? null : json(route, {today: data.plans.today, zone: ZONE, firstDay: '2026-12-01', next: null, days});
  });
  await page.route('**/api/goals', route => json(route, data.goals));
  await page.route('**/api/planning/rules', route => json(route, data.rules));
  await page.route('**/api/planning/check', route => {
    const late = route.request().postDataJSON().days.flatMap(d => d.sessions).find(s => s.start === '21:30'), rule = data.rules.rules.find(r => r.id === 'r4');
    return json(route, {broken: late ? [{id: rule.id, words: rule.words, why: `${late.kind} on Thursday 7 January is at 21:30, for ${late.minutes} minutes.`}] : []});
  });
  let plans = how.before ? how.before(data.plans) : data.plans;
  await page.route('**/api/planning', route => how.read ? how.read(route) : json(route, plans));
  for (const call of ['requests', 'plans/*/versions']) await page.route(`**/api/planning/${call}`, route => { plans = data.plans; return how.write(route); });
  await page.goto(APP + '/');
  await page.waitForSelector('.s1-app[data-state="home"] #s1-h');
  if (how.loading) return;
  await page.waitForSelector('#td-part .td-days');
  await page.waitForSelector('#td-part .pl-today:not(:has([aria-busy]))');
  await how.act(page, context);
}

async function shot(browser, state, width, scheme, side, data) {
  const context = await browser.newContext({viewport: {width, height: 1600}, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: ZONE});
  try {
    const page = await context.newPage(), how = STATES[state], at = how.part || BLOCK;
    page.setDefaultTimeout(15000);
    let answers = null;
    if (side === 'kit') {
      await page.goto(`${KIT}#${state}.${scheme}`);
      await page.waitForSelector('html[data-ready="1"]');
      answers = await page.evaluate(answersOf, BUILT);
    } else await openApp(page, how, data, context);
    if (how.loading) {
      await page.waitForSelector('.nu-part [aria-busy="true"]');
      return {parts: await page.evaluate(() => [{name: 'loading', text: document.querySelector('.nu-part [aria-busy] .te-sr').textContent, blocks: document.querySelectorAll('.pl-today').length}]), answers};
    }
    await page.waitForSelector(at);
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await page.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().map(a => a.finished)), new Promise(ok => setTimeout(ok, 1000))]));
    if (process.env.SHOTS) await page.screenshot({path: path.join(process.env.SHOTS, `${state}-${width}-${scheme}-${side}.png`)});
    return {parts: await page.evaluate(signature, [at, PROPS]), answers};
  } finally {
    await context.close();
  }
}

const PX = /^-?\d+(\.\d+)?px$/;
const equal = (k, a) => k === a || (PX.test(k) && PX.test(a) && Math.abs(parseFloat(k) - parseFloat(a)) <= 0.5) || (k !== '' && a !== '' && Math.abs(Number(k) - Number(a)) <= 0.0005);

function diff(drawn, built, where, sized) {
  if (drawn[0]?.name === 'loading') return JSON.stringify(drawn) === JSON.stringify(built) ? [] : [`${where}: drawn ${JSON.stringify(drawn)}, built ${JSON.stringify(built)}`];
  const at = drawn.findIndex((k, i) => k.name !== built[i]?.name);
  if (at >= 0 || drawn.length !== built.length) return [`${where}: ${drawn.length} elements drawn, ${built.length} built, apart from #${at}: drawn ${drawn[at]?.name} "${drawn[at]?.text}", built ${built[at]?.name} "${built[at]?.text}"`];
  return drawn.flatMap((k, i) => {
    const a = built[i], out = [];
    for (const f of ['text', 'state']) if (k[f] !== a[f]) out.push(`${f} drawn="${k[f]}" built="${a[f]}"`);
    for (const p of PROPS) if (!equal(k.style[p], a.style[p])) out.push(`${p} drawn=${k.style[p]} built=${a.style[p]}`);
    for (const p of sized ? ['x', 'y', 'width', 'height'] : FIXED.test(k.name) ? ['width', 'height'] : []) if (Math.abs(k.box[p] - a.box[p]) > 1) out.push(`${p} drawn=${k.box[p]} built=${a.box[p]}`);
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
        wrong = diff(drawn.parts, built.parts, where, width === PHONE || !!STATES[state].part);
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
