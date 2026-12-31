import * as pending from './pending.js';
import {btn, esc} from './log.js';
import {seg} from './onboarding.js';

const PRIME = ' te-btn--primary';
const FIRST_DAY = '1900-01-01';
const KINDS = [['stop', 'Stop it'], ['cut', 'Cut it down']], PER = [['day', 'Day'], ['week', 'Week']];

// The dependency screen: its ctx, whether this form is on view, now as a day and a time, its words and marks, and what it does with a saved track.
let host = null;
// The open form, in memory only: v what is typed, errs by field, edit the track to change, sent the last body that went out without a clear answer,
// base what a change would have sent at first, doubt whether a send got no clear answer, kept whether a save failed while the owner was elsewhere.
let F = null;
// Counts the times everything was dropped: a save that was under way then says nothing.
let drops = 0;

export function connect(given) { host = given; }
export const isOpen = () => !!F;

// ---------- pieces ----------
const small = text => `<p class="te-small te-soft">${text}</p>`;
const error = (id, e) => e ? `<p class="ca-err" id="${id}-e" role="alert">${e}</p>` : '';
// at: the field whose error this input shares, such as the day and the time of one moment.
const input = (id, value, extra, {hint = '', e = '', at = id} = {}) => `<input class="te-input" id="${id}" value="${esc(value)}"${extra}${hint || e ? ` aria-describedby="${[hint && `${id}-h`, e && `${at}-e`].filter(Boolean).join(' ')}"` : ''}${e ? ' aria-invalid="true"' : ''}>`;
const field = (id, label, value, extra, {hint = '', e = ''} = {}) => `<div class="te-field"><label for="${id}">${label}</label>${input(id, value, extra, {hint, e})}${hint ? `<span class="te-small te-soft" id="${id}-h">${hint}</span>` : ''}${error(id, e)}</div>`;
const half = (id, label, value, extra, e) => `<div class="te-field"><label for="${id}">${label}</label>${input(id, value, extra, {e, at: 't-at'})}</div>`;

// ---------- the form ----------
const PROBLEM = {
  away: 'TopEnd can’t reach its server. Your entries stay here.',
  gone: 'This was removed on another device.',
  ended: 'This has ended, so it can’t be changed. Start it again first.',
  noZone: 'TopEnd has no body data or targets of yours. Set them up first. Your entries stay here.',
  refused: 'TopEnd did not accept it. Your entries stay here.',
};

function stopHtml({v, errs, edit}) {
  const start = edit ? '' : `<div class="set2">${half('t-date', 'Free since', v.date, ` type="date" min="${FIRST_DAY}" max="${host.now()[0]}"`, errs.at)}${half('t-time', 'Time', v.time, ' type="time"', errs.at)}</div>${error('t-at', errs.at)}`;
  return start + field('t-own', 'Milestones of your own <span class="ca-opt">optional</span>', v.own, ' inputmode="numeric" autocomplete="off"', {hint: 'In days, with a comma between them. 1 day, 1 week, 30, 90 and 365 days are there already.', e: errs.own});
}
function cutHtml({v, errs, edit}) {
  return `<div class="set2">${field('t-max', 'Your maximum', v.max, ' inputmode="decimal" autocomplete="off"', {e: errs.max})}<div>${seg('per', 'For each', PER, v.per)}</div></div>`
    + small(edit ? 'A new maximum counts from this period on. Earlier periods keep theirs.' : 'TopEnd does not suggest a maximum. A week runs from Monday to Sunday.');
}

export function html() {
  const {v, errs, edit, problem, busy} = F, stop = v.kind === 'stop';
  return host.top(edit ? `Change: ${esc(edit.name)}` : 'Track something') + `<form class="go-form" id="t-form" novalidate>${problem ? `<div class="s1-note" role="alert" id="t-problem"><h2>Could not save</h2>${small(PROBLEM[problem])}</div>` : ''}`
    + field('t-name', 'Name', v.name, ' maxlength="60" autocomplete="off"', {hint: 'It shows on the dependency screen only. Today and messages say “private entry”.', e: errs.name})
    + (edit ? '' : seg('kindT', 'What you want', KINDS, v.kind))
    + field('t-unit', `Unit <span class="ca-opt">${stop ? 'optional' : 'optional, else it counts uses'}</span>`, v.unit, ' maxlength="20" autocomplete="off"', {e: errs.unit})
    + (stop ? stopHtml(F) : cutHtml(F))
    + `<div class="te-row"><button class="te-btn${PRIME}" type="submit" id="go-save"${busy ? ' aria-disabled="true"' : ''}>${busy ? 'Saving' : edit ? 'Save the change' : 'Start tracking'}</button>${btn('Cancel', 'track-cancel')}</div></form>`;
}

// Nothing can be changed while it is being saved; the button keeps the focus.
export function drawn(root) {
  if (F?.busy) for (const el of root.querySelectorAll('.go-form .te-field')) el.inert = true;
}

function start(edit, v) {
  F = {edit, v: {name: '', unit: '', own: '', max: '', per: 'week', date: '', time: '', ...v}, errs: {}, problem: '', busy: false, newId: pending.newId(), versionId: '', sent: '', base: '', doubt: false, kept: false};
}
export function begin() {
  const [date, time] = host.now();
  start(null, {kind: 'stop', date, time});
}
export function change(t) {
  start(t, {kind: t.kind, name: t.name, unit: t.unit || '', own: (t.own || []).join(', '), max: t.max ?? '', per: t.per || 'week'});
  F.base = JSON.stringify(bodyOf(F));
}

export function close() { F = null; }
// The owner is on another screen: what was typed goes, unless it is being saved or a save of it failed there.
export function leave() { if (!F?.busy && !F?.kept) F = null; }
export const waiting = () => !!(F?.busy || F?.kept);
// The sign-in ended, or a part was erased or came back.
export function drop() {
  drops++;
  F = null;
}

// ---------- typing ----------
export function onInput({target: el}) {
  if (F && el.matches('.go-form input:not([type="radio"])')) F.v[el.id.slice(2)] = el.value;
}
export function onChange({target: el}) {
  if (!F || !el.matches('.go-form input[type="radio"]')) return;
  F.v[el.name === 'kindT' ? 'kind' : el.name] = el.value;
  F.errs = {};
  host.redraw();
}

// ---------- the checks ----------
const NO = {name: 'Give it a name.', unit: 'Enter a unit of at most 20 characters.', at: 'Pick a day and a time.', ahead: 'That time is still ahead.', own: 'Enter whole days, such as 14, 60.', max: 'Enter more than 0. To count towards none, choose Stop it.'};
const ownOf = v => v.own.split(',').map(x => x.trim()).filter(Boolean);
const startOf = v => v.date >= FIRST_DAY ? host.moment(`${v.date}T${v.time}`) : null;

function ownError(list) {
  if (list.some(x => !/^\d{1,4}$/.test(x) || +x < 1)) return NO.own;
  const days = list.map(Number), twice = days.find((x, i) => host.milestones.includes(x) || days.indexOf(x) !== i);
  return twice ? `${host.lengthWord(twice)} is there already.` : '';
}
function errorsOf({v, edit}) {
  const at = edit || v.kind === 'cut' ? null : startOf(v);
  const errs = {
    name: !v.name.trim() && NO.name,
    at: v.kind === 'stop' && !edit && (!at ? NO.at : Date.parse(at) > Date.now() && NO.ahead),
    own: v.kind === 'stop' && ownError(ownOf(v)),
    max: v.kind === 'cut' && !(host.parsed(v.max) > 0) && NO.max,
  };
  return Object.fromEntries(Object.entries(errs).filter(([, text]) => text));
}

function attention() {
  host.redraw({at: '.go-form [aria-invalid="true"]'});
  host.ctx.say('Some fields need your attention.');
}

// ---------- saving ----------
// The kind and the start cannot be changed; one to cut down starts in the minute the service saves it.
function bodyOf({v, edit}) {
  const stop = v.kind === 'stop', own = {name: v.name.trim(), unit: v.unit.trim() || null, ...(stop ? {own: ownOf(v).map(Number)} : {max: host.parsed(v.max), per: v.per})};
  return edit ? own : {kind: v.kind, from: stop ? startOf(v) : null, ...own};
}
const post = (path, body) => host.ctx.api(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
const pathOf = id => `/api/dependency/tracks/${encodeURIComponent(id)}`;

// The same entries go out under the same ids, so a repeat saves nothing twice. A new track that was changed after
// a send without an answer may be saved already: that one is taken back first.
async function send(f, body) {
  const key = JSON.stringify(body);
  if (f.sent !== key) {
    if (f.sent && !f.edit) {
      const res = await host.ctx.api(`${pathOf(f.newId)}?versionId=${pending.newId()}`, {method: 'DELETE'});
      if (!res.ok) return res;
      f.newId = pending.newId();
    }
    Object.assign(f, {versionId: pending.newId(), sent: key});
  }
  return f.edit ? post(`${pathOf(f.edit.id)}/versions`, {versionId: f.versionId, version: body}) : post('/api/dependency/tracks', {id: f.newId, versionId: f.versionId, version: body});
}
const codeOf = async res => res?.status === 409 ? 'noZone' : res?.status === 422 ? (await res.json().catch(() => null))?.code || 'refused' : '';
// The service names the field it refuses.
const REFUSED = {name: {name: NO.name}, unit: {unit: NO.unit}, from: {at: NO.ahead}, own: {own: NO.own}, max: {max: NO.max}};

function done(f, title, text) {
  const here = F === f && host.shown;
  if (F === f) F = null;
  if (here) host.ctx.go('dependency');
  host.tell(title, here ? text : 'It shows under Dependency tracking.');
}

export async function save() {
  const f = F, at = drops;
  if (!f || f.busy) return;
  Object.assign(f, {problem: '', errs: errorsOf(f)});
  if (Object.keys(f.errs).length) { attention(); return; }
  const body = bodyOf(f);
  if (f.edit && !f.doubt && JSON.stringify(body) === f.base) { done(f, 'Nothing changed', 'It stays as it is.'); return; }
  Object.assign(f, {busy: true, kept: false});
  host.redraw();
  host.ctx.say('Saving');
  let res = null;
  try {
    res = await send(f, body);
  } catch (e) {
    if (e instanceof host.ctx.SignedOut) return;
  }
  const code = await codeOf(res);
  if (at !== drops) return;
  f.busy = false;
  if (res?.ok) {
    host.saved();
    done(f, ...f.edit ? ['Saved', 'The change is in place.'] : ['Tracking started', 'Log a use here, or from Today as a private entry.']);
    return;
  }
  // After a send without a clear answer the service may hold it, so the old values are a change too.
  if (code) f.sent = ''; else f.doubt = true;
  if (Object.hasOwn(REFUSED, code)) f.errs = REFUSED[code]; else f.problem = !code ? 'away' : PROBLEM[code] ? code : 'refused';
  if (!host.shown) {
    f.kept = true;
    host.tell('Not saved', 'What you typed is still there under Dependency tracking.');
  } else if (!f.problem) attention();
  else {
    host.redraw();
    host.root.querySelector('#t-problem').scrollIntoView({block: 'nearest'});
  }
}
