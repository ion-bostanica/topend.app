import * as pending from './pending.js';
import * as forms from './goal-forms.js';
import {textOf} from './goals.js';
import {kindOf} from './sleep.js';
import {btn, day as dayIn, deviceZone, esc, fromWall, longDay as longDayIn, plural, toWall} from './log.js';

// What the week plan in Body and the day plan on Today share: what was read of the plans, the calls, and the pieces both are drawn with.
export const PRIME = ' te-btn--primary', SMALL = ' te-btn--small', BOTH = PRIME + SMALL;
const PATH = '/api/planning';
const POLL = 3000;
const LATE = 60000;
const DAY = 86400000;
const FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const OFFLINE = 'Plans need a connection. Nothing of a plan is kept on this device.';
export const AWAY = 'TopEnd can’t reach its server, and plans need a connection.';
export const REFUSED = {away: AWAY, noZone: 'TopEnd has no body data or targets of yours. Set them up first.', refused: 'TopEnd did not accept it.'};

let ctx = null;
let S = fresh();
let pollTimer = 0;
let dayTimer = 0;
// The screens that show plans: open() while one is on screen, changed(was) after what they show has changed.
const hosts = new Set();

// Only in memory (KTD12). all: the answer of the service; rules: the present ones, null while unknown; care: the names of what is never sent, read only when nothing else is there.
// seen: the day of this device when they were read. failed: 'away' without any answer, 'error' for a wrong one. writes: counts what changed here, so an answer asked for before it is asked for again.
// sent: the id an answer of the owner went out under, so a repeat saves nothing twice.
function fresh() {
  return {all: null, seen: '', rules: null, care: [], failed: '', noZone: false, turn: 0, writes: 0, sent: {}};
}

export function use(shellCtx, host) {
  ctx = shellCtx;
  hosts.add(host);
}
export const known = () => S;

// ---------- the calls ----------
const shown = () => [...hosts].some(h => h.open());
const watched = () => document.visibilityState === 'visible' && shown();
const running = () => !!S.all && Object.keys(S.all.running).length > 0;
const face = ({all, rules, care, failed, noZone}) => JSON.stringify([all, rules, care, failed, noZone]);

async function get(path) {
  const res = await ctx.api(path);
  if (!res.ok) throw Object.assign(new Error(`${path} ${res.status}`), {status: res.status});
  return res.json();
}
// What only adds a sentence may be missing.
const orNone = none => e => { if (e instanceof ctx.SignedOut) throw e; return none; };

const careNames = () => get('/api/goals').then(({goals, habits}) => [...goals, ...habits].filter(x => x.measure === 'plan').map(x => textOf({...x, text: x.name || x.text})));

function tell(was) {
  for (const host of hosts) if (host.open()) host.changed(was);
}

// While a plan is written the state is asked for again, for as long as a screen that shows it can be seen.
function plan() {
  clearTimeout(pollTimer);
  clearTimeout(dayTimer);
  if (!S.all || !shown()) return;
  if (running()) pollTimer = setTimeout(() => { if (watched()) load({poll: true}); }, POLL);
  // A service that is not yet in the day of this device is asked again soon, not at the next midnight.
  const next = S.all.today < clockDay() ? LATE : Math.max(1000, fromWall(`${shift(clockDay(), 1)}T00:00`, zone()) - Date.now());
  dayTimer = setTimeout(() => { if (shown()) load(); }, next);
}

// Only the last read counts, and none from before a sign-out or an erase. One asked for before something changed here is asked for again.
export async function load({poll = false} = {}) {
  const s = S, turn = ++s.turn, before = face(s), was = s.all, old = () => S !== s || s.turn !== turn;
  try {
    for (;;) {
      const {writes} = s;
      const [all, rules] = await Promise.all([get(PATH), poll ? s.rules : get(`${PATH}/rules`).then(x => x.rules).catch(orNone(null))]);
      const care = all.hidden && !all.aims?.some(isActive) ? poll ? s.care : await careNames().catch(orNone([])) : [];
      if (old()) return;
      if (writes !== s.writes) continue;
      // An answer that holds no plans is a failed read, so it can never stop Today from being drawn.
      if (!Array.isArray(all.days)) throw Object.assign(new Error(`${PATH} without days`), {status: 502});
      Object.assign(s, {all, rules, care, failed: '', noZone: false});
      s.seen = clockDay();
      ctx.toast('plans-old');
      break;
    }
  } catch (e) {
    if (e instanceof ctx.SignedOut || old()) return;
    if (e.status === 409) Object.assign(s, {...fresh(), turn: s.turn, noZone: true});
    else if (!s.all || s.seen !== clockDay()) Object.assign(s, {all: null, failed: e.status ? 'error' : 'away'});
    else if (!poll) ctx.toast('plans-old', 'Not up to date', 'Your plans could not be read again. This is as they were before.', true);
  }
  plan();
  if (face(s) !== before) tell(was);
}

const post = (path, body) => ctx.api(PATH + path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});

// Answers null when everything was dropped meanwhile, else {code}: '' when it was taken, 'away' without a clear answer, or the word of the service.
async function send(path, body) {
  const s = S;
  let res = null, told = null;
  try {
    res = await post(path, body);
    told = await res.json().catch(() => null);
  } catch (e) {
    if (e instanceof ctx.SignedOut) return null;
  }
  if (S !== s) return null;
  if (!res || res.status >= 500) return {code: 'away'};
  return res.ok ? {...told, code: ''} : {...told, code: told?.code || 'refused'};
}

// Asks for a plan (R160). The answer is the request that runs, also when it was asked for on another device (R166).
export async function ask(body) {
  const s = S, got = await send('/requests', body);
  if (!got) return null;
  if (got.code === 'noAim') { s.writes++; await load(); return S === s ? 'noAim' : null; }
  if (got.code || !s.all) return got.code;
  const {code, ...request} = got, was = s.all, {[body.kind]: waited, ...waiting} = was.waiting, {[body.kind]: ended, ...outcomes} = was.outcomes;
  s.writes++;
  s.all = {...was, waiting, outcomes, running: {...was.running, [body.kind]: request}};
  plan();
  tell(was);
  return '';
}

// The day's sessions as the service takes them: who changed one and whether it stays is its own to tell.
const sentDays = days => days.map(({date, sessions}) => ({date, sessions: sessions.map(({start, kind, minutes, effort, reason, aim}) => ({start, kind, minutes, effort, reason, aim}))}));

// The rules these days break, as the service finds them (R83); null without an answer.
export async function check(days) {
  const got = await send('/check', {days: sentDays(days)});
  return got && !got.code ? got.broken : null;
}

// Saves the owner's answer to a plan (R52, R177). What was read before it counts no more, and neither does what another device has changed (R178).
// Without a clear answer it tells the id it went out under, since it may be saved all the same.
export async function answer({id: planId, versionId: after, seen}, action, {days = null, broken = []} = {}) {
  const s = S, body = {after, seen, action, days: days && sentDays(days), broken}, key = JSON.stringify([planId, body]);
  s.sent[key] ||= pending.newId();
  const got = await send(`/plans/${encodeURIComponent(planId)}/versions`, {id: s.sent[key], ...body});
  if (!got || got.code === 'away') return got && {...got, id: s.sent[key]};
  delete s.sent[key];
  if (['', 'changed', 'gone'].includes(got.code)) {
    s.writes++;
    s.all = null;
    await load();
  }
  return S === s ? got : null;
}

export const retry = () => { S.failed = ''; return load(); };
addEventListener('visibilitychange', () => { if (watched()) load(); });

// Nothing of a plan stays (R187).
export function reset() {
  S = fresh();
  clearTimeout(pollTimer);
  clearTimeout(dayTimer);
}

// ---------- days and times, by the owner's clock ----------
const zone = () => S.all?.zone || deviceZone();
const clockDay = () => toWall(Date.now(), zone()).slice(0, 10);
export const today = () => S.all?.today || clockDay();
export const shift = (date, k) => new Date(Date.parse(date + 'T00:00:00Z') + k * DAY).toISOString().slice(0, 10);
export const weekday = date => (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
export const nameOfDay = date => FULL[weekday(date)];
export const fullDay = date => `${nameOfDay(date)} ${+date.slice(8)} ${MONTH[date.slice(5, 7) - 1]}`;
export const longDay = date => longDayIn(date, today());
export const shortDay = date => dayIn(date, today());
export const clock = () => toWall(Date.now(), zone()).slice(11);
const clockOf = iso => toWall(Date.parse(iso), zone());
const at = iso => `${longDay(clockOf(iso).slice(0, 10))} at ${clockOf(iso).slice(11)}`;
export const on = iso => `on ${at(iso)}`;
export const when = iso => clockOf(iso).slice(0, 10) === today() ? `today at ${clockOf(iso).slice(11)}` : on(iso);

// ---------- goals and habits, by the names they have now (R186) ----------
const isActive = a => a.state === 'active';
export const activeAims = () => S.all.aims.filter(isActive);
export const hasAim = () => activeAims().length > 0;
const servedBy = aim => S.all.aims.find(a => a.aim.kind === aim.kind && a.aim.id === aim.id && a.state !== 'gone');
// A goal without a name is called by what it measures, as Goals does.
export const nameOf = a => textOf({...a, text: a.name || a.text, way: a.aim.kind === 'goal' ? 'week' : a.way});
const aimHtml = aim => { const a = servedBy(aim); return a ? `for ${esc(nameOf(a))}` : `for a ${aim.kind} that is no longer there`; };

// ---------- pieces ----------
export const small = text => `<p class="te-small te-soft">${text}</p>`;
export const row = html => `<div class="te-row">${html}</div>`;
export const press = (label, act, cls = '', id = '', extra = '') => btn(label, act, cls, `${id ? ` data-id="${esc(id)}"` : ''}${extra}`);
export const link = (label, act, id = '', aria = '') => `<button class="te-link" type="button" data-act="${act}"${id ? ` data-id="${esc(id)}"` : ''}${aria ? ` aria-label="${esc(aria)}"` : ''}>${label}</button>`;
export const note = (title, text, buttons = '') => `<section class="s1-note"><h2>${title}</h2>${text ? small(text) : ''}${buttons ? row(buttons) : ''}</section>`;
export const alarm = (title, text) => `<div class="s1-note" role="alert" id="pl-problem"><h2>${title}</h2>${small(text)}</div>`;
export const fold = (key, open, title, sub, html) => `<details class="te-fold" data-fold="${key}"${open ? ' open' : ''}><summary id="pl-fold-${key}"><span><b>${title}</b><small>${sub}</small></span></summary><div>${html}</div></details>`;

// What goes out, named before every request (R163).
export const sentHtml = (day = false) => `<div class="pl-sent"><p><b>Sent to Claude, from Anthropic:</b> your goals, habits, weight, sleep, training, food totals, food targets, day types, fasting windows, rules and confirmed plan.</p><p><b>Never sent:</b> medication, care and dependency tracking, and goals or habits measured by them.${day ? ' TopEnd puts your medication, supplements and routines into the day plan itself.' : ''}</p></div>`;

// ---------- a day of a plan ----------
export const MOST_A_DAY = 3;
export const typeOf = sessions => !sessions.length ? 'rest' : sessions.some(s => s.effort === 'hard') ? 'hard' : 'easy';
export const TYPE = {hard: ['Hard', 1], easy: ['Easy', 0.5], rest: ['Rest', 0]};
// A session has no id, so its controls name its day and its place in it. One that stays in a plan that waits has none (R175).
function sessionActs(s, date, i) {
  const name = `${s.kind}, ${fullDay(date)} at ${s.start}`;
  return `<div class="te-row pl-acts">${link('Change', 'ses', `${date} ${i}`, `Change ${name}`)}${link('Remove', 'ses-drop', `${date} ${i}`, `Remove ${name}`)}</div>`;
}
// lit: the session carries its light itself, where it stands between the saved items of the day.
export function sessionHtml(s, date, i, edit = false, lit = false) {
  const by = s.byOwner && `${s.byOwner.added ? 'Added' : 'Changed'} by you ${when(s.byOwner.at)}`, soft = text => text ? small(text) : '';
  return `<li class="pl-ses${lit ? ' pl-ses--lit' : ''}"${lit ? ` data-v="--lv:${TYPE[s.effort][1]}"` : ''}><time>${esc(s.start)}</time><div><h4>${esc(s.kind)}</h4><p class="pl-facts">${s.minutes} min · ${TYPE[s.effort][0]} · ${aimHtml(s.aim)}</p>${soft(s.reason && esc(s.reason))}${soft(by)}${s.stays ? small('Already planned. It started before you asked, so it stays.') : ''}${edit && !s.stays ? sessionActs(s, date, i) : ''}</div></li>`;
}
const activity = a => [kindOf(a.kind), a.seconds && `${Math.round(a.seconds / 60)} min`, a.meters >= 50 && `${(a.meters / 1000).toFixed(1)} km`, a.start].filter(Boolean).join(', ');
// It says what the watch has, never that a session was done or missed (R182). Of today only what has come in is told.
export function recordedHtml(date, r) {
  if (!r || (date === today() && r.state !== 'recorded')) return '';
  return `<p class="pl-rec">${r.state === 'recorded' ? r.activities.map(a => `Recorded: ${esc(activity(a))}`).join('<br>') : r.state === 'nothing' ? 'Nothing recorded' : 'Nothing from your watch yet'}</p>`;
}
function dayHtml({date, type, sessions, recorded}, edit) {
  const [word, lv] = TYPE[type] || ['No plan', 0], now = date === today();
  const add = edit && sessions?.length < MOST_A_DAY ? `<div class="pl-add">${link('Add a session', 'ses-add', date, `Add a session on ${fullDay(date)}`)}</div>` : '';
  return `<li class="pl-day"${now ? ' aria-current="date"' : ''}><div class="te-band pl-top" data-v="--lv:${lv}"><h3>${fullDay(date)}${now ? ' <span class="te-tag te-tag--on">Today</span>' : ''}</h3><span>${word}</span></div>${sessions?.length ? `<ul>${sessions.map((s, i) => sessionHtml(s, date, i, edit)).join('')}</ul>` : ''}${sessions ? recordedHtml(date, recorded) : '<p class="te-small te-soft pl-gone">Today’s food target follows Settings.</p>'}${add}</li>`;
}
// edit: with the controls to add, change and remove sessions.
export const daysHtml = (days, edit = false) => `<ol class="pl-days">${days.map(d => dayHtml(d, edit)).join('')}</ol>`;

// ---------- what stands beside a plan ----------
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.6 4.6L19 7.5"/></svg>';
export function rulesHtml({rules, overridden}, broken = []) {
  const hard = rules.filter(r => r.checked), soft = rules.filter(r => !r.checked);
  const item = r => {
    const b = broken.find(x => x.id === r.id), o = overridden.find(x => x.id === r.id);
    return `<li class="${b || o ? 'is-no' : ''}"><i>${b || o ? '!' : TICK}</i><span>${esc(r.words)}${b ? `<small>Broken: ${esc(b.why)}</small>` : ''}${o ? `<small>Overridden by you ${on(o.at)}</small>` : ''}</span></li>`;
  };
  return `<section class="pl-side" aria-label="Rules"><h3 class="heading">Checked by the app</h3>${hard.length ? `<ul class="pl-rules">${hard.map(item).join('')}</ul>` : small('You had no rules for the app to check.')}<h3 class="heading">Guidance only, not checked</h3>${soft.length ? `<ul class="pl-rules pl-rules--soft">${soft.map(r => `<li><span>${esc(r.words)}</span></li>`).join('')}</ul>` : small('None.')}</section>`;
}
// live: read out when it comes; a part that is read out already needs it not.
export const brokenHtml = (list, live = true) => `<div class="pl-broken"${live ? ' role="status"' : ''}>${list.map(b => `<p class="ca-err">This breaks your rule “${esc(b.words)}”. ${esc(b.why)}</p>`).join('')}</div>`;

const times = k => k === 1 ? 'once' : k === 2 ? 'twice' : `${k} times`;
const took = s => s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
// The records with their days and number, and the goals and habits by name (R165, R169).
// extra: more lines, each a name and its value.
export function builtHtml({builtFrom, rules, aims, model, seconds, answers}, extra = []) {
  const of = kind => builtFrom.find(b => b.kind === kind), checked = rules.filter(r => r.checked).length;
  const line = (name, kind, what) => { const b = of(kind); return b && [name, `${plural(b.days, 'day', 'days')}, ${what(b.number)}`]; };
  const lines = [
    line('Nights with recovery', 'nights', k => plural(k, 'night', 'nights')),
    line('Activities', 'activities', k => plural(k, 'activity', 'activities')),
    line('Weigh-ins', 'weighIns', k => plural(k, 'weigh-in', 'weigh-ins')),
    line('Food totals and targets', 'food', k => `${k} with meals`),
    ['Day types and fasting windows', 'As they are in Settings'],
    ['Plan rules', `${checked} checked, ${rules.length - checked} as guidance`],
    ...extra,
  ].filter(Boolean);
  const names = kind => aims.filter(a => a.kind === kind).map(a => { const x = servedBy(a); return x ? esc(nameOf(x)) : 'one that is no longer there'; }).join(', ') || 'None';
  return `<section class="pl-side" aria-label="How it was made"><h3 class="heading">Built from</h3><dl class="te-lines">${lines.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><p class="te-small"><span class="te-soft">Goals:</span> ${names('goal')}<br><span class="te-soft">Habits:</span> ${names('habit')}</p>${small(`Written by ${esc(model)} in ${took(seconds)}. It was written ${times(answers)}.`)}</section>`;
}

// ---------- while it is written, and when it was not ----------
export const writingHtml = (kind, request) => `<section class="s1-note pl-writing"><h2>Your ${kind} plan is being written</h2><div class="pl-line" aria-hidden="true"></div>${small(`Asked ${when(request.askedAt)}. It takes five minutes at most. You can leave this screen: it goes on, and the plan waits for you here.`)}</section>`;

const WHY = {
  rule: ({rule}) => [`The plan kept breaking ${rule ? `your rule “${esc(rule)}”` : 'one of your rules'}.`, 'It was written once and written again three times. Each one broke the rule, so none is shown.'],
  part: () => ['The plan was not complete.', 'It was written once and written again three times. A day was missing, a goal or habit was not active, or a session had a time that is not possible.'],
  silent: () => ['The AI did not answer.', 'Nothing was written.'],
  slow: () => ['The AI took too long.', 'TopEnd waits 60 seconds for one answer and five minutes for the whole plan.'],
  restart: () => ['The service restarted while the plan was being written.', 'What was written until then is gone.'],
};
// again: the act that asks once more; stays: what is confirmed and stays as it is, '' without it.
export function noPlanHtml(kind, outcome, {again, stays = '', busy = false}) {
  const [why, more] = WHY[outcome.end](outcome);
  return `<section class="s1-note" role="status"><h2>No ${kind} plan was written</h2><p>${why}</p>${small([more, stays].filter(Boolean).join(' '))}${row(press('Try again', again, BOTH, '', busy ? ' aria-disabled="true"' : '') + (outcome.end === 'rule' ? press('Open plan rules', 'pl-rules', SMALL) : ''))}</section>`;
}
// Without a goal or habit that may be sent there is no plan (R162).
export function noAimHtml(what) {
  const {all, care} = S;
  return note(`${what} needs ${all.hidden ? 'another' : 'a'} goal or habit`, all.hidden
    ? `Your goals and habits are measured by a medication, a supplement or a routine${care.length ? `: ${care.map(esc).join(', ')}` : ''}. Those are never sent to the AI, so a plan cannot be made for them. Make one that is measured by something else, then ask for a plan.`
    : 'Each session says what it is for. Make one first, then ask for a plan.', press('New goal', 'pl-goal', BOTH) + press('New habit', 'pl-habit', SMALL));
}

// A form that still waits for the owner is not thrown away for a new one.
function toForm(kind, prepare) {
  const waits = forms.waiting();
  if (waits) { ctx.go(...waits); return; }
  prepare();
  ctx.go(`${kind}-form`);
}
export const ACTS = {
  'pl-rules': () => ctx.go('rules'),
  'pl-goal': () => toForm('goal', forms.newGoal),
  'pl-habit': () => toForm('habit', forms.newHabit),
};
