import {GOALS, seg, radios, numField, todayIn, deviceZone} from './onboarding.js';
import {keyOf} from './log.js';
import * as pending from './pending.js';
import * as garmin from './garmin.js';
import {shift, onDate, and} from './garmin.js';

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
let erases = unread();
// The owner came for the Garmin block, and it is not on screen yet as it stands now.
let toGarmin = false;

function fresh() {
  return {loaded: false, failed: false, noProfile: false, profile: null, current: null, defaults: [], history: [], targets: [], busy: false, queue: [], last: '', saves: 0, draft: {}, folds: {}, fw: {day: 'SUNDAY', time: '20:00', hours: '36'}};
}

function unasked() {
  return {asked: false, late: false, at: null};
}

// list: the erases that still wait, as the service last told; null until it has.
function unread() {
  return {asked: false, list: null, turn: 0};
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const n = x => Math.round(+x || 0).toLocaleString('en-US');
const kg = x => (+x || 0).toFixed(1);
const cap = s => s.charAt(0) + s.slice(1).toLowerCase();
const zone = () => (S.profile && S.profile.zone) || deviceZone();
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

// The weigh-in today's target rests on; the profile holds only the one of the set-up.
function bodyHtml() {
  const {weightKg, weightDate} = S.targets[0] || S.profile;
  return `<section class="blk se-body"><h2 class="heading">Body weight</h2><p class="body">${kg(weightKg)} kg, weighed ${dayWords(weightDate)}.</p><p class="te-small te-soft">Your food targets use the last weigh-in. Change or add one under Goals.</p><div class="te-row">${btn('Open Goals', 'se-goals', ' te-btn--small')}</div></section>`;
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

function sourceHtml(t) {
  const [, label] = DAY_TYPES.find(([type]) => type === String(t.dayType).toLowerCase()) || [];
  if (!label) return '';
  return t.dayTypeSource === 'plan' ? `<span><b>${label} day, from your plan</b></span>` : `<span>${label} day, from Settings</span>`;
}

// A weekday's type counts every week, so the row's choice carries the weekday, not the date.
function targetRow(date, t) {
  const i = (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7, name = `se-day-${i}`;
  return `<article class="se-target"><h3>${onDate(date, {weekday: 'short', day: 'numeric', month: 'short'})}${t && t.fast ? ' <span class="te-tag">Fast</span>' : ''}</h3>`
    + `<div class="te-seg" role="radiogroup" aria-label="Day type, every ${cap(WEEKDAYS[i])}">${radios(name, DAY_TYPES, S.current.week[i])}</div>`
    + (t ? `<span class="te-num">${n(t.kcal)} <small>kcal</small></span><p class="te-macros te-soft">${sourceHtml(t)}<span>Protein <b>${n(t.proteinG)} g</b></span><span>Carbs <b>${n(t.carbsG)} g</b></span><span>Fat <b>${n(t.fatG)} g</b></span></p>` : '') + '</article>';
}

function targetsHtml() {
  const first = S.targets[0], from = first ? first.date : todayIn(zone());
  const rows = Array.from({length: DAYS_AHEAD}, (_, i) => shift(from, i)).map(date => targetRow(date, S.targets.find(t => t.date === date))).join('');
  const basis = first ? `From ${kg(first.weightKg)} kg, weighed ${onDate(first.weightDate)}.` : 'No targets yet.';
  return `<section class="blk blk--rows se-targets" aria-labelledby="st-h"><h2 class="heading" id="st-h">Your next ${DAYS_AHEAD} days${tag('week')}</h2><p class="te-small te-soft">${basis} A day type applies to that weekday every week. Days in a confirmed plan use the plan. On a fast day the target counts only if you eat.</p>${rows}</section>`;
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

const link = (label, act, id, aria) => `<button class="te-link" type="button" data-act="${act}" data-id="${esc(id)}" aria-label="${esc(aria)}">${label}</button>`;
const clock = iso => new Intl.DateTimeFormat('en-GB', {timeZone: zone(), hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(Date.parse(iso));
const due = iso => `${longDay(iso)} at ${clock(iso)}`;
function longDay(iso) {
  const day = at => new Intl.DateTimeFormat('en-CA', {timeZone: zone(), year: 'numeric', month: '2-digit', day: '2-digit'}).format(at);
  return dayWords(day(Date.parse(iso)));
}
function dayWords(date) {
  const year = date.slice(0, 4) === todayIn(zone()).slice(0, 4) ? {} : {year: 'numeric'};
  return onDate(date, {weekday: 'short', day: 'numeric', month: 'short', ...year});
}

function lateHtml() {
  if (!copy.late) return '';
  const last = copy.at ? `The last copy outside the server is from ${longDay(copy.at)}.` : 'No copy has left the server yet.';
  return `<section class="s1-note" aria-labelledby="bc-h"><h2 id="bc-h">The backup copy is late</h2><p class="te-small te-soft">${last} TopEnd keeps trying. Your records on the server are not affected.</p></section>`;
}

// An erase that is still being moved: the title and the text that say so.
const STUCK = {
  erasing: ['The erase is not finished yet', 'TopEnd goes on with it by itself.'],
  undoing: ['The undo is not finished yet', 'TopEnd goes on with it by itself; nothing is lost.'],
  deleting: ['The deletion is not finished yet', 'TopEnd goes on with it by itself.'],
};
const stuckText = e => `${STUCK[e.state][0]}. ${STUCK[e.state][1]}`;

function waitRow(e) {
  const {name} = PART[e.part], on = longDay(e.erasedAt), waits = e.state === 'waiting';
  return `<article class="te-meal"><div class="te-meal__top"><h3>${name}</h3></div><p class="te-small">Erased ${on}. ${waits ? `You can undo it until ${due(e.deleteAt)}. Then it is deleted for good, from the backups too.` : stuckText(e)}</p>`
    + `<div class="te-row">${waits ? link('Undo', 'se-undo', e.id, `Undo erasing: ${name}, ${on}`) + link('Delete now', 'se-now', e.id, `Delete now: ${name}, ${on}`) : ''}</div></article>`;
}

function waitHtml() {
  if (!erases.list || !erases.list.length) return '';
  return `<section class="blk" aria-labelledby="w-h"><div class="te-stack"><h2 class="heading" id="w-h">Erased, can be undone</h2><p class="te-small te-soft">Until the time named here these records are still on the server and in the backups. They are on no screen and not in the export: undo first to export them. A device without a connection can show its last list until it connects or the next day ends.</p></div>${erases.list.map(waitRow).join('')}</section>`;
}

// What the AI provider gets, in the words of the drawing (D4 of step 6).
const LISTS = [
  ['Meals', 'The photo and the text of a meal, when you log one.'],
  ['Plans, only when you ask', 'Goals, habits, weight, sleep and recovery, training, food totals, food targets, day types, fasting windows, plan rules and your confirmed plan.'],
  ['Never', 'Medication, supplements, routines and dependency tracking, and goals or habits measured by them.'],
];

function privacyHtml() {
  return `<section class="blk" aria-labelledby="pd-h"><h2 class="heading" id="pd-h">Your data</h2><h3 class="body-strong">What the AI provider gets</h3><p class="te-small te-soft">Anthropic or OpenAI, whichever TopEnd is set to.</p><dl class="pl-lists">${LISTS.map(([what, text]) => `<div><dt>${what}</dt><dd>${text}</dd></div>`).join('')}</dl>`
    + `<p class="te-small te-soft">Export every record and photo in one zip, your plans and plan rules too, or erase one part or everything. You can undo an erase for seven days. Then the records are deleted for good, from the backups too. Copies already sent to the AI providers are outside TopEnd’s reach.</p>`
    + `<p class="te-small te-soft">The export shows everything in readable form, what you track under Dependency tracking too. Your Garmin key is not in the export. Keep the file safe.</p>`
    + `<div class="te-row">${btn('Export my data', 'se-export')}${btn('Erase my data', 'se-erase', ' te-btn--danger')}</div></section>` + lateHtml() + waitHtml();
}

function screen() {
  if (S.noProfile) return head() + `<section class="s1-note" aria-labelledby="np-h"><h2 id="np-h">No body data or targets.</h2><p class="te-small">Set up TopEnd again to get targets.</p><div class="te-row">${btn('Set up', 'se-setup', ' te-btn--primary te-btn--small')}</div></section>` + privacyHtml();
  if (!S.loaded) return head() + waitingHtml() + (S.failed && shellState === 'home' ? privacyHtml() : '');
  return head() + `<div class="se-grid">${bodyHtml()}${phaseHtml()}${targetsHtml()}<section class="te-folds" aria-label="Set once">${fastingHtml()}${factorsHtml()}${historyHtml()}</section><div class="se-data lg-side">${garmin.html()}${privacyHtml()}</div></div>`;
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
// The Garmin key goes from field to field: it is kept nowhere else.
function render({focus = false, keep = '', key = garmin.keyIn(root)} = {}) {
  if (!root || !root.isConnected) return;
  const was = keyOf(document.activeElement, root);
  keepFolds();
  redraw(() => { root.innerHTML = screen(); });
  garmin.putKey(root, key);
  for (const [id, value] of Object.entries(S.draft)) { const el = root.querySelector('#' + CSS.escape(id)); if (el) el.value = value; }
  const target = !focus && ((was && root.querySelector(was)) || (keep && root.querySelector(keep)));
  if (target) target.focus({preventScroll: true});
  else if (focus) root.querySelector('#s1-h').focus({preventScroll: true});
}

// The heading goes on from the screen's own, unless the owner is somewhere else by then. The note above it stays in view.
function leadToGarmin() {
  const heading = toGarmin && root.querySelector('#ga-h'), on = document.activeElement;
  if (!heading) return;
  if (garmin.known()) toGarmin = false;
  if (on !== document.body && on !== heading && on !== root.querySelector('#s1-h')) { toGarmin = false; return; }
  heading.focus({preventScroll: true});
  heading.scrollIntoView({block: 'center'});
}

// ---------- the calls ----------
const put = (path, body) => ctx.api(path, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
async function read(path) {
  const res = await ctx.api(path);
  if (!res.ok) throw Object.assign(new Error(path + ' ' + res.status), {status: res.status});
  return res.json();
}

async function readTargets() {
  const s = S, from = todayIn(zone());
  const [targets, history] = await Promise.all([read(`/api/nutrition/targets?from=${from}&to=${shift(from, DAYS_AHEAD - 1)}`), read('/api/nutrition/settings/history')]);
  if (S !== s) return;
  S.targets = Array.isArray(targets) ? targets : [];
  S.history = Array.isArray(history) ? history : [];
}

async function load() {
  const s = S, saves = S.saves;
  try {
    const [profile, settings] = await Promise.all([read('/api/nutrition/profile'), read('/api/nutrition/settings')]);
    if (S !== s || S.busy || S.saves !== saves) return false;
    S.profile = profile;
    S.current = settings.current;
    S.defaults = settings.defaults || [];
    await readTargets();
    if (S !== s) return false;
    S.loaded = true;
    S.failed = false;
    S.noProfile = false;
  } catch (e) {
    if (S !== s || e instanceof ctx.SignedOut) return false;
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

// Answers the erases that still wait, or null when they can't be told.
async function readErases() {
  const own = erases, turn = ++own.turn;
  own.asked = true;
  let list = null;
  try {
    list = await read('/api/data/erases');
  } catch (e) {
    if (e instanceof ctx.SignedOut) throw e;
  }
  if (erases !== own) throw new ctx.SignedOut();
  if (!Array.isArray(list)) return null;
  list = list.filter(e => PART[e.part] && (e.state === 'waiting' || STUCK[e.state]));
  if (turn === own.turn) { own.list = list; drawWaiting(); }
  return list;
}

// Drawn in its place, not by a redraw, like the notice above.
function drawWaiting() {
  const data = root && root.isConnected && root.querySelector('section[aria-labelledby="pd-h"]');
  if (!data) return;
  const old = root.querySelector('section[aria-labelledby="w-h"]'), key = keyOf(document.activeElement, old);
  old?.remove();
  (root.querySelector('section[aria-labelledby="bc-h"]') || data).insertAdjacentHTML('afterend', waitHtml());
  if (key) (root.querySelector(key) || root.querySelector('#s1-h')).focus({preventScroll: true});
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

// ---------- privacy: export and erase ----------
const AI_COPIES = 'Copies already sent to the AI providers, Anthropic or OpenAI, are outside TopEnd’s reach.';
const DATA_TIMEOUT = 60000;
const MEALS_GO = 'every meal with its earlier versions, every AI proposal and every meal photo';
const TARGETS_GO = 'your body data, every weigh-in and every settings version';
const CARE_GO = 'every plan and routine with its earlier versions, and every mark and logged use';
const SLEEP_GO = 'every night with its recovery measures and every activity from your watch';
const GOALS_GO = 'every goal and habit with its earlier versions, the numbers you logged, your ticks and the sessions you added';
const PLANS_GO = 'every plan and every request for one, with its earlier versions, and all your plan rules';
const PART = {
  meals: {name: 'Meals', ask: 'Erase your meals?', go: 'Erase meals', gone: MEALS_GO, stay: 'Your targets, medication, care, sleep, training and plans stay.'},
  targets: {name: 'Targets', ask: 'Erase your targets?', go: 'Erase targets', gone: TARGETS_GO, stay: 'Your meals, medication, care, sleep, training, goals, habits, dependency tracking and plans stay. TopEnd asks for your body data and your weight again before it opens, and syncs with Garmin only after that.'},
  care: {name: 'Medication and care', ask: 'Erase medication and care?', go: 'Erase medication and care', gone: CARE_GO, stay: 'Your meals, targets, sleep, training, and week and day plans stay.'},
  sleep: {name: 'Sleep and training', ask: 'Erase sleep and training?', go: 'Erase sleep and training', gone: SLEEP_GO, stay: 'The sync stops until you start it again. Past calorie targets use the planned training again. Garmin keeps its own copy. Your meals, targets, medication, care and plans stay.'},
  goals: {name: 'Goals and habits', ask: 'Erase your goals and habits?', go: 'Erase goals and habits', gone: GOALS_GO, stay: 'Your meals, targets, medication, care, sleep and training stay. Your weigh-ins belong to your targets and stay too. Your plans stay, and say that the goal or habit is no longer there.'},
  dependency: {name: 'Dependency tracking', ask: 'Erase dependency tracking?', go: 'Erase dependency tracking', gone: 'everything you track there, with every use you logged', stay: 'Your meals, targets, medication, care, sleep, training and plans stay. Your goals and habits stay too.'},
  plans: {name: 'Plans and rules', ask: 'Erase your plans and rules?', go: 'Erase plans and rules', gone: PLANS_GO, stay: 'Your meals, targets, medication, care, sleep, training, goals, habits and dependency tracking stay. Every day gets the food target of its day type in Settings again, days that are over too, until you undo the erase.'},
  all: {name: 'Everything', ask: 'Erase all your data?', go: 'Erase everything', gone: 'every meal, AI proposal and meal photo, your body data, weigh-ins and settings, every plan, routine and mark, every night and activity, every goal and habit, every week and day plan with your plan rules, and everything under Dependency tracking', stay: 'The sync stops, and your Garmin key is deleted at once: an undo does not bring it back. Encrypted backups keep the key, normally for seven days. Garmin keeps its own copy of your data.'},
};
const PARTS = Object.entries(PART).map(([part, {name}]) => [part, name]);
const SEVEN_DAYS = 7 * 86400000;
const whatGoes = part => `This erases ${PART[part].gone}.`;
const withCare = part => part === 'care' || part === 'all';
const outside = part => part === 'meals' || part === 'all' ? AI_COPIES : '';
const DISCARDED = 'Entries of this kind that are not sent yet are discarded on this device.', MEAL_STAYS = 'A meal not sent yet stays on this device until you send or discard it.';
const UNSENT = {
  targets: DISCARDED,
  goals: DISCARDED,
  dependency: DISCARDED,
  care: `Marks not sent yet are deleted from this device at once, and an undo does not bring them back. ${MEAL_STAYS}`,
  all: `${DISCARDED} An undo does not bring them back. ${MEAL_STAYS}`,
};
const unsentText = part => UNSENT[part] || 'What is not sent yet stays on this device until you send or discard it.';
const KINDS = {meals: ['meal', 'meals'], mealVersions: ['meal version', 'meal versions'], proposals: ['AI proposal', 'AI proposals'], photos: ['photo', 'photos'], profile: ['body data version', 'body data versions'], settings: ['settings version', 'settings versions'], weighIns: ['weigh-in', 'weigh-ins'],
  planVersions: ['plan version', 'plan versions'], careMarks: ['mark', 'marks'], careUses: ['logged use', 'logged uses'],
  watchDays: ['day', 'days'], activities: ['activity', 'activities'],
  goalVersions: ['goal version', 'goal versions'], goalNumbers: ['typed number', 'typed numbers'], goalOrders: ['saved order', 'saved orders'], habitVersions: ['habit version', 'habit versions'], habitTicks: ['tick', 'ticks'], habitSessions: ['added session', 'added sessions'],
  trackVersions: ['track version', 'track versions'], trackUses: ['private entry', 'private entries'],
  planRules: ['rule version', 'rule versions'], planRuleOrder: ['saved order', 'saved orders'], planRequests: ['plan request', 'plan requests'], trainingPlanVersions: ['week or day plan version', 'week and day plan versions']};
const running = {export: false, erase: false};
let dialog = null;

// The page behind an open sheet is inert, its live region too, so the sheet carries the words itself.
function tell(id, title, text, done = false, from = `[data-act="se-${id}"]`) {
  ctx.toast(id, title, text, done, from);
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
  el.innerHTML = `<div class="sheet te-sheet"><div class="te-row te-row--between te-row--nowrap"><h2 class="heading" id="sheet-t">${title}</h2><button class="te-btn te-btn--small" type="button" id="sheet-x" data-act="er-close">Close</button></div>${body}</div>`;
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
  const box = openDialog('Erase your data?', `<div class="te-field"><span class="te-legend" id="er-part-l">What to erase</span><div class="ca-seg" role="radiogroup" aria-labelledby="er-part-l">${radios('er-part', PARTS, part)}</div></div>`
    + `<p id="er-what">${whatGoes(part)}</p><p class="te-small te-soft" id="er-stay">${PART[part].stay}</p><p class="te-small te-soft" id="er-unsent">${unsentText(part)}</p>`
    + `<p class="te-small te-soft">Export first if you want to keep a copy. <span id="er-note" role="status"></span></p>`
    + `<div class="te-row">${btn('Export my data', 'er-export')}${btn(PART[part].go, 'er-next', ' te-btn--danger')}${btn('Keep my data', 'er-close', ' te-btn--primary')}</div>`);
  box.addEventListener('change', e => {
    part = e.target.value;
    box.querySelector('#er-what').textContent = whatGoes(part);
    box.querySelector('#er-stay').textContent = PART[part].stay;
    box.querySelector('#er-unsent').textContent = unsentText(part);
    box.querySelector('[data-act="er-next"]').textContent = PART[part].go;
  });
  box.addEventListener('click', e => {
    if (e.target.closest('[data-act="er-export"]')) exportData();
    if (e.target.closest('[data-act="er-next"]')) confirmErase(part);
  });
}

function confirmErase(part) {
  const box = openDialog(PART[part].ask, `<p>${whatGoes(part)}</p><p class="te-small te-soft">${PART[part].stay}</p><p>You can undo it until ${due(new Date(Date.now() + SEVEN_DAYS).toISOString())}. Then the records are deleted for good, from the backups too.</p>${outside(part) ? `<p class="te-small te-soft">${outside(part)}</p>` : ''}`
    + `<div class="te-row">${btn(PART[part].go, 'er-go', ' te-btn--danger')}${btn('Keep my data', 'er-close', ' te-btn--primary')}</div>`);
  box.addEventListener('click', e => { if (e.target.closest('[data-act="er-go"]')) eraseData(part); });
}

garmin.use({get ctx() { return ctx; }, get root() { return root; }, get state() { return shellState; }, open: openDialog, shut: closeDialog, tell, drawn: leadToGarmin});

function dropJob(id) {
  ctx.toast(id);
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
    tell('export', 'Export ready', 'One zip with every record and photo, medication and care included.', true);
  } catch (e) {
    if (e instanceof ctx.SignedOut) dropJob('export');
    else tell('export', 'No export', 'TopEnd could not build the file. Try again.', true);
  } finally {
    running.export = false;
  }
}

// An erase, an undo and a deletion run one at a time; a sign-in that ended drops the message.
async function moving(work) {
  if (running.erase) return;
  running.erase = true;
  try {
    await work();
  } catch (e) {
    if (!(e instanceof ctx.SignedOut)) throw e;
    dropJob('erase');
  } finally {
    running.erase = false;
  }
}

// The answer's status, 0 without one, and its body.
async function ask(path, method) {
  try {
    const res = await ctx.api(path, {method, timeout: DATA_TIMEOUT});
    return {status: res.status, body: res.ok ? await res.json().catch(() => null) : null};
  } catch (e) {
    if (e instanceof ctx.SignedOut) throw e;
    return {status: 0, body: null};
  }
}

// How many plans and routines the owner has: the erase itself counts only their versions.
async function countPlans() {
  try {
    return (await read('/api/care/plans')).plans.length;
  } catch (e) {
    if (e instanceof ctx.SignedOut) throw e;
    return 0;
  }
}

function erasedText(erased, plans) {
  const parts = Object.entries(erased || {}).filter(([, count]) => count > 0).flatMap(([kind, count]) => {
    if (kind === 'planVersions' && plans) return [`${n(plans)} ${plans === 1 ? 'plan or routine' : 'plans and routines'}`, `${n(count)} ${count === 1 ? 'version' : 'versions'}`];
    return `${n(count)} ${(KINDS[kind] || [kind, kind])[count === 1 ? 0 : 1]}`;
  });
  return parts.length ? and(parts) : 'nothing, there were no records';
}

const eraseData = part => moving(async () => {
  closeDialog();
  tell('erase', 'Erasing your data', 'Taking the records off every screen.');
  const [before, plans] = await Promise.all([readErases(), withCare(part) ? countPlans() : 0]);
  const {status, body} = await ask(`/api/nutrition/data/${part}?confirm=${part}`, 'DELETE');
  const after = status === 200 ? null : await readErases();
  const made = status === 200 ? {...body, state: 'waiting'} : after && after.find(e => body ? e.id === body.id : before && e.part === part && !before.some(old => old.id === e.id));
  const told = status === 200 || status === 202 || made || (before && after);
  if (status === 200 || status === 202 || made) await pending.dropPart(part);
  if (!told || status === 200 || status === 202 || made) await pending.dropList(part);
  if (made && made.state === 'waiting') {
    const until = made.deleteAt ? `You can undo it until ${due(made.deleteAt)}, in Settings under Your data.` : '';
    tell('erase', part === 'all' ? 'Everything is erased' : `${PART[part].name} erased`, [status === 200 && body ? `Erased: ${erasedText(body.erased, plans)}.` : '', until, outside(part)].filter(Boolean).join(' '), true);
  } else if (made || status === 202) tell('erase', ...STUCK[made ? made.state : 'erasing'], true);
  else tell('erase', 'The erase did not finish', told ? 'Nothing is erased. Erase again.' : 'TopEnd can’t tell yet what is erased. Settings shows it under Your data when the server answers.', true);
  ctx.erased(part);
  if (status === 200) await readErases();
});

// Sends an undo or a deletion, then reads the list again. Both may be repeated, so one that has left the list without a clear answer is asked once more.
const CLEAR = [200, 202, 404, 409, 410];
async function settle(erase, path, method) {
  let {status} = await ask(path, method);
  const list = await readErases(), now = list && list.find(e => e.id === erase.id);
  if (list && !now && !CLEAR.includes(status)) ({status} = await ask(path, method));
  return {status, list, now, done: status === 200 || (status === 202 && !!list && !now)};
}

const erasePath = erase => `/api/data/erases/${encodeURIComponent(erase.id)}`;
const UNKNOWN = 'TopEnd no longer knows this erase.';
const NO_ANSWER = ['TopEnd can’t reach its server', 'Settings shows under Your data what is erased when it answers again.'];

async function undo(erase) {
  closeDialog();
  tell('erase', 'Undoing the erase', 'Bringing the records back.');
  const {status, list, now, done} = await settle(erase, `${erasePath(erase)}/undo`, 'POST');
  if (done) {
    const still = (list || erases.list || []).filter(e => e.id !== erase.id).map(e => PART[e.part].name.toLowerCase());
    ctx.undone(erase.part);
    const back = await garmin.undoneText(erase.part) || `${PART[erase.part].name} ${['all', 'dependency'].includes(erase.part) ? 'is' : 'are'} back.`;
    tell('erase', 'Undone', `${back}${still.length ? ` Still erased: ${and([...new Set(still)])}.` : ''}`, true);
  } else if (now && now.state === 'waiting') tell('erase', 'Not undone', 'The records are still erased. Try again.', true);
  else if (now || status === 202) tell('erase', ...STUCK[now ? now.state : 'undoing'], true);
  else if (status === 404) tell('erase', 'Not undone', UNKNOWN, true);
  else if (status === 409 || status === 410) tell('erase', 'Not undone', 'These records were deleted for good meanwhile.', true);
  else tell('erase', ...NO_ANSWER, true);
}

const deleteNow = erase => moving(async () => {
  closeDialog();
  tell('erase', 'Deleting for good', 'Deleting the erased records.');
  const {status, now, done} = await settle(erase, `${erasePath(erase)}?confirm=${encodeURIComponent(erase.id)}`, 'DELETE');
  if (done) tell('erase', 'Deleted for good', 'A fresh backup without these records is replacing the older ones.', true);
  else if (now && now.state === 'waiting') tell('erase', 'Not deleted', 'The records can still be undone. Try again.', true);
  else if (now || status === 202) tell('erase', ...STUCK[now ? now.state : 'deleting'], true);
  else if (status === 404) tell('erase', 'Not deleted', UNKNOWN, true);
  else if (status === 409) {
    ctx.undone(erase.part);
    tell('erase', 'Not deleted', 'This erase was undone meanwhile. Its records are back.', true);
  } else tell('erase', ...NO_ANSWER, true);
});

const daysText = days => `Since the erase TopEnd has fetched ${n(days)} ${days === 1 ? 'day' : 'days'} from Garmin again. For ${days === 1 ? 'that day' : 'those days'} the newer record stays.`;

function addedText({plans = [], bodyData = false, meals = 0, days = 0, goals = [], habits = [], privateEntries = 0, rulesAndPlans = 0}) {
  const own = [...goals, ...habits], what = [goals.length && 'goals', habits.length && 'habits'].filter(Boolean).join(' and ');
  return [
    bodyData ? 'Your newer body data keeps counting for your targets. The earlier values come back in the history.' : '',
    plans.length ? `The erased plans come back beside ${and(plans.map(esc))}. If one of them is the same medication or supplement, Today lists it twice: stop or remove one.` : '',
    own.length ? `The erased ${what} come back beside ${and(own.map(esc))}. If one of them is the same, Goals lists it twice: end or remove one.` : '',
    meals ? `${n(meals)} ${meals === 1 ? 'meal was' : 'meals were'} logged since, and ${meals === 1 ? 'it stays' : 'they stay'}.` : '',
    privateEntries ? `${n(privateEntries)} private ${privateEntries === 1 ? 'entry was' : 'entries were'} added since, and ${privateEntries === 1 ? 'it stays' : 'they stay'}.` : '',
    rulesAndPlans ? `${n(rulesAndPlans)} ${rulesAndPlans === 1 ? 'rule or plan was' : 'rules or plans were'} added since, and ${rulesAndPlans === 1 ? 'it stays' : 'they stay'}.` : '',
    days ? daysText(days) : '',
  ].filter(Boolean);
}

// Answers whether to undo, once the sheet is closed.
function askUndo(erase, texts) {
  const [title, body, leave] = erase.part === 'sleep'
    ? ['Undo erasing sleep and training?', `<p>Your nights and activities come back.</p>${texts.map(text => `<p class="te-small te-soft">${text}</p>`).join('')}`, 'Not now']
    : ['Undo the erase?', `<p>You added something since you erased ${longDay(erase.erasedAt)}. It stays.</p>${texts.map(text => `<p>${text}</p>`).join('')}`, 'Leave it erased'];
  const box = openDialog(title, `${body}<div class="te-row">${btn('Undo the erase', 'er-undo', ' te-btn--primary')}${btn(leave, 'er-close')}</div>`);
  return new Promise(ok => {
    let yes = false;
    box.addEventListener('click', e => { if (e.target.closest('[data-act="er-undo"]')) { yes = true; box.close(); } });
    box.addEventListener('close', () => ok(yes));
  });
}

// The list is read first: what was added since may have changed after it was drawn.
export const undoErase = id => moving(async () => {
  const drawn = (erases.list || []).find(e => e.id === id), list = await readErases(), now = list && list.find(e => e.id === id);
  if (!list) { tell('erase', 'Not undone', 'TopEnd can’t reach its server. Try again.', true); return; }
  if (now && now.state !== 'waiting') { tell('erase', ...STUCK[now.state], true); return; }
  const texts = now ? addedText(now.added || {}) : [];
  if (texts.length && !(await askUndo(now, texts))) return;
  if (now || drawn) await undo(now || drawn);
});

function askDelete(id) {
  const erase = (erases.list || []).find(e => e.id === id);
  if (!erase || running.erase) return;
  const box = openDialog('Delete for good?', `<p>This deletes ${PART[erase.part].gone}, as erased on ${longDay(erase.erasedAt)}.</p><p class="te-small te-soft">This cannot be undone. The backups are replaced too.</p>`
    + `<div class="te-row">${btn('Delete for good', 'er-now', ' te-btn--danger')}${btn('Keep the seven days', 'er-close', ' te-btn--primary')}</div>`);
  box.addEventListener('click', e => { if (e.target.closest('[data-act="er-now"]')) deleteNow(erase); });
}

// For the set-up: the erases that took the body data, as the message above it says them.
export async function bodyErases(shellCtx) {
  ctx = shellCtx;
  if (!running.erase) await readErases();
  return (erases.list || []).filter(e => e.part === 'targets' || e.part === 'all').map(e => {
    const all = e.part === 'all', waits = e.state === 'waiting';
    return {id: e.id, waits, title: `You erased ${all ? 'everything' : 'your targets'} on ${longDay(e.erasedAt)}`,
      text: waits ? `You can undo it until ${due(e.deleteAt)}. Then ${all ? 'it is' : 'they are'} deleted for good, from the backups too.` : stuckText(e)};
  });
}

// ---------- events ----------
const windows = settings => (settings.fastingWindows || []).map(w => ({startDay: w.startDay, startTime: hhmm(w.startTime), hours: +w.hours}));

const ACTS = {
  ...garmin.ACTS,
  'se-goals': () => ctx.go('goals'),
  'se-more': () => ctx.go('more'),
  'se-setup': () => location.reload(),
  'se-export': exportData,
  'se-erase': () => askErase(),
  'se-undo': el => undoErase(el.dataset.id),
  'se-now': el => askDelete(el.dataset.id),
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
  const el = e.target, k = {'fw-day': 'day', 'fw-time': 'time', 'se-fw-hours': 'hours'}[el.dataset.in];
  if (!k) return;
  S.fw[k] = el.value;
  const out = root.querySelector('#se-fw-covers');
  if (out) out.textContent = coversText({startDay: S.fw.day, startTime: S.fw.time, hours: S.fw.hours});
}

function onChange(e) {
  const el = e.target, id = el.dataset.in || '', value = el.value;
  if (!S.loaded || !id || id.startsWith('fw-') || id.startsWith('se-fw-')) return;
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
export async function mount(el, shellCtx, {focus = false, state = 'home', opened = false, reload = false, arg = null} = {}) {
  ctx = shellCtx;
  shellState = state;
  const key = opened ? '' : garmin.keyIn(root);
  if (root !== el) {
    keepFolds();
    root = el;
    el.addEventListener('focusout', onLeave);
    el.addEventListener('click', onClick);
    el.addEventListener('input', onDraft);
    el.addEventListener('change', onDraft);
    el.addEventListener('change', onChange);
    el.addEventListener('submit', garmin.onSubmit);
    el.addEventListener('input', garmin.onInput);
  }
  if (opened) { S.draft = {}; copy = unasked(); erases.asked = false; toGarmin = arg === 'garmin'; }
  garmin.mount({opened, reload});
  render({focus, key});
  // After the shell has put the focus on the screen's heading.
  if (toGarmin) Promise.resolve().then(leadToGarmin);
  if (state === 'home' && !copy.asked) askCopy();
  if (state === 'home' && (reload || !erases.asked)) readErases().catch(() => {});
  if (state === 'home' && (focus || reload || !S.loaded || S.failed)) {
    const drawn = await load();
    if (drawn !== false) { render(); leadToGarmin(); }
  }
}

export function reset() {
  closeDialog();
  garmin.reset();
  S = fresh();
  copy = unasked();
  erases = unread();
  toGarmin = false;
}

// After an erase or an undo: nothing read before it may show again.
export async function forget() {
  S = fresh();
  garmin.forget();
  if (!root || !root.isConnected) return;
  if (await load() !== false) render({keep: '[data-act="se-erase"]'});
}
