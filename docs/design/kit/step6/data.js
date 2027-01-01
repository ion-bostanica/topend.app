// Invented plans, rules, nights and meals around Thursday 7 January 2027, and the check of a plan against the rules (R170, R171).
export {DAYS, FULL, iso, at, shift, weekday, clock, TODAY, day, longDay, and} from '../step3/data.js';
import {FULL, MONTHS, TODAY, shift, weekday, at, and} from '../step3/data.js';

export const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const fullDay = date => `${FULL[weekday(date)]} ${at(date).getDate()} ${MONTH[at(date).getMonth()]}`;
export const shortDay = date => `${at(date).getDate()} ${MONTHS[at(date).getMonth()]}`;
export const MONDAY = shift(TODAY, -weekday(TODAY)), NEXT = shift(MONDAY, 7);
export const span = (from, n) => Array.from({length: n}, (_, i) => shift(from, i));

// What a session can serve: active goals, then active habits.
export const AIMS = () => ({
  bench: {name: 'Bench press 80 kg', kind: 'Goal'}, run: {name: 'Run 10 km in 50 minutes', kind: 'Goal'}, weight: {name: 'Body weight 78 kg', kind: 'Goal'}, train: {name: 'Train on 4 days of the week', kind: 'Habit'},
});
let k = 0;
const ses = (time, kind, min, effort, aim, why) => ({id: `s${++k}`, time, kind, min, effort, aim, why});
const D = i => shift(MONDAY, i);
export const INTERVALS = () => ses('18:00', 'Intervals', 60, 'hard', 'run', 'Two days after Tuesday’s strength session. Short fast parts bring the 10 km time down.');
export const WEEK = () => ({
  [D(0)]: [ses('18:00', 'Run', 40, 'easy', 'run', 'An easy start after a week with little training.')],
  [D(1)]: [ses('18:30', 'Strength, upper body', 60, 'hard', 'bench', 'Your last bench press entry was 72.5 kg. This is the first of two heavy sessions before you test it again.')],
  [D(2)]: [ses('12:30', 'Swim', 30, 'easy', 'train', 'Easy on the day after a hard one, inside your lunch break.')],
  [D(3)]: [INTERVALS()],
  [D(4)]: [],
  [D(5)]: [ses('09:30', 'Long run', 75, 'hard', 'run', 'Your guidance puts the long run on a Saturday. Friday is free before it.')],
  [D(6)]: [],
});
export const REST = () => ({
  [D(3)]: [ses('18:00', 'Run', 40, 'easy', 'run', 'You slept 5:10 h, so today stays easy.')],
  [D(4)]: [],
  [D(5)]: [ses('09:30', 'Long run', 80, 'hard', 'run', 'The one long run of the week, with a free day before and after it.')],
  [D(6)]: [],
});
export const AHEAD = () => ({
  [D(7)]: [],
  [D(8)]: [ses('18:30', 'Strength, upper body', 60, 'hard', 'bench', 'Seven days after the last heavy session, with a free day before it.')],
  [D(9)]: [ses('07:15', 'Run', 40, 'easy', 'run', 'Easy between two hard days, before breakfast: your fasting window ends at 12:00.')],
  [D(10)]: [ses('18:00', 'Intervals', 55, 'hard', 'run', 'You have trained on most Thursdays of the last four weeks.')],
  [D(11)]: [],
  [D(12)]: [ses('09:30', 'Long run', 85, 'hard', 'run', 'Ten minutes longer than the last one. Friday and Sunday are free.'), ses('17:00', 'Mobility', 20, 'easy', 'train', 'Short and easy, at home.')],
  [D(13)]: [],
});
export const MOBILITY = (time = '17:00') => ses(time, 'Mobility', 20, 'easy', 'train', 'Short and easy, at home.');
export const EASY = () => [ses('18:00', 'Run', 40, 'easy', 'run', 'Easy, and at the same time of day as planned.')];

// What the watch recorded. A walk counts too.
export const RECORDED = {[D(0)]: ['Run, 42 min, 7.1 km, 18:12'], [D(1)]: ['Strength, 58 min, 18:36'], [D(2)]: []};
export const WALK = 'Walk, 24 min, 1.9 km, 06:45';
export const ACTS = [['Strength', 'Tue 5 Jan', '18:36, 58 min', 486, [['Load', 96], ['Average pulse', 126]]], ['Run', 'Mon 4 Jan', '18:12, 42 min', 438, [['Load', 88], ['Average pulse', 141], ['', '7.1 km']]]];
export const NIGHTS = [['Fri', 432], ['Sat', 455], ['Sun', 470], ['Mon', 441], ['Tue', 426], ['Wed', 418], ['Thu', 310]];

// ---------- rules ----------
export const RULES = () => [
  {id: 'r1', type: 'hard'}, {id: 'r2', type: 'rest', least: 2, days: [6]}, {id: 'r5', type: 'text', text: 'Long runs on Saturday when the weather allows'},
  {id: 'r3', type: 'most', most: 5}, {id: 'r4', type: 'window', from: '21:00', to: '07:00', days: [0, 1, 2, 3, 4]}, {id: 'r6', type: 'text', text: 'Keep Wednesday short. I work late'},
];
export const TYPES = [['hard', 'No two hard days in a row', 'Checked by the app'], ['rest', 'Rest days', 'A least number a week, fixed weekdays, or both. Checked by the app'], ['most', 'Most sessions a week', 'Checked by the app'], ['window', 'No session between two times', 'On every day or on chosen weekdays. Checked by the app'], ['text', 'Guidance in your own words', 'For the AI, not checked']];
const run = days => days.length > 2 && days.every((d, i) => !i || d === days[i - 1] + 1) ? `${FULL[days[0]]} to ${FULL[days.at(-1)]}` : and(days.map(d => FULL[d]));
export function ruleText(r) {
  if (r.type === 'hard') return 'No two hard days in a row';
  if (r.type === 'rest') return `Rest days: ${[r.least && `at least ${r.least} a week`, r.days.length && `always ${run(r.days)}`].filter(Boolean).join(', and ')}`;
  if (r.type === 'most') return `At most ${r.most} ${r.most === 1 ? 'session' : 'sessions'} a week`;
  if (r.type === 'window') return `No session between ${r.from} and ${r.to}, on ${r.days.length === 7 ? 'every day' : run(r.days)}`;
  return r.text;
}
export const typeOf = l => !l.length ? 'Rest' : l.some(s => s.effort === 'hard') ? 'Hard' : 'Easy';
const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
// A window over midnight belongs to the weekday it starts on (R170), so its morning half is asked of the day before.
const windowOf = (s, date, r) => {
  const a = mins(s.time), z = a + +s.min, f = mins(r.from), t = mins(r.to), w = weekday(date), over = f > t, hit = (x, y) => a < y && z > x;
  if (r.days.includes(w) && hit(f, over ? t + 1440 : t)) return 'own';
  return over && r.days.includes((w + 6) % 7) && hit(f - 1440, t) ? 'before' : '';
};
const pick = (days, f) => Object.fromEntries(Object.entries(days).filter(([d]) => f(d)));
// The rules a plan breaks, in the owner's order (R171). `days` is the plan, `around` the confirmed days next to it, `was` what was confirmed on the plan's own days
// when it changes them. Only what the plan breaks or makes worse counts.
export function broken(days, rules, around = {}, was = {}) {
  const dates = Object.keys(days).sort(), all = {...around, ...days}, before = {...pick(around, d => !(d in days)), ...was}, monday = shift(dates[0], -weekday(dates[0])), week = span(monday, 7), out = [];
  const hard = (l, d) => !!l[d] && typeOf(l[d]) === 'Hard', sum = l => week.reduce((n, d) => n + (l[d]?.length || 0), 0);
  // Every day of the week that has a plan counts; where one has none, the least number is taken in proportion, rounded down.
  const rest = (l, least) => { const n = week.filter(d => l[d]).length, free = week.filter(d => l[d] && !l[d].length).length, need = Math.floor(least * n / 7); return {n, free, need, short: Math.max(0, need - free)}; };
  for (const r of rules) {
    let why = '';
    if (r.type === 'hard') for (const d of dates) for (const [a, z] of [[shift(d, -1), d], [d, shift(d, 1)]]) if (!why && hard(all, a) && hard(all, z) && !(hard(before, a) && hard(before, z))) why = `${fullDay(a)} and ${fullDay(z)} are both hard.`;
    if (r.type === 'rest') {
      const on = dates.find(d => r.days.includes(weekday(d)) && days[d].length > (before[d]?.length || 0)), x = rest(all, r.least);
      if (on) why = `${fullDay(on)} has a session.`; else if (x.short > rest(before, r.least).short) why = `${x.free === 1 ? '1 day' : x.free ? `${x.free} days` : 'No day'} without a session ${x.n === 7 ? 'from Monday to Sunday' : `in the ${x.n} days with a plan`}. The rule needs at least ${x.need}.`;
    }
    if (r.type === 'most') { const have = sum(all); if (have > r.most && have > sum(before)) why = `${have} sessions from Monday to Sunday. The rule allows at most ${r.most}.`; }
    if (r.type === 'window') for (const d of dates) for (const s of days[d]) { const w = windowOf(s, d, r); if (!why && w && !before[d]?.some(x => x.time === s.time && +x.min === +s.min)) why = `${s.kind} on ${fullDay(d)} is at ${s.time}, for ${s.min} minutes.${w === 'before' ? ` That time still belongs to ${FULL[(weekday(d) + 6) % 7]}.` : ''}`; }
    if (why) out.push({r, why});
  }
  return out;
}

// ---------- the saved items of a day, as in Medication and care ----------
export const ITEMS = () => [
  ['Morning', [['07:30', 'Cetirizine', '10 mg'], ['', 'Vitamin D', '1 tablet, with breakfast'], ['', 'Morning skin care', '3 steps']]],
  ['Midday', [['', 'Creatine', '5 g']]],
  ['Evening', [['', 'Evening skin care', '4 steps']]],
  ['Bedtime', [['', 'Magnesium', '300 mg'], ['22:15', 'Teeth', '3 steps']]],
];
export const BUILT = [['Nights with recovery', '14 days, 13 nights'], ['Activities', '28 days, 11 activities'], ['Weigh-ins', '28 days, 9 weigh-ins'], ['Food totals and targets', '14 days, 13 with meals'], ['Day types and fasting windows', 'As they are in Settings'], ['Plan rules', '4 checked, 2 as guidance']];
