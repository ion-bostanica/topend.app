// D1 the Goals part (weight, goals, habits, one goal, one habit) and D2 its forms and sheets.
import {n, plural} from '../app/js/log.js';
import {MEASURES, DAYS, TODAY, shift, apart, monday, weekday, day, longDay, val, unit, full, nameOf, lineAt, judge, weekOf, weeksOf, streakOf, weekWord, weekSub, one, hm} from './data.js';
import {S, VIEW, ACT, FORM, CHANGE, $, esc, btn, link, head, small, note, lines, field, text, seg, PRIME, SMALL, BOTH, SKEL, openDialog, shut, toast, done, render, go, say, unsentHtml, keep, INPUT} from './bits.js';

const goal = () => S.goals.find(g => g.id === S.id), habit = () => S.habits.find(h => h.id === S.id);
const weights = () => S.series.weight, dates = () => Object.keys(weights()).sort(), lastDate = () => dates().at(-1);
const mean = l => l.reduce((a, b) => a + b, 0) / l.length;
export const lately = () => { const l = dates().filter(x => x > shift(TODAY, -14)); return {k: l.length, avg: l.length ? mean(l.map(x => weights()[x])) : null}; };
const when = date => date === TODAY ? 'today' : longDay(date);

// ---------- the chart: a straight line, its margin, the values, their average ----------
function chart(g, j) {
  const W = 320, H = 150, all = j.dates.map(x => j.data[x]), end = g.end, span = apart(g.from, end), ends = [g.keep ? g.target : g.start, g.target].flatMap(v => [v - j.margin, v + j.margin]);
  const lo = Math.min(...ends, ...all) - j.margin * 0.1, hi = Math.max(...ends, ...all) + j.margin * 0.1, x = d => (Math.min(span, apart(g.from, d)) / span * W).toFixed(1), y = v => (H - (v - lo) / (hi - lo) * H).toFixed(1), a = lineAt(g, g.from), b = lineAt(g, end), M = j.margin;
  const dots = j.dates.map(d => `<circle class="go-dot" cx="${x(d)}" cy="${y(j.data[d])}" r="${j.dates.length > 25 ? 2.4 : 3.2}"/>`).join('');
  const seen = j.used.filter(d => d >= g.from), avg = j.now != null && seen.length > 1 ? `<line class="go-avg" x1="${x(seen[0])}" y1="${y(j.now)}" x2="${x(seen.at(-1))}" y2="${y(j.now)}"/>` : '';
  const down = b <= a, from = `<span><b>${full(g, g.keep ? g.target : g.start)}</b>${day(g.from)}</span>`, to = `<span><b>${full(g, g.target)}</b>${day(end)}</span>`, hole = '<span></span>';
  const label = `${nameOf(g)} from ${full(g, g.start)} on ${day(g.from)} to ${full(g, g.target)} on ${day(end)}. ${j.now == null ? 'No value yet.' : `${g.m === 'own' ? 'Last entry' : 'Average now'} ${full(g, j.now)}, the line ${full(g, j.line)}.`}`;
  return `<figure class="go-chart"><div class="go-ends">${down ? from + hole : hole + to}</div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}"><polygon class="go-area" points="0,${y(a + M)} ${W},${y(b + M)} ${W},${y(b - M)} 0,${y(a - M)}"/>${j.over ? '' : `<line class="go-now" x1="${x(TODAY)}" y1="0" x2="${x(TODAY)}" y2="${H}"/>`}<line class="go-rule" x1="0" y1="${y(a)}" x2="${W}" y2="${y(b)}"/>${dots}${avg}</svg><div class="go-ends">${down ? hole + to : from + hole}</div>
<figcaption class="go-key te-soft"><span><i></i>${g.keep ? 'Wanted' : 'The line'}</span><span><i class="is-area"></i>${g.keep ? 'Give or take' : 'Margin'}</span><span><i class="is-dot"></i>${g.m === 'own' ? 'Your entries' : g.m === 'weight' ? 'Weigh-ins' : 'Days'}</span>${avg ? '<span><i class="is-avg"></i>14-day average</span>' : ''}</figcaption></figure>`;
}
const tagOf = j => `<span class="te-tag${j.s === 'off' || j.s === 'not' ? ' te-tag--over' : ['reached', 'early'].includes(j.s) ? ' te-tag--on' : ''}">${j.word}</span>`;
const srcWord = g => ({weight: 'Weigh-ins', own: 'Entries'})[g.m] || 'Values';
function evidence(g, j) {
  const off = Math.abs(j.now - j.line), u = v => full(g, v), side = j.now > j.line ? 'above' : 'below', own = g.m === 'own', it = own ? 'Your last entry' : 'The average', end = own ? 'Your last entry' : 'The average at the end';
  if (j.s === 'stop') return S.stopped || 'Garmin is not connected any more, so no new nights arrive. What is saved stays.';
  if (j.s === 'none' && own && j.over) return j.last ? `The last entry up to ${longDay(g.end)} is from ${longDay(j.last)}, more than 30 days before it.` : `No entry up to ${longDay(g.end)}.`;
  if (j.s === 'none') return g.m === 'own' ? (j.last ? `The last entry is from ${longDay(j.last)}, more than 30 days ago.` : 'No entry yet.') : `${srcWord(g)} on ${j.used.length} of the last 14 days. It takes ${j.need}.`;
  if (j.s === 'early') return `${it} is at ${u(j.now)}, so the target of ${u(g.target)} is reached before ${day(g.end)}.`;
  if (j.s === 'reached') return own || g.keep ? `${end} was ${u(j.now)}. The target was ${u(g.target)}.` : `${end} was ${u(j.now)}. The line was at ${u(j.line)} over the same days.`;
  if (j.s === 'not') return own || g.keep ? `${end} was ${u(j.now)}, ${g.keep ? `${Math.round(Math.abs(j.now - g.target))} min` : u(Math.abs(j.now - g.target))} from the target of ${u(g.target)}.` : `${end} was ${u(j.now)}, ${u(off)} ${side} the line.`;
  if (j.s === 'stalled') return `It moved ${j.moved > 0.05 ? u(j.moved) : 'nothing'} in 28 days, and the line asked for ${u(j.asked)}.`;
  if (g.keep) return off <= j.margin ? `The average is ${u(j.now)}. Wanted is ${u(g.target)}, give or take ${j.margin} min.` : `The average is ${u(j.now)}, more than ${j.margin} min from the ${u(g.target)} you want.`;
  return off < 0.05 ? `${it} is on the line.` : `${it} is ${u(off)} ${side} the line, ${off <= j.margin ? 'within' : 'outside'} the margin of ${u(j.margin)}.`;
}

function movedWord(g, j) {
  const was = mean(j.dates.filter(x => x < shift(TODAY, -27) && x >= shift(TODAY, -41)).map(x => j.data[x])), by = +Math.abs(j.moved).toFixed(1);
  return by ? `${j.now < was ? 'down' : 'up'} ${full(g, by)}` : 'not at all';
}

// ---------- the Goals part ----------
function weightHtml() {
  const l = lastDate(), a = lately(), pend = S.unsent.find(u => u.kg);
  if (!l) return `<section class="go-sec" aria-labelledby="we-h"><h2 class="heading" id="we-h">Weight</h2>${small('No weigh-in yet.')}<div class="te-row">${btn('Log weight', 'weigh', BOTH)}</div></section>`;
  return `<section class="go-sec" aria-labelledby="we-h"><h2 class="heading" id="we-h">Weight</h2><p class="go-fig"><span class="figure-md">${(+weights()[l]).toFixed(1)}</span><b>kg</b><span class="te-small te-soft">${when(l)}</span></p>
${small(a.k >= 3 ? `The average of the last 14 days is ${a.avg.toFixed(1)} kg. Your food targets use the last weigh-in.` : `${plural(a.k, 'weigh-in', 'weigh-ins')} in the last 14 days. An average takes 3. Your food targets use the last weigh-in.`)}
<div class="te-row">${btn('Log weight', 'weigh', BOTH)}${link('All weigh-ins', 'weighs')}</div></section>`;
}
function goalBand(g) {
  const j = judge(g, S.series), now = j.now == null ? 'No value yet' : `${full(g, j.now)} now`;
  return `<button class="te-band go-band" type="button" data-act="go" data-to="goal" data-id="${g.id}" data-v="--lv:${(['early', 'reached'].includes(j.s) ? 1 : j.done).toFixed(3)};--due:${j.due.toFixed(3)}">${j.due && !j.over ? '<i class="go-due"></i>' : ''}<span><b>${esc(nameOf(g))}</b><small>${now}, ${g.keep ? `keep ${full(g, g.target)}` : `${full(g, g.target)} by ${day(g.end)}`}</small></span><span>${tagOf(j)}</span></button>`;
}
const PIP = {kept: ['is-kept', '✓', 'kept'], missed: ['', '–', 'missed'], none: ['', '?', 'not enough data']};
function pips(h) {
  const l = weeksOf(h).slice(0, 4);
  return `<span class="go-pips" role="img" aria-label="The four weeks before: ${l.map(w => PIP[w.s][2]).join(', ')}">${l.map(w => `<span class="go-pip ${PIP[w.s][0]}">${PIP[w.s][1]}</span>`).join('')}</span>`;
}
function habitBand(h) {
  const w = weekOf(h, 4), k = streakOf(h);
  return `<button class="te-band go-band" type="button" data-act="go" data-to="habit" data-id="${h.id}" data-v="--lv:${h.stop ? 0 : Math.min(1, w.k / w.want).toFixed(3)}"><span><b>${esc(h.text)}</b><small>${h.stop ? 'No new data' : weekSub(h, w)}</small><small>${pips(h)}</small></span><span><span><i>${k}</i><small>${k === 1 ? 'week' : 'weeks'} kept</small></span></span></button>`;
}
const endedHtml = () => S.ended.length ? `<details class="te-fold"><summary><span><b>Ended</b><small>${plural(S.ended.length, 'goal or habit', 'goals and habits')}</small></span></summary><div><ul class="go-rows">${S.ended.map(e => `<li style="padding-inline:0"><span><b>${e.name}</b><small>${e.sub}</small></span>${link('Remove', 'remove', {what: e.name}, `Remove ${e.name}`)}</li>`).join('')}</ul></div></details>` : '';
VIEW.goals = () => {
  const h = 'Goals';
  if (S.problem === 'loading') return head(h) + SKEL;
  if (S.problem === 'failed') return head(h) + note('Goals could not load.', '', btn('Load again', 'reload', BOTH));
  if (S.problem === 'offline') return head(h) + unsentHtml('goals') + `<section class="go-sec">${small('Your goals and habits show when you’re back online. You can still log your weight.')}<div class="te-row">${btn('Log weight', 'weigh', BOTH)}</div></section>`;
  if (S.problem === 'erased') return head(h) + `<div class="go-grid">${weightHtml()}<div class="te-empty"><b class="te-fig" aria-hidden="true">0</b><h2>Goals and habits are erased</h2><p>Your weigh-ins stay: they belong to your targets. You can undo the erase until ${longDay(shift(TODAY, 7))}.</p><div class="te-row">${btn('Open Settings', 'go', PRIME, {to: 'settings'})}</div></div></div>`;
  const goals = S.goals.length ? `<div class="te-bands">${S.goals.map(goalBand).join('')}</div><p class="te-small te-soft">The mark at the foot of a goal is where it should be today.</p>` : small('Pick something TopEnd measures already, a number to reach and a day. TopEnd then shows whether you are on the way.');
  const habits = S.habits.length ? `<div class="te-bands">${S.habits.map(habitBand).join('')}</div>` : small('Something you want to do every week. TopEnd checks it from your meals, nights and activities, or you tick it.');
  return head(h) + unsentHtml('goals') + `<div class="go-grid">${weightHtml()}
<section class="go-sec" aria-labelledby="go-h"><div class="go-head"><h2 class="heading" id="go-h">Goals</h2>${S.goals.length > 1 ? link('Change the order', 'order', {of: 'goals'}, 'Change the order of goals') : ''}</div>${goals}<div class="te-row">${btn('New goal', 'goal-new', SMALL)}</div></section>
<div class="go-sec" style="gap:var(--space-5)"><section class="go-sec" style="padding:0" aria-labelledby="ha-h"><div class="go-head"><h2 class="heading" id="ha-h">Habits</h2>${S.habits.length > 1 ? link('Change the order', 'order', {of: 'habits'}, 'Change the order of habits') : ''}</div>${habits}<div class="te-row">${btn('New habit', 'habit-new', SMALL)}</div></section>${endedHtml()}</div></div>`;
};

// ---------- one goal ----------
VIEW.goal = () => {
  const g = goal(), j = judge(g, S.series), own = g.m === 'own', u = v => full(g, v), missing = j.days.filter(x => !j.used.includes(x));
  const counted = own ? (j.last ? `The entry of ${longDay(j.last)}` : 'None') : `${j.used.length} of the last ${j.days.length} days`;
  const left = own || !missing.length || ['reached', 'not', 'stop'].includes(j.s) ? '' : small(g.m === 'weight' ? 'Days without a weigh-in are left out.' : `Left out: ${missing.length > 4 ? `${missing.length} days` : missing.map(x => day(x)).join(', ')}, ${g.m === 'sleep' ? 'no night from your watch' : 'no meals, or not over yet'}.`);
  const log = j.over ? '' : own ? btn('Log a number', 'number', PRIME) : g.m === 'weight' ? btn('Log weight', 'weigh', PRIME) : '';
  return head(esc(nameOf(g)), `<div class="nu-sub">${tagOf(j)}<span class="te-small te-soft">${g.keep ? `Keep ${u(g.target)} until ${day(g.end)}` : `${u(g.target)} by ${day(g.end)}`}</span></div>`, ['Goals', 'goals'])
    + unsentHtml('goal') + `<div class="go-two"><div class="go-sec"><p class="body-strong">${evidence(g, j)}</p>${chart(g, j)}${j.s === 'stop' ? `<div class="te-row">${btn('Open Settings', 'go', BOTH, {to: 'settings'})}</div>` : ''}</div>
<section class="go-sec" aria-labelledby="ev-h"><h2 class="heading" id="ev-h">What it rests on</h2>${lines([j.now != null && [own ? 'Your last entry' : 'Average', u(j.now)], !g.keep && [own ? 'The line on that day' : 'The line over those days', u(+j.line.toFixed(1))], [g.keep ? 'Give or take' : 'Margin', g.keep ? `${g.keep} min` : u(+j.margin.toFixed(1))], j.moved != null && !g.keep && apart(g.from, TODAY) >= 28 && j.s !== 'none' && ['Moved in 28 days', movedWord(g, j)], ['Counted', counted]])}${left}
${g.was ? `<details class="te-fold" style="margin:0 var(--inset)"><summary><span><b>Earlier versions</b><small>Changed on ${day(g.changed)}</small></span></summary><div>${lines([[`From ${day(g.was.from)}`, `${u(g.was.target)} by ${day(g.was.end)}`]])}</div></details>` : ''}
<div class="te-row">${log}${btn('Change', 'goal-change')}</div><div class="te-row">${own ? link('All entries', 'numbers') : ''}${link(j.over ? 'Move to Ended' : 'Finish or stop', 'end', {what: nameOf(g)})}${link('Remove', 'remove', {what: nameOf(g)})}</div></section></div>`;
};

// ---------- one habit ----------
const MARK = {y: ['is-y', '✓', 'done'], n: ['', '–', 'not done'], '?': ['', '?', 'not enough data'], '.': ['is-ahead', '', 'still ahead']};
function weekHtml(h, w) {
  const hand = h.m === 'hand', end = shift(w.from, 6), title = w.running ? 'This week' : `${day(w.from)} to ${day(end)}`;
  const cells = w.cells.map((c, i) => {
    const today = c.date === TODAY, [cls, sign, word] = MARK[c.w], cl = `go-day ${cls}${today ? ' is-today' : ''}`, lab = `${longDay(c.date)}: ${today && c.w === '.' ? 'not over yet' : word}`;
    return hand && c.date <= TODAY ? `<button class="${cl}" type="button" data-act="tick" data-id="${h.id}" data-day="${c.date}" aria-pressed="${c.w === 'y'}" aria-label="${longDay(c.date)}"><i aria-hidden="true">${c.w === '.' ? '' : sign}</i>${DAYS[i]}</button>` : `<span class="${cl}" role="img" aria-label="${lab}"><i aria-hidden="true">${sign}</i>${DAYS[i]}</span>`;
  }).join('');
  return `<div class="go-week"><p class="go-week__top"><b>${title}</b><span>${w.running ? weekWord(w) : `${weekWord(w)}, ${w.k} of ${w.want}`}</span></p><div class="go-days">${cells}</div></div>`;
}
VIEW.habit = () => {
  const h = habit(), w = weekOf(h, 4), k = streakOf(h), hand = h.m === 'hand', list = h.sessions?.filter(s => s.date >= shift(monday(TODAY), -7)).sort((a, b) => b.date.localeCompare(a.date)), twice = h.sessions?.find(s => s.src === 'hand' && h.sessions.some(o => o !== s && o.date === s.date && o.src === 'watch'));
  const aim = h.total ? `${h.total} ${h.unit[1]} a week` : h.want === 7 ? 'Every day' : `${h.want} days a week`;
  const stop = h.stop ? note('No new data', h.stop, btn('Open Settings', 'go', BOTH, {to: 'settings'})) : '', dark = weeksOf(h).some(x => x.s === 'none') ? small('A week without enough data does not add to the weeks kept, and does not break them.') : '';
  const double = twice ? note('The watch has this session too', `On ${longDay(twice.date)} you added ${twice.min} min by hand, and the watch recorded a session. Both count now.`, btn('Remove the one I added', 'session-drop', BOTH, {id: twice.id}) + btn('Keep both', 'session-both', SMALL)) : '';
  const sessions = list ? `<section class="go-sec" aria-labelledby="se-h"><h2 class="heading" id="se-h">Sessions since ${day(shift(monday(TODAY), -7))}</h2><ul class="go-rows">${list.map(s => `<li><span><b>${longDay(s.date)}</b><small>${s.min} min, ${s.src === 'watch' ? 'from your watch' : 'added by you'}</small></span>${s.src === 'hand' ? link('Remove', 'session-drop', {id: s.id}, `Remove the session of ${longDay(s.date)}`) : ''}</li>`).join('')}</ul>${small('A session you add counts for this habit only. Your calorie target stays as it is.')}</section>` : '';
  return head(esc(h.text), `<div class="nu-sub"><span class="te-tag">${aim}</span><span class="te-small te-soft">${h.src}</span></div>`, ['Goals', 'goals']) + stop + double + unsentHtml('habit')
    + `<div class="go-two"><section class="go-sec go-track" aria-labelledby="wk-h"><p class="go-fig"><span class="figure-md">${k}</span><b>${k === 1 ? 'week' : 'weeks'} kept in a row</b></p>${h.stop ? '' : small(`${weekSub(h, w)}.`)}<h2 class="te-sr" id="wk-h">The last five weeks</h2><div class="go-weeks">${weeksOf(h).reverse().map(x => weekHtml(h, x)).join('')}</div>${dark}${hand ? small('Press a day to tick it, or to clear it. A day without a tick counts as not done.') : ''}${h.next ? small(h.next) : ''}</section>
${sessions}<section class="go-sec"><div class="te-row">${h.sessions ? btn('Add a session', 'session', PRIME) : ''}${btn('Change', 'habit-change')}</div><div class="te-row">${link('Finish or stop', 'end', {what: h.text})}${link('Remove', 'remove', {what: h.text})}</div></section></div>`;
};
export function tick(id, date) {
  const h = S.habits.find(x => x.id === id), i = 4 + Math.round((apart(monday(TODAY), monday(date))) / 7), k = weekday(date), w = h.weeks[i], was = w[k] === 'y';
  h.weeks[i] = w.slice(0, k) + (was ? (date === TODAY ? '.' : 'n') : 'y') + w.slice(k + 1);
  if (S.off) keep({what: `${h.text}, ${date === TODAY ? 'today' : longDay(date)}: ${was ? 'cleared' : 'done'}`, of: id, same: id + date});
  render(); say(`${h.text}, ${longDay(date)}: ${was ? 'cleared' : 'done'}. ${weekSub(h)}.`);
}
Object.assign(ACT, {
  tick: b => tick(b.dataset.id, b.dataset.day),
  'session-drop': b => { const h = habit(); h.sessions = h.sessions.filter(s => s.id !== b.dataset.id); render(); toast('Session removed', `${weekSub(h)}.`); },
  'session-both': () => { habit().sessions.forEach(s => { if (s.src === 'hand') s.src = 'hand '; }); render(); toast('Both stay', 'They count as two sessions.'); },
});

// ---------- sheets: weight, numbers, sessions ----------
const F = (o = {}) => { S.F = {v: {}, errs: {}, ...o}; };
const foot = (label, extra = '') => `<div class="te-row"><button class="te-btn te-btn--primary" type="submit" id="go-save"${S.F.busy ? ' aria-disabled="true"' : ''}>${S.F.busy ? 'Saving' : label}</button>${extra || btn('Cancel', 'close')}</div>`;
const down = () => S.F.down ? `<div class="s1-note" style="margin:0" role="alert"><h2>Could not save</h2>${small('TopEnd can’t reach its server. Your entries stay here.')}</div>` : '';
const weighHint = () => {
  const {v, edit} = S.F, was = weights()[v.date], back = v.date < lastDate();
  return v.date !== edit && was != null ? `${longDay(v.date)} has ${(+was).toFixed(1)} kg already. Saving replaces it.` : back ? 'Food targets of the days after it change too, up to the next weigh-in.' : 'One weigh-in counts per day.';
};
export function weighSheet() {
  const {v, errs: e, edit} = S.F, hint = weighHint();
  openDialog(edit ? 'Change a weigh-in' : 'Log weight', `<form class="te-stack" data-form="weigh" novalidate>${down()}${field('kg', 'Weight in kg', text('kg', v.kg, e.kg, ' inputmode="decimal" autocomplete="off"', false), '', e.kg)}${field('we-date', 'Day', text('we-date', v.date, e.date, ` type="date" max="${TODAY}"`), hint, e.date)}${foot('Save', edit ? btn('Remove', 'weigh-drop') : '')}</form>`);
}
// A day is typed part by part, so only the hint under it changes; the sheet stays as it is.
CHANGE['we-date'] = el => { S.F.v.date = el.value; $('#we-date-h').textContent = weighHint(); };
const parse = s => { const v = +String(s).trim().replace(',', '.'); return String(s).trim() && isFinite(v) ? v : null; };
FORM.weigh = () => {
  const v = S.F.v = {kg: $('#kg').value, date: $('#we-date').value}, kg = parse(v.kg);
  S.F.errs = {...(kg == null || kg < 30 || kg > 300 ? {kg: 'Enter a weight between 30 and 300 kg.'} : {}), ...(!v.date ? {date: 'Pick a day.'} : v.date > TODAY ? {date: 'That day is still ahead.'} : {})};
  if (Object.keys(S.F.errs).length) { weighSheet(); return; }
  if (S.off) { keep({what: `Weight, ${kg.toFixed(1)} kg, ${when(v.date)}`, of: S.view === 'goal' ? S.id : ''}); done('Kept on this device', 'It counts once it is sent.'); return; }
  const past = v.date < lastDate();
  if (S.F.edit && S.F.edit !== v.date) delete weights()[S.F.edit];
  weights()[v.date] = kg;
  done('Weight saved', past ? `Food targets from ${longDay(v.date)} up to the next weigh-in changed with it.` : `${kg.toFixed(1)} kg, ${when(v.date)}. Your food targets follow.`);
};
const weighs = (k = 12) => openDialog('All weigh-ins', `${small('One per day. Your food targets use the last one on or before their day.')}<ul class="go-rows">${dates().reverse().slice(0, k).map(x => `<li><span><b>${(+weights()[x]).toFixed(1)} kg</b><small>${longDay(x)}</small></span>${link('Change', 'weigh-edit', {day: x}, `Change the weigh-in of ${longDay(x)}`)}</li>`).join('')}</ul>${dates().length > k ? `<div class="te-row">${link(`Show ${dates().length - k} more`, 'weighs-all')}</div>` : ''}`);
function numberSheet() {
  const {v, errs: e} = S.F, g = goal();
  openDialog(`Log a number: ${esc(nameOf(g))}`, `<form class="te-stack" data-form="number" novalidate>${field('num', `Value in ${unit(g)}`, text('num', v.num, e.num, ' inputmode="decimal" autocomplete="off"', false), '', e.num)}${field('nu-date', 'Day', text('nu-date', v.date, '', ` type="date" max="${TODAY}"`, false))}${foot('Save')}</form>`);
}
FORM.number = () => { const v = S.F.v = {num: $('#num').value, date: $('#nu-date').value}, x = parse(v.num); if (x == null) { S.F.errs = {num: 'Enter a number.'}; numberSheet(); return; } const g = goal(); if (S.off) { keep({what: `${nameOf(g)}, ${full(g, x)}, ${when(v.date)}`, of: g.id}); done('Kept on this device', 'It counts once it is sent.'); return; } (S.series[g.key] ||= {})[v.date] = x; done('Saved', `${full(g, x)}, ${when(v.date)}.`); };
const sessionHint = () => { const {v} = S.F, there = habit().sessions.find(s => s.date === v.date); return there ? `${longDay(v.date)} has a session of ${there.min} min already. This one counts beside it.` : 'It counts for this habit only. Your calorie target stays as it is.'; };
function sessionSheet() {
  const {v, errs: e} = S.F, h = habit();
  openDialog(`Add a session: ${esc(h.text)}`, `<form class="te-stack" data-form="session" novalidate>${field('se-date', 'Day', text('se-date', v.date, '', ` type="date" max="${TODAY}"`, false))}${field('min', 'Minutes', text('min', v.min, e.min, ' inputmode="numeric" autocomplete="off"'), sessionHint(), e.min)}${foot('Add')}</form>`);
}
CHANGE['se-date'] = el => { S.F.v.date = el.value; $('#min-h').textContent = sessionHint(); };
FORM.session = () => { const v = S.F.v = {min: $('#min').value, date: $('#se-date').value}, x = parse(v.min); if (!x || x < 1 || x > 600) { S.F.errs = {min: 'Enter 1 to 600 minutes.'}; sessionSheet(); return; } const h = habit(); if (S.off) { keep({what: `${h.text}, ${Math.round(x)} min, ${when(v.date)}`, of: h.id}); done('Kept on this device', 'It counts once it is sent.'); return; } h.sessions.push({id: `n${h.sessions.length}`, date: v.date, min: Math.round(x), src: 'hand'}); done('Session added', `${weekSub(h)}.`); };
function orderSheet(of) {
  const l = S[of];
  openDialog(`The order of ${of}`, `<ul class="go-rows">${l.map((x, i) => { const t = of === 'goals' ? nameOf(x) : x.text; return `<li><span><b>${esc(t)}</b></span><span class="te-row">${btn('Up', 'move', SMALL, {of, item: x.id, by: -1}, ` aria-label="Move ${esc(t)} up"${i ? '' : ' disabled'}`)}${btn('Down', 'move', SMALL, {of, item: x.id, by: 1}, ` aria-label="Move ${esc(t)} down"${i < l.length - 1 ? '' : ' disabled'}`)}</span></li>`; }).join('')}</ul><div class="te-row">${btn('Done', 'close', PRIME)}</div>`);
}
const endSheet = what => openDialog(`Finish or stop “${esc(what)}”?`, `<p>It moves under Ended and is not counted any further.</p>${small('Everything saved for it stays.')}<div class="te-row">${btn('Finished', 'end-yes', PRIME, {what, how: 'Finished'})}${btn('Stopped', 'end-yes', '', {what, how: 'Stopped'})}${btn('Keep going', 'close')}</div>`);
const removeSheet = what => openDialog(`Remove “${esc(what)}”?`, `<p>It goes from every screen.</p>${small('TopEnd keeps it saved, and in your export, until you erase goals and habits in Settings. To keep it in view, finish or stop it instead.')}<div class="te-row">${btn('Remove', 'remove-yes', ' te-btn--danger', {what})}${btn('Keep it', 'close', PRIME)}</div>`);
const drop = what => { S.goals = S.goals.filter(g => nameOf(g) !== what); S.habits = S.habits.filter(h => h.text !== what); S.ended = S.ended.filter(e => e.name !== what); S.view = 'goals'; };
Object.assign(ACT, {
  weigh: () => { F({v: {kg: '', date: TODAY}}); weighSheet(); setTimeout(() => $('#kg')?.focus()); }, weighs: () => weighs(), 'weighs-all': () => weighs(999),
  'weigh-edit': b => { F({edit: b.dataset.day, v: {date: b.dataset.day, kg: (+weights()[b.dataset.day]).toFixed(1)}}); weighSheet(); },
  'weigh-drop': () => openDialog(dates().length < 2 ? 'This is your only weigh-in' : `Remove the weigh-in of ${longDay(S.F.edit)}?`, dates().length < 2 ? `<p>Your food targets need a weight, so it can’t be removed. Change it instead.</p><div class="te-row">${btn('Change it', 'weigh-back', PRIME)}</div>` : `<p>Food targets from that day up to the next weigh-in change with it.</p><div class="te-row">${btn('Remove', 'weigh-drop-yes', ' te-btn--danger')}${btn('Keep it', 'close', PRIME)}</div>`),
  'weigh-back': () => weighSheet(), 'weigh-drop-yes': () => { delete weights()[S.F.edit]; done('Weigh-in removed', 'Your food targets use the one before it.'); },
  number: () => { F({v: {num: '', date: TODAY}}); numberSheet(); setTimeout(() => $('#num')?.focus()); },
  numbers: () => { const g = goal(), d = S.series[g.key] || {}; openDialog(`All entries: ${esc(nameOf(g))}`, `<ul class="go-rows">${Object.keys(d).sort().reverse().map(x => `<li><span><b>${full(g, d[x])}</b><small>${longDay(x)}</small></span>${link('Remove', 'number-drop', {day: x}, `Remove the entry of ${longDay(x)}`)}</li>`).join('')}</ul>`); },
  'number-drop': b => { delete S.series[goal().key][b.dataset.day]; done('Entry removed', longDay(b.dataset.day)); },
  session: () => { F({v: {min: '', date: TODAY}}); sessionSheet(); setTimeout(() => $('#min')?.focus()); },
  order: b => orderSheet(b.dataset.of), move: b => { const l = S[b.dataset.of], i = l.findIndex(x => x.id === b.dataset.item), k = i + +b.dataset.by; [l[i], l[k]] = [l[k], l[i]]; render(); orderSheet(b.dataset.of); const two = [...document.querySelectorAll(`[data-item="${b.dataset.item}"]`)]; (two.find(x => x.dataset.by === b.dataset.by && !x.disabled) || two.find(x => !x.disabled)).focus(); say(`Moved to place ${k + 1}.`); },
  end: b => endSheet(b.dataset.what), remove: b => removeSheet(b.dataset.what),
  'end-yes': b => { const {what, how} = b.dataset; drop(what); S.ended.unshift({name: what, sub: `${how} today`}); done(how, `“${what}” is under Ended.`); $('#s1-h').focus(); },
  'remove-yes': b => { drop(b.dataset.what); done('Removed', `“${b.dataset.what}” is off every screen.`); $('#s1-h').focus(); },
});

// ---------- the form for a goal ----------
const GROUPS = [...new Set(Object.values(MEASURES).map(m => m.group))];
const pick = (id, on, list, extra = '') => `<select class="te-input" id="${id}"${extra}>${list}</select>`.replace(`value="${on}"`, `value="${on}" selected`);
const measures = (on, hand) => (hand ? '<option value="hand">I tick it myself</option>' : '') + GROUPS.map(g => `<optgroup label="${g}">${Object.entries(MEASURES).filter(([k, m]) => m.group === g && !(hand && k === 'own')).map(([k, m]) => `<option value="${k}">${m.name}</option>`).join('')}</optgroup>`).join('');
const KINDS = ['Yoga', 'Strength', 'Run', 'Walk', 'Cycling', 'Any training'], HOW = [['sessions', 'Sessions'], ['min', 'Minutes'], ['km', 'Distance'], ['kcal', 'Energy'], ['load', 'Load']];
const PLANS = ['Creatine', 'Vitamin D', 'Skin care', 'Teeth'];
const opts = l => l.map(x => Array.isArray(x) ? `<option value="${x[0]}">${x[1]}</option>` : `<option value="${x}">${x}</option>`).join('');
const more = v => v.m === 'training' ? `<div class="set2">${field('kind', 'Kind', pick('kind', v.kind, opts(KINDS)))}${field('how', 'Counted in', pick('how', v.how, opts(HOW)))}</div>` : v.m === 'plan' ? field('plan', 'Plan or routine', pick('plan', v.plan, opts(PLANS))) : '';
const unitNow = v => v.m === 'own' ? v.unit || '' : v.m === 'training' ? ({sessions: 'sessions', min: 'min', km: 'km', kcal: 'kcal', load: 'points of load'})[v.how || 'sessions'] : MEASURES[v.m].unit;
const nowOf = v => ({weight: lately().avg?.toFixed(1), protein: '126', sleep: '7:27', energy: '2,310', bedtime: '23:12', training: v.how === 'sessions' || !v.how ? '2.5' : ''})[v.m];
const startOf = () => S.F.edit ? val(goal(), judge(goal(), S.series).now ?? goal().start) : nowOf(S.F.v);
VIEW.goalForm = () => {
  const {v, errs: e, edit} = S.F, m = MEASURES[v.m], timed = m.time || m.clock, u = unitNow(v), per = m.per ? ` ${m.per}` : '', now = startOf(), kind = timed ? ' type="time"' : ' inputmode="decimal" autocomplete="off"';
  const start = edit ? small(`The new line starts today at ${now} ${u}, where it stands now. The earlier version stays in view.`) : now ? small(`It starts today at ${now}${u ? ` ${u}` : ''}${per}, ${v.m === 'training' ? 'the average of the last 4 weeks' : 'the average of the last 14 days'}.`) : v.m === 'own' || !now ? field('start', `Where it stands now${u ? `, in ${esc(u)}` : ''}`, text('start', v.start, e.start, kind, false), '', e.start) : '';
  const what = edit ? '' : field('m', 'What to measure', pick('m', v.m, measures(v.m))) + more(v) + (v.m === 'own' ? `<div class="set2">${field('own', 'Its name', text('own', v.own, e.own, ' maxlength="60"', false), '', e.own)}${field('unit', 'Unit', text('unit', v.unit, '', ' maxlength="20"', false))}</div>` : '');
  return head(edit ? `Change: ${esc(edit)}` : 'New goal', '', ['Goals', 'goals']) + `<form class="go-form" data-form="goal" novalidate>${down()}${what}
${edit ? '' : seg('type', 'What you want', [['reach', 'Reach a number'], ['keep', 'Keep a number']], v.type)}
${v.type === 'keep' ? `<div class="set2">${field('target', `Number${u ? ` in ${esc(u)}` : ''}${per}`, text('target', v.target, e.target, kind, false), '', e.target)}${field('give', `Give or take${timed ? ', in minutes' : u ? `, in ${esc(u)}` : ''}`, text('give', v.give, e.give, ' inputmode="decimal" autocomplete="off"', false), '', e.give)}</div>` : field('target', `Number to reach${u ? ` in ${esc(u)}` : ''}${per}`, text('target', v.target, e.target, kind, false), '', e.target)}
${field('end', v.type === 'keep' ? 'Until' : 'By', text('end', v.end, e.end, ` type="date" min="${shift(TODAY, 1)}"`, false), '', e.end)}${start}
${v.type === 'reach' ? small('TopEnd draws a straight line from the start to your number and compares the average of the last days with it.') : small('TopEnd compares the average of the last 14 days with your number.')}${foot(edit ? 'Save the change' : 'Add the goal', btn('Cancel', 'go', '', {to: edit ? 'goal' : 'goals', id: S.id}))}</form>`;
};
// Typing changes the words that depend on it in place; only a choice that changes the fields draws the form again.
const typed = () => { readAll(); const el = $('.go-say'), s = sentence(S.F.v); if (el) { el.innerHTML = s; el.hidden = !s; } };
INPUT.amount = INPUT.handText = typed;
INPUT.unit = () => { readAll(); const u = S.F.v.unit.trim(), l = {start: 'Where it stands now', target: S.F.v.type === 'keep' ? 'Number' : 'Number to reach', give: 'Give or take'}; for (const [id, t] of Object.entries(l)) { const el = $(`label[for="${id}"]`); if (el) el.textContent = `${t}${u ? `${id === 'target' ? '' : ','} in ${u}` : ''}`; } };
const readAll = () => { for (const el of document.querySelectorAll('.go-form input, .go-form select')) if (el.type !== 'radio' || el.checked) S.F.v[el.type === 'radio' ? el.name : el.id] = el.value; };
for (const id of ['m', 'kind', 'how', 'type', 'plan', 'way', 'days', 'op']) CHANGE[id] = () => { readAll(); S.F.errs = {}; render(); };
function save(then) { S.F.busy = true; render(); setTimeout(() => { S.F.busy = false; then(); }, 700); }
FORM.goal = () => {
  readAll();
  const {v, edit} = S.F, timed = MEASURES[v.m].time || MEASURES[v.m].clock, num = x => timed ? (x ? x.split(':').reduce((a, b) => a * 60 + +b, 0) : null) : parse(x), t = num(v.target), now = startOf(), start = now ? num(now.replace(',', '')) : num(v.start);
  S.F.errs = {...(v.m === 'own' && !v.own?.trim() && !edit ? {own: 'Give it a name.'} : {}), ...(t == null ? {target: 'Enter a number.'} : v.type === 'reach' && t === start ? {target: 'That is where it stands now. Pick another number, or keep this one.'} : {}), ...(v.type === 'keep' && !(parse(v.give) > 0) ? {give: 'Enter more than 0.'} : {}), ...(!v.end ? {end: 'Pick a day.'} : v.end <= TODAY ? {end: 'Pick a day after today.'} : {}), ...(!now && start == null && !edit ? {start: 'Enter where it stands now.'} : {})};
  if (Object.keys(S.F.errs).length) { render(); $('[aria-invalid]').focus(); return; }
  save(() => {
    if (edit) { const g = goal(); g.was = {from: g.from, target: g.target, end: g.end}; g.changed = TODAY; g.from = TODAY; g.start = start; g.target = t; g.end = v.end; if (g.keep) g.keep = parse(v.give); go('goal', g.id); toast('Goal changed', 'The new line starts today.'); return; }
    S.goals.push({id: `n${S.goals.length}`, m: v.m, key: v.m === 'own' ? v.own : undefined, name: v.m === 'own' ? v.own : v.m === 'training' ? v.kind || 'Yoga' : v.m === 'plan' ? v.plan || PLANS[0] : undefined, unit: v.m === 'own' || v.m === 'training' ? unitNow(v) : undefined, dec: 1, from: TODAY, start, target: t, end: v.end, keep: v.type === 'keep' ? parse(v.give) : 0});
    go('goals'); toast('Goal added', 'It has a status once there is enough data.');
  });
};

// ---------- the form for a habit ----------
const OP = {bedtime: [['before', 'Before'], ['after', 'After']], wake: [['before', 'Before'], ['after', 'After']]}, SIZE = [['least', 'At least'], ['most', 'At most']];
const nextMondays = () => Array.from({length: 4}, (_, i) => shift(monday(TODAY), 7 * (i + 1)));
function sentence(v) {
  if (v.m === 'hand') return v.handText?.trim() ? `“${esc(v.handText.trim())}” on ${+v.days === 7 ? 'every day' : one(+v.days, 'day', 'days')} of the week.` : '';
  const m = MEASURES[v.m], op = (OP[v.m] || SIZE).find(x => x[0] === v.op)?.[1].toLowerCase() || 'at least', name = v.m === 'training' ? v.kind || 'Yoga' : v.m === 'plan' ? v.plan || PLANS[0] : m.name;
  if (v.m === 'plan') return `${name} done on ${one(+v.days, 'day', 'days')} of the week.`;
  if (!v.amount) return '';
  return v.way === 'whole' ? `${name}: ${op} ${esc(v.amount)} ${unitNow(v)} from Monday to Sunday.` : `${name} ${op} ${esc(v.amount)}${unitNow(v) ? ` ${unitNow(v)}` : ''} on ${one(+v.days, 'day', 'days')} of the week.`;
}
VIEW.habitForm = () => {
  if (S.F.v.way === 'whole') S.F.v.op = 'least';
  const {v, errs: e, edit} = S.F, hand = v.m === 'hand', m = MEASURES[v.m], timed = m?.time || m?.clock, sum = ['training', 'energy', 'protein', 'carbs', 'fat'].includes(v.m), whole = sum && v.way === 'whole', said = sentence(v);
  const amount = hand || v.m === 'plan' ? '' : `<div class="set2">${field('op', 'It has to be', pick('op', v.op, opts(whole ? SIZE.slice(0, 1) : OP[v.m] || SIZE)))}${field('amount', timed ? 'Time' : `${v.m === 'training' && v.how === 'sessions' ? 'How many sessions' : `Number in ${unitNow(v)}`}`, text('amount', v.amount, e.amount, timed ? ' type="time"' : ' inputmode="decimal" autocomplete="off"', false), '', e.amount)}</div>`;
  return head(edit ? `Change: ${esc(edit)}` : 'New habit', '', ['Goals', 'goals']) + `<form class="go-form" data-form="habit" novalidate>${down()}${edit ? '' : field('m', 'How it is checked', pick('m', v.m, measures(v.m, true)), hand ? 'Everything else in this list TopEnd checks from what is saved.' : `TopEnd checks it from your ${m.src}. You tick nothing.`)}
${hand ? field('handText', 'What you want to do', text('handText', v.handText, e.handText, ' maxlength="80"', false), '', e.handText) : more(v)}${v.m === 'training' ? small(['sessions', 'min'].includes(v.how) ? 'You can add a session the watch did not record.' : 'Sessions you add by hand have minutes only, so they can’t count here.') : ''}${sum ? seg('way', 'Counted', [['days', 'On single days'], ['whole', 'Over the week']], v.way) : ''}${amount}
${whole ? '' : `<div class="te-field"><span class="te-legend" id="days-l">Days a week</span><div class="ca-pick" role="radiogroup" aria-labelledby="days-l">${[1, 2, 3, 4, 5, 6, 7].map(k => `<label><input type="radio" name="days" id="days-${k}" value="${k}"${+v.days === k ? ' checked' : ''}><span>${k}</span></label>`).join('')}</div></div>`}
${edit ? field('fromM', 'From Monday', pick('fromM', v.fromM, nextMondays().map(x => `<option value="${x}">${longDay(x)}</option>`).join('')), 'The weeks before it keep the earlier condition.') : ''}
<p class="go-say" aria-live="polite"${said ? '' : ' hidden'}>${said}</p>${edit ? '' : small('A week runs from Monday to Sunday. This first week can be kept, but not missed. Weeks before it do not count.')}${foot(edit ? 'Save the change' : 'Add the habit', btn('Cancel', 'go', '', {to: edit ? 'habit' : 'goals', id: S.id}))}</form>`;
};
FORM.habit = () => {
  readAll();
  const {v, edit} = S.F, hand = v.m === 'hand';
  S.F.errs = {...(hand && !v.handText?.trim() ? {handText: 'Write what you want to do.'} : {}), ...(!hand && v.m !== 'plan' && !v.amount ? {amount: 'Enter a number.'} : {})};
  if (Object.keys(S.F.errs).length) { render(); $('[aria-invalid]').focus(); return; }
  save(() => {
    if (edit) { const h = habit(); h.next = `From ${longDay(v.fromM)}: ${sentence(v)}`; go('habit', h.id); toast('Habit changed', `It applies from ${longDay(v.fromM)}.`); return; }
    const w = '.......'.split('').map((_, i) => i < weekday(TODAY) ? '?' : '.').join('');
    S.habits.push({id: `n${S.habits.length}`, m: v.m, text: hand ? v.handText.trim() : sentence(v).replace(/ on \d.*$| from Monday.*$/, '').replace(/\.$/, ''), want: +v.days || 3, src: hand ? 'You tick it' : `From your ${MEASURES[v.m].src}`, weeks: ['???????', '???????', '???????', '???????', w], first: TODAY, how: v.how, ...(v.m === 'training' ? {sessions: []} : {}), ...(v.m === 'training' && v.way === 'whole' ? {total: +v.amount, unit: v.how === 'min' ? ['min', 'min'] : ['session', 'sessions']} : {})});
    go('goals'); toast('Habit added', 'It counts from today.');
  });
};
Object.assign(ACT, {
  'goal-new': () => { F({v: {m: 'weight', type: 'reach', target: '', end: '', give: '', kind: 'Yoga', how: 'sessions'}}); go('goalForm'); },
  'goal-change': () => { const g = goal(); F({edit: nameOf(g), v: {m: g.m, type: g.keep ? 'keep' : 'reach', target: MEASURES[g.m].time ? hm(g.target).padStart(5, '0') : g.target, end: g.end, give: g.keep || '', unit: g.unit}}); go('goalForm', g.id); },
  'habit-new': () => { F({v: {m: 'protein', op: 'least', way: 'days', days: 5, amount: '', kind: 'Yoga', how: 'sessions', handText: ''}}); go('habitForm'); },
  'habit-change': () => { const h = habit(); F({edit: h.text, v: {m: h.m, op: h.m === 'bedtime' ? 'before' : 'least', way: h.total ? 'whole' : 'days', days: h.want || 3, amount: h.m === 'bedtime' ? '23:30' : h.total || 120, kind: 'Yoga', how: 'sessions', handText: h.text, fromM: nextMondays()[0]}}); go('habitForm', h.id); },
});
export {F, foot, down, readAll, parse, pick, save, orderSheet, endSheet, removeSheet, weighs, when, numberSheet, sessionSheet};
