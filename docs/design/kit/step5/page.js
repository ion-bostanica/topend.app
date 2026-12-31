// D4 what changes on Today, More, Settings and Nutrition, and the states the kit's switcher offers.
import {TODAY, shift, longDay, weekday, monday, weekOf, weekSub, CUT} from './data.js';
import {S, VIEW, ACT, FORM, START, CHANGE, $, esc, btn, link, head, small, note, PRIME, SMALL, BOTH, SKEL, openDialog, done, render, listen, unsentHtml, cut} from './bits.js';
import './goals.js';
import './track.js';

// ---------- Today: habits, weight and the private entry ----------
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.6 4.6L19 7.5"/></svg>';
function habitRow(h) {
  const w = weekOf(h, 4), on = h.m === 'hand' && w.cells[weekday(TODAY)].w === 'y', sub = h.stop ? 'No new data' : weekSub(h, w);
  const box = h.m === 'hand' ? `<button class="td-check" type="button" data-act="tick" data-id="${h.id}" data-day="${TODAY}" aria-pressed="${on}" aria-label="Done today: ${esc(h.text)}">${on ? TICK : ''}</button>` : `<span class="go-auto" role="img" aria-label="TopEnd checks it">${w.k}</span>`;
  return `<li class="td-item">${box}<div><h3>${esc(h.text)}</h3><p>${sub}</p></div>${S.problem === 'offline' ? '' : link('Open', 'go', {to: 'habit', id: h.id}, `Open ${h.text}`)}</li>`;
}
const fold = (title, sub) => `<details class="te-fold"><summary><span><b>${title}</b><small>${sub}</small></span></summary><div>${small('As it is today: plans, routines and their marks.')}</div></details>`;
VIEW.today = () => {
  const top = head('Today', `<p class="te-small te-soft">${longDay(TODAY)}</p>`), bare = !S.tracks.length;
  if (S.problem === 'loading') return top + SKEL;
  const log = `<section class="go-sec" aria-labelledby="lo-h"><h2 class="heading" id="lo-h">Log</h2><div class="te-row">${btn('Log weight', 'weigh', SMALL)}${bare ? '' : btn('Private entry', 'use', SMALL)}</div></section>`;
  const habits = S.problem === 'failed' ? note('Habits could not load.', '', btn('Load again', 'reload', BOTH)) : S.habits.length ? `<section class="te-stack" aria-labelledby="hb-h"><div class="td-head"><h2 class="heading" id="hb-h">Habits</h2><span class="te-small te-soft">This week</span></div><ul class="td-items">${S.habits.filter(h => S.problem !== 'offline' || h.m === 'hand').map(habitRow).join('')}</ul>${S.problem === 'offline' ? `<div style="padding-inline:var(--gutter)">${small('The habits TopEnd checks itself show when you’re back online.')}</div>` : ''}</section>` : '';
  return top + unsentHtml('today') + `<div class="go-today">${fold('Morning', 'All 3 marked')}${fold('Evening', '0 of 2 marked')}${habits}${log}</div>`;
};
VIEW.nutrition = () => head('Nutrition') + note('One line changes here', 'The food targets rest on the last weigh-in on or before their day. A day in the past keeps the weigh-in it had.') + `<section class="go-sec">${small(`Targets for ${longDay(TODAY)} rest on 79.9 kg, weighed ${longDay(shift(TODAY, -1))}.`)}<div class="te-row">${btn('Log weight', 'weigh', SMALL)}</div></section>`;
VIEW.body = () => head('Body') + note('Only the name changes', 'This is “Sleep & training”. The menu calls it Body, so that five parts and the + fit on a phone.');

// ---------- More ----------
const STEPS = ['Foundation', 'Meals and targets', 'Medication, supplements and care', 'Sleep and training', 'Goals, habits and dependencies', 'Training and day plans', 'Dashboards'], LIVE = 5;
VIEW.more = () => {
  const band = (to, title, sub) => `<button class="te-band" type="button" data-act="${to === 'other' ? 'other' : 'go'}" data-to="${to}"><span><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span><span></span></button>`;
  const at = i => i < LIVE ? ['Live', 1] : i === LIVE ? ['Next', 0.12] : ['Ahead', 0];
  return head('More', '<p class="te-small te-soft">Everything else, each at its level.</p>') + `<div class="mo-grid"><nav class="te-bands" aria-label="More screens">${band('other', 'Plans and care', '5 plans, 2 routines')}${band('track', 'Dependency tracking', 'Private: its names show in there only')}${band('settings', 'Settings', 'Targets, body weight, fasting windows, Garmin, your data')}</nav>
<section class="te-stack" aria-labelledby="st-h"><div class="blk"><h2 class="heading" id="st-h">The first release</h2><p class="te-small te-soft">${LIVE} of ${STEPS.length} steps are live. ${STEPS[LIVE]} come next.</p></div><ul class="te-bands">${STEPS.map((t, i) => `<li class="te-band" data-v="--lv:${at(i)[1]}"><span><b>${t}</b><small>${at(i)[0]}</small></span><span><small>Step ${i + 1}</small></span></li>`).join('')}</ul></section></div>`;
};

// ---------- Settings ----------
const OTHERS = 'Your meals, targets, medication, care, sleep and training stay.';
const ERASE = {
  targets: ['Targets', 'Erase your targets?', 'Erase targets', 'your body data, every weigh-in and every settings version', 'Your meals, medication, care, sleep, training, goals, habits and dependency tracking stay. TopEnd asks for your body data and your weight again before it opens, and syncs with Garmin only after that.'],
  goals: ['Goals and habits', 'Erase your goals and habits?', 'Erase goals and habits', 'every goal and habit with its earlier versions, the numbers you logged, your ticks and the sessions you added', `${OTHERS} Your weigh-ins belong to your targets and stay too.`],
  track: ['Dependency tracking', 'Erase dependency tracking?', 'Erase dependency tracking', 'everything you track there, with every use you logged', `${OTHERS} Your goals and habits stay too.`],
  all: ['Everything', 'Erase all your data?', 'Erase everything', 'every meal, AI proposal and meal photo, your body data, weigh-ins and settings, every plan, routine and mark, every night and activity, every goal and habit, and everything under Dependency tracking', 'The sync stops, and your Garmin key is deleted at once: an undo does not bring it back. Encrypted backups keep the key, normally for seven days. Garmin keeps its own copy of your data.'],
};
VIEW.settings = () => head('Settings', small('Only the parts that change in step 5 are drawn here.'), ['More', 'more'])
  + (S.waiting.length ? `<section class="blk"><h2 class="heading">Erased, can be undone</h2>${S.waiting.map(w => `<article class="te-meal"><div class="te-meal__top"><h3>${w}</h3></div><p class="te-small">Erased today. You can undo it until ${longDay(shift(TODAY, 7))} at 13:20. Then it is deleted for good, from the backups too.</p><div class="te-row">${link('Undo', 'undo', {}, `Undo erasing: ${w}`)}${link('Delete now', 'close', {}, `Delete now: ${w}`)}</div></article>`).join('')}</section>` : '')
  + `<section class="blk"><h2 class="heading">Body weight</h2><p class="body">79.9 kg, weighed ${longDay(shift(TODAY, -1))}.</p>${small('Your food targets use the last weigh-in. Change or add one under Goals.')}<div class="te-row">${btn('Open Goals', 'go', SMALL, {to: 'goals'})}</div></section>
<section class="blk"><h2 class="heading">Your data</h2>${small('Export every record and photo in one zip, or erase meals, targets, medication and care, sleep and training, goals and habits, dependency tracking, or everything. You can undo an erase for seven days. Then the records are deleted for good, from the backups too. Copies already sent to the AI providers, Anthropic or OpenAI, are outside TopEnd’s reach. Goals, habits, weigh-ins and dependency tracking are not sent to them.')}${small('The export shows everything in readable form, what you track under Dependency tracking too. Keep the file safe.')}<div class="te-row">${btn('Export my data', 'close')}${btn('Erase my data', 'erase', ' te-btn--danger')}</div></section>`;
function eraseSheet(part) {
  const e = ERASE[part];
  openDialog('Erase your data?', `<div class="te-field"><span class="te-legend" id="er-l">What to erase</span><div class="ca-seg" role="radiogroup" aria-labelledby="er-l">${[['meals', 'Meals'], ['targets', 'Targets'], ['care', 'Medication and care'], ['sleep', 'Sleep and training'], ['goals', ERASE.goals[0]], ['track', ERASE.track[0]], ['all', 'Everything']].map(([v, l]) => `<label><input type="radio" name="part" id="part-${v}" value="${v}"${v === part ? ' checked' : ''}${ERASE[v] ? '' : ' disabled'}><span>${l}</span></label>`).join('')}</div></div>
<p>This erases ${e[3]}.</p>${small(e[4])}${small('Entries of this kind that are not sent yet are discarded on this device.')}${small('Export first if you want to keep a copy.')}<div class="te-row">${btn('Export my data', 'close')}${btn(e[2], 'erase-next', ' te-btn--danger', {part})}${btn('Keep my data', 'close', PRIME)}</div>`);
}
CHANGE.part = el => eraseSheet(el.value);
Object.assign(ACT, {
  erase: () => eraseSheet('goals'),
  'erase-next': b => { const e = ERASE[b.dataset.part]; openDialog(e[1], `<p>This erases ${e[3]}.</p>${small(e[4])}<p>You can undo it until ${longDay(shift(TODAY, 7))} at 13:20. Then the records are deleted for good, from the backups too.</p><div class="te-row">${btn(e[2], 'erase-yes', ' te-btn--danger', {part: b.dataset.part})}${btn('Keep my data', 'close', PRIME)}</div>`); },
  'erase-yes': b => { S.waiting = [ERASE[b.dataset.part][0]]; done('Erased', 'You can undo it for seven days.'); },
  undo: () => { S.waiting = []; done('Undone', 'The records are back.'); },
});

// ---------- the states ----------
const press = (act, o = {}) => () => ACT[act]({dataset: o}), at = (view, id = '') => { S.view = view; S.id = id; };
const goalAt = (id, change = () => {}) => () => { change(S.goals.find(g => g.id === id)); at('goal', id); };
const habitAt = (id, change = () => {}) => () => { change(S.habits.find(h => h.id === id)); at('habit', id); };
const over = g => { g.end = shift(TODAY, -1); };
const shiftBy = (key, f) => { for (const x of Object.keys(S.series[key])) S.series[key][x] = f(S.series[key][x], x); };
const problem = p => () => { S.problem = p; S.off = p === 'offline'; };
const after = []; // what a state opens once the page stands
const then = (first, ...rest) => () => { first(); after.push(...rest); };
const submit = form => () => FORM[form]();
const fill = o => () => Object.assign(S.F.v, o);
const kept = (what, hidden, on) => { S.off = true; S.unsent = [{what, hidden, at: '13:05', on}]; };
const NO_NIGHTS = 'Garmin does not accept the key any more, so no new nights arrive. What is saved stays.';
Object.assign(START, {
  // Goals
  'goal': goalAt('g1'), 'goal-risk': goalAt('g1', () => shiftBy('weight', (v, x) => x > shift(TODAY, -21) ? v + 0.9 : v)), 'goal-off': goalAt('g2', () => shiftBy('protein', v => v - 14)),
  'goal-stalled': goalAt('g1', () => shiftBy('weight', (v, x) => x > shift(TODAY, -42) ? 81.9 + (x.charCodeAt(9) % 3) * 0.1 : v)), 'goal-ahead': goalAt('g1', () => shiftBy('weight', (v, x) => x > shift(TODAY, -21) ? v - 1 : v)),
  'goal-nodata': goalAt('g2', () => { for (const x of Object.keys(S.series.protein)) if (x > shift(TODAY, -11)) delete S.series.protein[x]; }), 'goal-keep': goalAt('g3'),
  'goal-own': goalAt('g4', () => { S.series.bench[shift(TODAY, -2)] = 86; }), 'goal-own-old': goalAt('g4'),
  'goal-reached': goalAt('g1', g => { g.end = shift(TODAY, -1); g.target = 80.5; }), 'goal-notreached': goalAt('g1', over),
  'goal-keep-reached': goalAt('g3', g => { g.end = shift(TODAY, -8); }), 'goal-nodata-over': goalAt('g1', g => { over(g); for (const x of Object.keys(S.series.weight)) if (x > shift(TODAY, -13)) delete S.series.weight[x]; }), 'goal-source-over': goalAt('g3', g => { over(g); g.stop = true; S.stopped = NO_NIGHTS; for (const x of Object.keys(S.series.sleep)) if (x > shift(TODAY, -11)) delete S.series.sleep[x]; }), 'goal-keep-notreached': goalAt('g3', g => { over(g); g.target = 480; }), 'goal-own-over': goalAt('g4', over),
  'goals-over': () => { S.goals.forEach(over); S.goals[0].target = 80; S.goals[3].target = 85; S.series.bench[shift(TODAY, -9)] = 86; },
  'goal-source': goalAt('g3', g => { g.stop = true; S.stopped = NO_NIGHTS; }), 'goal-changed': goalAt('g1', g => { g.was = {from: g.from, target: 80, end: shift(TODAY, 45)}; g.changed = shift(TODAY, -20); g.from = g.changed; g.start = 81.6; }),
  'habit': habitAt('h1'), 'habit-hand': habitAt('h3'), 'habit-training': habitAt('h2'), 'habit-double': habitAt('h2', h => h.sessions.unshift({id: 'dup', date: shift(TODAY, -1), min: 45, src: 'hand'})),
  'habit-nodata': habitAt('h4', h => { h.weeks[2] = 'y??y??y'; }), 'habit-source': habitAt('h4', h => { h.stop = NO_NIGHTS; h.weeks[4] = '????...'; }), 'habit-changed': habitAt('h1', h => { h.next = `From ${longDay(shift(monday(TODAY), 7))}: Protein at least 130 g on 5 days of the week.`; }),
  'empty': () => { S.goals = []; S.habits = []; }, 'ended': () => { S.ended = [{name: 'Walk 8 km a week', sub: 'Finished on 12 Dec'}, {name: 'No screen after 22:00', sub: 'Stopped on 3 Dec'}]; }, 'order': then(() => {}, press('order', {of: 'goals'})),
  'loading': problem('loading'), 'failed': problem('failed'), 'offline': () => { problem('offline')(); kept('Weight, 79.6 kg, today', '', 'goals'); }, 'erased': problem('erased'),
  'unsent': () => kept('Weight, 79.6 kg, today', '', 'goals'), 'refused': () => { S.unsent = [{what: 'Read 20 pages, Wed 30 Dec: done', at: '13:05', on: 'goals', no: 'This habit was removed on another device. The tick was not saved.'}]; },
  'weighins': then(() => {}, press('weighs')),
  // Logging and forms
  'weigh': then(() => {}, press('weigh')), 'weigh-past': then(() => {}, press('weigh'), fill({date: shift(TODAY, -10), kg: '80.9'}), () => CHANGE['we-date']({value: shift(TODAY, -10)})), 'weigh-taken': then(() => {}, press('weigh'), () => CHANGE['we-date']({value: shift(TODAY, -1)})),
  'weigh-errors': then(() => {}, press('weigh'), submit('weigh')), 'weigh-remove': then(() => {}, press('weigh-edit', {day: shift(TODAY, -1)}), press('weigh-drop')), 'weigh-only': then(() => { S.series.weight = {[shift(TODAY, -1)]: 79.9}; }, press('weigh-edit', {day: shift(TODAY, -1)}), press('weigh-drop')),
  'number': then(goalAt('g4'), press('number')), 'session': then(habitAt('h2'), press('session')),
  'goal-new': then(() => {}, press('goal-new')), 'goal-new-keep': then(() => {}, press('goal-new'), fill({m: 'sleep', type: 'keep'}), render), 'goal-new-own': then(() => {}, press('goal-new'), fill({m: 'own'}), render), 'goal-new-training': then(() => {}, press('goal-new'), fill({m: 'training', how: 'sessions'}), render),
  'goal-errors': then(() => {}, press('goal-new'), submit('goal')), 'goal-change': then(goalAt('g1'), press('goal-change')), 'goal-end': then(goalAt('g1'), press('end', {what: 'Body weight'})), 'goal-remove': then(goalAt('g1'), press('remove', {what: 'Body weight'})),
  'habit-new': then(() => {}, press('habit-new'), fill({amount: '120'}), render), 'habit-new-hand': then(() => {}, press('habit-new'), fill({m: 'hand', handText: 'Phone out of the bedroom', days: 6}), render), 'habit-new-total': then(() => {}, press('habit-new'), fill({m: 'training', way: 'whole', amount: '3'}), render),
  'habit-errors': then(() => {}, press('habit-new'), submit('habit')), 'habit-change': then(habitAt('h1'), press('habit-change')),
  'saving': then(() => {}, press('goal-new'), fill({target: '76', end: shift(TODAY, 60)}), () => { S.F.busy = true; render(); }), 'save-failed': then(() => {}, press('goal-new'), fill({target: '76', end: shift(TODAY, 60)}), () => { S.F.down = true; render(); }),
  // Dependency tracking
  'track': () => at('track'), 'track-first': () => { at('track'); Object.assign(S.tracks[0], {from: `${TODAY}T08:05`, uses: []}); }, 'track-fresh': () => { at('track'); S.tracks[0].uses.push({id: 'u9', at: `${shift(TODAY, -2)}T22:10`}); },
  'track-milestone': () => { at('track'); S.tracks[0].uses = S.tracks[0].uses.map((u, i) => i ? u : {...u, at: `${shift(TODAY, -30)}T09:30`}); }, 'track-far': () => { at('track'); Object.assign(S.tracks[0], {from: `${shift(TODAY, -412)}T08:00`, uses: []}); },
  'reduce': () => { cut(); at('track'); }, 'reduce-over': () => { cut(); at('track'); S.tracks[0].uses.unshift({id: 'x', at: `${TODAY}T12:30`, amount: 4}); }, 'reduce-new': () => { cut(); at('track'); Object.assign(S.tracks[0], {from: `${shift(TODAY, -11)}T08:00`, uses: S.tracks[0].uses.filter(u => u.at.slice(0, 10) > shift(TODAY, -11))}); }, 'track-many': () => { at('track'); S.tracks[0].uses.push(...[[-79, '20:00'], [-90, '18:30'], [-101, '22:15'], [-118, '21:00']].map(([k, t], i) => ({id: `m${i}`, at: `${shift(TODAY, k)}T${t}`}))); }, 'erase-all': then(() => at('settings'), () => eraseSheet('all')), 'reduce-zero': () => { cut(); at('track'); S.tracks[0].uses = S.tracks[0].uses.filter(u => u.at.slice(0, 10) < monday(TODAY)); },
  'two': () => { S.tracks.push(CUT()); at('track'); }, 'track-empty': () => { S.tracks = []; at('track'); },
  'use': then(() => at('track'), press('use', {id: 't1'})), 'use-amount': then(() => { cut(); at('track'); }, press('use', {id: 't2'})), 'use-errors': then(() => { cut(); at('track'); }, press('use', {id: 't2'}), submit('use')), 'uses': then(() => at('track'), press('uses', {id: 't1'})), 'use-edit': then(() => { cut(); at('track'); }, () => ACT['use-edit']({dataset: {id: 't2', use: S.tracks[0].uses[0].id}})),
  'track-new': then(() => at('track'), press('track-new')), 'track-new-cut': then(() => at('track'), press('track-new'), fill({kind: 'cut'}), render), 'track-errors': then(() => at('track'), press('track-new'), fill({kind: 'cut', kindT: 'cut'}), render, submit('track')), 'track-change': then(() => { cut(); at('track'); }, press('track-change', {id: 't2'})),
  'track-end': then(() => at('track'), press('track-end', {id: 't1'})), 'track-remove': then(() => at('track'), press('track-remove', {id: 't1'})),
  'track-ended': () => { at('track'); S.open = true; S.endedTracks = [Object.assign(CUT(), {ended: 'Ended on 12 Dec'})]; }, 'uses-all': then(() => { cut(); at('track'); }, press('uses', {id: 't2'}), press('uses-all', {id: 't2'})),
  'track-loading': () => { at('track'); problem('loading')(); }, 'track-failed': () => { at('track'); problem('failed')(); }, 'track-erased': () => { at('track'); problem('erased')(); },
  'track-offline': () => { at('track'); problem('offline')(); kept('Cigarettes, 1 use', 'Private entry', 'track'); }, 'track-refused': () => { at('track'); S.unsent = [{what: 'Cigarettes, 1 use', hidden: 'Private entry', at: '13:05', on: 'track', no: 'This track was removed on another device. The entry was not saved.'}]; },
  // Today, More, Settings
  'today': () => at('today'), 'today-bare': () => { at('today'); S.habits = []; S.tracks = []; }, 'today-private': then(() => at('today'), press('use')), 'today-two': then(() => { S.tracks.push(CUT()); at('today'); }, press('use')), 'today-offline': () => { at('today'); kept('Cigarettes, 1 use', 'Private entry', 'track'); S.unsent.unshift({what: 'Weight, 79.6 kg, today', at: '07:10', on: 'goals'}, {what: 'Phone out of the bedroom, today: done', at: '07:12', on: 'goals', of: 'h3'}); S.habits[2].weeks[4] = 'yyny...'; S.problem = 'offline'; }, 'today-failed': () => { at('today'); S.problem = 'failed'; },
  'more': () => at('more'), 'settings': () => at('settings'), 'erase-goals': then(() => at('settings'), press('erase')), 'erase-track': then(() => at('settings'), () => eraseSheet('track')), 'erase-targets': then(() => at('settings'), () => eraseSheet('targets')), 'waiting': () => { at('settings'); S.waiting = ['Dependency tracking']; }, 'nutrition': () => at('nutrition'), 'body': () => at('body'),
});
START[location.hash.slice(1).split('.')[0] || 'goals']?.();
listen();
render();
after.forEach(f => f());
document.documentElement.dataset.ready = '1';
