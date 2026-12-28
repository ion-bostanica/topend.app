// Invented nights and activities. An activity goes by its kind: Garmin's own names carry places. A night belongs to the day it ends on; minutes, not a timeline.
export {DAYS, MONTHS, iso, at, shift, weekday, clock, TODAY, day, longDay} from '../step3/data.js';
import {TODAY, shift} from '../step3/data.js';

const d = k => shift(TODAY, k);
export const FIRST = d(-365);
const night = (from, to, deep, light, rem, awake, score, hrv, battery, pulse, o = {}) => ({from, to, deep, light, rem, awake, score, hrv, battery, pulse, naps: 0, ...o});
const act = (id, name, at, min, kcal, o = {}) => ({id, name, at, min, kcal, ...o});
export const WALK = act('a1', 'Walk', '08:05', 24, 64, {pulse: 98, high: 117, load: 9, effect: 'Recovery'});
export const STRENGTH = act('a2', 'Strength', '11:30', 58, 656, {pulse: 128, high: 164, load: 104, effect: 'Anaerobic capacity', aerobic: 2.4, anaerobic: 3.1});
const HARD = 600;
const SKI = act('a3', 'Backcountry skiing and snowboarding', '09:10', 134, 1284, {pulse: 141, high: 176, load: 212, effect: 'Aerobic base', aerobic: 4.1, anaerobic: 1.2, km: 18.4});
const RUN = act('a4', 'Run', '18:20', 42, 438, {pulse: 149, high: 171, load: 122, effect: 'Tempo', aerobic: 3.6, anaerobic: 0.8, km: 7.6});
export const days = () => ({
  [d(0)]: {type: 'Hard day', plan: HARD, night: night('23:18', '06:52', 82, 228, 104, 40, 81, [58, 'Balanced', 52, 66], [24, 86], 51), acts: [WALK], fetched: 'today at 07:08'},
  [d(-1)]: {type: 'Easy day', plan: 300, night: night('00:21', '07:03', 61, 214, 88, 39, 68, [49, 'Unbalanced', 52, 66], [18, 63], 55), acts: [], fetched: 'today at 07:08'},
  [d(-2)]: {type: 'Hard day', plan: HARD, night: night('23:02', '07:11', 94, 251, 118, 26, 88, [61, 'Balanced', 52, 66], [21, 94], 50, {naps: 25}), acts: [SKI, {...WALK, id: 'a5', at: '19:40'}], fetched: 'yesterday at 07:05'},
  [d(-3)]: {type: 'Rest day', plan: 0, night: null, acts: [], fetched: 'Sat 26 Dec at 07:06'},
  [d(-4)]: {type: 'Hard day', plan: HARD, night: night('23:40', '06:48', 74, 236, 96, 22, 79, [56, 'Balanced', 52, 66], [26, 82], 52), acts: [RUN], fetched: 'Fri 25 Dec at 07:07'},
  [d(-5)]: {type: 'Easy day', plan: 300, night: night('22:55', '06:30', 88, 240, 101, 26, 84, [59, 'Balanced', 52, 66], [22, 89], 51), acts: [{...WALK, id: 'a6'}], fetched: 'Thu 24 Dec at 07:05'},
  [d(-6)]: {type: 'Hard day', plan: HARD, night: night('01:10', '06:40', 48, 190, 62, 30, 54, [44, 'Low', 52, 66], [12, 47], 58), acts: [{...STRENGTH, id: 'a7'}], fetched: 'Wed 23 Dec at 07:08'},
});
export const older = () => ({type: 'Hard day', plan: HARD, night: night('23:25', '07:00', 79, 233, 103, 40, 80, [57, 'Balanced', 51, 65], [23, 85], 52), acts: [{...RUN, id: 'a8'}], fetched: 'Tue 22 Dec at 19:40, with the first sync'});
