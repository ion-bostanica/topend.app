import * as pending from './pending.js';
import * as plans from './plans.js';
import * as form from './plan-form.js';
import {applyVars, dialogs, esc, keyOf, plural} from './log.js';
import {PRIME, SMALL, BOTH, OFFLINE, REFUSED, alarm, brokenHtml, builtHtml, daysHtml, fold, fullDay, link, longDay, nameOfDay, note, noAimHtml, noPlanHtml, press, row, rulesHtml, sentHtml, shift, shortDay, small, weekday, when, writingHtml} from './plans.js';

const SKEL = '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--ring"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div></div></section>';
const BLOCK_SKEL = '<div class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading the week plan</span><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div></div></div>';

let ctx = null;
let root = null;
let shellState = 'home';
// What the screen of one plan shows: 'prop' for the plan that waits, 'next' for next week's; '' while the plan stands as a block in Body.
let of = '';
// Draws Body anew, with its block.
let bodyDraw = null;
let W = fresh();
const sheet = dialogs(() => root);

// clash: what another device did to the plan the owner answered. broken: the rules a confirm was refused for, with the version they belong to.
// busy: an answer or a request is on its way. own: an answer to a confirmed plan is, so what it changes comes from here.
// editing: the plan that waits whose sessions can be changed. doubt: the version an edit of it may have been saved as, without an answer.
// drafts: the changes of a confirmed plan that are not confirmed yet, for this week and the next, each with the plan as it was then (about),
// its days from that day on as they are now and were (base), the rules they break, and doubt as above.
function fresh() {
  return {folds: {}, clash: null, broken: null, busy: false, own: false, editing: '', doubt: '', drafts: {}};
}

// ---------- what is confirmed, waits and is written ----------
const all = () => plans.known().all;
const nextMonday = () => shift(plans.today(), 7 - weekday(plans.today()));
const inWeek = (name, date) => name === 'next' ? date >= nextMonday() : date < nextMonday();
// The week plan that still has a day from today on in this week or the next; a day plan for today leaves the week as it is (R180).
const planOf = name => all().confirmed.filter(p => p.about.kind === 'week' && p.dates.some(d => d >= plans.today() && inWeek(name, d))).at(-1) || null;
const plannedDays = name => all().days.filter(d => d.plan && inWeek(name, d.date));
const ahead = name => plannedDays(name).filter(d => d.date >= plans.today());
const past = () => plannedDays('week').filter(d => d.date < plans.today());
const hadWeek = () => all().confirmed.some(p => p.about.kind === 'week' && p.dates.some(d => d < plans.today()));
const waiting = () => all().waiting.week || null;
const brokenHere = () => { const w = waiting(); return w && W.broken?.version === w.about.versionId ? W.broken.list : []; };
const todayIs = () => all().days.find(d => d.date === plans.today());
// Today carries what was recorded; of a later day there is nothing.
const withRecorded = days => { const now = todayIs(); return days.map(d => d.date === now.date ? {...d, recorded: now.recorded} : d); };

// ---------- a change that is not confirmed yet ----------
const SPANS = ['week', 'next'];
const draftDays = draft => draft.days.filter(d => d.date >= plans.today());
function startDraft(name) {
  const p = planOf(name);
  if (!p || W.drafts[name]) return;
  const days = ahead(name).filter(d => p.dates.includes(d.date)).map(({date, type, sessions}) => ({date, type, sessions}));
  W.drafts[name] = {about: p.about, base: days, days, broken: [], doubt: ''};
}

const bare = days => JSON.stringify(days.map(({date, sessions}) => [date, sessions.map(({start, kind, minutes, effort, reason, aim}) => [start, kind, minutes, effort, reason, aim.kind, aim.id])]));
const isChanged = draft => bare(draft.base) !== bare(draft.days);

// Drops each change whose plan is not as it was when the change began. lost: another device was first (R178);
// saved: the plan is as this change left it, by a confirm that got no answer. One that was changed further since then goes on from there.
function overtaken() {
  const ends = {lost: [], saved: []};
  if (!all() || W.own) return ends;
  for (const [name, draft] of Object.entries(W.drafts)) {
    const {about, doubt} = draft, now = all().confirmed.find(p => p.about.id === about.id)?.about;
    const same = now?.versionId === about.versionId && now.seen === about.seen;
    if (same && planOf(name)?.about.id === about.id) continue;
    if (!same && doubt && now?.versionId === doubt) {
      Object.assign(draft, {about: now, base: draft.base.map(d => { const {type, sessions} = all().days.find(x => x.date === d.date) || {}; return sessions ? {date: d.date, type, sessions} : d; }), doubt: ''});
      if (isChanged(draft)) continue;
      ends.saved.push(name);
    } else if (!same) ends.lost.push(name);
    delete W.drafts[name];
  }
  return ends;
}

const noChecks = () => { const {rules} = plans.known(); return !!rules && !rules.some(r => r.checked); };

const spanNames = days => days.length > 1 ? `${nameOfDay(days[0].date)} to ${nameOfDay(days.at(-1).date)}` : nameOfDay(days[0].date);
const spanFull = (a, z) => a === z ? fullDay(a) : `${fullDay(a)} to ${fullDay(z)}`;
// The month stands once when both days share it.
function span(a, z, words) {
  const x = words(a), y = words(z), number = `${+a.slice(8)}`, tail = text => text.slice(text.indexOf(' ', text.search(/\d/)));
  return a === z ? x : `${tail(x) === tail(y) ? x.slice(0, x.indexOf(number) + number.length) : x} to ${y}`;
}
const counts = days => `${plural(days.reduce((k, d) => k + d.sessions.length, 0), 'session', 'sessions')}, ${plural(days.filter(d => !d.sessions.length).length, 'rest day', 'rest days')}`;

// ---------- the block in Body ----------
const folded = (key, title, sub, html) => fold(key, W.folds[key], title, sub, html);
const earlier = (days, sub) => days.length ? folded('earlier', 'Earlier this week', `${spanNames(days)}, ${sub}`, daysHtml(days)) : '';

function savedHtml(p, name) {
  const {about} = p, over = about.overridden.length, now = todayIs(), later = ahead(name);
  const rows = name === 'week' && later[0]?.date !== now.date ? [now, ...later] : later;
  const says = [`Confirmed ${plans.on(p.confirmedAt)}. The food targets of these days follow the plan.`, p.changedAt && `Changed by you ${plans.on(p.changedAt)}. The earlier version stays saved.`].filter(Boolean).map(small).join('');
  const more = name === 'week' && !all().running.week ? press('Ask for a week plan', 'wk-ask', SMALL) : '';
  return `<div class="pl-two"><div class="pl-main">${daysHtml(rows)}${name === 'week' ? earlier(past(), 'with what was recorded') : ''}</div><div class="pl-aside"><section class="pl-side"><h3 class="heading">Confirmed</h3>${says}${row(press('Change the plan', 'wk-edit', SMALL, name) + more + press('Remove the plan', 'wk-remove', SMALL, name))}</section>${over ? rulesHtml(about) : ''}<div class="te-folds">${over ? '' : folded('rules', 'Rules', 'Checked by the app, and guidance only', rulesHtml(about))}${folded('built', 'Built from', `Written by ${esc(about.model)}`, builtHtml(about))}</div></div></div>`;
}

const DID = {confirm: 'plan was not confirmed', reject: 'plan was not rejected', remove: 'plan was not removed', change: 'change was not confirmed', edit: 'change was not saved'};
const clashWords = ({action, at}) => ['Your week plan was changed on another device', `${at ? `That was ${when(at)}. ` : ''}Your ${DID[action]}, and the present one is shown here.`];

function notesHtml(week) {
  const {running, outcomes} = all(), w = waiting(), out = [];
  if (W.clash) out.push(note(...clashWords(W.clash)));
  if (running.week) out.push(writingHtml('week', running.week));
  else if (outcomes.week) out.push(noPlanHtml('week', outcomes.week, {again: 'wk-again', stays: week ? 'Your confirmed plan stays as it is.' : '', busy: W.busy}));
  else if (w) out.push(note('A plan waits for your answer', `${spanFull(w.days[0].date, w.days.at(-1).date)}. Not confirmed yet.`, press('Open the plan', 'wk-open', BOTH, 'prop') + (week ? '' : press('Ask again', 'wk-ask', SMALL))));
  for (const name of SPANS) if (W.drafts[name]) out.push(note(`Your change to ${name === 'week' ? 'this' : 'next'} week is not confirmed yet`, 'Your confirmed plan counts until you confirm the change.', press('Open the change', 'wk-edit', BOTH, name)));
  return out.join('');
}

function emptyHtml() {
  const none = noChecks(), gone = hadWeek();
  return `<div class="blk"><p>${gone ? 'No plan from today on.' : 'No plan yet.'} Ask for one, and the AI writes it from your records. Nothing counts until you confirm it.</p>${none ? small('You have no plan rules yet, so the app checks none.') : ''}${row(press('Ask for a week plan', 'wk-ask', PRIME) + (none ? press('Set plan rules', 'pl-rules') : ''))}</div>`;
}

function insideHtml() {
  const week = planOf('week'), next = planOf('next'), notes = notesHtml(week), before = !week && hadWeek() ? earlier(past(), 'as planned') : '';
  const nextHtml = next ? `<nav class="te-bands" aria-label="Next week"><button class="te-band" type="button" data-act="wk-open" data-id="next"><span><b>Next week, ${span(ahead('next')[0].date, ahead('next').at(-1).date, shortDay)}</b><small>Confirmed. ${counts(ahead('next'))}</small></span><span></span></button></nav>` : '';
  if (week) return notes + savedHtml(week, 'week') + nextHtml;
  return notes + (!plans.hasAim() ? noAimHtml('A week plan') : notes ? '' : emptyHtml()) + before + nextHtml;
}

// The week plan above the recorded training (R184). Without a profile Body itself says what is missing.
export function block() {
  const {all: read, failed, noZone} = plans.known(), away = shellState !== 'home';
  if (noZone) return '';
  const leads = read && !away ? link('Plan rules', 'pl-rules') : '';
  const html = away ? `<div class="blk">${small(OFFLINE)}</div>` : read ? insideHtml() : failed ? failedHtml() : BLOCK_SKEL;
  return `<section class="pl-sec" aria-labelledby="wp-h"><div class="go-head"><h2 class="heading" id="wp-h">Week plan</h2>${leads}</div>${html}</section>`;
}
const failedHtml = () => note('The week plan could not load.', plans.known().failed === 'away' ? OFFLINE : '', press('Load again', 'wk-reload', BOTH));

// ---------- one plan by itself: the one that waits, or next week's ----------
const head = (title, sub = '') => `<header class="top"><div>${link('Body', 'wk-body')}</div><h1 class="title" id="s1-h" tabindex="-1">${title}</h1>${sub}</header>`;
const DAYS_H = '<h2 class="te-sr">The days</h2>';

function screenHtml() {
  const {all: read, failed, noZone} = plans.known(), title = of === 'next' ? 'Next week' : 'Week plan';
  if (shellState !== 'home') return `${head(title)}<section class="blk">${small(OFFLINE)}</section>`;
  if (noZone) return head(title) + note('No body data or targets.', '', press('Set up', 'wk-setup', BOTH));
  if (!read) return head(title) + (failed ? failedHtml() : SKEL);
  if (W.drafts[of]) return changeHtml(of);
  const next = of === 'next' && planOf('next');
  if (next) return head(title, small(spanFull(nextMonday(), shift(nextMonday(), 6)))) + DAYS_H + savedHtml(next, 'next');
  return of === 'prop' && waiting() ? proposalHtml(waiting()) : head('Week plan') + note('This plan is no longer there', '', press('Open Body', 'wk-body', BOTH));
}

// What a confirm takes the place of, and what stays (R175).
function replaces(days) {
  const first = days[0].date, week = planOf('week');
  if (first >= nextMonday()) return planOf('next') ? 'Replaces your confirmed plan for next week.' : '';
  if (week) {
    const stay = plannedDays('week').filter(d => d.date < first);
    return `Replaces ${spanNames(days)}${stay.length ? `; ${spanNames(stay)} ${stay.length > 1 ? 'stay' : 'stays'}` : ''}.`;
  }
  return ahead('week').length ? 'Replaces your confirmed plan for today.' : '';
}

// The days of a plan that is not confirmed as it stands, and the owner's answer to it. A broken rule is named first (R83).
function answerHtml({title, sub, tag, says, ask, confirm, acts, days, edit, bad, aside}) {
  const top = `${small(sub)}<div class="te-row"><span class="te-tag">${tag}</span></div>${says ? `<p class="te-small">${says}</p>` : ''}`;
  const asks = bad.length ? `<h2>${bad.length > 1 ? 'Rules are broken' : 'A rule is broken'}</h2>${brokenHtml(bad)}${small('You can confirm anyway. The plan then keeps which rule was overridden, and when.')}` : `<h2>${ask}</h2>`;
  const act = `<section class="s1-note pl-act">${asks}${small('The food targets of these days follow the plan once you confirm it.')}${row(press(bad.length ? 'Confirm anyway' : confirm, 'wk-confirm', BOTH, '', off()) + acts)}</section>`;
  return head(title, top) + `<div class="pl-two${bad.length ? ' is-bad' : ''}">${bad.length ? act : ''}<div class="pl-main">${DAYS_H}${daysHtml(withRecorded(days), edit)}</div><div class="pl-aside">${bad.length ? '' : act}${aside}</div></div>`;
}
const off = () => W.busy ? ' aria-disabled="true"' : '';
const editing = about => W.editing === about.id;

function proposalHtml({about, days}) {
  const bad = brokenHere(), edit = editing(about);
  return answerHtml({
    title: 'Week plan', sub: spanFull(days[0].date, days.at(-1).date), tag: 'Not confirmed yet', says: replaces(days), ask: 'Is this your plan?', confirm: 'Confirm',
    acts: press(edit ? 'Done editing' : 'Edit', 'wk-edit', SMALL, 'prop', off()) + press('Reject', 'wk-reject', SMALL, '', off()),
    days, edit, bad, aside: rulesHtml(about, bad) + builtHtml(about),
  });
}

// A change of a confirmed plan. It is checked against the rules as they are now, and so are they shown.
function changeHtml(name) {
  const draft = W.drafts[name], {about, broken: bad} = draft, days = draftDays(draft), stay = name === 'week' ? plannedDays('week').filter(d => d.date < days[0].date) : [];
  return answerHtml({
    title: 'Change the week plan', sub: spanFull(days[0].date, days.at(-1).date), tag: 'Your change is not confirmed yet',
    says: stay.length ? `You can change ${spanNames(days)}; ${spanNames(stay)} ${stay.length > 1 ? 'stay' : 'stays'}.` : '', ask: 'Change the plan?', confirm: 'Confirm the change',
    acts: press('Discard the change', 'wk-discard', SMALL, '', off()), days, edit: true, bad, aside: rulesHtml({rules: plans.known().rules || about.rules, overridden: about.overridden}, bad),
  });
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
const redraw = () => { if (of) render(); else bodyDraw?.(); };

const here = () => !!root && root.isConnected && shellState === 'home';
const HOST = {
  open: here,
  changed(was) {
    const ends = overtaken(), clash = {action: 'change'};
    if (ends.lost.includes(of)) { lost('change'); return; }
    if (ends.saved.includes(of)) { finish('change'); return; }
    if (ends.lost.length && !of) W.clash = clash;
    redraw();
    if (!W.own) recheck();
    if (ends.lost.length) { if (of) tell(...clashWords(clash)); else ctx.say(clashWords(clash).join('. ')); }
    const {all: now} = plans.known();
    if (!was?.running.week || !now || now.running.week) return;
    if (now.waiting.week) tell('Your week plan is written', 'It waits for your answer in Body.');
    else if (now.outcomes.week) ctx.say(`No week plan was written. ${root.querySelector('.s1-note[role="status"] > p')?.textContent || ''}`);
  },
};

function tell(title, text) {
  ctx.toast('week', title, text, true);
  ctx.say(`${title}. ${text}`);
}

// ---------- asking ----------
function openSheet(title, body, acts) {
  const box = sheet.open(title, body);
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-act]');
    if (b && b.getAttribute('aria-disabled') !== 'true') (acts[b.dataset.act] || plans.ACTS[b.dataset.act])?.(b.dataset.id);
  });
  return box;
}
const noAimSheet = () => openSheet('Ask for a week plan', noAimHtml('A week plan'), {
  'pl-goal': () => { sheet.close({restore: false}); plans.ACTS['pl-goal'](); },
  'pl-habit': () => { sheet.close({restore: false}); plans.ACTS['pl-habit'](); },
});

function written() {
  if (here()) ctx.go('sleep');
  ctx.say('Your week plan is being written.');
}

function askSheet() {
  if (!plans.hasAim()) { noAimSheet(); return; }
  const now = plans.today(), sunday = shift(nextMonday(), -1), stays = {now: planOf('week') && 'Your confirmed plan stays until you confirm the new one.', next: planOf('next') && 'Your confirmed plan for next week stays until you confirm the new one.'};
  const hint = week => stays[week] || 'Nothing counts until you confirm it.', weeks = [['now', 'This week from today', span(now, sunday, longDay)], ['next', 'Next week', span(nextMonday(), shift(nextMonday(), 6), longDay)]];
  // On a Sunday this week is almost over.
  let week = now === sunday ? 'next' : 'now', id = pending.newId(), busy = false;
  const box = openSheet('Ask for a week plan', `<div class="te-field"><span class="te-legend" id="of-l">Which days</span><div class="ca-seg pl-of" role="radiogroup" aria-labelledby="of-l">${weeks.map(([v, label, days]) => `<label><input type="radio" name="of" id="of-${v}" value="${v}"${v === week ? ' checked' : ''}><span>${label}<small>${days}</small></span></label>`).join('')}</div></div>${sentHtml()}${noChecks() ? small('You have no plan rules yet, so the app checks none.') : ''}${waiting() ? '<p>A plan waits for your answer. When you ask again, that plan is dropped.</p>' : ''}<p class="te-small te-soft" id="of-stays">${hint(week)}</p>${row(press('Write my plan', 'wk-write', PRIME) + press('Cancel', 'close'))}`, {
    'wk-write': async () => {
      if (busy) return;
      busy = true;
      const go = box.querySelector('[data-act="wk-write"]');
      go.setAttribute('aria-disabled', 'true');
      box.querySelector('#pl-problem')?.remove();
      const code = await plans.ask({id, kind: 'week', week});
      if (code === null) return;
      busy = false;
      go.removeAttribute('aria-disabled');
      const open = sheet.el === box;
      if (!code) { if (open) sheet.close({restore: false}); written(); return; }
      if (!open) { tell('Not asked', REFUSED[code] || REFUSED.refused); return; }
      if (code === 'noAim') { noAimSheet(); return; }
      go.closest('.te-row').insertAdjacentHTML('beforebegin', alarm('Your plan was not asked for', `${REFUSED[code] || REFUSED.refused} Try again.`));
    },
  });
  box.addEventListener('change', e => {
    if (e.target.name !== 'of') return;
    week = e.target.value;
    id = pending.newId();
    box.querySelector('#of-stays').textContent = hint(week);
  });
}

// The same days once more, after a request that gave no plan (R167).
async function askAgain() {
  const {week: ended} = all().outcomes;
  if (!ended || W.busy) return;
  const w = W, week = ended.first >= nextMonday() ? 'next' : 'now';
  w.busy = true;
  redraw();
  const code = await plans.ask({id: pending.newId(), kind: 'week', week});
  if (W !== w) return;
  w.busy = false;
  if (code === null) return;
  redraw();
  if (!code) { ctx.say('Your week plan is being written.'); return; }
  if (code !== 'noAim') tell('Not asked', `${REFUSED[code] || REFUSED.refused} Try again.`);
}

// ---------- the owner's answer ----------
const DONE = {
  change: overrode => DONE.confirm(overrode),
  confirm: overrode => ['Confirmed', overrode ? `The plan keeps that you overrode ${overrode > 1 ? `${overrode} rules` : 'a rule'}.` : 'The food targets of these days follow the plan.'],
  reject: (_, stays) => ['Rejected', stays ? 'Your confirmed plan stays as it is.' : 'No plan is saved.'],
  remove: () => ['Removed', 'The food targets follow Settings from now on.'],
};

// Another device was first: nothing was saved, and Body shows the present plan (R178).
function lost(action, at) {
  sheet.close({restore: false});
  overtaken();
  if (here()) ctx.go('sleep');
  const clash = {action, at};
  if (here()) { W.clash = clash; redraw(); ctx.say(clashWords(clash).join('. ')); } else tell(...clashWords(clash));
}

function finish(action, overrode, stays) {
  overtaken();
  if (here()) ctx.go('sleep');
  ctx.wrote();
  tell(...DONE[action](overrode, stays));
}

async function settle(action) {
  const plan = waiting();
  if (!plan || W.busy) return;
  const w = W, broken = action === 'confirm' ? brokenHere().map(b => b.id) : [], stays = !!planOf('week');
  Object.assign(w, {busy: true, own: true});
  redraw();
  const got = await plans.answer(plan.about, action, {broken});
  if (W !== w || !got) return;
  Object.assign(w, {busy: false, own: false});
  if (!got.code) { finish(action, broken.length, stays); return; }
  refused(got, action, list => { w.broken = {version: plan.about.versionId, list}; }, 'The plan still waits for your answer.');
}

// What the service said no to: another device was first, a rule is broken that was not named, or it did not take it.
function refused(got, action, name, still) {
  if (['changed', 'gone'].includes(got.code)) { lost(action, got.at); return; }
  if (got.code === 'broken') name(got.broken);
  redraw();
  if (got.code === 'broken') ctx.say(`Not confirmed. ${got.broken.map(b => `This breaks your rule “${b.words}”. ${b.why}`).join(' ')}`);
  else tell(action === 'reject' ? 'Not rejected' : 'Not confirmed', `${REFUSED[got.code] || REFUSED.refused} ${still}`);
}

// A change of a confirmed plan is saved as a new version (R174). It stays here until the service has taken it.
async function settleChange(name) {
  const draft = W.drafts[name], w = W;
  if (!draft || w.busy) return;
  if (draft.doubt) {
    w.busy = true;
    await plans.load();
    if (W !== w) return;
    w.busy = false;
    if (w.drafts[name] !== draft) return;
  }
  if (!draft.doubt && !isChanged(draft)) { discard(name, 'Nothing changed', 'Your confirmed plan stays as it is.'); return; }
  Object.assign(w, {busy: true, own: true});
  redraw();
  const broken = draft.broken.map(b => b.id), got = await plans.answer(draft.about, 'change', {days: draftDays(draft), broken});
  if (W !== w || !got) return;
  Object.assign(w, {busy: false, own: false});
  if (!got.code) { delete w.drafts[name]; finish('change', broken.length); return; }
  if (got.code === 'away') draft.doubt = got.id;
  if (['changed', 'gone'].includes(got.code)) delete w.drafts[name];
  refused(got, 'change', list => { draft.broken = list; }, 'Your change is still here.');
}

function discard(name, title = 'Discarded', text = 'Your confirmed plan stays as it was.') {
  delete W.drafts[name];
  ctx.go('sleep');
  tell(title, text);
}

// ---------- changing the sessions ----------
function edit(name) {
  if (name === 'prop') {
    const w = waiting();
    if (!w) return;
    W.editing = editing(w.about) ? '' : w.about.id;
    render();
    return;
  }
  startDraft(name);
  ctx.go('week', name);
}

// What the form changes: the days on the screen, with the plan they belong to.
function open() {
  const draft = W.drafts[of], plan = draft || (of === 'prop' ? waiting() : null);
  return plan && {name: of, about: plan.about, days: plan.days};
}

// Puts a day's sessions in place. Answers null when nothing is left to say, else {code, broken}: '' when it stands, with the rules
// the plan breaks now, null where they could not be checked.
function put(plan, date, sessions) {
  const days = plan.days.map(d => d.date === date ? {...d, sessions, type: plans.typeOf(sessions)} : d);
  return plan.name === 'prop' ? saveEdit(plan, days, date) : changeDraft(plan, days);
}

async function changeDraft({name, about}, days) {
  const w = W, draft = w.drafts[name], found = await plans.check(days.filter(d => d.date >= plans.today()));
  if (W !== w || w.drafts[name] !== draft || draft?.about !== about) return null;
  w.drafts[name] = {...draft, days, broken: found || []};
  redraw();
  return {code: '', broken: found};
}

// A plan that waits is saved with each change, so it waits changed, on every device. An edit whose answer was lost may be saved: then the next one follows it.
async function saveEdit({about}, days, date) {
  const w = W;
  if (w.doubt) {
    await plans.load();
    if (W !== w) return null;
    const now = waiting()?.about;
    if (now?.versionId === w.doubt) about = now;
  }
  w.own = true;
  const got = await plans.answer(about, 'edit', {days: days.filter(d => d.date === date)});
  if (W !== w || !got) return null;
  w.own = false;
  w.doubt = got.code === 'away' ? got.id : '';
  if (['changed', 'gone'].includes(got.code)) { lost('edit', got.at); return null; }
  return got.code ? got : {code: '', broken: await checkWaiting()};
}

// The rules the plan that waits breaks as it is now; null where they could not be checked.
async function checkWaiting() {
  const w = W, plan = all() && waiting();
  if (!plan) return null;
  const found = await plans.check(plan.days);
  if (W !== w || !found || !all() || waiting()?.about.versionId !== plan.about.versionId) return null;
  w.broken = {version: plan.about.versionId, list: found};
  redraw();
  return found;
}

// A changed plan that is opened, or read anew, is checked again: a rule may be another one since.
async function recheck() {
  const w = W, name = of, draft = w.drafts[name], plan = all() && name === 'prop' && waiting();
  if (plan && plan.about.touched && w.broken?.version !== plan.about.versionId) { await checkWaiting(); return; }
  if (!draft || !isChanged(draft)) return;
  const {days} = draft, found = await plans.check(draftDays(draft));
  if (W !== w || !found || w.drafts[name] !== draft || draft.days !== days) return;
  draft.broken = found;
  redraw();
}
form.connect('week', {sheet, open, put, redraw, root: () => root, tell, say: text => ctx.say(text)});

function askRemove(name) {
  const p = planOf(name), days = ahead(name);
  if (!p) return;
  const thisWeek = name === 'week', day = thisWeek && all().confirmed.some(x => x.about.kind === 'day' && x.dates.includes(plans.today()));
  const text = `${thisWeek && weekday(plans.today()) ? 'Earlier days keep their plan and their food targets. ' : ''}${day ? 'Today’s confirmed day plan goes too. ' : ''}From then on the food targets follow the day types in Settings.`;
  let busy = false;
  const box = openSheet('Remove the plan?', `<p>This removes the plan from ${fullDay(days[0].date)} on.</p>${small(text)}${row(press('Remove the plan', 'wk-gone', ' te-btn--danger') + press('Keep the plan', 'close', PRIME))}`, {
    'wk-gone': async () => {
      if (busy) return;
      busy = true;
      const w = W, go = box.querySelector('[data-act="wk-gone"]');
      w.own = true;
      go.setAttribute('aria-disabled', 'true');
      box.querySelector('#pl-problem')?.remove();
      const got = await plans.answer(p.about, 'remove');
      if (W !== w || !got) return;
      busy = w.own = false;
      go.removeAttribute('aria-disabled');
      const open = sheet.el === box;
      if (!got.code || ['changed', 'gone'].includes(got.code)) {
        if (open) sheet.close({restore: false});
        if (got.code) lost('remove', got.at); else finish('remove');
        return;
      }
      const why = `${REFUSED[got.code] || REFUSED.refused} Try again.`;
      if (open) go.closest('.te-row').insertAdjacentHTML('beforebegin', alarm('The plan was not removed', why)); else tell('Not removed', why);
    },
  });
}

// ---------- events ----------
const ACTS = {
  'wk-ask': askSheet,
  'wk-again': askAgain,
  'wk-remove': askRemove,
  'wk-open': id => ctx.go('week', id),
  'wk-body': () => ctx.go('sleep'),
  'wk-setup': () => location.reload(),
  'wk-reload': () => { plans.retry(); redraw(); },
  'wk-edit': edit,
  'wk-discard': () => discard(of),
  'wk-confirm': () => W.drafts[of] ? settleChange(of) : settle('confirm'),
  'wk-reject': () => settle('reject'),
  ses: at => { if (!W.busy) form.change('week', at); },
  'ses-add': date => { if (!W.busy) form.add('week', date); },
  'ses-drop': async at => {
    if (W.busy) return;
    const w = W;
    w.busy = true;
    await form.remove('week', at);
    w.busy = false;
    if (W === w) redraw();
  },
};
function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && b.getAttribute('aria-disabled') !== 'true') (ACTS[b.dataset.act] || plans.ACTS[b.dataset.act])?.(b.dataset.id);
}
function onToggle(e) {
  if (e.target.matches?.('[data-fold]') && e.target.isConnected) W.folds[e.target.dataset.fold] = e.target.open;
}

// ---------- the shell's side ----------
function enter(el, shellCtx, state) {
  ctx = shellCtx;
  shellState = state;
  plans.use(shellCtx, HOST);
  if (root === el) return;
  root = el;
  el.addEventListener('click', onClick);
  el.addEventListener('toggle', onToggle, true);
}
const visit = () => Object.assign(W, {folds: {}, clash: null, broken: null});

function read({anew, reload}) {
  const s = plans.known();
  if (anew) s.failed = '';
  if (shellState === 'home' && (anew || reload || !s.all)) return plans.load();
  return null;
}

// Body draws the block itself; this says where it stands and reads what it shows.
export function inBody(el, shellCtx, {state, draw, anew = false, reload = false}) {
  enter(el, shellCtx, state);
  of = '';
  bodyDraw = draw;
  if (anew) visit();
  if (overtaken().lost.length) W.clash = {action: 'change'};
  return read({anew, reload});
}

export async function mount(el, shellCtx, {focus = false, state = 'home', opened = false, reload = false, arg = null} = {}) {
  enter(el, shellCtx, state);
  of = arg || 'prop';
  const anew = opened || focus;
  if (anew) visit();
  const reading = read({anew, reload});
  render({focus});
  recheck();
  await reading;
}

// Nothing of a plan stays: not in memory, not in a sheet (R187).
export function reset() {
  sheet.close({restore: false});
  W = fresh();
  plans.reset();
}

// After an erase or an undo: nothing read before it may show again.
export function forget() {
  reset();
  if (!root || !root.isConnected) return;
  redraw();
  if (here()) plans.load();
}
