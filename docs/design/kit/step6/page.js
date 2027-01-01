// D4 what changes on Nutrition, More, Settings and the privacy page, and the states the kit's switcher offers.
import {level, macro} from '../app/js/log.js';
import {TODAY, MONDAY, DAYS, FULL, shift, weekday, longDay, ITEMS, WEEK, AHEAD, REST, INTERVALS, MOBILITY, typeOf} from './data.js';
import {S, VIEW, ACT, FORM, START, CHANGE, $, btn, link, head, small, note, lines, PRIME, SMALL, openDialog, done, say, render, listen} from './bits.js';
import {made, copy, todays} from './plan.js';
import {proposal} from './week.js';
import {SETTINGS, dayPlan, settle} from './day.js';
import './rules.js';

S.items = ITEMS; S.saved = ITEMS();
const FOOD = {Hard: ['3,150', 3150, 160, 410, 87], Easy: ['2,750', 2750, 160, 310, 87], Rest: ['2,450', 2450, 160, 235, 87]};
const planned = date => { const l = date === TODAY ? todays() : S.week?.days[date] || S.next?.days[date]; return l ? typeOf(l) : ''; };

// ---------- Nutrition ----------
VIEW.nutrition = () => {
  const from = planned(TODAY), type = from || SETTINGS[weekday(TODAY)], [, top, p, c, f] = FOOD[type], eaten = 420;
  const sub = `<div class="nu-sub te-small te-soft"><span>Today, ${longDay(TODAY)}</span><span class="te-tag">${type} day, from ${from ? 'your plan' : 'Settings'}</span>${from ? link('Open the week plan', 'go', {to: 'body'}) : ''}</div>`;
  const bars = [0.94, 0.88, 1, 0.91, 0.97, 0.86, eaten / top].map((v, i) => { const d = shift(TODAY, i - 6); return `<button type="button" class="te-day" data-act="other" data-day="${d}" aria-pressed="${i === 6}" data-sum="${Math.round(v * top).toLocaleString('en-GB')}" aria-label="${longDay(d)}" data-v="--lv:${v.toFixed(3)}"><span>${DAYS[weekday(d)]}</span></button>`; }).join('');
  return head('Nutrition', sub) + `<div class="nu-grid"><section class="nu-week" aria-label="Last 7 days"><p class="te-topend">Top end</p><div class="te-week" role="group" aria-label="Energy per day, last 7 days">${bars}</div></section><div class="nu-level">${level('n-day', {h: 360, fit: true, lv: eaten / top, top: ['Top end', `${FOOD[type][0]} kcal`], fig: (top - eaten).toLocaleString('en-GB'), cap: 'kcal of headroom', layers: [{w: eaten, name: 'Oats with berries', sub: '06:58, typed', num: eaten}], label: `Energy: ${eaten} of ${top} kilocalories counted`})}</div>
<div class="nu-meals"><section class="nu-list" aria-labelledby="nm-h"><h2 class="heading" id="nm-h">Meals</h2><article class="te-meal"><div class="te-meal__top"><h3>Oats with berries</h3><span class="te-num">${eaten} <small>kcal</small></span></div>${small('06:58, typed')}</article></section></div><div class="nu-macros te-bands">${macro('Protein', 18, p)}${macro('Carbohydrate', 62, c)}${macro('Fat', 11, f)}</div></div>`;
};

// ---------- More ----------
const STEPS = ['Foundation', 'Meals and targets', 'Medication, supplements and care', 'Sleep and training', 'Goals, habits and dependencies', 'Training and day plans', 'Dashboards'], LIVE = 6;
VIEW.more = () => {
  const band = (to, title, sub) => `<button class="te-band" type="button" data-act="${to === 'other' ? 'other' : 'go'}" data-to="${to}"><span><b>${title}</b><small>${sub}</small></span><span></span></button>`;
  const at = i => i < LIVE ? ['Live', 1] : ['Next', 0.12];
  return head('More', '<p class="te-small te-soft">Everything else, each at its level.</p>') + `<div class="mo-grid"><nav class="te-bands" aria-label="More screens">${band('other', 'Plans and care', '5 plans, 2 routines')}${band('other', 'Dependency tracking', 'Private: its names show in there only')}${band('settings', 'Settings', 'Targets, body weight, fasting windows, Garmin, your data')}</nav>
<section class="te-stack" aria-labelledby="st-h"><div class="blk"><h2 class="heading" id="st-h">The first release</h2><p class="te-small te-soft">${LIVE} of ${STEPS.length} steps are live. ${STEPS[LIVE]} come next.</p></div><ul class="te-bands">${STEPS.map((t, i) => `<li class="te-band" data-v="--lv:${at(i)[1]}"><span><b>${t}</b><small>${at(i)[0]}</small></span><span><small>Step ${i + 1}</small></span></li>`).join('')}</ul></section></div>`;
};

// ---------- Settings ----------
const OTHERS = 'Your meals, targets, medication, care, sleep, training, goals, habits and dependency tracking stay.';
const ERASE = {
  meals: ['Meals', 'Erase your meals?', 'Erase meals', 'every meal with its earlier versions, every AI proposal and every meal photo', 'Your targets, medication, care, sleep, training and plans stay.'],
  targets: ['Targets', 'Erase your targets?', 'Erase targets', 'your body data, every weigh-in and every settings version', 'Your meals, medication, care, sleep, training, goals, habits, dependency tracking and plans stay. TopEnd asks for your body data and your weight again before it opens, and syncs with Garmin only after that.'],
  care: ['Medication and care', 'Erase medication and care?', 'Erase medication and care', 'every plan and routine with its earlier versions, and every mark and logged use', 'Your meals, targets, sleep, training, and week and day plans stay.'],
  sleep: ['Sleep and training', 'Erase sleep and training?', 'Erase sleep and training', 'every night with its recovery measures and every activity from your watch', 'The sync stops until you start it again. Past calorie targets use the planned training again. Garmin keeps its own copy. Your meals, targets, medication, care and plans stay.'],
  goals: ['Goals and habits', 'Erase your goals and habits?', 'Erase goals and habits', 'every goal and habit with its earlier versions, the numbers you logged, your ticks and the sessions you added', 'Your meals, targets, medication, care, sleep and training stay. Your weigh-ins belong to your targets and stay too. Your plans stay, and say that the goal or habit is no longer there.'],
  track: ['Dependency tracking', 'Erase dependency tracking?', 'Erase dependency tracking', 'everything you track there, with every use you logged', 'Your meals, targets, medication, care, sleep, training and plans stay. Your goals and habits stay too.'],
  plans: ['Plans and rules', 'Erase your plans and rules?', 'Erase plans and rules', 'every plan and every request for one, with its earlier versions, and all your plan rules', `${OTHERS} Every day gets the food target of its day type in Settings again, days that are over too, until you undo the erase.`],
  all: ['Everything', 'Erase all your data?', 'Erase everything', 'every meal, AI proposal and meal photo, your body data, weigh-ins and settings, every plan, routine and mark, every night and activity, every goal and habit, every week and day plan with your plan rules, and everything under Dependency tracking', 'The sync stops, and your Garmin key is deleted at once: an undo does not bring it back. Encrypted backups keep the key, normally for seven days. Garmin keeps its own copy of your data.'],
};
const LISTS = [['Meals', 'The photo and the text of a meal, when you log one.'], ['Plans, only when you ask', 'Goals, habits, weight, sleep and recovery, training, food totals, food targets, day types, fasting windows, plan rules and your confirmed plan.'], ['Never', 'Medication, supplements, routines and dependency tracking, and goals or habits measured by them.']];
VIEW.settings = () => {
  const week = Array.from({length: 7}, (_, i) => shift(TODAY, i)).map(d => {
    const i = weekday(d), plan = planned(d), t = plan || SETTINGS[i], F = FOOD[t];
    return `<article class="se-target"><h3>${longDay(d)}</h3><div class="te-seg" role="radiogroup" aria-label="Day type, every ${DAYS[i]}">${['Hard', 'Easy', 'Rest'].map(o => `<label><input type="radio" name="set-${i}" id="set-${i}-${o}" value="${o}"${SETTINGS[i] === o ? ' checked' : ''}><span>${o}</span></label>`).join('')}</div><span class="te-num">${F[0]} <small>kcal</small></span><p class="te-macros te-soft">${plan ? `<span><b>${plan} day, from your plan</b></span>` : `<span>${t} day, from Settings</span>`}</p></article>`;
  }).join('');
  return head('Settings', small('Only the parts that change in step 6 are drawn here.'), ['More', 'more'])
    + (S.waiting.length ? `<section class="blk"><h2 class="heading">Erased, can be undone</h2>${S.waiting.map(w => `<article class="te-meal"><div class="te-meal__top"><h3>${w}</h3></div><p class="te-small">Erased today. You can undo it until ${longDay(shift(TODAY, 7))} at 07:20. Then it is deleted for good, from the backups too.</p><div class="te-row">${link('Undo', 'undo', {name: w}, `Undo erasing: ${w}`)}${link('Delete now', 'other', {}, `Delete now: ${w}`)}</div></article>`).join('')}</section>` : '')
    + `<section class="blk blk--rows" aria-labelledby="dt-h"><h2 class="heading" id="dt-h">Your next 7 days</h2><p class="te-small te-soft">A day type applies to that weekday every week. Days in a confirmed plan use the plan.</p>${week}</section>
<section class="blk"><h2 class="heading">Your data</h2><h3 class="body-strong">What the AI provider gets</h3>${small('Anthropic or OpenAI, whichever TopEnd is set to.')}<dl class="pl-lists">${LISTS.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
${small('Export every record and photo in one zip, your plans and plan rules too, or erase one part or everything. You can undo an erase for seven days. Then the records are deleted for good, from the backups too. Copies already sent to the AI providers are outside TopEnd’s reach.')}<div class="te-row">${btn('Export my data', 'other')}${btn('Erase my data', 'erase', ' te-btn--danger')}</div></section>`;
};
function eraseSheet(part) {
  const e = ERASE[part], P = Object.entries(ERASE).map(([v, [l]]) => [v, l]);
  openDialog('Erase your data?', `<div class="te-field"><span class="te-legend" id="er-l">What to erase</span><div class="ca-seg" role="radiogroup" aria-labelledby="er-l">${P.map(([v, l]) => `<label><input type="radio" name="part" id="part-${v}" value="${v}"${v === part ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
<p>This erases ${e[3]}.</p>${small(e[4])}${small('Export first if you want to keep a copy.')}<div class="te-row">${btn('Export my data', 'other')}${btn(e[2], 'erase-next', ' te-btn--danger', {part})}${btn('Keep my data', 'close', PRIME)}</div>`);
}
CHANGE.part = el => eraseSheet(el.value);
for (let i = 0; i < 7; i++) CHANGE[`set-${i}`] = el => { SETTINGS[i] = el.value; render(); say(`Every ${FULL[i]} is a ${el.value} day in Settings.`); };
// What an erase takes away here, and what its undo brings back.
const PLANS = () => ({week: null, next: null, past: null, prop: null, day: null, kept: null, edit: null, open: {}, asking: {}, none: {}, rules: []}), GONE = {plans: PLANS, goals: () => ({aims: {}}), all: () => ({...PLANS(), aims: {}})};
S.gone = {};
Object.assign(ACT, {
  erase: () => eraseSheet('plans'),
  'erase-next': b => { const e = ERASE[b.dataset.part]; openDialog(e[1], `<p>This erases ${e[3]}.</p>${small(e[4])}<p>You can undo it until ${longDay(shift(TODAY, 7))} at 07:20. Then the records are deleted for good, from the backups too.</p><div class="te-row">${btn(e[2], 'erase-yes', ' te-btn--danger', {part: b.dataset.part})}${btn('Keep my data', 'close', PRIME)}</div>`); },
  'erase-yes': b => {
    const {part} = b.dataset, [name] = ERASE[part], now = GONE[part]?.() || {};
    S.gone[name] = {...copy(Object.fromEntries(Object.keys(now).map(k => [k, S[k]]))), ...('asking' in now ? {asking: {}} : {})};
    Object.assign(S, now); S.waiting = [...S.waiting.filter(w => w !== name), name]; done('Erased', 'You can undo it for seven days.');
  },
  undo: b => { const {name} = b.dataset; Object.assign(S, S.gone[name]); S.waiting = S.waiting.filter(w => w !== name); done('Undone', `${name}: your records are back.`); },
});

// ---------- the privacy page, outside the app ----------
VIEW.privacy = () => `<div class="s1-main pl-privacy" tabindex="0"><div class="te-pad te-stack"><h1 class="display" id="s1-h" tabindex="-1">Privacy</h1>
<p class="body te-soft">Only the parts that change in step 6 are drawn here.</p>
<h2 class="heading">Sleep and training</h2>
<p class="body">Sleep and training come from Garmin, read with a key the owner makes in Garmin Connect. TopEnd keeps every night with its recovery measures, and every activity with its time, distance, energy, heart rate and training load. It keeps no positions and no place names. The key is in the encrypted database, and so in its encrypted backups.</p>
<h2 class="heading">Training and day plans</h2>
<p class="body">The owner sets rules and asks for a training plan for a week or for today. An AI provider writes it, TopEnd checks it against the rules on its own server, and it counts only once the owner confirms it.</p>
<h2 class="heading">AI providers</h2>
<p class="body">TopEnd uses Anthropic or OpenAI, whichever the owner has set.</p>
<p class="body"><b>For a meal</b>, the provider gets the photo and the text the owner enters.</p>
<p class="body"><b>For a plan, and only when the owner asks for one</b>, it gets the goals and habits with their results, weigh-ins, nights with their recovery measures, recorded activities, food totals and targets per day, day types, fasting windows, the plan rules and the confirmed plan. It gets no meal and no food name.</p>
<p class="body"><b>Never sent</b> are medication, supplements, care routines and their marks, dependency tracking, and any goal or habit that is measured by a medication, a supplement or a routine.</p>
<p class="small">${link('Back to TopEnd', 'go', {to: 'more'})}</p></div></div>`;

// ---------- the states ----------
const at = (view, id = '') => { S.view = view; S.id = id; }, after = [], press = (act, o = {}) => () => ACT[act]({dataset: o});
const then = (first, ...rest) => () => { first(); after.push(...rest); };
const week = (o = {}) => { S.week = {days: WEEK(), at: 'Sun 3 Jan at 19:05', made: made('1 min 04 s'), rules: copy(S.rules), over: [], ...o}; };
const next = () => { S.next = {days: AHEAD(), at: 'Thu 7 Jan at 07:12', made: made('1 min 52 s', 2), rules: copy(S.rules), over: []}; };
const THU = TODAY, SAT = shift(TODAY, 2);
const prop = which => { S.prop = proposal(which); at('week', 'prop'); };
const none = (why, o = {}) => () => { week(); S.none.week = {kind: 'week', of: 'next', why, rule: 'r2', ...o}; };
const problem = (view, p, first = () => {}) => () => { first(); at(view); S.problem = p; S.off = p === 'offline'; };
const day = (f = () => {}) => () => { week(); S.day = dayPlan(); at('day'); f(); };
const bareAims = () => { S.aims = {}; }, careAims = () => { S.aims = {}; S.hidden = ['Creatine on 6 days of the week', 'Evening skin care every day']; };
const unfold = () => { $('.pl-main .te-fold').open = true; }, RUN7 = () => ({...INTERVALS(), id: 'early', time: '07:00', why: 'Two days after Tuesday’s strength session, before work.'});
const fill = o => () => { for (const [k, v] of Object.entries(o)) { const el = $(`#${k}`); el.type === 'radio' || el.type === 'checkbox' ? (el.checked = v) : (el.value = v); el.dispatchEvent(new Event(/time|kind|min$|text/.test(k) ? 'input' : 'change', {bubbles: true})); } };
const rule = (type, vals = null, send = false) => then(() => { at('rules'); if (type !== 'text' && type !== 'window') S.rules = S.rules.filter(r => r.type !== type); }, press('rule-new'), press('rule-type', {type}), ...(vals ? [fill(vals)] : []), ...(send ? [() => FORM.rule()] : []));
const form = (vals, send) => then(() => { week(); prop('next'); S.edit = {of: 'prop'}; }, () => ACT.ses({dataset: {day: shift(MONDAY, 10), id: S.prop.days[shift(MONDAY, 10)][0].id}}), ...(vals ? [fill(vals)] : []), ...(send ? [() => FORM.session()] : []));
const late = () => { const s = INTERVALS(); return {...s, time: '21:15', why: '', by: 'Changed by you on Wed 6 Jan at 19:40'}; };
Object.assign(START, {
  // D1
  'week': () => { week(); }, 'week-none': () => {}, 'week-noaim': bareAims, 'week-careonly': careAims, 'week-earlier': then(() => week(), unfold), 'week-nowatch': then(() => { week(); S.late = true; }, unfold), 'week-notoday': () => { week({changed: 'Thu 7 Jan at 07:20'}); delete S.week.days[THU]; }, 'week-norules': () => { S.rules = []; },
  'ask': then(() => week(), press('ask')), 'ask-first': then(() => {}, press('ask')), 'ask-waits': then(() => { week(); prop('next'); at('body'); }, press('ask')),
  'writing': () => { S.asking.week = {of: 'week', at: '07:20'}; }, 'writing-again': () => { S.asking.week = {of: 'week', at: '07:19'}; }, 'writing-back': () => { week(); S.asking.week = {of: 'next', at: '07:17'}; },
  'proposal': () => { week(); prop('next'); }, 'proposal-replaces': () => { week(); prop('week'); }, 'proposal-first': () => prop('week'), 'proposal-planned': () => { week(); S.week.days[THU] = [RUN7()]; prop('week'); }, 'proposal-waits': () => { week(); prop('next'); at('body'); },
  'no-rule': none('rule'), 'no-part': none('part'), 'no-answer': none('silent'), 'no-slow': none('slow'), 'no-restart': none('restart'),
  'week-next': () => { week(); next(); }, 'next': () => { week(); next(); at('week', 'next'); },
  'week-over': () => { week({over: [{id: 'r3', at: 'Wed 6 Jan at 19:40'}, {id: 'r4', at: 'Wed 6 Jan at 19:40'}], changed: 'Wed 6 Jan at 19:40'}); S.week.days[THU] = [late()]; S.week.days[SAT].push(MOBILITY(), {...late(), id: 'z', time: '19:00', kind: 'Swim', min: 30, effort: 'easy', aim: 'train', by: 'Added by you on Wed 6 Jan at 19:40'}); },
  'week-gone': () => { week(); delete S.aims.bench; }, 'edit-form': form(), 'edit-add': then(() => { week(); prop('next'); S.edit = {of: 'prop'}; }, press('ses', {day: shift(MONDAY, 11), id: ''})), 'edit-errors': form({'ses-kind': '', 'ses-min': '0'}, true), 'edit-form-breaks': form({'ses-time': '21:30'}), 'edit-breaks': form({'ses-time': '21:30'}, true),
  'edit': () => { week(); prop('next'); S.edit = {of: 'prop'}; }, 'edit-week': then(() => week(), press('edit', {of: 'week'})), 'edit-open': then(() => week(), press('edit', {of: 'week'}), press('go', {to: 'body'})),
  'remove': then(() => week(), press('remove', {of: 'week'})), 'removed': then(() => week(), press('remove-yes', {of: 'week'})), 'clash': () => { week({changed: 'Thu 7 Jan at 07:12'}); S.week.days[THU] = REST()[THU]; S.clash = '07:12'; },
  'week-loading': problem('body', 'loading'), 'week-failed': problem('body', 'failed'), 'week-offline': problem('body', 'offline'),
  // D2
  'rules': () => at('rules'), 'rules-none': () => { at('rules'); S.rules = []; }, 'rules-noguide': () => { at('rules'); S.rules = S.rules.filter(r => r.type !== 'text'); }, 'rules-nocheck': () => { at('rules'); S.rules = S.rules.filter(r => r.type === 'text'); },
  'rules-order': then(() => at('rules'), press('rule-order')), 'rule-new': then(() => at('rules'), press('rule-new')), 'rule-hard': rule('hard'), 'rule-rest': rule('rest'), 'rule-most': rule('most'), 'rule-window': rule('window', {'re-some': true}), 'rule-text': rule('text'),
  'rule-most-zero': rule('most', {'rule-most': '0'}, true), 'rule-rest-seven': rule('rest', {'rule-least': '7'}, true), 'rule-rest-empty': rule('rest', {'rule-least': ''}, true), 'rule-window-same': rule('window', {'rule-to': '21:00'}, true), 'rule-text-empty': rule('text', {}, true),
  'rule-change': then(() => at('rules'), press('rule', {id: 'r4'})), 'rule-remove': then(() => at('rules'), press('rule', {id: 'r4'}), press('rule-drop')), 'rules-clash': () => { at('rules'); S.clashRule = true; S.rules[1].least = 3; },
  'rules-loading': problem('rules', 'loading'), 'rules-failed': problem('rules', 'failed'), 'rules-offline': problem('rules', 'offline'),
  // D3
  'today': () => { week(); at('today'); }, 'today-rest': () => { week(); S.week.days[THU] = []; at('today'); }, 'today-none': () => at('today'), 'today-noaim': () => { bareAims(); at('today'); }, 'today-careonly': () => { careAims(); at('today'); }, 'today-recorded': () => { week(); S.walk = true; at('today'); },
  'today-writing': () => { week(); S.asking.day = {at: '07:18'}; at('today'); }, 'today-waits': day(() => at('today')), 'today-confirmed': day(() => { settle(); at('today'); }), 'today-offline': problem('today', 'offline'), 'today-failed': problem('today', 'failed'), 'today-loading': problem('today', 'loading'),
  'day-ask': then(() => { week(); at('today'); }, press('day-ask')), 'day-writing': () => { week(); S.asking.day = {at: '07:20'}; at('day'); },
  'day': day(), 'day-keeps': day(() => { S.day.days[TODAY] = copy(S.week.days[TODAY]); }), 'day-noweek': () => { S.day = dayPlan([INTERVALS()]); S.day.days[TODAY][0].why = 'You slept as usual and have not trained since Tuesday.'; at('day'); },
  'day-rest': day(() => { S.week.days[THU] = []; S.day = dayPlan([]); }), 'day-bare': day(() => { S.saved = []; }), 'day-confirmed': day(settle), 'day-planned': () => { week(); S.week.days[THU] = [RUN7()]; S.week.days[shift(TODAY, -1)] = []; S.day = dayPlan([MOBILITY('18:00')], {why: 'Why: You slept 5:10 h and the hard session is already planned, so only a short, easy session is added.'}); at('day'); },
  'day-change': then(day(settle), press('day-edit')), 'day-remove': then(day(settle), press('day-drop')), 'day-clash': day(() => { settle(); S.day.touched = true; S.day.at = S.week.changed = 'Thu 7 Jan at 07:12'; S.dayClash = '07:12'; }), 'day-edit': day(() => { S.edit = {of: 'day'}; }), 'day-breaks': day(() => { S.edit = {of: 'day'}; S.day.touched = true; Object.assign(S.day.days[TODAY][0], {time: '21:30', why: '', by: 'Changed by you today at 07:20'}); }),
  'day-norule': () => { week(); S.none.day = {kind: 'day', why: 'rule', rule: 'r1'}; at('day'); }, 'day-noanswer': () => { week(); S.none.day = {kind: 'day', why: 'silent'}; at('day'); }, 'day-nocare': day(() => { S.saved = null; }),
  // D4
  'nutrition-plan': () => { week(); at('nutrition'); }, 'nutrition-settings': () => at('nutrition'), 'settings': () => { week(); at('settings'); }, 'erase': then(() => { week(); at('settings'); }, press('erase')), 'erase-sure': then(() => { week(); at('settings'); }, press('erase-next', {part: 'plans'})), 'erase-all': then(() => { week(); at('settings'); }, () => eraseSheet('all')), 'erase-goals': then(() => { week(); at('settings'); }, () => eraseSheet('goals')), 'waiting': then(() => { week(); at('settings'); }, press('erase-yes', {part: 'plans'})), 'privacy': () => at('privacy'), 'more': () => at('more'),
});
globalThis.STATES = Object.keys(START);
START[location.hash.slice(1).split('.')[0] || 'week']?.();
listen();
render();
after.forEach(f => f());
document.documentElement.dataset.ready = '1';
