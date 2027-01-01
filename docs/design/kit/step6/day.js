// D3 Today's training on Today, and the day plan: sessions and saved items together, in order of time.
import {TODAY, weekday, clock, longDay, fullDay, typeOf, EASY, WALK} from './data.js';
import {S, VIEW, ACT, $, esc, btn, link, head, small, note, PRIME, SMALL, BOTH, SKEL, openDialog, shut, render, go, toast, say} from './bits.js';
import {copy, made, now, dayDone, todays, stayers, settled, SENT, session, effort, rulesHtml, builtHtml, brokenHtml, writing, noPlan, noAim, OFFLINE, check, overridden, openEdit, closeEdit, changing} from './plan.js';

export const SETTINGS = ['Easy', 'Hard', 'Rest', 'Easy', 'Rest', 'Hard', 'Rest'];
const inWeek = () => S.week?.days[TODAY] || null;
const words = s => `${esc(s.kind)}, ${effort(s).toLowerCase()}, ${s.min} min`;
const list = l => l.length ? l.map(words).join(' and ') : 'No session';
// What both have is left out: only what is new, gone or at another time is said.
function differs(was, l) {
  const have = l.map(words), had = was.map(words), add = l.filter(s => !had.includes(words(s))), gone = was.filter(s => !have.includes(words(s)));
  if (add.length && gone.length) return `${list(add)} instead of ${list(gone)}.`;
  if (add.length) return was.length ? `Added: ${list(add)}.` : `${list(add)} instead of a rest day.`;
  if (gone.length) return l.length ? `Left out: ${list(gone)}.` : `No session instead of ${list(gone)}.`;
  return `${list(l)}, at another time.`;
}
const same = (a, b) => JSON.stringify(a.map(s => [s.kind, s.time, +s.min, s.effort])) === JSON.stringify(b.map(s => [s.kind, s.time, +s.min, s.effort]));

// ---------- the block on Today ----------
function training() {
  const P = S.problem, wrap = (html, tag = '') => `<section class="go-sec pl-today" aria-labelledby="tt-h"><div class="go-head"><h2 class="heading" id="tt-h">Today’s training</h2>${tag}</div>${html}</section>`;
  if (P === 'offline') return wrap(small(OFFLINE));
  if (P === 'failed') return wrap(note('Today’s training could not load.', '', btn('Load again', 'reload', BOTH)));
  const l = todays(), rec = S.walk ? `<p class="pl-rec">Recorded: ${WALK}</p>` : '';
  const a = S.asking.day, n = S.none.day, waits = S.day?.status === 'prop', done = !!dayDone();
  const tag = l ? `<span class="te-tag">${typeOf(l)} day</span>` : '';
  const what = l ? (l.length ? `<ul class="pl-plain">${l.map(s => session(s, TODAY)).join('')}</ul>` : `<p>${done ? 'No session today, from your day plan.' : 'No session today, from your week plan.'}</p>`) : Object.keys(S.aims).length ? '<p>No plan for today.</p>' : '';
  if (!l && !Object.keys(S.aims).length) return wrap(noAim('A plan') + rec);
  const over = a ? writing(a, true) : n ? noPlan(n) : changing('day') && !waits ? note('Your change to today is not confirmed yet', 'Your confirmed plan counts until you confirm the change.', btn('Open the change', 'go', BOTH, {to: 'day'})) : waits ? note('Your day plan waits for your answer', 'Not confirmed yet.', btn('Open the day plan', 'go', BOTH, {to: 'day'}) + btn('Ask again', 'day-ask', SMALL)) : '';
  const acts = [done && !waits && !a && !changing('day') && btn('Open my day plan', 'go', BOTH, {to: 'day'}), !a && !n && !waits && !changing('day') && btn(done ? 'Plan my day again' : 'Plan my day', 'day-ask', done ? SMALL : BOTH), S.week && link('Week plan', 'go', {to: 'body'}, 'Open the week plan in Body')].filter(Boolean).join('');
  return wrap(over + what + rec + `<div class="te-row">${acts}</div>`, tag);
}
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.6 4.6L19 7.5"/></svg>';
const foldRow = (title, sub) => `<details class="te-fold"><summary><span><b>${title}</b><small>${sub}</small></span></summary><div>${small('As it is today: plans, routines and their marks.')}</div></details>`;
let tick = false;
VIEW.today = () => {
  const top = head('Today', `<p class="te-small te-soft">${longDay(TODAY)}</p>`);
  if (S.problem === 'loading') return top + SKEL;
  const habit = `<li class="td-item"><button class="td-check" type="button" data-act="tick" aria-pressed="${tick}" aria-label="Done today: Phone out of the bedroom">${tick ? TICK : ''}</button><div><h3>Phone out of the bedroom</h3><p>2 of 6 days this week</p></div></li>`;
  return top + `<div class="pl-day2">${training()}<div class="go-today">${foldRow('Morning', '1 of 3 marked')}${foldRow('Midday', '0 of 1 marked')}${foldRow('Evening', '0 of 3 marked')}<section class="te-stack" aria-labelledby="hb-h"><div class="td-head"><h2 class="heading" id="hb-h">Habits</h2><span class="te-small te-soft">This week</span></div><ul class="td-items">${habit}</ul></section></div></div>`;
};

// ---------- the day plan ----------
const PART = t => t < '11:00' ? 0 : t < '15:00' ? 1 : t < '21:00' ? 2 : 3;
function timeline(l, edit) {
  const saved = S.saved || [], rows = ['Morning', 'Midday', 'Evening', 'Bedtime'].map((name, i) => {
    const items = (saved.find(p => p[0] === name)?.[1] || []).map(([t, n, sub]) => ({t: t || '99', html: `<li class="pl-item"><time>${t || '<span class="te-sr">Any time</span>'}</time><div><h4>${n}</h4><p class="te-small te-soft">${sub} · from your plans</p></div></li>`}));
    const ses = l.filter(s => PART(s.time) === i).map(s => ({t: s.time, html: session(s, TODAY, edit).replace('class="pl-ses"', `class="pl-ses pl-ses--lit" data-v="--lv:${s.effort === 'hard' ? 1 : 0.5}"`)}));
    const all = [...items, ...ses].sort((a, b) => a.t.localeCompare(b.t));
    return all.length ? `<section class="pl-part"><h3 class="heading">${name}</h3><ul>${all.map(x => x.html).join('')}</ul></section>` : '';
  }).join('');
  const none = !l.length ? '<p class="pl-none">No session today.</p>' : '';
  const miss = S.saved === null ? note('Medication and care could not load', 'Your sessions are here. The medication, supplements and routines of today are missing.', btn('Load again', 'saved', SMALL)) : S.saved.length ? '' : `<div class="blk">${small('You have no medication, supplement or routine for today.')}</div>`;
  const add = edit && l.length < 3 ? `<div class="te-row pl-none">${btn('Add a session', 'ses', SMALL, {day: TODAY, id: ''})}</div>` : '';
  return miss + none + rows + add;
}
VIEW.day = () => {
  openEdit('day');
  const top = (sub = '') => head('My day', `<p class="te-small te-soft">${fullDay(TODAY)}</p>${sub}`, ['Today', 'today']), p = S.day;
  if (S.asking.day) return top() + writing(S.asking.day, true);
  if (S.none.day) return top() + noPlan(S.none.day);
  if (!p) return top() + `<section class="blk"><p>No day plan yet.</p><div class="te-row">${btn('Plan my day', 'day-ask', PRIME)}</div></section>`;
  const edit = S.edit?.of === 'day' && S.edit, l = (edit?.days || p.days)[TODAY], prop = p.status === 'prop', open = prop || !!edit, bad = open ? check('day', {[TODAY]: l}) : [], was = prop ? inWeek() : p.was, sure = todays();
  const type = typeOf(l), before = sure ? typeOf(sure) : SETTINGS[weekday(TODAY)], moved = was && !same(was, l), mine = p.touched || edit?.touched, over = prop ? [] : open ? overridden([], p.over, {[TODAY]: l}) : p.over || [];
  const tag = `<div class="te-row"><span class="te-tag">${type} day</span><span class="te-tag">${prop ? 'Not confirmed yet' : edit ? 'Your change is not confirmed yet' : 'Confirmed'}</span></div>`;
  const change = moved ? note('Changed from your week', '', '').replace('</h2>', `</h2><p>${differs(was, l)}</p>${mine ? small('You changed this plan yourself.') : p.why ? small(p.why) : ''}`) : `<div class="blk">${small(!S.week ? 'You have no week plan, so this plan is for today only.' : !inWeek() ? 'Your week plan has no plan for today. This one is added to it when you confirm it.' : open && !same(inWeek(), l) ? 'Your week plan changes with it.' : `Today ${prop ? 'stays as it is' : 'is the same'} in your week plan.`)}</div>`;
  const food = before === type ? `Today’s food target stays that of ${type === 'Easy' ? 'an' : 'a'} ${type} day.` : `Today’s food target changes from ${before} to ${type}.`;
  const act = open ? `<section class="s1-note pl-act">${bad.length ? `<h2>${bad.length > 1 ? 'Rules are broken' : 'A rule is broken'}</h2>${brokenHtml(bad)}${small('You can confirm anyway. The plan then keeps which rule was overridden, and when.')}` : `<h2>${prop ? 'Is this your day?' : 'Change your day?'}</h2>`}${small(`${food}${S.week && !(inWeek() && same(inWeek(), l)) ? ' Today changes in your week plan too.' : ''}`)}<div class="te-row">${btn(bad.length ? 'Confirm anyway' : prop ? 'Confirm' : 'Confirm the change', 'day-yes', BOTH)}${prop ? btn(edit ? 'Done editing' : 'Edit', edit ? 'edit-done' : 'day-edit', SMALL, {}, ' id="pl-edit"') + btn('Reject', 'day-no', SMALL) : btn('Discard the change', 'day-back', SMALL)}</div></section>`
    : `<section class="pl-side"><h3 class="heading">Confirmed</h3>${small(`Confirmed on ${p.at}.${p.changed ? ` Changed by you on ${p.changed}.` : ''} Today’s food target is that of ${type === 'Easy' ? 'an' : 'a'} ${type} day.`)}<div class="te-row">${btn('Change the plan', 'day-edit', SMALL)}${btn('Plan my day again', 'day-ask', SMALL)}${btn('Remove the plan', 'day-drop', SMALL)}</div>${small('Marks for medication and routines are made on Today.')}</section>`;
  const clash = S.dayClash ? note('Your plan for today was changed on another device', `That was today at ${S.dayClash}. Your plan was not confirmed, and the present one is shown here.`) : '';
  return top(tag) + clash + `<div class="pl-two${bad.length ? ' is-bad' : ''}">${bad.length ? act : ''}<div class="pl-main">${change}<h2 class="te-sr">Your day</h2>${timeline(l, edit)}</div><div class="pl-aside">${bad.length ? '' : act}${rulesHtml(open ? S.rules : p.rules, bad, over)}${builtHtml({...p, extra: [['Your week plan', S.week ? 'Confirmed' : 'None']]})}</div></div>`;
};

let wait = 0;
export const dayPlan = (l = EASY(), o = {}, at = clock()) => ({days: {[TODAY]: [...stayers(at), ...l].slice(0, 3)}, status: 'prop', why: 'Why: You slept 5:10 h and your recovery is below your usual range.', made: made('24 s'), ...o});
// The same confirm for a proposal and for a change: today in the week plan is set with it.
export function settle() {
  const mine = S.edit?.of === 'day' ? S.edit : null, l = settled(mine?.days || S.day.days)[TODAY], bad = check('day', {[TODAY]: l}), d = S.day, first = d.status === 'prop', days = {[TODAY]: l};
  Object.assign(d, {was: first ? inWeek() && copy(inWeek()) : d.was, over: overridden(bad, first ? [] : d.over, days), touched: d.touched || !!mine?.touched, ...(first ? {at: now()} : {changed: now()}), status: 'done', days, rules: copy(S.rules)});
  if (S.week) { if (!inWeek() || !same(inWeek(), l)) S.week.changed = now(); S.week.days[TODAY] = copy(l); S.week.over = overridden(bad, S.week.over, S.week.days); }
  closeEdit('day'); S.kept = null;
  const w = S.open.week || (S.edit?.of === 'week' && S.edit); if (w) w.days[TODAY] = copy(l);
  S.dayClash = S.clash = '';
}
Object.assign(ACT, {
  tick: () => { tick = !tick; render(); },
  saved: () => { S.saved = S.items(); render(); },
  'day-ask': () => openDialog('Plan my day', `<p>The AI writes a plan for the rest of today. It may make today easier or harder than your week plan, and says why.</p>${SENT(true)}${S.day?.status === 'prop' ? '<p>A day plan waits for your answer. When you ask again, that plan is dropped.</p>' : ''}${small(dayDone() ? 'Your confirmed day plan stays until you confirm the new one.' : 'Nothing counts until you confirm it.')}<div class="te-row">${btn('Plan my day', 'day-go', PRIME)}${btn('Cancel', 'close')}</div>`),
  'day-go': () => {
    shut(); if (S.asking.day) return go('day');
    S.kept = dayDone() || null; S.day = S.kept; S.none.day = null; closeEdit('day'); S.dayClash = ''; const mine = S.asking.day = {at: clock()}; go('day'); say('Your day plan is being written.');
    clearTimeout(wait);
    wait = setTimeout(() => { if (S.asking.day !== mine) return; S.asking.day = null; S.day = dayPlan(stayers(mine.at).length ? [] : EASY(), {}, mine.at); if (['day', 'today'].includes(S.view)) render(); toast('Your day plan is written', 'It waits for your answer on Today.'); }, 5000);
  },
  'day-edit': () => { const done = S.day.status === 'done'; openEdit('day', () => done ? {of: 'day', days: copy(S.day.days)} : {of: 'day'}); render(); if (done) $('.pl-main [data-act="ses"]')?.focus(); }, 'day-back': () => { closeEdit('day'); render(); toast('Discarded', 'Your day plan stays as it was.'); },
  'day-yes': () => {
    settle();
    render({focus: true}); toast('Confirmed', S.week ? 'Today in your week plan is the same.' : 'It counts for today only.');
  },
  'day-drop': () => openDialog('Remove today’s plan?', `<p>${S.week ? 'Your week plan has no plan for today then. The other days stay.' : 'You have no plan for today then.'}</p>${small(`Today’s food target then follows the day type in Settings: ${SETTINGS[weekday(TODAY)]}.`)}<div class="te-row">${btn('Remove the plan', 'day-gone', ' te-btn--danger')}${btn('Keep the plan', 'close', PRIME)}</div>`),
  'day-gone': () => { S.day = S.kept = null; closeEdit('day'); S.dayClash = ''; if (S.week) { delete S.week.days[TODAY]; S.week.changed = now(); } shut(); go('today'); toast('Removed', 'Today’s food target follows Settings now.'); },
  'day-no': () => { S.day = S.kept; S.kept = null; closeEdit('day'); go('today'); toast('Rejected', S.day ? 'Your confirmed day plan stays as it is.' : S.week ? 'Your week plan stays as it is.' : 'No plan is saved.'); },
});
