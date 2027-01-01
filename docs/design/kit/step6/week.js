// D1 the week plan in Body: the block, the request, the proposal, its change and its removal.
import {level, band} from '../app/js/log.js';
import {TODAY, MONDAY, NEXT, FULL, shift, weekday, clock, longDay, fullDay, shortDay, span, REST, AHEAD, RECORDED, WALK, ACTS, NIGHTS} from './data.js';
import {S, VIEW, ACT, CHANGE, esc, btn, link, head, small, note, PRIME, SMALL, BOTH, SKEL, openDialog, shut, render, go, toast, say} from './bits.js';
import {copy, made, now, dayDone, todays, stayers, settled, SENT, dayRows, rulesHtml, builtHtml, brokenHtml, fold, writing, noPlan, noAim, OFFLINE, check, overridden, openEdit, closeEdit, changing} from './plan.js';

// The month once when both days share it, so a range stays on one line in the segment.
const daySpan = (a, z) => { const x = longDay(a), y = longDay(z), m = t => t.slice(t.lastIndexOf(' ')); return `${m(x) === m(y) ? x.slice(0, x.lastIndexOf(' ')) : x} to ${y}`; };
const SUNDAY = shift(NEXT, -1), names = days => { const l = Object.keys(days).sort(); return l.length > 1 ? `${FULL[weekday(l[0])]} to ${FULL[weekday(l.at(-1))]}` : FULL[weekday(l[0])]; };
const dates = days => { const l = Object.keys(days).sort(), a = shortDay(l[0]), z = shortDay(l.at(-1)); return a === z ? a : `${a.split(' ')[1] === z.split(' ')[1] ? a.split(' ')[0] : a} to ${z}`; };
// "Nothing recorded" is said only of a day whose data are complete (R182).
export const recorded = d => d < TODAY ? (S.late && d === shift(TODAY, -1) ? 'wait' : RECORDED[d] || []) : d === TODAY && S.walk ? [WALK] : null;
export const ahead = days => Object.fromEntries(Object.entries(days).filter(([d]) => d >= TODAY));
// Body starts with today; the days that are over stand folded below, so last night stays near on a phone.
const earlier = days => { const l = Object.fromEntries(Object.entries(days).filter(([d]) => d < TODAY)); return Object.keys(l).length ? fold('Earlier this week', `${names(l)}, with what was recorded`, dayRows(l, {recorded})) : ''; };

// ---------- the block in Body ----------
function saved(p, of) {
  const bits = [`Confirmed on ${p.at}. The food targets of these days follow the plan.`, p.changed && `Changed by you on ${p.changed}. The earlier version stays saved.`].filter(Boolean);
  const more = of === 'week' && !S.asking.week ? btn('Ask for a week plan', 'ask', SMALL) : '';
  const rows = {...(of === 'week' ? {[TODAY]: null} : {}), ...ahead(p.days)};
  return `<div class="pl-two"><div class="pl-main">${dayRows(rows, {recorded})}${earlier(p.days)}</div><div class="pl-aside"><section class="pl-side"><h3 class="heading">Confirmed</h3>${bits.map(small).join('')}<div class="te-row">${btn('Change the plan', 'edit', SMALL, {of})}${more}${btn('Remove the plan', 'remove', SMALL, {of})}</div></section>${p.over?.length ? rulesHtml(p.rules, [], p.over) : ''}<div class="te-folds">${p.over?.length ? '' : fold('Rules', 'Checked by the app, and guidance only', rulesHtml(p.rules, [], []))}${fold('Built from', `Written by ${p.made.model}`, builtHtml(p))}</div></div></div>`;
}
function block() {
  const P = S.problem, wrap = html => `<section class="pl-sec" aria-labelledby="wp-h"><div class="go-head"><h2 class="heading" id="wp-h">Week plan</h2>${P ? '' : link('Plan rules', 'go', {to: 'rules'})}</div>${html}</section>`;
  if (P === 'loading') return wrap('<div class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading the week plan</span><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div></div></div>');
  if (P === 'failed') return wrap(note('The week plan could not load.', '', btn('Load again', 'reload', BOTH)));
  if (P === 'offline') return wrap(`<div class="blk">${small(OFFLINE)}</div>`);
  const a = S.asking.week, n = S.none.week, over = [], open = ['week', 'next'].filter(o => S[o] && changing(o));
  if (S.clash) over.push(note('Your week plan was changed on another device', `That was today at ${S.clash}. Your plan was not confirmed, and the present one is shown here.`));
  if (a) over.push(writing(a));
  else if (n) over.push(noPlan(n));
  else if (S.prop) over.push(note('A plan waits for your answer', `${fullDay(Object.keys(S.prop.days).sort()[0])} to ${fullDay(Object.keys(S.prop.days).sort().at(-1))}. Not confirmed yet.`, btn('Open the plan', 'go', BOTH, {to: 'week', id: 'prop'}) + (S.week ? '' : btn('Ask again', 'ask', SMALL))));
  for (const o of open) over.push(note(`Your change to ${o === 'week' ? 'this' : 'next'} week is not confirmed yet`, 'Your confirmed plan counts until you confirm the change.', btn('Open the change', 'edit', BOTH, {of: o})));
  if (S.week) return wrap(over.join('') + saved(S.week, 'week') + (S.next ? `<nav class="te-bands" aria-label="Next week"><button class="te-band" type="button" data-act="go" data-to="week" data-id="next"><span><b>Next week, ${dates(S.next.days)}</b><small>Confirmed. ${counts(S.next.days)}</small></span><span></span></button></nav>` : ''));
  if (!Object.keys(S.aims).length) return wrap(noAim('A week plan'));
  if (over.length) return wrap(over.join(''));
  const checks = S.rules.some(r => r.type !== 'text');
  return wrap(`<div class="blk"><p>${S.past ? 'No plan from today on.' : 'No plan yet.'} Ask for one, and the AI writes it from your records. Nothing counts until you confirm it.</p>${checks ? '' : small('You have no plan rules yet, so the app checks none.')}<div class="te-row">${btn('Ask for a week plan', 'ask', PRIME)}${checks ? '' : btn('Set plan rules', 'go', '', {to: 'rules'})}</div></div>${S.past ? fold('Earlier this week', `${names(S.past)}, as planned`, dayRows(S.past, {recorded})) : ''}`);
}
const counts = days => { const l = Object.values(days), s = l.flat().length; return `${s} ${s === 1 ? 'session' : 'sessions'}, ${l.filter(x => !x.length).length} rest days`; };

// ---------- the rest of Body, as it is today ----------
const hm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
function older() {
  const week = `<section class="nu-week sl-week" aria-labelledby="we-h"><div class="sl-weektop"><h2 class="heading" id="we-h">Last 7 nights</h2><span>8 hours</span></div><div class="te-week" role="group" aria-label="Hours asleep, last 7 nights. The line is 8 hours.">${NIGHTS.map(([d, m], i) => S.late && i === 6 ? [d, 0] : [d, m]).map(([d, m], i) => `<button class="te-day" type="button" data-act="other" data-day="${d}" aria-pressed="${i === 6}" data-sum="${m ? hm(m) : '–'}" aria-label="${d}: ${m ? `${hm(m)} hours asleep` : 'no night yet'}" data-v="--lv:${(m / 480).toFixed(3)}"><span>${d}</span></button>`).join('')}</div></section>`;
  const night = `<section class="sl-night" aria-labelledby="ni-h"><h2 class="heading" id="ni-h">Last night</h2>${S.late ? `<div class="blk">${small('Nothing from your watch for last night yet.')}</div>` : level('night', {h: 460, lv: 310 / 341, top: ['Night 00:39 to 06:20', '5 h 41 min'], fig: '5:10', cap: 'hours asleep, 31 min awake', layers: [['Deep', 48], ['Light', 190], ['REM', 72]].map(([name, v]) => ({w: v, name, num: hm(v)})), label: 'Asleep 5 h 10 min of a night of 5 h 41 min'})}</section>`;
  const rec = `<section class="sl-body te-stack" aria-labelledby="bo-h"><h2 class="heading" id="bo-h">Recovery</h2><div class="te-bands">${band({lv: 0.52, name: 'Sleep score', sub: 'From Garmin', num: 52, of: 'of 100'})}${band({lv: 0.44, name: 'Body Battery on waking', sub: '14 at bedtime', num: 44, of: 'of 100'})}${band({lv: 0, name: 'Heart rate variability', sub: 'Low. Your usual: 52 to 66 ms', num: 45, of: 'ms'})}</div></section>`;
  const row = ([name, d, sub, kcal, facts]) => `<article class="te-meal"><div class="te-meal__top"><h3>${name}</h3><span class="te-num">${kcal} <small>kcal</small></span></div><p class="sl-facts">${facts.map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join('')}</p>${small(`${d}, ${sub}`)}</article>`;
  const train = `<section class="nu-list" aria-labelledby="tr-h"><h2 class="heading" id="tr-h">Training</h2>${S.walk ? row(['Walk', 'Today', '06:45, 24 min', 118, [['Average pulse', 98], ['', '1.9 km']]]) : `<div class="blk">${small('No activity from your watch yet.')}</div>`}</section>`;
  return `<div class="sl-grid">${week}${night}<div class="sl-side">${rec}${train}</div></div>`;
}
VIEW.body = () => {
  const top = head('Body', `<p class="te-small te-soft">Today, ${longDay(TODAY)}. Last sync ${S.late ? 'yesterday at 07:12' : 'today at 07:08'}</p>`);
  return top + block() + (S.problem === 'loading' ? SKEL : S.problem === 'offline' ? `<section class="blk">${small('Your nights and activities show when you’re back online.')}</section>` : older());
};

// ---------- one plan by itself: a proposal, a change, next week ----------
const DAYS_H = '<h2 class="te-sr">The days</h2>';
VIEW.week = () => {
  openEdit(S.id);
  const of = S.id, p = S[of], edit = S.edit?.of === of && S.edit, back = ['Body', 'body'];
  if (!p) return head('Week plan', '', back) + note('This plan is no longer there', '', btn('Open Body', 'go', BOTH, {to: 'body'}));
  const days = edit && of !== 'prop' ? edit.days : p.days, first = Object.keys(days).sort()[0];
  if (of === 'next' && !edit) return head('Next week', `<p class="te-small te-soft">${fullDay(first)} to ${fullDay(shift(first, 6))}</p>`, back) + DAYS_H + saved(p, 'next');
  const bad = check(of, days), new_ = of === 'prop', over = new_ ? [] : overridden([], p.over, days), go_ = bad.length ? 'Confirm anyway' : new_ ? 'Confirm' : 'Confirm the change';
  const hit = new_ && S.week && first < NEXT, kept = Object.fromEntries(Object.entries(S.week?.days || {}).filter(([d]) => d < first && d < NEXT)), many = Object.keys(kept).length, stay = first < NEXT && many ? `${names(kept)} ${many > 1 ? 'stay' : 'stays'}` : '';
  const says = new_ ? [hit ? `Replaces ${names(days)}${stay ? `; ${stay}` : ''}.` : '', !S.week && first === TODAY && todays() ? 'Replaces your confirmed plan for today.' : '', first >= NEXT && S.next ? 'Replaces your confirmed plan for next week.' : ''].filter(Boolean).join(' ') : stay && of === 'week' ? `You can change ${names(days)}; ${stay}.` : '';
  const sub = `<p class="te-small te-soft">${fullDay(first)} to ${fullDay(Object.keys(days).sort().at(-1))}</p><div class="te-row"><span class="te-tag">${new_ ? 'Not confirmed yet' : 'Your change is not confirmed yet'}</span></div>${says ? `<p class="te-small">${says}</p>` : ''}`;
  const act = `<section class="s1-note pl-act">${bad.length ? `<h2>${bad.length > 1 ? 'Rules are broken' : 'A rule is broken'}</h2>${brokenHtml(bad)}${small('You can confirm anyway. The plan then keeps which rule was overridden, and when.')}` : `<h2>${new_ ? 'Is this your plan?' : 'Change the plan?'}</h2>`}${small('The food targets of these days follow the plan once you confirm it.')}<div class="te-row">${btn(go_, 'confirm', BOTH, {of})}${new_ ? btn(edit ? 'Done editing' : 'Edit', edit ? 'edit-done' : 'edit', SMALL, {of}, ' id="pl-edit"') + btn('Reject', 'reject', SMALL) : btn('Discard the change', 'edit-drop', SMALL)}</div></section>`;
  return head(new_ ? 'Week plan' : 'Change the week plan', sub, back) + `<div class="pl-two${bad.length ? ' is-bad' : ''}">${bad.length ? act : ''}<div class="pl-main">${DAYS_H}${dayRows(days, {edit: !!edit, recorded: d => d === TODAY ? recorded(d) : null})}</div><div class="pl-aside">${bad.length ? '' : act}${rulesHtml(S.rules, bad, over)}${new_ ? builtHtml({...p, rules: S.rules}) : ''}</div></div>`;
};

// ---------- asking ----------
let of = 'week', wait = 0;
// Body and Today set the same plan for today (R180): what is confirmed, changed or removed here goes for the day plan too.
const dropDay = () => { if (S.day?.status === 'done') S.day = null; S.kept = null; };
function follow(fresh) {
  const d = dayDone(), l = S.week.days[TODAY];
  if (!d || !l) return;
  if (fresh) return dropDay();
  if (JSON.stringify(d.days[TODAY]) !== JSON.stringify(l)) Object.assign(d, {days: {[TODAY]: copy(l)}, was: null, changed: now(), touched: true});
}
const both = () => weekday(TODAY) < 6;
function askSheet() {
  const o = [['week', `This week from today`, TODAY === SUNDAY ? longDay(TODAY) : daySpan(TODAY, SUNDAY)], ['next', 'Next week', daySpan(NEXT, shift(NEXT, 6))]];
  const had = of === 'week' ? S.week && `Your confirmed plan stays until you confirm the new one.` : S.next && 'Your confirmed plan for next week stays until you confirm the new one.';
  openDialog('Ask for a week plan', `<div class="te-field"><span class="te-legend" id="of-l">Which days</span><div class="ca-seg pl-of" role="radiogroup" aria-labelledby="of-l">${o.map(([v, l, d]) => `<label><input type="radio" name="of" id="of-${v}" value="${v}"${v === of ? ' checked' : ''}><span>${l}<small>${d}</small></span></label>`).join('')}</div></div>${SENT()}${S.rules.some(r => r.type !== 'text') ? '' : small('You have no plan rules yet, so the app checks none.')}${S.prop ? '<p>A plan waits for your answer. When you ask again, that plan is dropped.</p>' : ''}${small(had || 'Nothing counts until you confirm it.')}<div class="te-row">${btn('Write my plan', 'ask-go', PRIME, {of})}${btn('Cancel', 'close')}</div>`);
}
CHANGE.of = el => { of = el.value; askSheet(); };
export const proposal = (which, at = clock()) => {
  const days = which === 'next' ? AHEAD() : REST(), stay = which === 'next' ? [] : stayers(at);
  if (stay.length) days[TODAY] = stay;
  return {days, made: made(which === 'next' ? '1 min 52 s' : '38 s', which === 'next' ? 2 : 1)};
};
Object.assign(ACT, {
  ask: () => { of = both() ? of : 'next'; askSheet(); },
  'ask-go': b => {
    shut(); if (S.asking.week) return go('body');
    of = b.dataset.of; S.prop = S.none.week = null; closeEdit('prop'); S.clash = ''; const mine = S.asking.week = {of, at: clock()};
    go('body'); say('Your week plan is being written.');
    clearTimeout(wait);
    wait = setTimeout(() => { if (S.asking.week !== mine) return; S.asking.week = null; S.prop = proposal(mine.of, mine.at); if (S.view === 'body') render(); toast('Your week plan is written', 'It waits for your answer in Body.'); }, 5000);
  },
  edit: b => { const o = b.dataset.of; openEdit(o, () => o === 'prop' ? {of: o} : {of: o, days: copy(ahead(S[o].days))}); if (S.view === 'week' && o === 'prop') render(); else go('week', o); },
  'edit-done': () => { closeEdit(S.edit.of); render(); }, 'edit-drop': () => { closeEdit(S.edit.of); go('body'); toast('Discarded', 'Your confirmed plan stays as it was.'); },
  confirm: b => {
    const o = b.dataset.of, days = o === 'prop' ? S.prop.days : S.edit.days, bad = check(o, days), into = Object.keys(days).sort()[0] >= NEXT ? 'next' : 'week', old = S[into], over = overridden(bad, o === 'prop' ? [] : old.over, days);
    S[into] = {...(o === 'prop' ? {made: S.prop.made, at: now()} : old), days: {...(into === 'week' ? S.past : {}), ...old?.days, ...settled(days)}, rules: copy(S.rules), over, ...(o === 'prop' ? {} : {changed: now()})};
    if (into === 'week') { S.past = null; follow(o === 'prop'); }
    closeEdit(o, into, 'day'); S.clash = S.dayClash = ''; if (o === 'prop') S.prop = null;
    go('body'); toast('Confirmed', bad.length ? `The plan keeps that you overrode ${bad.length > 1 ? `${bad.length} rules` : 'a rule'}.` : 'The food targets of these days follow the plan.');
  },
  reject: () => { S.prop = null; closeEdit('prop'); go('body'); toast('Rejected', S.week ? 'Your confirmed plan stays as it is.' : 'No plan is saved.'); },
  remove: b => { const o = b.dataset.of, days = ahead(S[o].days); openDialog('Remove the plan?', `<p>This removes the plan from ${fullDay(Object.keys(days).sort()[0])} on.</p>${small(`${o === 'week' && weekday(TODAY) ? 'Earlier days keep their plan and their food targets. ' : ''}${o === 'week' && dayDone() ? 'Today’s confirmed day plan goes too. ' : ''}From then on the food targets follow the day types in Settings.`)}<div class="te-row">${btn('Remove the plan', 'remove-yes', ' te-btn--danger', {of: o})}${btn('Keep the plan', 'close', PRIME)}</div>`); },
  'remove-yes': b => { const o = b.dataset.of; const past = Object.fromEntries(Object.entries(S[o].days).filter(([d]) => d < TODAY)); if (o === 'week') { S.past = Object.keys(past).length ? past : null; dropDay(); closeEdit('day'); S.clash = S.dayClash = ''; } S[o] = null; closeEdit(o); shut(); go('body'); toast('Removed', 'The food targets follow Settings from now on.'); },
});
