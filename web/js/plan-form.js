import {btn, esc} from './log.js';
import {MOST_A_DAY, activeAims, alarm, brokenHtml, check, clock, fullDay, nameOf, REFUSED, row, small, today} from './plans.js';

// The form for one session of a plan, the same for the week plan and the day plan.
const LONGEST_KIND = 40, SHORTEST = 5, LONGEST = 600, DAY = 24 * 60;
const PAUSE = 300;
const EFFORTS = [['easy', 'Easy'], ['hard', 'Hard']];
// Written out here: plans.js may load after this form, as the two screens import each other.
const said = text => `<p class="te-small te-soft">${text}</p>`;
const UNREADY = said('The app checks your rules once kind, start and minutes are filled in.');
const KEPT = said('Keeps every rule the app checks.');
const CHECKING = said('Checking your rules.');
const UNCHECKED = said('Your rules could not be checked now. They are checked when you confirm.');

// By plan kind, the screen that shows it: sheet, open() what is changed there, put() a day's sessions in place, redraw, root, tell and say.
const hosts = {};
// The open form: plan and date what it changes, old the session or null for a new one, v what is typed, errs by field,
// turn counts the checks asked for, so a late answer says nothing, told what stands under the fields.
let F = null;

export function connect(kind, host) { hosts[kind] = host; }

// ---------- pieces ----------
const described = (id, hint, e) => hint || e ? ` aria-describedby="${[hint && `${id}-h`, e && `${id}-e`].filter(Boolean).join(' ')}"${e ? ' aria-invalid="true"' : ''}` : '';
const field = (id, label, control, hint, e) => `<div class="te-field"><label for="${id}">${label}</label>${control}${hint ? `<span class="te-small te-soft" id="${id}-h">${hint}</span>` : ''}${e ? `<p class="ca-err" id="${id}-e" role="alert">${e}</p>` : ''}</div>`;
const input = (id, label, value, extra, e, hint = '') => field(id, label, `<input class="te-input" id="${id}" value="${esc(value)}" autocomplete="off"${extra}${described(id, hint, e)}>`, hint, e);

const keyOf = aim => `${aim.kind} ${aim.id}`;
function aimHtml(on, e) {
  const aims = activeAims(), known = aims.some(a => keyOf(a.aim) === on);
  const options = aims.map(a => `<option value="${esc(keyOf(a.aim))}"${keyOf(a.aim) === on ? ' selected' : ''}>${a.aim.kind === 'goal' ? 'Goal' : 'Habit'}: ${esc(nameOf(a))}</option>`).join('');
  return field('ses-aim', 'For', `<select class="te-input" id="ses-aim"${described('ses-aim', '', e)}>${known ? '' : '<option value="" selected>Choose a goal or a habit</option>'}${options}</select>`, '', e);
}

function formHtml() {
  const {v, errs, old, busy, problem, told} = F;
  return `<form class="go-form pl-form" id="ses-form" novalidate>${problem ? alarm('Your change was not saved', problem) : ''}${input('ses-kind', 'Kind', v.kind, ` maxlength="${LONGEST_KIND}"`, errs.kind, 'For example Run, Intervals or Strength, upper body.')}
<div class="pl-pair">${input('ses-time', 'Start', v.start, ' type="time"', errs.start)}${input('ses-min', 'Minutes', v.minutes, ' inputmode="numeric" maxlength="3"', errs.minutes)}</div>
<div class="te-field"><span class="te-legend" id="ses-effort-l">Effort</span><div class="te-seg" role="radiogroup" aria-labelledby="ses-effort-l">${EFFORTS.map(([k, label]) => `<label><input type="radio" name="ses-effort" id="ses-effort-${k}" value="${k}"${v.effort === k ? ' checked' : ''}><span>${label}</span></label>`).join('')}</div></div>${aimHtml(v.aim, errs.aim)}
<div id="ses-rules" role="status">${told}</div>${row(`<button class="te-btn te-btn--primary" type="submit" id="ses-save"${busy ? ' aria-disabled="true"' : ''}>${old ? 'Change' : 'Add'}</button>${btn('Cancel', 'close')}`)}</form>`;
}

// Nothing can be changed while it is being saved; the button keeps the focus.
function draw(focus) {
  const {box, busy} = F;
  box.querySelector('#ses-form').outerHTML = formHtml();
  if (busy) for (const el of box.querySelectorAll('.te-field')) el.inert = true;
  box.querySelector(focus)?.focus();
}

// ---------- what is typed ----------
function read() {
  const at = id => F.box.querySelector(id).value;
  F.v = {kind: at('#ses-kind'), start: at('#ses-time'), minutes: at('#ses-min'), effort: F.box.querySelector('[name="ses-effort"]:checked').value, aim: at('#ses-aim')};
}
const minutesIn = text => /^\d+$/.test(text.trim()) ? +text : 0;
const endOf = ({start, minutes}) => +start.slice(0, 2) * 60 + +start.slice(3, 5) + minutesIn(minutes);
const aimOf = key => { const at = key.indexOf(' '); return at < 0 ? null : {kind: key.slice(0, at), id: key.slice(at + 1)}; };

function errors({v, date, old}) {
  const e = {}, kind = v.kind.trim(), minutes = minutesIn(v.minutes);
  if (!kind) e.kind = 'Name the kind of training.'; else if (kind.length > LONGEST_KIND) e.kind = `At most ${LONGEST_KIND} characters.`;
  if (!v.start) e.start = 'Set a start.'; else if (date === today() && v.start < clock() && v.start !== old?.start) e.start = `It is ${clock()} already. Choose a later start.`;
  if (minutes < SHORTEST || minutes > LONGEST) e.minutes = `From ${SHORTEST} to ${LONGEST}.`; else if (v.start && endOf(v) > DAY) e.minutes = 'It has to end by midnight.';
  if (!v.aim) e.aim = 'Choose what it is for.';
  return e;
}

// A day's sessions in the order in which the service keeps them.
const before = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const inOrder = list => [...list].sort((a, b) => before(a.start, b.start) || before(a.kind, b.kind) || a.minutes - b.minutes);
const sessionsOf = (plan, date) => plan.days.find(d => d.date === date)?.sessions || [];
const withOne = (plan, date, old, one) => inOrder([...sessionsOf(plan, date).filter(s => s !== old), one]);
const sessionOf = ({v}, kind) => ({start: v.start, kind, minutes: minutesIn(v.minutes), effort: v.effort, aim: aimOf(v.aim), stays: false});
const same = (a, b) => ['start', 'kind', 'minutes', 'effort'].every(k => a[k] === b[k]) && keyOf(a.aim) === keyOf(b.aim);

// ---------- the rules, while it is typed ----------
// Said once, not again on every key.
function say(html) {
  if (F.told !== html) F.box.querySelector('#ses-rules').innerHTML = F.told = html;
}
// The service checks the plan with this session in it (KTD3), a moment after the last key.
function look(pause = PAUSE) {
  const f = F, turn = ++f.turn, {v, plan, date, old} = f, one = sessionOf(f, 'This session');
  one.aim ||= old?.aim;
  clearTimeout(f.timer);
  if (!v.kind.trim() || !v.start || !one.minutes || endOf(v) > DAY || !one.aim) { say(UNREADY); return; }
  if (f.told === UNREADY) say(CHECKING);
  f.timer = setTimeout(async () => {
    const days = plan.days.filter(d => d.date >= today()).map(d => d.date === date ? {...d, sessions: withOne(plan, date, old, one)} : d);
    const broken = await check(days);
    if (F === f && f.turn === turn) say(!broken ? UNCHECKED : broken.length ? brokenHtml(broken, false) : KEPT);
  }, pause);
}

// ---------- the sheet ----------
function openForm(host, plan, date, old) {
  const first = activeAims()[0], aim = old ? old.aim : first?.aim, usable = aim && activeAims().some(a => keyOf(a.aim) === keyOf(aim));
  const v = {kind: old?.kind || '', start: old?.start || '', minutes: old ? String(old.minutes) : '', effort: old?.effort || 'easy', aim: usable ? keyOf(aim) : ''};
  const f = F = {host, plan, date, old, v, errs: {}, busy: false, problem: '', turn: 0, timer: 0, told: UNREADY, box: null};
  f.box = host.sheet.open(old ? 'Change the session' : 'Add a session', small(fullDay(date)) + formHtml());
  f.box.addEventListener('input', () => { if (F === f && !f.busy) { read(); look(); } });
  f.box.addEventListener('submit', e => { e.preventDefault(); if (F === f) submit(); });
  f.box.addEventListener('close', () => { clearTimeout(f.timer); if (F === f) F = null; });
  look(0);
}

const placeOf = at => [at.slice(0, at.indexOf(' ')), +at.slice(at.indexOf(' ') + 1)];
export function change(kind, at) {
  const host = hosts[kind], plan = host.open(), [date, i] = placeOf(at), old = plan && sessionsOf(plan, date)[i];
  if (old && !old.stays) openForm(host, plan, date, old);
}
export function add(kind, date) {
  const host = hosts[kind], plan = host.open();
  if (plan && sessionsOf(plan, date).length < MOST_A_DAY) openForm(host, plan, date, null);
}

// What the owner changed is theirs, so the AI's reason does not stand under it.
function byOwner(old) {
  return {reason: null, byOwner: {at: new Date().toISOString(), added: !old}};
}
const ruleWords = broken => !broken ? 'Your rules could not be checked now. They are checked when you confirm.' : broken.length ? broken.map(b => `This breaks your rule ${b.words}.`).join(' ') : 'It keeps every rule the app checks.';

async function submit() {
  const f = F, {host, plan, date, old, box} = f;
  if (f.busy) return;
  read();
  Object.assign(f, {problem: '', errs: errors(f)});
  look();
  if (Object.keys(f.errs).length) { draw('[aria-invalid="true"]'); return; }
  const made = sessionOf(f, f.v.kind.trim());
  if (old && same(old, made)) { host.sheet.close(); host.say('Nothing changed.'); return; }
  const one = {...made, ...byOwner(old)}, sessions = withOne(plan, date, old, one);
  f.busy = true;
  f.turn++;
  clearTimeout(f.timer);
  draw('#ses-save');
  const got = await host.put(plan, date, sessions);
  if (!got) return;
  const open = F === f, why = got.code && (REFUSED[got.code] || REFUSED.refused);
  f.busy = false;
  if (why && !open) { host.tell('Your change was not saved', why); return; }
  if (why) { f.problem = `${why} Your entries stay here.`; draw('#ses-save'); look(); return; }
  // The focus goes back to the session, which may stand in another place now.
  if (open && old) box.back = `[data-act="ses"][data-id="${date} ${sessions.indexOf(one)}"]`;
  if (open) host.sheet.close();
  host.say(`${old ? 'Changed' : 'Added'}. ${ruleWords(got.broken)}`);
}

export async function remove(kind, at) {
  const host = hosts[kind], plan = host.open(), [date, i] = placeOf(at), list = plan ? sessionsOf(plan, date) : [], old = list[i];
  if (!old || old.stays) return;
  const got = await host.put(plan, date, list.filter(s => s !== old));
  if (!got) return;
  if (got.code) { host.tell('Not removed', `${REFUSED[got.code] || REFUSED.refused} Try again.`); return; }
  host.root()?.querySelector(`[data-act="ses-add"][data-id="${date}"]`)?.focus({preventScroll: true});
  host.tell('Removed', `${old.kind}, ${fullDay(date)}. Nothing is saved until you confirm.`);
  if (!got.broken || got.broken.length) host.say(`Removed. ${ruleWords(got.broken)}`);
}
