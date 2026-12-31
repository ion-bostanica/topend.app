import * as pending from './pending.js';
import {btn, dialogs, esc, keptWhere} from './log.js';
import {kindOf} from './sleep.js';

const PRIME = ' te-btn--primary';
const FIRST_DAY = '1900-01-01', LAST_DAY = '9999-12-31';
const AWAY = 'TopEnd can’t reach its server.';
const GROUPS = ['Body', 'Food per day', 'Sleep', 'Recovery', 'Training', 'Plans and care', 'My own'];
const HOW = [['sessions', 'Sessions'], ['minutes', 'Minutes'], ['km', 'Distance'], ['kcal', 'Energy'], ['load', 'Load']];
const SIZE = [['least', 'At least'], ['most', 'At most']], CLOCK = [['most', 'Before'], ['least', 'After']];
// What a habit can ask for over a whole week.
const SUMS = ['training', 'energy', 'protein', 'carbs', 'fat'];
const MONDAYS = 4;
// The fields that hold a time for some measures and a number for others: each keeps what was typed in it.
const TWOFOLD = ['target', 'start', 'amount'];
const REDRAWS = ['m', 'kind', 'how', 'plan', 'type', 'way'];

// The Goals tab: its ctx and root, whether it is online, today and the zone of the owner, its words for goals and habits, and what it does with a saved thing.
let host = null;
// The open form: v what is typed, errs by field, edit the goal or habit to change, choices the kinds and plans to pick from,
// now where a goal on this measure stands, sent the last body that went out without a clear answer,
// due the Monday of a change of the habit that is still to come, base what the form held at first, doubt whether a send got no clear answer,
// kept whether a save failed while the owner was elsewhere, so the form waits for them.
let F = null;
// The open sheet for a number or a session.
let E = null;
// Counts the times everything was dropped: a save that was under way then says nothing.
let drops = 0;
const sheet = dialogs(() => host?.root);

export function connect(given) { host = given; }
export const isOpen = () => !!F;

// ---------- pieces ----------
const small = text => `<p class="te-small te-soft">${text}</p>`;
const row = html => `<div class="te-row">${html}</div>`;
const field = (id, label, input, hint = '', e = '') => `<div class="te-field"><label for="${id}">${esc(label)}</label>${input}${hint ? `<span class="te-small te-soft" id="${id}-h">${hint}</span>` : ''}${e ? `<p class="ca-err" id="${id}-e" role="alert">${e}</p>` : ''}</div>`;
const described = (id, hint, e) => hint || e ? ` aria-describedby="${[hint && `${id}-h`, e && `${id}-e`].filter(Boolean).join(' ')}"${e ? ' aria-invalid="true"' : ''}` : '';
const input = (id, value, extra = '', hint = '', e = '') => `<input class="te-input" id="${id}" value="${esc(value)}" autocomplete="off"${extra}${described(id, hint, e)}>`;
const options = (list, on) => list.map(([value, label]) => `<option value="${esc(value)}"${value === on ? ' selected' : ''}>${esc(label)}</option>`).join('');
const select = (id, html, hint = '', e = '') => `<select class="te-input" id="${id}"${described(id, hint, e)}>${html}</select>`;
const seg = (name, legend, list, on) => `<div class="te-field"><span class="te-legend" id="${name}-l">${legend}</span><div class="te-seg" role="radiogroup" aria-labelledby="${name}-l">${list.map(([v, l]) => `<label><input type="radio" name="${name}" id="${name}-${v}" value="${v}"${v === on ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></div>`;
const foot = (label, busy, cancel) => row(`<button class="te-btn te-btn--primary" type="submit" id="go-save"${busy ? ' aria-disabled="true"' : ''}>${busy ? 'Saving' : label}</button>${btn('Cancel', cancel)}`);
const alarm = (title, text) => `<div class="s1-note" role="alert" id="go-problem"><h2>${title}</h2>${small(text)}</div>`;

function tell(title, text) {
  host.ctx.toast('goals', title, text, true);
  host.ctx.say(`${title}. ${text}`);
}

// ---------- numbers as they are typed ----------
const measureOf = x => host.words.MEASURES[x.measure];
const timed = x => !!(measureOf(x).time || measureOf(x).clock);
// These have no useful decimals, so in "2,310" the comma parts the thousands, as TopEnd writes them.
const isWhole = x => x.measure === 'training' ? ['minutes', 'kcal', 'load'].includes(x.how) : !measureOf(x).dec;

const WHOLE = {parts: /^-?\d{1,3}([.,]\d{3})+$/, marks: /[.,]/g};
// In a number of the owner's own only a comma before exactly three digits parts the thousands; every other one parts the decimals.
const OWN = {parts: /^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/, marks: /,/g};
const ruleOf = x => x.measure === 'typed' ? OWN : isWhole(x) ? WHOLE : null;

function numberIn(text, rule) {
  const typed = String(text).trim().replace('−', '-'), plain = rule?.parts.test(typed) ? typed.replace(rule.marks, '') : typed.replace(',', '.');
  return plain && isFinite(plain) ? +plain : null;
}
// A time is minutes, for a time of day from the measure's own first hour.
function valueIn(x, text) {
  if (!timed(x)) return numberIn(text, ruleOf(x));
  const m = /^(\d\d):(\d\d)/.exec(text);
  return m ? (+m[1] * 60 + +m[2] - (measureOf(x).from || 0) + 1440) % 1440 : null;
}
const typedAs = (x, v) => v == null ? '' : timed(x) ? host.words.val(x, v).padStart(5, '0') : String(v);
const inputKind = x => timed(x) ? ' type="time"' : ` inputmode="${mayBeNegative(x) ? 'text' : 'decimal'}"`;
const mayBeNegative = x => ['energyBalance', 'typed'].includes(x.measure);
function wrongValue(x, v) {
  if (v === null) return timed(x) ? 'Enter a time.' : 'Enter a number.';
  return v < 0 && !mayBeNegative(x) ? 'Enter 0 or more.' : '';
}
const inUnit = u => !u ? '' : ` in ${{'of 100': 'points of 100', 'a minute': 'beats a minute'}[u] || u}`;

// ---------- what the form is about ----------
const kinds = () => [...(F.choices?.kinds || []).map(k => [k, kindOf(k)]), ['any', 'Any training']];
const plans = () => (F.choices?.plans || []).filter(p => !p.ended).map(p => [p.id, p.name]);
const kindNow = () => F.v.kind || kinds()[0][0];
const planNow = () => plans().find(([id]) => id === F.v.plan) || plans()[0] || null;

// The goal or habit as the form has it so far, in the shape in which the service answers one.
function subject() {
  const {v, edit} = F, {m} = v;
  if (edit) return edit;
  const plan = m === 'plan' ? planNow() : null;
  return {measure: m, kind: m === 'training' ? kindNow() : null, how: m === 'training' ? v.how : null, plan: plan?.[0] || null, planName: plan?.[1] || null, unit: m === 'typed' ? v.unit.trim() || null : null};
}
const slot = id => TWOFOLD.includes(id) && timed(subject()) ? `${id}Time` : id;
const typed = id => F.v[slot(id)] || '';
const valueOf = id => valueIn(subject(), typed(id));

// ---------- the start of a goal's line ----------
// The query for where it stands, with the day it is asked for; '' where the owner's own number has none, null while the choices are not read.
function startKey() {
  const x = subject();
  if (x.measure === 'typed') return '';
  if (!F.edit && (x.measure === 'plan' ? !x.plan : x.measure === 'training' && F.choosing && !F.v.kind)) return null;
  return `${host.today} ${new URLSearchParams(Object.entries({measure: x.measure, kind: x.kind, how: x.how, plan: x.plan}).filter(([, value]) => value))}`;
}
const startKnown = () => F.now.value !== null;
const startAsked = () => F.now.state === 'read' && !startKnown();
const startValue = () => startKnown() ? F.now.value : valueOf('start');

// again: asked once more after a failure; the field for it stays until there is an answer.
function askStart({again = false} = {}) {
  const f = F, key = startKey(), failed = f.now.key === key && f.now.state === 'failed';
  if (f.now.key === key && !(failed && again)) return f.now.asking;
  const now = f.now = {key, value: null, state: 'read', asking: null};
  // Without an entry yet, the number the owner gave last is the start of the line.
  if (key === '') now.value = f.edit ? f.edit.result?.now ?? f.edit.start : null;
  else if (key === null) now.state = 'waiting';
  else {
    now.state = failed ? 'failed' : 'asking';
    now.asking = readStart(f, now);
  }
  return now.asking;
}

async function readStart(f, now) {
  let answer = null;
  try {
    const res = await host.ctx.api(`/api/goals/now?${now.key.slice(now.key.indexOf(' ') + 1)}`);
    if (res.ok) answer = await res.json();
  } catch (e) {
    if (e instanceof host.ctx.SignedOut) return;
  }
  if (F !== f || f.now !== now) return;
  Object.assign(now, {value: answer?.now ?? null, state: answer ? 'read' : 'failed'});
  const el = host.root?.querySelector('[data-start]');
  if (!el || f.busy) return;
  const inside = el.contains(document.activeElement);
  if (!startKnown() && inside) return;
  el.outerHTML = startHtml();
  if (inside) host.root.querySelector('#go-save').focus({preventScroll: true});
}

function labels() {
  const {v, edit} = F, x = subject(), u = inUnit(host.words.unitOf(x)), per = measureOf(x).per ? ` ${measureOf(x).per}` : '';
  return {target: `${(edit?.type || v.type) === 'keep' ? 'Number' : 'Number to reach'}${u}${per}`, give: `Give or take${timed(x) ? ', in minutes' : u && `,${u}`}`, start: `Where it stands now${u && `,${u}`}`};
}

function startHtml() {
  const {errs, edit, now} = F, x = subject(), {full, typedFull} = host.words;
  if (startKnown()) {
    const at = (x.measure === 'typed' ? typedFull : full)(x, now.value), per = measureOf(x).per ? ` ${measureOf(x).per}` : '';
    const text = edit ? `${edit.result?.status === 'early' ? `It stands at ${at} now. The new line starts today.` : `The new line starts today at ${at}, where it stands now.`} The earlier version stays in view.` : `It starts today at ${at}${per}, the average of the last ${x.measure === 'training' ? '4 weeks' : '14 days'}.`;
    return small(esc(text)).replace('<p', '<p data-start');
  }
  if (!startAsked() && now.state !== 'failed') return '<p data-start hidden></p>';
  return field('start', labels().start, input('start', typed('start'), inputKind(x), '', errs.start), '', errs.start).replace('<div', '<div data-start');
}

// ---------- the choices: kinds of training, plans and routines ----------
function choose() {
  const f = F;
  if (f.edit || f.choices) return null;
  f.choosing ||= (async () => {
    let answer = null;
    try {
      const res = await host.ctx.api('/api/goals/choices');
      if (res.ok) answer = await res.json();
    } catch (e) {
      if (e instanceof host.ctx.SignedOut) return;
    }
    f.choosing = null;
    if (F !== f) return;
    f.choices = answer;
    if (f.busy || !['training', 'plan'].includes(f.v.m)) return;
    delete f.errs.plan;
    host.redraw();
  })();
  return f.choosing;
}

// What the form needs from the service; asked again only where there was no answer.
export async function read() {
  if (!F) return;
  choose();
  if (F.kind === 'goal') askStart({again: true});
}

// ---------- the forms ----------
function measuresHtml(on, forHabit) {
  const list = Object.entries(host.words.MEASURES);
  return (forHabit ? options([['tick', 'I tick it myself']], on) : '') + GROUPS.map(group => {
    const own = list.filter(([k, m]) => m.group === group && !(forHabit && k === 'typed'));
    return own.length ? `<optgroup label="${group}">${options(own.map(([k, m]) => [k, m.name]), on)}</optgroup>` : '';
  }).join('');
}

function moreHtml() {
  const {v, errs} = F;
  if (v.m === 'training') return `<div class="set2">${field('kind', 'Kind', select('kind', options(kinds(), kindNow()), '', errs.kind), '', errs.kind)}${field('how', 'Counted in', select('how', options(HOW, v.how), '', errs.how), '', errs.how)}</div>`;
  if (v.m !== 'plan') return '';
  const list = plans();
  return field('plan', 'Plan or routine', select('plan', list.length ? options(list, planNow()[0]) : options([['', F.choosing ? 'Loading' : F.choices ? 'None yet' : 'Could not load']], ''), '', errs.plan), '', errs.plan);
}

const PROBLEM = {
  away: () => `${AWAY} Your entries stay here.`,
  gone: word => `This ${word} was removed on another device.`,
  ended: word => `This ${word} has ended, so it can’t be changed.`,
  noZone: () => 'TopEnd has no body data or targets of yours. Set them up first. Your entries stay here.',
  refused: () => 'TopEnd did not accept it. Your entries stay here.',
};
const problemHtml = () => F.problem ? alarm('Could not save', PROBLEM[F.problem](F.kind)) : '';

function goalHtml() {
  const {v, errs, edit, busy} = F, x = subject(), type = edit?.type || v.type, keep = type === 'keep', name = labels(), tomorrow = host.words.shift(host.today, 1);
  const own = v.m === 'typed' ? `<div class="set2">${field('own', 'Its name', input('own', v.own, ' maxlength="60"', '', errs.own), '', errs.own)}${field('unit', 'Unit', input('unit', v.unit, ' maxlength="20"', '', errs.unit), '', errs.unit)}</div>` : '';
  const what = edit ? '' : field('m', 'What to measure', select('m', measuresHtml(v.m), '', errs.m), '', errs.m) + moreHtml() + own + seg('type', 'What you want', [['reach', 'Reach a number'], ['keep', 'Keep a number']], type);
  const target = field('target', name.target, input('target', typed('target'), inputKind(x), '', errs.target), '', errs.target);
  return `${problemHtml()}${what}${keep ? `<div class="set2">${target}${field('give', name.give, input('give', v.give, ' inputmode="decimal"', '', errs.give), '', errs.give)}</div>` : target}
${field('end', keep ? 'Until' : 'By', input('end', v.end, ` type="date" min="${tomorrow}" max="${LAST_DAY}"`, '', errs.end), '', errs.end)}${startHtml()}
${small(keep ? 'TopEnd compares the average of the last 14 days with your number.' : 'TopEnd draws a straight line from the start to your number and compares the average of the last days with it.')}${foot(edit ? 'Save the change' : 'Add the goal', busy, 'form-cancel')}`;
}

// The habit as the form has it, or null while its number or its words are missing.
function habitSoFar() {
  const {v} = F, x = subject(), hand = x.measure === 'tick', whole = overWeek(), amount = hand || x.measure === 'plan' ? null : valueOf('amount');
  if (hand ? !v.handText.trim() : x.measure === 'plan' ? !(x.planName || F.edit) : wrongValue(x, amount)) return null;
  return {...x, text: hand ? v.handText.trim() : null, way: whole ? 'week' : 'days', op: hand || x.measure === 'plan' ? null : whole ? 'least' : v.op, amount, days: whole ? null : v.days};
}
const overWeek = () => SUMS.includes(subject().measure) && F.v.way === 'week';
const said = () => { const h = habitSoFar(); return h ? host.words.sentence(h) : ''; };
const mondays = () => Array.from({length: MONDAYS}, (_, i) => host.words.shift(host.words.monday(host.today), 7 * (i + 1)));

function habitHtml() {
  const {v, errs, edit, busy} = F, x = subject(), hand = x.measure === 'tick', whole = overWeek(), words = said(), {longDay, unitOf} = host.words;
  const checked = hand ? 'Everything else in this list TopEnd checks from what is saved.' : `TopEnd checks it from your ${measureOf(x).src}. You tick nothing.`;
  const what = edit ? '' : field('m', 'How it is checked', select('m', measuresHtml(v.m, true), checked, errs.m), checked, errs.m);
  const about = hand ? field('handText', 'What you want to do', input('handText', v.handText, ' maxlength="80"', '', errs.handText), '', errs.handText) : edit ? '' : moreHtml();
  const added = x.measure === 'training' ? small(['sessions', 'minutes'].includes(x.how) ? 'You can add a session the watch did not record.' : 'Sessions you add by hand have minutes only, so they can’t count here.') : '';
  const counted = SUMS.includes(x.measure) ? seg('way', 'Counted', [['days', 'On single days'], ['week', 'Over the week']], v.way) : '';
  const label = timed(x) ? 'Time' : x.how === 'sessions' ? 'How many sessions' : `Number${inUnit(unitOf(x))}`;
  const amount = hand || x.measure === 'plan' ? '' : `<div class="set2">${field('op', 'It has to be', select('op', options(whole ? SIZE.slice(0, 1) : measureOf(x).clock ? CLOCK : SIZE, whole ? 'least' : v.op), '', errs.op), '', errs.op)}${field('amount', label, input('amount', typed('amount'), inputKind(x), '', errs.amount), '', errs.amount)}</div>`;
  const days = whole ? '' : `<div class="te-field"><span class="te-legend" id="days-l">Days a week</span><div class="ca-pick" role="radiogroup" aria-labelledby="days-l">${[1, 2, 3, 4, 5, 6, 7].map(k => `<label><input type="radio" name="days" id="days-${k}" value="${k}"${v.days === k ? ' checked' : ''}><span>${k}</span></label>`).join('')}</div></div>`;
  const earlier = 'The weeks before it keep the earlier condition.', from = edit ? field('fromM', 'From Monday', select('fromM', options(mondays().map(d => [d, longDay(d)]), v.fromM), earlier, errs.fromM), earlier, errs.fromM) : '';
  return `${problemHtml()}${what}
${about}${added}${counted}${amount}
${days}
${from}
<p class="go-say" aria-live="polite"${words ? '' : ' hidden'}>${esc(words)}</p>${edit ? '' : small('A week runs from Monday to Sunday. This first week can be kept, but not missed. Weeks before it do not count.')}${foot(edit ? 'Save the change' : 'Add the habit', busy, 'form-cancel')}`;
}

export function html() {
  if (F.kind === 'goal') askStart();
  const {kind, edit} = F, {head, nameOf, textOf} = host.words;
  const title = edit ? `Change: ${esc((kind === 'goal' ? nameOf : textOf)(edit))}` : `New ${kind}`;
  return head(title, '', true) + `<form class="go-form" id="go-form" novalidate>${kind === 'goal' ? goalHtml() : habitHtml()}</form>`;
}

// Nothing can be changed while it is being saved; the button keeps the focus.
export function drawn(root) {
  if (F?.busy) for (const el of root.querySelectorAll('.go-form .te-field')) el.inert = true;
}

function start(kind, edit, v) {
  F = {kind, edit, v, errs: {}, busy: false, problem: '', now: {key: undefined, value: null, state: 'waiting', asking: null}, choices: null, choosing: null, newId: pending.newId(), versionId: '', sent: '', due: '', base: '', doubt: false, kept: false};
}
const NEW = {kind: '', plan: '', how: 'sessions'};
export function newGoal() { start('goal', null, {...NEW, m: 'weight', type: 'reach', target: '', end: '', give: '', own: '', unit: ''}); }
export function changeGoal(g) {
  start('goal', g, {m: '', end: g.end, give: g.type === 'keep' ? String(g.result?.margin ?? '') : ''});
  F.v[slot('target')] = typedAs(g, g.target);
  F.base = held();
}
export function newHabit() { start('habit', null, {...NEW, m: 'protein', op: 'least', way: 'days', days: 5, amount: '', handText: ''}); }
// next: a change that is still to come; the new one takes its place, so the form starts from it and its Monday.
export function changeHabit(h, next) {
  const now = {...h, ...next};
  start('habit', h, {m: '', op: now.op || 'least', way: now.way, days: now.days || 3, handText: h.text || '', fromM: ''});
  F.due = next?.from || '';
  F.v.fromM = mondays().find(d => d === next?.from) || mondays()[0];
  F.v[slot('amount')] = typedAs(h, now.amount);
  F.base = JSON.stringify([habitChange(), F.due]);
}

// The form goes, with everything typed in it.
export function close() { F = null; }
// The owner is on another screen. The form stays while it is being saved, and after a save that failed there.
export function leave() { if (!F?.busy && !F?.kept) F = null; }
// Where the form is that leave() would keep, as go() takes it; null without one.
export const waiting = () => F?.busy || F?.kept ? [`${F.kind}-form`, F.edit?.id || null] : null;

// The sign-in ended: the form and the sheets go, and so does what was typed in them.
export function drop() {
  drops++;
  F = E = null;
  sheet.close({restore: false});
}

// What was read before an erase or an undo counts no more; an open form keeps its entries.
export function forget() {
  E = null;
  sheet.close({restore: false});
  if (F) Object.assign(F, {choices: null, choosing: null, now: {key: undefined, value: null, state: 'waiting', asking: null}});
}

// ---------- typing ----------
// Typing changes the words that depend on it in place; only a choice that changes the fields draws the form again.
function sayAgain() {
  const el = host.root.querySelector('.go-say'), words = said();
  if (el) Object.assign(el, {textContent: words, hidden: !words});
}

export function onInput({target: el}) {
  if (!F || !el.matches('input:not([type="radio"])') || !el.closest('.go-form')) return;
  F.v[slot(el.id)] = el.value;
  if (el.id === 'amount' || el.id === 'handText') sayAgain();
  if (el.id === 'unit') for (const [id, words] of Object.entries(labels())) { const label = host.root.querySelector(`label[for="${id}"]`); if (label) label.textContent = words; }
}

export function onChange({target: el}) {
  if (!F || !el.closest('.go-form')) return;
  const id = el.type === 'radio' ? el.name : el.id;
  if (id === 'days') F.v.days = +el.value;
  else if (el.type === 'radio' || el.matches('select')) {
    const clock = () => !!measureOf(subject()).clock, was = clock();
    F.v[id] = el.value;
    if (id === 'm' && F.kind === 'habit' && clock() !== was) F.v.op = clock() ? 'most' : 'least';
  } else return;
  if (!REDRAWS.includes(id)) { if (F.kind === 'habit') sayAgain(); return; }
  F.errs = {};
  host.redraw();
}

// ---------- the checks ----------
const NO = {
  own: 'Give it a name.', unit: 'Enter a unit of at most 20 characters.', same: 'That is where it stands now. Pick another number, or keep this one.', give: 'Enter more than 0.', noEnd: 'Pick a day.', end: 'Pick a day after today.',
  start: 'Enter where it stands now.', handText: 'Write what you want to do.', noPlan: 'Add a plan or routine under Plans and care first.', plansAway: 'Your plans have not loaded. Try again.', pick: 'Pick another one.', fromM: 'Pick another Monday.',
};
const known = errs => Object.fromEntries(Object.entries(errs).filter(([, text]) => text));

function goalErrors() {
  const {v, edit} = F, x = subject(), target = valueOf('target'), type = edit?.type || v.type, now = F.now.value, shown = now !== null && (x.measure === 'typed' ? now : +now.toFixed(host.words.decimals(x)));
  const same = type === 'reach' && target !== null && target !== edit?.target && (startKnown() ? target === now || target === shown : target === valueOf('start'));
  return known({
    own: v.m === 'typed' && !v.own.trim() && NO.own,
    plan: planError(),
    target: wrongValue(x, target) || (same && NO.same),
    give: type === 'keep' && !(numberIn(v.give, ruleOf(x)) > 0) && NO.give,
    end: !v.end || v.end > LAST_DAY ? NO.noEnd : v.end <= host.today && NO.end,
    start: (startAsked() || F.now.state === 'failed') && (valueOf('start') === null ? NO.start : wrongValue(x, valueOf('start'))),
  });
}
const planError = () => !F.edit && F.v.m === 'plan' && !planNow() && (F.choices ? NO.noPlan : NO.plansAway);

function habitErrors() {
  const {v} = F, x = subject(), hand = x.measure === 'tick', amount = valueOf('amount');
  return known({
    handText: hand && !v.handText.trim() && NO.handText,
    plan: planError(),
    amount: !hand && x.measure !== 'plan' && (wrongValue(x, amount) || (overWeek() && !(amount > 0) && NO.give)),
  });
}

// The service names the field it refuses; each is shown at the field it came from.
const FIELD = {name: 'own', unit: 'unit', target: 'target', end: 'end', margin: 'give', start: 'start', text: 'handText', amount: 'amount', from: 'fromM', op: 'op', measure: 'm', kind: 'kind', how: 'how', plan: 'plan'};
function refusedAt(code) {
  const id = FIELD[code];
  if (!id || !host.root?.querySelector(`#${id}`)) return null;
  const x = subject(), text = {target: NO.same, amount: timed(x) ? 'Enter another time.' : 'Enter another number.'}[id] || NO[id] || NO.pick;
  return {[id]: text};
}

function attention() {
  host.redraw({at: '.go-form [aria-invalid="true"]'});
  host.ctx.say('Some fields need your attention.');
}

// ---------- saving ----------
function goalChange() {
  const {v, edit} = F;
  return {name: edit.name, target: valueOf('target'), end: v.end, margin: edit.type === 'keep' ? numberIn(v.give, ruleOf(edit)) : null};
}
function goalBody() {
  const {v, edit} = F, x = subject(), value = startValue();
  if (edit) return {...goalChange(), start: value};
  return {measure: x.measure, kind: x.kind, how: x.how, plan: x.plan, unit: x.unit, name: v.m === 'typed' ? v.own.trim() : null, type: v.type, start: value, target: valueOf('target'), end: v.end, margin: v.type === 'keep' ? numberIn(v.give, ruleOf(x)) : null};
}
function habitChange() {
  const h = habitSoFar();
  return h && {text: h.text, way: h.way, op: h.op, amount: h.amount, days: h.days};
}
// What a save would change. Another Monday alone changes something only while a change is still to come.
const held = () => JSON.stringify(F.kind === 'goal' ? goalChange() : [habitChange(), F.due && F.v.fromM]);
function habitBody() {
  const x = subject();
  return F.edit ? {...habitChange(), from: F.v.fromM} : {measure: x.measure, kind: x.kind, how: x.how, plan: x.plan, ...habitChange()};
}

const post = (path, body) => host.ctx.api(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
const pathOf = (kind, id) => `/api/${kind}s/${encodeURIComponent(id)}`;

// The same entries go out under the same ids, so a repeat saves nothing twice. A new one that was changed after
// a send without an answer may be saved already: that one is taken back first.
async function send(f, body) {
  const key = JSON.stringify(body);
  if (f.sent !== key) {
    if (f.sent && !f.edit) {
      const res = await host.ctx.api(`${pathOf(f.kind, f.newId)}?versionId=${pending.newId()}`, {method: 'DELETE'});
      if (!res.ok) return res;
      f.newId = pending.newId();
    }
    Object.assign(f, {versionId: pending.newId(), sent: key});
  }
  return f.edit ? post(`${pathOf(f.kind, f.edit.id)}/versions`, {versionId: f.versionId, version: body}) : post(`/api/${f.kind}s`, {id: f.newId, versionId: f.versionId, version: body});
}
const codeOf = async res => res?.status === 409 ? 'noZone' : res?.status === 422 ? (await res.json().catch(() => null))?.code || 'refused' : '';

function done(f, title, text) {
  const here = F === f && host.shown;
  if (F === f) F = null;
  if (here) host.ctx.go(f.edit ? f.kind : 'goals', f.edit?.id || null); else host.changed();
  tell(title, text);
}

// A save that failed after the owner went elsewhere is told where they are; the form waits for them under Goals.
function toldAway(f, text) {
  if (F === f && host.shown) return false;
  f.kept = true;
  tell('Not saved', F === f ? `${text} What you typed is still there under Goals.` : text);
  return true;
}

export async function save() {
  const f = F, at = drops, check = f?.kind === 'goal' ? goalErrors : habitErrors;
  if (!f || f.busy) return;
  // What the form shows is what is saved, also when the choices arrive meanwhile.
  if (f.v.m === 'training') f.v.kind = kindNow();
  if (f.v.m === 'plan') f.v.plan = planNow()?.[0] || '';
  Object.assign(f, {problem: '', errs: check()});
  if (Object.keys(f.errs).length) { read(); attention(); return; }
  if (f.edit && !f.doubt && held() === f.base) { done(f, 'Nothing changed', `The ${f.kind} stays as it is.`); return; }
  Object.assign(f, {busy: true, kept: false});
  host.ctx.toast('goals');
  host.redraw();
  host.ctx.say('Saving');
  if (f.kind === 'goal') await askStart();
  if (F !== f) return;
  f.errs = check();
  if (Object.keys(f.errs).length) { f.busy = false; if (!toldAway(f, 'Some fields need your attention.')) attention(); return; }
  const body = f.kind === 'goal' ? goalBody() : habitBody();
  let res = null;
  try {
    res = await send(f, body);
  } catch (e) {
    if (e instanceof host.ctx.SignedOut) return;
  }
  if (at !== drops) return;
  if (res?.ok) {
    host.saved(f.edit && `${f.kind} ${f.edit.id}`);
    if (f.kind === 'goal') done(f, ...f.edit ? ['Goal changed', 'The new line starts today.'] : ['Goal added', 'It has a status once there is enough data.']);
    else done(f, ...f.edit ? ['Habit changed', `It applies from ${host.words.longDay(body.from)}.`] : ['Habit added', 'It counts from today.']);
    return;
  }
  const code = await codeOf(res);
  if (at !== drops) return;
  f.busy = false;
  // After a send without a clear answer the service may hold it, so the old values are a change too.
  if (code) f.sent = ''; else f.doubt = true;
  const wrong = F === f && refusedAt(code);
  if (wrong) f.errs = wrong; else f.problem = !code ? 'away' : PROBLEM[code] ? code : 'refused';
  if (toldAway(f, code ? `The ${f.kind} was not accepted.` : `${AWAY} The ${f.kind} was not saved.`)) return;
  if (wrong) { attention(); return; }
  host.redraw();
  host.root.querySelector('#go-problem')?.scrollIntoView({block: 'nearest'});
}

export function cancel() {
  const {kind, edit} = F;
  F = null;
  host.ctx.go(edit ? kind : 'goals', edit?.id || null);
}

// ---------- the sheets for a number and a session ----------
const dayError = date => !date || date < FIRST_DAY ? 'Pick a day.' : date > host.today ? 'That day is still ahead.' : '';
const dayField = (id, e) => field(id, 'Day', input(id, E.v.date, ` type="date" min="${FIRST_DAY}" max="${host.today}"`, '', e), '', e);

function sessionHint() {
  const {longDay} = host.words, there = E.sessions.find(s => s.date === E.v.date);
  return there ? `${longDay(there.date)} has a session${there.minutes == null ? '' : ` of ${there.minutes} min`} already. This one counts beside it.` : 'It counts for this habit only. Your calorie target stays as it is.';
}
const ENTRY = {
  number: {
    title: () => `Log a number: ${host.words.nameOf(E.of)}`, value: 'num', date: 'nu-date',
    fields: () => field('num', `Value${inUnit(E.of.unit)}`, input('num', E.v.value, inputKind(E.of), '', E.errs.value), '', E.errs.value) + dayField('nu-date', E.errs.date) + foot('Save', E.busy, 'close'),
    read: text => numberIn(text, OWN), error: v => v === null && 'Enter a number.', state: value => ({value}),
    done: (g, {value}, date) => ['Saved', `${host.words.typedFull(g, value)}, ${host.words.when(date)}.`],
  },
  session: {
    title: () => `Add a session: ${host.words.textOf(E.of)}`, value: 'min', date: 'se-date',
    fields: () => dayField('se-date', E.errs.date) + field('min', 'Minutes', input('min', E.v.value, ' inputmode="numeric"', true, E.errs.value), esc(sessionHint()), E.errs.value) + foot('Add', E.busy, 'close'),
    read: text => numberIn(text, WHOLE), error: v => (v === null || v < 1 || v > 600) && 'Enter 1 to 600 minutes.', state: v => ({minutes: Math.round(v)}),
    done: h => ['Session added', host.weekOf(h.id) || 'It counts for this habit.'],
  },
};
const entryHtml = () => `<form class="te-stack" id="en-form" novalidate>${ENTRY[E.kind].fields()}</form>`;

function drawEntry(focus) {
  const form = sheet.el?.querySelector('#en-form');
  if (!form) return;
  form.outerHTML = entryHtml();
  sheet.el.querySelector(focus).focus();
}

function openEntry(kind, of, sessions = []) {
  E = {kind, of, sessions, v: {value: '', date: host.today}, errs: {}, busy: false};
  const mine = E, how = ENTRY[kind], box = sheet.open(esc(how.title()), entryHtml());
  const keep = ({target: el}) => {
    if (E !== mine) return;
    if (el.id === how.value) E.v.value = el.value;
    if (el.id !== how.date) return;
    E.v.date = el.value;
    const hint = kind === 'session' && box.querySelector('#min-h');
    if (hint) hint.textContent = sessionHint();
  };
  box.addEventListener('input', keep);
  box.addEventListener('change', keep);
  box.addEventListener('submit', e => { e.preventDefault(); saveEntry(); });
  box.addEventListener('close', () => { if (E === mine) E = null; });
  box.querySelector(`#${how.value}`).focus();
}
export const logNumber = g => openEntry('number', g);
export const addSession = (h, sessions) => openEntry('session', h, sessions);

// A kept entry says so; one the service refused stays in the list with its reason.
function tellLeft(left) {
  if (left.refused) tell('Not saved', host.words.refusalOf(left));
  else tell('Kept on this device', left.unstored ? keptWhere([left]) : 'It counts once it is sent.');
}

async function saveEntry() {
  const e = E, at = drops;
  if (!e || e.busy) return;
  const {kind, of, v: {value, date}} = e, how = ENTRY[kind], x = how.read(value);
  e.errs = known({value: how.error(x), date: dayError(date)});
  if (Object.keys(e.errs).length) { drawEntry('[aria-invalid="true"]'); return; }
  e.busy = true;
  drawEntry('#go-save');
  const state = how.state(x), name = kind === 'number' ? host.words.nameOf(of) : host.words.textOf(of);
  const left = await host.put({kind, about: `${kind} ${pending.newId()}`, state, detail: {of: of.id, name, unit: of.unit || null, day: date}}, null);
  if (at !== drops) return;
  if (E === e) sheet.close();
  await host.changed();
  if (at !== drops) return;
  if (left) tellLeft(left); else tell(...how.done(of, state, date));
}

// ---------- the entries of a typed number ----------
export function allNumbers(g, numbers) {
  const {typedFull, longDay} = host.words;
  const rows = numbers.map(x => `<li><span><b>${esc(typedFull(g, x.value))}</b><small>${longDay(x.date)}</small></span><button class="te-link" type="button" data-act="number-drop" data-id="${esc(x.id)}" aria-label="Remove the entry of ${longDay(x.date)}">Remove</button></li>`).join('');
  const box = sheet.open(`All entries: ${esc(host.words.nameOf(g))}`, rows ? `<ul class="go-rows">${rows}</ul>` : small('No entry yet.'));
  let busy = false;
  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-act="number-drop"]'), x = b && numbers.find(y => y.id === b.dataset.id), at = drops;
    if (!x || busy) return;
    busy = true;
    const left = await host.put({kind: 'number', about: `number ${x.id}`, state: null, detail: {of: g.id, about: x.id, name: host.words.nameOf(g), unit: g.unit || null, day: x.date}}, {value: x.value});
    if (at !== drops) return;
    if (sheet.el === box) sheet.close();
    await host.changed();
    if (at !== drops) return;
    if (left) tellLeft(left); else tell('Entry removed', `${longDay(x.date)}.`);
  });
}

// ---------- finish, stop, remove ----------
const ENDS = {finished: 'Finished', stopped: 'Stopped'};

// what: {kind, id, name}. ids: one per answer, so a repeat after a lost answer does nothing twice.
export function askEnd(what, ids = {}, problem = '') {
  const box = sheet.open(`Finish or stop “${esc(what.name)}”?`, `${problem}<p>It moves under Ended and is not counted any further.</p>${small('Everything saved for it stays.')}${row(`${btn('Finished', 'end-yes', PRIME, ' data-id="finished"')}${btn('Stopped', 'end-yes', '', ' data-id="stopped"')}${btn('Keep going', 'close')}`)}`);
  answers(box, 'end-yes', reason => {
    ids[reason] ||= pending.newId();
    return [post(`${pathOf(what.kind, what.id)}/end`, {versionId: ids[reason], reason}), [ENDS[reason], `“${what.name}” is under Ended.`]];
  }, what, text => askEnd(what, ids, text));
}

export function askRemove(what, ids = {}, problem = '') {
  const box = sheet.open(`Remove “${esc(what.name)}”?`, `${problem}<p>It goes from every screen.</p>${small('TopEnd keeps it saved, and in your export, until you erase goals and habits in Settings. To keep it in view, finish or stop it instead.')}${row(`${btn('Remove', 'remove-yes', ' te-btn--danger')}${btn('Keep it', 'close', PRIME)}`)}`);
  answers(box, 'remove-yes', () => {
    ids.removal ||= pending.newId();
    return [host.ctx.api(`${pathOf(what.kind, what.id)}?versionId=${ids.removal}`, {method: 'DELETE'}), ['Removed', `“${what.name}” is off every screen.`]];
  }, what, text => askRemove(what, ids, text));
}

function answers(box, act, call, what, again) {
  let busy = false;
  box.addEventListener('click', async click => {
    const b = click.target.closest(`[data-act="${act}"]`), at = drops;
    if (!b || busy) return;
    busy = true;
    b.setAttribute('aria-disabled', 'true');
    const [asked, words] = call(b.dataset.id);
    let res = null;
    try {
      res = await asked;
    } catch (e) {
      if (e instanceof host.ctx.SignedOut) return;
    }
    const code = res?.ok ? '' : await codeOf(res), open = sheet.el === box;
    if (at !== drops) return;
    if (!res?.ok && !['ended', 'gone'].includes(code)) {
      const text = code ? 'TopEnd did not accept it.' : `${AWAY} Try again.`;
      if (open) again(alarm('Could not save', text)); else tell('Not saved', `${what.name}. ${text}`);
      return;
    }
    host.gone(what);
    if (open) {
      sheet.close({restore: false});
      host.ctx.go('goals');
    } else host.changed();
    if (res.ok) tell(...words); else tell('Not saved', code === 'gone' ? `“${what.name}” was removed on another device.` : `“${what.name}” had ended already.`);
  });
}
