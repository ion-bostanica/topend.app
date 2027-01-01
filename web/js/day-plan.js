import * as pending from './pending.js';
import * as plans from './plans.js';
import * as form from './plan-form.js';
import {PARTS, dose} from './today.js';
import {applyVars, dialogs, esc, keyOf, plural} from './log.js';
import {PRIME, SMALL, BOTH, MOST_A_DAY, OFFLINE, REFUSED, TYPE, alarm, brokenHtml, builtHtml, fullDay, link, noAimHtml, noPlanHtml, note, press, recordedHtml, row, rulesHtml, sentHtml, sessionHtml, shift, small, typeOf, weekday, when, writingHtml} from './plans.js';

const SKEL = '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--ring"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div></div></section>';
const waits = what => `<div class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading ${what}</span><div class="s1-skel s1-skel--band"></div></div></div>`;
// A session stands in the part of the day it starts in: before the first time the morning, from the last one on bedtime.
const STARTS = ['11:00', '15:00', '21:00'];
const SETTLED = ['changed', 'gone'];

let ctx = null;
let root = null;
let shellState = 'home';
// Draws Today anew with its block; null while the day plan stands by itself.
let todayDraw = null;
let D = fresh();
const sheet = dialogs(() => root);

// clash: what was done elsewhere to the plan the owner answered. broken: the rules the plan that waits breaks, with the version they belong to.
// busy: an answer or a request is on its way. own: an answer to a plan is, so what it changes comes from here.
// editing: the plan that waits whose sessions can be changed. doubt: the version an edit of it may have been saved as, without an answer.
// draft: the change of the confirmed plan that is not confirmed yet, with the plan as it was then (about), its sessions now and then (base), the rules it breaks, and doubt as above.
// care: today's items of medication and care; its list is null when they could not be read. looked: the day they were asked for, asked: the last asking. types: the day types in Settings, Monday first.
function fresh() {
  return {clash: null, broken: null, busy: false, own: false, editing: '', doubt: '', draft: null, care: null, looked: '', asked: null, types: null};
}

// ---------- what is confirmed, waits and is written ----------
const all = () => plans.known().all;
const today = () => all().days.find(d => d.date === plans.today());
const planned = () => today()?.sessions || null;
const waiting = () => all().waiting.day || null;
const confirmed = () => all().confirmed.find(p => p.about.kind === 'day' && p.dates.includes(plans.today())) || null;
// The week plan that still has a day from today on in this week.
const hasWeek = () => { const now = plans.today(), next = shift(now, 7 - weekday(now)); return !!all()?.confirmed.some(p => p.about.kind === 'week' && p.dates.some(d => d >= now && d < next)); };
const inWeek = () => hasWeek() ? planned() : null;
const editing = () => !!waiting() && D.editing === waiting().about.id;
const brokenHere = () => { const w = waiting(); return w ? D.broken?.version === w.about.versionId ? D.broken.list : [] : D.draft?.broken || []; };

const bare = list => JSON.stringify(list.map(({start, kind, minutes, effort, reason, aim}) => [start, kind, minutes, effort, reason, aim.kind, aim.id]));
const isChanged = draft => bare(draft.base) !== bare(draft.sessions);
const asDays = ({date, sessions}) => [{date, sessions, type: typeOf(sessions)}];

// Drops the change when its plan is not as it was when the change began, and says how it ended: '' while it stands, 'saved' when a confirm
// without an answer had arrived after all, 'over' when its day is, and 'lost' when the plan was set by something else (R178).
function overtaken() {
  const {draft} = D;
  if (!all() || !draft || D.own) return '';
  const now = confirmed()?.about, same = now?.id === draft.about.id && now.versionId === draft.about.versionId && now.seen === draft.about.seen;
  if (same && draft.date === plans.today()) return '';
  if (draft.date === plans.today() && draft.doubt && now?.versionId === draft.doubt) {
    Object.assign(draft, {about: now, base: planned(), doubt: ''});
    if (isChanged(draft)) return '';
    D.draft = null;
    return 'saved';
  }
  const over = draft.date !== plans.today();
  D.draft = null;
  return over ? 'over' : 'lost';
}

// ---------- words ----------
const word = type => TYPE[type][0];
const an = type => `${type === 'easy' ? 'an' : 'a'} ${word(type)} day`;
const words = s => `${esc(s.kind)}, ${s.effort}, ${s.minutes} min`;
const listed = list => list.length ? list.map(words).join(' and ') : 'No session';
const placed = s => JSON.stringify([s.kind, s.start, s.minutes, s.effort]);
const same = (a, b) => JSON.stringify(a.map(placed).sort()) === JSON.stringify(b.map(placed).sort());
// What is left of both lists once each session of the one has taken one of the other that reads the same.
function unpaired(was, list, key) {
  const gone = [...was], pairs = [], add = list.filter(s => {
    const i = gone.findIndex(x => key(x) === key(s));
    if (i >= 0) { gone.splice(i, 1); pairs.push(s); }
    return i < 0;
  });
  return {gone, add, pairs};
}
// What both have is left out: only what is new, gone or at another time is said (R180).
function differs(was, list) {
  const rest = unpaired(was, list, placed), {gone, add, pairs: moved} = unpaired(rest.gone, rest.add, words), said = [];
  if (add.length && gone.length) said.push(`${listed(add)} instead of ${listed(gone)}.`);
  else if (add.length) said.push(was.length ? `Added: ${listed(add)}.` : `${listed(add)} instead of a rest day.`);
  else if (gone.length) said.push(list.length ? `Left out: ${listed(gone)}.` : `No session instead of ${listed(gone)}.`);
  if (moved.length) said.push(`${listed(moved)}, at another time.`);
  return said.join(' ');
}
const settingsType = () => D.types?.[weekday(plans.today())] || '';
function foodWords(type) {
  const before = planned() ? typeOf(planned()) : settingsType();
  return before === type ? `Today’s food target stays that of ${an(type)}.` : before ? `Today’s food target changes from ${word(before)} to ${word(type)}.` : `Today’s food target is then that of ${an(type)}.`;
}

const DID = {confirm: 'plan was not confirmed', reject: 'plan was not rejected', remove: 'plan was not removed', change: 'change was not confirmed', edit: 'change was not saved'};
const clashWords = ({action, at, elsewhere}) => [`Your plan for today was changed${elsewhere ? ' on another device' : ''}`, `${at ? `That was ${when(at)}. ` : ''}Your ${DID[action]}, and the present one is shown here.`];
const clashHtml = () => D.clash ? note(...clashWords(D.clash)) : '';

// ---------- the block on Today ----------
const wrap = (html, tag = '') => `<section class="go-sec pl-today" aria-labelledby="tt-h"><div class="go-head"><h2 class="heading" id="tt-h">Today’s training</h2>${tag}</div>${html}</section>`;
const failedHtml = title => note(title, plans.known().failed === 'away' ? OFFLINE : '', press('Load again', 'dy-reload', BOTH));
const openDay = label => press(label, 'dy-open', BOTH);

function overHtml() {
  const {running, outcomes} = all();
  if (running.day) return writingHtml('day', running.day);
  if (outcomes.day) return noPlan();
  if (waiting()) return note('Your day plan waits for your answer', 'Not confirmed yet.', openDay('Open the day plan') + press('Ask again', 'dy-ask', SMALL));
  return D.draft ? note('Your change to today is not confirmed yet', 'Your confirmed plan counts until you confirm the change.', openDay('Open the change')) : '';
}
const noPlan = () => noPlanHtml('day', all().outcomes.day, {again: 'dy-again', stays: hasWeek() ? 'Your week plan stays as it is.' : '', busy: D.busy});

function insideHtml() {
  const {running, outcomes} = all(), list = planned(), aims = plans.hasAim(), done = confirmed(), rec = recordedHtml(plans.today(), today()?.recorded), said = clashHtml();
  if (!list && !aims) return wrap(said + overHtml() + noAimHtml('A plan') + rec);
  const free = !running.day && !waiting() && !D.draft;
  const what = !list ? '<p>No plan for today.</p>' : list.length ? `<ul class="pl-plain">${list.map((s, i) => sessionHtml(s, plans.today(), i)).join('')}</ul>` : `<p>No session today, from your ${done ? 'day' : 'week'} plan.</p>`;
  const acts = [free && done && openDay('Open my day plan'), free && !outcomes.day && press(done ? 'Plan my day again' : 'Plan my day', 'dy-ask', done ? SMALL : BOTH), hasWeek() && link('Week plan', 'dy-week', '', 'Open the week plan in Body')].filter(Boolean).join('');
  return wrap(said + overHtml() + what + rec + (acts ? row(acts) : ''), list ? `<span class="te-tag">${word(typeOf(list))} day</span>` : '');
}

// Today's sessions and the way to the day plan (R184). quiet: nothing while it loads, where Today itself says so. Without a profile Today says what is missing.
export function block({quiet = false} = {}) {
  const {all: read, failed, noZone} = plans.known();
  if (noZone) return '';
  if (shellState !== 'home') return wrap(small(OFFLINE));
  return read ? insideHtml() : failed ? wrap(failedHtml('Today’s training could not load.')) : quiet ? '' : wrap(waits('today’s training'));
}

// ---------- the day plan by itself ----------
const head = (sub = '') => `<header class="top"><div>${link('Today', 'dy-today')}</div><h1 class="title" id="s1-h" tabindex="-1">My day</h1>${small(fullDay(plans.today()))}${sub}</header>`;

function screenHtml() {
  const {all: read, failed, noZone} = plans.known();
  if (shellState !== 'home') return `${head()}<section class="blk">${small(OFFLINE)}</section>`;
  if (noZone) return head() + note('No body data or targets.', '', press('Set up', 'dy-setup', BOTH));
  if (!read) return head() + (failed ? failedHtml('Your day plan could not load.') : SKEL);
  const {running, outcomes} = read, over = running.day ? writingHtml('day', running.day) : outcomes.day ? noPlan() : '';
  if (waiting() || confirmed()) return planHtml(over);
  return head() + clashHtml() + (over || `<section class="blk"><p>No day plan yet.</p>${row(press('Plan my day', 'dy-ask', PRIME))}</section>`);
}

// An item of medication and care as it is saved for today; it has no control here (R75, R179).
const partOf = start => PARTS[STARTS.filter(t => start >= t).length][0];
function itemHtml(it) {
  const facts = [it.kind === 'routine' ? plural(it.steps.length, 'step', 'steps') : dose(it.amount, it.unit), it.note].filter(Boolean).join(', ');
  return `<li class="pl-item"><time>${esc(it.time || '') || '<span class="te-sr">Any time</span>'}</time><div><h4>${esc(it.name)}</h4><p class="te-small te-soft">${esc(facts)}${facts ? ' · ' : ''}from your plans</p></div></li>`;
}

// Sessions and saved items together, in order of time; what has no time stands last in its part.
function timelineHtml(sessions, edit) {
  const items = D.care?.date === plans.today() ? D.care.items : undefined;
  const parts = PARTS.map(([id, label]) => {
    const saved = (items || []).filter(it => it.part === id).map(it => [it.time || '99', itemHtml(it)]);
    const own = sessions.map((s, i) => [s, i]).filter(([s]) => partOf(s.start) === id).map(([s, i]) => [s.start, sessionHtml(s, plans.today(), i, edit, true)]);
    const rows = [...saved, ...own].sort(([a], [b]) => a.localeCompare(b));
    return rows.length ? `<section class="pl-part"><h3 class="heading">${label}</h3><ul>${rows.map(([, html]) => html).join('')}</ul></section>` : '';
  }).join('');
  const miss = items === undefined ? waits('your medication, supplements and routines') : items === null ? note('Medication and care could not load', 'Your sessions are here. The medication, supplements and routines of today are missing.', press('Load again', 'dy-care', SMALL))
    : items.length ? '' : `<div class="blk">${small('You have no medication, supplement or routine for today.')}</div>`;
  const add = edit && sessions.length < MOST_A_DAY ? `<div class="te-row pl-none">${press('Add a session', 'ses-add', SMALL, plans.today())}</div>` : '';
  return miss + (sessions.length ? '' : '<p class="pl-none">No session today.</p>') + parts + add;
}

// What the plan changes in the week, and why (R180).
function changeHtml({was, sessions, mine, reason, prop, open}) {
  if (was && !same(was, sessions)) {
    const why = mine ? 'You changed this plan yourself.' : reason ? `Why: ${esc(reason)}` : '';
    return `<section class="s1-note"><h2>Changed from your week</h2><p>${differs(was, sessions)}</p>${why ? small(why) : ''}</section>`;
  }
  const week = inWeek();
  return `<div class="blk">${small(!hasWeek() ? 'You have no week plan, so this plan is for today only.' : !week ? 'Your week plan has no plan for today. This one is added to it when you confirm it.' : open && !same(week, sessions) ? 'Your week plan changes with it.' : `Today ${prop ? 'stays as it is' : 'is the same'} in your week plan.`)}</div>`;
}

const off = () => D.busy ? ' aria-disabled="true"' : '';
function answerHtml(sessions, prop, bad) {
  const asks = bad.length ? `<h2>${bad.length > 1 ? 'Rules are broken' : 'A rule is broken'}</h2>${brokenHtml(bad)}${small('You can confirm anyway. The plan then keeps which rule was overridden, and when.')}` : `<h2>${prop ? 'Is this your day?' : 'Change your day?'}</h2>`;
  const week = hasWeek() && !(planned() && same(planned(), sessions)) ? ' Today changes in your week plan too.' : '';
  const acts = prop ? press(editing() ? 'Done editing' : 'Edit', 'dy-edit', SMALL, '', off()) + press('Reject', 'dy-reject', SMALL, '', off()) : press('Discard the change', 'dy-discard', SMALL, '', off());
  return `<section class="s1-note pl-act">${asks}${small(foodWords(typeOf(sessions)) + week)}${row(press(bad.length ? 'Confirm anyway' : prop ? 'Confirm' : 'Confirm the change', 'dy-confirm', BOTH, '', off()) + acts)}</section>`;
}
function savedHtml(p, type) {
  const again = all().running.day ? '' : press('Plan my day again', 'dy-ask', SMALL);
  return `<section class="pl-side"><h3 class="heading">Confirmed</h3>${small(`Confirmed ${plans.on(p.confirmedAt)}.${p.changedAt ? ` Changed by you ${plans.on(p.changedAt)}.` : ''} Today’s food target is that of ${an(type)}.`)}${row(press('Change the plan', 'dy-edit', SMALL) + again + press('Remove the plan', 'dy-remove', SMALL))}${small('Marks for medication and routines are made on Today.')}</section>`;
}

// over: what stands above the confirmed plan while another one is written, or when none was.
function planHtml(over) {
  const w = waiting(), p = w || confirmed(), draft = w ? null : D.draft, prop = !!w, open = prop || !!draft, {about} = p;
  const sessions = w ? w.days[0].sessions : draft ? draft.sessions : planned(), type = typeOf(sessions), bad = open ? brokenHere() : [];
  const was = prop ? inWeek() : hasWeek() ? p.before : null, mine = about.touched || (!!draft && isChanged(draft));
  const tags = `<div class="te-row"><span class="te-tag">${word(type)} day</span><span class="te-tag">${prop ? 'Not confirmed yet' : draft ? 'Your change is not confirmed yet' : 'Confirmed'}</span></div>`;
  const act = open ? answerHtml(sessions, prop, bad) : savedHtml(p, type), week = about.builtFrom.find(b => b.kind === 'confirmed')?.number;
  const rules = {rules: (open && plans.known().rules) || about.rules, overridden: prop ? [] : about.overridden};
  return `${head(tags)}${clashHtml()}${over}<div class="pl-two${bad.length ? ' is-bad' : ''}">${bad.length ? act : ''}<div class="pl-main">${changeHtml({was, sessions, mine, reason: about.reason, prop, open})}<h2 class="te-sr">Your day</h2>${timelineHtml(sessions, prop ? editing() : !!draft)}</div><div class="pl-aside">${bad.length ? '' : act}${rulesHtml(rules, bad)}${builtHtml(about, [['Your week plan', week ? 'Confirmed' : 'None']])}</div></div>`;
}

// The control in focus keeps it, and the heading stands in for one that is gone.
function render({focus = false} = {}) {
  if (!root || !root.isConnected) return;
  const key = keyOf(document.activeElement, root), main = root.closest('.s1-main'), top = main?.scrollTop;
  root.innerHTML = screenHtml();
  applyVars(root);
  if (focus || key) ((!focus && root.querySelector(key)) || root.querySelector('#s1-h')).focus({preventScroll: true});
  if (main) main.scrollTop = focus ? 0 : top;
}
const redraw = (options = {}) => { if (todayDraw) todayDraw(options); else render(options); };

const here = () => !!root && root.isConnected && shellState === 'home';
const inView = () => here() && !todayDraw;
function tell(title, text) {
  ctx.toast('day', title, text, true);
  ctx.say(`${title}. ${text}`);
}

const HOST = {
  open: here,
  changed(was) {
    const end = overtaken(), {all: now} = plans.known();
    if (end === 'lost') D.clash = {action: 'change'};
    redraw();
    look();
    if (!D.own) recheck();
    if (end === 'lost') ctx.say(clashWords(D.clash).join('. '));
    if (end === 'saved') confirmedSay();
    if (!was?.running.day || !now || now.running.day) return;
    if (now.waiting.day) tell('Your day plan is written', 'It waits for your answer on Today.');
    else if (now.outcomes.day) ctx.say(`No day plan was written. ${root.querySelector('.s1-note[role="status"] > p')?.textContent || ''}`);
  },
};

// ---------- what Medication and care and Settings say of today ----------
async function get(path) {
  const res = await ctx.api(path);
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.json();
}
// Read each time the plan is looked at, so a dose changed since stands changed (R179).
async function readCare() {
  const d = D, date = plans.today(), asked = d.asked = {};
  let items = null;
  try {
    const {days} = await get(`/api/care/days?from=${date}&to=${date}`);
    items = days.find(x => x.date === date)?.items || null;
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  if (D !== d || d.asked !== asked) return;
  d.care = {date, items};
  if (inView()) render();
}
async function readTypes() {
  const d = D, was = d.types;
  try {
    d.types = (await get('/api/nutrition/settings')).current.week;
  } catch { /* the sentence goes without the day type */ }
  if (D === d && JSON.stringify(was) !== JSON.stringify(d.types) && inView()) render();
}
function look({anew = false} = {}) {
  if (!inView() || !all() || !(waiting() || confirmed())) return;
  if (anew || (D.care?.date !== plans.today() && D.looked !== plans.today())) { D.looked = plans.today(); readCare(); }
  if (anew || !D.types) readTypes();
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') look({anew: true}); });

// ---------- asking ----------
function openSheet(title, body, acts) {
  const box = sheet.open(title, body);
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-act]');
    if (b && b.getAttribute('aria-disabled') !== 'true') acts[b.dataset.act]?.();
  });
  return box;
}
const noAimSheet = () => openSheet('Plan my day', noAimHtml('A plan'), {
  'pl-goal': () => { sheet.close({restore: false}); plans.ACTS['pl-goal'](); },
  'pl-habit': () => { sheet.close({restore: false}); plans.ACTS['pl-habit'](); },
});

function asked() {
  Object.assign(D, {draft: null, editing: '', clash: null});
  if (here()) ctx.go('day');
  ctx.say('Your day plan is being written.');
}

function askSheet() {
  if (!plans.hasAim()) { noAimSheet(); return; }
  const id = pending.newId(), none = plans.known().rules && !plans.known().rules.some(r => r.checked);
  let busy = false;
  const box = openSheet('Plan my day', `<p>The AI writes a plan for the rest of today. It may make today easier or harder than your week plan, and says why.</p>${sentHtml(true)}${none ? small('You have no plan rules yet, so the app checks none.') : ''}${waiting() ? '<p>A day plan waits for your answer. When you ask again, that plan is dropped.</p>' : ''}${small(confirmed() ? 'Your confirmed day plan stays until you confirm the new one.' : 'Nothing counts until you confirm it.')}${row(press('Plan my day', 'dy-write', PRIME) + press('Cancel', 'close'))}`, {
    'dy-write': async () => {
      if (busy) return;
      busy = true;
      const go = box.querySelector('[data-act="dy-write"]');
      go.setAttribute('aria-disabled', 'true');
      box.querySelector('#pl-problem')?.remove();
      const code = await plans.ask({id, kind: 'day'});
      if (code === null) return;
      busy = false;
      go.removeAttribute('aria-disabled');
      const open = sheet.el === box;
      if (!code) { if (open) sheet.close({restore: false}); asked(); return; }
      if (!open) { tell('Not asked', REFUSED[code] || REFUSED.refused); return; }
      if (code === 'noAim') { noAimSheet(); return; }
      go.closest('.te-row').insertAdjacentHTML('beforebegin', alarm('Your plan was not asked for', `${REFUSED[code] || REFUSED.refused} Try again.`));
    },
  });
}

async function askAgain() {
  if (!all().outcomes.day || D.busy) return;
  const d = D;
  d.busy = true;
  redraw();
  const code = await plans.ask({id: pending.newId(), kind: 'day'});
  if (D !== d) return;
  d.busy = false;
  if (code === null) return;
  if (!code) { asked(); return; }
  redraw();
  tell('Not asked', code === 'noAim' ? 'A plan needs a goal or habit.' : `${REFUSED[code] || REFUSED.refused} Try again.`);
}

// ---------- the owner's answer ----------
const confirmedSay = () => tell('Confirmed', !all() ? 'Today’s food target follows the plan.' : hasWeek() ? 'Today in your week plan is the same.' : 'It counts for today only.');

// Something else was first: nothing was saved, and the present plan shows (R178). A day that is over meanwhile was changed by nobody.
function lost(action, {at}, date) {
  sheet.close({restore: false});
  Object.assign(D, {draft: null, editing: ''});
  if (all() && plans.today() !== date) { redraw(); look(); return; }
  D.clash = {action, at, elsewhere: true};
  redraw();
  look();
  if (here()) ctx.say(clashWords(D.clash).join('. ')); else { tell(...clashWords(D.clash)); D.clash = null; }
}

// What the service said no to: another device was first, a rule is broken that was not named, or it did not take it.
function refused(got, action, date, name, still) {
  if (SETTLED.includes(got.code)) { lost(action, got, date); return; }
  if (got.code === 'broken') name(got.broken);
  redraw();
  if (got.code === 'broken') ctx.say(`Not confirmed. ${got.broken.map(b => `This breaks your rule “${b.words}”. ${b.why}`).join(' ')}`);
  else tell(action === 'reject' ? 'Not rejected' : 'Not confirmed', `${REFUSED[got.code] || REFUSED.refused} ${still}`);
}

// Answers what the service said, or null when everything was dropped meanwhile. What it changes comes from here.
async function answer(about, action, given) {
  const d = D;
  Object.assign(d, {busy: true, own: true});
  redraw();
  const got = await plans.answer(about, action, given);
  if (D !== d || !got) return null;
  Object.assign(d, {busy: false, own: false});
  if (!got.code) { d.clash = null; ctx.wrote(); }
  return got;
}

function stands() {
  if (inView()) { render({focus: true}); look(); } else redraw();
  confirmedSay();
}

async function settle(action) {
  const plan = waiting(), date = plans.today();
  if (!plan || D.busy) return;
  const broken = action === 'confirm' ? brokenHere().map(b => b.id) : [], got = await answer(plan.about, action, {broken});
  if (!got) return;
  if (got.code) { refused(got, action, date, list => { D.broken = {version: plan.about.versionId, list}; }, 'The plan still waits for your answer.'); return; }
  D.editing = '';
  if (action === 'confirm') { D.draft = null; stands(); return; }
  if (inView()) ctx.go('today'); else redraw();
  tell('Rejected', !all() ? 'The plan is dropped.' : confirmed() ? 'Your confirmed day plan stays as it is.' : hasWeek() ? 'Your week plan stays as it is.' : 'No plan is saved.');
}

// A change of the confirmed plan is saved as a new version (R174). It stays here until the service has taken it.
async function settleChange() {
  const d = D, {draft} = d;
  if (!draft || d.busy) return;
  if (draft.doubt) {
    d.busy = true;
    await plans.load();
    if (D !== d) return;
    d.busy = false;
    if (d.draft !== draft) { redraw(); return; }
  }
  if (!draft.doubt && !isChanged(draft)) { discard('Nothing changed', 'Your day plan stays as it is.'); return; }
  const got = await answer(draft.about, 'change', {days: asDays(draft), broken: draft.broken.map(b => b.id)});
  if (!got) return;
  if (!got.code) { d.draft = null; stands(); return; }
  if (got.code === 'away') draft.doubt = got.id;
  refused(got, 'change', draft.date, list => { draft.broken = list; }, 'Your change is still here.');
}

function discard(title = 'Discarded', text = 'Your day plan stays as it was.') {
  D.draft = null;
  redraw();
  tell(title, text);
}

// ---------- changing the sessions ----------
function edit() {
  const w = waiting(), p = confirmed();
  if (w) { D.editing = editing() ? '' : w.about.id; render(); return; }
  if (!p || D.draft) return;
  D.draft = {date: plans.today(), about: p.about, base: planned(), sessions: planned(), broken: [], doubt: ''};
  render();
  root.querySelector('.pl-main [data-act="ses"]')?.focus();
}

function open() {
  const w = all() && waiting(), {draft} = D;
  if (w) return editing() ? {about: w.about, days: w.days, waits: true} : null;
  return draft && {about: draft.about, days: asDays(draft)};
}

// Puts the day's sessions in place. Answers null when nothing is left to say, else {code, broken}: '' when it stands, with the rules
// the plan breaks now, null where they could not be checked.
const put = (plan, date, sessions) => plan.waits ? saveEdit(plan, date, sessions) : changeDraft(plan, date, sessions);

async function changeDraft({about}, date, sessions) {
  const d = D, {draft} = d, found = await plans.check(asDays({date, sessions}));
  if (D !== d || d.draft !== draft || draft?.about !== about) return null;
  d.draft = {...draft, sessions, broken: found || []};
  redraw();
  return {code: '', broken: found};
}

// A plan that waits is saved with each change, so it waits changed, on every device. An edit whose answer was lost may be saved: then the next one follows it.
async function saveEdit({about}, date, sessions) {
  const d = D;
  if (d.doubt) {
    await plans.load();
    if (D !== d) return null;
    const now = all() && waiting()?.about;
    if (now?.versionId === d.doubt) about = now;
  }
  d.own = true;
  const got = await plans.answer(about, 'edit', {days: asDays({date, sessions})});
  if (D !== d || !got) return null;
  d.own = false;
  d.doubt = got.code === 'away' ? got.id : '';
  if (SETTLED.includes(got.code)) { lost('edit', got, date); return null; }
  return got.code ? got : {code: '', broken: await checkWaiting()};
}

async function checkWaiting() {
  const d = D, plan = all() && waiting();
  if (!plan) return null;
  const found = await plans.check(plan.days);
  if (D !== d || !found || !all() || waiting()?.about.versionId !== plan.about.versionId) return null;
  d.broken = {version: plan.about.versionId, list: found};
  redraw();
  return found;
}

// A changed plan that is opened, or read anew, is checked again: a rule may be another one since.
async function recheck() {
  const d = D, {draft} = d, plan = all() && waiting();
  if (!inView() || !all()) return;
  if (plan) { if (plan.about.touched && d.broken?.version !== plan.about.versionId) await checkWaiting(); return; }
  if (!draft || !isChanged(draft)) return;
  const found = await plans.check(asDays(draft));
  if (D !== d || !found || d.draft !== draft || JSON.stringify(found) === JSON.stringify(draft.broken)) return;
  draft.broken = found;
  redraw();
}
form.connect('day', {sheet, open, put, redraw, root: () => root, tell, say: text => ctx.say(text)});

function askRemove() {
  const p = confirmed(), date = plans.today(), type = settingsType();
  if (!p) return;
  let busy = false;
  const box = openSheet('Remove today’s plan?', `<p>${hasWeek() ? 'Your week plan has no plan for today then. The other days stay.' : 'You have no plan for today then.'}</p>${small(`Today’s food target then follows the day type in Settings${type ? `: ${word(type)}` : ''}.`)}${row(press('Remove the plan', 'dy-gone', ' te-btn--danger') + press('Keep the plan', 'close', PRIME))}`, {
    'dy-gone': async () => {
      if (busy) return;
      busy = true;
      const go = box.querySelector('[data-act="dy-gone"]');
      go.setAttribute('aria-disabled', 'true');
      box.querySelector('#pl-problem')?.remove();
      const got = await answer(p.about, 'remove');
      if (!got) return;
      busy = false;
      go.removeAttribute('aria-disabled');
      const shown = sheet.el === box, why = `${REFUSED[got.code] || REFUSED.refused} Try again.`;
      if (SETTLED.includes(got.code)) { lost('remove', got, date); return; }
      redraw();
      if (got.code) {
        if (shown) go.closest('.te-row').insertAdjacentHTML('beforebegin', alarm('The plan was not removed', why)); else tell('Not removed', why);
        return;
      }
      D.draft = null;
      if (shown) sheet.close({restore: false});
      if (inView()) ctx.go('today'); else redraw();
      tell('Removed', 'Today’s food target follows Settings now.');
    },
  });
}

// ---------- events ----------
const ACTS = {
  'dy-ask': askSheet,
  'dy-again': askAgain,
  'dy-open': () => ctx.go('day'),
  'dy-today': () => ctx.go('today'),
  'dy-week': () => ctx.go('sleep'),
  'dy-setup': () => location.reload(),
  'dy-reload': () => { plans.retry(); redraw(); },
  'dy-care': () => { D.care = null; render(); readCare(); },
  'dy-edit': edit,
  'dy-discard': () => discard(),
  'dy-confirm': () => waiting() ? settle('confirm') : settleChange(),
  'dy-reject': () => settle('reject'),
  'dy-remove': askRemove,
  ses: at => { if (!D.busy) form.change('day', at); },
  'ses-add': date => { if (!D.busy) form.add('day', date); },
  'ses-drop': async at => {
    if (D.busy) return;
    const d = D;
    d.busy = true;
    await form.remove('day', at);
    d.busy = false;
    if (D === d) redraw();
  },
};
function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && b.getAttribute('aria-disabled') !== 'true') (ACTS[b.dataset.act] || plans.ACTS[b.dataset.act])?.(b.dataset.id);
}

// ---------- the shell's side ----------
function enter(el, shellCtx, state) {
  ctx = shellCtx;
  shellState = state;
  plans.use(shellCtx, HOST);
  if (root === el) return;
  root = el;
  el.addEventListener('click', onClick);
}

// How the change stands when a screen opens: one that was overtaken while no screen was open is named there.
function visit(anew) {
  if (anew) Object.assign(D, {clash: null, broken: null, care: null, looked: ''});
  if (overtaken() === 'lost') D.clash = {action: 'change'};
}

function read({anew, reload}) {
  const s = plans.known();
  if (anew) s.failed = '';
  return shellState === 'home' && (anew || reload || !s.all) ? plans.load() : null;
}

// Today draws the block itself; this says where it stands and reads what it shows.
export function inToday(el, shellCtx, {state, draw, anew = false, reload = false}) {
  enter(el, shellCtx, state);
  todayDraw = draw;
  visit(anew);
  return read({anew, reload});
}

export async function mount(el, shellCtx, {focus = false, state = 'home', opened = false, reload = false} = {}) {
  enter(el, shellCtx, state);
  todayDraw = null;
  const anew = opened || focus;
  visit(anew);
  const reading = read({anew, reload});
  render({focus});
  look({anew: anew || reload});
  recheck();
  await reading;
}

// Nothing of a plan stays: not in memory, not in a sheet (R187). What was read of the plans goes with the week plan, which the shell drops first.
export function reset() {
  sheet.close({restore: false});
  D = fresh();
}

// After an erase or an undo: nothing read before it may show again.
export function forget() {
  reset();
  if (!root || !root.isConnected) return;
  redraw();
  if (here()) plans.load();
}
