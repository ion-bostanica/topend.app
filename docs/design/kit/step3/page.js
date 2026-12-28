import {wordmark} from '../app/js/signin.js';
import {PARTS, DAYS, FULL, UNITS, TODAY, PLANS, shift, weekday, clock, day, longDay, dose, unit, and, version, doseOn, ended, itemsOn as itemsBy, nameOn, asMarked, often, when, cap, seedMarks} from './data.js';

const name = (location.hash.slice(1).split('.')[0]) || 'today';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const data = o => Object.entries(o).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
const btn = (label, act, cls = '', o = {}, extra = '') => `<button class="te-btn${cls}" type="button" data-act="${act}"${data(o)}${extra}>${label}</button>`;
const link = (label, act, o = {}, aria = '') => `<button class="te-link" type="button" data-act="${act}"${data(o)}${aria ? ` aria-label="${esc(aria)}"` : ''}>${label}</button>`;
const head = (title, sub = '', back = '') => `<header class="top">${back ? `<div>${link(back[0], 'go', {to: back[1]})}</div>` : ''}<h1 class="title" id="s1-h" tabindex="-1">${title}</h1>${sub ? `<div class="te-small te-soft nu-sub">${sub}</div>` : ''}</header>`;
const plural = (k, one, many = one + 's') => `${k} ${k === 1 ? one : many}`;
const YESTERDAY = shift(TODAY, -1);
const $ = (q, el = document) => el.querySelector(q);
const say = text => { $('#live').textContent = text; };

let plans = structuredClone(PLANS);
let marks = seedMarks(name);
const itemsOn = (list, date) => itemsBy(list, date, marks);
const S = {waiting: [], again: false, gone: false, view: 'today', date: TODAY, open: {}, folds: {}, folded: {}, off: name === 'offline', unsent: [], uses: [
  {id: 'u1', plan: 'ibu', on: TODAY, t: '09:10', amount: 400, unit: 'mg'}, {id: 'u2', plan: 'ibu', on: shift(TODAY, -4), t: '21:30', amount: 400, unit: 'mg'}], form: null, problem: '', busy: false};
let dialog = null, uid = 9;

// ---------- Today ----------
const planOf = id => plans.find(p => p.id === id);
const stepsOf = it => it.steps.map(([id]) => marks[it.key]?.steps[id] || '');
// '' | done | skipped | part (some steps open) | mixed (every step marked, not all the same)
function state(it) {
  const m = marks[it.key], l = stepsOf(it);
  if (!m || !l.length) return m ? m.s : '';
  return l.every(x => x === l[0]) ? l[0] : l.every(x => x) ? 'mixed' : 'part';
}
const isMarked = it => ['done', 'skipped', 'mixed'].includes(state(it));
const share = date => { const l = itemsOn(plans, date), k = l.filter(isMarked).length; return {k, all: l.length}; };
const ICON = {done: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.6 4.6L19 7.5"/></svg>', skipped: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg>'};
const madeWord = m => m.kept ? 'Kept on this device' : '';

function check(label, s, o, part = 0) {
  return `<button class="td-check${s === 'skipped' ? ' td-check--skip' : ''}" type="button" data-act="done"${data(o)} aria-pressed="${s === 'done' ? 'true' : s === 'part' || s === 'mixed' ? 'mixed' : 'false'}" aria-label="Done: ${esc(label)}" style="--part:${part}">${ICON[s] || ''}</button>`;
}
const doing = (s, label, o) => s ? link('Undo', 'undo', o, `Undo ${label}`) : link('Skip', 'skip', o, `Skip ${label}`);

const nameOf = (it, what = it.name) => what + (it.v.parts.length > 1 ? `, ${PARTS.find(x => x[0] === it.part)[2]}` : '');
const made = (m, date) => !m.t ? '' : m.on && m.on !== date ? `, marked on ${day(m.on)} at ${m.t}` : ` at ${m.t}`;
function itemRow(it, late = false) {
  const m = marks[it.key], s = state(it), p = it.plan, routine = p.kind === 'routine', open = !!S.open[it.key], label = `${nameOf(it)}${it.date === TODAY ? '' : ', ' + longDay(it.date)}`;
  const did = stepsOf(it).filter(x => x === 'done').length, skips = stepsOf(it).filter(x => x === 'skipped').length;
  const facts = [routine ? plural(it.steps.length, 'step') : it.dose, late && PARTS.find(x => x[0] === it.part)[2], it.at && `at ${it.at}`].filter(Boolean).join(', ') + (it.v.note ? `. ${esc(it.v.note)}` : '');
  const word = s === 'part' || s === 'mixed' ? `${did} of ${it.steps.length} done${skips ? `, ${skips} skipped` : ''}` : s ? `${s === 'done' ? 'Done' : 'Skipped'}${made(m, it.date)}` : '';
  const sub = `<p>${word ? `<b>${word}</b>${m.kept ? `, ${madeWord(m).toLowerCase()}` : ''}. ` : ''}${facts}${word ? '' : `${/[.!?]$/.test(facts) ? '' : '.'} Not marked`}</p>`;
  const title = routine ? `<h3><button class="td-open" type="button" data-act="open" data-key="${it.key}" aria-expanded="${open}"><b>${esc(it.name)}</b></button></h3>` : `<h3>${esc(it.name)}</h3>`;
  const steps = routine && open ? `<ul class="td-steps">${it.steps.map(([id, x]) => { const st = m?.steps[id] || ''; return `<li class="td-item">${check(nameOf(it, x), st, {key: it.key, step: id})}<div><h4>${esc(x)}</h4><p>${st === 'done' ? 'Done' : st ? 'Skipped' : 'Not marked'}</p></div>${doing(st, nameOf(it, x), {key: it.key, step: id})}</li>`; }).join('')}</ul>` : '';
  return `<li class="td-item">${check(label, s, {key: it.key}, routine ? did / it.steps.length : 0)}<div>${title}${sub}</div>${doing(s, label, {key: it.key})}${steps}</li>`;
}

function partsHtml(date, items) {
  return `<div class="td-parts">${PARTS.map(([id, label]) => {
    const list = items.filter(it => it.part === id), k = list.filter(isMarked).length;
    if (!list.length) return '';
    const rows = `<ul class="td-items">${list.map(it => itemRow(it)).join('')}</ul>`;
    if (S.folded[date + id]) return `<details class="te-fold" data-fold="${date + id}"${S.folds[date + id] ? ' open' : ''}><summary><span><b>${label}</b><small>${k < list.length ? `${k} of ${list.length} marked` : k === 1 ? 'Marked' : `All ${k} marked`}</small></span></summary><div class="td-folded">${rows}</div></details>`;
    return `<section class="te-stack" aria-labelledby="p-${id}"><div class="td-head"><h2 class="heading" id="p-${id}">${label}</h2><span class="te-small te-soft">${k} of ${list.length} marked</span></div>${rows}</section>`;
  }).join('')}</div>`;
}

function unsentHtml() {
  if (!S.unsent.length) return '';
  const rows = S.unsent.map(u => `<div class="s1-row"><div><strong>${esc(u.what)}</strong><br><span class="te-small te-soft">${esc(u.sub)}</span>${u.no ? `<p class="ca-err">${esc(u.no)}</p>` : ''}</div><div class="te-row">${u.no ? '' : btn('Send', 'send', ' te-btn--small te-btn--primary', {id: u.id}, `${S.off ? ' disabled' : ''} aria-label="Send ${esc(u.what)}"`)}${btn('Discard', 'drop', ' te-btn--small', {id: u.id}, ` aria-label="Discard ${esc(u.what)}"`)}</div></div>`).join('');
  return `<section class="s1-note" aria-labelledby="us-h"><h2 id="us-h">Not sent yet</h2><p class="te-small te-soft">Kept on this device until you send or discard it.</p>${rows}${S.unsent.filter(u => !u.no).length > 1 && !S.off ? `<div class="te-row">${btn(`Send all ${S.unsent.filter(u => !u.no).length}`, 'sendall', ' te-btn--small')}</div>` : ''}</section>`;
}

function needHtml(date) {
  const offered = p => { const v = version(p, date); return v.freq === 'need' && p.start <= date && (!v.end || date <= v.end); }, list = plans.filter(p => !p.removed && (offered(p) || S.uses.some(u => u.plan === p.id && u.on === date)));
  if (!list.length) return '';
  const rows = list.map(p => {
    const v = version(p, date), uses = S.uses.filter(u => u.plan === p.id && u.on === date).sort((a, b) => a.t.localeCompare(b.t)), last = S.uses.filter(u => u.plan === p.id && u.on < date).sort((a, b) => b.on.localeCompare(a.on))[0];
    const log = uses.map(u => `<div class="te-row"><p><b>${u.t}</b>${u.amount ? `, ${dose(u.amount, u.unit)}` : ''}${u.kept ? ', kept on this device' : ''}</p>${link('Change', 'use-edit', {id: u.id}, `Change ${p.name} at ${u.t}`)}</div>`).join('');
    return `<li class="td-item td-uses" style="grid-template-columns:minmax(0,1fr) auto"><div><h3>${esc(nameOn(p, date))}</h3><p>${!offered(p) ? v.freq === 'need' ? `Last day ${longDay(v.end)}` : `Now ${often(v)}` : p.kind === 'routine' ? plural(v.steps.length, 'step') : dose(doseOn(v, date), v.unit)}${uses.length ? '' : `. ${last ? `Last on ${longDay(last.on)}, ${last.t}` : 'Never logged'}`}</p>${log}</div>${offered(p) ? btn('Log', 'use-new', ' te-btn--small', {id: p.id}, ` aria-label="Log ${esc(p.name)}"`) : ''}</li>`;
  }).join('');
  return `<section class="td-need te-stack" aria-labelledby="nd-h"><div class="td-head"><h2 class="heading" id="nd-h">As needed</h2><span class="te-small te-soft">Log it when you take it</span></div><ul class="td-items">${rows}</ul></section>`;
}

const SPAN = {morning: [5, 12, 108, 138], midday: [12, 17, 268, 106], evening: [17, 21, 300, 236], bedtime: [21, 24, 246, 312]};
const spot = h => { const a = Math.PI - ((h - 6 + 24) % 24) / 24 * 2 * Math.PI; return [200 + 150 * Math.cos(a), 200 - 150 * Math.sin(a)].map(x => +x.toFixed(1)); };
const arc = (a, b) => `M${spot(a).join(' ')}A150 150 0 ${b - a > 12 ? 1 : 0} 1 ${spot(b).join(' ')}`;
function ringHtml(date, items) {
  const k = items.filter(isMarked).length, skipped = items.filter(it => state(it) === 'skipped').length, mixed = items.filter(it => state(it) === 'mixed').length, left = items.length - k, now = new Date();
  const parts = PARTS.map(([id, label]) => {
    const [a, b, x, y] = SPAN[id], list = items.filter(it => it.part === id), path = arc(a + 0.42, b - 0.42);
    if (!list.length) return `<path class="is-rest" d="${path}"/>`;
    const f = list.filter(isMarked).length / list.length;
    return `<path class="is-track" d="${path}"/>${f ? `<path d="${path}" pathLength="1" stroke="url(#gRing)" stroke-dasharray="${f} 2"/>` : ''}<text x="${x}" y="${y}">${label}</text>`;
  }).join('');
  const [sx, sy] = spot(now.getHours() + now.getMinutes() / 60);
  return `<section class="td-ring" aria-labelledby="rg-h"><h2 class="heading" id="rg-h">${date === TODAY ? 'Today' : longDay(date)} on the ring</h2><svg class="td-arc" viewBox="30 30 340 340" role="img" aria-label="${k} of ${items.length} marked"><defs><linearGradient id="gRing" gradientUnits="userSpaceOnUse" x1="50" y1="60" x2="350" y2="340"><stop offset="0" class="te-stop-1"/><stop offset=".55" class="te-stop-2"/><stop offset="1" class="te-stop-3"/></linearGradient></defs>${parts}<line class="s1-ring__horizon" x1="70" y1="200" x2="330" y2="200"/>${date === TODAY ? `<circle class="s1-ring__sun" cx="${sx}" cy="${sy}" r="10"/>` : ''}<text class="is-fig" x="196" y="188">${k}</text><text class="is-of" x="200" y="226">of ${items.length} marked</text></svg><p class="te-small te-soft">${k - skipped - mixed} done, ${skipped} skipped${mixed ? `, ${mixed} partly done` : ''}, ${left} not marked.${date === TODAY ? ' The dot is now.' : ''}</p></section>`;
}

function daysHtml(date) {
  const week = Array.from({length: 7}, (_, i) => shift(S.stale ? date : TODAY, i - 6)), first = [TODAY, ...plans.map(p => p.start)].sort()[0];
  const bars = week.map(d => { const {k, all} = share(d); return `<button class="te-day" type="button" data-act="day" data-day="${d}" aria-pressed="${d === date}"${S.off ? ' disabled' : ''} style="--lv:${all ? (k / all).toFixed(3) : 0}" data-sum="${all ? `${k} of ${all}` : 'None'}" aria-label="${longDay(d)}: ${all ? `${k} of ${all} marked` : 'nothing due'}"><span>${DAYS[weekday(d)]}</span></button>`; }).join('');
  return `<section class="td-days te-stack nu-week" aria-labelledby="dy-h"><h2 class="heading" id="dy-h" style="padding-inline:calc(var(--gutter) - var(--inset))">Earlier days</h2><div><p class="te-topend">All marked</p><div class="te-week" role="group" aria-label="Share marked per day, last 7 days">${bars}</div></div>${S.off ? '<p class="te-small te-soft" style="padding-inline:calc(var(--gutter) - var(--inset))">Other days open when you’re back online.</p>' : `<form class="te-field" data-form="older" style="padding-inline:calc(var(--gutter) - var(--inset))"><label for="older">An older day</label><div class="coach-form"><input class="te-input" id="older" type="date" required min="${first}" max="${TODAY}" value="${week.includes(date) ? '' : date}"><button class="te-btn" type="submit">Show</button></div></form>`}</section>`;
}

const SKEL = '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--ring"></div></div></section>';
const failed = what => `<section class="s1-note" aria-labelledby="f-h"><h2 id="f-h">${what} could not load.</h2><div class="te-row">${btn('Load again', 'reload', ' te-btn--primary te-btn--small')}</div></section>`;
const none = (title, text, buttons, fig = '0') => `<div class="te-empty"><b class="te-fig" aria-hidden="true">${fig}</b><h2>${title}</h2><p>${text}</p><div class="te-row">${buttons}</div></div>`;

function todayHtml() {
  const date = S.date, today = date === TODAY, items = itemsOn(plans, date), left = items.filter(it => !isMarked(it)).length;
  const title = today ? 'Today' : longDay(date), sub = today ? `<span>${longDay(date)}</span>` : S.stale ? '' : link('Back to today', 'day', {day: TODAY});
  if (S.problem === 'loading') return head('Today', `<span>${longDay(TODAY)}</span>`) + SKEL;
  if (S.problem === 'failed') return head('Today', `<span>${longDay(TODAY)}</span>`) + failed('Your day') + unsentHtml();
  if (S.gone) return head('Today', `<span>${longDay(TODAY)}</span>`) + `<div class="td-grid"><div class="td-list"><section class="s1-note"><h2>No list on this device</h2><p class="te-small te-soft">TopEnd keeps the last list until the end of the next day. Today’s list shows when you’re back online.</p></section>${unsentHtml()}</div></div>`;
  if (!plans.some(p => !p.removed)) return head('Today', `<span>${longDay(TODAY)}</span>`) + none('Nothing planned yet', 'Add what you take and do. It stands here on the days it is due.', btn('Add medication or supplement', 'new', ' te-btn--primary') + btn('Add a care routine', 'new-r')) + (S.unsent.length ? `<div class="td-grid"><div class="td-list">${unsentHtml()}</div></div>` : '');
  const tag = !items.length ? '' : `<span class="te-tag">${left ? `${left} to mark` : 'All marked'}</span>`;
  const next = () => { for (const from of [shift(TODAY, 1), ...plans.map(p => p.start).filter(x => x > TODAY).sort()]) for (let k = 0; k < 91; k++) { const l = itemsOn(plans, shift(from, k)); if (l.length) return `Next: ${esc(l[0].plan.name)}, ${longDay(l[0].date)}.`; } return ''; };
  const list = items.length ? partsHtml(date, items) : `<div class="blk"><h2 class="heading">Nothing due ${today ? 'today' : 'on this day'}</h2>${today ? next() ? `<p>${next()}</p>` : `<p>None of your plans is due again.</p><div class="te-row">${btn('Add medication or supplement', 'new', ' te-btn--primary')}</div>` : ''}</div>`;
  const late = today ? itemsOn(plans, YESTERDAY).filter(it => !isMarked(it) || S.open['y' + it.key]) : [];
  const yesterday = late.length ? `<section class="te-stack" aria-labelledby="y-h"><div class="td-head"><h2 class="heading" id="y-h">Yesterday</h2><span class="te-small te-soft">Not marked yet</span></div><ul class="td-items">${late.map(it => itemRow(it, true)).join('')}</ul></section>` : '';
  const stale = S.stale ? `<section class="s1-note"><h2>The last list TopEnd read</h2><p class="te-small te-soft">Today’s list shows when you’re back online. A mark here counts for ${longDay(date)}.</p></section>` : '';
  return head(title, sub + tag) + `<div class="td-grid"><div class="td-list">${stale}${unsentHtml()}${list}${yesterday}</div>${items.length ? ringHtml(date, items) : ''}${needHtml(date)}${daysHtml(date)}</div>`;
}

// ---------- Plans and care ----------
const KIND = [['medication', 'Medication'], ['supplement', 'Supplements'], ['routine', 'Care routines']];
const about = (p, v) => [p.start > TODAY ? `Starts ${longDay(p.start)}` : `Since ${day(p.start)}`, p.purpose && esc(p.purpose), v.note && esc(v.note)].filter(Boolean).join('. ') + '.';
function planRow(p) {
  const v = version(p, TODAY), later = p.versions.at(-1), amount = doseOn(v, TODAY), next = v.doses.find(x => x[0] > TODAY && (later === v || x[0] < later.from));
  const change = later !== v && `From ${longDay(later.from)}: ${[nameOn(p, later.from) !== nameOn(p, TODAY) && esc(later.name), dose(doseOn(later, later.from), later.unit), often(later), when(later)].filter(Boolean).join(', ')}`;
  const coming = [next && `${dose(next[1], v.unit)} from ${longDay(next[0])}`, later.end && `last day ${longDay(later.end)}`].filter(Boolean).join(', ');
  return `<article class="te-meal"><div class="te-meal__top"><h3>${esc(nameOn(p, TODAY))}</h3>${amount ? `<span class="te-num">${amount} <small>${unit(amount, v.unit)}</small></span>` : ''}</div><p class="te-small">${cap(often(v))}${when(v) ? `, ${when(v)}` : ''}</p>${v.steps.length ? `<p class="te-small">${v.steps.map(x => esc(x[1])).join(', ')}</p>` : ''}${change ? `<p class="te-small">${change}</p>` : ''}${coming ? `<p class="te-small">${cap(coming)}</p>` : ''}<p class="te-small te-soft">${about(p, v)}</p><div class="te-row">${link('Change', 'change', {id: p.id}, `Change ${p.name}`)}${link('Stop', 'stop', {id: p.id}, `Stop ${p.name}`)}</div></article>`;
}
function careHtml() {
  const back = ['More', 'more'], live = plans.filter(p => !p.removed && !ended(p)), old = plans.filter(p => !p.removed && ended(p));
  const add = `<div class="te-row te-pad">${btn('Add medication or supplement', 'new', ' te-btn--primary')}${btn('Add a care routine', 'new-r')}</div>`;
  if (S.problem === 'loading') return head('Plans and care', '', back) + SKEL;
  if (S.problem === 'failed') return head('Plans and care', '', back) + failed('Your plans');
  if (S.off) return head('Plans and care', '', back) + '<section class="blk"><p class="te-small te-soft">Your plans show when you’re back online.</p></section>';
  if (!live.length && !old.length) return head('Plans and care', '', back) + none('Nothing planned yet', 'A plan holds what you take or do, how often, and from which day. TopEnd lists it on Today when it is due.', btn('Add medication or supplement', 'new', ' te-btn--primary') + btn('Add a care routine', 'new-r'));
  const groups = KIND.map(([id, label]) => { const l = live.filter(p => p.kind === id); return l.length ? `<section aria-labelledby="k-${id}"><h2 class="heading te-pad" id="k-${id}">${label}</h2>${l.map(planRow).join('')}</section>` : ''; }).join('');
  const past = old.length ? `<section class="te-folds" aria-label="Ended plans"><details class="te-fold" data-fold="ended"${S.folds.ended ? ' open' : ''}><summary><span><b>Ended</b><small>${plural(old.length, 'plan')}, kept with every mark</small></span></summary><div>${old.map(p => { const v = p.versions.at(-1), a = doseOn(v, v.end); return `<article class="te-meal"><div class="te-meal__top"><h3>${esc(p.name)}</h3>${a ? `<span class="te-num">${a} <small>${unit(a, v.unit)}</small></span>` : ''}</div><p class="te-small">${day(p.start)} to ${day(v.end)}. ${cap(often(v))}${when(v) ? `, ${when(v)}` : ''}</p><div class="te-row">${link('Remove', 'remove', {id: p.id}, `Remove ${p.name}`)}</div></article>`; }).join('')}</div></details></section>` : '';
  return head('Plans and care', 'What you take and do. Today lists it on the days it is due.', back) + add + `<div class="ca-grid${KIND.every(([id]) => live.some(p => p.kind === id)) ? ' ca-grid--3' : ''}">${groups}${past}</div>`;
}

// ---------- the forms ----------
const FREQ = [['daily', 'Every day'], ['days', 'Chosen weekdays'], ['every', 'Every few days'], ['need', 'As needed']];
function blank(kind) { return {id: '', kind, name: '', unit: 'mg', amount: '', purpose: '', note: '', freq: 'daily', days: [], every: 3, parts: [['morning', '']], start: TODAY, end: '', more: [], steps: [['', '']], from: TODAY, errs: {}}; }
function editing(p) {
  const v = p.versions.at(-1), from = v.from > TODAY ? v.from : TODAY, now = doseOn(v, from);
  return {id: p.id, kind: p.kind, name: p.name, unit: v.unit || 'mg', amount: now ?? '', purpose: p.purpose, note: v.note, freq: v.freq, days: [...v.days], every: v.every, parts: v.parts.length ? v.parts.map(x => [...x]) : [['morning', '']], start: p.start, end: v.end, more: v.doses.filter(x => x[0] > from).map(x => [...x]), steps: v.steps.map(x => [...x]), from, fresh: p.start > TODAY, errs: {}};
}
const more = F => F.kind === 'routine' || F.freq === 'need' ? [] : F.more;
const firstOf = F => F.id && !F.fresh ? F.from : F.start;
// What a change takes the place of: the planned one, and every version from its start day on.
const replaced = F => F.id && !F.fresh ? planOf(F.id).versions.filter(v => v.from > TODAY || (F.from && v.from >= F.from)) : [];
const countedFrom = F => { const p = F.id && !F.fresh && planOf(F.id), before = p && p.versions.filter(v => !replaced(F).includes(v)).at(-1); return before?.freq === 'every' && before.every === +F.every ? before.count || before.from : firstOf(F); };
const HINT = {
  from: F => { const l = replaced(F), then = l.filter(v => v.from <= TODAY).map(v => longDay(v.from)), ahead = l.find(v => v.from > TODAY); return `The days before keep what was planned then. What you already marked stays as you marked it.${ahead ? ` A change is already planned for ${longDay(ahead.from)}. This one replaces it.` : ''}${then.length ? ` It ${ahead ? 'also ' : ''}replaces the version${then.length > 1 ? 's' : ''} from ${and(then)}.` : ''}`; },
  every: F => { const d = countedFrom(F); return d ? `Counted from ${longDay(d)}.` : ''; },
};
const stepBad = (F, i) => { const l = more(F), [d, a] = l[i], from = firstOf(F); return {d: !d || d <= from || !!(F.end && d > F.end) || l.findIndex(x => x[0] === d) < i, a: !(+a > 0)}; };
const err = (F, k) => F.errs[k] ? `<p class="ca-err" id="e-${k}">${F.errs[k]}</p>` : '', bad = (F, k) => F.errs[k] ? ` aria-invalid="true" aria-describedby="e-${k}"` : '';
const field = (F, id, label, input, o = {}) => `<div class="te-field"><label for="f-${id}">${label}${o.opt ? ' <span class="ca-opt">optional</span>' : ''}</label>${input}${o.hint ? `<p class="te-small te-soft" id="h-${id}">${o.hint}</p>` : ''}${err(F, id)}</div>`;
const text = (F, id, extra = '') => `<input class="te-input" id="f-${id}" data-in="${id}" type="text" autocomplete="off" maxlength="80" value="${esc(F[id])}"${bad(F, id)}${extra}>`;
const date = (F, id, extra = '') => `<input class="te-input" id="f-${id}" data-in="${id}" type="date" value="${F[id]}"${bad(F, id)}${extra}>`;
const number = (id, value, label, F, extra = '') => `<input class="te-input" id="${id}" type="number" inputmode="decimal" min="0" step="any" value="${esc(value)}"${label ? ` aria-label="${label}"` : ''}${extra}>`;

function sentence(F) {
  const v = {...F, parts: F.freq === 'need' ? [] : F.parts}, what = F.kind === 'routine' ? plural(F.steps.filter(x => x[1].trim()).length, 'step') : F.amount ? dose(F.amount, F.unit) : 'An amount';
  const bits = [`${what} ${F.freq === 'days' && !F.days.length ? 'on the weekdays you choose' : often(v)}${when(v) ? `, ${when(v)}` : ''}, from ${longDay(firstOf(F) || TODAY)}.`];
  for (const [d, a] of [...more(F)].filter(x => x[0] && x[1]).sort((x, y) => x[0].localeCompare(y[0]))) bits.push(`${dose(a, F.unit)} from ${longDay(d)}.`);
  if (F.end) bits.push(`Last day ${longDay(F.end)}.`);
  return bits.join(' ');
}

function scheduleHtml(F) {
  const seg = `<div class="te-field"><span class="te-legend" id="fq">How often</span><div class="ca-seg ca-seg--row" role="radiogroup" aria-labelledby="fq">${FREQ.map(([v, l]) => `<label><input type="radio" name="freq" id="freq-${v}" value="${v}"${F.freq === v ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></div>`;
  const days = F.freq === 'days' ? `<div class="te-field"><span class="te-legend" id="wd">On</span><div class="ca-pick ca-pick--days" role="group" aria-labelledby="wd"${F.errs.days ? ' aria-describedby="e-days"' : ''}>${DAYS.map((l, i) => `<label><input type="checkbox" id="wd-${i}" data-wd="${i}" aria-label="${FULL[i]}"${F.days.includes(i) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>${err(F, 'days')}</div>` : '';
  const every = F.freq === 'every' ? `<div class="te-field"><label for="f-every">Days from one to the next</label><div class="te-row"><input class="te-input te-input--num" id="f-every" data-in="every" type="number" inputmode="numeric" min="2" max="90" value="${esc(F.every)}"${bad(F, 'every')}><span class="te-unit">days</span></div><p class="te-small te-soft" id="h-every">${HINT.every(F)}</p>${err(F, 'every')}</div>` : '';
  const parts = F.freq === 'need' ? '<p class="te-small te-soft">It is never due. Today offers it under As needed, and you log each use with its time.</p>'
    : `<div class="te-field"><span class="te-legend" id="pt">Part of the day</span><div class="ca-pick" role="group" aria-labelledby="pt"${F.errs.parts ? ' aria-describedby="e-parts"' : ''}>${PARTS.map(([id, l]) => `<label><input type="checkbox" id="pt-${id}" data-part="${id}"${F.parts.some(x => x[0] === id) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>${err(F, 'parts')}</div>
${F.parts.length ? `<div class="te-field"><span class="te-legend">Clock time <span class="ca-opt">optional</span></span>${PARTS.filter(([id]) => F.parts.some(x => x[0] === id)).map(([id, l]) => `<div class="ca-time"><label for="tm-${id}">${l}</label><input class="te-input" id="tm-${id}" data-time="${id}" type="time" value="${F.parts.find(x => x[0] === id)[1]}"></div>`).join('')}</div>` : ''}`;
  const range = `<div class="set2">${F.id && !F.fresh ? '' : field(F, 'start', 'First day', date(F, 'start'))}${field(F, 'end', 'Last day', date(F, 'end'), {opt: true})}</div>${F.id ? '' : '<p class="te-small te-soft">Started already? Enter the real first day, and mark the days since then if you want to.</p>'}`;
  return `<section class="blk" aria-labelledby="s-h"><h2 class="heading" id="s-h">When</h2>${seg}${days}${every}${parts}${range}</section>`;
}

function whatHtml(F) {
  if (F.kind === 'routine') return `<section class="blk" aria-labelledby="w-h"><h2 class="heading" id="w-h">What</h2>${field(F, 'name', 'Name', text(F, 'name', ' placeholder="Skin care"'))}
<div class="te-field"><span class="te-legend">Steps, in order</span>${F.steps.map(([, x], i) => `<div class="ca-line"><input class="te-input" id="st-${i}" data-step-in="${i}" type="text" autocomplete="off" maxlength="80" aria-label="Step ${i + 1}" value="${esc(x)}"${i === 0 ? bad(F, 'steps') : ''}><div class="te-row te-row--nowrap" style="gap:var(--space-3)">${i ? link('Up', 'st-up', {i}, `Move step ${i + 1} up`) : ''}${F.steps.length > 1 ? link('Remove', 'st-del', {i}, `Remove step ${i + 1}`) : ''}</div></div>`).join('')}${err(F, 'steps')}<div>${btn('Add a step', 'st-add', ' te-btn--small')}</div></div>
${field(F, 'note', 'Note', text(F, 'note'), {opt: true})}</section>`;
  const kind = `<div class="te-seg" role="radiogroup" aria-label="Kind">${[['medication', 'Medication'], ['supplement', 'Supplement']].map(([v, l]) => `<label><input type="radio" name="kind" id="kind-${v}" value="${v}"${F.kind === v ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
  return `<section class="blk" aria-labelledby="w-h"><h2 class="heading" id="w-h">What</h2>${kind}${field(F, 'name', 'Name', text(F, 'name'))}
<div class="te-field"><div class="ca-dose"><div class="te-field"><label for="f-amount">Amount each time</label>${number('f-amount', F.amount, '', F, ` data-in="amount"${bad(F, 'amount')}`)}</div><div class="te-field"><label for="f-unit">Unit</label><select class="te-input" id="f-unit" data-in="unit">${UNITS.map(([v, l]) => `<option value="${v}"${F.unit === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>${err(F, 'amount')}</div>
${field(F, 'purpose', 'What it is for', text(F, 'purpose'), {opt: true})}${field(F, 'note', 'Note', text(F, 'note', ' placeholder="With breakfast"'), {opt: true})}</section>`;
}

const stepsOver = F => F.kind === 'routine' || F.freq === 'need' ? '' : `<section class="blk" aria-labelledby="o-h"><h2 class="heading" id="o-h">If the dose changes</h2><p class="te-small te-soft">Add the day a new amount starts. It holds until the next one.</p>${F.more.map(([d, a], i) => { const w = F.errs.more ? stepBad(F, i) : {}, no = x => x ? ' aria-invalid="true" aria-describedby="e-more"' : '', of = `<span class="te-sr"> in dose step ${i + 1}</span>`; return `<div class="ca-line ca-line--dose"><div class="ca-dose"><div class="te-field"><label for="md-${i}">From${of}</label><input class="te-input" id="md-${i}" data-more-d="${i}" type="date" value="${d}"${no(w.d)}></div><div class="te-field"><label for="ma-${i}">Amount, ${unit(2, F.unit)}${of}</label>${number(`ma-${i}`, a, '', F, ` data-more-a="${i}"${no(w.a)}`)}</div></div>${link('Remove', 'more-del', {i}, `Remove dose step ${i + 1}`)}</div>`; }).join('')}${err(F, 'more')}<div>${btn('Add a dose step', 'more-add', ' te-btn--small')}</div></section>`;

function formHtml() {
  const F = S.form, routine = F.kind === 'routine', p = F.id && planOf(F.id), what = routine ? 'care routine' : 'plan';
  const from = F.id && !F.fresh ? `<section class="s1-note is-full" aria-labelledby="c-h"><h2 id="c-h">When the change starts</h2>${field(F, 'from', 'This change starts on', date(F, 'from', ` min="${p.start}"`), {hint: HINT.from(F)})}</section>` : '';
  const versions = p ? `<section class="te-folds" aria-label="Earlier versions"><details class="te-fold" data-fold="versions"${S.folds.versions ? ' open' : ''}><summary><span><b>Versions</b><small>${plural(p.versions.length, 'version')}, first from ${day(p.versions[0].from)}</small></span></summary><div><table class="history"><thead><tr><th scope="col">From</th><th scope="col">Plan</th></tr></thead><tbody>${[...p.versions].reverse().map(v => `<tr><td>${day(v.from)}</td><td>${[v.name && v.name !== p.name && esc(v.name), v.doses.length ? v.doses.map(x => dose(x[1], v.unit)).join(', then ') : v.steps.map(x => esc(x[1])).join(', '), often(v), when(v)].filter(Boolean).join(', ')}</td></tr>`).join('')}</tbody></table></div></details></section>` : '';
  const problem = S.saveFailed ? `<section class="s1-note is-full" role="alert" aria-labelledby="sf-h"><h2 id="sf-h">Not saved</h2><p class="te-small">TopEnd can’t reach its server. What you entered is still here.</p></section>` : Object.keys(F.errs).length ? `<section class="s1-note is-full" role="alert"><h2>${plural(Object.keys(F.errs).length, 'field needs', 'fields need')} your attention</h2></section>` : '';
  const end = `<section class="blk"><h2 class="heading">In short</h2><p class="ca-say" id="f-say">${esc(sentence(F))}</p><div class="te-row">${btn(S.busy ? 'Saving' : F.id ? 'Save the change' : routine ? 'Save the routine' : 'Save the plan', 'save', ' te-btn--primary', {}, S.busy ? ' disabled' : '')}${btn('Cancel', 'go', '', {to: 'care'}, S.busy ? ' disabled' : '')}</div></section>`;
  return head(F.id ? `Change ${esc(p.name)}` : routine ? 'New care routine' : 'New plan', F.id ? '' : routine ? 'The steps you do together, and when.' : 'A medication or a supplement, and when you take it.', ['Plans and care', 'care'])
    + `<div class="ca-form">${problem}${from}<div class="ca-col">${whatHtml(F)}${routine ? '' : stepsOver(F)}</div><div class="ca-col">${scheduleHtml(F)}${end}${versions}</div></div>`;
}

function validate(F) {
  const e = {};
  if (!F.name.trim()) e.name = `Give the ${F.kind === 'routine' ? 'routine' : 'plan'} a name.`;
  if (F.kind !== 'routine' && !(+F.amount > 0)) e.amount = 'Enter an amount above 0.';
  if (F.kind === 'routine' && !F.steps.some(x => x[1].trim())) e.steps = 'Add at least one step.';
  if (F.freq === 'days' && !F.days.length) e.days = 'Choose at least one weekday.';
  if (F.freq === 'every' && !(+F.every >= 2 && +F.every <= 90)) e.every = 'Enter 2 to 90 days.';
  if (F.freq !== 'need' && !F.parts.length) e.parts = 'Choose at least one part of the day.';
  if (F.id && !F.fresh && (!F.from || F.from < planOf(F.id).start)) e.from = `Enter a day from ${longDay(planOf(F.id).start)} on, the plan’s first day.`;
  if ((!F.id || F.fresh) && !F.start) e.start = 'Enter the first day.';
  if (F.end && !e.from && F.end < firstOf(F)) e.end = F.id && !F.fresh ? 'The last day is before the change starts.' : 'The last day is before the first day.';
  const l = more(F);
  if (new Set(l.map(x => x[0])).size < l.length) e.more = 'Two dose steps start on the same day.';
  else if (l.some((_, i) => stepBad(F, i).d || stepBad(F, i).a)) e.more = 'Each dose step needs an amount and a day after the first one, no later than the last day.';
  return e;
}

const badStep = F => { const i = more(F).findIndex((_, k) => stepBad(F, k).d || stepBad(F, k).a); return i < 0 ? '' : `${stepBad(F, i).d ? 'md' : 'ma'}-${i}`; };
function save() {
  const F = S.form;
  F.errs = validate(F);
  if (Object.keys(F.errs).length) { render({keep: `#${ {name: 'f-name', amount: 'f-amount', steps: 'st-0', days: 'wd-0', every: 'f-every', parts: 'pt-morning', start: 'f-start', from: 'f-from', end: 'f-end', more: badStep(F)}[Object.keys(F.errs)[0]]}`}); say('Some fields need your attention.'); return; }
  if (S.saveFailed === 'always') { render(); return; }
  const from = firstOf(F), routine = F.kind === 'routine', gone = replaced(F), v = {from, count: countedFrom(F), unit: routine ? '' : F.unit, freq: F.freq, days: [...F.days], every: +F.every, parts: F.freq === 'need' ? [] : PARTS.filter(([id]) => F.parts.some(x => x[0] === id)).map(([id]) => F.parts.find(x => x[0] === id)), doses: routine ? [] : [[from, +F.amount], ...more(F).map(([d, a]) => [d, +a]).sort((x, y) => x[0].localeCompare(y[0]))], end: F.end, note: F.note.trim(), steps: routine ? F.steps.filter(x => x[1].trim()).map(([id, x]) => [id || `s${++uid}`, x.trim()]) : []};
  Object.assign(v, {name: F.name.trim(), kind: F.kind, purpose: F.purpose.trim()});
  if (F.id) { const p = planOf(F.id); for (const x of p.versions) x.name ||= p.name; Object.assign(p, {name: F.name.trim(), kind: F.kind, purpose: F.purpose.trim(), start: F.fresh ? from : p.start, versions: F.fresh ? [v] : [...p.versions.filter(x => !gone.includes(x)), v]}); }
  else plans.push({id: `n${++uid}`, kind: F.kind, name: F.name.trim(), purpose: F.purpose.trim(), start: from, versions: [v]});
  S.form = null;
  go('care');
  toast('Saved', F.id && !F.fresh ? `${esc(F.name)} changes on ${longDay(from)}.` : `${esc(F.name)} is in your plans from ${longDay(from)}.`);
}

// ---------- More and erase ----------
const STEPS = ['Foundation', 'Meals and targets', 'Medication, supplements and care', 'Sleep and training', 'Goals, habits and dependencies', 'Training and day plans', 'Dashboards'];
const LIVE = 3;
function moreHtml() {
  const l = plans.filter(p => !p.removed && !ended(p)), r = l.filter(p => p.kind === 'routine').length;
  const band = (to, title, sub) => `<button class="te-band" type="button" data-act="go" data-to="${to}"><span><b>${title}</b><small>${sub}</small></span><span></span></button>`;
  const steps = STEPS.map((t, i) => { const [word, lv] = i < LIVE ? ['Live', 1] : i === LIVE ? ['Next', 0.12] : ['Ahead', 0]; return `<li class="te-band" style="--lv:${lv}"><span><b>${t}</b><small>${word}</small></span><span><small>Step ${i + 1}</small></span></li>`; }).join('');
  return head('More', 'Everything else, each at its level.') + `<div class="mo-grid"><nav class="te-bands" style="align-content:start" aria-label="More screens">${band('care', 'Plans and care', `${plural(l.length - r, 'plan')} and ${plural(r, 'routine')}`)}${band('settings', 'Settings', 'Targets, body weight, fasting windows, your data')}</nav><section class="te-stack" aria-labelledby="st-h"><div class="blk"><h2 class="heading" id="st-h">The first release</h2><p class="te-small te-soft">${LIVE} of ${STEPS.length} steps are live. Sleep and training come next.</p></div><ul class="te-bands">${steps}</ul></section></div>`;
}
const due = w => `${longDay(w.until)} at ${w.t}`;
const waitText = w => w.stuck ? `Erased ${longDay(w.on)}. ${w.stuck}` : `Erased ${longDay(w.on)}. You can undo it until ${due(w)}. Then it is deleted for good, from the backups too.`;
const addedSince = w => ({plans: ['care', 'all'].includes(w.part) ? plans.filter(p => !p.removed).map(p => p.name) : [], bodyData: ['targets', 'all'].includes(w.part) && !!w.newer, meals: ['meals', 'all'].includes(w.part) ? w.meals || 0 : 0});
const addedText = ({plans, bodyData, meals}) => [
  bodyData ? 'Your newer body data keeps counting for your targets. The earlier values come back in the history.' : '',
  plans.length ? `The erased plans come back beside ${and(plans.map(esc))}. If one of them is the same medication or supplement, Today lists it twice: stop or remove one.` : '',
  meals ? `${meals} ${meals === 1 ? 'meal was' : 'meals were'} logged since, and ${meals === 1 ? 'it stays' : 'they stay'}.` : '',
].filter(Boolean);
const waitRow = w => `<article class="te-meal"><div class="te-meal__top"><h3>${ERASE[w.part][0]}</h3></div><p class="te-small">${waitText(w)}</p><div class="te-row">${w.stuck ? '' : link('Undo', 'erase-undo', {id: w.id}, `Undo erasing: ${ERASE[w.part][0]}, ${longDay(w.on)}`) + link('Delete now', 'erase-now', {id: w.id}, `Delete now: ${ERASE[w.part][0]}, ${longDay(w.on)}`)}</div></article>`;
const waitHtml = () => S.waiting.length ? `<section class="blk" aria-labelledby="w-h"><div class="te-stack"><h2 class="heading" id="w-h">Erased, can be undone</h2><p class="te-small te-soft">Until the time named here these records are still on the server and in the backups. They are on no screen and not in the export: undo first to export them. A device without a connection can show its last list until it connects or the next day ends.</p></div>${S.waiting.map(waitRow).join('')}</section>` : '';
const againHtml = () => head('Set up TopEnd', 'Only the part that changes in step 3 is drawn here: the setup stands below this message.') + S.waiting.filter(w => ['targets', 'all'].includes(w.part)).map(w => `<section class="s1-note"><h2>You erased ${{targets: 'your targets', all: 'everything'}[w.part]} on ${longDay(w.on)}</h2><p class="te-small te-soft">You can undo it until ${due(w)}. Then ${w.part === 'all' ? 'it is' : 'they are'} deleted for good, from the backups too.</p><div class="te-row">${btn('Undo', 'erase-undo', ' te-btn--primary te-btn--small', {id: w.id})}</div></section>`).join('');
const settingsHtml = () => head('Settings', 'Only the part that changes in step 3 is drawn here.', ['More', 'more']) + `<section class="blk"><h2 class="heading">Your data</h2><p class="te-small te-soft">Export every record and photo in one zip, or erase meals, targets, medication and care, or everything. You can undo an erase for seven days. Then the records are deleted for good, from the backups too. Copies already sent to the AI providers, Anthropic or OpenAI, are outside TopEnd’s reach. Medication and care are not sent to them.</p><div class="te-row">${btn('Export my data', 'export')}${btn('Erase my data', 'erase', ' te-btn--danger')}</div></section>${S.late ? `<section class="s1-note"><h2>The backup copy is late</h2><p class="te-small te-soft">The last copy outside the server is from ${longDay(shift(TODAY, -3))}. TopEnd keeps trying. Your records on the server are not affected.</p></section>` : ''}${waitHtml()}`;
const MEALS = 'every meal with its earlier versions, every AI proposal and every meal photo', TARGETS = 'your body data and every settings version', CARE = 'every plan and routine with its earlier versions, and every mark and logged use';
const ERASE = {meals: ['Meals', 'Erase your meals?', 'Erase meals', `${MEALS}. Your targets, medication and care stay.`], targets: ['Targets', 'Erase your targets?', 'Erase targets', `${TARGETS}. Your meals, medication and care stay, and TopEnd asks for your body data again before it shows them.`], care: ['Medication and care', 'Erase medication and care?', 'Erase medication and care', `${CARE}. Your meals and targets stay.`], all: ['Everything', 'Erase all your data?', 'Erase everything', `${MEALS}, ${TARGETS}, and ${CARE}.`]};

// ---------- sheets and messages ----------
function openDialog(title, body) {
  const back = dialog ? dialog.back : keyOf(document.activeElement);
  dialog?.remove();
  const el = document.createElement('dialog');
  el.className = 'sheet-wrap se-dialog'; el.back = back;
  el.setAttribute('aria-labelledby', 'sheet-t');
  el.innerHTML = `<div class="sheet te-sheet"><div class="te-row te-row--between te-row--nowrap"><h2 class="heading" id="sheet-t">${title}</h2>${btn('Close', 'close', ' te-btn--small', {}, ' id="sheet-x"')}</div>${body}</div>`;
  el.addEventListener('close', () => { el.remove(); if (dialog === el) { dialog = null; ($(el.back || '#none') || $('#s1-h')).focus({preventScroll: true}); } });
  el.addEventListener('click', e => { if (e.target === el) el.close(); });
  document.body.append(el);
  dialog = el;
  el.showModal();
  $('#sheet-x', el).focus();
}
const shut = () => dialog && dialog.close();
function toast(title, text) {
  const el = document.createElement('div');
  el.className = 'te-toast te-toast--done';
  el.innerHTML = `<div class="te-toast__top"><strong>${title}</strong></div><div class="te-toast__top"><span class="te-small">${text}</span><button class="te-link" type="button">Close</button></div>`;
  $('button', el).onclick = () => { el.remove(); $('#s1-h').focus({preventScroll: true}); };
  $('#toasts').replaceChildren(el);
  say(`${title}. ${el.querySelector('.te-small').textContent}`);
}
function useSheet(p, u) {
  const routine = p.kind === 'routine', v = version(p, S.date);
  openDialog(u ? `Change ${esc(p.name)}` : `Log ${esc(p.name)}`, `<form class="te-stack" data-form="use" data-plan="${p.id}" data-id="${u ? u.id : ''}">${routine ? '' : `<div class="te-field"><label for="u-a">Amount, ${unit(2, u ? u.unit : v.unit)}</label>${number('u-a', u ? u.amount : doseOn(v, S.date), '', null, ' required')}</div>`}<div class="te-field"><label for="u-t">Time, ${S.date === TODAY ? 'today' : longDay(S.date)}</label><input class="te-input" id="u-t" type="time" required value="${u ? u.t : clock()}"></div><p class="ca-err" id="u-e" role="alert" hidden></p><div class="te-row"><button class="te-btn te-btn--primary" type="submit">${u ? 'Save the change' : 'Log it'}</button>${u ? btn('Remove', 'use-del', '', {id: u.id}, ` aria-label="Remove ${esc(p.name)} at ${u.t}"`) : ''}</div></form>`);
}
function stopSheet(p) {
  openDialog(`Stop ${esc(p.name)}`, `<form class="te-stack" data-form="stop" data-id="${p.id}"><div class="te-field"><label for="stop-d">Last day</label><input class="te-input" id="stop-d" type="date" required min="${p.start}" value="${p.start > TODAY ? p.start : TODAY}"></div><p class="te-small te-soft">After that day ${p.versions.at(-1).freq === 'need' ? 'Today no longer offers it' : 'it is no longer due'}, and it stands under Ended. Its marks stay.</p><div class="te-row"><button class="te-btn te-btn--primary" type="submit">Stop it</button></div><p class="te-small">Added by mistake? ${link('Remove it instead', 'remove', {id: p.id})}</p></form>`);
}
const removeSheet = p => openDialog(`Remove ${esc(p.name)}?`, `<p>It goes from Today and from your plans, with every mark on it.</p><p class="te-small te-soft">${ended(p) ? '' : 'To keep the marks, stop it instead. '}The saved history keeps both until you erase medication and care in Settings.</p><div class="te-row">${btn('Remove it', 'remove-yes', ' te-btn--danger', {id: p.id})}${btn('Keep it', 'close', ' te-btn--primary')}</div>`);
function eraseSheet(part = 'meals') {
  openDialog('Erase your data?', `<div class="te-field"><span class="te-legend" id="er-l">What to erase</span><div class="ca-seg" role="radiogroup" aria-labelledby="er-l">${Object.entries(ERASE).map(([v, [l]]) => `<label><input type="radio" name="er" id="er-${v}" value="${v}"${v === part ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></div><p id="er-what">This removes ${ERASE[part][3]}</p><p class="te-small te-soft">${['care', 'all'].includes(part) ? 'Marks not sent yet are deleted from this device at once, and an undo does not bring them back. A meal not sent yet' : 'What is not sent yet'} stays on this device until you send or discard it.</p><p class="te-small te-soft">Export first if you want to keep a copy.</p><div class="te-row">${btn('Export my data', 'export')}${btn(ERASE[part][2], 'erase-ask', ' te-btn--danger', {part}, ' id="er-next"')}${btn('Keep my data', 'close', ' te-btn--primary')}</div>`);
}
const OUT = part => ['meals', 'all'].includes(part) ? 'Copies already sent to the AI providers, Anthropic or OpenAI, are outside TopEnd’s reach.' : '';
const eraseAsk = part => openDialog(ERASE[part][1], `<p>This removes ${ERASE[part][3]}</p><p>You can undo it until ${longDay(shift(TODAY, 7))} at ${clock()}. Then the records are deleted for good, from the backups too.</p>${OUT(part) ? `<p class="te-small te-soft">${OUT(part)}</p>` : ''}<div class="te-row">${btn(ERASE[part][2], 'erase-go', ' te-btn--danger', {part})}${btn('Keep my data', 'close', ' te-btn--primary')}</div>`);
const undoSheet = (w, texts) => openDialog('Undo the erase?', `<p>You added something since you erased ${longDay(w.on)}. It stays.</p>${texts.map(t => `<p>${t}</p>`).join('')}<div class="te-row">${btn('Undo the erase', 'erase-undo-yes', ' te-btn--primary', {id: w.id})}${btn('Leave it erased', 'close')}</div>`);
const nowSheet = w => openDialog('Delete for good?', `<p>This deletes ${ERASE[w.part][3].split('. ')[0].replace(/\.$/, '')}, as erased on ${longDay(w.on)}.</p><p class="te-small te-soft">This cannot be undone. The backups are replaced too.</p><div class="te-row">${btn('Delete for good', 'erase-now-yes', ' te-btn--danger', {id: w.id})}${btn('Keep the seven days', 'close', ' te-btn--primary')}</div>`);

// ---------- the frame ----------
const VIEW = {today: todayHtml, care: careHtml, form: formHtml, more: moreHtml, settings: settingsHtml, again: againHtml, nutrition: () => head('Nutrition', 'Built in step 2. See the round “Step 2 as built”.'), log: () => head('Log a meal', 'Built in step 2. See the round “Step 2 as built”.')};
const TABS = [['today', 'Today'], ['nutrition', 'Nutrition'], ['more', 'More']], UNDER = {care: 'more', form: 'more', settings: 'more', again: 'more'};
function frame() {
  const here = UNDER[S.view] || S.view, cur = id => here === id ? ' aria-current="page"' : '';
  const plus = `<button class="tab-log" type="button" data-act="go" data-to="log" aria-label="Log a meal"${cur('log')}>+</button>`, tab = ([id, l]) => `<button type="button" data-act="go" data-to="${id}"${cur(id)}>${l}</button>`, tabs = TABS.map(tab);
  tabs.splice(2, 0, plus);
  return `<div class="s1 s1-app">${S.off ? '<p class="s1-off"><span>No connection. Nothing is sent until you’re back online.</span></p>' : ''}<header class="s1-bar">${wordmark('gb')}<button class="s1-who" type="button" data-act="who" aria-haspopup="dialog" aria-label="Account, signed in as owner@example.com">O</button></header>
<nav class="s1-side" aria-label="Main">${wordmark('gs')}<ul class="s1-nav">${TABS.map(([id, l]) => `<li><button type="button" data-act="go" data-to="${id}"${cur(id)}><span>${l}</span></button></li>`).join('')}</ul>${plus}<button class="s1-who" type="button" data-act="who" aria-haspopup="dialog"><i aria-hidden="true">O</i><span>owner@<wbr>example.com</span></button></nav>
<div class="s1-main s1-main--wide" tabindex="0"><div class="nu-part">${VIEW[S.view]()}</div></div><nav class="te-nav s1-tabs" aria-label="Main">${tabs.join('')}</nav></div>`;
}
function keyOf(el) {
  if (!el || el === document.body) return '';
  if (el.id) return '#' + CSS.escape(el.id);
  if (!el.dataset || !el.dataset.act) return '';
  return Object.entries(el.dataset).map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join('');
}
function render({focus = false, keep = ''} = {}) {
  const key = keep || keyOf(document.activeElement), top = $('.s1-main')?.scrollTop || 0;
  $('#app').innerHTML = frame();
  if (focus) $('#s1-h').focus({preventScroll: true});
  else { $('.s1-main').scrollTop = top; const seen = k => [...document.querySelectorAll(k)].find(e => e.getClientRects().length), twin = key.includes('[data-act="undo"]') ? key.replace('"undo"', '"skip"') : key.replace('"skip"', '"undo"'); if (key) (seen(key) || seen(twin) || $('#s1-h'))?.focus({preventScroll: !keep}); }
}
function foldDone(date) { for (const [id] of PARTS) { const l = itemsOn(plans, date).filter(it => it.part === id); S.folded[date + id] = date === TODAY && l.length > 0 && l.every(isMarked); } }
function go(to) { S.view = to; S.form = to === 'form' ? S.form : null; S.saveFailed = ''; S.folds = {}; if (to === 'today') { S.date = S.stale ? YESTERDAY : TODAY; S.open = {}; foldDone(S.date); } render({focus: true}); say($('#s1-h').textContent); }

// ---------- marks ----------
const find = key => { const [, date] = key.split('_'); return itemsOn(plans, date).find(it => it.key === key); };
const same = (a, b) => (a?.s || '') === (b?.s || '') && JSON.stringify(Object.entries(a?.steps || {}).filter(x => x[1]).sort()) === JSON.stringify(Object.entries(b?.steps || {}).filter(x => x[1]).sort());
// One line per mark or use, holding what the server still has, so Discard can put it back.
function queue(id, was, now, what, sub) {
  const old = S.unsent.find(u => u.id === id), prev = old ? old.prev : was;
  S.unsent = S.unsent.filter(u => u.id !== id);
  if (!S.off || (!prev && !now) || (prev && now && id[0] === 'm' && same(prev, now))) return false;
  S.unsent.push({id, prev, what, sub});
  return true;
}
function mark(key, s, step) {
  const it = find(key), was = marks[key];
  if (it.date === YESTERDAY && S.date === TODAY) S.open['y' + key] = 1;
  const steps = step ? {...was?.steps, [step]: s} : Object.fromEntries(it.steps.map(([id]) => [id, s])), some = it.steps.length ? it.steps.some(([id]) => steps[id]) : s;
  if (some) marks[key] = {s: step ? '' : s, on: TODAY, t: clock(), it: asMarked(it), steps}; else delete marks[key];
  const st = state(it), did = stepsOf(it).filter(x => x === 'done').length, word = {done: 'done', skipped: 'skipped', '': 'not marked'}[st] ?? `${did} of ${it.steps.length} done`;
  const kept = queue('m' + key, was && {...was, kept: false}, marks[key], `${nameOf(it)}, ${word}`, `For ${it.date === TODAY ? 'today' : longDay(it.date)}, made at ${clock()}`);
  if (marks[key]) marks[key].kept = kept;
  render(); say(`${nameOf(it)}: ${word}${kept ? ', kept on this device' : ''}.`);
}
function setUse(p, id, now) {
  const was = S.uses.find(u => u.id === id);
  S.uses = S.uses.filter(u => u.id !== id);
  if (now) S.uses.push(now);
  const kept = queue('u' + id, was && {...was, kept: false}, now, now ? `${p.name}, ${now.t}` : `${p.name}, ${was.t} removed`, `As needed, ${(now || was).on === TODAY ? 'today' : longDay((now || was).on)}`);
  if (now) now.kept = kept;
}
function settle(id, back) {
  const u = S.unsent.find(x => x.id === id), k = id.slice(1);
  S.unsent = S.unsent.filter(x => x !== u);
  if (id[0] === 'm') { if (back) { if (u.prev) marks[k] = u.prev; else delete marks[k]; } else if (marks[k]) marks[k].kept = false; }
  if (id[0] === 'u') { if (back) { S.uses = S.uses.filter(x => x.id !== k); if (u.prev) S.uses.push(u.prev); } else { const x = S.uses.find(y => y.id === k); if (x) x.kept = false; } }
  return u;
}
const ACT = {
  go: b => go(b.dataset.to), close: shut, reload: () => { S.problem = ''; render({focus: true}); },
  who: () => openDialog('Signed in', `<p class="s1-mail">owner@<wbr>example.com</p><div class="te-row">${btn('Sign out', 'close')}</div>`),
  done: b => { const {key, step} = b.dataset, cur = step ? marks[key]?.steps[step] || '' : state(find(key)); mark(key, cur === 'done' ? '' : 'done', step); },
  skip: b => mark(b.dataset.key, 'skipped', b.dataset.step), undo: b => mark(b.dataset.key, '', b.dataset.step),
  open: b => { S.open[b.dataset.key] = !S.open[b.dataset.key]; render(); },
  day: b => { S.date = b.dataset.day; for (const k in S.open) if (k[0] === 'y' && k.includes(YESTERDAY)) delete S.open[k]; foldDone(S.date); render({focus: true}); $('.s1-main').scrollTop = 0; say(S.date === TODAY ? 'Today' : longDay(S.date)); },
  send: b => { const u = settle(b.dataset.id); render({focus: true}); say(`Sent: ${u.what}.`); },
  sendall: () => { for (const u of S.unsent.filter(x => !x.no)) settle(u.id); render({focus: true}); say('Everything is sent.'); },
  drop: b => { const u = settle(b.dataset.id, true); render({focus: true}); say(`Discarded: ${u.what}.`); },
  'use-new': b => useSheet(planOf(b.dataset.id)), 'use-edit': b => { const u = S.uses.find(x => x.id === b.dataset.id); useSheet(planOf(u.plan), u); },
  'use-del': b => { const u = S.uses.find(x => x.id === b.dataset.id); setUse(planOf(u.plan), u.id, null); shut(); render(); say('Removed.'); },
  new: () => { S.form = blank('medication'); go('form'); }, 'new-r': () => { S.form = blank('routine'); go('form'); }, change: b => { S.form = editing(planOf(b.dataset.id)); go('form'); }, save,
  stop: b => stopSheet(planOf(b.dataset.id)), remove: b => removeSheet(planOf(b.dataset.id)),
  'remove-yes': b => { const p = planOf(b.dataset.id); p.removed = true; shut(); render({focus: true}); toast('Removed', `${esc(p.name)} and its marks are off your screens.`); },
  'st-add': () => { S.form.steps.push(['', '']); render({keep: `#st-${S.form.steps.length - 1}`}); }, 'st-del': b => { S.form.steps.splice(+b.dataset.i, 1); render({keep: `#st-${Math.max(0, b.dataset.i - 1)}`}); }, 'st-up': b => { const l = S.form.steps, i = +b.dataset.i; [l[i - 1], l[i]] = [l[i], l[i - 1]]; render({keep: `#st-${i - 1}`}); },
  'more-add': () => { const F = S.form, last = F.more.at(-1)?.[0] || firstOf(F) || TODAY; F.more.push([shift(last, 7), '']); render({keep: `#ma-${F.more.length - 1}`}); }, 'more-del': b => { S.form.more.splice(+b.dataset.i, 1); render({keep: '[data-act="more-add"]'}); },
  export: () => { shut(); toast('Export ready', 'One zip with every record and photo, medication and care included.'); }, erase: () => eraseSheet(), 'erase-ask': b => eraseAsk(b.dataset.part),
  'erase-go': b => {
    const part = b.dataset.part, own = ['care', 'all'].includes(part), n = [plural(plans.length, 'plan or routine', 'plans and routines'), plural(plans.reduce((k, p) => k + p.versions.length, 0), 'version'), plural(Object.keys(marks).length, 'mark'), plural(S.uses.length, 'logged use')];
    const w = {id: `w${++uid}`, part, on: TODAY, until: shift(TODAY, 7), t: clock(), had: own ? {plans, marks, uses: S.uses} : null};
    if (own) { plans = []; marks = {}; S.uses = []; S.unsent = S.unsent.filter(u => !['m', 'u'].includes(u.id[0])); }
    S.waiting.push(w);
    shut(); render();
    toast(part === 'all' ? 'Everything is erased' : `${ERASE[part][0]} erased`, `${part === 'care' ? `Erased: ${and(n)}. ` : ''}You can undo it until ${due(w)}, in Settings under Your data. ${OUT(part)}`);
  },
  'erase-undo': b => { const w = S.waiting.find(x => x.id === b.dataset.id), l = addedText(addedSince(w)); if (l.length) undoSheet(w, l); else ACT['erase-undo-yes'](b); },
  'erase-undo-yes': b => {
    const w = S.waiting.find(x => x.id === b.dataset.id);
    shut();
    S.waiting = S.waiting.filter(x => x !== w);
    if (w.had) { plans = [...w.had.plans, ...plans]; marks = {...w.had.marks, ...marks}; S.uses = [...w.had.uses, ...S.uses]; }
    if (S.view === 'again') S.view = 'settings';
    render({focus: true}); toast('Undone', `${ERASE[w.part][0] === 'Everything' ? 'Everything is' : `${ERASE[w.part][0]} are`} back.${S.waiting.length ? ` Still erased: ${and(S.waiting.map(x => ERASE[x.part][0].toLowerCase()))}.` : ''}`);
  },
  'erase-now': b => nowSheet(S.waiting.find(x => x.id === b.dataset.id)),
  'erase-now-yes': b => { S.waiting = S.waiting.filter(x => x.id !== b.dataset.id); shut(); render({focus: true}); toast('Deleted for good', 'A fresh backup without these records is replacing the older ones.'); },
};
document.addEventListener('click', e => { const b = e.target.closest('button[data-act]'); if (b && !b.disabled) ACT[b.dataset.act](b); });
document.addEventListener('toggle', e => { const f = e.target.dataset?.fold; if (f) S.folds[f] = e.target.open; }, true);
document.addEventListener('input', e => {
  const F = S.form, d = e.target.dataset;
  if (!F || e.target.type === 'radio' || e.target.type === 'checkbox') return;
  if (d.in) F[d.in] = e.target.value; else if (d.time) F.parts.find(x => x[0] === d.time)[1] = e.target.value; else if (d.stepIn) F.steps[d.stepIn][1] = e.target.value; else if (d.moreD) F.more[d.moreD][0] = e.target.value; else if (d.moreA) F.more[d.moreA][1] = e.target.value;
  $('#f-say').textContent = sentence(F);
  for (const k in HINT) { const n = $('#h-' + k); if (n) n.textContent = HINT[k](F); }
});
document.addEventListener('change', e => {
  const el = e.target, F = S.form;
  if (el.name === 'er') { eraseSheet(el.value); $(`#er-${el.value}`).focus(); return; }
  if (!F) return;
  if (el.name === 'freq') F.freq = el.value; else if (el.name === 'kind') F.kind = el.value; else if (el.dataset.wd) F.days = el.checked ? [...F.days, +el.dataset.wd] : F.days.filter(x => x !== +el.dataset.wd); else if (el.dataset.part) F.parts = el.checked ? [...F.parts, [el.dataset.part, '']] : F.parts.filter(x => x[0] !== el.dataset.part); else if (el.id !== 'f-unit') return;
  if (Object.keys(F.errs).length) F.errs = validate(F);
  render();
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target.dataset;
  if (f.form === 'older') { S.date = $('#older').value; foldDone(S.date); render({focus: true}); $('.s1-main').scrollTop = 0; say(longDay(S.date)); }
  if (f.form === 'stop') { const p = planOf(f.id), end = $('#stop-d').value; const kept = p.versions.filter(v => v.from <= end); p.versions = kept.length ? kept : [p.versions[0]]; const last = p.versions.at(-1); last.end = end; last.doses = last.doses.filter((x, i) => !i || x[0] <= end); shut(); render({focus: true}); toast('Stopped', `${esc(p.name)} has its last day on ${longDay(end)}.`); }
  if (f.form === 'use') {
    const t = $('#u-t').value, amount = +$('#u-a')?.value || 0;
    if (S.date === TODAY && t > clock()) { const n = $('#u-e'); n.hidden = false; n.textContent = 'That time is still ahead.'; $('#u-t').setAttribute('aria-invalid', 'true'); $('#u-t').setAttribute('aria-describedby', 'u-e'); $('#u-t').focus(); return; }
    const p = planOf(f.plan), id = f.id || `u${++uid}`, was = S.uses.find(u => u.id === id);
    setUse(p, id, {id, plan: p.id, on: S.date, t, amount, unit: was ? was.unit : version(p, S.date).unit});
    shut(); render(); say(`${p.name} logged at ${t}.`);
  }
});

// ---------- the state named in the hash ----------
const plan3 = o => { S.form = {...blank('medication'), ...o}; S.view = 'form'; };
const START = {
  routine: () => { S.open[`skm_${TODAY}_morning`] = true; }, earlier: () => { S.date = shift(TODAY, -3); }, older: () => { S.date = shift(TODAY, -20); },
  need: () => setTimeout(() => ACT['use-new']({dataset: {id: 'ibu'}})), 'need-change': () => setTimeout(() => ACT['use-edit']({dataset: {id: 'u1'}})),
  offline: () => { for (const it of itemsOn(plans, TODAY).filter(x => x.plan.id === 'b12')) { marks[it.key] = {s: 'done', t: '13:18', it: asMarked(it), steps: {}, kept: true}; S.unsent.push({id: 'm' + it.key, what: 'Vitamin B12, done', sub: 'For today, made at 13:18'}); } },
  unsent: () => { START.offline(); S.unsent.push({id: 'k2', what: 'Meal: “Two eggs and toast”', sub: 'Made at 08:05'}); },
  'offline-old': () => { S.off = S.stale = true; S.date = YESTERDAY; },
  'offline-none': () => { START.unsent(); S.off = S.gone = true; S.unsent[0].sub = `For ${longDay(shift(TODAY, -3))}, made at 13:18`; S.unsent.at(-1).sub = `Made ${longDay(shift(TODAY, -3))} at 08:05`; },
  refused: () => { S.unsent.push({id: 'mzinc', what: 'Zinc, done', sub: `For ${longDay(YESTERDAY)}, made at 21:50`, no: 'Not accepted. Zinc is not due on that day any more.'}); },
  'nothing-due': () => { plans = plans.filter(p => ['b12', 'ibu'].includes(p.id)); plans[0].id === 'ibu' && plans.reverse(); plans[0].versions[0].from = plans[0].start = shift(TODAY, -4); },
  empty: () => { plans = []; }, loading: () => { S.problem = 'loading'; }, failed: () => { S.problem = 'failed'; },
  care: () => { S.view = 'care'; }, 'care-ended': () => { S.view = 'care'; S.folds.ended = true; }, 'care-empty': () => { S.view = 'care'; plans = []; }, 'care-loading': () => { S.view = 'care'; S.problem = 'loading'; }, 'care-failed': () => { S.view = 'care'; S.problem = 'failed'; }, 'care-offline': () => { S.view = 'care'; S.off = true; },
  stop: () => { S.view = 'care'; setTimeout(() => stopSheet(planOf('mag'))); }, remove: () => { S.view = 'care'; setTimeout(() => removeSheet(planOf('mag'))); }, saved: () => { S.view = 'care'; setTimeout(() => toast('Saved', `Vitamin D changes on ${longDay(TODAY)}.`)); },
  'plan-new': () => plan3({}), 'plan-days': () => plan3({kind: 'supplement', name: 'Vitamin K2', amount: 100, unit: 'µg', freq: 'days', days: [0, 2, 4], parts: [['midday', '']], note: 'With lunch'}),
  'plan-every': () => plan3({kind: 'supplement', name: 'Vitamin B12', amount: 500, unit: 'µg', freq: 'every', every: 3}),
  'plan-course': () => plan3({name: 'Prednisolone', amount: 10, purpose: 'Course from the doctor', note: 'With breakfast', parts: [['morning', '07:30'], ['bedtime', '']], more: [[shift(TODAY, 7), 5]], end: shift(TODAY, 20)}),
  'plan-need': () => plan3({name: 'Ibuprofen', amount: 400, freq: 'need', purpose: 'Headache'}),
  'plan-change': () => { const p = planOf('cet'); p.versions.unshift({...p.versions[0], from: shift(TODAY, -60), doses: [[shift(TODAY, -60), 5]]}); p.versions[1].from = shift(TODAY, -30); S.form = editing(p); S.view = 'form'; S.folds.versions = true; },
  'plan-errors': () => { plan3({freq: 'days', parts: [], end: shift(TODAY, -2)}); S.form.errs = validate(S.form); },
  'plan-saving': () => { START['plan-course'](); S.busy = true; }, 'plan-failed': () => { START['plan-course'](); S.saveFailed = 'always'; },
  'routine-new': () => { S.form = blank('routine'); S.view = 'form'; }, 'routine-change': () => { S.form = editing(planOf('tee')); S.view = 'form'; }, 'routine-errors': () => { S.form = blank('routine'); S.form.errs = validate(S.form); S.view = 'form'; },
  more: () => { S.view = 'more'; }, data: () => { S.view = 'settings'; }, erase: () => { S.view = 'settings'; setTimeout(() => eraseSheet('care')); }, 'erase-ask': () => { S.view = 'settings'; setTimeout(() => eraseAsk('care')); }, erased: () => { S.view = 'settings'; setTimeout(() => ACT['erase-go']({dataset: {part: 'care'}})); },
  waiting: () => { S.view = 'settings'; S.waiting = [{id: 'w1', part: 'care', on: shift(TODAY, -2), until: shift(TODAY, 5), t: '18:40', had: {plans, marks, uses: S.uses}}, {id: 'w2', part: 'meals', on: TODAY, until: shift(TODAY, 7), t: '09:15', had: null}]; plans = []; marks = {}; S.uses = []; },
  'erase-now': () => { START.waiting(); setTimeout(() => nowSheet(S.waiting[0])); }, undone: () => { START.waiting(); setTimeout(() => ACT['erase-undo']({dataset: {id: 'w1'}})); },
  again: () => { S.view = 'again'; S.waiting = [{id: 'w1', part: 'targets', on: TODAY, until: shift(TODAY, 7), t: '09:15', had: null}]; },
  'undo-ask': () => { START.waiting(); const w = S.waiting[0]; plans = w.had.plans.filter(p => p.id === 'mag').map(p => ({...p, id: 'mag2'})); setTimeout(() => ACT['erase-undo']({dataset: {id: 'w1'}})); },
  'undo-ask-meals': () => { START.waiting(); S.waiting[1].on = shift(TODAY, -1); S.waiting[1].until = shift(TODAY, 6); S.waiting[1].meals = 3; setTimeout(() => ACT['erase-undo']({dataset: {id: 'w2'}})); },
  'erase-stuck': () => { START.waiting(); S.waiting[0].stuck = 'The undo is not finished yet. TopEnd goes on with it by itself; nothing is lost.'; },
  'copy-late': () => { S.view = 'settings'; S.late = true; },
};
START[name]?.();
foldDone(S.date);
if (name === 'offline') S.folded = {};
render();
document.documentElement.dataset.ready = '1';
