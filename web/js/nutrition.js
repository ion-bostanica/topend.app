import * as pending from './pending.js';
import * as weigh from './weigh.js';
import {toWall, fromWall, deviceZone, totals, scaled, toItem, mealName, checkHtml, badPortion, changePortion, removeFood, addFood, level, figSize, macro, counted, macroLine, applyVars, keyOf, keptWhere, longDay, WIDE, esc, n, r4, btn, blk, line} from './log.js';

const DAYS = 7;
const DAY_TYPE = {hard: 'Hard day', easy: 'Easy day', rest: 'Rest day'};

let ctx = null;
let root = null;
let shellState = 'home';
let zone = '';
let zoneAsked = false;
let S = fresh();

function fresh() {
  return {loaded: false, failed: false, sel: DAYS - 1, dates: [], days: {}, targets: {}, unsent: [], edit: null, adding: '', busy: ''};
}

// ---------- dates and times in the owner's zone (R10) ----------
const tz = () => zone || deviceZone();
const today = () => toWall(Date.now(), tz()).slice(0, 10);
const shift = (date, k) => new Date(Date.parse(date + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
const dayName = (date, o = {weekday: 'short', day: 'numeric', month: 'short'}) => new Date(date + 'T12:00:00Z').toLocaleDateString('en-GB', {...o, timeZone: 'UTC'}).replace(',', '');
const hhmm = iso => toWall(Date.parse(iso), tz()).slice(11);
const onDate = iso => dayName(toWall(Date.parse(iso), tz()).slice(0, 10), {day: 'numeric', month: 'short', year: 'numeric'});
function madeAt(iso) {
  const wall = toWall(Date.parse(iso), tz());
  return wall.slice(0, 10) === today() ? wall.slice(11) : `${dayName(wall.slice(0, 10), {day: 'numeric', month: 'short'})}, ${wall.slice(11)}`;
}

// ---------- the day's numbers ----------
const mealTotals = m => {
  const t = m.totals, s = totals(m.items || []);
  return t ? {k: +t.kcal || 0, p: +t.proteinG || 0, c: +t.carbsG || 0, f: +t.fatG || 0} : s;
};
const dayOf = date => S.days[date] || {date, meals: []};
const targetOf = date => S.targets[date] || null;
function dayTotals(date) {
  const t = {k: 0, p: 0, c: 0, f: 0};
  for (const m of dayOf(date).meals) { const x = mealTotals(m); t.k += x.k; t.p += x.p; t.c += x.c; t.f += x.f; }
  return t;
}
const mealsOf = date => [...dayOf(date).meals].sort((a, b) => String(a.eatenAt).localeCompare(String(b.eatenAt)));
const isFast = date => !!(targetOf(date) && targetOf(date).fast);
const topOf = date => { const t = targetOf(date), k = t ? +t.kcal : 0; return k > 0 ? k : 0; };

// ---------- kit parts ----------

const sourceWord = m => m.source === 'typed' ? 'typed' : 'from a photo';
function dayLevel(date) {
  const top = topOf(date), k = dayTotals(date).k;
  return level('n-day', {h: WIDE.matches ? 380 : 360, fit: true, lv: k / top, top: ['Top end', n(top) + ' kcal'], fig: n(Math.max(0, top - k)), cap: 'kcal of headroom', over: ['+' + n(k - top), 'kcal over the top end'],
    layers: dayOf(date).meals.map(m => ({w: mealTotals(m).k, name: esc(mealName(m.items)), sub: `${hhmm(m.eatenAt)}, ${sourceWord(m)}`, num: n(mealTotals(m).k)})),
    label: `Energy: ${n(k)} of ${n(top)} kilocalories counted`});
}

// ---------- screens ----------
const head = (title, sub, line = '') => `<header class="top"><h1 class="title" id="s1-h" tabindex="-1">${title}</h1>${sub ? `<div class="nu-sub te-small te-soft">${sub}</div>` : ''}${line}</header>`;

// One row of seven buttons: bars side by side on a phone, lying down as rows on a laptop (kit.css). The day's
// figure is drawn from data-sum: the button's name already says it.
function weekHtml() {
  const bars = S.dates.map((date, i) => {
    const top = topOf(date), k = dayTotals(date).k, fast = isFast(date) && !dayOf(date).meals.length;
    const what = fast ? 'fast' : top ? `${n(k)} of ${n(top)} kcal` : `${n(k)} kcal`;
    return `<button type="button" class="te-day${fast ? ' te-day--fast' : ''}" data-act="n-day" data-id="${i}" data-sum="${fast ? 'Fast' : n(k)}" aria-pressed="${i === S.sel}" aria-label="${dayName(date)}: ${what}" data-v="--lv:${top ? r4(k / top) : 0}"><span>${dayName(date, {weekday: 'short'})}</span></button>`;
  }).join('');
  return `<section class="nu-week" aria-label="Last 7 days"><p class="te-topend">Top end</p><div class="te-week" role="group" aria-label="Energy per day, last 7 days">${bars}</div></section>`;
}

const fastDay = date => isFast(date) && !dayOf(date).meals.length;

function energyHtml(date) {
  if (fastDay(date)) {
    return `<div class="te-empty" id="n-fast"><b class="te-fig" aria-hidden="true" data-v="--fs:${figSize('0')}px">0</b><h2>Fast</h2><p>A fasting window covers this whole day. An empty log is not a shortfall.</p></div>`;
  }
  if (topOf(date)) return dayLevel(date);
  const sum = dayTotals(date);
  return blk(`<h2 class="heading">Totals</h2><dl class="te-lines">${line('Energy', n(sum.k) + ' kcal', 'is-sum')}${line('Protein', n(sum.p) + ' g')}${line('Carbohydrate', n(sum.c) + ' g')}${line('Fat', n(sum.f) + ' g')}</dl><p class="te-small te-soft">No target for this day yet.</p>`);
}

function macrosHtml(date) {
  if (fastDay(date) || !topOf(date)) return '';
  const t = targetOf(date), sum = dayTotals(date);
  return `<div class="nu-macros te-bands">${macro('Protein', sum.p, +t.proteinG || 0)}${macro('Carbohydrate', sum.c, +t.carbsG || 0)}${macro('Fat', sum.f, +t.fatG || 0)}</div>`;
}

function aiLine(m) {
  const e = m.aiError;
  if (!e || e.kcal == null) return '';
  const k = Math.round(+e.kcal);
  return k === 0 ? 'AI guess was right' : `AI guessed ${n(Math.abs(k))} kcal too ${k < 0 ? 'low' : 'high'}`;
}

function mealRow(m) {
  const t = mealTotals(m), name = esc(mealName(m.items)), link = (label, act) => `<button class="te-link" type="button" data-act="${act}" data-id="${esc(m.id)}" aria-label="${label} ${name}">${label}</button>`;
  const facts = [`${hhmm(m.eatenAt)}, ${sourceWord(m)}`, aiLine(m), m.changedAt ? `Changed on ${onDate(m.changedAt)}` : ''].filter(Boolean).join('. ');
  return `<article class="te-meal"><div class="te-meal__top"><h3>${name}</h3><span class="te-num">${n(t.k)} <small>kcal</small></span></div>
${macroLine(t.p, t.c, t.f)}<p class="te-small te-soft">${facts}</p><div class="te-row">${link('Change', 'n-edit')}${link('Delete', 'n-delete')}</div></article>`;
}

function mealsHtml(date) {
  const meals = mealsOf(date), none = (text, cls) => `<div class="blk"><p>${text}</p><div class="te-row">${btn('Log a meal', 'log-open', cls)}</div></div>`;
  const list = meals.length ? meals.map(mealRow).join('') : isFast(date) ? none('No meals on this fast day.', '') : date === today() ? none('No meals yet. Tap + to log one.', ' te-btn--primary') : '<div class="blk"><p class="te-small te-soft">No meals logged.</p></div>';
  return `<div class="nu-meals">${unsentHtml()}<section class="nu-list" aria-labelledby="nm-h"><h2 class="heading" id="nm-h">Meals</h2>${list}</section></div>`;
}

function unsentHtml() {
  if (!S.unsent.length) return '';
  const rows = S.unsent.map(u => {
    const what = u.kind === 'photo' ? 'Meal photo' : `“${esc(u.text)}”`, at = madeAt(u.takenAt), name = `${u.kind === 'photo' ? 'meal photo' : esc(u.text)}, made at ${at}`;
    return `<div class="s1-row"><div><strong>${what}</strong><br><span class="te-small te-soft">Made at ${at}</span></div><div class="te-row">${btn('Send', 'n-send', ' te-btn--small te-btn--primary', ` data-id="${esc(u.id)}" aria-label="Send ${name}"`)}${btn('Discard', 'n-drop', ' te-btn--small', ` data-id="${esc(u.id)}" aria-label="Discard ${name}"`)}</div></div>`;
  }).join('');
  return `<section class="s1-note" aria-labelledby="nu-us-h"><h2 id="nu-us-h">Not sent yet</h2><p class="te-small te-soft">${keptWhere(S.unsent)}</p>${rows}</section>`;
}

function waitingHtml() {
  if (shellState === 'offline') return blk('<p class="te-small te-soft">Your meals show when you’re back online.</p>');
  if (shellState !== 'home') return blk('<p class="te-small te-soft">Your meals show when TopEnd can reach its server.</p>');
  if (S.failed) return `<section class="s1-note" aria-labelledby="nu-f-h"><h2 id="nu-f-h">Meals could not load.</h2><div class="te-row">${btn('Load again', 'n-reload', ' te-btn--primary te-btn--small')}</div></section>`;
  return '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading meals</span><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--ring"></div></div></section>';
}

function trainingHtml(date) {
  if (!topOf(date)) return '';
  const c = counted(targetOf(date));
  return `<p class="te-small te-soft">Training in this target: ${n(c.kcal)} kcal, ${c.by}. ${c.sub}.</p>`;
}

// The weight a day's targets rest on (R80), and the way to log one.
function weightHtml(date) {
  const t = date && targetOf(date);
  return `<section class="go-sec" aria-label="Weight">${t && t.weightKg ? `<p class="te-small te-soft">Targets for ${longDay(date, today())} rest on ${(+t.weightKg).toFixed(1)} kg, weighed ${longDay(t.weightDate, today())}.</p>` : ''}<div class="te-row">${btn('Log weight', 'weigh', ' te-btn--small')}</div></section>`;
}

function dayScreen() {
  if (!S.loaded) return head('Nutrition', '') + waitingHtml() + unsentHtml() + (shellState !== 'home' || S.failed ? weightHtml() : '');
  const date = S.dates[S.sel], t = targetOf(date);
  const planned = !fastDay(date) && !!t && t.dayTypeSource === 'plan', named = t && DAY_TYPE[String(t.dayType).toLowerCase()];
  const type = named && `${named}, from ${planned ? 'your plan' : 'Settings'}`;
  const tags = fastDay(date) ? ['Fast'] : isFast(date) ? ['Fast day, meals logged', planned && type] : [type];
  const sub = `<span>${date === today() ? 'Today, ' : ''}${dayName(date)}</span>${tags.filter(Boolean).map(tag => `<span class="te-tag">${tag}</span>`).join('')}${planned ? '<button class="te-link" type="button" data-act="n-plan">Open the week plan</button>' : ''}`;
  return head('Nutrition', sub, trainingHtml(date)) + weightHtml(date) + `<div class="nu-grid">${weekHtml()}<div class="nu-level">${energyHtml(date)}</div>${mealsHtml(date)}${macrosHtml(date)}</div>`;
}

// ---------- change a meal: the same check as a proposal, with the meal's portions ----------
const editItems = () => S.edit.items.map(scaled);
const checking = () => {
  const state = S, edit = S.edit;
  return {ctx, root, state, items: edit.items, render, open: () => S === state && S.edit === edit};
};

function editScreen() {
  const e = S.edit, any = e.items.length > 0;
  return head('Change the meal', 'Correct a portion or the time, remove what is wrong, add what is missing. TopEnd does the sums; the earlier version stays saved.')
    + `<section class="te-sheet nu-edit" aria-label="Meal to change">${checkHtml(e.items, e.time, S.busy, S.adding)}
<div class="te-row">${btn(any ? (S.busy === 'save' ? 'Saving' : 'Save the change') : 'Add one food, or delete the meal', 'n-ed-save', ' te-btn--primary', any && !S.busy ? '' : ' disabled')}${btn('Cancel', 'n-ed-cancel', '', S.busy ? ' disabled' : '')}</div></section>`;
}

// ---------- drawing ----------
const control = (act, id) => `[data-act="${act}"][data-id="${CSS.escape(id)}"]`;
const placeOf = el => el ? el.getBoundingClientRect().top : null;

// The day's height follows what is eaten, so the control that gets the focus is put back at the place it
// had on screen: its own, or `place` when it stands in for another one or comes back after an edit.
function render({focus = false, keep = '', place = null} = {}) {
  if (!root || !root.isConnected) return;
  const was = keyOf(document.activeElement, root), held = keep || (focus ? '' : was);
  const before = place ?? (held ? placeOf(root.querySelector(held)) : null);
  root.innerHTML = S.edit ? editScreen() : dayScreen();
  applyVars(root);
  const target = (keep && root.querySelector(keep)) || (!focus && was && root.querySelector(was));
  const main = root.closest('.s1-main');
  if (target) {
    target.focus({preventScroll: true});
    if (before !== null) main.scrollTop += placeOf(target) - before;
  } else if (focus) {
    root.querySelector('#s1-h').focus({preventScroll: true});
    main.scrollTop = 0;
  }
}

// ---------- the calls ----------
async function loadZone() {
  if (zoneAsked) return;
  const week = S;
  try {
    const res = await ctx.api('/api/nutrition/profile');
    const p = res.ok ? await res.json().catch(() => null) : null;
    if (S !== week) return;
    zoneAsked = true;
    if (p && p.zone) zone = p.zone;
  } catch (e) {
    if (e instanceof ctx.SignedOut) throw e;
  }
}

let inflight = null;
let writes = 0;
// A meal was added, changed or deleted: a week still being read may predate it and is read again.
export const wrote = () => { writes++; };
function load() {
  if (!inflight) inflight = fetchWeek().finally(() => { inflight = null; });
  return inflight;
}

// A week dropped while it was being read (forget) is read again: the answer may predate the erase.
async function fetchWeek() {
  const week = S, at = writes, stale = () => S !== week || writes !== at;
  try {
    await loadZone();
    const end = today(), from = shift(end, -(DAYS - 1)), q = `from=${from}&to=${end}`;
    const [days, targets] = await Promise.all([
      ctx.api(`/api/nutrition/days?${q}&zone=${encodeURIComponent(tz())}`),
      ctx.api(`/api/nutrition/targets?${q}`).catch(e => { if (e instanceof ctx.SignedOut) throw e; return null; }),
    ]);
    if (!days.ok) throw new Error('days ' + days.status);
    const dayList = await days.json();
    const targetList = targets && targets.ok ? await targets.json().catch(() => []) : [];
    if (stale()) return fetchWeek();
    const wasDate = S.loaded ? S.dates[S.sel] : '';
    S.dates = Array.from({length: DAYS}, (_, i) => shift(from, i));
    S.days = Object.fromEntries((Array.isArray(dayList) ? dayList : []).map(d => [d.date, {date: d.date, meals: (d.meals || []).filter(m => !m.deleted)}]));
    S.targets = Object.fromEntries((Array.isArray(targetList) ? targetList : []).map(t => [t.date, t]));
    const keepAt = S.dates.indexOf(wasDate);
    S.sel = keepAt >= 0 ? keepAt : DAYS - 1;
    S.loaded = true;
    S.failed = false;
  } catch (e) {
    if (e instanceof ctx.SignedOut) return false;
    if (stale()) return fetchWeek();
    S.failed = !S.loaded;
  }
  return true;
}

async function refreshUnsent() {
  S.unsent = await pending.list(pending.MEALS);
}

async function reload({say = ''} = {}) {
  const drawn = await load();
  if (drawn === false) return;
  await refreshUnsent();
  render();
  if (say) ctx.say(say);
}

function findMeal(id) {
  for (const d of Object.values(S.days)) { const m = d.meals.find(x => x.id === id); if (m) return m; }
  return null;
}

// The write's own answer, so the screen is right also when reading the week again fails.
function putMeal(id, meal) {
  for (const d of Object.values(S.days)) d.meals = d.meals.filter(m => m.id !== id);
  if (!meal || !meal.eatenAt) return;
  const date = toWall(Date.parse(meal.eatenAt), tz()).slice(0, 10);
  if (S.dates.includes(date)) S.days[date] = {date, meals: [...dayOf(date).meals, meal]};
}

function startEdit(id) {
  const m = findMeal(id);
  if (!m) return;
  S.busy = '';
  S.adding = '';
  const place = placeOf(root.querySelector(control('n-edit', id)));
  S.edit = {id, place, name: mealName(m.items), items: (m.items || []).map(it => toItem(it, 'confirmed')), time: toWall(Date.parse(m.eatenAt), tz()), from: id};
  render({focus: true});
  ctx.say('Change the meal');
}

function endEdit(say) {
  const {from, place} = S.edit;
  S.edit = null;
  render({focus: true, keep: control('n-edit', from), place});
  if (say) ctx.say(say);
}

// 409: another write changed or deleted the meal first. 404: it is no longer stored. The day is read again.
const outdated = res => !!res && (res.status === 409 || res.status === 404);

async function refused(res, id, what, where) {
  const known = S.days;
  if (await load() === false) return;
  const read = S.days !== known;
  if (res.status === 404) putMeal(id, null);
  render({focus: true, ...where});
  ctx.say(`${what} This meal ${res.status === 404 ? 'is no longer stored' : 'was changed or deleted meanwhile'}. ${read ? 'The day is up to date now.' : 'Open Nutrition again to see the day.'}`);
}

async function saveEdit() {
  const edit = S.edit, id = edit.id;
  const eaten = fromWall(S.edit.time, tz());
  if (!eaten) { ctx.say('Enter the meal time.'); root.querySelector('#p-time')?.focus(); return; }
  if (badPortion(checking())) return;
  S.busy = 'save';
  render({keep: '[data-act="n-ed-save"]'});
  let res = null;
  try {
    res = await ctx.api(`/api/nutrition/meals/${encodeURIComponent(S.edit.id)}`, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({eatenAt: eaten.toISOString(), items: editItems()})});
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  wrote();
  if (S.edit !== edit) { if (S.loaded) reload(); return; }
  S.busy = '';
  if (outdated(res)) {
    S.edit = null;
    return refused(res, id, 'Not changed.', {keep: control('n-edit', id), place: edit.place});
  }
  if (!res || !res.ok) {
    render({keep: '[data-act="n-ed-save"]'});
    ctx.say('Not changed. TopEnd can’t reach its server. Try again.');
    return;
  }
  const meal = await res.json().catch(() => null);
  if (meal) putMeal(id, meal);
  S.edit = null;
  await load();
  render({focus: true, keep: control('n-edit', id), place: edit.place});
  ctx.say('Changed. The earlier version is kept.');
}

function confirmDelete(id) {
  const m = findMeal(id);
  if (!m) return;
  const box = ctx.openSheet('Delete this meal?', `<p>${esc(mealName(m.items))} leaves the day’s totals and the AI averages. It stays saved, with its earlier versions, until you erase your data.</p><div class="te-row">${btn('Delete', 'n-del-yes', ' te-btn--danger')}${btn('Keep', 'close')}</div>`);
  box.addEventListener('click', e => { if (e.target.closest('[data-act="n-del-yes"]')) deleteMeal(id); });
}

async function deleteMeal(id) {
  ctx.closeSheet({restore: false});
  let res = null;
  try {
    res = await ctx.api(`/api/nutrition/meals/${encodeURIComponent(id)}`, {method: 'DELETE'});
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  wrote();
  if (outdated(res)) return refused(res, id, 'Not deleted.', {keep: control('n-delete', id)});
  if (!res || !res.ok) {
    render({keep: control('n-delete', id)});
    ctx.say('Not deleted. TopEnd can’t reach its server. Try again.');
    return;
  }
  const at = mealsOf(S.dates[S.sel]).findIndex(m => m.id === id);
  putMeal(id, null);
  await load();
  const left = mealsOf(S.dates[S.sel]), next = left[Math.min(Math.max(at, 0), left.length - 1)];
  const place = placeOf(root.querySelector(control('n-delete', id)));
  render({focus: true, keep: next ? control('n-delete', next.id) : '', place});
  ctx.say('Deleted. It no longer counts.');
}

function confirmDiscard(id) {
  const box = ctx.openSheet('Discard this capture?', `<p>It can’t be recovered.</p><div class="te-row">${btn('Discard', 'n-drop-yes', ' te-btn--danger')}${btn('Keep', 'close')}</div>`);
  box.addEventListener('click', e => { if (e.target.closest('[data-act="n-drop-yes"]')) discard(id); });
}

async function discard(id) {
  ctx.closeSheet({restore: false});
  await pending.discard(id).catch(() => {});
  await refreshUnsent();
  render();
  (root.querySelector('[data-act="n-send"]') || root.querySelector('#s1-h')).focus({preventScroll: true});
  ctx.say('Discarded.');
}

// ---------- events ----------
const WEIGHING = {
  get ctx() { return ctx; }, get root() { return root; }, get online() { return shellState === 'home'; }, get today() { return today(); }, get zone() { return zone; },
  changed: async () => { if (shellState === 'home') await reload(); },
};
const ACTS = {
  'n-day': el => {
    S.sel = +el.dataset.id;
    render({keep: `[data-act="n-day"][data-id="${S.sel}"]`});
    ctx.say(`${dayName(S.dates[S.sel])}.`);
  },
  weigh: () => weigh.open(WEIGHING),
  'n-plan': () => ctx.go('sleep'),
  'n-reload': () => { S.failed = false; render(); reload(); },
  'n-edit': el => startEdit(el.dataset.id),
  'n-delete': el => confirmDelete(el.dataset.id),
  'lg-remove': el => removeFood(checking(), +el.dataset.id),
  'n-ed-save': saveEdit,
  'n-ed-cancel': () => endEdit('Not changed.'),
  'n-send': el => ctx.resend(el.dataset.id),
  'n-drop': el => confirmDiscard(el.dataset.id),
};

function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && ACTS[b.dataset.act] && !b.disabled) ACTS[b.dataset.act](b);
}

function onInput(e) {
  const el = e.target;
  if (!S.edit) return;
  if (el.id === 'p-add') { S.adding = el.value; return; }
  if (el.dataset.in === 'time') { S.edit.time = el.value; return; }
  if (el.dataset.in === 'qty') changePortion(checking(), el);
}

function onSubmit(e) {
  e.preventDefault();
  if (e.target.id !== 'lg-add' || !S.edit || S.busy) return;
  const text = root.querySelector('#p-add').value.trim();
  if (text) addFood(checking(), text);
}

// The level's height differs between the phone and the columns.
WIDE.addEventListener('change', () => { if (S.loaded && !S.edit) render(); });

// ---------- the shell's side ----------
export async function mount(el, shellCtx, {focus = false, state = 'home', opened = false, reload = false} = {}) {
  ctx = shellCtx;
  shellState = state;
  if (root !== el) {
    root = el;
    el.addEventListener('click', onClick);
    el.addEventListener('input', onInput);
    el.addEventListener('submit', onSubmit);
  }
  if (opened) S.edit = null;
  render({focus});
  const had = S.unsent.length;
  await refreshUnsent().catch(() => {});
  if (state === 'home' && (focus || reload || !S.loaded || S.failed)) {
    const drawn = await load();
    if (drawn !== false && !S.edit) render();
  } else if (root === el && S.unsent.length !== had) {
    render();
  }
}

function clear() {
  S = fresh();
  zone = '';
  zoneAsked = false;
}

export function reset() {
  weigh.shut();
  clear();
}

// After an erase: nothing read before it may show again, also when Nutrition is the part on screen.
export function forget(part) {
  const focus = !!root && root.contains(document.activeElement);
  if (part !== 'care') weigh.shut();
  clear();
  render({focus});
  if (root && root.isConnected && shellState === 'home') reload();
}
