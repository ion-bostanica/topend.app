// D3 dependency tracking: measurement only. Its names, units and uses stand on this screen and nowhere else.
import {level, n, plural} from '../app/js/log.js';
import {TODAY, shift, day, longDay, clock, runsOf, periodsOf, lengthWord, momentWord, one} from './data.js';
import {S, VIEW, ACT, FORM, CHANGE, $, esc, btn, link, head, small, note, lines, field, text, seg, PRIME, SMALL, BOTH, SKEL, openDialog, toast, done, render, go, unsentHtml, keep} from './bits.js';
import {F, foot, down, readAll, parse, save, when} from './goals.js';

const PLACE = ['First', 'Second', 'Third', 'Fourth', 'Fifth'], place = t => { const i = S.tracks.indexOf(t); return PLACE[i] || `Number ${i + 1}`; };
const title = t => `<div class="go-head"><h2 class="heading" id="t-${t.id}">${esc(t.name)}</h2>${S.tracks.length > 1 ? `<span class="te-small te-soft">“${place(t)}” on Today</span>` : ''}</div>`;
const endedHtml = () => S.endedTracks.length ? `<details class="te-fold"${S.open ? ' open' : ''}><summary><span><b>Ended</b><small>${S.endedTracks.length} not counted any further</small></span></summary><div><ul class="go-rows">${S.endedTracks.map(t => `<li style="padding-inline:0"><span><b>${esc(t.name)}</b><small>${t.ended}</small></span><span class="te-row">${link('Start again', 'track-again', {id: t.id}, `Start again: ${t.name}`)}${link('Remove', 'track-remove', {id: t.id}, `Remove ${t.name}`)}</span></li>`).join('')}</ul></div></details>` : '';
const track = () => S.tracks.find(t => t.id === S.id) || S.tracks[0];
export const HELP = 'TopEnd only measures. It gives no treatment and can’t help in an emergency. A doctor, a pharmacist or a local support service can help, also before you stop or cut down: with alcohol and some medicines, stopping suddenly can be dangerous.';
const amount = (t, a) => t.unit ? `${n(a)} ${esc(t.unit)}` : one(a, 'use', 'uses');
const buttons = t => `<div class="te-row">${btn('Log a use', 'use', PRIME, {id: t.id}, ` aria-label="Log a use: ${esc(t.name)}"`)}${btn('Change', 'track-change', '', {id: t.id}, ` aria-label="Change ${esc(t.name)}"`)}</div><div class="te-row">${link('All uses', 'uses', {id: t.id}, `All uses of ${t.name}`)}${link('Finish or stop', 'track-end', {id: t.id}, `Finish or stop ${t.name}`)}${link('Remove', 'track-remove', {id: t.id}, `Remove ${t.name}`)}</div>`;

function stopHtml(t) {
  const r = runsOf(t), h = Math.floor(r.hours), short = h < 24, last = r.passed.at(-1), top = r.next || Math.max(r.days, 365), lv = Math.min(1, r.hours / 24 / top);
  const layers = last ? [{w: last, name: lengthWord(last), sub: `Reached on ${day(new Date(new Date(r.since).getTime() + last * 864e5).toLocaleDateString('en-CA'))}`, num: '✓'}] : [];
  if (last && r.hours / 24 > last) layers.push({w: r.hours / 24 - last, name: 'Since then', num: one(r.days - last, 'day', 'days')});
  const fig = short ? h : r.days, word = short ? (h === 1 ? 'hour' : 'hours') : r.days === 1 ? 'day' : 'days';
  return `<div class="go-two"><section class="go-sec go-track" aria-labelledby="t-${t.id}">${title(t)}${level(`lv-${t.id}`, {fit: true, h: 400, lv, top: r.next ? ['Next milestone', lengthWord(r.next)] : ['All milestones reached', lengthWord(last)], fig: String(fig), cap: `${word} since ${r.first ? 'the start' : 'the last use'}, ${momentWord(r.since)}`, layers: r.days ? layers : [], label: `${esc(t.name)}: ${fig} ${word} since ${momentWord(r.since)}. ${r.next ? `Next milestone ${lengthWord(r.next)}.` : 'All milestones reached.'}`})}</section>
<section class="go-sec" aria-label="${esc(t.name)}: the time so far">${lines([r.longest > 0 && ['Longest run', one(r.longest, 'day', 'days')], r.span >= 7 && [`Days without a use, last ${r.span}`, `${r.clear} of ${r.span}, ${Math.floor(r.clear / r.span * 100)}%`]])}${buttons(t)}</section>
${r.earlier.length ? `<section class="go-sec" aria-labelledby="r-${t.id}"><h2 class="heading" id="r-${t.id}">Earlier runs</h2><ul class="go-rows">${r.earlier.slice(0, S.runs ? 999 : 5).map(x => `<li><span><b>${one(x.days, 'day', 'days')}</b><small>${day(x.from.slice(0, 10))} to ${day(x.to.slice(0, 10))}</small></span>${x.days === r.longest ? '<span class="te-tag">Longest</span>' : ''}</li>`).join('')}</ul>${r.earlier.length > 5 && !S.runs ? `<div class="te-row">${link(`Show ${r.earlier.length - 5} more`, 'runs-all', {id: t.id}, `Show ${r.earlier.length - 5} more runs of ${t.name}`)}</div>` : ''}</section>` : ''}</div>`;
}
function cutHtml(t) {
  const p = periodsOf(t), sum = p.now.sum, left = t.max - sum, week = t.per === 'week', word = week ? 'week' : 'day', days = [...new Set(p.now.uses.map(u => u.at.slice(0, 10)))].sort(), ends = week ? shift(p.now.from, 6) : TODAY;
  const layers = days.map(x => { const s = p.now.uses.filter(u => u.at.slice(0, 10) === x).reduce((a, u) => a + (u.amount || 1), 0); return {w: s, name: week ? longDay(x) : 'Today', num: n(s)}; });
  const full = p.past.length, later = '<span class="te-soft">Not enough data yet</span>', bars = p.past.map(x => `<span class="go-cut" role="img" data-v="--lv:${(x.sum / t.max).toFixed(3)}" aria-label="${week ? 'Week' : 'Day'} from ${day(x.from)}: ${amount(t, x.sum)}${x.sum > t.max ? ', over the maximum' : ''}">${n(x.sum)}</span>`).join('');
  return `<div class="go-two"><section class="go-sec go-track" aria-labelledby="t-${t.id}">${title(t)}${level(`lv-${t.id}`, {fit: true, h: 400, lv: sum / t.max, top: [`Your maximum a ${word}`, amount(t, t.max)], fig: n(sum), cap: `of ${amount(t, t.max)} this ${word}, up to ${longDay(ends)}`, over: [n(sum - t.max), `${esc(t.unit || 'uses')} over your maximum this ${word}`], layers, label: `${esc(t.name)}: ${amount(t, sum)} of ${amount(t, t.max)} this ${word}`})}</section>
<section class="go-sec" aria-labelledby="p-${t.id}"><div class="go-head"><h2 class="heading" id="p-${t.id}">${full === 8 ? `The eight ${word}s before` : `The ${word}s before`}</h2>${full ? '<span class="te-small te-soft">The line is your maximum</span>' : ''}</div>${full ? `<div class="go-cuts">${bars}</div>` : small(`Each ${word} shows here once it is over. Only full ${word}s count.`)}${lines([[`Average, last four ${word}s`, p.late == null ? later : amount(t, 0).replace('0', p.late.toFixed(1))], ['The four before', p.early == null ? later : amount(t, 0).replace('0', p.early.toFixed(1))]])}${buttons(t)}</section></div>`;
}
VIEW.track = () => {
  const h = 'Dependency tracking', help = `<section class="s1-note"><p class="te-small">${HELP}</p></section>`, top = head(h, '', ['More', 'more']) + help;
  if (S.problem === 'loading') return top + SKEL;
  if (S.problem === 'failed') return top + note('This could not load.', '', btn('Load again', 'reload', BOTH));
  if (S.problem === 'offline') return top + unsentHtml('track') + `<section class="go-sec">${small('What you track shows when you’re back online. An entry you make on Today is kept on this device.')}</section>`;
  if (S.problem === 'erased') return top + `<div class="te-empty"><b class="te-fig" aria-hidden="true">0</b><h2>Dependency tracking is erased</h2><p>You can undo the erase until ${longDay(shift(TODAY, 7))}.</p><div class="te-row">${btn('Open Settings', 'go', PRIME, {to: 'settings'})}</div></div>`;
  if (!S.tracks.length) return top + `<div class="te-empty"><b class="te-fig" aria-hidden="true">0</b><h2>Nothing is tracked</h2><p>Track something you stopped, or something you want less of. Its name shows on this screen only.</p><div class="te-row">${btn('Start tracking', 'track-new', PRIME)}</div></div>` + endedHtml();
  return top + unsentHtml('track') + S.tracks.map(t => t.kind === 'stop' ? stopHtml(t) : cutHtml(t)).join('') + `<section class="go-sec"><div class="te-row">${btn('Track something else', 'track-new', SMALL)}</div></section>` + endedHtml();
};

// ---------- a use ----------
// The same sheet opens from Today, where it names no track unless there are two.
export function useSheet() {
  const {v, errs: e, edit} = S.F, t = S.tracks.find(x => x.id === v.id), here = S.view === 'track', two = !here && S.tracks.length > 1;
  const name = !here ? 'Private entry' : edit ? 'Change a use' : `Log a use: ${esc(t.name)}`;
  openDialog(name, `<form class="te-stack" data-form="use" novalidate>${two ? seg('which', 'Which one', S.tracks.map(x => [x.id, place(x)]), v.id) : ''}<div class="set2">${field('u-date', 'Day', text('u-date', v.date, e.at, ` type="date" max="${TODAY}"`, false))}${field('u-time', 'Time', text('u-time', v.time, e.at, ' type="time"', false))}</div>${e.at ? `<p class="ca-err" role="alert">${e.at}</p>` : ''}${t.unit ? field('u-amount', here ? `How much, in ${esc(t.unit)}` : 'How much', text('u-amount', v.amount, e.amount, ' inputmode="decimal" autocomplete="off"', false), '', e.amount) : ''}${edit ? '' : !here ? small('If it counts the time since the last use, a new run starts at this time. The runs before it stay.') : t.kind === 'stop' ? small('A new run starts at this time. The runs before it stay.') : ''}${foot('Save', edit ? btn('Remove', 'use-drop') : '')}</form>`);
}
const readUse = () => Object.assign(S.F.v, {date: $('#u-date').value, time: $('#u-time').value, amount: $('#u-amount')?.value ?? S.F.v.amount});
CHANGE.which = el => { readUse(); S.F.v.id = el.value; useSheet(); };
FORM.use = () => {
  const v = readUse(), t = S.tracks.find(x => x.id === v.id), a = t.unit ? parse(v.amount) : 1, at = `${v.date}T${v.time}`;
  S.F.errs = {...(!v.date || !v.time ? {at: 'Pick a day and a time.'} : at > `${TODAY}T${clock()}` ? {at: 'That time is still ahead.'} : {}), ...(!(a > 0) ? {amount: 'Enter more than 0.'} : {})};
  if (Object.keys(S.F.errs).length) { useSheet(); return; }
  if (S.off) { keep({what: `${t.name}, ${amount(t, a)}, ${momentWord(at)}`, hidden: 'Private entry', on: 'track'}); done('Kept on this device', 'It counts once it is sent.'); return; }
  if (S.F.edit) t.uses = t.uses.filter(u => u.id !== S.F.edit);
  t.uses.push({id: `n${t.uses.length}`, at, amount: a});
  done('Saved', S.view === 'track' ? `${t.name}, ${momentWord(at)}.` : 'One private entry.');
};
const uses = (t, k = 12) => openDialog(`All uses: ${esc(t.name)}`, `<ul class="go-rows">${[...t.uses].sort((a, b) => b.at.localeCompare(a.at)).slice(0, k).map(u => `<li><span><b>${momentWord(u.at)}</b>${t.unit ? `<small>${amount(t, u.amount)}</small>` : ''}</span>${link('Change', 'use-edit', {id: t.id, use: u.id}, `Change the use of ${momentWord(u.at)}`)}</li>`).join('') || '<li>No use logged.</li>'}</ul>${t.uses.length > k ? `<div class="te-row">${link(`Show ${t.uses.length - k} more`, 'uses-all', {id: t.id})}</div>` : ''}`);

// ---------- the form for a track ----------
VIEW.trackForm = () => {
  const {v, errs: e, edit} = S.F, stop = v.kind === 'stop';
  return head(edit ? `Change: ${esc(edit)}` : 'Track something', '', ['Dependency tracking', 'track']) + `<section class="s1-note"><p class="te-small">${HELP}</p></section><form class="go-form" data-form="track" novalidate>${down()}${field('t-name', 'Name', text('t-name', v['t-name'], e.name, ' maxlength="60" autocomplete="off"'), 'It shows on the dependency screen only. Today and messages say “private entry”.', e.name)}
${edit ? '' : seg('kindT', 'What you want', [['stop', 'Stop it'], ['cut', 'Cut it down']], v.kind)}
${field('t-unit', `Unit <span class="ca-opt">${stop ? 'optional' : 'optional, else it counts uses'}</span>`, text('t-unit', v['t-unit'], '', ' maxlength="20" autocomplete="off"', false))}
${stop ? `${edit ? '' : `<div class="set2">${field('t-date', 'Free since', text('t-date', v['t-date'], '', ` type="date" max="${TODAY}"`, false))}${field('t-time', 'Time', text('t-time', v['t-time'], '', ' type="time"', false))}</div>`}${field('t-own', 'Milestones of your own <span class="ca-opt">optional</span>', text('t-own', v['t-own'], e.own, ' inputmode="numeric" autocomplete="off"'), 'In days, with a comma between them. 1 day, 1 week, 30, 90 and 365 days are there already.', e.own)}`
    : `<div class="set2">${field('t-max', 'Your maximum', text('t-max', v['t-max'], e.max, ' inputmode="decimal" autocomplete="off"', false), '', e.max)}<div>${seg('per', 'For each', [['day', 'Day'], ['week', 'Week']], v.per)}</div></div>${small(edit ? 'A new maximum counts from this period on. Earlier periods keep theirs.' : 'TopEnd does not suggest a maximum. A week runs from Monday to Sunday.')}`}${foot(edit ? 'Save the change' : 'Start tracking', btn('Cancel', 'go', '', {to: 'track'}))}</form>`;
};
CHANGE.kindT = CHANGE.per = el => { readAll(); S.F.v.kind = S.F.v.kindT || S.F.v.kind; S.F.errs = {}; render(); };
FORM.track = () => {
  readAll();
  const {v, edit} = S.F, stop = v.kind === 'stop', own = (v['t-own'] || '').split(',').map(x => x.trim()).filter(Boolean), max = parse(v['t-max'] || '');
  S.F.errs = {...(!v['t-name']?.trim() ? {name: 'Give it a name.'} : {}), ...(stop && own.some(x => !/^\d{1,4}$/.test(x) || +x < 1) ? {own: 'Enter whole days, such as 14, 60.'} : {}), ...(!stop && !(max > 0) ? {max: 'Enter more than 0. To count towards none, choose Stop it.'} : {})};
  if (Object.keys(S.F.errs).length) { render(); $('[aria-invalid]').focus(); return; }
  save(() => {
    const o = {kind: v.kind, name: v['t-name'].trim(), unit: v['t-unit']?.trim(), own: own.map(Number), max, per: v.per};
    if (edit) Object.assign(track(), o); else S.tracks.push({id: `n${S.tracks.length}`, from: `${v['t-date'] || TODAY}T${v['t-time'] || clock()}`, uses: [], ...o});
    go('track'); toast(edit ? 'Saved' : 'Tracking started', edit ? 'The change is in place.' : 'Log a use here, or from Today as a private entry.');
  });
};
const by = b => [...S.tracks, ...S.endedTracks].find(t => t.id === b.dataset.id);
Object.assign(ACT, {
  use: b => { F({v: {id: b.dataset.id || S.tracks[0].id, date: TODAY, time: clock(), amount: ''}}); useSheet(); }, uses: b => uses(by(b)), 'runs-all': () => { S.runs = true; render(); $('#s1-h').focus({preventScroll: true}); }, 'uses-all': b => uses(by(b), 999),
  'use-edit': b => { const t = by(b), u = t.uses.find(x => x.id === b.dataset.use), [date, time] = u.at.split('T'); F({edit: u.id, v: {id: t.id, date, time, amount: u.amount || ''}}); useSheet(); },
  'use-drop': () => { const t = S.tracks.find(x => x.id === S.F.v.id); t.uses = t.uses.filter(u => u.id !== S.F.edit); done('Use removed', 'The runs and averages follow.'); },
  'track-new': () => { F({v: {kind: 'stop', per: 'week', 't-date': TODAY, 't-time': clock()}}); go('trackForm'); },
  'track-change': b => { const t = by(b); F({edit: t.name, v: {kind: t.kind, per: t.per || 'week', 't-name': t.name, 't-unit': t.unit || '', 't-max': t.max || '', 't-own': (t.own || []).join(', ')}}); go('trackForm', t.id); },
  'track-end': b => { const t = by(b); openDialog('Finish or stop tracking?', `<p>It moves under Ended, at the end of this screen, and is not counted any further.</p>${small('Everything saved for it stays, in your export too. You can start it again from there.')}<div class="te-row">${btn('Stop tracking', 'track-ended', PRIME, {id: t.id})}${btn('Keep tracking', 'close')}</div>`); },
  'track-remove': b => { const t = by(b); openDialog(`Remove “${esc(t.name)}”?`, `<p>It goes from every screen.</p>${small('TopEnd keeps it saved, and in your export, until you erase dependency tracking in Settings.')}<div class="te-row">${btn('Remove', 'track-gone', ' te-btn--danger', {id: t.id})}${btn('Keep it', 'close', PRIME)}</div>`); },
  'track-ended': b => { const t = by(b); S.tracks = S.tracks.filter(x => x !== t); S.endedTracks.unshift(Object.assign(t, {ended: 'Ended today'})); done('Tracking ended', 'It is under Ended.'); },
  'track-again': b => { const t = by(b); S.endedTracks = S.endedTracks.filter(x => x !== t); S.tracks.push(t); done('Tracking again', 'It counts on from its last entry. Add what happened in between.'); },
  'track-gone': b => { S.tracks = S.tracks.filter(t => t.id !== b.dataset.id); S.endedTracks = S.endedTracks.filter(t => t.id !== b.dataset.id); done('Done', 'It is off this screen.'); },
});
export {track};
