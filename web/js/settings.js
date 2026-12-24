import {GOALS, seg, radios, numField, dateField, todayIn, deviceZone} from './onboarding.js';
import {keyOf} from './log.js';

export const WEEKDAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
export const DAY_TYPES = [['hard', 'Hard'], ['easy', 'Easy'], ['rest', 'Rest']];
const LABEL = {dailyLivingFactor: 'Daily living factor', hard: 'Hard days', easy: 'Easy days', rest: 'Rest days', week: 'Day types', goalPhase: 'Goal phase', phaseShares: 'Energy per goal phase', fastingWindows: 'Fasting windows'};
const FACTORS = Object.keys(LABEL);
const DAYS_AHEAD = 7;

let ctx = null;
let root = null;
let shellState = 'home';
let S = fresh();
let copy = unasked();

function fresh() {
  return {loaded: false, failed: false, noProfile: false, profile: null, current: null, defaults: [], history: [], targets: [], busy: false, queue: [], last: '', saves: 0, body: {}, draft: {}, folds: {}, fw: {day: 'SUNDAY', time: '20:00', hours: '36'}};
}

function unasked() {
  return {asked: false, late: false, at: null};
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
  return `<section class="blk se-body"><h2 class="heading">Body weight</h2><div class="set2">${numField('se-weight', 'Body weight', S.body.weight ?? kg(p.weightKg), 'kg', 'step="0.1" min="30" max="300" required')}${dateField('se-wdate', 'Weighed on', S.body.date ?? p.weightDate, `max="${todayIn(zone())}" required`)}</div>`
    + `<p class="te-small te-soft">For a new weigh-in, change both. A weight saved with the same date replaces the one from that date.</p>`
    + `<div class="te-row te-row--between">${btn('Save the weight', 'se-weigh', ' te-btn--small')}<span class="te-small te-soft">${n(p.heightCm)} cm, born ${onDate(p.birthDate)}, ${esc(p.sex)}. Times in ${esc(String(p.zone).replace(/_/g, ' '))}.</span></div></section>`;
}

const phaseHtml = () => `<div class="blk se-goal">${seg('se-phase', `Goal phase${tag('goalPhase')}`, GOALS, S.current.goalPhase)}</div>`;

const fold = (id, name, now, html) => `<details class="te-fold" data-fold="${id}"${S.folds[id] ? ' open' : ''}><summary id="se-fold-${id}"><span><b>${name}</b><small>${now}</small></span></summary><div>${html}</div></details>`;
const figure = x => (+x || 0).toLocaleString('en-US', {minimumFractionDigits: 1, maximumFractionDigits: 2});
function range(field) {
  const all = DAY_TYPES.map(([type]) => +S.current[type][field] || 0), low = figure(Math.min(...all)), high = figure(Math.max(...all));
  return low === high ? low : `${low} to ${high}`;
}

// Each factor's field: the value it shows, and the change that a new value makes.
const dayFactor = (type, field, shown = x => x) => ({shown: c => shown(c[type][field]), change: value => c => ({[type]: {...c[type], [field]: value}})});
const FACTOR = {'se-dlf': {shown: c => c.dailyLivingFactor, change: value => () => ({dailyLivingFactor: value})}};
for (const [type] of DAY_TYPES) {
  FACTOR[`se-${type}-act`] = dayFactor(type, 'plannedActivityKcal', x => Math.round(+x || 0));
  FACTOR[`se-${type}-p`] = dayFactor(type, 'proteinGPerKg');
  FACTOR[`se-${type}-f`] = dayFactor(type, 'fatGPerKg');
}
for (const [key] of GOALS) FACTOR[`se-share-${key}`] = {shown: c => Math.round((c.phaseShares[key] || 0) * 100), change: value => c => ({phaseShares: {...c.phaseShares, [key]: value / 100}})};

const windowText = w => `${cap(w.startDay)} ${hhmm(w.startTime)} for ${n(w.hours)} h`;
function windowRow(w) {
  const what = windowText(w);
  return `<div class="s1-row"><div><strong>${what}</strong><br><span class="te-small te-soft">${coversText(w)}</span></div>${btn('Remove', 'se-fw-remove', ' te-btn--small', ` data-id="${esc(JSON.stringify(w))}" aria-label="Remove ${what}"`)}</div>`;
}

function fastingHtml() {
  const list = windows(S.current), f = S.fw;
  const opts = WEEKDAYS.map(d => `<option value="${d}"${d === f.day ? ' selected' : ''}>${cap(d)}</option>`).join('');
  const now = !list.length ? 'No windows' : list.length === 1 ? `${windowText(list[0])}, ${coversText(list[0]).replace(/^C/, 'c')}` : `${windowText(list[0])}, and ${list.length - 1} more`;
  return fold('fasting', `Fasting windows${tag('fastingWindows')}`, now, `<p class="te-small te-soft">A window repeats every week. A day it covers from start to end is a fast day.</p>`
    + `<div id="se-fw-list">${list.length ? list.map(windowRow).join('') : '<p class="te-small te-soft">No fasting windows.</p>'}</div>`
    + `<div class="set3"><div class="te-field"><label for="se-fw-day">Starts on</label><select class="te-input" id="se-fw-day" data-in="fw-day">${opts}</select></div>`
    + `<div class="te-field"><label for="se-fw-time">At</label><input class="te-input" id="se-fw-time" type="time" required value="${esc(f.time)}" data-in="fw-time"></div>`
    + `${numField('se-fw-hours', 'Lasts', f.hours, 'h', 'step="1" min="1" max="168" required')}</div>`
    + `<p class="te-small" id="se-fw-covers">${coversText({startDay: f.day, startTime: f.time, hours: f.hours})}</p>`
    + `<div>${btn('Add the window', 'se-fw-add', ' te-btn--small')}</div>`);
}

function factorsHtml() {
  const c = S.current;
  const day = ([type, label]) => {
    const f = field => FACTOR[`se-${type}-${field}`].shown(c);
    return `<div class="te-field"><span class="te-legend">${label} days${tag(type)}</span><div class="set3">${numField(`se-${type}-act`, 'Planned activity', f('act'), 'kcal', 'step="50" min="0" max="3000" required')}${numField(`se-${type}-p`, 'Protein', f('p'), 'g/kg', 'step="0.1" min="0" max="5" required')}${numField(`se-${type}-f`, 'Fat', f('f'), 'g/kg', 'step="0.1" min="0" max="5" required')}</div></div>`;
  };
  const share = ([key, label]) => numField(`se-share-${key}`, label, FACTOR[`se-share-${key}`].shown(c), '%', 'step="1" min="-50" max="50" required');
  return fold('factors', 'Factors', `Daily living ${figure(c.dailyLivingFactor)}, protein ${range('proteinGPerKg')} and fat ${range('fatGPerKg')} g/kg`, `<p class="te-small te-soft">Marked default until you change them. A change applies from today; earlier days keep the targets they had.</p>`
    + numField('se-dlf', `Daily living factor${tag('dailyLivingFactor')}`, c.dailyLivingFactor, '×', 'step="0.05" min="1" max="2.5" required', 'Resting energy times this is the energy of a day without training.')
    + DAY_TYPES.map(day).join('')
    + `<div class="te-field"><span class="te-legend">Energy per goal phase${tag('phaseShares')}</span><div class="set3">${GOALS.map(share).join('')}</div></div>`);
}

// A weekday's type counts every week, so the row's choice carries the weekday, not the date.
function targetRow(date, t) {
  const i = (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7, name = `se-day-${i}`;
  return `<article class="se-target"><h3>${onDate(date, {weekday: 'short', day: 'numeric', month: 'short'})}${t && t.fast ? ' <span class="te-tag">Fast</span>' : ''}</h3>`
    + `<div class="te-seg" role="radiogroup" aria-label="Day type, every ${cap(WEEKDAYS[i])}">${radios(name, DAY_TYPES, S.current.week[i])}</div>`
    + (t ? `<span class="te-num">${n(t.kcal)} <small>kcal</small></span><p class="te-macros te-soft"><span>Protein <b>${n(t.proteinG)} g</b></span><span>Carbs <b>${n(t.carbsG)} g</b></span><span>Fat <b>${n(t.fatG)} g</b></span></p>` : '') + '</article>';
}

function targetsHtml() {
  const first = S.targets[0], from = first ? first.date : todayIn(zone());
  const rows = Array.from({length: DAYS_AHEAD}, (_, i) => shift(from, i)).map(date => targetRow(date, S.targets.find(t => t.date === date))).join('');
  const basis = first ? `From ${kg(first.weightKg)} kg, weighed ${onDate(first.weightDate)}.` : 'No targets yet.';
  return `<section class="blk blk--rows se-targets" aria-labelledby="st-h"><h2 class="heading" id="st-h">Your next ${DAYS_AHEAD} days${tag('week')}</h2><p class="te-small te-soft">${basis} A day type applies to that weekday every week. On a fast day the target counts only if you eat.</p>${rows}</section>`;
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
  const now = list.length ? `${n(list.length)} ${list.length === 1 ? 'version' : 'versions'}, last saved ${savedAt(list[0].savedAt).replace(/ \d\d:\d\d$/, '')}` : 'Nothing saved yet';
  return fold('history', 'History', now, `<p class="te-small te-soft">Every saved version, newest first. Each is in effect from its date until the next.</p>`
    + (rows ? `<table class="history"><thead><tr><th scope="col">Saved</th><th scope="col">In effect from</th><th scope="col">Change</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="te-small te-soft">Nothing saved yet. The defaults are in effect.</p>'));
}

function waitingHtml() {
  if (shellState === 'offline') return blk('<p class="te-small te-soft">Your settings show when you’re back online.</p>');
  if (shellState !== 'home') return blk('<p class="te-small te-soft">Your settings show when TopEnd can reach its server.</p>');
  if (S.failed) return `<section class="s1-note" aria-labelledby="se-f-h"><h2 id="se-f-h">Settings could not load.</h2><div class="te-row">${btn('Load again', 'se-reload', ' te-btn--primary te-btn--small')}</div></section>`;
  return '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading settings</span><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div></div></section>';
}

function lateDay(iso) {
  const day = at => new Intl.DateTimeFormat('en-CA', {timeZone: zone(), year: 'numeric', month: '2-digit', day: '2-digit'}).format(at);
  const date = day(Date.parse(iso)), year = date.slice(0, 4) === todayIn(zone()).slice(0, 4) ? {} : {year: 'numeric'};
  return onDate(date, {weekday: 'short', day: 'numeric', month: 'short', ...year});
}

function lateHtml() {
  if (!copy.late) return '';
  const last = copy.at ? `The last copy outside the server is from ${lateDay(copy.at)}.` : 'No copy has left the server yet.';
  return `<section class="s1-note" aria-labelledby="bc-h"><h2 id="bc-h">The backup copy is late</h2><p class="te-small te-soft">${last} TopEnd keeps trying. Your records on the server are not affected.</p></section>`;
}

function privacyHtml() {
  return `<section class="blk" aria-labelledby="pd-h"><h2 class="heading" id="pd-h">Your data</h2><p class="te-small te-soft">Export every record and photo in one zip, or erase meals, targets or both, from the backups too. ${AI_COPIES}</p>`
    + `<div class="te-row">${btn('Export my data', 'se-export')}${btn('Erase my data', 'se-erase', ' te-btn--danger')}</div></section>` + lateHtml();
}

function screen() {
  if (S.noProfile) return head() + `<section class="s1-note" aria-labelledby="np-h"><h2 id="np-h">No body data or targets.</h2><p class="te-small">Set up TopEnd again to get targets.</p><div class="te-row">${btn('Set up', 'se-setup', ' te-btn--primary te-btn--small')}</div></section>` + privacyHtml();
  if (!S.loaded) return head() + waitingHtml() + (S.failed && shellState === 'home' ? privacyHtml() : '');
  return head() + `<div class="se-grid">${bodyHtml()}${phaseHtml()}${targetsHtml()}<section class="te-folds" aria-label="Set once">${fastingHtml()}${factorsHtml()}${historyHtml()}</section><div class="se-data lg-side">${privacyHtml()}</div></div>`;
}

let drawing = false;
// A field taken off the page by a redraw was not left by the owner, so nothing in it is saved.
export function redraw(draw) {
  drawing = true;
  try { draw(); } finally { drawing = false; }
}

function keepFolds() {
  for (const el of root ? root.querySelectorAll('details[data-fold]') : []) S.folds[el.dataset.fold] = el.open;
}

// The control in focus keeps it, wherever it moved while a save ran; `keep` stands in when that control is gone.
function render({focus = false, keep = ''} = {}) {
  if (!root || !root.isConnected) return;
  const was = keyOf(document.activeElement, root);
  keepFolds();
  redraw(() => { root.innerHTML = screen(); });
  for (const [id, value] of Object.entries(S.draft)) { const el = root.querySelector('#' + CSS.escape(id)); if (el) el.value = value; }
  const target = !focus && ((was && root.querySelector(was)) || (keep && root.querySelector(keep)));
  if (target) target.focus({preventScroll: true});
  else if (focus) root.querySelector('#s1-h').focus({preventScroll: true});
}

// ---------- the calls ----------
const put = (path, body) => ctx.api(path, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
async function read(path) {
  const res = await ctx.api(path);
  if (!res.ok) throw Object.assign(new Error(path + ' ' + res.status), {status: res.status});
  return res.json();
}

async function readTargets() {
  const from = todayIn(zone());
  const [targets, history] = await Promise.all([read(`/api/nutrition/targets?from=${from}&to=${shift(from, DAYS_AHEAD - 1)}`), read('/api/nutrition/settings/history')]);
  S.targets = Array.isArray(targets) ? targets : [];
  S.history = Array.isArray(history) ? history : [];
}

async function load() {
  const saves = S.saves;
  try {
    const [profile, settings] = await Promise.all([read('/api/nutrition/profile'), read('/api/nutrition/settings')]);
    if (S.busy || S.saves !== saves) return false;
    S.profile = profile;
    S.current = settings.current;
    S.defaults = settings.defaults || [];
    await readTargets();
    S.loaded = true;
    S.failed = false;
    S.noProfile = false;
  } catch (e) {
    if (e instanceof ctx.SignedOut) return false;
    S.noProfile = !S.loaded && e.status === 404;
    S.failed = !S.loaded && !S.noProfile;
  }
  return !S.busy;
}

// A failed answer says nothing about the copies, so it shows no notice.
async function askCopy() {
  const c = copy;
  c.asked = true;
  try {
    const {late, lastCopy} = await read('/api/data/backup-copy');
    if (copy !== c || late !== true) return;
    c.at = Number.isFinite(Date.parse(lastCopy)) ? lastCopy : null;
    c.late = true;
  } catch { return; }
  // Added beside the section, not by a redraw: a save may be running and a control in focus.
  root?.querySelector('section[aria-labelledby="pd-h"]')?.insertAdjacentHTML('afterend', lateHtml());
}

function enqueue(job) {
  if (job.key && S.last === job.key) return;
  S.last = job.key;
  S.queue.push(job);
  if (!S.busy) drain();
}

async function drain() {
  const s = S;
  let saved = 0, failed = null, keep = '';
  s.busy = true;
  while (s.queue.length) {
    while (s.queue.length) {
      const job = s.queue[0];
      if (job.same && job.same()) { s.queue.shift(); continue; }
      let res = null;
      keep = job.keep;
      try {
        res = await job.send();
        if (res.ok) {
          const body = await res.json();
          if (S !== s) return;
          job.take(body);
          s.saves++;
          saved++;
        }
      } catch (e) {
        if (e instanceof ctx.SignedOut) { s.queue = []; s.last = ''; s.busy = false; return; }
        res = null;
      }
      if (S !== s) return;
      if (!res || !res.ok) failed = res && res.status === 400 ? 'Check the value.' : 'TopEnd can’t reach its server. Try again.';
      s.queue.shift();
    }
    if (saved) await readTargets().catch(() => {});
    if (S !== s) return;
  }
  s.busy = false;
  s.last = '';
  if (!saved && !failed) return;
  render({keep});
  ctx.say(!failed ? 'Saved. Your targets are updated.' : `${saved ? 'Not every change is saved.' : 'Not saved.'} ${failed}`);
}

// same: asked when the change's turn comes, so a value put back while the first change is being saved is sent.
function save(change, keep, {key = '', same} = {}) {
  enqueue({
    key, keep, same,
    send: () => put('/api/nutrition/settings', change(S.current)),
    take: settings => { S.current = settings.current; S.defaults = settings.defaults || []; },
  });
}

function saveWeight() {
  const weight = root.querySelector('#se-weight'), date = root.querySelector('#se-wdate');
  for (const el of [weight, date]) if (!el.checkValidity()) { el.focus(); ctx.say(el.validationMessage || 'Check this field.'); return; }
  const weightKg = +weight.value, weightDate = date.value, sent = {weight: weight.value, date: date.value};
  enqueue({
    key: `weight ${weightKg} ${weightDate}`, keep: '[data-act="se-weigh"]',
    send: () => { const p = S.profile; return put('/api/nutrition/profile', {heightCm: p.heightCm, birthDate: p.birthDate, sex: p.sex, weightKg, weightDate, zone: p.zone}); },
    take: profile => {
      S.profile = profile;
      for (const field of ['weight', 'date']) if (S.body[field] === sent[field]) delete S.body[field];
    },
  });
}

// ---------- privacy: export and erase ----------
const AI_COPIES = 'Copies already sent to the AI providers, Anthropic or OpenAI, are outside TopEnd’s reach.';
const DATA_TIMEOUT = 60000;
const PARTS = [['meals', 'Meals'], ['targets', 'Targets'], ['all', 'Everything']];
const MEALS_GO = 'every meal with its earlier versions, every AI proposal and every meal photo';
const TARGETS_GO = 'your body data (height, body weight, birth date, sex, time zone) and every saved version of your targets’ settings';
const PART = {
  meals: {ask: 'Erase your meals?', go: 'Erase meals', what: `This removes ${MEALS_GO}. Your targets stay.`},
  targets: {ask: 'Erase your targets?', go: 'Erase targets', what: `This removes ${TARGETS_GO}. Your meals stay.`},
  all: {ask: 'Erase all your data?', go: 'Erase everything', what: `This removes ${MEALS_GO}, and ${TARGETS_GO}.`},
};
const KINDS = {meals: ['meal', 'meals'], mealVersions: ['meal version', 'meal versions'], proposals: ['AI proposal', 'AI proposals'], photos: ['photo', 'photos'], profile: ['body data version', 'body data versions'], settings: ['settings version', 'settings versions']};
const running = {export: false, erase: false};
let dialog = null;

function toast(id, title = '', text = '', done = false) {
  let box = document.getElementById('toasts');
  if (!box) {
    box = Object.assign(document.createElement('div'), {id: 'toasts', className: 'toasts'});
    document.body.append(box);
  }
  box.querySelector(`[data-job="${id}"]`)?.remove();
  if (!title) return;
  const el = document.createElement('div');
  el.className = `te-toast${done ? ' te-toast--done' : ''}`;
  el.dataset.job = id;
  el.innerHTML = `<div class="te-toast__top"><strong>${title}</strong></div><div class="te-toast__top"><span class="te-small">${text}</span>${done ? '<button class="te-link" type="button">Close</button>' : ''}</div>`;
  el.querySelector('button')?.addEventListener('click', () => {
    el.remove();
    root?.querySelector(`[data-act="se-${id}"]`)?.focus({preventScroll: true});
  });
  box.append(el);
}

// The page behind an open sheet is inert, its live region too, so the sheet carries the words itself.
function tell(id, title, text, done = false) {
  toast(id, title, text, done);
  const note = dialog && dialog.querySelector('#er-note');
  if (note) note.textContent = `${title}. ${text}`;
  else ctx.say(`${title}. ${text}`);
}

function closeDialog() {
  if (dialog) dialog.close();
}

function openDialog(title, body) {
  closeDialog();
  const el = document.createElement('dialog');
  el.className = 'sheet-wrap se-dialog';
  el.setAttribute('aria-labelledby', 'sheet-t');
  el.innerHTML = `<div class="sheet te-sheet"><div class="te-row te-row--between"><h2 class="heading" id="sheet-t">${title}</h2><button class="te-btn te-btn--small" type="button" id="sheet-x" data-act="er-close">Close</button></div>${body}</div>`;
  el.addEventListener('close', () => { el.remove(); if (dialog === el) dialog = null; });
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-act="er-close"]')) el.close(); });
  document.body.append(el);
  dialog = el;
  el.showModal();
  el.querySelector('#sheet-x').focus();
  return el;
}

function askErase(part = 'meals') {
  if (running.erase) return;
  const box = openDialog('Erase your data?', seg('er-part', 'What to erase', PARTS, part)
    + `<p id="er-what">${PART[part].what}</p><p class="te-small te-soft">Meals not sent yet stay on this device until you send or discard them.</p>`
    + `<p class="te-small te-soft">Export first if you want to keep a copy.</p><p class="te-small" id="er-note" role="status"></p>`
    + `<div class="te-row">${btn('Export my data', 'er-export')}${btn(PART[part].go, 'er-next', ' te-btn--danger')}${btn('Keep my data', 'er-close', ' te-btn--primary')}</div>`);
  box.addEventListener('change', e => {
    part = e.target.value;
    box.querySelector('#er-what').textContent = PART[part].what;
    box.querySelector('[data-act="er-next"]').textContent = PART[part].go;
  });
  box.addEventListener('click', e => {
    if (e.target.closest('[data-act="er-export"]')) exportData();
    if (e.target.closest('[data-act="er-next"]')) confirmErase(part);
  });
}

function confirmErase(part) {
  const box = openDialog(PART[part].ask, `<p>${PART[part].what}</p><p class="te-small te-soft">This cannot be undone. The backups are replaced too. ${AI_COPIES}</p>`
    + `<div class="te-row">${btn(PART[part].go, 'er-go', ' te-btn--danger')}${btn('Keep my data', 'er-close', ' te-btn--primary')}</div>`);
  box.addEventListener('click', e => { if (e.target.closest('[data-act="er-go"]')) eraseData(part); });
}

function dropJob(id) {
  toast(id);
  closeDialog();
}

async function exportData() {
  if (running.export) return;
  running.export = true;
  tell('export', 'Building your export', 'Collecting your records and photos.');
  try {
    const res = await ctx.api('/api/nutrition/export', {timeout: DATA_TIMEOUT});
    if (!res.ok) throw new Error('export ' + res.status);
    const url = URL.createObjectURL(await res.blob());
    const link = Object.assign(document.createElement('a'), {href: url, download: `topend-export-${todayIn(zone())}.zip`});
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    tell('export', 'Export ready', 'One zip with every meal and target record and photo.', true);
  } catch (e) {
    if (e instanceof ctx.SignedOut) dropJob('export');
    else tell('export', 'No export', 'TopEnd could not build the file. Try again.', true);
  } finally {
    running.export = false;
  }
}

function erasedText(erased) {
  const parts = Object.entries(erased || {}).filter(([, count]) => count > 0).map(([kind, count]) => `${n(count)} ${(KINDS[kind] || [kind, kind])[count === 1 ? 0 : 1]}`);
  return parts.length ? parts.join(', ').replace(/, ([^,]*)$/, ' and $1') : 'nothing, there were no records';
}

async function eraseData(part) {
  if (running.erase) return;
  running.erase = true;
  closeDialog();
  tell('erase', 'Erasing your data', 'Deleting the records and photos.');
  try {
    const res = await ctx.api(`/api/nutrition/data/${part}?confirm=${part}`, {method: 'DELETE', timeout: DATA_TIMEOUT});
    if (!res.ok) throw new Error('erase ' + res.status);
    const {erased} = await res.json();
    tell('erase', part === 'all' ? 'Everything is erased' : `Your ${part} are erased`, `Erased: ${erasedText(erased)}. A fresh backup without them is replacing the older ones. ${AI_COPIES}`, true);
  } catch (e) {
    if (e instanceof ctx.SignedOut) { dropJob('erase'); return; }
    tell('erase', 'The erase did not finish', 'Some records or backups may remain. Erase again.', true);
  } finally {
    running.erase = false;
  }
  S = fresh();
  ctx.erased(part);
  if (await load() !== false) render({keep: '[data-act="se-erase"]'});
}

// ---------- events ----------
const windows = settings => (settings.fastingWindows || []).map(w => ({startDay: w.startDay, startTime: hhmm(w.startTime), hours: +w.hours}));

const ACTS = {
  'se-weigh': saveWeight,
  'se-more': () => ctx.more(),
  'se-setup': () => location.reload(),
  'se-export': exportData,
  'se-erase': () => askErase(),
  'se-reload': () => { S.failed = false; render(); load().then(drawn => { if (drawn !== false) render(); }); },
  'se-fw-remove': el => {
    const gone = el.dataset.id;
    save(settings => {
      const list = windows(settings), at = list.findIndex(w => JSON.stringify(w) === gone);
      return {fastingWindows: list.filter((w, i) => i !== at)};
    }, '#se-fw-day', {key: `remove ${gone}`});
  },
  'se-fw-add': () => {
    const hours = root.querySelector('#se-fw-hours'), time = root.querySelector('#se-fw-time');
    for (const el of [time, hours]) if (!el.checkValidity()) { el.focus(); ctx.say(el.validationMessage || 'Check this field.'); return; }
    const added = {startDay: S.fw.day, startTime: S.fw.time, hours: +S.fw.hours};
    save(settings => ({fastingWindows: [...windows(settings), added]}), '[data-act="se-fw-add"]', {key: `add ${JSON.stringify(added)}`});
  },
};

function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && ACTS[b.dataset.act] && !b.disabled) ACTS[b.dataset.act](b);
}

const isFactor = el => (el.dataset.in || '') in FACTOR;

function onDraft(e) {
  if (e.type === 'input' && isFactor(e.target)) { S.draft[e.target.id] = e.target.value; return; }
  const el = e.target, b = {'se-weight': 'weight', 'se-wdate': 'date'}[el.dataset.in];
  if (b) { S.body[b] = el.value; return; }
  const k = {'fw-day': 'day', 'fw-time': 'time', 'se-fw-hours': 'hours'}[el.dataset.in];
  if (!k) return;
  S.fw[k] = el.value;
  const out = root.querySelector('#se-fw-covers');
  if (out) out.textContent = coversText({startDay: S.fw.day, startTime: S.fw.time, hours: S.fw.hours});
}

function onChange(e) {
  const el = e.target, id = el.dataset.in || '', value = el.value;
  if (!S.loaded || !id || id === 'se-weight' || id === 'se-wdate' || id.startsWith('fw-') || id.startsWith('se-fw-')) return;
  if (drawing) return;
  const keep = '#' + CSS.escape(el.id);
  if (el.type !== 'radio' && !el.checkValidity()) { ctx.say(el.validationMessage || 'Check this field.'); return; }
  delete S.draft[el.id];
  if (id === 'se-phase') { save(() => ({goalPhase: value}), keep); return; }
  const day = /^se-day-(\d)$/.exec(id);
  if (day) { save(settings => ({week: settings.week.map((type, i) => i === +day[1] ? value : type)}), keep); return; }
  const factor = FACTOR[id];
  if (factor) save(factor.change(+value), keep, {same: () => +factor.shown(S.current) === +value});
}

// A redraw puts a half-typed factor back by script, and the browser fires no change for that value on its own.
function onLeave(e) {
  if (!drawing && isFactor(e.target) && S.draft[e.target.id] != null && e.target.checkValidity()) onChange(e);
}

// ---------- the shell's side ----------
export async function mount(el, shellCtx, {focus = false, state = 'home', opened = false, reload = false} = {}) {
  ctx = shellCtx;
  shellState = state;
  if (root !== el) {
    keepFolds();
    root = el;
    el.addEventListener('focusout', onLeave);
    el.addEventListener('click', onClick);
    el.addEventListener('input', onDraft);
    el.addEventListener('change', onDraft);
    el.addEventListener('change', onChange);
  }
  if (opened) { S.body = {}; S.draft = {}; copy = unasked(); }
  render({focus});
  if (state === 'home' && !copy.asked) askCopy();
  if (state === 'home' && (focus || reload || !S.loaded || S.failed)) {
    const drawn = await load();
    if (drawn !== false) render();
  }
}

export function reset() {
  closeDialog();
  document.getElementById('toasts')?.remove();
  S = fresh();
  copy = unasked();
}
