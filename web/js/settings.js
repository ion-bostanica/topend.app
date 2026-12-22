import {GOALS, seg, numField, dateField, todayIn, deviceZone} from './onboarding.js';

export const WEEKDAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
export const DAY_TYPES = [['hard', 'Hard'], ['easy', 'Easy'], ['rest', 'Rest']];
const LABEL = {dailyLivingFactor: 'Daily living factor', hard: 'Hard days', easy: 'Easy days', rest: 'Rest days', week: 'Day types', goalPhase: 'Goal phase', phaseShares: 'Energy per goal phase', fastingWindows: 'Fasting windows'};
const FACTORS = Object.keys(LABEL);
const DAYS_AHEAD = 7;

let ctx = null;
let root = null;
let shellState = 'home';
let S = fresh();

function fresh() {
  return {loaded: false, failed: false, profile: null, current: null, defaults: [], history: [], targets: [], busy: false, fw: {day: 'SUNDAY', time: '20:00', hours: '36'}};
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const n = x => Math.round(+x || 0).toLocaleString('en-US');
const kg = x => (+x || 0).toFixed(1);
const cap = s => s.charAt(0) + s.slice(1).toLowerCase();
const zone = () => (S.profile && S.profile.zone) || deviceZone();
const shift = (date, k) => new Date(Date.parse(date + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
const onDate = (date, o = {day: 'numeric', month: 'short', year: 'numeric'}) => new Date(date + 'T12:00:00Z').toLocaleDateString('en-GB', {...o, timeZone: 'UTC'}).replace(',', '');
function savedAt(iso) {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return '';
  try { return new Intl.DateTimeFormat('en-GB', {timeZone: zone(), day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(at).replace(',', ''); } catch { return iso; }
}
const btn = (label, act, cls = '', extra = '') => `<button class="te-btn${cls}" type="button" data-act="${act}"${extra}>${label}</button>`;
const blk = (html, attrs = '') => `<section class="blk"${attrs}>${html}</section>`;
const line = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
const isDefault = key => S.defaults.includes(key);
const tag = key => isDefault(key) ? ' <span class="te-tag">default</span>' : '';
const hhmm = t => String(t || '').slice(0, 5);

// The weekdays a standing window covers from start to end of the day, in local time (decision 28).
export function covers(w) {
  const d = WEEKDAYS.indexOf(w.startDay), [h, m] = hhmm(w.startTime).split(':').map(Number);
  if (d < 0 || !Number.isFinite(h)) return [];
  const start = d * 1440 + h * 60 + (m || 0), end = start + (+w.hours || 0) * 60, out = [];
  for (let k = Math.ceil(start / 1440); (k + 1) * 1440 <= end; k++) out.push(WEEKDAYS[k % 7]);
  return [...new Set(out)];
}
const coversText = w => { const c = covers(w); return c.length ? `Covers ${c.map(cap).join(', ').replace(/, ([^,]*)$/, ' and $1')}` : 'Covers no whole day'; };

// ---------- the screen ----------
function head() {
  return `<header class="top"><div><button class="te-link" type="button" data-act="se-more">More</button></div><h1 class="title" id="s1-h" tabindex="-1">Settings</h1></header>`;
}

function bodyHtml() {
  const p = S.profile;
  return blk(`<h2 class="heading" id="sb-h">Body</h2><div class="set2">${numField('se-weight', 'Body weight', kg(p.weightKg), 'kg', 'step="0.1" min="30" max="300" required')}${dateField('se-wdate', 'Weighed on', p.weightDate, `max="${todayIn(zone())}" required`)}</div>`
    + `<p class="te-hint">Height ${n(p.heightCm)} cm, born ${onDate(p.birthDate)}, ${esc(p.sex)}. Times in ${esc(String(p.zone).replace(/_/g, ' '))}.</p>`, ' aria-labelledby="sb-h"');
}

function phaseHtml() {
  return blk(seg('se-phase', `Goal phase${tag('goalPhase')}`, GOALS, S.current.goalPhase));
}

function weekHtml() {
  const days = WEEKDAYS.map((d, i) => seg(`se-day-${i}`, cap(d), DAY_TYPES, S.current.week[i])).join('');
  return blk(`<h3 class="heading" id="sw-h">Day type per weekday${tag('week')}</h3><p class="te-small te-soft">Hard and easy days plan more activity energy than rest days.</p>${days}`, ' aria-labelledby="sw-h"');
}

function windowRow(w, i) {
  const what = `${cap(w.startDay)} ${hhmm(w.startTime)} for ${n(w.hours)} h`;
  return `<div class="s1-row"><div><strong>${what}</strong><br><span class="te-small te-soft">${coversText(w)}</span></div>${btn('Remove', 'se-fw-remove', ' te-btn--small', ` data-id="${i}" aria-label="Remove ${what}"`)}</div>`;
}

function fastingHtml() {
  const list = S.current.fastingWindows || [], f = S.fw;
  const opts = WEEKDAYS.map(d => `<option value="${d}"${d === f.day ? ' selected' : ''}>${cap(d)}</option>`).join('');
  return `<section class="blk blk--rows" aria-labelledby="sf-h"><h3 class="heading" id="sf-h">Fasting windows${tag('fastingWindows')}</h3><p class="te-small te-soft">A window repeats every week. A day it covers from start to end is a fast day.</p>`
    + (list.length ? list.map(windowRow).join('') : '<p class="te-small te-soft se-none">No fasting windows.</p>')
    + `<div class="se-fw"><div class="te-field"><label for="se-fw-day">Starts on</label><select class="te-input" id="se-fw-day" data-in="fw-day">${opts}</select></div>`
    + `<div class="te-field"><label for="se-fw-time">At</label><input class="te-input" id="se-fw-time" type="time" required value="${esc(f.time)}" data-in="fw-time"></div>`
    + numField('se-fw-hours', 'Lasts', f.hours, 'h', 'step="1" min="1" max="168" required')
    + `<p class="te-small" id="se-fw-covers">${coversText({startDay: f.day, startTime: f.time, hours: f.hours})}</p>`
    + `<div class="te-row">${btn('Add the window', 'se-fw-add', ' te-btn--small', S.busy ? ' disabled' : '')}</div></div></section>`;
}

function factorsHtml() {
  const c = S.current;
  const day = ([type, label]) => {
    const f = c[type];
    return `<div class="te-field"><span class="te-legend">${label} days${tag(type)}</span><div class="set3">${numField(`se-${type}-act`, 'Planned activity', n(f.plannedActivityKcal), 'kcal', 'step="50" min="0" max="3000" required')}${numField(`se-${type}-p`, 'Protein', f.proteinGPerKg, 'g/kg', 'step="0.1" min="0" max="5" required')}${numField(`se-${type}-f`, 'Fat', f.fatGPerKg, 'g/kg', 'step="0.1" min="0" max="5" required')}</div></div>`;
  };
  const share = ([key, label]) => numField(`se-share-${key}`, label, Math.round((c.phaseShares[key] || 0) * 100), '%', 'step="1" min="-50" max="50" required');
  return blk(`<h3 class="heading" id="sx-h">Factors</h3><p class="te-small te-soft">Marked default until you change them.</p>`
    + numField('se-dlf', `Daily living factor${tag('dailyLivingFactor')}`, c.dailyLivingFactor, '×', 'step="0.05" min="1" max="2.5" required', 'Resting energy times this is the energy of a day without training.')
    + DAY_TYPES.map(day).join('')
    + `<div class="te-field"><span class="te-legend">Energy per goal phase${tag('phaseShares')}</span><div class="set3">${GOALS.map(share).join('')}</div></div>`, ' aria-labelledby="sx-h"');
}

function targetRow(t) {
  const kcal = +(t.kcal ?? t.energyKcal) || 0, type = DAY_TYPES.find(([v]) => v === String(t.dayType).toLowerCase());
  return `<article class="te-meal"><div class="te-meal__top"><h4>${onDate(t.date, {weekday: 'short', day: 'numeric', month: 'short'})}, ${type ? type[1] : esc(t.dayType)}${t.fast ? ' <span class="te-tag">Fast</span>' : ''}</h4><span class="te-num">${n(kcal)} <small>kcal</small></span></div>`
    + `<p class="te-small">Protein ${n(t.proteinG)} g, carbs ${n(t.carbsG)} g, fat ${n(t.fatG)} g</p>`
    + `<p class="te-small te-soft">From ${kg(t.weightKg)} kg, weighed ${onDate(t.weightDate)}.</p></article>`;
}

function targetsHtml() {
  const rows = S.targets.length ? S.targets.map(targetRow).join('') : '<p class="te-small te-soft">No targets yet.</p>';
  return `<section class="blk blk--rows" aria-labelledby="st-h" aria-live="polite"><h3 class="heading" id="st-h">Your targets, the next ${DAYS_AHEAD} days</h3>${rows}</section>`;
}

function changed(v, was) {
  if (!was) return 'First targets';
  const keys = FACTORS.filter(k => JSON.stringify(v[k]) !== JSON.stringify(was[k]));
  if (!keys.length) return 'No change';
  return keys.map(k => k === 'goalPhase' ? `Goal phase: ${(GOALS.find(([g]) => g === v.goalPhase) || [0, v.goalPhase])[1]}` : LABEL[k]).join(', ');
}

function historyHtml() {
  const list = [...S.history].sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
  const rows = list.map((v, i) => `<tr><td>${savedAt(v.savedAt)}</td><td>${v.effectiveFrom ? onDate(v.effectiveFrom) : ''}</td><td>${esc(changed(v, list[i + 1]))}</td></tr>`).join('');
  return blk(`<h3 class="heading" id="sh-h">History</h3><p class="te-small te-soft">Every saved version, newest first. Each is in effect from its date until the next.</p>`
    + (rows ? `<table class="history"><thead><tr><th scope="col">Saved</th><th scope="col">In effect from</th><th scope="col">Change</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="te-small te-soft">Nothing saved yet. The defaults are in effect.</p>'), ' aria-labelledby="sh-h"');
}

function waitingHtml() {
  if (shellState === 'offline') return blk('<p class="te-small te-soft">Your settings show when you’re back online.</p>');
  if (shellState !== 'home') return blk('<p class="te-small te-soft">Your settings show when TopEnd can reach its server.</p>');
  if (S.failed) return `<section class="s1-note" aria-labelledby="se-f-h"><h2 id="se-f-h">Settings could not load.</h2><div class="te-row">${btn('Load again', 'se-reload', ' te-btn--primary te-btn--small')}</div></section>`;
  return '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading settings</span><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div></div></section>';
}

function screen() {
  if (!S.loaded) return head() + waitingHtml();
  return head() + bodyHtml()
    + `<section class="te-stack" aria-labelledby="tg-h"><div class="blk"><h2 class="heading" id="tg-h">Targets</h2><p class="te-small te-soft">A change applies from today. Earlier days keep the targets they had.</p></div>`
    + phaseHtml() + weekHtml() + fastingHtml() + factorsHtml() + targetsHtml() + historyHtml() + '</section>';
}

function render({focus = false, keep = ''} = {}) {
  if (!root || !root.isConnected) return;
  const was = document.activeElement && root.contains(document.activeElement) && document.activeElement.id ? '#' + CSS.escape(document.activeElement.id) : '';
  root.innerHTML = screen();
  const target = (keep && root.querySelector(keep)) || (!focus && was && root.querySelector(was));
  if (target) target.focus({preventScroll: true});
  else if (focus) root.querySelector('#s1-h').focus({preventScroll: true});
}

// ---------- the calls ----------
const put = (path, body) => ctx.api(path, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
async function read(path) {
  const res = await ctx.api(path);
  if (!res.ok) throw new Error(path + ' ' + res.status);
  return res.json();
}

async function readTargets() {
  const from = todayIn(zone());
  const [targets, history] = await Promise.all([read(`/api/nutrition/targets?from=${from}&to=${shift(from, DAYS_AHEAD - 1)}`), read('/api/nutrition/settings/history')]);
  S.targets = Array.isArray(targets) ? targets : [];
  S.history = Array.isArray(history) ? history : [];
}

async function load() {
  try {
    const [profile, settings] = await Promise.all([read('/api/nutrition/profile'), read('/api/nutrition/settings')]);
    S.profile = profile;
    S.current = settings.current;
    S.defaults = settings.defaults || [];
    await readTargets();
    S.loaded = true;
    S.failed = false;
  } catch (e) {
    if (e instanceof ctx.SignedOut) return false;
    S.failed = !S.loaded;
  }
  return true;
}

async function save(change, keep) {
  if (S.busy) return;
  S.busy = true;
  let res = null;
  try {
    res = await put('/api/nutrition/settings', change);
    if (res.ok) {
      const settings = await res.json();
      S.current = settings.current;
      S.defaults = settings.defaults || [];
      await readTargets().catch(() => {});
    }
  } catch (e) {
    if (e instanceof ctx.SignedOut) { S.busy = false; return; }
  }
  S.busy = false;
  render({keep});
  ctx.say(res && res.ok ? 'Saved. Your targets are updated.' : res && res.status === 400 ? 'Not saved. Check the value.' : 'Not saved. TopEnd can’t reach its server. Try again.');
}

async function saveWeight(keep) {
  if (S.busy) return;
  const weight = root.querySelector('#se-weight'), date = root.querySelector('#se-wdate');
  S.busy = true;
  const p = S.profile;
  let res = null;
  try {
    res = await put('/api/nutrition/profile', {heightCm: p.heightCm, birthDate: p.birthDate, sex: p.sex, weightKg: +weight.value, weightDate: date.value, zone: p.zone});
    if (res.ok) {
      S.profile = await res.json();
      await readTargets().catch(() => {});
    }
  } catch (e) {
    if (e instanceof ctx.SignedOut) { S.busy = false; return; }
  }
  S.busy = false;
  render({keep});
  ctx.say(res && res.ok ? 'Saved. Your targets are updated.' : res && res.status === 400 ? 'Not saved. Check the value.' : 'Not saved. TopEnd can’t reach its server. Try again.');
}

// ---------- events ----------
const windows = () => (S.current.fastingWindows || []).map(w => ({startDay: w.startDay, startTime: hhmm(w.startTime), hours: +w.hours}));

const ACTS = {
  'se-more': () => ctx.more(),
  'se-reload': () => { S.failed = false; render(); load().then(drawn => { if (drawn !== false) render(); }); },
  'se-fw-remove': el => {
    const list = windows();
    list.splice(+el.dataset.id, 1);
    save({fastingWindows: list}, '#se-fw-day');
  },
  'se-fw-add': () => {
    const hours = root.querySelector('#se-fw-hours'), time = root.querySelector('#se-fw-time');
    for (const el of [time, hours]) if (!el.checkValidity()) { el.focus(); ctx.say(el.validationMessage || 'Check this field.'); return; }
    save({fastingWindows: [...windows(), {startDay: S.fw.day, startTime: S.fw.time, hours: +S.fw.hours}]}, '[data-act="se-fw-add"]');
  },
};

function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && ACTS[b.dataset.act] && !b.disabled) ACTS[b.dataset.act](b);
}

function onDraft(e) {
  const el = e.target, k = {'fw-day': 'day', 'fw-time': 'time', 'se-fw-hours': 'hours'}[el.dataset.in];
  if (!k) return;
  S.fw[k] = el.value;
  const out = root.querySelector('#se-fw-covers');
  if (out) out.textContent = coversText({startDay: S.fw.day, startTime: S.fw.time, hours: S.fw.hours});
}

function onChange(e) {
  const el = e.target, id = el.dataset.in || '';
  if (!S.loaded || !id || id.startsWith('fw-') || id.startsWith('se-fw-')) return;
  const keep = '#' + CSS.escape(el.id);
  if (el.type !== 'radio' && !el.checkValidity()) { ctx.say(el.validationMessage || 'Check this field.'); return; }
  if (id === 'se-weight' || id === 'se-wdate') { saveWeight(keep); return; }
  if (id === 'se-phase') { save({goalPhase: el.value}, keep); return; }
  const day = /^se-day-(\d)$/.exec(id);
  if (day) { const week = [...S.current.week]; week[+day[1]] = el.value; save({week}, keep); return; }
  if (id === 'se-dlf') { save({dailyLivingFactor: +el.value}, keep); return; }
  const f = /^se-(hard|easy|rest)-(act|p|f)$/.exec(id);
  if (f) {
    const field = {act: 'plannedActivityKcal', p: 'proteinGPerKg', f: 'fatGPerKg'}[f[2]];
    save({[f[1]]: {...S.current[f[1]], [field]: +el.value}}, keep);
    return;
  }
  const s = /^se-share-(\w+)$/.exec(id);
  if (s) save({phaseShares: {...S.current.phaseShares, [s[1]]: +el.value / 100}}, keep);
}

// ---------- the shell's side ----------
export async function mount(el, shellCtx, {focus = false, state = 'home'} = {}) {
  ctx = shellCtx;
  shellState = state;
  if (root !== el) {
    root = el;
    el.addEventListener('click', onClick);
    el.addEventListener('input', onDraft);
    el.addEventListener('change', onDraft);
    el.addEventListener('change', onChange);
  }
  render({focus});
  if (state === 'home' && (focus || !S.loaded || S.failed)) {
    const drawn = await load();
    if (drawn !== false) render();
  }
}

export function reset() {
  S = fresh();
}
