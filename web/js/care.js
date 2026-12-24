import {btn, plural, keyOf, applyVars, esc as escaped} from './log.js';

const PARTS = [['morning', 'Morning', 'in the morning'], ['midday', 'Midday', 'at midday'], ['evening', 'Evening', 'in the evening'], ['bedtime', 'Bedtime', 'at bedtime']];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const UNITS = [['mg', 'mg'], ['µg', 'µg'], ['g', 'g'], ['ml', 'ml'], ['IU', 'IU'], ['tablet', 'tablets'], ['capsule', 'capsules'], ['drop', 'drops'], ['puff', 'puffs']];
const KIND = [['medication', 'Medication'], ['supplement', 'Supplements'], ['routine', 'Care routines']];
const FREQ = [['daily', 'Every day'], ['days', 'Chosen weekdays'], ['every', 'Every few days'], ['need', 'As needed']];
const LAST = '9999-12-31';
const AWAY = 'TopEnd can’t reach its server.';

let ctx = null;
let root = null;
let view = 'care';
let shellState = 'home';
let S = fresh();
let dialog = null;
let session = 0;

function fresh() {
  return {loaded: false, failed: '', today: '', answer: '', plans: [], folds: {}, form: null, target: null, asked: 0, read: false};
}

// ---------- words and days ----------
const esc = s => escaped(s ?? '');
const act = (label, name, cls = '', id = null, extra = '') => btn(label, name, cls, `${id == null ? '' : ` data-id="${esc(id)}"`}${extra}`);
const link = (label, name, id = null, aria = '') => `<button class="te-link" type="button" data-act="${name}"${id == null ? '' : ` data-id="${esc(id)}"`}${aria ? ` aria-label="${esc(aria)}"` : ''}>${label}</button>`;
const at = date => new Date(date + 'T00:00:00Z');
const shift = (date, k) => new Date(at(date).getTime() + k * 86400000).toISOString().slice(0, 10);
const weekday = date => (at(date).getUTCDay() + 6) % 7;
const day = date => `${at(date).getUTCDate()} ${MONTHS[at(date).getUTCMonth()]}${date.slice(0, 4) === S.today.slice(0, 4) ? '' : ' ' + date.slice(0, 4)}`;
const longDay = date => `${DAYS[weekday(date)]} ${day(date)}`;
const unit = (a, u) => (UNITS.find(x => x[0] === u) || [u, u])[+a === 1 ? 0 : 1];
const dose = (a, u) => a ? `${a} ${unit(a, u)}` : '';
const and = list => list.join(', ').replace(/, ([^,]*)$/, ' and $1');
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const often = v => v.freq === 'daily' ? 'every day' : v.freq === 'days' ? `every ${v.days.length === 1 ? FULL[v.days[0]] : and([...v.days].sort().map(i => DAYS[i]))}` : v.freq === 'every' ? `every ${+v.every || 2} days` : 'as needed';
const when = v => v.freq === 'need' ? '' : and(PARTS.filter(([id]) => v.parts.some(x => x[0] === id)).map(([id,, words]) => { const t = v.parts.find(x => x[0] === id)[1]; return words + (t ? ` (${t})` : ''); }));
const newId = () => crypto.randomUUID ? crypto.randomUUID() : Date.now() + Math.random().toString(16).slice(2);

// ---------- the service's answer, as the forms hold a plan ----------
const versionOf = v => ({
  from: v.from, count: v.countedFrom, name: v.name, purpose: v.purpose || '', note: v.note || '', unit: v.unit || '', freq: v.schedule, every: v.every, end: v.end || '',
  days: (v.weekdays || []).map(d => FULL.findIndex(x => x.toUpperCase() === d)), parts: (v.parts || []).map(x => [x.part, x.time || '']),
  doses: (v.doses || []).map(x => [x.day, x.amount]), steps: (v.steps || []).map(x => [x.id, x.text]),
});
const planOf = id => S.plans.find(p => p.id === id);
const version = (p, date) => p.versions.findLast(v => v.from <= date) || p.versions[0];
const doseOn = (v, date) => (v.doses.findLast(x => x[0] <= date) || v.doses[0] || [])[1];

// ---------- the list ----------
const head = (title, sub, [label, name]) => `<header class="top"><div>${link(label, name)}</div><h1 class="title" id="s1-h" tabindex="-1">${title}</h1>${sub ? `<div class="te-small te-soft nu-sub">${sub}</div>` : ''}</header>`;
const MORE = ['More', 'ca-more'], CARE = ['Plans and care', 'ca-list'];
const SKEL = '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--ring"></div></div></section>';
const addButtons = () => act('Add medication or supplement', 'ca-new', ' te-btn--primary', 'medication') + act('Add a care routine', 'ca-new', '', 'routine');

function waitingHtml() {
  if (shellState === 'offline') return '<section class="blk"><p class="te-small te-soft">Your plans show when you’re back online.</p></section>';
  if (S.failed === 'noZone') return `<section class="s1-note" aria-labelledby="f-h"><h2 id="f-h">No body data or targets.</h2><p class="te-small">Set up TopEnd again to see your plans.</p><div class="te-row">${act('Set up', 'ca-setup', ' te-btn--primary te-btn--small')}</div></section>`;
  if (S.failed) return `<section class="s1-note" aria-labelledby="f-h"><h2 id="f-h">Your plans could not load.</h2><div class="te-row">${act('Load again', 'ca-reload', ' te-btn--primary te-btn--small')}</div></section>`;
  return SKEL;
}

function planRow(p) {
  const today = S.today, v = version(p, today), later = p.versions.at(-1), amount = doseOn(v, today), next = v.doses.find(x => x[0] > today && (later === v || x[0] < later.from));
  const change = later !== v && `From ${longDay(later.from)}: ${[later.name !== v.name && esc(later.name), esc(dose(doseOn(later, later.from), later.unit)), often(later), when(later)].filter(Boolean).join(', ')}`;
  const coming = [next && `${esc(dose(next[1], v.unit))} from ${longDay(next[0])}`, later.end && `last day ${longDay(later.end)}`].filter(Boolean).join(', ');
  const about = [p.start > today ? `Starts ${longDay(p.start)}` : `Since ${day(p.start)}`, esc(v.purpose), esc(v.note)].filter(Boolean).join('. ') + '.';
  return `<article class="te-meal"><div class="te-meal__top"><h3>${esc(v.name)}</h3>${amount ? `<span class="te-num">${amount} <small>${esc(unit(amount, v.unit))}</small></span>` : ''}</div><p class="te-small">${cap(often(v))}${when(v) ? `, ${when(v)}` : ''}</p>${v.steps.length ? `<p class="te-small">${v.steps.map(x => esc(x[1])).join(', ')}</p>` : ''}${change ? `<p class="te-small">${change}</p>` : ''}${coming ? `<p class="te-small">${cap(coming)}</p>` : ''}<p class="te-small te-soft">${about}</p>`
    + `<div class="te-row">${link('Change', 'ca-change', p.id, `Change ${p.name}`)}${link('Stop', 'ca-stop', p.id, `Stop ${p.name}`)}</div></article>`;
}

function endedRow(p) {
  const v = p.versions.at(-1), a = doseOn(v, v.end);
  return `<article class="te-meal"><div class="te-meal__top"><h3>${esc(p.name)}</h3>${a ? `<span class="te-num">${a} <small>${esc(unit(a, v.unit))}</small></span>` : ''}</div><p class="te-small">${day(p.start)} to ${day(v.end)}. ${cap(often(v))}${when(v) ? `, ${when(v)}` : ''}</p><div class="te-row">${link('Remove', 'ca-remove', p.id, `Remove ${p.name}`)}</div></article>`;
}

const fold = (id, title, sub, html) => `<details class="te-fold" data-fold="${id}"${S.folds[id] ? ' open' : ''}><summary id="ca-fold-${id}"><span><b>${title}</b><small>${sub}</small></span></summary><div>${html}</div></details>`;

function careHtml() {
  if (shellState === 'offline' || !S.loaded) return head('Plans and care', '', MORE) + waitingHtml();
  const live = S.plans.filter(p => !p.ended), old = S.plans.filter(p => p.ended);
  if (!S.plans.length) return head('Plans and care', '', MORE) + `<div class="te-empty"><b class="te-fig" aria-hidden="true">0</b><h2>Nothing planned yet</h2><p>A plan holds what you take or do, how often, and from which day. TopEnd lists it on Today when it is due.</p><div class="te-row">${addButtons()}</div></div>`;
  const lists = KIND.map(([id, label]) => [id, label, live.filter(p => p.kind === id)]);
  const groups = lists.map(([id, label, l]) => l.length ? `<section aria-labelledby="k-${id}"><h2 class="heading te-pad" id="k-${id}">${label}</h2>${l.map(planRow).join('')}</section>` : '').join('');
  const past = old.length ? `<section class="te-folds" aria-label="Ended plans">${fold('ended', 'Ended', `${plural(old.length, 'plan', 'plans')}, kept with every mark`, old.map(endedRow).join(''))}</section>` : '';
  return head('Plans and care', 'What you take and do. Today lists it on the days it is due.', MORE) + `<div class="te-row te-pad">${addButtons()}</div><div class="ca-grid${lists.every(([,, l]) => l.length) ? ' ca-grid--3' : ''}">${groups}${past}</div>`;
}

// ---------- the forms ----------
function blank(kind) {
  return {id: '', newId: newId(), kind, name: '', unit: 'mg', amount: '', purpose: '', note: '', freq: 'daily', days: [], every: 3, parts: [['morning', '']], start: S.today, end: '', more: [], steps: [[newId(), '']], from: S.today, errs: {}};
}
function editing(p) {
  const v = p.versions.at(-1), from = v.from > S.today ? v.from : S.today;
  return {id: p.id, plan: p, kind: p.kind, name: p.name, unit: v.unit || 'mg', amount: doseOn(v, from) ?? '', purpose: p.purpose, note: v.note, freq: v.freq, days: [...v.days], every: v.every || 3, parts: v.parts.length ? v.parts.map(x => [...x]) : [['morning', '']],
    start: p.start, end: v.end, more: v.doses.filter(x => x[0] > from).map(x => [...x]), steps: v.steps.map(x => [...x]), from, fresh: p.start > S.today, errs: {}};
}
const targetForm = () => S.target?.id ? planOf(S.target.id) && editing(planOf(S.target.id)) : blank(S.target?.kind === 'routine' ? 'routine' : 'medication');

const changing = F => !!F.id && !F.fresh;
const more = F => F.kind === 'routine' || F.freq === 'need' ? [] : F.more;
const firstOf = F => changing(F) ? F.from : F.start;
// What a change takes the place of: the planned one, and every version from its start day on.
const replaced = F => changing(F) ? F.plan.versions.filter(v => v.from > S.today || (F.from && v.from >= F.from)) : [];
const countedFrom = F => { const gone = replaced(F), before = changing(F) && F.plan.versions.filter(v => !gone.includes(v)).at(-1); return before && before.freq === 'every' && before.every === +F.every ? before.count || before.from : firstOf(F); };
const HINT = {
  from: F => { const l = replaced(F), then = l.filter(v => v.from <= S.today).map(v => longDay(v.from)), ahead = l.find(v => v.from > S.today); return `The days before keep what was planned then. What you already marked stays as you marked it.${ahead ? ` A change is already planned for ${longDay(ahead.from)}. This one replaces it.` : ''}${then.length ? ` It ${ahead ? 'also ' : ''}replaces the version${then.length > 1 ? 's' : ''} from ${and(then)}.` : ''}`; },
  every: F => { const d = countedFrom(F); return d ? `Counted from ${longDay(d)}.` : ''; },
};
const stepBad = (F, i) => { const l = more(F), [d, a] = l[i], from = firstOf(F); return {d: !d || d <= from || !!(F.end && d > F.end) || l.findIndex(x => x[0] === d) < i, a: !(+a > 0)}; };
const err = (F, k) => F.errs[k] ? `<p class="ca-err" id="e-${k}">${F.errs[k]}</p>` : '';
const bad = (F, k) => F.errs[k] ? ` aria-invalid="true" aria-describedby="e-${k}"` : '';
const field = (F, id, label, input, o = {}) => `<div class="te-field"><label for="f-${id}">${label}${o.opt ? ' <span class="ca-opt">optional</span>' : ''}</label>${input}${o.hint ? `<p class="te-small te-soft" id="h-${id}">${o.hint}</p>` : ''}${err(F, id)}</div>`;
const text = (F, id, extra = '') => `<input class="te-input" id="f-${id}" data-in="${id}" type="text" autocomplete="off" maxlength="80" value="${esc(F[id])}"${bad(F, id)}${extra}>`;
const date = (F, id, extra = '') => `<input class="te-input" id="f-${id}" data-in="${id}" type="date" max="${LAST}" value="${esc(F[id])}"${bad(F, id)}${extra}>`;
const number = (id, value, extra) => `<input class="te-input" id="${id}" type="number" inputmode="decimal" min="0" step="any" value="${esc(value)}"${extra}>`;

function sentence(F) {
  const what = F.kind === 'routine' ? plural(F.steps.filter(x => x[1].trim()).length, 'step', 'steps') : F.amount ? dose(F.amount, F.unit) : 'An amount';
  const bits = [`${what} ${F.freq === 'days' && !F.days.length ? 'on the weekdays you choose' : often(F)}${when(F) ? `, ${when(F)}` : ''}, from ${longDay(firstOf(F) || S.today)}.`];
  for (const [d, a] of more(F).filter(x => x[0] && x[1]).sort((x, y) => x[0].localeCompare(y[0]))) bits.push(`${dose(a, F.unit)} from ${longDay(d)}.`);
  if (F.end) bits.push(`Last day ${longDay(F.end)}.`);
  return bits.join(' ');
}

function scheduleHtml(F) {
  const seg = `<div class="te-field"><span class="te-legend" id="fq">How often</span><div class="ca-seg ca-seg--row" role="radiogroup" aria-labelledby="fq">${FREQ.map(([v, l]) => `<label><input type="radio" name="freq" id="freq-${v}" value="${v}"${F.freq === v ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></div>`;
  const days = F.freq === 'days' ? `<div class="te-field"><span class="te-legend" id="wd">On</span><div class="ca-pick ca-pick--days" role="group" aria-labelledby="wd"${F.errs.days ? ' aria-describedby="e-days"' : ''}>${DAYS.map((l, i) => `<label><input type="checkbox" id="wd-${i}" data-wd="${i}" aria-label="${FULL[i]}"${F.days.includes(i) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>${err(F, 'days')}</div>` : '';
  const every = F.freq === 'every' ? `<div class="te-field"><label for="f-every">Days from one to the next</label><div class="te-row"><input class="te-input te-input--num" id="f-every" data-in="every" type="number" inputmode="numeric" min="2" max="90" value="${esc(F.every)}"${bad(F, 'every')}><span class="te-unit">days</span></div><p class="te-small te-soft" id="h-every">${HINT.every(F)}</p>${err(F, 'every')}</div>` : '';
  const times = F.parts.length ? `<div class="te-field"><span class="te-legend">Clock time <span class="ca-opt">optional</span></span>${PARTS.filter(([id]) => F.parts.some(x => x[0] === id)).map(([id, l]) => `<div class="ca-time"><label for="tm-${id}">${l}</label><input class="te-input" id="tm-${id}" data-time="${id}" type="time" value="${esc(F.parts.find(x => x[0] === id)[1])}"></div>`).join('')}</div>` : '';
  const parts = F.freq === 'need' ? '<p class="te-small te-soft">It is never due. Today offers it under As needed, and you log each use with its time.</p>'
    : `<div class="te-field"><span class="te-legend" id="pt">Part of the day</span><div class="ca-pick" role="group" aria-labelledby="pt"${F.errs.parts ? ' aria-describedby="e-parts"' : ''}>${PARTS.map(([id, l]) => `<label><input type="checkbox" id="pt-${id}" data-part="${id}"${F.parts.some(x => x[0] === id) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>${err(F, 'parts')}</div>${times}`;
  const range = `<div class="set2">${changing(F) ? '' : field(F, 'start', 'First day', date(F, 'start'))}${field(F, 'end', 'Last day', date(F, 'end'), {opt: true})}</div>${F.id ? '' : '<p class="te-small te-soft">Started already? Enter the real first day, and mark the days since then if you want to.</p>'}`;
  return `<section class="blk" aria-labelledby="s-h"><h2 class="heading" id="s-h">When</h2>${seg}${days}${every}${parts}${range}</section>`;
}

function whatHtml(F) {
  const top = '<section class="blk" aria-labelledby="w-h"><h2 class="heading" id="w-h">What</h2>', note = extra => field(F, 'note', 'Note', text(F, 'note', extra), {opt: true});
  if (F.kind === 'routine') {
    const line = ([, x], i) => `<div class="ca-line"><input class="te-input" id="st-${i}" data-step="${i}" type="text" autocomplete="off" maxlength="80" aria-label="Step ${i + 1}" value="${esc(x)}"${i === 0 ? bad(F, 'steps') : ''}><div class="te-row te-row--nowrap" data-v="gap:var(--space-3)">${i ? link('Up', 'ca-step-up', i, `Move step ${i + 1} up`) : ''}${F.steps.length > 1 ? link('Remove', 'ca-step-del', i, `Remove step ${i + 1}`) : ''}</div></div>`;
    return `${top}${field(F, 'name', 'Name', text(F, 'name', ' placeholder="Skin care"'))}<div class="te-field"><span class="te-legend">Steps, in order</span>${F.steps.map(line).join('')}${err(F, 'steps')}<div>${act('Add a step', 'ca-step-add', ' te-btn--small')}</div></div>${note('')}</section>`;
  }
  const kind = `<div class="te-seg" role="radiogroup" aria-label="Kind">${[['medication', 'Medication'], ['supplement', 'Supplement']].map(([v, l]) => `<label><input type="radio" name="kind" id="kind-${v}" value="${v}"${F.kind === v ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
  const amount = `<div class="te-field"><div class="ca-dose"><div class="te-field"><label for="f-amount">Amount each time</label>${number('f-amount', F.amount, ` data-in="amount"${bad(F, 'amount')}`)}</div><div class="te-field"><label for="f-unit">Unit</label><select class="te-input" id="f-unit" data-in="unit">${UNITS.map(([v, l]) => `<option value="${v}"${F.unit === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>${err(F, 'amount')}</div>`;
  return `${top}${kind}${field(F, 'name', 'Name', text(F, 'name'))}${amount}${field(F, 'purpose', 'What it is for', text(F, 'purpose'), {opt: true})}${note(' placeholder="With breakfast"')}</section>`;
}

function dosesHtml(F) {
  if (F.kind === 'routine' || F.freq === 'need') return '';
  const line = ([d, a], i) => {
    const w = F.errs.more ? stepBad(F, i) : {}, no = x => x ? ' aria-invalid="true" aria-describedby="e-more"' : '', of = `<span class="te-sr"> in dose step ${i + 1}</span>`;
    return `<div class="ca-line ca-line--dose"><div class="ca-dose"><div class="te-field"><label for="md-${i}">From${of}</label><input class="te-input" id="md-${i}" data-more-d="${i}" type="date" max="${LAST}" value="${esc(d)}"${no(w.d)}></div><div class="te-field"><label for="ma-${i}">Amount, ${esc(unit(2, F.unit))}${of}</label>${number(`ma-${i}`, a, ` data-more-a="${i}"${no(w.a)}`)}</div></div>${link('Remove', 'ca-dose-del', i, `Remove dose step ${i + 1}`)}</div>`;
  };
  return `<section class="blk" aria-labelledby="o-h"><h2 class="heading" id="o-h">If the dose changes</h2><p class="te-small te-soft">Add the day a new amount starts. It holds until the next one.</p>${F.more.map(line).join('')}${err(F, 'more')}<div>${act('Add a dose step', 'ca-dose-add', ' te-btn--small')}</div></section>`;
}

const goneText = kind => `This ${kind === 'routine' ? 'routine' : 'plan'} was removed or erased.`;
const PROBLEM = {away: () => `${AWAY} What you entered is still here.`, gone: F => `${goneText(F.kind)} What you entered is still here.`, refused: () => 'TopEnd did not accept it. What you entered is still here.'};

function versionsHtml(p) {
  const what = v => [v.name !== p.name && esc(v.name), v.doses.length ? esc(v.doses.map(x => dose(x[1], v.unit)).join(', then ')) : v.steps.map(x => esc(x[1])).join(', '), often(v), when(v)].filter(Boolean).join(', ');
  return `<section class="te-folds" aria-label="Earlier versions">${fold('versions', 'Versions', `${plural(p.versions.length, 'version', 'versions')}, first from ${day(p.versions[0].from)}`, `<table class="history"><thead><tr><th scope="col">From</th><th scope="col">Plan</th></tr></thead><tbody>${[...p.versions].reverse().map(v => `<tr><td>${day(v.from)}</td><td>${what(v)}</td></tr>`).join('')}</tbody></table>`)}</section>`;
}

function formHtml(F) {
  const routine = F.kind === 'routine', wrong = Object.keys(F.errs).length, off = F.busy ? ' disabled' : '';
  const from = changing(F) ? `<section class="s1-note is-full" aria-labelledby="c-h"><h2 id="c-h">When the change starts</h2>${field(F, 'from', 'This change starts on', date(F, 'from', ` min="${F.plan.start}"`), {hint: HINT.from(F)})}</section>` : '';
  const problem = F.problem ? `<section class="s1-note is-full" id="ca-problem" role="alert" aria-labelledby="sf-h"><h2 id="sf-h">Not saved</h2><p class="te-small">${PROBLEM[F.problem](F)}</p></section>`
    : wrong ? `<section class="s1-note is-full" role="alert"><h2>${plural(wrong, 'field needs', 'fields need')} your attention</h2></section>` : '';
  const save = F.busy ? 'Saving' : F.id ? 'Save the change' : routine ? 'Save the routine' : 'Save the plan';
  const end = `<section class="blk"><h2 class="heading">In short</h2><p class="ca-say" id="f-say">${esc(sentence(F))}</p><div class="te-row">${act(save, 'ca-save', ' te-btn--primary', null, off)}${act('Cancel', 'ca-cancel', '', null, off)}</div></section>`;
  return head(F.id ? `Change ${esc(F.plan.name)}` : routine ? 'New care routine' : 'New plan', F.id ? '' : routine ? 'The steps you do together, and when.' : 'A medication or a supplement, and when you take it.', CARE)
    + `<div class="ca-form">${problem}${from}<div class="ca-col">${whatHtml(F)}${dosesHtml(F)}</div><div class="ca-col">${scheduleHtml(F)}${end}${F.id ? versionsHtml(F.plan) : ''}</div></div>`;
}

const formWaiting = () => head(S.target?.id ? 'Change' : S.target?.kind === 'routine' ? 'New care routine' : 'New plan', '', CARE) + waitingHtml();

const spanBad = F => changing(F) ? 'The last day is before the change starts.' : 'The last day is before the first day.';
const MESSAGE = {
  from: F => `Enter a day from ${longDay(F.plan.start)} on, the plan’s first day.`,
  name: F => `Give the ${F.kind === 'routine' ? 'routine' : 'plan'} a name.`,
  amount: () => 'Enter an amount above 0.',
  steps: () => 'Add at least one step.',
  purpose: () => 'Use at most 80 characters.',
  note: () => 'Use at most 80 characters.',
  more: () => 'Each dose step needs an amount and a day after the first one, no later than the last day.',
  days: () => 'Choose at least one weekday.',
  every: () => 'Enter 2 to 90 days.',
  parts: () => 'Choose at least one part of the day.',
  start: () => 'Enter the first day.',
  end: spanBad,
};
// The service's code for a field that has another name here.
const CODE = {unit: 'amount', doses: 'more', weekdays: 'days'};
const fieldOf = (F, code) => { const k = code === 'from' && !changing(F) ? 'start' : CODE[code] || code; return Object.hasOwn(MESSAGE, k) ? k : ''; };

// In the order the fields stand on the page, so the first one takes the focus.
function validate(F) {
  const e = {}, no = (k, wrong) => { if (wrong) e[k] = MESSAGE[k](F); }, routine = F.kind === 'routine', l = more(F);
  no('from', changing(F) && (!F.from || F.from < F.plan.start));
  no('name', !F.name.trim());
  no('amount', !routine && !(+F.amount > 0));
  no('steps', routine && !F.steps.some(x => x[1].trim()));
  if (new Set(l.map(x => x[0])).size < l.length) e.more = 'Two dose steps start on the same day.';
  else no('more', l.some((_, i) => stepBad(F, i).d || stepBad(F, i).a));
  no('days', F.freq === 'days' && !F.days.length);
  no('every', F.freq === 'every' && !(Number.isInteger(+F.every) && +F.every >= 2 && +F.every <= 90));
  no('parts', F.freq !== 'need' && !F.parts.length);
  no('start', !changing(F) && !F.start);
  no('end', !!F.end && !e.from && F.end < firstOf(F));
  return e;
}

function wrongControl(F) {
  const k = Object.keys(F.errs)[0], i = k === 'more' ? more(F).findIndex((_, x) => stepBad(F, x).d || stepBad(F, x).a) : -1;
  return i >= 0 ? `#${stepBad(F, i).d ? 'md' : 'ma'}-${i}` : {steps: '#st-0', days: '#wd-0', parts: '#pt-morning', more: '[data-act="ca-dose-add"]'}[k] || `#f-${k}`;
}

function attention(F) {
  render({keep: wrongControl(F)});
  ctx.say('Some fields need your attention.');
}

// ---------- drawing ----------
function keepFolds() {
  for (const el of root ? root.querySelectorAll('details[data-fold]') : []) S.folds[el.dataset.fold] = el.open;
}

// The control in focus keeps it; `keep` names the one that takes it instead, and is scrolled into view.
function render({focus = false, keep = ''} = {}) {
  if (!root || !root.isConnected) return;
  if (view === 'form' && !S.form && S.loaded) {
    S.form = targetForm() || null;
    if (!S.form) { ctx.go('care'); return; }
  }
  const key = keep || keyOf(document.activeElement, root);
  keepFolds();
  root.innerHTML = view !== 'form' ? careHtml() : S.form ? formHtml(S.form) : formWaiting();
  applyVars(root);
  if (S.form?.busy) for (const el of root.querySelectorAll('.ca-form .blk, .ca-form .s1-note')) el.inert = !el.querySelector('#f-say');
  if (focus) root.querySelector('#s1-h').focus({preventScroll: true});
  else if (key) (root.querySelector(key) || root.querySelector('#s1-h')).focus({preventScroll: !keep});
}

function tell(title, words) {
  ctx.toast('care', title, words, true);
  ctx.say(`${title}. ${words}`);
}

// ---------- the calls ----------
const post = (path, body) => ctx.api(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
const planPath = id => `/api/care/plans/${encodeURIComponent(id)}`;

// true: read; false: no answer; null: another read took its place.
async function load() {
  const s = S, asked = ++s.asked;
  let answer = null, status = 0;
  try {
    const res = await ctx.api('/api/care/plans');
    status = res.status;
    if (res.ok) answer = await res.json();
  } catch (e) {
    if (e instanceof ctx.SignedOut) return null;
  }
  if (S !== s || s.asked !== asked) return null;
  if (!answer || !Array.isArray(answer.plans)) {
    if (status === 409) s.loaded = false;
    if (!s.loaded) s.failed = status === 409 ? 'noZone' : 'away';
    return false;
  }
  const text = JSON.stringify(answer), changed = text !== s.answer;
  Object.assign(s, {loaded: true, failed: '', answer: text, today: answer.today});
  s.plans = answer.plans.map(p => ({id: p.id, kind: p.kind, name: p.name, purpose: p.purpose || '', start: p.start, ended: p.ended, versions: p.versions.map(versionOf)}));
  const F = s.form;
  if (F && changed && !F.touched) s.form = null;
  else if (F?.id) F.plan = planOf(F.id) || F.plan;
  return true;
}

// An open form with entries is not drawn again: the owner may be in the middle of a field.
async function refresh() {
  if (await load() === null || (view === 'form' && S.form)) return;
  render();
}

// After a save the list on the screen is old: without a new answer it is not shown.
async function reread() {
  const read = await load();
  if (read === false) S.loaded = false;
  return read === true;
}

const codeOf = async res => res && res.status === 422 ? (await res.json().catch(() => ({}))).code || 'refused' : '';

function payload(F) {
  const routine = F.kind === 'routine', need = F.freq === 'need', from = firstOf(F);
  return {
    from, kind: F.kind, name: F.name.trim(), purpose: F.purpose.trim() || null, note: F.note.trim() || null, unit: routine ? null : F.unit,
    doses: routine ? [] : [[from, F.amount], ...more(F)].map(([d, a]) => ({day: d, amount: +a})).sort((x, y) => x.day.localeCompare(y.day)),
    schedule: F.freq, weekdays: F.freq === 'days' ? [...F.days].sort().map(i => FULL[i].toUpperCase()) : [], every: F.freq === 'every' ? +F.every : null,
    parts: need ? [] : PARTS.flatMap(([id]) => F.parts.filter(x => x[0] === id)).map(([part, time]) => ({part, time: time || null})),
    end: F.end || null, steps: routine ? F.steps.filter(x => x[1].trim()).map(([id, x]) => ({id, text: x.trim()})) : [],
  };
}

// The same entries go out under the same ids, so a repeat saves nothing twice. A new plan that was changed after
// a send without an answer may be saved already: that one is taken back first.
async function send(F, body) {
  const key = JSON.stringify(body);
  if (F.sent !== key) {
    if (F.sent && !F.id) {
      const res = await ctx.api(`${planPath(F.newId)}?versionId=${newId()}`, {method: 'DELETE'});
      if (!res.ok) return res;
      F.newId = newId();
    }
    F.versionId = newId();
    F.sent = key;
  }
  return F.id ? post(`${planPath(F.id)}/versions`, {versionId: F.versionId, version: body}) : post('/api/care/plans', {id: F.newId, versionId: F.versionId, version: body});
}

async function save() {
  const F = S.form;
  if (!F || F.busy) return;
  F.touched = true;
  F.problem = '';
  F.errs = validate(F);
  if (Object.keys(F.errs).length) { attention(F); return; }
  const body = payload(F), own = session, here = () => S.form === F && root.isConnected;
  F.busy = true;
  ctx.toast('care');
  render();
  ctx.say('Saving');
  let res = null;
  try {
    res = await send(F, body);
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  if (own !== session) return;
  if (res && res.ok) {
    const read = await reread();
    if (own !== session) return;
    if (here()) { S.read = read; ctx.go('care'); } else if (root.isConnected) { if (S.loaded) render(); else refresh(); }
    tell('Saved', changing(F) ? `${body.name} changes on ${longDay(body.from)}.` : `${body.name} is in your plans from ${longDay(body.from)}.`);
    return;
  }
  const code = await codeOf(res), wrong = fieldOf(F, code);
  if (code) F.sent = '';
  if (wrong) F.errs = {[wrong]: MESSAGE[wrong](F)}; else F.problem = !code ? 'away' : code === 'gone' ? 'gone' : 'refused';
  F.busy = false;
  if (!here()) { tell('Not saved', `${body.name}. ${code ? 'TopEnd did not accept it.' : AWAY}`); return; }
  if (wrong) { attention(F); return; }
  const lost = document.activeElement === document.body;
  render();
  if (lost) root.querySelector('[data-act="ca-save"]').focus({preventScroll: true});
  root.querySelector('#ca-problem').scrollIntoView({block: 'nearest'});
}

// ---------- the sheets ----------
function closeDialog({restore = true} = {}) {
  const el = dialog;
  if (!el) return;
  dialog = null;
  el.close();
  el.remove();
  if (restore && root?.isConnected) (root.querySelector(el.back || '#s1-h') || root.querySelector('#s1-h'))?.focus({preventScroll: true});
}

function openDialog(title, body) {
  const back = dialog ? dialog.back : keyOf(document.activeElement, root), el = document.createElement('dialog');
  closeDialog({restore: false});
  el.className = 'sheet-wrap se-dialog';
  el.back = back;
  el.setAttribute('aria-labelledby', 'sheet-t');
  el.innerHTML = `<div class="sheet te-sheet"><div class="te-row te-row--between te-row--nowrap"><h2 class="heading" id="sheet-t">${title}</h2>${act('Close', 'ca-close', ' te-btn--small', null, ' id="sheet-x"')}</div>${body}</div>`;
  el.addEventListener('close', () => { if (dialog === el) closeDialog(); });
  el.addEventListener('click', e => { if (e.target === el) closeDialog(); else onClick(e); });
  el.addEventListener('submit', onSubmit);
  document.body.append(el);
  dialog = el;
  el.showModal();
  el.querySelector('#sheet-x').focus();
}

const SHEET_NOTE = '<p class="ca-err" id="ca-e" role="alert" hidden></p>';

function stopSheet(p) {
  openDialog(`Stop ${esc(p.name)}`, `<form class="te-stack" data-id="${esc(p.id)}" novalidate><div class="te-field"><label for="stop-d">Last day</label><input class="te-input" id="stop-d" type="date" required min="${p.start}" max="${LAST}" value="${p.start > S.today ? p.start : S.today}">${SHEET_NOTE}</div><p class="te-small te-soft">After that day ${p.versions.at(-1).freq === 'need' ? 'Today no longer offers it' : 'it is no longer due'}, and it stands under Ended. Its marks stay.</p><div class="te-row"><button class="te-btn te-btn--primary" type="submit">Stop it</button></div><p class="te-small">Added by mistake? ${link('Remove it instead', 'ca-remove', p.id)}</p></form>`);
}

function removeSheet(p) {
  openDialog(`Remove ${esc(p.name)}?`, `<p>It goes from Today and from your plans, with every mark on it.</p><p class="te-small te-soft">${p.ended ? '' : 'To keep the marks, stop it instead. '}The saved history keeps both until you erase medication and care in Settings.</p>${SHEET_NOTE}<div class="te-row">${act('Remove it', 'ca-remove-yes', ' te-btn--danger', p.id)}${act('Keep it', 'ca-close', ' te-btn--primary')}</div>`);
}

function sheetError(el, words, input) {
  const note = el.querySelector('#ca-e');
  note.textContent = words;
  note.hidden = false;
  if (!input) return;
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', 'ca-e');
  input.focus();
}

// call sends the change under an id made for this sheet; a second click while it runs sends nothing.
async function fromSheet(p, button, call, done) {
  const el = dialog, input = el.querySelector('#stop-d'), own = session;
  if (el.busy) return;
  el.busy = button.disabled = true;
  el.querySelector('#ca-e').hidden = true;
  input?.removeAttribute('aria-invalid');
  input?.removeAttribute('aria-describedby');
  let res = null;
  try {
    res = await call();
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  const ok = res && res.ok, code = await codeOf(res);
  if (own === session && (ok || code === 'gone')) await reread();
  if (own !== session) return;
  const open = dialog === el;
  if (ok) {
    if (open) closeDialog({restore: false});
    if (root.isConnected) { render({focus: open}); if (!S.loaded) refresh(); }
    tell(...done);
    return;
  }
  if (code === 'gone' && root.isConnected) { render(); if (!S.loaded) refresh(); }
  el.busy = button.disabled = false;
  const words = code === 'gone' ? goneText(p.kind) : code === 'lastDay' ? MESSAGE.from({plan: p}) : code ? 'TopEnd did not accept it.' : `${AWAY} Try again.`;
  if (!open) { tell('Not saved', `${p.name}. ${words}`); return; }
  sheetError(el, words, code === 'lastDay' ? input : null);
  if (code !== 'lastDay') button.focus();
}

// One id per day sent: a repeat of the same day saves nothing twice, another day is another stop.
function stop(p) {
  const el = dialog, input = el.querySelector('#stop-d'), lastDay = input.value;
  if (!lastDay || lastDay < p.start) { sheetError(el, MESSAGE.from({plan: p}), input); return; }
  if (el.lastDay !== lastDay) Object.assign(el, {lastDay, versionId: newId()});
  fromSheet(p, el.querySelector('[type="submit"]'), () => post(`${planPath(p.id)}/stop`, {versionId: el.versionId, lastDay}), ['Stopped', `${p.name} has its last day on ${longDay(lastDay)}.`]);
}

function remove(p, button) {
  const el = dialog;
  el.versionId ||= newId();
  fromSheet(p, button, () => ctx.api(`${planPath(p.id)}?versionId=${el.versionId}`, {method: 'DELETE'}), ['Removed', `${p.name} and its marks are off your screens.`]);
}

// ---------- events ----------
const edit = change => b => {
  const F = S.form;
  F.touched = true;
  render({keep: change(F, +b.dataset.id)});
};
const withPlan = fn => b => { const p = planOf(b.dataset.id); if (p) fn(p, b); };

const ACTS = {
  'ca-more': () => ctx.go('more'),
  'ca-list': () => ctx.go('care'),
  'ca-cancel': () => ctx.go('care'),
  'ca-setup': () => location.reload(),
  'ca-reload': () => { S.failed = ''; render({focus: true}); refresh(); },
  'ca-new': b => ctx.go('form', {kind: b.dataset.id}),
  'ca-change': b => ctx.go('form', {id: b.dataset.id}),
  'ca-stop': withPlan(stopSheet),
  'ca-remove': withPlan(removeSheet),
  'ca-remove-yes': withPlan(remove),
  'ca-close': () => closeDialog(),
  'ca-save': save,
  'ca-step-add': edit(F => `#st-${F.steps.push([newId(), '']) - 1}`),
  'ca-step-del': edit((F, i) => { F.steps.splice(i, 1); return `#st-${Math.max(0, i - 1)}`; }),
  'ca-step-up': edit((F, i) => { F.steps.splice(i - 1, 0, ...F.steps.splice(i, 1)); return `#st-${i - 1}`; }),
  'ca-dose-add': edit(F => `#ma-${F.more.push([shift(F.more.at(-1)?.[0] || firstOf(F) || S.today, 7), '']) - 1}`),
  'ca-dose-del': edit((F, i) => { F.more.splice(i, 1); return '[data-act="ca-dose-add"]'; }),
};

function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && !b.disabled && ACTS[b.dataset.act]) ACTS[b.dataset.act](b);
}

function onSubmit(e) {
  e.preventDefault();
  const p = planOf(e.target.dataset.id);
  if (p) stop(p);
}

function onInput(e) {
  const F = S.form, el = e.target, d = el.dataset;
  if (!F || el.type === 'radio' || el.type === 'checkbox') return;
  if (d.in) F[d.in] = el.value;
  else if (d.time) F.parts.find(x => x[0] === d.time)[1] = el.value;
  else if (d.step) F.steps[d.step][1] = el.value;
  else if (d.moreD) F.more[d.moreD][0] = el.value;
  else if (d.moreA) F.more[d.moreA][1] = el.value;
  else return;
  F.touched = true;
  root.querySelector('#f-say').textContent = sentence(F);
  for (const k in HINT) { const hint = root.querySelector('#h-' + k); if (hint) hint.textContent = HINT[k](F); }
}

function onChange(e) {
  const F = S.form, el = e.target, d = el.dataset;
  if (!F) return;
  if (el.name === 'freq') F.freq = el.value;
  else if (el.name === 'kind') F.kind = el.value;
  else if (d.wd) F.days = el.checked ? [...F.days, +d.wd] : F.days.filter(x => x !== +d.wd);
  else if (d.part) F.parts = el.checked ? [...F.parts, [d.part, '']] : F.parts.filter(x => x[0] !== d.part);
  else if (el.id !== 'f-unit') return;
  F.touched = true;
  if (Object.keys(F.errs).length) F.errs = validate(F);
  render();
}

// ---------- the shell's side ----------
// options.view is 'care' for the list and 'form' for a plan or routine. options.arg is what the caller gave `go`:
// {id} of the plan to change, or {kind: 'medication' | 'routine'} for a new one.
export async function mount(el, shellCtx, {focus = false, state = 'home', opened = false, reload = false, view: next = 'care', arg = null} = {}) {
  ctx = shellCtx;
  shellState = state;
  view = next;
  if (opened) {
    closeDialog({restore: false});
    Object.assign(S, {folds: {}, form: null, target: arg});
  } else keepFolds();
  if (root !== el) {
    root = el;
    el.addEventListener('click', onClick);
    el.addEventListener('input', onInput);
    el.addEventListener('change', onChange);
  }
  const read = S.read;
  S.read = false;
  render({focus});
  if (state !== 'offline' && !read && (focus || reload || !S.loaded)) await refresh();
}

export function reset() {
  closeDialog({restore: false});
  session++;
  S = fresh();
}

// After an erase or an undo nothing read before it may show again; an open form keeps its entries.
export function forget(part) {
  if (part === 'meals') return;
  S = {...fresh(), today: S.today, form: S.form, target: S.target, folds: S.folds};
  if (!root || !root.isConnected) return;
  if (!S.form) render();
  refresh();
}
