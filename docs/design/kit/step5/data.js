// Invented weigh-ins, goals, habits and tracks, and the rules that make a status, a week and a run from them.
export {DAYS, MONTHS, iso, at, shift, weekday, clock, TODAY, day, longDay} from '../step3/data.js';
import {TODAY, shift, at, weekday, longDay} from '../step3/data.js';

const d = k => shift(TODAY, k), DAY = 864e5;
export const apart = (a, b) => Math.round((at(b) - at(a)) / DAY);
export const monday = date => shift(date, -weekday(date));
const hm = m => `${Math.floor(m / 60)}:${String(Math.round(m) % 60).padStart(2, '0')}`;
const one = (k, a, b) => `${k} ${k === 1 ? a : b}`;

// step: the smallest useful step of the measure. src: where its values come from.
export const MEASURES = {
  weight: {name: 'Body weight', unit: 'kg', dec: 1, step: 0.5, src: 'weigh-ins', group: 'Body'},
  energy: {name: 'Energy', unit: 'kcal', per: 'a day', step: 100, src: 'meals', group: 'Food per day'},
  headroom: {name: 'Energy over or under the target', unit: 'kcal', per: 'a day', step: 100, src: 'meals', group: 'Food per day'},
  protein: {name: 'Protein', unit: 'g', per: 'a day', step: 5, src: 'meals', group: 'Food per day'},
  carbs: {name: 'Carbohydrate', unit: 'g', per: 'a day', step: 10, src: 'meals', group: 'Food per day'},
  fat: {name: 'Fat', unit: 'g', per: 'a day', step: 5, src: 'meals', group: 'Food per day'},
  sleep: {name: 'Sleep', unit: 'h', time: true, per: 'a night', step: 10, src: 'nights', group: 'Sleep'},
  bedtime: {name: 'Bedtime', unit: '', clock: true, step: 10, src: 'nights', group: 'Sleep'},
  wake: {name: 'Wake time', unit: '', clock: true, step: 10, src: 'nights', group: 'Sleep'},
  score: {name: 'Sleep score', unit: 'of 100', step: 3, src: 'nights', group: 'Sleep'},
  naps: {name: 'Naps', unit: 'min', per: 'a day', step: 5, src: 'nights', group: 'Sleep'},
  hrv: {name: 'Heart rate variability', unit: 'ms', step: 2, src: 'nights', group: 'Recovery'},
  pulse: {name: 'Resting heart rate', unit: 'a minute', step: 1, src: 'nights', group: 'Recovery'},
  battery: {name: 'Body Battery on waking', unit: 'of 100', step: 3, src: 'nights', group: 'Recovery'},
  training: {name: 'Training', unit: 'sessions', per: 'a week', step: 0.5, dec: 1, src: 'activities', group: 'Training'},
  plan: {name: 'A plan or routine', unit: 'days', per: 'a week', step: 0.5, dec: 1, src: 'marks', group: 'Plans and care'},
  own: {name: 'A number of my own', unit: '', step: 0, dec: 1, src: 'your entries', group: 'My own'},
};
export const val = (g, v) => { const m = g.m ? MEASURES[g.m] : g; return m.time || m.clock ? hm(v) : (+v).toFixed(m.dec && v % 1 ? m.dec : 0).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
export const unit = g => g.unit ?? MEASURES[g.m].unit;
export const full = (g, v) => `${val(g, v)}${unit(g) ? ` ${unit(g)}` : ''}`;
export const nameOf = g => g.name || MEASURES[g.m].name;

const wave = [0.3, -0.4, 0.1, 0.5, -0.2, -0.5, 0.2, 0.4, -0.3, 0];
// [days ago, value]; the wave stands for the ups and downs of a real scale.
const run = (from, to, a, b, every, size, off = 0) => { const o = {}; for (let k = from, i = 0; k <= to; k += every, i++) o[d(k)] = +(a + (b - a) * (k - from) / (to - from) + wave[i % 10] * size + (k > -14 ? off : 0)).toFixed(1); return o; };
const without = (o, ...ks) => { for (const k of ks) delete o[d(k)]; return o; };
export const WEIGHTS = () => without(run(-63, 0, 84, 79.5, 1, 0.9, 0.2), ...[-60, -58, -55, -53, -52, -49, -47, -44, -41, -40, -37, -35, -32, -29, -27, -26, -23, -20, -18, -15, -12, -10, -7, -4, -2, 0]);
// Protein from Monday 30 Nov, day by day; null is a day without meals. The habit on protein is worked out from the same numbers.
const PROTEIN = [124, 121, 104, 123, 126, 101, 98, 125, 122, 128, 97, null, 124, 129, 126, null, 131, 127, 134, 102, 128, 133, 129, 136, null, 130, null, 127, 134, 103, 128];
const protein = () => Object.fromEntries(PROTEIN.map((v, i) => [d(i - 31), v]).filter(x => x[1] != null));
export const LIVE = {series: null};
export const SERIES = () => ({
  weight: WEIGHTS(), protein: protein(),
  sleep: without(run(-40, 0, 440, 446, 1, 40), -6), bench: {[d(-75)]: 80, [d(-58)]: 82.5, [d(-41)]: 85},
});
export const GOALS = () => [
  {id: 'g1', m: 'weight', from: d(-63), start: 84, target: 78, end: d(21)},
  {id: 'g2', m: 'protein', from: d(-30), start: 118, target: 150, end: d(31)},
  {id: 'g3', m: 'sleep', keep: 20, from: d(-40), start: 440, target: 450, end: d(90)},
  {id: 'g4', m: 'own', key: 'bench', name: 'Bench press', unit: 'kg', dec: 1, from: d(-75), start: 80, target: 95, end: d(60)},
];
export const lineAt = (g, date) => g.keep ? g.target : g.start + (g.target - g.start) * Math.min(1, Math.max(0, apart(g.from, date) / apart(g.from, g.end)));
const mean = l => l.reduce((a, b) => a + b, 0) / l.length;
const WORD = {ahead: 'Ahead', on: 'On track', risk: 'At risk', off: 'Off track', stalled: 'Stalled', none: 'Not enough data yet', reached: 'Reached', early: 'Reached', not: 'Not reached', stop: 'No new data'};

// The status and everything it rests on.
export function judge(g, all) {
  const data = all[g.key || g.m] || {}, dates = Object.keys(data).filter(x => x >= g.from && x <= g.end).sort(), last = Object.keys(data).filter(x => x <= g.end).sort().at(-1), over = g.end < TODAY, until = over ? g.end : TODAY;
  const own = g.m === 'own', days = Array.from({length: 14}, (_, i) => shift(until, i - 13)), used = own ? (last ? [last] : []) : days.filter(x => data[x] != null);
  const need = own ? 1 : g.m === 'weight' ? 3 : 7, fresh = !own || (last && apart(last, until) <= 30);
  const now = used.length ? mean(used.map(x => data[x])) : null, line = used.length ? mean(used.map(x => lineAt(g, x))) : lineAt(g, until), step = MEASURES[g.m].step, change = Math.abs(g.target - g.start), margin = g.keep || Math.max(change / 10, step);
  const dir = Math.sign(g.target - g.start) || 1, gap = now == null ? 0 : g.keep ? -Math.abs(now - g.target) : (now - line) * dir, there = now != null && (g.keep ? -gap <= margin : (now - g.target) * dir >= 0);
  const before = Array.from({length: 14}, (_, i) => shift(until, i - 41)).filter(x => data[x] != null), moved = !own && apart(g.from, until) >= 28 && before.length && now != null ? (now - mean(before.map(x => data[x]))) * dir : null, asked = change * 28 / apart(g.from, g.end);
  // At the end the average is held against the line over the same days, as while it runs; a typed number against the target itself.
  const near = x => +x.toFixed(MEASURES[g.m].dec || 0), end = now != null && (g.keep || own ? there : (near(now) - near(line)) * dir >= 0);
  let s = used.length < need || !fresh ? 'none' : over ? (end ? 'reached' : 'not') : there && !g.keep ? 'early' : gap >= margin && !g.keep ? 'ahead' : gap >= -margin ? 'on' : gap >= -2 * margin ? 'risk' : 'off';
  if (['risk', 'off'].includes(s) && !g.keep && moved != null && moved < asked / 4) s = 'stalled';
  if (g.stop && !(over && s !== 'none')) s = 'stop';
  return {s, word: WORD[s], now, line, gap, margin, days, used, need, last, moved, asked, dir, data, dates, over, done: now == null || g.keep ? 0 : Math.max(0, Math.min(1, (now - g.start) / (g.target - g.start))), due: g.keep ? 0 : (line - g.start) / (g.target - g.start)};
}

// Each week is seven letters from Monday: y held, n did not, ? unknown, . still ahead. A weekly total has sessions in place of letters.
export const HABITS = () => [
  {id: 'h1', m: 'protein', text: 'Protein of at least 120 g', want: 5, src: 'From your meals', least: 120, first: d(-31)},
  {id: 'h2', m: 'training', text: 'Yoga', total: 3, unit: ['session', 'sessions'], src: 'From your watch, and sessions you add', weeks: [], first: d(-66), sessions: [[-1, 45, 'watch'], [-3, 30, 'watch'], [-5, 40, 'watch'], [-7, 45, 'hand'], [-9, 45, 'watch'], [-11, 30, 'watch'], [-13, 45, 'watch'], [-16, 45, 'watch'], [-18, 45, 'watch'], [-20, 40, 'watch'], [-23, 45, 'watch'], [-25, 30, 'watch'], [-27, 45, 'watch'], [-30, 45, 'watch']].map(([k, min, src], i) => ({id: `s${i}`, date: d(k), min, src}))},
  {id: 'h3', m: 'hand', text: 'Phone out of the bedroom', want: 6, src: 'You tick it', weeks: ['yyyynyy', 'yyyyyyn', 'yyynyyy', 'yyyyyny', 'yyn....'], first: d(-45)},
  {id: 'h4', m: 'bedtime', text: 'Asleep before 23:30', want: 5, src: 'From your nights', weeks: ['ynyynny', 'yynyyyn', 'nynnyny', 'yyny?yy', 'yyyy...'], first: d(-31)},
];
export function weekOf(h, i) {
  const from = shift(monday(TODAY), (i - 4) * 7), running = i === 4, cells = Array.from({length: 7}, (_, k) => shift(from, k));
  // Weeks before a habit was made do not count, and its first week can be kept but not missed.
  const before = shift(from, 6) < h.first, soft = s => before || (s === 'missed' && h.first > from) ? 'none' : s;
  if (h.sessions) {
    const list = h.sessions.filter(s => s.date >= from && s.date <= shift(from, 6)), want = h.total || h.want, k = !h.total ? new Set(list.map(s => s.date)).size : h.how === 'min' ? list.reduce((a, s) => a + s.min, 0) : list.length, left = running ? 7 - weekday(TODAY) : 0;
    return {from, running, cells: cells.map(x => ({date: x, w: before ? '?' : x > TODAY ? '.' : list.some(s => s.date === x) ? 'y' : x === TODAY ? '.' : 'n'})), k, want, left, s: before ? 'none' : k >= want ? 'kept' : running && (h.total || k + left >= want) ? 'run' : soft('missed')};
  }
  const w = h.least ? cells.map(x => x >= TODAY ? '.' : LIVE.series[h.m][x] == null ? '?' : LIVE.series[h.m][x] >= h.least ? 'y' : 'n').join('') : h.weeks[i], k = w.split('y').length - 1, open = w.split('.').length - 1, dark = w.split('?').length - 1;
  return {from, running, cells: cells.map((x, j) => ({date: x, w: w[j]})), k, want: h.want, left: open, dark, s: k >= h.want ? 'kept' : k + open + dark < h.want ? soft('missed') : running ? 'run' : 'none'};
}
export const weeksOf = h => [0, 1, 2, 3, 4].map(i => weekOf(h, i));
export function streakOf(h) {
  let k = h.more || 0;
  const l = weeksOf(h);
  for (let i = 4; i >= 0; i--) { if (l[i].s === 'kept') k++; else if (l[i].s === 'missed') return k - (h.more || 0); }
  return k;
}
export const weekWord = w => ({kept: 'Kept', missed: 'Missed', none: 'Not enough data yet', run: `${w.k} of ${w.want}`})[w.s];
export const weekSub = (h, w = weekOf(h, 4)) => { const what = h.total ? h.unit[1] : 'days'; return w.s === 'kept' ? `Kept this week, ${w.k} of ${w.want} ${what}` : w.s === 'missed' ? `${w.k} of ${w.want} ${what}, this week can’t be kept any more` : w.s === 'none' ? `${w.k} of ${w.want} ${what} in this first week` : `${w.k} of ${w.want} ${what} this week, ${one(w.left, 'day', 'days')} left`; };

// Tracks. A use is a moment in local time; amount only where the track has a unit.
const m = (k, t) => `${d(k)}T${t}`;
export const TRACKS = () => [
  {id: 't1', kind: 'stop', name: 'Cigarettes', from: m(-140, '08:00'), own: [], uses: [{id: 'u1', at: m(-23, '21:40')}, {id: 'u2', at: m(-64, '19:15')}, {id: 'u3', at: m(-71, '23:05')}]},
];
export const CUT = () => ({id: 't2', kind: 'cut', name: 'Alcohol', unit: 'drinks', max: 6, per: 'week', from: m(-80, '08:00'), uses: [[-1, '20:10', 2], [-2, '19:30', 1], [-6, '21:00', 3], [-8, '20:00', 2], [-12, '21:30', 2], [-13, '20:15', 3], [-19, '20:00', 3], [-20, '20:45', 3], [-22, '20:45', 1], [-26, '20:00', 4], [-27, '20:00', 2], [-33, '20:00', 4], [-34, '20:00', 4], [-40, '20:00', 5], [-41, '20:00', 4], [-47, '20:00', 6], [-48, '20:00', 3], [-54, '20:00', 5], [-55, '20:00', 5]].map(([k, t, a], i) => ({id: `c${i}`, at: m(k, t), amount: a}))});
export const NOW = () => new Date();
const MARKS = [1, 7, 30, 90, 365];
export const lengthWord = k => k === 7 ? '1 week' : one(k, 'day', 'days');
export function runsOf(t) {
  const uses = [...t.uses].sort((a, b) => b.at.localeCompare(a.at)), now = NOW(), since = uses[0]?.at || t.from, hours = (now - new Date(since)) / 36e5, days = Math.floor(hours / 24);
  const starts = [...uses.map(u => u.at), t.from], earlier = starts.slice(0, -1).map((x, i) => ({from: starts[i + 1], to: x, days: Math.floor((new Date(x) - new Date(starts[i + 1])) / DAY)}));
  const marks = [...new Set([...MARKS, ...(t.own || [])])].sort((a, b) => a - b), next = marks.find(x => x > hours / 24), span = Math.min(90, apart(t.from.slice(0, 10), TODAY) + 1), bad = new Set(uses.map(u => u.at.slice(0, 10)).filter(x => apart(x, TODAY) < span)).size;
  return {since, first: !uses.length, hours, days, earlier, longest: Math.max(days, ...earlier.map(r => r.days)), next, passed: marks.filter(x => x <= hours / 24), span, clear: span - bad};
}
export function periodsOf(t) {
  const len = t.per === 'week' ? 7 : 1, first = t.per === 'week' ? monday(TODAY) : TODAY;
  const list = Array.from({length: 9}, (_, i) => { const from = shift(first, (i - 8) * len), to = shift(from, len - 1), l = t.uses.filter(u => u.at.slice(0, 10) >= from && u.at.slice(0, 10) <= to); return {from, to, sum: l.reduce((a, u) => a + (u.amount || 1), 0), uses: l}; });
  // Only full periods since the start count, so a new track shows no trend it does not have.
  const past = list.slice(0, 8).filter(x => x.from >= t.from.slice(0, 10)), avg = l => l.length === 4 ? mean(l.map(x => x.sum)) : null;
  return {past, now: list[8], late: avg(past.slice(-4)), early: past.length === 8 ? avg(past.slice(0, 4)) : null};
}
export const momentWord = at => { const [x, t] = at.split('T'); return x === TODAY ? `today at ${t}` : `${longDay(x)} at ${t}`; };
export {one, hm};
