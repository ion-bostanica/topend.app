import * as pending from './pending.js';
import * as weigh from './weigh.js';
import * as goals from './goals.js';
import * as dependency from './dependency.js';
import * as dayPlan from './day-plan.js';
import {toWall, deviceZone, btn, plural, keyOf, applyVars, keptWhere, dialogs, day as dayOn, longDay as longDayOn, esc as escaped} from './log.js';

export const PARTS = [['morning', 'Morning', 'in the morning'], ['midday', 'Midday', 'at midday'], ['evening', 'Evening', 'in the evening'], ['bedtime', 'Bedtime', 'at bedtime']];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const UNITS = {tablet: 'tablets', capsule: 'capsules', drop: 'drops', puff: 'puffs'};
const WEEK = 7;
const ASKS = 4;
const AWAY = 'TopEnd can’t reach its server.';

let ctx = null;
let root = null;
let shellState = 'home';
let zone = '';
let S = fresh();
let dayTimer = 0;
const sheet = dialogs(() => root);
// Records the service took: an answer still on its way may be from before one of them and is read again.
let writes = 0;

// sel: the day the owner chose, '' for today. shown: what was just set, by item or use, until it is settled; tapped: the last of them.
// places: the private tracks by place alone, no name and no unit (R149); readAt is missing for those from this device's own list.
// foldedFor: the day the folded parts were chosen for; they are chosen when the day is opened, never under the finger.
function fresh() {
  return {week: null, older: {}, failed: '', looked: false, habits: null, habitsFailed: false, habitsAsked: 0, places: null, placesAsked: 0, sel: '', lines: [], shown: new Map(), tapped: new Map(), last: {}, open: {}, late: {}, folds: {}, folded: {}, foldedFor: '', asked: 0, listed: 0, whole: false};
}

// ---------- words and days ----------
const esc = s => escaped(s ?? '');
const act = (label, name, cls = '', id = null, extra = '') => btn(label, name, cls, `${id == null ? '' : ` data-id="${esc(id)}"`}${extra}`);
const link = (label, name, id, aria = '') => `<button class="te-link" type="button" data-act="${name}" data-id="${esc(id)}"${aria ? ` aria-label="${esc(aria)}"` : ''}>${label}</button>`;
const utc = date => new Date(date + 'T00:00:00Z');
const shift = (date, k) => new Date(utc(date).getTime() + k * 86400000).toISOString().slice(0, 10);
const weekday = date => (utc(date).getUTCDay() + 6) % 7;
const wall = (at = Date.now()) => toWall(at, zone || deviceZone());
const deviceDay = () => wall().slice(0, 10);
const today = () => S.week && !stale() ? S.week.today : deviceDay();
const day = date => dayOn(date, today());
const longDay = date => longDayOn(date, today());
export const dose = (amount, unit) => amount ? `${amount} ${amount === 1 ? unit : UNITS[unit] || unit}` : '';
const often = n => n.schedule === 'daily' ? 'every day' : n.schedule === 'every' ? `every ${n.every} days` : `every ${n.weekdays.length === 1 ? FULL.find(x => x.toUpperCase() === n.weekdays[0]) : DAYS.filter((_, i) => n.weekdays.includes(FULL[i].toUpperCase())).join(', ').replace(/, ([^,]*)$/, ' and $1')}`;
const back = () => shellState === 'offline' ? 'you’re back online' : 'TopEnd can reach its server';

// ---------- the days as read, with what this device holds on top ----------
// The device's day has moved on since the list was read, so the list is no longer today's.
const stale = () => !!S.week && S.week.seen !== deviceDay();
const shownDay = () => S.sel || (S.week ? S.week.today : deviceDay());
const dayOf = date => S.week?.days.find(d => d.date === date) || S.older[date] || null;
const isToday = date => !!S.week && !stale() && date === S.week.today;
const habitsOld = () => !!S.habits && S.habits.seen !== deviceDay();

// The entries of a goal or habit name their day differently (goals.js); a private one names a moment.
const dated = l => l.kind === 'private' || !!(l.detail?.date || l.detail?.day);
const entryLines = () => S.lines.filter(l => pending.ENTRIES.includes(l.kind) && dated(l));
const waiting = () => entryLines().filter(l => !l.refused && !S.shown.has(l.about)).map(l => ({...l, kept: true}));
const held = () => [...waiting(), ...S.shown.values()];

const aboutMark = (it, date) => `${it.plan} ${date} ${it.part}`;
// What a mark says, the same way from the service and from this device; null when nothing is marked.
function markOf(it) {
  if (!it.mark) return null;
  const steps = Object.fromEntries(it.steps.map(s => [s.id, it.mark.steps[s.id] || 'open']));
  return {state: it.mark.state, steps};
}
// '' | done | skipped | part (some steps open) | mixed (every step marked, not all the same)
function wordOf(mark) {
  if (!mark) return '';
  const l = Object.values(mark.steps);
  if (l.every(x => x === l[0])) return (l[0] || mark.state).replace('open', '');
  return l.includes('open') ? 'part' : 'mixed';
}
const isMarked = it => ['done', 'skipped', 'mixed'].includes(it.word);
const didOf = (mark, what) => Object.values(mark?.steps || {}).filter(x => x === what).length;

function itemsOn(date) {
  const over = new Map(held().filter(h => h.kind === 'mark').map(h => [h.about, h]));
  return (dayOf(date)?.items || []).map(it => {
    const about = aboutMark(it, date), h = over.get(about), mark = h ? h.state : markOf(it);
    return {...it, date, about, now: mark, word: wordOf(mark), madeAt: h ? h.takenAt : it.mark?.madeAt, kept: !!h?.kept};
  });
}

function usesOn(entry, date) {
  const uses = new Map(entry.uses.map(u => [u.useId, u]));
  for (const h of held()) {
    if (h.kind !== 'use' || h.detail.date !== date || h.detail.planId !== entry.plan) continue;
    if (h.state) uses.set(h.about, {...h.state, useId: h.about, kept: !!h.kept}); else uses.delete(h.about);
  }
  return [...uses.values()].sort((a, b) => a.time.localeCompare(b.time));
}

const nameOf = (it, what = it.name) => what + (it.parts > 1 ? `, ${PARTS.find(x => x[0] === it.part)[2]}` : '');
const labelOf = it => `${nameOf(it)}${isToday(it.date) ? '' : `, ${longDay(it.date)}`}`;
const sayMark = mark => ({done: 'done', skipped: 'skipped', '': 'not marked'})[wordOf(mark)] ?? `${didOf(mark, 'done')} of ${Object.keys(mark.steps).length} done`;

// ---------- what is due ----------
const ICON = {done: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.6 4.6L19 7.5"/></svg>', skipped: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg>'};
const check = (label, word, id, part = 0) => `<button class="td-check${word === 'skipped' ? ' td-check--skip' : ''}" type="button" data-act="td-done" data-id="${esc(id)}" aria-pressed="${word === 'done' ? 'true' : word === 'part' || word === 'mixed' ? 'mixed' : 'false'}" aria-label="Done: ${esc(label)}" data-v="--part:${part}">${ICON[word] || ''}</button>`;
const doing = (word, label, id) => word ? link('Undo', 'td-undo', id, `Undo ${label}`) : link('Skip', 'td-skip', id, `Skip ${label}`);

function madeText(it) {
  const at = wall(Date.parse(it.madeAt)), on = at.slice(0, 10);
  return on === it.date ? ` at ${at.slice(11)}` : `, marked on ${day(on)} at ${at.slice(11)}`;
}

function stepsHtml(it) {
  const rows = it.steps.map(s => {
    const word = (it.now?.steps[s.id] || '').replace('open', ''), id = `${it.about} ${s.id}`, label = nameOf(it, s.text);
    return `<li class="td-item">${check(label, word, id)}<div><h4>${esc(s.text)}</h4><p>${word === 'done' ? 'Done' : word ? 'Skipped' : 'Not marked'}</p></div>${doing(word, label, id)}</li>`;
  });
  return `<ul class="td-steps">${rows.join('')}</ul>`;
}

function itemRow(it, late = false) {
  const routine = it.kind === 'routine', open = !!S.open[it.about], label = labelOf(it), did = didOf(it.now, 'done'), skips = didOf(it.now, 'skipped');
  const facts = [routine ? plural(it.steps.length, 'step', 'steps') : dose(it.amount, it.unit), late && PARTS.find(x => x[0] === it.part)[2], it.time && `at ${it.time}`].filter(Boolean).join(', ') + (it.note ? `. ${it.note}` : '');
  const word = it.word === 'part' || it.word === 'mixed' ? `${did} of ${it.steps.length} done${skips ? `, ${skips} skipped` : ''}` : it.word ? `${it.word === 'done' ? 'Done' : 'Skipped'}${madeText(it)}` : '';
  const sub = `<p>${word ? `<b>${word}</b>${it.kept ? ', kept on this device' : ''}. ` : ''}${esc(facts)}${word ? '' : `${/[.!?]$/.test(facts) ? '' : '.'} Not marked${it.kept ? ', kept on this device' : ''}`}</p>`;
  const title = routine ? `<h3><button class="td-open" type="button" data-act="td-open" data-id="${esc(it.about)}" aria-expanded="${open}"><b>${esc(it.name)}</b></button></h3>` : `<h3>${esc(it.name)}</h3>`;
  return `<li class="td-item">${check(label, it.word, it.about, routine ? did / it.steps.length : 0)}<div>${title}${sub}</div>${doing(it.word, label, it.about)}${routine && open ? stepsHtml(it) : ''}</li>`;
}

function partsHtml(items) {
  return `<div class="td-parts">${PARTS.map(([id, label]) => {
    const list = items.filter(it => it.part === id), k = list.filter(isMarked).length;
    if (!list.length) return '';
    const rows = `<ul class="td-items">${list.map(it => itemRow(it)).join('')}</ul>`;
    if (S.folded[id]) return `<details class="te-fold" data-fold="${id}"${S.folds[id] ? ' open' : ''}><summary id="td-fold-${id}"><span><b>${label}</b><small>${k < list.length ? `${k} of ${list.length} marked` : k === 1 ? 'Marked' : `All ${k} marked`}</small></span></summary><div class="td-folded">${rows}</div></details>`;
    return `<section class="te-stack" aria-labelledby="p-${id}"><div class="td-head"><h2 class="heading" id="p-${id}">${label}</h2><span class="te-small te-soft">${k} of ${list.length} marked</span></div>${rows}</section>`;
  }).join('')}</div>`;
}

// ---------- not sent yet ----------
function madeOn(iso) {
  const at = wall(Date.parse(iso)), on = at.slice(0, 10);
  return on === deviceDay() ? `Made at ${at.slice(11)}` : `Made ${longDay(on)} at ${at.slice(11)}`;
}
const mealLine = m => ({id: m.id, what: m.kind === 'photo' ? 'Meal photo' : `Meal: “${m.text}”`, sub: madeOn(m.takenAt), no: ''});

const NO = {
  notDue: d => `Not accepted. ${d.name} is not due on that day any more.`,
  notOffered: d => `Not accepted. ${d.name} is not offered on that day any more.`,
  gone: d => `Not accepted. ${d.name} was removed or erased.`,
  ahead: () => 'Not accepted. That time is still ahead.',
};
const OF_GOALS = ['weigh', 'tick', 'number', 'session'];
const whatOf = l => l.kind === 'private' ? dependency.hidden(l).what : OF_GOALS.includes(l.kind) ? goals.whatOf(l, deviceDay()) : l.kind === 'mark' ? `${l.detail.name}, ${sayMark(l.state)}` : `${l.detail.name}, ${l.state ? l.state.time : `${l.before?.time || l.detail.time} removed`}`;

function entryLine(l) {
  if (l.kind === 'private') return {id: l.id, sub: madeOn(l.takenAt), ...dependency.hidden(l)};
  if (OF_GOALS.includes(l.kind)) return {id: l.id, what: whatOf(l), sub: madeOn(l.takenAt), no: goals.refusalOf(l)};
  const {date} = l.detail, at = wall(Date.parse(l.takenAt)), on = at.slice(0, 10), day = date === deviceDay() ? 'today' : longDay(date);
  const sub = l.kind === 'use' ? `As needed, ${day}` : `For ${day}, made ${on === date || on === deviceDay() ? '' : `on ${longDay(on)} `}at ${at.slice(11)}`;
  return {id: l.id, what: whatOf(l), sub, no: l.refused && (NO[l.refused] || (() => 'Not accepted. TopEnd can’t save it as it is.'))(l.detail)};
}

const unsentLines = () => S.lines.flatMap(l => pending.MEALS.includes(l.kind) ? [mealLine(l)] : dated(l) && !S.shown.has(l.about) ? [entryLine(l)] : []);

function unsentHtml() {
  const lines = unsentLines(), open = lines.filter(l => !l.no).length, off = shellState === 'offline';
  if (!lines.length) return '';
  const rows = lines.map(l => `<div class="s1-row"><div><strong>${esc(l.what)}</strong><br><span class="te-small te-soft">${esc(l.sub)}</span>${l.no ? `<p class="ca-err">${esc(l.no)}</p>` : ''}</div><div class="te-row">${l.no ? '' : act('Send', 'td-send', ' te-btn--small te-btn--primary', l.id, `${off ? ' disabled' : ''} aria-label="Send ${esc(l.what)}"`)}${act('Discard', 'td-drop', ' te-btn--small', l.id, ` aria-label="Discard ${esc(l.what)}"`)}</div></div>`).join('');
  return `<section class="s1-note" aria-labelledby="us-h"><h2 id="us-h">Not sent yet</h2><p class="te-small te-soft">${keptWhere(S.lines)}</p>${rows}${open > 1 && !off ? `<div class="te-row">${act(`Send all ${open}`, 'td-send-all', ' te-btn--small')}</div>` : ''}</section>`;
}

// ---------- habits ----------
const ticked = (h, i) => {
  const about = goals.aboutTick(h.id, shift(h.week.from, i)), own = S.shown.get(about) || waiting().find(l => l.about === about);
  return own ? !!own.state : h.week.days[i] === 'held';
};
// The week as the service answered it; one ticked by hand is counted again with what this device holds on top.
function weekNow(h) {
  if (h.measure !== 'tick') return h.week;
  const {from, want, state} = h.week, all = h.week.days.map((_, i) => ticked(h, i)), count = all.filter(Boolean).length, left = all.filter((on, i) => !on && shift(from, i) >= S.habits.today).length;
  return {...h.week, count, left, state: count >= want ? 'kept' : ['missed', 'none'].includes(state) && count + left < want ? state : 'run'};
}
const dayIn = h => Math.round((utc(S.habits.today) - utc(h.week.from)) / 86400000);
// Fits the circle: 14,200 reads 14.2K.
const short = v => (+v).toLocaleString('en-US', {notation: 'compact', maximumSignificantDigits: 3});

function habitRow(h) {
  const w = weekNow(h), text = esc(goals.textOf(h)), on = h.measure === 'tick' && ticked(h, dayIn(h));
  const box = h.measure === 'tick' ? `<button class="td-check" type="button" data-act="td-tick" data-id="${esc(h.id)}" aria-pressed="${on}" aria-label="${habitsOld() ? `Done: ${text}, ${longDay(S.habits.today)}` : `Done today: ${text}`}">${on ? ICON.done : ''}</button>` : `<span class="go-auto" role="img" aria-label="TopEnd checks it">${short(w.count)}</span>`;
  return `<li class="td-item">${box}<div><h3>${text}</h3><p>${h.reason ? 'No new data' : esc(goals.weekSub(h, w))}</p></div>${shellState === 'home' ? link('Open', 'td-habit', h.id, `Open ${goals.textOf(h)}`) : ''}</li>`;
}

// A failed read is said only where the habits can be read, also beside those read before.
const habitsNote = () => S.habitsFailed && shellState === 'home' ? `<section class="s1-note"><h2>Habits could not load.</h2><div class="te-row">${act('Load again', 'td-habits', ' te-btn--primary te-btn--small')}</div></section>` : '';
function habitsHtml(note = habitsNote()) {
  if (S.sel && !isToday(S.sel)) return '';
  if (!S.habits) return note;
  const {habits, today: date} = S.habits, away = shellState !== 'home', rows = habits.filter(h => !away || h.measure === 'tick').map(habitRow).join('');
  if (!habits.length) return note;
  return `${note}<section class="te-stack" aria-labelledby="hb-h"><div class="td-head"><h2 class="heading" id="hb-h">Habits</h2><span class="te-small te-soft">${habitsOld() ? longDay(date) : 'This week'}</span></div>${rows ? `<ul class="td-items">${rows}</ul>` : ''}${away ? `<div class="te-pad"><p class="te-small te-soft">The habits TopEnd checks itself show when ${back()}.</p></div>` : ''}</section>`;
}

// ---------- log ----------
const logHtml = () => S.sel && !isToday(S.sel) ? '' : `<section class="go-sec" aria-labelledby="lo-h"><h2 class="heading" id="lo-h">Log</h2><div class="te-row">${btn('Log weight', 'weigh', ' te-btn--small')}${S.places?.list.length ? btn('Private entry', 'private', ' te-btn--small') : ''}</div></section>`;

// ---------- as needed ----------
function needRow(e, date) {
  const uses = usesOn(e, date), n = e.notOffered;
  const log = uses.map(u => `<div class="te-row"><p><b>${esc(u.time)}</b>${u.amount ? `, ${esc(dose(u.amount, u.unit))}` : ''}${u.kept ? ', kept on this device' : ''}</p>${link('Change', 'td-use-edit', `${e.plan} ${u.useId}`, `Change ${e.name} at ${u.time}`)}</div>`).join('');
  const about = !e.offered ? n.reason === 'ended' ? `Last day ${longDay(n.lastDay)}` : `Now ${often(n)}` : e.kind === 'routine' ? plural(e.steps.length, 'step', 'steps') : esc(dose(e.amount, e.unit));
  const last = uses.length ? '' : `. ${e.lastUse ? `Last on ${longDay(e.lastUse.date)}, ${esc(e.lastUse.time)}` : 'Never logged'}`;
  return `<li class="td-item td-uses"><div><h3>${esc(e.name)}</h3><p>${about}${last}</p>${log}</div>${e.offered ? act('Log', 'td-use-new', ' te-btn--small', e.plan, ` aria-label="Log ${esc(e.name)}"`) : ''}</li>`;
}

function needHtml(date) {
  const list = dayOf(date).asNeeded.filter(e => e.offered || usesOn(e, date).length);
  if (!list.length) return '';
  return `<section class="td-need te-stack" aria-labelledby="nd-h"><div class="td-head"><h2 class="heading" id="nd-h">As needed</h2><span class="te-small te-soft">Log it when you take it</span></div><ul class="td-items">${list.map(e => needRow(e, date)).join('')}</ul></section>`;
}

// ---------- the ring and the days ----------
// For each part: from and to on the clock, and where its name stands.
const SPAN = {morning: [5, 12, 108, 138], midday: [12, 17, 268, 106], evening: [17, 21, 300, 236], bedtime: [21, 24, 246, 312]};
const spot = h => { const a = Math.PI - ((h - 6 + 24) % 24) / 24 * 2 * Math.PI; return [200 + 150 * Math.cos(a), 200 - 150 * Math.sin(a)].map(x => +x.toFixed(1)); };
const arc = (a, b) => `M${spot(a).join(' ')}A150 150 0 ${b - a > 12 ? 1 : 0} 1 ${spot(b).join(' ')}`;

function ringHtml(date, items) {
  const k = items.filter(isMarked).length, count = word => items.filter(it => it.word === word).length, skipped = count('skipped'), mixed = count('mixed'), now = isToday(date);
  const parts = PARTS.map(([id, label]) => {
    const [a, b, x, y] = SPAN[id], list = items.filter(it => it.part === id), path = arc(a + 0.42, b - 0.42);
    if (!list.length) return `<path class="is-rest" d="${path}"/>`;
    const f = list.filter(isMarked).length / list.length;
    return `<path class="is-track" d="${path}"/>${f ? `<path d="${path}" pathLength="1" stroke="url(#gRing)" stroke-dasharray="${f} 2"/>` : ''}<text x="${x}" y="${y}">${label}</text>`;
  }).join('');
  const [h, m] = wall().slice(11).split(':'), [sx, sy] = spot(+h + m / 60);
  return `<section class="td-ring" aria-labelledby="rg-h"><h2 class="heading" id="rg-h">${now ? 'Today' : longDay(date)} on the ring</h2><svg class="td-arc" viewBox="30 30 340 340" role="img" aria-label="${k} of ${items.length} marked"><defs><linearGradient id="gRing" gradientUnits="userSpaceOnUse" x1="50" y1="60" x2="350" y2="340"><stop offset="0" class="te-stop-1"/><stop offset=".55" class="te-stop-2"/><stop offset="1" class="te-stop-3"/></linearGradient></defs>${parts}<line class="s1-ring__horizon" x1="70" y1="200" x2="330" y2="200"/>${now ? `<circle class="s1-ring__sun" cx="${sx}" cy="${sy}" r="10"/>` : ''}<text class="is-fig" x="196" y="188">${k}</text><text class="is-of" x="200" y="226">of ${items.length} marked</text></svg><p class="te-small te-soft">${k - skipped - mixed} done, ${skipped} skipped${mixed ? `, ${mixed} partly done` : ''}, ${items.length - k} not marked.${now ? ' The dot is now.' : ''}</p></section>`;
}

const firstDay = () => [S.week.firstDay, S.week.today].sort()[0];

function daysHtml(date) {
  const off = shellState !== 'home' || stale();
  const bars = S.week.days.map(({date: d}) => {
    const items = itemsOn(d), all = items.length, k = items.filter(isMarked).length;
    return `<button class="te-day" type="button" data-act="td-day" data-id="${d}" aria-pressed="${d === date}"${off || d < firstDay() ? ' disabled' : ''} data-v="--lv:${all ? (k / all).toFixed(3) : 0}" data-sum="${all ? `${k} of ${all}` : 'None'}" aria-label="${longDay(d)}: ${all ? `${k} of ${all} marked` : 'nothing due'}"><span>${DAYS[weekday(d)]}</span></button>`;
  }).join('');
  const older = off ? `<p class="te-small te-soft">Other days open when ${back()}.</p>`
    : `<form class="te-field" id="td-older"><label for="older">An older day</label><div class="coach-form"><input class="te-input" id="older" type="date" required min="${firstDay()}" max="${S.week.today}" value="${S.week.days.some(d => d.date === date) ? '' : date}"><button class="te-btn" type="submit">Show</button></div></form>`;
  return `<section class="td-days te-stack nu-week" aria-labelledby="dy-h"><h2 class="heading" id="dy-h">Earlier days</h2><div><p class="te-topend">All marked</p><div class="te-week" role="group" aria-label="Share marked per day, last 7 days">${bars}</div></div>${older}</section>`;
}

// ---------- the screen ----------
const head = (title, sub = '') => `<header class="top"><h1 class="title" id="s1-h" tabindex="-1">${title}</h1>${sub ? `<div class="te-small te-soft nu-sub">${sub}</div>` : ''}</header>`;
const SKEL = '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--ring"></div></div></section>';
const alone = html => `<div class="td-grid"><div class="td-list">${html}</div></div>`;
const addPlan = () => act('Add medication or supplement', 'td-new', ' te-btn--primary', 'medication');
const topHtml = (tag = '') => {
  const date = shownDay();
  return S.sel && !isToday(S.sel) ? head(longDay(date), link('Back to today', 'td-day', '') + tag) : stale() ? head(longDay(date), tag) : head('Today', `<span>${longDay(date)}</span>${tag}`);
};

// The day is not here: it is being read, could not be read, or this device does not hold it.
function waitingHtml() {
  if (shellState !== 'home') {
    if (S.sel) return topHtml() + `<section class="blk"><p class="te-small te-soft">This day shows when ${back()}.</p></section>` + unsentHtml();
    return topHtml() + (S.looked ? alone(`${dayPlan.block()}<section class="s1-note"><h2>No list on this device</h2><p class="te-small te-soft">TopEnd keeps the last list until the end of the next day. Today’s list shows when ${back()}.</p></section>${unsentHtml()}${habitsHtml()}${logHtml()}`) : '');
  }
  const planned = S.sel ? '' : dayPlan.block({quiet: !S.failed}), training = planned && alone(planned);
  if (S.failed === 'noZone') return topHtml() + `<section class="s1-note" aria-labelledby="f-h"><h2 id="f-h">No body data or targets.</h2><p class="te-small">Set up TopEnd again to see your day.</p><div class="te-row">${act('Set up', 'td-setup', ' te-btn--primary te-btn--small')}</div></section>` + unsentHtml();
  // Load again reads the habits too, so a failure of theirs is not said beside it.
  if (S.failed) return topHtml() + `<section class="s1-note" aria-labelledby="f-h"><h2 id="f-h">${S.sel ? 'This' : 'Your'} day could not load.</h2><div class="te-row">${act('Load again', 'td-reload', ' te-btn--primary te-btn--small')}</div></section>` + training + unsentHtml() + habitsHtml('') + logHtml();
  return topHtml() + training + SKEL;
}

function nothingDue(date) {
  const {next} = S.week, now = isToday(date);
  const more = !now ? '' : next ? `<p>Next: ${esc(next.name)}, ${longDay(next.date)}.</p>` : `<p>None of your plans is due again.</p><div class="te-row">${addPlan()}</div>`;
  return `<div class="blk"><h2 class="heading">Nothing due ${now ? 'today' : 'on this day'}</h2>${more}</div>`;
}

// An item of yesterday that is marked here stays until the owner leaves, so it does not go from under the finger.
function yesterdayHtml() {
  const late = itemsOn(shift(S.week.today, -1)).filter(it => !isMarked(it) || S.late[it.about]);
  return late.length ? `<section class="te-stack" aria-labelledby="y-h"><div class="td-head"><h2 class="heading" id="y-h">Yesterday</h2><span class="te-small te-soft">Not marked yet</span></div><ul class="td-items">${late.map(it => itemRow(it, true)).join('')}</ul></section>` : '';
}

function screenHtml() {
  const date = shownDay();
  if (!S.week || !dayOf(date)) return waitingHtml();
  if (!S.week.firstDay) return topHtml() + `<div class="te-empty"><b class="te-fig" aria-hidden="true">0</b><h2>Nothing planned yet</h2><p>Add what you take and do. It stands here on the days it is due.</p><div class="te-row">${addPlan()}${act('Add a care routine', 'td-new', '', 'routine')}</div></div>` + alone(dayPlan.block() + unsentHtml() + habitsHtml() + logHtml());
  const items = itemsOn(date), left = items.filter(it => !isMarked(it)).length;
  if (S.foldedFor !== date) {
    S.foldedFor = date;
    S.folded = isToday(date) ? Object.fromEntries(PARTS.map(([id]) => [id, items.some(it => it.part === id) && items.every(it => it.part !== id || isMarked(it))])) : {};
  }
  const tag = items.length ? `<span class="te-tag">${left ? `${left} to mark` : 'All marked'}</span>` : '';
  const last = stale() && date === S.week.today ? `<section class="s1-note"><h2>The last list TopEnd read</h2><p class="te-small te-soft">Today’s list shows when ${back()}. A mark here counts for ${longDay(date)}.</p></section>` : '';
  return topHtml(tag) + `<div class="td-grid"><div class="td-list">${S.sel && !isToday(S.sel) ? '' : dayPlan.block()}${last}${unsentHtml()}${items.length ? partsHtml(items) : nothingDue(date)}${isToday(date) ? yesterdayHtml() : ''}${habitsHtml()}${logHtml()}</div>${items.length ? ringHtml(date, items) : ''}${needHtml(date)}${daysHtml(date)}</div>`;
}

// ---------- drawing ----------
function keepFolds() {
  for (const el of root ? root.querySelectorAll('details[data-fold]') : []) S.folds[el.dataset.fold] = el.open;
}

const TWIN = {'[data-act="td-undo"]': '[data-act="td-skip"]', '[data-act="td-skip"]': '[data-act="td-undo"]'};
const seen = key => key ? [...root.querySelectorAll(key)].find(el => el.getClientRects().length) : null;

// The control in focus keeps it; Skip and Undo stand in for each other, and the heading for a control that is gone.
function render({focus = false} = {}) {
  if (!root || !root.isConnected) return;
  const key = keyOf(document.activeElement, root), main = root.closest('.s1-main'), top = main?.scrollTop, typed = root.querySelector('#older')?.value;
  keepFolds();
  root.innerHTML = screenHtml();
  applyVars(root);
  watchDay();
  if (focus) { root.querySelector('#s1-h').focus({preventScroll: true}); return; }
  if (typed && root.querySelector('#older')) root.querySelector('#older').value = typed;
  if (main) main.scrollTop = top;
  if (key) (seen(key) || seen(key.replace(/^\[data-act="td-(undo|skip)"\]/, x => TWIN[x])) || root.querySelector('#s1-h')).focus({preventScroll: true});
}

// ---------- the calls ----------
async function readDays(from, to) {
  const res = await ctx.api(`/api/care/days?from=${from}&to=${to}`);
  if (!res.ok) throw Object.assign(new Error('days'), {status: res.status});
  const answer = await res.json();
  if (!Array.isArray(answer.days) || !answer.today) throw new Error('days');
  return answer;
}

// The service says which day is today; the device's own day is the first guess, and may be ahead or behind.
async function readWeek() {
  let to = deviceDay();
  for (let i = 0; i < ASKS; i++) {
    try {
      const answer = await readDays(shift(to, 1 - WEEK), to);
      if (answer.today === to) return answer;
      to = answer.today;
    } catch (e) {
      if (e.status !== 400) throw e;
      to = shift(to, -1);
    }
  }
  throw new Error('days');
}

const store = () => pending.keepList({date: S.week.today, zone: S.week.zone, list: S.week});

function adopt(answer) {
  setZone(answer.zone);
  S.week = {...answer, seen: deviceDay()};
  if (S.sel === answer.today) S.sel = '';
  store();
}

// whole: the seven days too; without it only the older day the owner chose. A read that is overtaken by another leaves its part to that one.
async function load({whole = true} = {}) {
  const s = S, asked = ++s.asked, at = writes, got = {week: null, day: null, failed: ''};
  s.whole ||= whole || !s.week;
  try {
    if (s.whole) got.week = await readWeek();
    const days = (got.week || s.week).days;
    if (s.sel && !days.some(d => d.date === s.sel)) got.day = (await readDays(s.sel, s.sel)).days[0];
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
    got.failed = e.status === 409 ? 'noZone' : 'away';
  }
  if (S !== s || s.asked !== asked) return;
  if (writes !== at) { await load({whole}); return; }
  s.failed = got.failed;
  if (got.failed === 'noZone') s.week = null;
  if (got.week) { s.whole = false; adopt(got.week); }
  if (got.day) s.older[got.day.date] = got.day;
}

// What an opening without a connection needs of the habits ticked by hand: the days wanted, how the week stands, and this week's ticks by date (R159).
const storeHabits = () => pending.keepList({date: S.habits.today, zone: S.habits.zone, list: S.habits.habits.filter(h => h.measure === 'tick').map(h => ({id: h.id, text: h.text, days: h.week.want, state: h.week.state, ticks: h.week.days.flatMap((d, i) => d === 'held' ? [shift(h.week.from, i)] : [])}))}, pending.HABITS);

function fromKept({date, zone: tz, list}) {
  const from = shift(date, -weekday(date));
  return {today: date, zone: tz, seen: date, habits: list.map(({id, text, days, state, ticks}) => ({id, text, measure: 'tick', way: 'days', days, reason: null, tick: null,
    week: {from, state: state || 'run', want: days, days: Array.from({length: WEEK}, (_, i) => shift(from, i)).map(d => ticks.includes(d) ? 'held' : d < date ? 'not' : 'open')}}))};
}

// Read beside the days and drawn by itself, so neither waits for the other or fails with it.
async function readHabits() {
  const s = S, asked = ++s.habitsAsked, at = writes, old = () => S !== s || s.habitsAsked !== asked;
  try {
    const res = await ctx.api('/api/habits/today'), answer = res.ok ? await res.json() : null;
    if (old()) return;
    if (writes !== at) { await readHabits(); return; }
    if (res.status === 409) Object.assign(s, {habits: null, habitsFailed: false});
    else if (!Array.isArray(answer?.habits)) throw new Error('habits');
    else {
      setZone(answer.zone);
      Object.assign(s, {habits: {...answer, seen: deviceDay()}, habitsFailed: false});
      storeHabits();
    }
  } catch (e) {
    if (e instanceof ctx.SignedOut || old()) return;
    s.habitsFailed = true;
  }
  if (s.week || s.failed) render();
}

// ---------- the places of the private tracks ----------
// They have no zone of their own in the answer, so their list is kept again once the owner's zone is known.
function setZone(tz) {
  const other = tz !== zone;
  zone = tz;
  if (other) storePlaces();
}
function storePlaces() {
  if (!S.places?.readAt) return;
  const {list, readAt} = S.places;
  if (list.length) pending.keepList({date: wall(readAt).slice(0, 10), zone: zone || deviceZone(), list}, pending.PLACES);
  else pending.dropList('dependency');
}

// Read by itself like the habits. Without an answer the button stands for those read before, or kept on this device.
async function readPlaces() {
  const s = S, asked = ++s.placesAsked, old = () => S !== s || s.placesAsked !== asked, drawn = JSON.stringify(s.places?.list || []);
  let list = null;
  try {
    const res = await ctx.api('/api/dependency/places');
    if (res.ok) list = await res.json(); else if (res.status === 409) list = [];
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  if (old()) return;
  if (Array.isArray(list)) {
    s.places = {list: list.map(({id, place, takesAmount}) => ({id, place, takesAmount})), readAt: Date.now()};
    storePlaces();
  } else if (!s.places) {
    const kept = await pending.readList(pending.PLACES);
    if (old() || !Array.isArray(kept?.list)) return;
    s.places = {list: kept.list};
  }
  if (JSON.stringify(s.places.list) !== drawn && (s.week || s.failed)) render();
}

async function refresh(options) {
  const s = S;
  if (!options) { readHabits(); readPlaces(); }
  await load(options);
  if (S === s) render();
}

// Reads the lines that wait. What was just set is shown from here until its line is written and no send of it runs.
async function settle() {
  const s = S, listed = ++s.listed, over = [...s.shown].filter(([about, x]) => x.saved && !pending.isSending(about));
  const lines = await pending.list();
  if (S !== s || s.listed !== listed) return;
  s.lines = lines;
  zone ||= entryLines().map(l => l.detail.zone).find(Boolean) || '';
  for (const [about, x] of over) if (s.shown.get(about) === x && !pending.isSending(about)) s.shown.delete(about);
}

async function fill({opened = false} = {}) {
  const s = S;
  await settle();
  if (S !== s) return;
  if (opened && s.week) { s.foldedFor = ''; render(); }
  if (shellState === 'home') {
    readHabits();
    readPlaces();
    await load();
  } else if (!s.week || !s.habits || !s.places) {
    const [kept, habits, places] = await Promise.all([pending.readList(), pending.readList(pending.HABITS), pending.readList(pending.PLACES)]);
    if (S !== s) return;
    if (kept?.list?.days && !s.week) { s.week = kept.list; zone = kept.zone; }
    if (Array.isArray(habits?.list) && !s.habits) { zone ||= habits.zone; s.habits = fromKept(habits); }
    if (Array.isArray(places?.list) && !s.places) { zone ||= places.zone; s.places = {list: places.list}; }
    s.looked = true;
  }
  if (S === s) render();
}

// ---------- marks and uses ----------
function requestOf(l) {
  const {planId, versionId, date, part, time, amount, unit} = l.detail, own = {id: l.id, after: l.after, planId, versionId, date, ageMs: Math.max(0, Date.now() - Date.parse(l.takenAt))};
  if (l.kind === 'mark') return ['/api/care/marks', {...own, part, state: l.state?.state || 'open', steps: l.state?.steps || {}}];
  return ['/api/care/uses', {...own, useId: l.about, ...(l.state || {time, amount, unit}), removed: !l.state}];
}

// The service holds this record now, so the days read before it hold it too.
function took(l) {
  const {date, planId, part} = l.detail, d = dayOf(date);
  writes++;
  S.last[l.about] = l.id;
  if (!d) return;
  if (l.kind === 'mark') {
    const it = d.items.find(x => x.plan === planId && x.part === part);
    if (it) it.mark = l.state && {id: l.id, ...l.state, madeAt: l.takenAt};
  } else {
    const e = d.asNeeded.find(x => x.plan === planId);
    if (e) e.uses = [...e.uses.filter(u => u.useId !== l.about), ...(l.state ? [{...l.state, useId: l.about, id: l.id}] : [])];
  }
  if (S.week.days.includes(d)) store();
}

pending.sendsWith(['mark', 'use'], {request: requestOf, took});

// A tick counts at once, also one made on the habit's own screen.
goals.whenTaken(l => {
  writes++;
  const {of, day: date} = l.detail, h = l.kind === 'tick' && S.habits?.habits.find(x => x.id === of), i = h ? Math.round((utc(date) - utc(h.week.from)) / 86400000) : -1;
  if (!h || !(i in h.week.days)) return;
  h.week.days[i] = l.state ? 'held' : date < S.habits.today ? 'not' : 'open';
  if (date === S.habits.today) h.tick = l.state ? l.id : null;
  storeHabits();
});

const lineOf = about => entryLines().find(l => l.about === about);

// Shows the state at once, keeps it on this device and sends it. again: the day has to be read once more after it.
async function put(entry, before, after, words, again) {
  const s = S, online = shellState === 'home', {about} = entry;
  entry.detail.zone = zone;
  s.shown.set(about, entry);
  s.tapped.set(about, entry);
  render();
  if (online) ctx.say(`${words}.`);
  await pending.keep({...entry, before, after});
  entry.saved = true;
  if (online) await pending.send(about, ctx);
  if (S !== s || s.tapped.get(about) !== entry) return;
  await settle();
  if (S !== s || s.tapped.get(about) !== entry) return;
  render();
  const left = lineOf(about);
  if (left?.refused) ctx.say(entryLine(left).no);
  else if (!online || left) ctx.say(`${words}${left ? ', kept on this device' : ''}.`);
  if (online && (left?.refused || (again && !left))) await refresh();
  else if (online && !left && (entry.kind === 'tick' || S.habits?.habits.some(h => h.plan && h.plan === entry.detail.planId))) await readHabits();
}

function tick(id) {
  const h = S.habits?.habits.find(x => x.id === id), date = S.habits?.today;
  if (!h) return;
  const about = goals.aboutTick(id, date), i = dayIn(h), entry = {kind: 'tick', about, state: ticked(h, i) ? null : {done: true}, takenAt: new Date().toISOString(), detail: {of: id, name: h.text, day: date}};
  put(entry, h.week.days[i] === 'held' ? {done: true} : null, goals.lastOf(about) || h.tick, whatOf(entry), false);
}

// id: the plan, the day and the part of an item, and for one step of a routine its id.
function pick(id) {
  const [plan, date, part, ...rest] = id.split(' '), about = `${plan} ${date} ${part}`;
  return {it: itemsOn(date).find(x => x.about === about), step: rest.join(' ')};
}

function mark(id, to) {
  const {it, step} = pick(id);
  if (!it) return;
  const steps = Object.fromEntries(it.steps.map(s => [s.id, !step || s.id === step ? to : it.now?.steps[s.id] || 'open'])), all = Object.values(steps);
  const next = {state: all.every(x => x === (all[0] || to)) ? all[0] || to : 'open', steps}, state = wordOf(next) ? next : null;
  if (isToday(shownDay()) && it.date !== S.week.today) S.late[it.about] = true;
  const mine = dayOf(it.date).items.find(x => aboutMark(x, it.date) === it.about);
  put({kind: 'mark', about: it.about, state, takenAt: new Date().toISOString(), detail: {planId: it.plan, versionId: it.versionId, date: it.date, part: it.part, name: nameOf(it)}},
    markOf(mine), mine.mark?.id || S.last[it.about] || null, `${nameOf(it)}: ${sayMark(state)}`, !state);
}

function setUse(e, date, useId, state, words) {
  const own = e.uses.find(u => u.useId === useId), before = own ? {time: own.time, amount: own.amount, unit: own.unit} : null, was = usesOn(e, date).find(u => u.useId === useId) || state;
  put({kind: 'use', about: useId, state, takenAt: new Date().toISOString(), detail: {planId: e.plan, versionId: e.versionId, date, name: e.name, time: was.time, amount: was.amount, unit: was.unit}},
    before, own?.id || S.last[useId] || null, words, true);
}

// ---------- the sheet of a use ----------
function useError(words, input) {
  const note = sheet.el.querySelector('#u-e');
  note.textContent = words;
  note.hidden = false;
  for (const el of sheet.el.querySelectorAll('.te-input')) { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', 'u-e');
  input.focus();
}

function saveUse(e, date, use) {
  const time = sheet.el.querySelector('#u-t'), amount = sheet.el.querySelector('#u-a'), t = time.value.slice(0, 5);
  if (amount && !(+amount.value > 0)) { useError('Enter an amount above 0.', amount); return; }
  if (date === deviceDay() && t > wall().slice(11)) { useError('That time is still ahead.', time); return; }
  setUse(e, date, use?.useId || pending.newId(), {time: t, amount: amount ? +amount.value : null, unit: amount ? use?.unit || e.unit : null}, `${e.name} logged at ${t}`);
  sheet.close();
}

function useSheet(e, use) {
  const date = shownDay(), name = esc(e.name), unit = use ? use.unit : e.unit;
  const amount = e.kind === 'routine' ? '' : `<div class="te-field"><label for="u-a">Amount, ${esc(UNITS[unit] || unit)}</label><input class="te-input" id="u-a" type="number" inputmode="decimal" min="0" step="any" value="${use ? use.amount : e.amount}" required></div>`;
  const box = sheet.open(use ? `Change ${name}` : `Log ${name}`, `<form class="te-stack">${amount}<div class="te-field"><label for="u-t">Time, ${isToday(date) ? 'today' : longDay(date)}</label><input class="te-input" id="u-t" type="time" required value="${esc(use ? use.time : wall().slice(11))}"></div><p class="ca-err" id="u-e" role="alert" hidden></p><div class="te-row"><button class="te-btn te-btn--primary" type="submit">${use ? 'Save the change' : 'Log it'}</button>${use ? act('Remove', 'td-use-del', '', null, ` aria-label="Remove ${name} at ${esc(use.time)}"`) : ''}</div></form>`);
  box.addEventListener('submit', ev => { ev.preventDefault(); saveUse(e, date, use); });
  box.querySelector('[data-act="td-use-del"]')?.addEventListener('click', () => { setUse(e, date, use.useId, null, `${e.name} at ${use.time} removed`); sheet.close(); });
}

// ---------- the list of what is not sent ----------
// The answer is what was said, or '' when the line got no answer.
async function sendLine(l) {
  const s = S;
  await pending.send(l.about, ctx);
  await settle();
  if (S !== s) return '';
  const left = lineOf(l.about);
  if (left && !left.refused) return '';
  const sent = `Sent: ${whatOf(l)}.`;
  if (!left && l.kind === 'weigh') return weigh.sent(ctx, l, deviceDay(), `${sent} `);
  const words = left ? entryLine(left).no : sent;
  ctx.say(words);
  return words;
}

async function sendOne(id) {
  const s = S, l = S.lines.find(x => x.id === id);
  if (!l) return;
  if (pending.MEALS.includes(l.kind)) { ctx.resend(id); return; }
  const answered = await sendLine(l);
  if (S !== s) return;
  render({focus: answered && root.contains(document.activeElement)});
  if (answered) await refresh(); else ctx.say(`Not sent. ${AWAY}`);
}

// Entries first. A meal needs its proposal checked, so the first one opens in the log screen.
// told: what was said of each line, so that the last words do not take the place of it; days: of that, the weights that were sent.
async function sendAll() {
  const s = S, told = [], days = [];
  for (const l of entryLines().filter(x => !x.refused)) {
    const words = await sendLine(l);
    if (S !== s) return;
    if (!words) { render(); ctx.say([...told, `Not sent. ${AWAY}`].join(' ')); return; }
    told.push(words);
    if (l.kind === 'weigh' && !lineOf(l.about)) days.push(words);
  }
  const meal = S.lines.find(l => pending.MEALS.includes(l.kind)), no = entryLines().some(l => l.refused);
  if (meal && root.isConnected) { ctx.resend(meal.id, told.join(' ')); return; }
  render({focus: root.contains(document.activeElement)});
  ctx.say([...days, no ? 'Sent. Some were not accepted.' : 'Everything is sent.'].join(' '));
  await refresh();
}

async function drop(id) {
  const s = S, l = S.lines.find(x => x.id === id);
  if (!l) return;
  const {what} = pending.MEALS.includes(l.kind) ? mealLine(l) : entryLine(l);
  await pending.discard(id).catch(() => {});
  await settle();
  if (S !== s) return;
  render({focus: true});
  ctx.say(`Discarded: ${what}.`);
  if (shellState === 'home' && l.about) await refresh();
}

// ---------- events ----------
function openDay(date) {
  S.sel = date === S.week?.today ? '' : date;
  Object.assign(S, {late: {}, foldedFor: '', failed: ''});
  root.replaceChildren();
  S.folds = {};
  render({focus: true});
  root.closest('.s1-main').scrollTop = 0;
  ctx.say(S.sel ? longDay(S.sel) : 'Today');
  if (S.sel && shellState === 'home' && !S.week.days.some(d => d.date === S.sel)) refresh({whole: false});
}

const WEIGHING = {
  get ctx() { return ctx; }, get root() { return root; }, get online() { return shellState === 'home'; }, get today() { return deviceDay(); }, get zone() { return zone; },
  changed: async () => { await settle(); render(); },
};
const PRIVATELY = {
  get ctx() { return ctx; }, get root() { return root; }, get online() { return shellState === 'home'; }, get zone() { return zone; }, get places() { return S.places?.list || []; },
  changed: WEIGHING.changed,
};
const entryOf = plan => dayOf(shownDay())?.asNeeded.find(e => e.plan === plan);
const ACTS = {
  'td-done': id => { const {it, step} = pick(id); mark(id, (step ? it?.now?.steps[step] : it?.word) === 'done' ? 'open' : 'done'); },
  'td-skip': id => mark(id, 'skipped'),
  'td-undo': id => mark(id, 'open'),
  'td-open': id => { S.open[id] = !S.open[id]; render(); },
  'td-day': openDay,
  'td-send': sendOne,
  'td-send-all': sendAll,
  'td-drop': drop,
  'td-use-new': plan => { const e = entryOf(plan); if (e) useSheet(e, null); },
  'td-use-edit': id => { const [plan, useId] = id.split(' '), e = entryOf(plan), use = e && usesOn(e, shownDay()).find(u => u.useId === useId); if (use) useSheet(e, use); },
  'td-tick': tick,
  'td-habit': id => ctx.go('habit', id),
  'td-habits': () => { S.habitsFailed = false; render(); readHabits(); },
  weigh: () => weigh.open(WEIGHING),
  private: () => dependency.logPrivate(PRIVATELY),
  'td-new': kind => ctx.go('form', {kind}),
  'td-reload': () => { S.failed = ''; render({focus: true}); fill(); },
  'td-setup': () => location.reload(),
};

function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && !b.disabled && ACTS[b.dataset.act]) ACTS[b.dataset.act](b.dataset.id);
}

function onSubmit(e) {
  e.preventDefault();
  if (e.target.id === 'td-older') openDay(root.querySelector('#older').value);
}

// ---------- a new day while the screen is open ----------
function watchDay() {
  clearTimeout(dayTimer);
  const [h, m] = wall().slice(11).split(':');
  dayTimer = setTimeout(newDay, (1440 - h * 60 - m) * 60000 - Date.now() % 60000);
}

// The list of the day that ended stands under its own day until today's is read.
function newDay() {
  if (!root || !root.isConnected) return;
  if (!stale() && !habitsOld()) { watchDay(); return; }
  if (shellState === 'home') refresh(); else render();
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (stale() || habitsOld())) newDay(); });

// ---------- the shell's side ----------
export async function mount(el, shellCtx, {focus = false, state = 'home', opened = false, reload = false} = {}) {
  keepFolds();
  ctx = shellCtx;
  shellState = state;
  if (root !== el) {
    root = el;
    el.addEventListener('click', onClick);
    el.addEventListener('submit', onSubmit);
  }
  if (opened || focus) {
    Object.assign(S, {sel: '', open: {}, late: {}, folds: {}, foldedFor: ''});
    if (state === 'home' && stale()) S.week = null;
    if (state === 'home' && habitsOld()) S.habits = null;
  }
  dayPlan.inToday(el, shellCtx, {state, draw: render, anew: opened || focus, reload});
  render({focus});
  if (focus || opened || reload || state !== 'home' || !S.week || S.failed) await fill({opened: opened || focus});
}

export function reset() {
  sheet.close({restore: false});
  weigh.shut();
  clearTimeout(dayTimer);
  S = fresh();
  zone = '';
}

// After an erase, an undo, or when the list this device kept is over: nothing read before may stay on the screen.
export function forget(part) {
  if (part === 'meals') {
    Object.assign(S, {habits: null, habitsAsked: S.habitsAsked + 1});
    return;
  }
  if (part !== 'care') weigh.shut();
  const focus = !!sheet.el || !!root?.contains(document.activeElement);
  sheet.close({restore: false});
  S = fresh();
  if (!root || !root.isConnected) return;
  render({focus});
  fill();
}
