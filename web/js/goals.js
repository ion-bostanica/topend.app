import * as pending from './pending.js';
import * as weigh from './weigh.js';
import * as forms from './goal-forms.js';
import {kindOf} from './sleep.js';
import {applyVars, btn, day as dayIn, deviceZone, dialogs, esc, fromWall, keptWhere, keyOf, longDay as longDayIn, plural, toWall} from './log.js';

const PRIME = ' te-btn--primary', SMALL = ' te-btn--small', BOTH = PRIME + SMALL;
const NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LISTED = 12;
// Weigh-ins that an average of the last 14 days takes.
const ENOUGH = 3;
const RECENT = 14;
const KINDS = ['weigh', 'tick', 'number', 'session'];
const NO_SERVER = 'TopEnd can’t reach its server.';

// The service's measures in words. time: minutes as hours; clock: minutes from `from` as a time of day; src: what its values come from.
// per: what a goal's number is for; group: where the forms list it.
const MEASURES = {
  weight: {name: 'Body weight', unit: 'kg', dec: 1, src: 'weigh-ins', group: 'Body'},
  energy: {name: 'Energy', unit: 'kcal', src: 'meals', per: 'a day', group: 'Food per day'},
  energyBalance: {name: 'Energy over or under the target', unit: 'kcal', src: 'meals', per: 'a day', group: 'Food per day'},
  protein: {name: 'Protein', unit: 'g', src: 'meals', per: 'a day', group: 'Food per day'},
  carbs: {name: 'Carbohydrate', unit: 'g', src: 'meals', per: 'a day', group: 'Food per day'},
  fat: {name: 'Fat', unit: 'g', src: 'meals', per: 'a day', group: 'Food per day'},
  sleep: {name: 'Sleep', unit: 'h', time: true, src: 'nights', per: 'a night', group: 'Sleep'},
  bedtime: {name: 'Bedtime', unit: '', clock: true, from: 720, src: 'nights', group: 'Sleep'},
  wakeTime: {name: 'Wake time', unit: '', clock: true, from: 0, src: 'nights', group: 'Sleep'},
  sleepScore: {name: 'Sleep score', unit: 'of 100', src: 'nights', group: 'Sleep'},
  naps: {name: 'Naps', unit: 'min', src: 'nights', per: 'a day', group: 'Sleep'},
  heartRateVariability: {name: 'Heart rate variability', unit: 'ms', src: 'nights', group: 'Recovery'},
  restingHeartRate: {name: 'Resting heart rate', unit: 'a minute', src: 'nights', group: 'Recovery'},
  bodyBattery: {name: 'Body Battery on waking', unit: 'of 100', src: 'nights', group: 'Recovery'},
  training: {name: 'Training', unit: '', dec: 1, src: 'activities', per: 'a week', group: 'Training'},
  plan: {name: 'A plan or routine', unit: 'days', dec: 1, src: 'marks', per: 'a week', group: 'Plans and care'},
  typed: {name: 'A number of my own', unit: '', dec: 1, src: 'entries', group: 'My own'},
  tick: {name: '', unit: 'days', src: 'ticks'},
};
const HOW = {sessions: 'sessions', minutes: 'min', km: 'km', kcal: 'kcal', load: 'points of load'};
const SINGLE = {sessions: 'session', days: 'day'};
const MISSING = {nights: 'no night from your watch', meals: 'no meals, or not over yet', activities: 'nothing from your watch, or not over yet', marks: 'not marked, or not over yet'};
const STATUS = {ahead: 'Ahead', on: 'On track', risk: 'At risk', off: 'Off track', stalled: 'Stalled', none: 'Not enough data yet', early: 'Reached', reached: 'Reached', not: 'Not reached', noSource: 'No new data'};
const REASONS = {
  notConnected: x => `Garmin is not connected any more, so no new ${MEASURES[x.measure].src} arrive. What is saved stays.`,
  keyRefused: x => `Garmin does not accept the key any more, so no new ${MEASURES[x.measure].src} arrive. What is saved stays.`,
  syncStopped: x => `The sync with Garmin is stopped, so no new ${MEASURES[x.measure].src} arrive. What is saved stays.`,
  planEnded: x => `${x.planName || 'The plan'} has ended, so no new marks arrive. What is saved stays.`,
  planRemoved: x => `${x.planName || 'The plan'} was removed, so no new marks arrive.`,
  erased: x => `The ${MEASURES[x.measure].src} it rests on were erased. Settings names the day until which you can undo that.`,
};
const GARMIN = ['notConnected', 'keyRefused', 'syncStopped'];

let ctx = null;
let root = null;
let shellState = 'home';
let view = 'goals';
let id = '';
let S = fresh();
let dayTimer = 0;
const sheet = dialogs(() => root);

// Only in memory (KTD13). all: the whole tab as the service answers it; weights and average: the weigh-ins and their last 14 days;
// one: the open goal or habit with its evidence, under its key. readAt: when the tab was read; one has its own. shown: ticks set here whose record is still on its way.
// last: the id of this device's last record of a thing. writes: counts what changed here, so an answer asked for before it is asked for again.
// zone: the one known before an erase.
// savedOrder: the order the service holds while a changed one is being saved.
function fresh() {
  return {all: null, weights: null, average: null, undoUntil: '', one: null, gone: '', noZone: false, failed: false, readAt: 0, lines: [], shown: new Map(), last: {}, folds: {}, writes: 0, turn: 0, listed: 0, moved: new Set(), savedOrder: {}, ordering: null, busy: false, zone: ''};
}

// ---------- days ----------
const keyNow = () => `${view} ${id}`;
const inForm = () => view.endsWith('-form');
const one = () => S.one?.key === keyNow() ? S.one : null;
const zone = () => S.all?.zone || S.one?.zone || S.lines.find(l => l.detail?.zone)?.detail.zone || S.zone || deviceZone();
const clockDay = () => toWall(Date.now(), zone()).slice(0, 10);
// The day the answer on screen was worked out for.
const today = () => (view === 'goals' ? S.all : one())?.today || clockDay();
const shift = (date, k) => new Date(Date.parse(date + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
const apart = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const monday = date => shift(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7));
const day = date => dayIn(date, today());
const longDay = date => longDayIn(date, today());
const when = date => date === today() ? 'today' : longDay(date);
const back = () => shellState === 'offline' ? 'you’re back online' : 'TopEnd can reach its server';

// ---------- numbers and names ----------
const pad = x => String(x).padStart(2, '0');
const hours = m => `${Math.floor(Math.round(m) / 60)}:${pad(Math.round(m) % 60)}`;
const timed = x => MEASURES[x.measure].time || MEASURES[x.measure].clock;
const places = v => (String(+(+v || 0).toFixed(3)).split('.')[1] || '').length;
const decimals = x => x.measure === 'typed' ? Math.max(1, places(x.start), places(x.target)) : MEASURES[x.measure].dec || 0;
function val(x, v, dec = decimals(x)) {
  const m = MEASURES[x.measure], k = v % 1 ? dec : 0;
  if (m.time) return hours(v);
  if (m.clock) { const at = (Math.round(v) + m.from) % 1440; return `${pad(Math.floor(at / 60))}:${pad(at % 60)}`; }
  return (+v).toLocaleString('en-US', {minimumFractionDigits: k, maximumFractionDigits: k});
}
const unitOf = x => x.measure === 'training' ? HOW[x.how] : x.measure === 'typed' ? x.unit || '' : MEASURES[x.measure].unit;
const withUnit = (x, text) => { const u = unitOf(x); return u ? `${text} ${text === '1' ? SINGLE[u] || u : u}` : text; };
const full = (x, v) => withUnit(x, val(x, v));
// A number the owner typed stays as typed.
const typedFull = (g, v) => withUnit(g, val(g, v, Math.max(1, places(v))));
// A distance between two values: of times it is minutes.
const gap = (x, v) => timed(x) ? `${Math.round(v)} min` : full(x, +v.toFixed(decimals(x)));
// The same distance closer, for one that would read like its margin or like nothing.
const fineGap = (x, v) => timed(x) ? `${+v.toFixed(1)} min` : typedFull(x, +v.toFixed(3));
const kindName = x => !x.kind || x.kind === 'any' ? 'Any training' : kindOf(x.kind);
const thing = x => x.measure === 'training' ? kindName(x) : x.measure === 'plan' ? x.planName || MEASURES.plan.name : MEASURES[x.measure].name;
const nameOf = g => g.name || thing(g);

const opOf = x => MEASURES[x.measure].clock ? x.op === 'most' ? 'before' : 'after' : x.op === 'most' ? 'at most' : 'at least';
export function textOf(h) {
  if (h.text) return h.text;
  if (h.way === 'week' || h.measure === 'plan' || (h.measure === 'training' && h.how === 'sessions' && h.amount === 1)) return thing(h);
  if (h.measure === 'bedtime') return `Asleep ${opOf(h)} ${val(h, h.amount)}`;
  if (h.measure === 'wakeTime') return `Awake ${opOf(h)} ${val(h, h.amount)}`;
  return `${thing(h)} of ${opOf(h)} ${typedFull(h, h.amount)}`;
}
function sentence(h) {
  if (h.way === 'week') return `${thing(h)}: ${opOf(h)} ${typedFull(h, h.amount)} from Monday to Sunday.`;
  const days = `on ${plural(h.days, 'day', 'days')} of the week.`;
  if (h.measure === 'tick') return `“${h.text}” ${h.days === 7 ? 'on every day of the week.' : days}`;
  return h.measure === 'plan' ? `${thing(h)} done ${days}` : `${thing(h)} ${opOf(h)} ${typedFull(h, h.amount)} ${days}`;
}
const takesSessions = h => h.measure === 'training' && ['sessions', 'minutes'].includes(h.how);
const sourceOf = h => h.measure === 'tick' ? 'You tick it' : h.measure === 'training' ? `From your watch${takesSessions(h) ? ', and sessions you add' : ''}` : `From your ${MEASURES[h.measure].src}`;

// ---------- pieces ----------
const data = (act, of) => ` data-act="${act}"${of ? ` data-id="${esc(of)}"` : ''}`;
const link = (label, act, of = '', aria = '') => `<button class="te-link" type="button"${data(act, of)}${aria ? ` aria-label="${esc(aria)}"` : ''}>${label}</button>`;
const press = (label, act, cls = '', of = '', extra = '') => `<button class="te-btn${cls}" type="button"${data(act, of)}${extra}>${label}</button>`;
const small = text => `<p class="te-small te-soft">${text}</p>`;
const row = html => `<div class="te-row">${html}</div>`;
const head = (title, sub = '', leads = false) => `<header class="top">${leads ? `<div>${link('Goals', 'go-list')}</div>` : ''}<h1 class="title" id="s1-h" tabindex="-1">${title}</h1>${sub}</header>`;
const note = (title, text, buttons = '') => `<section class="s1-note"><h2>${title}</h2>${text ? small(text) : ''}${buttons ? row(buttons) : ''}</section>`;
const lines = rows => `<dl class="te-lines">${rows.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
const fold = (key, title, sub, body) => `<details class="te-fold" data-fold="${key}"${S.folds[key] ? ' open' : ''}><summary id="go-fold-${key}"><span><b>${title}</b><small>${sub}</small></span></summary><div>${body}</div></details>`;
const SKEL = '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--ring"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div></div></section>';
const settings = reason => GARMIN.includes(reason) ? press('Open Settings', 'go-settings', BOTH, 'garmin') : reason === 'erased' ? press('Open Settings', 'go-settings', BOTH) : '';

// ---------- the chart: a straight line, its margin, the values, their average ----------
const weekly = g => ['training', 'plan'].includes(g.measure);
// The line of a weekly amount asks for so much a week, so its days show as sums of seven, back from the last one.
function valuesOf(g, series) {
  const list = series.filter(p => p.date >= g.from && p.date <= g.end), sums = [];
  if (!weekly(g) || !list.length) return list;
  for (let end = list.at(-1).date; shift(end, -6) >= g.from; end = shift(end, -7)) sums.unshift({date: end, value: list.filter(p => p.date > shift(end, -7) && p.date <= end).reduce((a, p) => a + p.value, 0)});
  return sums;
}

function chartHtml(g, series) {
  const r = g.result, keep = g.type === 'keep', typed = g.measure === 'typed', W = 320, H = 150, M = r.margin || 0, b = g.target, a = keep || g.start == null ? b : g.start, span = Math.max(1, apart(g.from, g.end)), points = valuesOf(g, series);
  const all = [a - M, a + M, b - M, b + M, ...points.map(p => p.value)], room = M * 0.1 || 1, lo = Math.min(...all) - room, hi = Math.max(...all) + room;
  const x = date => (Math.min(span, Math.max(0, apart(g.from, date))) / span * W).toFixed(1), y = v => (H - (v - lo) / (hi - lo) * H).toFixed(1);
  const dots = points.map(p => `<circle class="go-dot" cx="${x(p.date)}" cy="${y(p.value)}" r="${points.length > 25 ? 2.4 : 3.2}"/>`).join('');
  const seen = r.used.filter(d => d >= g.from), avg = !typed && r.now != null && seen.length > 1 ? `<line class="go-avg" x1="${x(seen[0])}" y1="${y(r.now)}" x2="${x(seen.at(-1))}" y2="${y(r.now)}"/>` : '';
  const down = b <= a, from = `<span><b>${esc(full(g, a))}</b>${day(g.from)}</span>`, to = `<span><b>${esc(full(g, b))}</b>${day(g.end)}</span>`, hole = '<span></span>';
  const now = r.now == null ? 'No value yet.' : `${typed ? 'Last entry' : 'Average now'} ${full(g, r.now)}${r.line == null ? '' : `, the line ${full(g, r.line)}`}.`;
  const label = `${nameOf(g)} from ${full(g, g.start ?? a)} on ${day(g.from)} to ${full(g, b)} on ${day(g.end)}. ${now}`;
  return `<figure class="go-chart"><div class="go-ends">${down ? from + hole : hole + to}</div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}"><polygon class="go-area" points="0,${y(a + M)} ${W},${y(b + M)} ${W},${y(b - M)} 0,${y(a - M)}"/>${g.end < today() ? '' : `<line class="go-now" x1="${x(today())}" y1="0" x2="${x(today())}" y2="${H}"/>`}<line class="go-rule" x1="0" y1="${y(a)}" x2="${W}" y2="${y(b)}"/>${dots}${avg}</svg><div class="go-ends">${down ? hole + to : from + hole}</div>
<figcaption class="go-key te-soft"><span><i></i>${keep ? 'Wanted' : 'The line'}</span><span><i class="is-area"></i>${keep ? 'Give or take' : 'Margin'}</span><span><i class="is-dot"></i>${typed ? 'Your entries' : g.measure === 'weight' ? 'Weigh-ins' : weekly(g) ? 'Weeks' : 'Days'}</span>${avg ? `<span><i class="is-avg"></i>${r.days.length}-day average</span>` : ''}</figcaption></figure>`;
}

// ---------- a goal in words ----------
const tagOf = ({status}) => `<span class="te-tag${['off', 'not'].includes(status) ? ' te-tag--over' : ['reached', 'early'].includes(status) ? ' te-tag--on' : ''}">${STATUS[status]}</span>`;
const nothing = (g, v) => +Math.abs(v).toFixed(timed(g) ? 0 : decimals(g)) === 0;
const aim = g => g.type === 'keep' ? `keep ${full(g, g.target)}` : `${full(g, g.target)} by ${day(g.end)}`;

function evidence(g, numbers) {
  const r = g.result, u = v => full(g, v), typed = g.measure === 'typed', keep = g.type === 'keep', it = typed ? 'Your last entry' : 'The average', atEnd = typed ? it : 'The average at the end';
  if (r.status === 'noSource') return REASONS[r.reason](g);
  if (r.status === 'none' && typed && g.end < today()) {
    const last = numbers.find(x => x.date <= g.end);
    return last ? `The last entry up to ${longDay(g.end)} is from ${longDay(last.date)}, more than 30 days before it.` : `No entry up to ${longDay(g.end)}.`;
  }
  if (r.status === 'none' && typed) return numbers.length ? `The last entry is from ${longDay(numbers[0].date)}, more than 30 days ago.` : 'No entry yet.';
  if (r.status === 'none') {
    const from = shift(g.end < today() ? g.end : today(), 1 - RECENT);
    return `${g.measure === 'weight' ? 'Weigh-ins' : 'Values'} on ${r.used.filter(d => d >= from).length} of the last ${RECENT} days. It takes ${r.need}.`;
  }
  const off = Math.abs(r.now - (keep ? g.target : r.line)), side = r.now > r.line ? 'above' : 'below', apartBy = v => (nothing(g, v) ? fineGap : gap)(g, v);
  switch (r.status) {
    case 'early': return `${it} is at ${u(r.now)}, so the target of ${u(g.target)} is reached before ${day(g.end)}.`;
    case 'reached': return typed || keep ? `${atEnd} was ${u(r.now)}. The target was ${u(g.target)}.` : `${atEnd} was ${u(r.now)}. The line was at ${u(r.line)} over the same days.`;
    case 'not': return typed || keep ? `${atEnd} was ${u(r.now)}, ${apartBy(Math.abs(r.now - g.target))} from the target of ${u(g.target)}.` : `${atEnd} was ${u(r.now)}, ${apartBy(off)} ${side} the line.`;
    case 'stalled': return `It moved ${r.moved > 0 && !nothing(g, r.moved) ? gap(g, r.moved) : 'nothing'} in 28 days, and the line asked for ${gap(g, r.asked)}.`;
    default:
  }
  // The status decides which side of the margin it is on; what rounds to the margin itself is told closer.
  const on = r.status === 'on', close = !on && +off.toFixed(timed(g) ? 0 : decimals(g)) <= +r.margin.toFixed(timed(g) ? 0 : decimals(g)), exact = close ? fineGap : gap;
  if (keep) return on ? `${it} is ${u(r.now)}. Wanted is ${u(g.target)}, give or take ${gap(g, r.margin)}.` : `${it} is ${close && !timed(g) ? typedFull(g, +r.now.toFixed(3)) : u(r.now)}, more than ${exact(g, r.margin)} from the ${u(g.target)} you want.`;
  if (on && nothing(g, off)) return `${it} is on the line.`;
  return `${it} is ${exact(g, off)} ${side} the line, ${on ? 'within' : exact(g, off) === exact(g, r.margin) ? 'just outside' : 'outside'} the margin of ${exact(g, r.margin)}.`;
}

// moved is counted in the wanted direction, so a goal to go down moves the other way.
function movedWord(g) {
  const by = g.result.moved * (g.target < g.start ? -1 : 1);
  return nothing(g, by) ? 'not at all' : `${by < 0 ? 'down' : 'up'} ${gap(g, Math.abs(by))}`;
}

function restsOn(g) {
  const r = g.result, typed = g.measure === 'typed', keep = g.type === 'keep', missing = r.days.filter(d => !r.used.includes(d)), entry = r.used.at(-1);
  const counted = !typed ? `${r.used.length} of the last ${r.days.length} days` : entry ? `The entry of ${longDay(entry)}` : 'None';
  const left = typed || !missing.length || ['reached', 'not', 'noSource'].includes(r.status) ? '' : small(g.measure === 'weight' ? 'Days without a weigh-in are left out.' : `Left out: ${missing.length > 4 ? `${missing.length} days` : missing.map(day).join(', ')}, ${MISSING[MEASURES[g.measure].src]}.`);
  return lines([
    r.now != null && [typed ? 'Your last entry' : 'Average', (typed ? typedFull : full)(g, r.now)],
    !keep && r.line != null && [typed ? 'The line on that day' : 'The line over those days', full(g, +r.line.toFixed(decimals(g)))],
    r.margin != null && [keep ? 'Give or take' : 'Margin', gap(g, r.margin)],
    r.moved != null && !keep && r.status !== 'none' && ['Moved in 28 days', movedWord(g)],
    ['Counted', counted],
  ]) + left;
}

function goalHtml() {
  const {goal: g, series, earlier, numbers} = one(), typed = g.measure === 'typed', over = g.end < today(), open = settings(g.result.reason);
  const log = over ? '' : typed ? press('Log a number', 'number', PRIME) : g.measure === 'weight' ? btn('Log weight', 'weigh', PRIME) : '';
  const was = earlier.length ? fold('was', 'Earlier versions', `Changed on ${day(earlier.at(-1).changedOn)}`, lines(earlier.map(x => [`From ${day(x.from)}`, `${full(g, x.target)} by ${day(x.end)}`]))) : '';
  return head(esc(nameOf(g)), `<div class="nu-sub">${tagOf(g.result)}<span class="te-small te-soft">${esc(g.type === 'keep' ? `Keep ${full(g, g.target)} until ${day(g.end)}` : aim(g))}</span></div>`, true)
    + unsentHtml() + `<div class="go-two"><div class="go-sec"><p class="body-strong">${esc(evidence(g, numbers))}</p>${chartHtml(g, series)}${open ? row(open) : ''}</div>
<section class="go-sec" aria-labelledby="ev-h"><h2 class="heading" id="ev-h">What it rests on</h2>${restsOn(g)}
${was}
${row(log + press('Change', 'goal-change'))}${row((typed ? link('All entries', 'numbers') : '') + link(over ? 'Move to Ended' : 'Finish or stop', 'end', g.id) + link('Remove', 'remove', g.id))}</section></div>`;
}

// ---------- a habit in words ----------
const amount = v => (+v).toLocaleString('en-US', {maximumFractionDigits: 1});
const weekOf = h => h.result.weeks.at(-1);
const outOf = w => `${amount(w.count)} of ${amount(w.want)}`;
const weekWord = w => ({kept: 'Kept', missed: 'Missed', none: 'Not enough data yet', run: outOf(w)})[w.state];
export function weekSub(h, w = weekOf(h)) {
  const k = `${outOf(w)} ${h.way === 'week' ? unitOf(h) : 'days'}`;
  return {kept: `Kept this week, ${k}`, missed: `${k}, this week can’t be kept any more`, none: `${k} in this first week`, run: `${k} this week, ${plural(w.left, 'day', 'days')} left`}[w.state];
}
const PIP = {kept: [' is-kept', '✓', 'kept'], missed: ['', '–', 'missed'], none: ['', '?', 'not enough data']};
function pips(h) {
  const before = h.result.weeks.slice(0, -1);
  if (!before.length) return '';
  return `<small><span class="go-pips" role="img" aria-label="The ${before.length === 4 ? 'four weeks' : plural(before.length, 'week', 'weeks')} before: ${before.map(w => PIP[w.state][2]).join(', ')}">${before.map(w => `<span class="go-pip${PIP[w.state][0]}">${PIP[w.state][1]}</span>`).join('')}</span></small>`;
}

export const aboutTick = (of, date) => `tick ${of} ${date}`;
const lineOf = about => S.lines.find(l => l.about === about);
const waitingOf = about => S.lines.find(l => l.about === about && !l.refused);
// What the owner set last stands: on its way, else waiting on this device, else what the service holds.
function markOf(h, date, saved) {
  const own = S.shown.get(aboutTick(h.id, date)) || waitingOf(aboutTick(h.id, date));
  return !own ? saved : own.state ? 'held' : date === today() ? 'open' : 'not';
}
const MARK = {held: [' is-y', '✓', 'done'], not: ['', '–', 'not done'], unknown: ['', '?', 'not enough data'], open: [' is-ahead', '', 'still ahead']};
function weekHtml(h, w) {
  const running = w === weekOf(h), hand = h.measure === 'tick';
  const cells = w.days.map((saved, i) => {
    const date = shift(w.from, i), now = date === today(), mark = hand ? markOf(h, date, saved) : saved, [cls, sign, word] = MARK[mark], cl = `go-day${cls}${now ? ' is-today' : ''}`;
    if (hand && date <= today()) return `<button class="${cl}" type="button"${data('tick', date)} aria-pressed="${mark === 'held'}" aria-label="${longDay(date)}"><i aria-hidden="true">${sign}</i>${NAMES[i]}</button>`;
    return `<span class="${cl}" role="img" aria-label="${longDay(date)}: ${now && mark === 'open' ? 'not over yet' : word}"><i aria-hidden="true">${sign}</i>${NAMES[i]}</span>`;
  }).join('');
  return `<div class="go-week"><p class="go-week__top"><b>${running ? 'This week' : `${day(w.from)} to ${day(shift(w.from, 6))}`}</b><span>${running ? weekWord(w) : `${weekWord(w)}, ${outOf(w)}`}</span></p><div class="go-days">${cells}</div></div>`;
}

const aboutSession = of => `session ${of}`;
function sessionsHtml(sessions) {
  const rows = sessions.filter(s => { const l = waitingOf(aboutSession(s.id)); return !l || l.state; })
    .map(s => `<li><span><b>${longDay(s.date)}</b><small>${s.minutes == null ? '' : `${s.minutes} min, `}${s.source === 'watch' ? 'from your watch' : 'added by you'}</small></span>${s.source === 'hand' ? link('Remove', 'session-drop', s.id, `Remove the session of ${longDay(s.date)}`) : ''}</li>`).join('');
  return `<section class="go-sec" aria-labelledby="se-h"><h2 class="heading" id="se-h">Sessions since ${day(shift(monday(today()), -7))}</h2>${rows ? `<ul class="go-rows">${rows}</ul>` : small('None yet.')}${small('A session you add counts for this habit only. Your calorie target stays as it is.')}</section>`;
}
function doubleHtml(sessions) {
  const twice = sessions.find(s => s.source === 'hand' && !s.both && !waitingOf(aboutSession(s.id)) && sessions.some(o => o.source === 'watch' && o.date === s.date));
  return twice ? note('The watch has this session too', `On ${longDay(twice.date)} you added ${twice.minutes} min by hand, and the watch recorded a session. Both count now.`, press('Remove the one I added', 'session-drop', BOTH, twice.id) + press('Keep both', 'session-both', SMALL, twice.id)) : '';
}

function habitHtml() {
  const {habit: h, sessions, next} = one(), {streak, reason, weeks} = h.result, own = takesSessions(h);
  const wanted = h.way === 'week' ? `${full(h, h.amount)} a week` : h.days === 7 ? 'Every day' : `${plural(h.days, 'day', 'days')} a week`;
  return head(esc(textOf(h)), `<div class="nu-sub"><span class="te-tag">${wanted}</span><span class="te-small te-soft">${sourceOf(h)}</span></div>`, true)
    + (reason ? note('No new data', esc(REASONS[reason](h)), settings(reason)) : '') + (own ? doubleHtml(sessions) : '') + unsentHtml()
    + `<div class="go-two"><section class="go-sec go-track" aria-labelledby="wk-h"><p class="go-fig"><span class="figure-md">${streak}</span><b>${streak === 1 ? 'week' : 'weeks'} kept in a row</b></p>${reason ? '' : small(`${weekSub(h)}.`)}<h2 class="te-sr" id="wk-h">${weeks.length === 5 ? 'The last five weeks' : 'The weeks so far'}</h2><div class="go-weeks">${[...weeks].reverse().map(w => weekHtml(h, w)).join('')}</div>${weeks.some(w => w.state === 'none') ? small('A week without enough data does not add to the weeks kept, and does not break them.') : ''}${h.measure === 'tick' ? small('Press a day to tick it, or to clear it. A day without a tick counts as not done.') : ''}${next ? small(esc(`From ${longDay(next.from)}: ${sentence({...h, ...next})}`)) : ''}</section>
${own ? sessionsHtml(sessions) : ''}<section class="go-sec">${row((own ? press('Add a session', 'session', PRIME) : '') + press('Change', 'habit-change'))}${row(link('Finish or stop', 'end', h.id) + link('Remove', 'remove', h.id))}</section></div>`;
}

// ---------- the Goals tab ----------
function weightHtml() {
  const wrap = html => `<section class="go-sec" aria-labelledby="we-h"><h2 class="heading" id="we-h">Weight</h2>${html}</section>`, log = btn('Log weight', 'weigh', BOTH);
  if (!S.weights) return wrap(small('Your weigh-ins could not load.') + row(log + link('Load again', 'go-reload')));
  if (!S.weights.length) return wrap(small('No weigh-in yet.') + row(log));
  const [last] = S.weights, k = S.average?.used.length, targets = 'Your food targets use the last weigh-in.';
  const average = !S.average ? targets : k >= ENOUGH ? `The average of the last ${RECENT} days is ${S.average.now.toFixed(1)} kg. ${targets}` : `${plural(k, 'weigh-in', 'weigh-ins')} in the last ${RECENT} days. An average takes ${ENOUGH}. ${targets}`;
  return wrap(`<p class="go-fig"><span class="figure-md">${last.kg.toFixed(1)}</span><b>kg</b><span class="te-small te-soft">${when(last.date)}</span></p>
${small(average)}
${row(log + link('All weigh-ins', 'weighs'))}`);
}

function goalBand(g) {
  const r = g.result, way = v => g.type === 'keep' || v == null || g.target === g.start ? 0 : Math.max(0, Math.min(1, (v - g.start) / (g.target - g.start))), due = way(r.line), level = ['early', 'reached'].includes(r.status) ? 1 : way(r.now);
  const sub = `${r.now == null ? 'No value yet' : `${full(g, r.now)} now`}, ${aim(g)}`;
  return `<button class="te-band go-band" type="button"${data('go-goal', g.id)} data-v="--lv:${level.toFixed(3)};--due:${due.toFixed(3)}">${due && g.end >= today() ? '<i class="go-due"></i>' : ''}<span><b>${esc(nameOf(g))}</b><small>${esc(sub)}</small></span><span>${tagOf(r)}</span></button>`;
}
function habitBand(h) {
  const w = weekOf(h), {streak, reason} = h.result;
  return `<button class="te-band go-band" type="button"${data('go-habit', h.id)} data-v="--lv:${reason ? 0 : Math.min(1, w.count / w.want).toFixed(3)}"><span><b>${esc(textOf(h))}</b><small>${reason ? 'No new data' : weekSub(h)}</small>${pips(h)}</span><span><span><i>${streak}</i><small>${streak === 1 ? 'week' : 'weeks'} kept</small></span></span></button>`;
}
function endedHtml() {
  const list = [...S.all.ended.goals.map(g => [g, nameOf(g)]), ...S.all.ended.habits.map(h => [h, textOf(h)])].sort(([a], [b]) => b.ended.date.localeCompare(a.ended.date));
  if (!list.length) return '';
  return fold('ended', 'Ended', plural(list.length, 'goal or habit', 'goals and habits'), `<ul class="go-rows">${list.map(([x, name]) => `<li><span><b>${esc(name)}</b><small>${x.ended.reason === 'finished' ? 'Finished' : 'Stopped'} on ${day(x.ended.date)}</small></span>${link('Remove', 'remove', x.id, `Remove ${name}`)}</li>`).join('')}</ul>`);
}

const noZoneHtml = () => note('No body data or targets.', '', press('Set up', 'go-setup', BOTH));
function tabHtml() {
  const top = head('Goals');
  if (S.noZone) return top + noZoneHtml();
  if (S.failed) return top + unsentHtml() + note('Goals could not load.', '', press('Load again', 'go-reload', BOTH));
  if (!S.all && shellState !== 'home') return top + unsentHtml() + `<section class="go-sec">${small(`Your goals and habits show when ${back()}. You can still log your weight.`)}${row(btn('Log weight', 'weigh', BOTH))}</section>`;
  if (!S.all) return top + SKEL;
  if (S.undoUntil) return top + unsentHtml() + `<div class="go-grid">${weightHtml()}<div class="te-empty"><b class="te-fig" aria-hidden="true">0</b><h2>Goals and habits are erased</h2><p>Your weigh-ins stay: they belong to your targets. You can undo the erase until ${longDay(S.undoUntil)}.</p>${row(press('Open Settings', 'go-settings', PRIME))}</div></div>`;
  const {goals, habits} = S.all, order = (of, list) => list.length > 1 ? link('Change the order', 'order', of, `Change the order of ${of}`) : '';
  return top + unsentHtml() + `<div class="go-grid">${weightHtml()}
<section class="go-sec" aria-labelledby="go-h"><div class="go-head"><h2 class="heading" id="go-h">Goals</h2>${order('goals', goals)}</div>${goals.length ? `<div class="te-bands">${goals.map(goalBand).join('')}</div>${small('The mark at the foot of a goal is where it should be today.')}` : small('Pick something TopEnd measures already, a number to reach and a day. TopEnd then shows whether you are on the way.')}${row(press('New goal', 'goal-new', SMALL))}</section>
<div class="go-sec"><section class="go-sec" aria-labelledby="ha-h"><div class="go-head"><h2 class="heading" id="ha-h">Habits</h2>${order('habits', habits)}</div>${habits.length ? `<div class="te-bands">${habits.map(habitBand).join('')}</div>` : small('Something you want to do every week. TopEnd checks it from your meals, nights and activities, or you tick it.')}${row(press('New habit', 'habit-new', SMALL))}</section>${endedHtml()}</div></div>`;
}

function oneHtml() {
  const known = S.all?.[`${view}s`].find(x => x.id === id), top = head(known ? esc((view === 'goal' ? nameOf : textOf)(known)) : view === 'goal' ? 'Goal' : 'Habit', '', true);
  if (S.noZone) return top + noZoneHtml();
  if (S.gone === keyNow()) return top + unsentHtml() + note(`This ${view} is not there any more.`, 'It was removed or erased.');
  if (S.failed) return top + unsentHtml() + note(`This ${view} could not load.`, '', press('Load again', 'go-reload', BOTH));
  if (one()) return view === 'goal' ? goalHtml() : habitHtml();
  return top + (shellState === 'home' ? SKEL : `${unsentHtml()}<section class="go-sec">${small(`This ${view} shows when ${back()}.`)}</section>`);
}

// at: the control that takes the focus, scrolled into view.
function render({focus = false, at = ''} = {}) {
  if (inForm() && !forms.isOpen()) return;
  if (!root || !root.isConnected) return;
  for (const el of root.querySelectorAll('details[data-fold]')) S.folds[el.dataset.fold] = el.open;
  const key = keyOf(document.activeElement, root), main = root.closest('.s1-main'), top = main?.scrollTop;
  root.innerHTML = view === 'goals' ? tabHtml() : inForm() ? forms.html() : oneHtml();
  applyVars(root);
  forms.drawn(root);
  watchDay();
  if (focus || key) ((!focus && root.querySelector(key)) || root.querySelector('#s1-h')).focus({preventScroll: true});
  if (main) main.scrollTop = focus ? 0 : top;
  if (at) root.querySelector(at)?.focus();
}

// ---------- not sent yet ----------
const refusals = (gone, ended, saved) => ({gone: `${gone} removed on another device. ${saved}`, ended: `${ended} had ended by then. ${saved}`, ahead: `That day is still ahead. ${saved}`});
const NO = {
  tick: refusals('This habit was', 'This habit', 'The tick was not saved.'),
  session: refusals('This habit or session was', 'This habit', 'The session was not saved.'),
  number: refusals('This goal or entry was', 'This goal', 'The number was not saved.'),
};
const said = (name, day, state) => `${name}, ${day}: ${state ? 'done' : 'cleared'}`;
// Every line but a weight carries in its detail the goal or habit it is of, that one's name, and the day. now: today, as the screen that lists it knows it.
export function whatOf(l, now) {
  if (l.kind === 'weigh') return weigh.whatOf(l, now);
  const {name, unit, day: date} = l.detail, on = date === now ? 'today' : longDayIn(date, now);
  if (l.kind === 'tick') return said(name, on, l.state);
  const value = l.state || l.before, what = l.kind === 'session' ? `${value.minutes} min` : `${value.value}${unit ? ` ${unit}` : ''}`;
  return `${name}, ${what}, ${on}${l.state ? '' : ': removed'}`;
}
export const refusalOf = l => l.kind === 'weigh' ? weigh.refusal(l) : l.refused && (NO[l.kind][l.refused] || 'Not accepted. TopEnd can’t save it as it is.');
function madeAt(iso) {
  const at = toWall(Date.parse(iso), zone()), on = at.slice(0, 10);
  return on === clockDay() ? `Made at ${at.slice(11)}` : `Made ${longDay(on)} at ${at.slice(11)}`;
}
// On the tab every line; on a goal or habit its own, and on a goal for the weight the weights.
function linesHere() {
  const list = S.lines.filter(l => !S.shown.has(l.about));
  return view === 'goals' ? list : list.filter(l => l.kind === 'weigh' ? one()?.goal?.measure === 'weight' : l.detail.of === id);
}

function unsentHtml() {
  const list = linesHere(), off = shellState === 'home' ? '' : ' disabled';
  if (!list.length) return '';
  const rows = list.map(l => {
    const what = esc(whatOf(l, clockDay())), no = refusalOf(l);
    return `<div class="s1-row"><div><strong>${what}</strong><br><span class="te-small te-soft">${madeAt(l.takenAt)}</span>${no ? `<p class="ca-err">${no}</p>` : ''}</div>${row((no ? '' : press('Send', 'go-send', BOTH, l.id, `${off} aria-label="Send ${what}"`)) + press('Discard', 'go-drop', SMALL, l.id, ` aria-label="Discard ${what}"`))}</div>`;
  }).join('');
  return `<section class="s1-note" aria-labelledby="us-h"><h2 id="us-h">Not sent yet</h2>${small(keptWhere(list))}${rows}</section>`;
}

async function settle() {
  const s = S, asked = ++s.listed, list = await pending.list(KINDS);
  if (S === s && s.listed === asked) s.lines = list;
}

function tell(title, text) {
  ctx.toast('goals', title, text, true);
  ctx.say(`${title}. ${text}`);
}

async function sendOne(line) {
  const s = S, l = s.lines.find(x => x.id === line);
  if (!l || pending.isSending(l.about)) return;
  await pending.send(l.about, ctx);
  await settle();
  if (S !== s) return;
  const left = lineOf(l.about);
  render();
  if (left && !left.refused) { ctx.say(`Not sent. ${NO_SERVER}`); return; }
  if (left) ctx.say(refusalOf(left));
  else if (l.kind === 'weigh') weigh.sent(ctx, l, clockDay());
  else tell('Sent', 'It counts now.');
  await refresh();
}

async function dropOne(line) {
  const s = S;
  await pending.discard(line).catch(() => {});
  await settle();
  if (S !== s) return;
  render();
  tell('Discarded', 'It is gone from this device.');
}

// ---------- the calls ----------
async function get(path) {
  const res = await ctx.api(path);
  if (!res.ok) throw Object.assign(new Error(`${path} ${res.status}`), {status: res.status});
  return res.json();
}
const orNull = e => { if (e instanceof ctx.SignedOut) throw e; return null; };

// The last day an erase that took goals and habits can be undone until, '' without one.
async function undoable(tz) {
  const list = await get('/api/data/erases').catch(orNull) || [], ends = list.filter(e => e.state === 'waiting' && ['goals', 'all'].includes(e.part)).map(e => Date.parse(e.deleteAt));
  return ends.length ? toWall(Math.max(...ends), tz).slice(0, 10) : '';
}
async function readTab() {
  const [all, weights, average] = await Promise.all([get('/api/goals'), get('/api/nutrition/weigh-ins').catch(orNull), get('/api/goals/now?measure=weight').catch(orNull)]);
  const some = [all.goals, all.habits, all.ended.goals, all.ended.habits].some(l => l.length);
  return {readAt: Date.now(), all, weights, average, undoUntil: some ? '' : await undoable(all.zone)};
}
const readOne = async key => ({one: {...await get(`/api/${view}s/${encodeURIComponent(id)}`), key, readAt: Date.now()}});

// Only the last read counts, and none from before a sign-out or an erase. One asked for before something changed here is asked for again.
// Answers whether there is something to draw.
async function load() {
  const s = S, turn = ++s.turn, key = keyNow(), old = () => S !== s || s.turn !== turn;
  try {
    for (;;) {
      await s.ordering;
      if (old()) return false;
      const {writes} = s, read = await (view === 'goals' ? readTab() : readOne(key));
      if (old()) return false;
      if (writes !== s.writes) continue;
      Object.assign(s, read, {failed: false, noZone: false, gone: ''});
      ctx.toast('goals-old');
      return true;
    }
  } catch (e) {
    if (e instanceof ctx.SignedOut || old()) return false;
    if (e.status === 409) Object.assign(s, {all: null, one: null, weights: null, average: null, noZone: true});
    else if (e.status === 404 && view !== 'goals') Object.assign(s, {one: null, gone: key});
    else if (view === 'goals' ? s.all : one()) ctx.toast('goals-old', 'Not up to date', `${NO_SERVER} This is as it was read at ${toWall((view === 'goals' ? s : one()).readAt, zone()).slice(11)}.`, true);
    else s.failed = true;
    return true;
  }
}

async function refresh() {
  if (inForm()) { forms.read(); return; }
  if (shellState === 'home' && await load()) render();
}

async function fill() {
  const s = S;
  await settle();
  if (S !== s) return;
  render();
  await refresh();
}

// ---------- ticks and sessions ----------
const REQUEST = {
  tick: ({of, day: date}) => [`/api/habits/${encodeURIComponent(of)}/ticks`, {date}],
  session: ({of, about, day: date}, state) => [`/api/habits/${encodeURIComponent(of)}/sessions`, {about, date, minutes: state?.minutes ?? null, both: state?.both ?? null}],
  number: ({of, about, day: date}, state) => [`/api/goals/${encodeURIComponent(of)}/numbers`, {about, date, value: state?.value ?? null}],
};
const weekWith = (h, date) => h.result.weeks.find(w => date >= w.from && date <= shift(w.from, 6));

// Today hears of a record the service took, and asks for the last one of a thing.
let heard = () => {};
export function whenTaken(fn) { heard = fn; }
export const lastOf = about => S.last[about] || null;

pending.sendsWith(['tick', 'session', 'number'], {
  request: l => {
    const [path, body] = REQUEST[l.kind](l.detail, l.state);
    return [path, {id: l.id, after: l.after, ...body, removed: !l.state, ageMs: Math.max(0, Date.now() - Date.parse(l.takenAt))}];
  },
  // The service holds the record now, so the day read before it holds it too.
  took: l => {
    S.writes++;
    S.last[l.about] = l.id;
    const h = S.one?.habit, {of, day: date} = l.detail, week = l.kind === 'tick' && h?.id === of && weekWith(h, date);
    if (week) week.days[apart(week.from, date)] = l.state ? 'held' : date === S.one.today ? 'open' : 'not';
    heard(l);
  },
});

async function put(entry, before) {
  const online = shellState === 'home';
  await pending.keep({...entry, before, after: S.last[entry.about] || null, takenAt: new Date().toISOString(), detail: {...entry.detail, zone: zone()}});
  if (online) await pending.send(entry.about, ctx);
}

async function tick(date) {
  const s = S, {habit: h} = one(), about = aboutTick(h.id, date), week = weekWith(h, date), saved = week.days[apart(week.from, date)];
  const own = {kind: 'tick', about, state: markOf(h, date, saved) === 'held' ? null : {done: true}, detail: {of: h.id, name: textOf(h), day: date}}, words = said(textOf(h), when(date), own.state);
  const mine = () => S === s && s.shown.get(about) === own;
  s.shown.set(about, own);
  render();
  await put(own, saved === 'held' ? {done: true} : null);
  if (!mine()) return;
  await settle();
  if (!mine()) return;
  s.shown.delete(about);
  const left = lineOf(about);
  render();
  if (left && !left.refused) { ctx.say(`${words}. Kept on this device. It counts once it is sent.`); return; }
  await refresh();
  if (S !== s) return;
  const now = one()?.habit;
  ctx.say(left ? refusalOf(left) : `${words}.${now?.id === h.id ? ` ${weekSub(now)}.` : ''}`);
}

// both: the owner keeps it beside the recorded one; without it the session goes.
async function changeSession(of, both) {
  const s = S, {habit: h, sessions} = one(), x = sessions.find(y => y.id === of), about = aboutSession(of);
  if (!x || s.busy) return;
  s.busy = true;
  const state = {minutes: x.minutes, both: x.both};
  await put({kind: 'session', about, state: both ? {...state, both: true} : null, detail: {of: h.id, about: of, name: textOf(h), day: x.date}}, state);
  s.busy = false;
  if (S !== s) return;
  await settle();
  if (S !== s) return;
  const left = lineOf(about);
  if (left && !left.refused) { render(); tell('Kept on this device', 'It counts once it is sent.'); return; }
  await refresh();
  if (S !== s) return;
  render();
  const now = one()?.habit;
  if (left) tell('Not saved', refusalOf(left));
  else if (both) tell('Both stay', 'They count as two sessions.');
  else tell('Session removed', now?.id === h.id ? `${weekSub(now)}.` : 'It does not count any more.');
}

// ---------- the order ----------
const orderRows = of => S.all[of].map((x, i, l) => {
  const name = esc((of === 'goals' ? nameOf : textOf)(x)), move = (label, by, off) => press(label, 'move', SMALL, `${by} ${x.id}`, ` aria-label="Move ${name} ${label.toLowerCase()}"${off ? ' disabled' : ''}`);
  return `<li><span><b>${name}</b></span><span class="te-row">${move('Up', -1, !i)}${move('Down', 1, i === l.length - 1)}</span></li>`;
}).join('');

function orderSheet(of) {
  const box = sheet.open(`The order of ${of}`, `<ul class="go-rows" data-of="${of}">${orderRows(of)}</ul>${row(btn('Done', 'close', PRIME))}`);
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-act="move"]');
    if (b && !b.disabled) move(of, b.dataset.id);
  });
}
function drawOrder(of) {
  const list = sheet.el?.querySelector(`[data-of="${of}"]`);
  if (!list) return;
  const {id: at} = document.activeElement.dataset, inside = list.contains(document.activeElement);
  list.innerHTML = orderRows(of);
  if (!inside) return;
  const item = at.slice(at.indexOf(' ')), same = [...list.querySelectorAll('button:not(:disabled)')].filter(b => b.dataset.id.endsWith(item));
  (same.find(b => b.dataset.id === at) || same[0] || sheet.el.querySelector('#sheet-x')).focus();
}

function move(of, what) {
  const l = S.all[of], item = what.slice(what.indexOf(' ') + 1), i = l.findIndex(x => x.id === item), k = i + parseInt(what, 10);
  if (i < 0 || !l[k]) return;
  S.savedOrder[of] ||= l.map(x => x.id);
  [l[i], l[k]] = [l[k], l[i]];
  S.writes++;
  S.moved.add(of);
  render();
  drawOrder(of);
  ctx.say(`Moved to place ${k + 1}.`);
  if (!S.ordering) saveOrder();
}

async function sendOrder(of, ids) {
  try {
    return (await ctx.api(`/api/${of}/order`, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ids})})).status;
  } catch {
    return 0;
  }
}

// One call after another, the last order wins. One that is not saved goes back to the order the service holds.
async function saveOrder() {
  const s = S;
  let failed = null;
  s.ordering = (async () => {
    while (s.moved.size) {
      const [of] = s.moved, ids = s.all[of].map(x => x.id);
      s.moved.delete(of);
      const status = await sendOrder(of, ids);
      if (S !== s) return;
      if (status >= 200 && status < 300) { s.savedOrder[of] = ids; continue; }
      failed = status;
      s.moved.delete(of);
      s.all[of].sort((a, b) => s.savedOrder[of].indexOf(a.id) - s.savedOrder[of].indexOf(b.id));
    }
  })();
  await s.ordering;
  if (S !== s) return;
  Object.assign(s, {ordering: null, savedOrder: {}});
  if (failed === null) return;
  if (failed === 422) await refresh();
  if (S !== s) return;
  render();
  if (s.all) for (const of of ['goals', 'habits']) drawOrder(of);
  tell('Order not saved', failed === 422 ? 'The list changed on another device. This is how it is now.' : `${NO_SERVER} The order is as it was.`);
}

// ---------- making, changing and ending; numbers and sessions ----------
forms.connect({
  get ctx() { return ctx; }, get root() { return root; }, get today() { return clockDay(); },
  words: {MEASURES, monday, shift, val, decimals, unitOf, full, typedFull, nameOf, textOf, sentence, head, longDay, when, refusalOf},
  redraw: render,
  get shown() { return inForm() && !!root?.isConnected; },
  // Keeps an entry on the device and sends it. Answers its line while it still waits or was refused.
  put: async (entry, before) => { await put(entry, before); await settle(); return lineOf(entry.about) || null; },
  changed: async () => { if (!inForm()) render(); await refresh(); },
  // What was read before a save counts no more; a changed goal or habit is not shown as it was.
  saved: key => { S.writes++; if (S.one?.key === key) S.one = null; },
  gone: ({kind, id: of}) => {
    S.writes++;
    if (S.one?.key === `${kind} ${of}`) S.one = null;
    if (!S.all) return;
    const {ended} = S.all, list = `${kind}s`, left = l => l.filter(x => x.id !== of);
    Object.assign(S.all, {[list]: left(S.all[list]), ended: {...ended, [list]: left(ended[list])}});
  },
  weekOf: of => { const h = one()?.habit; return h?.id === of ? `${weekSub(h)}.` : ''; },
});
function thingOf(of) {
  const here = one(), known = here?.goal || here?.habit, {goals = [], habits = []} = S.all?.ended || {};
  if (known?.id === of) return {kind: view, id: of, name: (view === 'goal' ? nameOf : textOf)(known)};
  const g = goals.find(x => x.id === of), h = habits.find(x => x.id === of);
  return g ? {kind: 'goal', id: of, name: nameOf(g)} : h && {kind: 'habit', id: of, name: textOf(h)};
}
const askAbout = ask => of => { const what = thingOf(of); if (what) ask(what); };
const toForm = (kind, prepare, of = null) => { prepare(); ctx.go(`${kind}-form`, of); };
// An entry whose removal still waits on this device is not listed.
const numbersHere = () => one().numbers.filter(x => { const l = waitingOf(`number ${x.id}`); return !l || l.state; });

// ---------- the weigh-ins ----------
const WEIGHING = {
  get ctx() { return ctx; }, get root() { return root; }, get online() { return shellState === 'home'; }, get today() { return clockDay(); }, get zone() { return zone(); },
  changed: fill,
};
function weighs(k = LISTED) {
  const list = S.weights, more = list.length - k;
  const box = sheet.open('All weigh-ins', `${small('One per day. Your food targets use the last one on or before their day.')}<ul class="go-rows">${list.slice(0, k).map(w => `<li><span><b>${w.kg.toFixed(1)} kg</b><small>${longDay(w.date)}</small></span>${link('Change', 'weigh-edit', w.date, `Change the weigh-in of ${longDay(w.date)}`)}</li>`).join('')}</ul>${more > 0 ? row(link(`Show ${more} more`, 'weighs-all')) : ''}`);
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-act]');
    if (b?.dataset.act === 'weighs-all') { weighs(list.length); sheet.el.querySelectorAll('[data-act="weigh-edit"]')[k].focus(); }
    if (b?.dataset.act === 'weigh-edit') { sheet.close(); weigh.open(WEIGHING, {edit: list.find(w => w.date === b.dataset.id)}); }
  });
}

// ---------- events ----------
const ACTS = {
  'go-list': () => { forms.close(); ctx.go('goals'); },
  'go-goal': of => ctx.go('goal', of),
  'go-habit': of => ctx.go('habit', of),
  'go-settings': part => ctx.go('settings', part || null),
  'go-setup': () => location.reload(),
  'go-reload': () => { S.failed = false; render({focus: true}); refresh(); },
  'go-send': sendOne,
  'go-drop': dropOne,
  weigh: () => weigh.open(WEIGHING),
  weighs: () => weighs(),
  order: orderSheet,
  tick,
  'session-drop': of => changeSession(of, false),
  'session-both': of => changeSession(of, true),
  'goal-new': () => toForm('goal', forms.newGoal),
  'habit-new': () => toForm('habit', forms.newHabit),
  'goal-change': () => { const {goal: g} = one(); toForm('goal', () => forms.changeGoal(g), g.id); },
  'habit-change': () => { const {habit: h, next} = one(); toForm('habit', () => forms.changeHabit(h, next), h.id); },
  'form-cancel': forms.cancel,
  number: () => forms.logNumber(one().goal),
  numbers: () => forms.allNumbers(one().goal, numbersHere()),
  session: () => forms.addSession(one().habit, one().sessions),
  end: askAbout(forms.askEnd),
  remove: askAbout(forms.askRemove),
};
function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && !b.disabled && ACTS[b.dataset.act]) ACTS[b.dataset.act](b.dataset.id);
}

// ---------- the day changes, or the app comes back ----------
const here = () => !!root && root.isConnected && shellState === 'home';
function watchDay() {
  clearTimeout(dayTimer);
  dayTimer = setTimeout(() => { if (here()) refresh(); }, Math.max(1000, fromWall(`${shift(clockDay(), 1)}T00:00`, zone()) - Date.now()));
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && here()) refresh(); });

// ---------- the shell's side ----------
export async function mount(el, shellCtx, {focus = false, state = 'home', opened = false, reload = false, view: at = 'goals', arg = null} = {}) {
  ctx = shellCtx;
  shellState = state;
  view = at;
  id = view === 'goals' ? '' : arg || '';
  const waits = view === 'goals' && opened && forms.waiting();
  if (waits) { ctx.go(...waits); return; }
  if (!inForm()) forms.leave();
  else if (!forms.isOpen()) { ctx.go('goals'); return; }
  if (root !== el) {
    root = el;
    el.addEventListener('click', onClick);
    el.addEventListener('input', forms.onInput);
    el.addEventListener('change', forms.onChange);
    el.addEventListener('submit', e => { e.preventDefault(); forms.save(); });
  }
  const anew = opened || focus;
  if (anew) Object.assign(S, {failed: false, gone: '', folds: {}, turn: S.turn + 1});
  render({focus});
  if (inForm()) { await settle(); forms.read(); return; }
  if (anew || reload || state !== 'home' || !(view === 'goals' ? S.all : one())) await fill();
}

// Nothing of a goal or habit stays: not in memory, not in a sheet.
export function reset() {
  forms.drop();
  clear();
}
function clear() {
  sheet.close({restore: false});
  clearTimeout(dayTimer);
  S = fresh();
}

// After an erase or an undo, of any part: every result rests on what was saved.
export function forget() {
  const focus = !!sheet.el || !!root?.contains(document.activeElement), tz = zone();
  forms.forget();
  clear();
  S.zone = tz;
  if (!root || !root.isConnected) return;
  if (inForm()) { forms.read(); return; }
  render({focus});
  fill();
}
