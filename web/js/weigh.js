import * as pending from './pending.js';
import {btn, dialogs, keptWhere, longDay} from './log.js';

const WEIGH_INS = '/api/nutrition/weigh-ins';
const MIN = 30, MAX = 300, FIRST = '1900-01-01';
const OPENER = '[data-act="weigh"]';
const NO = {
  gone: 'Not accepted. The weight of that day was removed, moved or erased since.',
  ahead: 'Not accepted. That day is still ahead.',
  kg: `Not accepted. A weight is between ${MIN} and ${MAX} kg.`,
};

// The screen that opened the sheet: its ctx and root, whether it is online, today and the zone of the owner, and changed(), which draws it again.
let host = null;
// The open form: v what is typed, errs by field, edit the weigh-in to change, list the weigh-ins as read, lines what waits on this device.
let F = null;
// Counts the times everything was dropped: a save that was under way then says nothing.
let drops = 0;
const sheet = dialogs(() => host?.root);
// By date, the past days whose food target the service said a sent weight changed.
const changed = new Map();

// ---------- words ----------
const kilos = kg => `${(+kg).toFixed(1)} kg`;
const when = (date, today) => date === today ? 'today' : longDay(date, today);
const and = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;

const daysOf = (ranges, today) => and(ranges.map(({from, to}) => !from ? `of every day up to ${longDay(to, today)}` : from === to ? `of ${longDay(to, today)}` : `from ${longDay(from, today)} to ${longDay(to, today)}`));

// latest: no later weigh-in is known, so the days from now on follow it too.
function savedText({kg}, date, latest, today) {
  const days = daysOf(changed.get(date) || [], today), what = `${kilos(kg)}, ${when(date, today)}.`;
  if (days && !latest) return `Food targets ${days} changed with it.`;
  return `${what} ${latest ? `Your food targets follow${days ? `, those ${days} too` : ''}.` : 'No food target of a past day changed.'}`;
}

function tell(ctx, id, title, text) {
  ctx.toast(id, title, text, true, OPENER);
  ctx.say(`${title}. ${text}`);
}

// ---------- the line that waits, on every screen that lists it ----------
const aboutOf = date => `weigh ${date}`;
export const whatOf = (l, today) => `Weight, ${kilos(l.state.kg)}, ${when(l.detail.date, today)}`;
export const refusal = l => l.refused && (NO[l.refused] || 'Not accepted. TopEnd can’t save it as it is.');

// A waiting weight was sent from a list: the days it changed are said as after a save (R130), in one piece with what the list says before it.
// The answer is what was said.
export function sent(ctx, l, today, before = '') {
  const {date} = l.detail, text = savedText(l.state, date, date === today, today), all = `${before}Weight saved. ${text}`;
  ctx.toast(l.about, 'Weight saved', text, true, OPENER);
  ctx.say(all);
  return all;
}

pending.sendsWith(['weigh'], {
  request: l => [WEIGH_INS, {id: l.id, after: l.after, date: l.detail.date, kg: l.state.kg, movedFrom: l.state.movedFrom, ...(l.state.movedFrom && l.detail.moved && {moved: l.detail.moved}), ...(l.doubt && {unanswered: true}), ageMs: Math.max(0, Date.now() - Date.parse(l.takenAt))}],
  took: (l, answer, ctx) => {
    changed.set(l.detail.date, answer?.changed || []);
    ctx.wrote();
  },
});

// ---------- the sheet ----------
const known = () => new Map([...F.list, ...F.lines.filter(l => !l.refused).map(l => ({date: l.detail.date, kg: l.state.kg}))].map(w => [w.date, w.kg]));
const isLatest = date => [...known().keys()].every(d => d <= date);

function hintText() {
  const {v: {date}, edit} = F, kg = known().get(date);
  if (date && date !== edit?.date && kg != null) return `${longDay(date, host.today)} has ${kilos(kg)} already. Saving replaces it.`;
  return date && !isLatest(date) ? 'Food targets of the days after it change too, up to the next weigh-in.' : 'One weigh-in counts per day.';
}

const error = (id, text) => text ? `<p class="ca-err" id="${id}-e" role="alert">${text}</p>` : '';
const described = (...ids) => { const l = ids.filter(Boolean); return l.length ? ` aria-describedby="${l.join(' ')}"` : ''; };

function formHtml() {
  const {v, errs, edit, busy} = F, bad = id => errs[id] ? ' aria-invalid="true"' : '';
  return `<form class="te-stack" id="we-form" novalidate><div class="te-field"><label for="kg">Weight in kg</label><input class="te-input" id="kg" inputmode="decimal" autocomplete="off"${described(errs.kg && 'kg-e')}${bad('kg')}>${error('kg', errs.kg)}</div>`
    + `<div class="te-field"><label for="we-date">Day</label><input class="te-input" id="we-date" type="date" max="${host.today}" value="${v.date}"${described('we-date-h', errs.date && 'we-date-e')}${bad('date')}><span class="te-small te-soft" id="we-date-h">${hintText()}</span>${error('we-date', errs.date)}</div>`
    + `<div class="te-row"><button class="te-btn te-btn--primary" type="submit" id="go-save"${busy ? ' aria-disabled="true"' : ''}>${busy ? 'Saving' : 'Save'}</button>${edit ? btn('Remove', 'weigh-drop') : btn('Cancel', 'close')}</div></form>`;
}

function draw(focus) {
  const form = sheet.el?.querySelector('#we-form');
  if (!form) return;
  form.outerHTML = formHtml();
  sheet.el.querySelector('#kg').value = F.v.kg;
  sheet.el.querySelector(focus).focus();
}

// A day is typed part by part, so only the hint under it changes; the sheet stays as it is.
function hint() {
  const el = sheet.el?.querySelector('#we-date-h');
  if (el) el.textContent = hintText();
}

function form() {
  const box = sheet.open(F.edit ? 'Change a weigh-in' : 'Log weight', formHtml());
  box.querySelector('#kg').value = F.v.kg;
  box.addEventListener('submit', e => { e.preventDefault(); save(); });
  box.addEventListener('change', e => { if (e.target.id === 'we-date') { F.v.date = e.target.value; hint(); } });
  box.addEventListener('input', e => { if (e.target.id === 'kg') F.v.kg = e.target.value; });
  box.addEventListener('click', e => { if (e.target.closest('[data-act="weigh-drop"]')) askRemove(); });
  if (!F.edit) box.querySelector('#kg').focus();
}

async function read() {
  const f = F, {ctx, online} = host;
  f.lines = await pending.list(['weigh']);
  if (F === f) hint();
  if (!online) return;
  try {
    const res = await ctx.api(WEIGH_INS), list = res.ok ? await res.json() : null;
    if (F !== f || !Array.isArray(list)) return;
    f.list = list;
    hint();
  } catch { /* the sheet works without the list: it only names less */ }
}

// edit: the weigh-in to change, {id, date, kg, only}, as the service lists it.
export function open(from, {edit = null} = {}) {
  host = from;
  F = {v: {kg: edit ? (+edit.kg).toFixed(1) : '', date: edit ? edit.date : host.today}, errs: {}, edit, list: [], lines: [], busy: false, removal: ''};
  form();
  return read();
}

// The sign-in ended or the weigh-ins were erased: the sheet goes, and so does what was read for it.
export function shut() {
  drops++;
  F = null;
  changed.clear();
  sheet.close({restore: false});
}

// ---------- save ----------
function parsed(text) {
  const typed = text.trim().replace(',', '.');
  return typed && isFinite(typed) ? +typed : null;
}

function errorsOf(kg, date) {
  const errs = {};
  if (kg === null || kg < MIN || kg > MAX) errs.kg = `Enter a weight between ${MIN} and ${MAX} kg.`;
  if (!date || date < FIRST) errs.date = 'Pick a day.';
  else if (date > host.today) errs.date = 'That day is still ahead.';
  return errs;
}

async function save() {
  const f = F, {ctx, today, zone, online, changed: redraw} = host, at = drops;
  if (f.busy) return;
  Object.assign(f.v, {kg: sheet.el.querySelector('#kg').value, date: sheet.el.querySelector('#we-date').value});
  const {date} = f.v, typed = parsed(f.v.kg), about = aboutOf(date);
  f.errs = errorsOf(typed, date);
  if (Object.keys(f.errs).length) { draw('[aria-invalid="true"]'); return; }
  f.busy = true;
  draw('#go-save');
  const there = f.list.find(w => w.date === date), was = (await pending.list(['weigh'])).find(l => l.about === about), latest = date === today || (f.list.length > 0 && isLatest(date));
  // A weight that takes the place of a move without an answer still frees the date that one moved from, unless that date has another weigh-in by now.
  const moves = !!f.edit && f.edit.date !== date, before = !moves && was && !was.refused && was.state.movedFrom, old = before && f.list.find(w => w.date === before);
  const moved = moves ? f.edit.id : before ? was.detail.moved : null, movedFrom = moves ? f.edit.date : before && (!old || !moved || old.id === moved) ? before : null;
  const state = {kg: Math.round(typed * 10) / 10, movedFrom};
  changed.delete(date);
  await pending.keep({kind: 'weigh', about, state, before: there ? {kg: there.kg, movedFrom: null} : null, after: there?.id || (movedFrom && f.edit?.id) || null, takenAt: new Date().toISOString(), detail: {date, zone, moved}});
  if (online) await pending.send(about, ctx);
  const left = (await pending.list(['weigh'])).find(l => l.about === about);
  if (at !== drops) return;
  if (F === f) sheet.close();
  redraw();
  if (left?.refused) tell(ctx, 'weigh', 'Weight not saved', refusal(left));
  else if (left) tell(ctx, 'weigh', 'Kept on this device', left.unstored ? keptWhere([left]) : 'It counts once it is sent.');
  else tell(ctx, 'weigh', 'Weight saved', savedText(state, date, latest, today));
}

// ---------- remove ----------
function askRemove(failed = false) {
  const {edit, list} = F, only = list.length ? list.length === 1 : edit.only, day = longDay(edit.date, host.today);
  const box = only ? sheet.open('This is your only weigh-in', `<p>Your food targets need a weight, so it can’t be removed. Change it instead.</p><div class="te-row">${btn('Change it', 'weigh-back', ' te-btn--primary')}</div>`)
    : sheet.open(`Remove the weigh-in of ${day}?`, `${failed ? '<div class="s1-note" role="alert"><h2>Could not remove</h2><p class="te-small te-soft">TopEnd can’t reach its server. The weigh-in is still there.</p></div>' : ''}<p>Food targets from that day up to the next weigh-in change with it.</p><div class="te-row">${btn('Remove', 'weigh-drop-yes', ' te-btn--danger')}${btn('Keep it', 'close', ' te-btn--primary')}</div>`);
  box.addEventListener('click', e => {
    if (e.target.closest('[data-act="weigh-back"]')) form();
    if (e.target.closest('[data-act="weigh-drop-yes"]')) remove();
  });
}

// A repeat after a lost answer goes out under the same id, so it removes nothing twice.
async function remove() {
  const f = F, {ctx, changed: redraw} = host, at = drops, {date} = f.edit;
  if (f.busy) return;
  f.busy = true;
  f.removal ||= pending.newId();
  let res = null;
  try {
    res = await ctx.api(`${WEIGH_INS}/${date}?id=${encodeURIComponent(f.removal)}`, {method: 'DELETE'});
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  if (at !== drops) return;
  f.busy = false;
  if (res?.ok) {
    ctx.wrote();
    if (F === f) sheet.close();
    redraw();
    tell(ctx, 'weigh', 'Weigh-in removed', `Your food targets use the one ${f.list.length && f.list.every(w => w.date >= date) ? 'after' : 'before'} it.`);
    return;
  }
  const code = res?.status === 422 ? (await res.json().catch(() => null))?.code : '';
  if (F !== f || !sheet.el) return;
  if (code === 'only') f.list = [f.edit];
  askRemove(true);
}
