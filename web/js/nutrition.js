import * as pending from './pending.js';
import {toWall, fromWall, deviceZone, totals, scaled, toItem, mealName, checkHtml, badPortion, changePortion, removeFood, addFood, level, figSize, applyVars, keptWhere, esc, n, r4, btn, blk, line} from './log.js';

export const FEW = 3;
const DAYS = 7;

let ctx = null;
let root = null;
let shellState = 'home';
let zone = '';
let zoneAsked = false;
let S = fresh();

function fresh() {
  return {loaded: false, failed: false, sel: DAYS - 1, dates: [], days: {}, targets: {}, avg: null, unsent: [], edit: null, adding: '', busy: ''};
}

const plural = (k, one, many) => `${k} ${k === 1 ? one : many}`;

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

function band(o) {
  const lv = r4(o.lv);
  return `<div class="te-band${lv > 1 ? ' te-band--over' : ''}" data-v="--lv:${lv}"><span><b>${o.name}</b><small>${o.sub}</small></span><span>${o.num !== '' ? `<i>${o.num}</i>` : ''}<small>${o.of || ''}</small></span></div>`;
}
const macro = (label, v, max) => band({name: label, sub: v > max ? `${n(v - max)} g over the top end` : `${n(max - v)} g of headroom`, num: n(v), of: `of ${n(max)} g`, lv: max ? v / max : 0});

const sourceWord = m => m.source === 'typed' ? 'typed' : 'from a photo';
function dayLevel(date) {
  const top = topOf(date), k = dayTotals(date).k;
  return level('n-day', {h: 380, fit: true, lv: k / top, top: ['Top end', n(top) + ' kcal'], fig: n(Math.max(0, top - k)), cap: 'kcal of headroom', over: ['+' + n(k - top), 'kcal over the top end'],
    layers: dayOf(date).meals.map(m => ({w: mealTotals(m).k, name: esc(mealName(m.items)), sub: `${hhmm(m.eatenAt)}, ${sourceWord(m)}`, num: n(mealTotals(m).k)})),
    label: `Energy: ${n(k)} of ${n(top)} kilocalories counted`});
}

// ---------- screens ----------
const head = (title, sub) => `<header class="top"><h1 class="title" id="s1-h" tabindex="-1">${title}</h1>${sub ? `<div class="nu-sub te-small te-soft">${sub}</div>` : ''}</header>`;

function weekHtml() {
  const bars = S.dates.map((date, i) => {
    const top = topOf(date), k = dayTotals(date).k, fast = isFast(date), meals = dayOf(date).meals.length;
    const what = fast && !meals ? 'fast' : top ? `${n(k)} of ${n(top)} kcal` : `${n(k)} kcal`;
    return `<button type="button" class="te-day" data-act="n-day" data-id="${i}" aria-pressed="${i === S.sel}" aria-label="${dayName(date)}: ${what}" data-v="--lv:${top ? r4(k / top) : 0}"><span>${dayName(date, {weekday: 'short'})}</span></button>`;
  }).join('');
  return blk(`<div class="te-week" role="group" aria-label="Energy per day, last 7 days">${bars}</div>`, ' aria-label="Last 7 days"');
}

function dayHtml(date) {
  const meals = dayOf(date).meals, fast = isFast(date), top = topOf(date), t = targetOf(date), sum = dayTotals(date);
  if (fast && !meals.length) {
    return `<div class="te-empty" id="n-fast"><b class="te-fig" aria-hidden="true" data-v="--fs:${figSize('0')}px">0</b><h2>Fast</h2><p>A fasting window covers this whole day. An empty log is not a shortfall.</p></div>`;
  }
  if (!top) {
    return blk(`<h2 class="heading">Totals</h2><dl class="te-lines">${line('Energy', n(sum.k) + ' kcal', 'is-sum')}${line('Protein', n(sum.p) + ' g')}${line('Carbohydrate', n(sum.c) + ' g')}${line('Fat', n(sum.f) + ' g')}</dl><p class="te-small te-soft">No target for this day yet.</p>`);
  }
  return dayLevel(date) + `<div class="te-bands">${macro('Protein', sum.p, +t.proteinG || 0)}${macro('Carbohydrate', sum.c, +t.carbsG || 0)}${macro('Fat', sum.f, +t.fatG || 0)}</div>`;
}

function aiLine(m) {
  const e = m.aiError;
  if (!e || e.kcal == null) return '';
  const k = Math.round(+e.kcal);
  return `<p class="te-small">${k === 0 ? 'AI proposal: spot on.' : `AI proposal: ${n(Math.abs(k))} kcal ${k < 0 ? 'under' : 'over'}.`}</p>`;
}

function mealRow(m) {
  const t = mealTotals(m), name = esc(mealName(m.items));
  return `<article class="te-meal"><div class="te-meal__top"><h3>${name}</h3><span class="te-num">${n(t.k)} <small>kcal</small></span></div>
<p class="te-small">Protein ${n(t.p)} g, carbs ${n(t.c)} g, fat ${n(t.f)} g</p>
<p class="te-small te-soft">${hhmm(m.eatenAt)}, ${m.source === 'typed' ? 'typed by you, checked by you' : 'from a photo, checked by you'}.${m.changedAt ? ` Changed on ${onDate(m.changedAt)}.` : ''}</p>
${aiLine(m)}<div class="te-row">${btn('Change', 'n-edit', ' te-btn--small', ` data-id="${esc(m.id)}" aria-label="Change ${name}"`)}${btn('Delete', 'n-delete', ' te-btn--small', ` data-id="${esc(m.id)}" aria-label="Delete ${name}"`)}</div></article>`;
}

function mealsHtml(date) {
  const meals = mealsOf(date);
  if (!meals.length && isFast(date)) return '';
  if (!meals.length && date === today()) {
    const top = topOf(date);
    return `<div class="te-empty"><b class="te-fig" aria-hidden="true" data-v="--fs:${figSize(n(top))}px">${n(top)}</b><h2>No meals yet</h2><p>Tap + to log a meal.</p>${btn('Log a meal', 'log-open', ' te-btn--primary')}</div>`;
  }
  return `<section class="blk blk--rows" aria-labelledby="nm-h"><h2 class="heading" id="nm-h">Meals</h2>${meals.length ? meals.map(mealRow).join('') : '<p class="te-small te-soft">No meals logged.</p>'}</section>`;
}

function avgBand(kind, a) {
  const count = a ? +a.count || 0 : 0, sub = `${kind} · ${plural(count, 'meal', 'meals')}`;
  const name = kind === 'photo' ? 'Photo meals' : 'Typed meals';
  if (count < FEW) return band({name, sub, num: '', of: count ? 'Too few meals for an average' : 'No meals counted yet', lv: 0});
  const mean = +a.meanKcal || 0;
  return band({name, sub, num: n(a.meanAbsKcal), of: `kcal off a meal${Math.round(mean) ? `, ${mean < 0 ? 'mostly under' : 'mostly over'}` : ''}`, lv: 0});
}

function averagesHtml() {
  if (!S.avg) return '';
  return `<section class="te-stack" aria-labelledby="ae-h"><div class="blk"><h2 class="heading" id="ae-h">How far the AI was off</h2><p class="te-small te-soft">The AI's proposal against what you confirmed, meals logged in the app only. An average needs ${FEW} meals.</p></div><div class="te-bands">${avgBand('photo', S.avg.photo)}${avgBand('typed', S.avg.typed)}</div></section>`;
}

function unsentHtml() {
  if (!S.unsent.length) return '';
  const rows = S.unsent.map(u => {
    const what = u.kind === 'photo' ? 'Meal photo' : `“${esc(u.text)}”`, at = madeAt(u.takenAt), name = `${u.kind === 'photo' ? 'meal photo' : esc(u.text)}, made at ${at}`;
    return `<div class="s1-row"><div><strong>${what}</strong><br><span class="te-small te-soft">Made at ${at}</span></div><div class="te-row">${btn('Send', 'n-send', ' te-btn--small te-btn--primary', ` data-id="${esc(u.id)}" aria-label="Send ${name}"`)}${btn('Discard', 'n-drop', ' te-btn--small', ` data-id="${esc(u.id)}" aria-label="Discard ${name}"`)}</div></div>`;
  }).join('');
  return `<section class="blk blk--rows" aria-labelledby="nu-us-h"><h2 class="heading" id="nu-us-h">Not sent yet</h2><p class="te-small te-soft">${keptWhere(S.unsent)}</p>${rows}</section>`;
}

function waitingHtml() {
  if (shellState === 'offline') return blk('<p class="te-small te-soft">Your meals show when you’re back online.</p>');
  if (shellState !== 'home') return blk('<p class="te-small te-soft">Your meals show when TopEnd can reach its server.</p>');
  if (S.failed) return `<section class="s1-note" aria-labelledby="nu-f-h"><h2 id="nu-f-h">Meals could not load.</h2><div class="te-row">${btn('Load again', 'n-reload', ' te-btn--primary te-btn--small')}</div></section>`;
  return '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading meals</span><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--ring"></div></div></section>';
}

function dayScreen() {
  if (!S.loaded) return head('Nutrition', '') + waitingHtml() + unsentHtml();
  const date = S.dates[S.sel], fast = isFast(date), meals = dayOf(date).meals.length;
  const sub = `<span>${date === today() ? 'Today, ' : ''}${dayName(date)}</span>${fast ? `<span class="te-tag">${meals ? 'Fast day, meals logged' : 'Fast'}</span>` : ''}`;
  return head('Nutrition', sub) + weekHtml() + dayHtml(date) + mealsHtml(date) + averagesHtml() + unsentHtml();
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
function keyOf(el) {
  if (!el || !root || !root.contains(el)) return '';
  if (el.id) return '#' + CSS.escape(el.id);
  if (el.dataset && el.dataset.act) return `[data-act="${el.dataset.act}"]${el.dataset.id != null ? `[data-id="${CSS.escape(el.dataset.id)}"]` : ''}`;
  return '';
}

const control = (act, id) => `[data-act="${act}"][data-id="${CSS.escape(id)}"]`;
const placeOf = el => el ? el.getBoundingClientRect().top : null;

// The day's height follows what is eaten, so the control that gets the focus is put back at the place it
// had on screen: its own, or `place` when it stands in for another one or comes back after an edit.
function render({focus = false, keep = '', place = null} = {}) {
  if (!root || !root.isConnected) return;
  const was = keyOf(document.activeElement), held = keep || (focus ? '' : was);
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
    const [days, targets, avg] = await Promise.all([
      ctx.api(`/api/nutrition/days?${q}&zone=${encodeURIComponent(tz())}`),
      ctx.api(`/api/nutrition/targets?${q}`).catch(e => { if (e instanceof ctx.SignedOut) throw e; return null; }),
      ctx.api('/api/nutrition/ai-error').catch(e => { if (e instanceof ctx.SignedOut) throw e; return null; }),
    ]);
    if (!days.ok) throw new Error('days ' + days.status);
    const dayList = await days.json();
    const targetList = targets && targets.ok ? await targets.json().catch(() => []) : [];
    const averages = avg && avg.ok ? await avg.json().catch(() => null) : null;
    if (stale()) return fetchWeek();
    const wasDate = S.loaded ? S.dates[S.sel] : '';
    S.dates = Array.from({length: DAYS}, (_, i) => shift(from, i));
    S.days = Object.fromEntries((Array.isArray(dayList) ? dayList : []).map(d => [d.date, {date: d.date, meals: (d.meals || []).filter(m => !m.deleted)}]));
    S.targets = Object.fromEntries((Array.isArray(targetList) ? targetList : []).map(t => [t.date, t]));
    S.avg = averages;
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
  S.unsent = await pending.list();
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
const ACTS = {
  'n-day': el => {
    S.sel = +el.dataset.id;
    render({keep: `[data-act="n-day"][data-id="${S.sel}"]`});
    ctx.say(`${dayName(S.dates[S.sel])}.`);
  },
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

// ---------- the shell's side ----------
export async function mount(el, shellCtx, {focus = false, state = 'home', opened = false} = {}) {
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
  if (state === 'home' && (focus || !S.loaded || S.failed)) {
    const drawn = await load();
    if (drawn !== false && !S.edit) render();
  } else if (root === el && S.unsent.length !== had) {
    render();
  }
}

export function reset() {
  S = fresh();
  zone = '';
  zoneAsked = false;
}

// After an erase: nothing read before it may show again, also when Nutrition is the part on screen.
export function forget() {
  const focus = !!root && root.contains(document.activeElement);
  reset();
  render({focus});
  if (root && root.isConnected && shellState === 'home') reload();
}
