// The pieces D1 and D3 share: a day row of a plan, what stands beside it, the session's form, the note while a plan is written.
import {TODAY, fullDay, shift, clock, longDay, ruleText, typeOf, broken, BUILT, RULES, AIMS} from './data.js';
import {S, ACT, FORM, CHANGE, INPUT, $, esc, btn, link, small, note, lines, PRIME, SMALL, BOTH, field, text, seg, openDialog, shut, render, say, toast} from './bits.js';

export const now = () => `${longDay(TODAY)} at ${clock()}`;
export const copy = x => JSON.parse(JSON.stringify(x));
export const made = (took = '38 s', times = 1) => ({model: 'claude-sonnet-5-6', took, times});
Object.assign(S, {rules: RULES(), aims: AIMS(), week: null, next: null, prop: null, day: null, asking: {}, none: {}, edit: null, open: {}, kept: null, hidden: [], late: false, walk: false, past: null, saved: [], clash: '', dayClash: ''});

// ---------- what is confirmed ----------
// Today has one confirmed plan, whether it was set in Body or on Today (R180). A new day plan that waits leaves it as it is.
export const dayDone = () => S.day?.status === 'done' ? S.day : S.kept;
export const todays = () => S.week?.days[TODAY] || dayDone()?.days[TODAY] || null;
export const confirmed = () => ({...S.past, ...dayDone()?.days, ...S.week?.days, ...S.next?.days});
// What started before the plan is asked for stays in it (R175).
export const stayers = (at = clock()) => (todays() || []).filter(s => s.time < at).map(s => ({...copy(s), stays: true}));
export const settled = days => Object.fromEntries(Object.entries(copy(days)).map(([d, l]) => [d, l.map(({stays, ...s}) => s)]));
export const times = k => k === 1 ? 'once' : k === 2 ? 'twice' : `${k} times`;

// ---------- what goes out, before every request ----------
export const SENT = (day = false) => `<div class="pl-sent"><p><b>Sent to Claude, from Anthropic:</b> your goals, habits, weight, sleep, training, food totals, food targets, day types, fasting windows, rules and confirmed plan.</p><p><b>Never sent:</b> medication, care and dependency tracking, and goals or habits measured by them.${day ? ' TopEnd puts your medication, supplements and routines into the day plan itself.' : ''}</p></div>`;

// ---------- a day row of a plan ----------
const aim = s => S.aims[s.aim] ? `for ${esc(S.aims[s.aim].name)}` : `for a ${s.was || 'goal'} that is no longer there`;
export const effort = s => s.effort === 'hard' ? 'Hard' : 'Easy';
export function session(s, date, edit = false) {
  const o = {day: date, id: s.id}, name = `${s.kind}, ${fullDay(date)} at ${s.time}`;
  return `<li class="pl-ses"><time>${s.time}</time><div><h4>${esc(s.kind)}</h4><p class="pl-facts">${s.min} min · ${effort(s)} · ${aim(s)}</p>${s.why ? `<p class="te-small te-soft">${esc(s.why)}</p>` : ''}${s.by ? `<p class="te-small te-soft">${s.by}</p>` : ''}${s.stays ? '<p class="te-small te-soft">Already planned. It started before you asked, so it stays.</p>' : ''}${edit && !s.stays ? `<div class="te-row pl-acts">${link('Change', 'ses', o, `Change ${name}`)}${link('Remove', 'ses-drop', o, `Remove ${name}`)}</div>` : ''}</div></li>`;
}
export function dayRow(date, list, {edit = false, recorded = null} = {}) {
  const type = list ? typeOf(list) : 'No plan', lv = {Hard: 1, Easy: 0.5, Rest: 0}[type] || 0, today = date === TODAY;
  const rec = !list ? `<p class="te-small te-soft pl-gone">Today’s food target follows Settings.</p>` : recorded ? `<p class="pl-rec">${recorded === 'wait' ? 'Nothing from your watch yet' : recorded.length ? recorded.map(r => `Recorded: ${r}`).join('<br>') : 'Nothing recorded'}</p>` : '';
  const add = edit && list?.length < 3 ? `<div class="pl-add">${link('Add a session', 'ses', {day: date, id: ''}, `Add a session on ${fullDay(date)}`)}</div>` : '';
  return `<li class="pl-day"${today ? ' aria-current="date"' : ''}><div class="te-band pl-top" data-v="--lv:${lv}"><h3>${fullDay(date)}${today ? ' <span class="te-tag te-tag--on">Today</span>' : ''}</h3><span>${type}</span></div>${list?.length ? `<ul>${list.map(s => session(s, date, edit)).join('')}</ul>` : ''}${rec}${add}</li>`;
}
export const dayRows = (days, o = {}) => `<ol class="pl-days">${Object.keys(days).sort().map(d => dayRow(d, days[d], {edit: o.edit, recorded: o.recorded?.(d) ?? null})).join('')}</ol>`;

// ---------- what stands beside a plan ----------
const MARK = {ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.6 4.6L19 7.5"/></svg>', no: '!'};
export function rulesHtml(rules, bad = [], over = []) {
  const hard = rules.filter(r => r.type !== 'text'), soft = rules.filter(r => r.type === 'text');
  const row = r => { const b = bad.find(x => x.r.id === r.id), o = over.find(x => x.id === r.id); return `<li class="${b || o ? 'is-no' : ''}"><i>${b || o ? MARK.no : MARK.ok}</i><span>${ruleText(r)}${b ? `<small>Broken: ${b.why}</small>` : ''}${o ? `<small>Overridden by you on ${o.at}</small>` : ''}</span></li>`; };
  return `<section class="pl-side" aria-label="Rules"><h3 class="heading">Checked by the app</h3>${hard.length ? `<ul class="pl-rules">${hard.map(row).join('')}</ul>` : small('You had no rules for the app to check.')}
<h3 class="heading">Guidance only, not checked</h3>${soft.length ? `<ul class="pl-rules pl-rules--soft">${soft.map(r => `<li><span>${esc(r.text)}</span></li>`).join('')}</ul>` : small('None.')}</section>`;
}
export function builtHtml(p) {
  const by = kind => Object.values(S.aims).filter(a => a.kind === kind).map(a => esc(a.name)).join(', ') || 'None';
  const own = p.rules || S.rules, hard = own.filter(r => r.type !== 'text').length, built = BUILT.map(([k, v]) => k === 'Plan rules' ? [k, `${hard} checked, ${own.length - hard} as guidance`] : [k, v]);
  return `<section class="pl-side" aria-label="How it was made"><h3 class="heading">Built from</h3>${lines([...built, ...(p.extra || [])])}<p class="te-small"><span class="te-soft">Goals:</span> ${by('Goal')}<br><span class="te-soft">Habits:</span> ${by('Habit')}</p>${small(`Written by ${p.made.model} in ${p.made.took}. It was written ${times(p.made.times)}.`)}</section>`;
}
export const fold = (title, sub, html) => `<details class="te-fold"><summary><span><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span></summary><div>${html}</div></details>`;
export const brokenHtml = (bad, live = true) => bad.length ? `<div class="pl-broken"${live ? ' role="status"' : ''}>${bad.map(b => `<p class="ca-err">This breaks your rule “${ruleText(b.r)}”. ${b.why}</p>`).join('')}</div>` : '';

// ---------- while it is written, and when it was not ----------
export const writing = (a, day = false) => `<section class="s1-note pl-writing"><h2>Your ${day ? 'day' : 'week'} plan is being written</h2><div class="pl-line" aria-hidden="true"></div>${small(`Asked today at ${a.at}. It takes five minutes at most. You can leave this screen: it goes on, and the plan waits for you here.`)}</section>`;
const WHY = {
  rule: n => { const r = S.rules.find(x => x.id === n.rule); return [`The plan kept breaking your rule “${ruleText(r)}”.`, 'It was written once and written again three times. Each one broke the rule, so none is shown.']; },
  part: () => ['The plan was not complete.', 'It was written once and written again three times. A day was missing, a goal or habit was not active, or a session had a time that is not possible.'],
  silent: () => ['The AI did not answer.', 'Nothing was written.'],
  slow: () => ['The AI took too long.', 'TopEnd waits 60 seconds for one answer and five minutes for the whole plan.'],
  restart: () => ['The service restarted while the plan was being written.', 'What was written until then is gone.'],
};
export function noPlan(n) {
  const [why, more] = WHY[n.why](n), keep = n.kind === 'day' ? S.week && 'Your week plan stays as it is.' : S.week && 'Your confirmed plan stays as it is.';
  return `<section class="s1-note" role="status"><h2>No ${n.kind === 'day' ? 'day' : 'week'} plan was written</h2><p>${why}</p>${small([more, keep].filter(Boolean).join(' '))}<div class="te-row">${btn('Try again', n.kind === 'day' ? 'day-go' : 'ask-go', BOTH, {of: n.of || 'week'})}${n.why === 'rule' ? btn('Open plan rules', 'go', SMALL, {to: 'rules'}) : ''}</div></section>`;
}
export const noAim = what => note(`${what} needs ${S.hidden.length ? 'another' : 'a'} goal or habit`, S.hidden.length
  ? `Your goals and habits are measured by a medication, a supplement or a routine: ${S.hidden.map(esc).join(', ')}. Those are never sent to the AI, so a plan cannot be made for them. Make one that is measured by something else, then ask for a plan.`
  : 'Each session says what it is for. Make one first, then ask for a plan.', btn('New goal', 'other', BOTH) + btn('New habit', 'other', SMALL));
export const OFFLINE = 'Plans need a connection. Nothing of a plan is kept on this device.';

// ---------- a session's form, the same for the week and the day ----------
// One change is on the screen at a time. Another one that is not confirmed yet is kept, and its screen brings it back.
export function openEdit(of, make) {
  if (S.edit?.of === of) return;
  if (!S.open[of] && !make) return;
  if (S.edit) S.open[S.edit.of] = S.edit;
  S.edit = S.open[of] || make(); delete S.open[of];
}
export const closeEdit = (...of) => of.forEach(o => { if (S.edit?.of === o) S.edit = null; delete S.open[o]; });
export const changing = of => S.edit?.of === of || !!S.open[of];
export const editDays = () => S.edit.days || (S.edit.of === 'prop' ? S.prop.days : S.day.days);
// The AI's reason does not stand under what the owner changed.
const touch = () => { S.edit.touched = true; if (S.edit.of === 'day' && !S.edit.days) S.day.touched = true; };
// A plan is checked with the confirmed days around it (R171). A new week plan is new on all its days but for what already started; a day plan and a change count against what was confirmed.
export function check(of = S.edit?.of || S.id, days = null) {
  const own = days || (S.edit?.of === of ? editDays() : of === 'prop' ? S.prop.days : of === 'day' ? S.day.days : S[of].days), sure = confirmed(), was = {};
  for (const d of Object.keys(own)) { const l = of === 'prop' ? own[d].filter(s => s.stays) : sure[d]; if (of === 'prop' ? l.length : l) was[d] = l; }
  return broken(own, S.rules, sure, was);
}
const read = () => ({kind: $('#ses-kind').value.trim(), time: $('#ses-time').value, min: $('#ses-min').value, effort: $('[name="ses-effort"]:checked').value, aim: $('#ses-aim').value});
function withForm(called) {
  const {day, id} = S.F, v = {...S.F.v, ...(called && {kind: called}), min: +S.F.v.min || 0}, days = copy(editDays()), l = days[day];
  const i = l.findIndex(s => s.id === id), one = {...(l[i] || {id: `n${Date.now()}`}), ...v};
  if (i < 0) l.push(one); else l[i] = one;
  l.sort((a, b) => a.time.localeCompare(b.time));
  return {days, one};
}
const ready = v => v.kind && v.time && +v.min > 0;
const live = () => ready(S.F.v) ? brokenHtml(check(S.edit.of, withForm('This session').days), false) || small('Keeps every rule the app checks.') : small('The app checks your rules once kind, start and minutes are filled in.');
function sessionForm() {
  const {v, errs: e = {}, day, id} = S.F, opts = Object.entries(S.aims).map(([k, a]) => `<option value="${k}"${k === v.aim ? ' selected' : ''}>${a.kind}: ${esc(a.name)}</option>`).join('');
  openDialog(id ? 'Change the session' : 'Add a session', `<p class="te-small te-soft">${fullDay(day)}</p><form class="go-form pl-form" data-form="session" novalidate>${field('ses-kind', 'Kind', text('ses-kind', v.kind, e.kind, ' maxlength="40" autocomplete="off"'), 'For example Run, Intervals or Strength, upper body.', e.kind)}
<div class="pl-pair">${field('ses-time', 'Start', text('ses-time', v.time, e.time, ' type="time"', false), '', e.time)}${field('ses-min', 'Minutes', text('ses-min', v.min, e.min, ' inputmode="numeric" maxlength="3"', false), '', e.min)}</div>
${seg('ses-effort', 'Effort', [['easy', 'Easy'], ['hard', 'Hard']], v.effort)}${field('ses-aim', 'For', `<select class="te-input" id="ses-aim"${e.aim ? ' aria-invalid="true" aria-describedby="ses-aim-e"' : ''}>${S.aims[v.aim] ? '' : '<option value="" selected>Choose a goal or a habit</option>'}${opts}</select>`, '', e.aim)}
<div id="ses-rules" role="status">${told = live()}</div><div class="te-row"><button class="te-btn te-btn--primary" type="submit" id="ses-save">${id ? 'Change' : 'Add'}</button>${btn('Cancel', 'close')}</div></form>`);
}
// Said once, not again on every key.
let told = '';
const look = () => { S.F.v = read(); const html = live(); if (html !== told) $('#ses-rules').innerHTML = told = html; };
for (const id of ['ses-kind', 'ses-time', 'ses-min']) INPUT[id] = look;
CHANGE['ses-effort'] = CHANGE['ses-aim'] = look;
FORM.session = () => {
  const v = S.F.v = read(), e = {}, min = +v.min;
  if (!v.kind) e.kind = 'Name the kind of training.';
  if (!v.time) e.time = 'Set a start.'; else if (S.F.day === TODAY && v.time < clock() && S.F.v.time !== S.F.had) e.time = `It is ${clock()} already. Choose a later start.`;
  if (!Number.isInteger(min) || min < 5 || min > 600) e.min = 'From 5 to 600.';
  if (!v.aim) e.aim = 'Choose what it is for.';
  if (Object.keys(e).length) { S.F.errs = e; sessionForm(); return; }
  const {days, one} = withForm();
  one.by = `${S.F.id ? 'Changed' : 'Added'} by you today at ${clock()}`;
  if (S.F.id) one.why = '';
  editDays()[S.F.day] = days[S.F.day];
  touch();
  shut(); render();
  const bad = check();
  say(bad.length ? `Changed. This breaks your rule ${ruleText(bad[0].r)}.` : 'Changed. It keeps every rule the app checks.');
};
Object.assign(ACT, {
  ses: b => {
    const {day, id} = b.dataset, s = editDays()[day].find(x => x.id === id);
    S.F = {day, id, had: s?.time, v: s ? {kind: s.kind, time: s.time, min: String(s.min), effort: s.effort, aim: S.aims[s.aim] ? s.aim : ''} : {kind: '', time: '', min: '', effort: 'easy', aim: Object.keys(S.aims)[0]}, errs: {}};
    sessionForm();
  },
  'ses-drop': b => {
    const {day, id} = b.dataset, days = editDays(), s = days[day].find(x => x.id === id);
    days[day] = days[day].filter(x => x.id !== id); touch();
    render(); $(`[data-act="ses"][data-day="${day}"][data-id=""]`)?.focus({preventScroll: true});
    toast('Removed', `${esc(s.kind)}, ${fullDay(day)}. Nothing is saved until you confirm.`);
  },
});
// An earlier override stays named for as long as the plan still breaks that rule.
export const overridden = (bad, old = [], days = {}) => [...old.filter(o => !bad.some(b => b.r.id === o.id) && (!Object.keys(days).length || broken(days, S.rules, confirmed()).some(b => b.r.id === o.id))), ...bad.map(b => ({id: b.r.id, at: now()}))];
