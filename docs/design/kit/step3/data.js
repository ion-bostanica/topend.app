// Invented plans, routines and marks, and the rules that make a day's list from them.
export const PARTS = [['morning', 'Morning', 'in the morning'], ['midday', 'Midday', 'at midday'], ['evening', 'Evening', 'in the evening'], ['bedtime', 'Bedtime', 'at bedtime']];
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const UNITS = [['mg', 'mg'], ['µg', 'µg'], ['g', 'g'], ['ml', 'ml'], ['IU', 'IU'], ['tablet', 'tablets'], ['capsule', 'capsules'], ['drop', 'drops'], ['puff', 'puffs']];
const pad = x => String(x).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const at = date => new Date(date + 'T12:00'), shift = (date, k) => { const d = at(date); d.setDate(d.getDate() + k); return iso(d); };
export const weekday = date => (at(date).getDay() + 6) % 7, clock = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const TODAY = iso(new Date());
export const day = (date, year = date.slice(0, 4) !== TODAY.slice(0, 4)) => `${at(date).getDate()} ${MONTHS[at(date).getMonth()]}${year ? ' ' + date.slice(0, 4) : ''}`;
export const longDay = date => `${DAYS[weekday(date)]} ${day(date)}`;
export const unit = (a, u) => (UNITS.find(x => x[0] === u) || [u, u])[+a === 1 ? 0 : 1], dose = (a, u) => a ? `${a} ${unit(a, u)}` : '';
export const and = list => list.join(', ').replace(/, ([^,]*)$/, ' and $1');

const d = k => shift(TODAY, k);
const plan = (id, kind, name, unit, o) => ({id, kind, name, purpose: '', start: d(-60), ...o, versions: [{from: o.start || d(-60), unit, freq: 'daily', days: [], every: 2, parts: [['morning', '']], doses: [], end: '', note: '', ...o.v, steps: (o.v.steps || []).map((x, i) => [`${id}${i}`, x])}]});
export const PLANS = [
  plan('cet', 'medication', 'Cetirizine', 'mg', {purpose: 'Allergy', v: {doses: [[d(-60), 10]], parts: [['morning', '07:30']]}}),
  plan('pre', 'medication', 'Prednisolone', 'mg', {start: d(-7), purpose: 'Course from the doctor', v: {doses: [[d(-7), 10], [d(0), 5]], end: d(13), note: 'With breakfast'}}),
  plan('ibu', 'medication', 'Ibuprofen', 'mg', {purpose: 'Headache', v: {freq: 'need', doses: [[d(-60), 400]], parts: []}}),
  plan('vid', 'supplement', 'Vitamin D', 'µg', {v: {doses: [[d(-60), 50]], note: 'With breakfast'}}),
  plan('cre', 'supplement', 'Creatine', 'g', {v: {doses: [[d(-60), 5]], parts: [['midday', '']]}}),
  plan('ome', 'supplement', 'Omega-3', 'g', {v: {doses: [[d(-60), 2]], parts: [['midday', '']], note: 'With lunch'}}),
  plan('b12', 'supplement', 'Vitamin B12', 'µg', {start: d(-9), v: {freq: 'every', every: 3, doses: [[d(-9), 500]], parts: [['midday', '']]}}),
  plan('mag', 'supplement', 'Magnesium', 'mg', {v: {doses: [[d(-60), 300]], parts: [['bedtime', '']]}}),
  plan('skm', 'routine', 'Skin care', '', {v: {steps: ['Cleanse', 'Moisturise', 'Sunscreen'], parts: [['morning', '']]}}),
  plan('tee', 'routine', 'Teeth', '', {v: {steps: ['Floss', 'Brush', 'Mouthguard'], parts: [['bedtime', '22:15']]}}),
  plan('fee', 'routine', 'Foot care', '', {v: {freq: 'days', days: [2, 5], steps: ['Soak', 'File', 'Cream'], parts: [['evening', '']]}}),
  plan('amo', 'medication', 'Amoxicillin', 'mg', {start: d(-22), purpose: 'Course from the doctor', v: {doses: [[d(-22), 500]], parts: [['morning', ''], ['midday', ''], ['bedtime', '']], end: d(-16)}}),
];

export const version = (p, date) => [...p.versions].reverse().find(v => v.from <= date) || p.versions[0];
export const doseOn = (v, date) => ([...v.doses].reverse().find(x => x[0] <= date) || v.doses[0] || [])[1];
export const ended = p => { const v = p.versions.at(-1); return !!v.end && v.end < TODAY; };
export function due(p, date) {
  const v = version(p, date);
  if (p.removed || date < p.start || (v.end && date > v.end) || v.freq === 'need') return false;
  return v.freq === 'daily' || (v.freq === 'days' ? v.days.includes(weekday(date)) : Math.round((at(date) - at(v.count || v.from)) / 864e5) % v.every === 0);
}
export const nameOn = (p, date) => version(p, date).name || p.name;
// A marked item stays as it was marked, whatever the plan became later.
export function itemsOn(plans, date, marks = {}) {
  const out = [];
  for (const [part] of PARTS) for (const p of plans) {
    const key = `${p.id}_${date}_${part}`;
    if (marks[key] && !p.removed) { out.push({key, plan: p, date, part, ...marks[key].it}); continue; }
    if (!due(p, date)) continue;
    const v = version(p, date), slot = v.parts.find(x => x[0] === part);
    if (slot) out.push({key, plan: p, date, part, name: nameOn(p, date), v, at: slot[1], dose: dose(doseOn(v, date), v.unit), steps: v.steps});
  }
  return out;
}
export const asMarked = ({name, v, at, dose, steps}) => ({name, v, at, dose, steps});
export const often = v => v.freq === 'daily' ? 'every day' : v.freq === 'days' ? `every ${v.days.length === 1 ? FULL[v.days[0]] : and([...v.days].sort().map(i => DAYS[i]))}` : v.freq === 'every' ? `every ${+v.every || 2} days` : 'as needed';
export const when = v => v.freq === 'need' ? '' : and(PARTS.filter(([id]) => v.parts.some(x => x[0] === id)).map(([id,, words]) => { const t = v.parts.find(x => x[0] === id)[1]; return words + (t ? ` (${t})` : ''); }));
export const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// done | skipped, the time it was made, and for a routine the state of each step by its id.
export function seedMarks(state) {
  const marks = {}, put = (it, s, t) => { marks[it.key] = {s, t, it: asMarked(it), steps: Object.fromEntries(it.steps.map(([id]) => [id, s]))}; };
  for (let k = 1; k <= 60; k++) for (const it of itemsOn(PLANS, d(-k))) {
    const gap = (k === 1 && ['mag', 'tee'].includes(it.plan.id)) || (k === 3 && it.part !== 'morning') || (k === 5 && it.plan.id === 'cre');
    if (!gap) put(it, k === 2 && it.plan.id === 'ome' ? 'skipped' : 'done', {morning: '07:42', midday: '12:55', evening: '18:40', bedtime: '22:20'}[it.part]);
  }
  for (const it of itemsOn(PLANS, TODAY)) {
    if (state === 'morning') continue;
    if (state === 'done') { put(it, 'done', {morning: '07:42', midday: '12:55', evening: '18:40', bedtime: '22:20'}[it.part]); continue; }
    if (it.part === 'morning') put(it, 'done', '07:42');
    if (it.plan.id === 'cre') put(it, 'done', '13:05');
    if (it.plan.id === 'ome') put(it, 'skipped', '13:05');
  }
  if (state === 'routine') marks[`skm_${TODAY}_morning`] = {...marks[`skm_${TODAY}_morning`], s: '', steps: {skm0: 'done', skm1: 'done'}};
  if (state === 'done') for (const it of itemsOn(PLANS, d(-1))) if (!marks[it.key]) put(it, 'done', '08:00');
  if (state === 'morning') for (const id of ['mag', 'tee']) delete marks[`${id}_${d(-1)}_bedtime`];
  return marks;
}
