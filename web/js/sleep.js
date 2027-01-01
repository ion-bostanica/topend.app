import * as garmin from './garmin.js';
import * as week from './week.js';
import {toWall, fromWall, deviceZone, level, band, counted, applyVars, keyOf, esc, n, btn, plural} from './log.js';

const WEEK = 7;
// The line in the week, and what a full bar means.
const NIGHT = 480;
const NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_TYPE = {hard: 'Hard day', easy: 'Easy day', rest: 'Rest day'};
// Garmin's own words, and what the screen says for them (KTD7).
const KIND = {walking: 'Walk', running: 'Run', strength_training: 'Strength', backcountry_skiing_snowboarding: 'Backcountry skiing and snowboarding'};
const EFFECT = {RECOVERY: 'Recovery', AEROBIC_BASE: 'Aerobic base', TEMPO: 'Tempo', LACTATE_THRESHOLD: 'Threshold', VO2MAX: 'VO2 max', ANAEROBIC_CAPACITY: 'Anaerobic capacity', SPEED: 'Speed'};
const HRV = {BALANCED: 'Balanced', UNBALANCED: 'Unbalanced', LOW: 'Low', POOR: 'Poor'};
const LATE = 'sl-older';
const STATE = '/api/wearable/garmin';
const ASK_TIMEOUT = 60000;
const POLL = 2000;

let ctx = null;
let root = null;
let shellState = 'home';
let S = fresh();
let dayTimer = 0;
let pollTimer = 0;

// Only in memory (KTD9). sel: the day the owner chose, '' for today. today: the day the week was read on.
// asked: the older day being read. picked: what stands in the field for an older day, null until the owner touches it.
// G: how the sync stands, null without a profile (noZone). undoUntil: the last day an erase can be undone, '' without one.
// wait: the sync or the day the owner asked for, until it has ended. behind: the days are older than what G says.
function fresh() {
  return {G: null, noZone: false, undoUntil: '', wait: null, behind: false, loaded: false, failed: false, today: '', sel: '', days: {}, targets: {}, asked: '', picked: null, turn: 0};
}

// ---------- days, times and words, in the owner's zone (R10) ----------
const tz = () => S.G?.zone || deviceZone();
const today = () => toWall(Date.now(), tz()).slice(0, 10);
const hhmm = iso => toWall(Date.parse(iso), tz()).slice(11);
const utc = date => new Date(date + 'T00:00:00Z');
const shift = (date, k) => new Date(utc(date).getTime() + k * 86400000).toISOString().slice(0, 10);
const day = (date, year = date.slice(0, 4) !== today().slice(0, 4)) => `${utc(date).getUTCDate()} ${MONTHS[utc(date).getUTCMonth()]}${year ? ' ' + date.slice(0, 4) : ''}`;
const weekday = date => NAMES[(utc(date).getUTCDay() + 6) % 7];
const longDay = date => `${weekday(date)} ${day(date)}`;
const hm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const words = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
const known = x => x !== null && x !== undefined;
const asleep = g => (g.deepMin || 0) + (g.lightMin || 0) + (g.remMin || 0);
const weekStart = () => shift(S.today, 1 - WEEK);
const shown = () => S.sel || S.today;
const typeOf = date => DAY_TYPE[String(S.targets[date]?.dayType).toLowerCase()] || '';

export function kindOf(kind) {
  const text = KIND[kind] || String(kind || 'activity').replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ---------- the screen ----------
const small = text => `<p class="te-small te-soft">${text}</p>`;
const head = (sub = '') => `<header class="top"><h1 class="title" id="s1-h" tabindex="-1">Body</h1>${sub}</header>${S.noZone ? '' : week.block()}`;
const SKEL = '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--ring"></div><div class="s1-skel s1-skel--band"></div></div></section>';

function weekHtml() {
  const bars = Array.from({length: WEEK}, (_, i) => shift(weekStart(), i)).map(date => {
    const {night, activities} = S.days[date], m = night ? asleep(night) : 0, k = activities.length;
    return `<button class="te-day${night ? '' : ' sl-none'}" type="button" data-act="sl-day" data-id="${date}" aria-pressed="${date === shown()}" data-v="--lv:${(m / NIGHT).toFixed(3)}" data-sum="${night ? hm(m) : 'No night'}" aria-label="${longDay(date)}: ${night ? `${words(m)} asleep` : 'no night'}, ${k ? plural(k, 'activity', 'activities') : 'no activity'}"><span>${weekday(date)}</span></button>`;
  }).join('');
  return `<section class="nu-week sl-week" aria-labelledby="we-h"><div class="sl-weektop"><h2 class="heading" id="we-h">Last 7 nights</h2><span>8 hours</span></div><div class="te-week" role="group" aria-label="Hours asleep, last 7 nights. The line is 8 hours.">${bars}</div></section>`;
}

// ---------- how the sync stands ----------
const note = (id, title, text, buttons = '') => `<section class="s1-note" aria-labelledby="${id}"><h2 id="${id}">${title}</h2>${text ? small(text) : ''}${buttons ? `<div class="te-row">${buttons}</div>` : ''}</section>`;
const toSettings = (label, cls = ' te-btn--primary te-btn--small') => btn(label, 'sl-settings', cls);
const busy = () => !!S.wait || garmin.syncing(S.G);
const fetching = date => S.G.fetching.includes(date) || (S.wait?.kind === 'day' && S.wait.date === date);
const lastSync = (words = 'The last sync that worked was') => S.G.lastSyncAt ? `${words} ${garmin.when(S.G.lastSyncAt, S.G)}. ` : '';

function troubleHtml() {
  const {G} = S, stays = 'What is saved stays below.', hour = 'TopEnd tries again in an hour.';
  const again = () => btn(busy() ? 'Trying again' : 'Try again', 'sl-sync', ' te-btn--primary te-btn--small', busy() ? ' aria-disabled="true"' : '');
  if (!G.connected) return note('tr-n', 'Garmin is not connected', `Nothing new arrives. ${lastSync('The last sync was')}${stays}`, toSettings('Connect Garmin'));
  if (G.stoppedBy) return note('tr-n', 'The sync is stopped', `${G.stoppedBy === 'restore' ? 'It stopped, since a backup was restored.' : 'It stopped with the erase, and an undo does not start it.'} ${lastSync('The last sync was')}${stays}`, toSettings('Start again in Settings'));
  switch (G.trouble) {
    case 'refused': return note('tr-n', garmin.REFUSED_KEY[0], `${garmin.REFUSED_KEY[1]} ${lastSync()}${stays}`, toSettings('Enter a new key'));
    case 'unreachable': return note('tr-n', 'Garmin could not be reached', `${lastSync()}${hour} ${stays}`, again());
    case 'limited': return note('tr-n', 'Garmin asks TopEnd to wait', `Too many requests in a short time. TopEnd goes on ${garmin.goesOn(G)}. ${stays}`);
    case 'part': return note('tr-n', 'Not everything arrived', G.missing.join() === 'activities' && G.lastSyncAt ? `Sleep is up to date. Activities could not be read: they are as of ${garmin.when(G.lastSyncAt, G)}. ${hour}` : `${garmin.missing(G)} could not be read. ${lastSync()}${hour}`, again());
    default: return '';
  }
}

function notesHtml() {
  const {G} = S, end = garmin.keyEnd(G, 'in Garmin Connect', 'in Settings');
  return troubleHtml() + (end ? note('ke-n', ...end, toSettings('Enter a new key')) : '')
    + (G.reachedDay && G.trouble !== 'refused' ? note('fi-n', 'Fetching your earlier days', `Back to ${day(G.reachedDay, true)} so far, on the way to ${day(G.firstDay, true)}. You can close TopEnd: it goes on by itself.`) : '');
}

const canFetch = date => garmin.canSync(S.G) && date >= S.G.firstDay;

function syncLine(date, x, now) {
  const {G} = S, link = (label, act, off) => `<button class="te-link" type="button" data-act="${act}"${off ? ' aria-disabled="true"' : ''}>${label}</button>`;
  const text = !now ? (x.savedAt ? `Fetched ${garmin.when(x.savedAt, G)}` : 'Not fetched yet') : `Last sync ${G.lastSyncAt ? garmin.when(G.lastSyncAt, G) : 'none yet'}`;
  const act = now ? (garmin.canSync(G) && !G.trouble ? link(busy() ? 'Syncing with Garmin' : 'Sync now', 'sl-sync', busy()) : '')
    : canFetch(date) ? link(fetching(date) ? 'Fetching this day again' : 'Fetch this day again', 'sl-again', busy() || fetching(date)) : '';
  return `<div class="sl-sync te-small"><span class="te-soft">${text}</span>${act}</div>`;
}

const emptyHtml = (figure, title, text, button) => head() + `<div class="te-empty"><b class="te-fig" aria-hidden="true">${figure}</b><h2>${title}</h2><p>${text}</p><div class="te-row">${toSettings(button, ' te-btn--primary')}</div></div>`;

function erasedHtml(on) {
  return emptyHtml(0, 'Sleep and training are erased', `${on ? 'The sync is stopped' : 'The sync is stopped and the Garmin key is deleted'}, so nothing comes back by itself. You can ${S.undoUntil ? `undo the erase until ${longDay(S.undoUntil)}, or ` : ''}${on ? 'start again from a day you pick' : 'connect Garmin again'}.`, 'Open Settings');
}

// What stands in place of the days: '' while there are days to show.
const instead = G => garmin.erased(G) ? 'erased' : !G.connected && !G.lastSyncAt && !G.hasRecords ? 'none' : '';

function insteadHtml() {
  if (S.noZone) return S.undoUntil ? erasedHtml(false) : head() + note('np-n', 'No body data or targets.', '', btn('Set up', 'sl-setup', ' te-btn--primary te-btn--small'));
  if (instead(S.G) === 'erased') return erasedHtml(S.G.connected);
  return emptyHtml(0, 'Nothing from your watch yet', 'Connect Garmin once. TopEnd then fetches your nights and activities every morning.', 'Connect Garmin');
}

function noNight(date, wait, now) {
  if (!wait) return 'Garmin has no sleep for this night. The watch was probably off.';
  if (!garmin.canSync(S.G) || S.G.trouble === 'unreachable') return 'It comes with the next sync that works.';
  if (!canFetch(date)) return '';
  return `Open Garmin Connect on your phone near the watch, then press ${!now ? 'Fetch this day again' : S.G.trouble === 'part' ? 'Try again' : 'Sync now'}.`;
}

function nightHtml(date, x, now) {
  const g = x.night, wrap = html => `<section class="sl-night" aria-labelledby="ni-h"><h2 class="heading" id="ni-h">${now ? 'Last night' : `The night to ${longDay(date)}`}</h2>${html}</section>`;
  if (!g) {
    const wait = now || !x.complete, hint = noNight(date, wait, now);
    return wrap(`<div class="te-empty"><b class="te-fig" aria-hidden="true">–</b><h3>${wait ? 'No night from your watch yet' : 'No night recorded'}</h3>${hint ? `<p>${hint}</p>` : ''}</div>`);
  }
  // The time that passed, so a night in which the clock changed has its real length.
  const m = asleep(g), all = Math.max(1, m, Math.round((Date.parse(g.end) - Date.parse(g.start)) / 60000)), parts = [['Deep', g.deepMin], ['Light', g.lightMin], ['REM', g.remMin]].filter(([, v]) => known(v));
  const lost = g.unmeasuredMin > 0 ? small(`The watch could not measure ${g.unmeasuredMin} min of this night.`) : '';
  const nap = x.napMin ? small(`And a nap of ${words(x.napMin)} in the day. It is not in the figure above.`) : '';
  return wrap(level('night', {h: 500, lv: m / all, top: [`Night ${hhmm(g.start)} to ${hhmm(g.end)}`, words(all)], fig: hm(m), cap: `hours asleep${known(g.awakeMin) ? `, ${g.awakeMin} min awake` : ''}`, layers: parts.map(([name, v]) => ({w: v, name, num: hm(v)})),
    label: `Asleep ${words(m)} of a night of ${words(all)}: ${[...parts, ...(known(g.awakeMin) ? [['awake', g.awakeMin]] : [])].map(([name, v]) => `${name} ${words(v)}`).join(', ')}`}) + lost + nap);
}

function hrvSub({status, balancedLow: low, balancedHigh: high}) {
  return [HRV[status], known(low) && known(high) && `Your usual: ${low} to ${high} ms`].filter(Boolean).join('. ');
}

function bodyHtml(x) {
  if (!x.night) return '';
  const {score} = x.night, {hrv, bodyBattery: battery, restingHeartRate: pulse} = x;
  const measures = [
    ['sleep score', score, () => ({lv: score / 100, name: 'Sleep score', sub: 'From Garmin', num: score, of: 'of 100'})],
    ['Body Battery', battery?.onWaking, () => ({lv: battery.onWaking / 100, name: 'Body Battery on waking', sub: known(battery.atBedtime) ? `${battery.atBedtime} at bedtime` : '', num: battery.onWaking, of: 'of 100'})],
    ['heart rate variability', hrv?.lastNight, () => ({lv: 0, name: 'Heart rate variability', sub: hrvSub(hrv), num: hrv.lastNight, of: 'ms'})],
    ['resting heart rate', pulse, () => ({lv: 0, name: 'Resting heart rate', sub: 'For this day', num: pulse, of: 'beats a minute'})],
  ];
  const rows = measures.filter(([, v]) => known(v)).map(([, , row]) => band(row())).join('');
  const miss = ['sleep score', 'heart rate variability', 'Body Battery', 'resting heart rate'].filter(name => !known(measures.find(m => m[0] === name)[1]));
  return `<section class="sl-body te-stack" aria-labelledby="bo-h"><h2 class="heading" id="bo-h">Recovery</h2>${rows ? `<div class="te-bands">${rows}</div>` : ''}${miss.length ? small(`Garmin has no ${miss.length > 1 ? `${miss.slice(0, -1).join(', ')} or ${miss.at(-1)}` : miss[0]} for this night.`) : ''}</section>`;
}

function effectOf(a) {
  if (!a.aerobicEffect && !a.anaerobicEffect) return '';
  return `Effect of 5: ${[['aerobic', a.aerobicEffect], ['anaerobic', a.anaerobicEffect]].filter(([, v]) => known(v)).map(([name, v]) => `${name} ${(+v).toFixed(1)}`).join(', ')}`;
}

function actRow(a) {
  const f = (k, v) => v ? `<span>${k} <b>${n(v)}</b></span>` : '', km = ((+a.meters || 0) / 1000).toFixed(1);
  const facts = f('Load', a.load) + f('Average pulse', a.averageHeartRate) + f('Highest', a.highestHeartRate) + (+km ? `<span><b>${km} km</b></span>` : '');
  const min = Math.round((+a.seconds || 0) / 60), said = [[a.start && hhmm(a.start), min && words(min)].filter(Boolean).join(', '), EFFECT[a.effectLabel], effectOf(a)].filter(Boolean).join('. ');
  return `<article class="te-meal"><div class="te-meal__top"><h3>${esc(kindOf(a.kind))}</h3>${known(a.kcal) ? `<span class="te-num">${n(a.kcal)} <small>kcal</small></span>` : ''}</div>${facts ? `<p class="sl-facts">${facts}</p>` : ''}${small(said)}</article>`;
}

function targetHtml(date, now) {
  const t = S.targets[date];
  if (!t) return '';
  const c = counted(t);
  const why = !t.dayComplete ? `Until ${now ? 'the day is over' : 'this day is complete'}, the higher of plan and recording counts.` : c.by === 'recorded' ? 'The day is complete, so the recording counts.' : 'The day is complete and nothing was recorded, so the plan counts.';
  return `<section class="blk" aria-labelledby="ta-h"><h2 class="heading" id="ta-h">In ${now ? 'today’s' : 'this day’s'} calorie target</h2><div class="te-bands">${band({lv: c.lv, name: 'Training', sub: c.sub, num: n(c.kcal), of: `kcal, ${c.by}`})}</div>${small([typeOf(date), why].filter(Boolean).join('. '))}</section>`;
}

function trainHtml(date, x, now) {
  const none = now || !x.complete ? 'No activity from your watch yet.' : 'No activity recorded.';
  return `<section class="nu-list" aria-labelledby="tr-h"><h2 class="heading" id="tr-h">Training</h2>${x.activities.length ? x.activities.map(actRow).join('') : `<div class="blk">${small(none)}</div>`}</section>${targetHtml(date, now)}`;
}

function olderHtml() {
  const back = S.G.reachedDay || S.G.firstDay, value = S.picked ?? (shown() < weekStart() ? shown() : '');
  if (!back) return '';
  return `<form class="te-field sl-older" id="sl-older"><label for="older">An older day</label><div class="coach-form"><input class="te-input" id="older" type="date" required min="${back}" max="${today()}" value="${esc(value)}"><button class="te-btn" type="submit"${S.asked ? ' aria-disabled="true"' : ''}>${S.asked ? 'Loading' : 'Show'}</button></div><span class="te-small te-soft">Back to ${day(back, true)}${S.G.reachedDay ? ' so far' : ''}</span></form>`;
}

function waitingHtml() {
  if (shellState !== 'home') return head() + `<section class="blk">${small(`Your nights and activities show when ${shellState === 'offline' ? 'you’re back online' : 'TopEnd can reach its server'}.`)}</section>`;
  if (S.failed) return head() + `<section class="s1-note" aria-labelledby="f-h"><h2 id="f-h">Sleep and training could not load.</h2><div class="te-row">${btn('Load again', 'sl-reload', ' te-btn--primary te-btn--small')}</div></section>`;
  return head() + SKEL;
}

function screenHtml() {
  if (!S.loaded) return waitingHtml();
  if (S.noZone || instead(S.G)) return insteadHtml();
  const date = shown(), x = S.days[date], now = date === today(), type = typeOf(date);
  const sub = `<div class="te-small te-soft nu-sub"><span>${now ? 'Today, ' : ''}${longDay(date)}</span>${type ? `<span class="te-tag">${type}</span>` : ''}${now ? '' : '<button class="te-link" type="button" data-act="sl-today">Back to today</button>'}</div>`;
  const open = !now && x.savedAt && !x.complete ? note('op-h', 'This day is not complete', 'The watch has not sent all of it yet. TopEnd fetches it again with every sync until it is.') : '';
  return head(sub + syncLine(date, x, now)) + notesHtml() + open + `<div class="sl-grid">${weekHtml()}${nightHtml(date, x, now)}<div class="sl-side">${bodyHtml(x)}${trainHtml(date, x, now)}</div>${olderHtml()}</div>`;
}

// ---------- drawing ----------
// The control in focus keeps it, and the heading stands in for one that is gone. focus: the owner went to this day.
function render({focus = false} = {}) {
  if (!root || !root.isConnected) return;
  const key = keyOf(document.activeElement, root), main = root.closest('.s1-main'), top = main?.scrollTop;
  root.innerHTML = screenHtml();
  applyVars(root);
  watchDay();
  if (focus || key) ((!focus && root.querySelector(key)) || root.querySelector('#s1-h')).focus({preventScroll: true});
  if (main) main.scrollTop = focus ? 0 : top;
}

// ---------- the calls ----------
async function get(path) {
  const res = await ctx.api(path);
  if (!res.ok) throw Object.assign(new Error(`${path} ${res.status}`), {status: res.status});
  return res.json();
}

const byDate = list => Object.fromEntries(list.map(x => [x.date, x]));

// Without the targets the days still show (KTD8).
async function readDays(from, to) {
  const q = `from=${from}&to=${to}`;
  const [days, targets] = await Promise.all([
    get(`/api/wearable/days?${q}`),
    get(`/api/nutrition/targets?${q}`).then(byDate).catch(e => { if (e instanceof ctx.SignedOut) throw e; return {}; }),
  ]);
  return {days: byDate(days), targets};
}

const older = date => readDays(date, date).catch(e => { if (e instanceof ctx.SignedOut) throw e; return null; });

// The last day an erase that took these records can be undone until, '' without one.
async function undoable(parts, zone) {
  const list = await get('/api/data/erases'), last = list.filter(e => e.state === 'waiting' && parts.includes(e.part)).map(e => Date.parse(e.deleteAt)).sort((a, b) => a - b).at(-1);
  return last ? toWall(last, zone).slice(0, 10) : '';
}

// Everything the owner can see now, and the day they wait for. Without `told` it asks how the sync stands first.
// Only the last read counts, and none from before a sign-out or an erase: then it answers null and nothing is to be drawn.
// Otherwise it answers whether the state (told) and the days (days) came anew.
async function load(told = null) {
  const state = S, turn = ++state.turn, old = () => S !== state || state.turn !== turn;
  let G = told;
  clearTimeout(pollTimer);
  try {
    G = G || await get(STATE).catch(e => { if (e instanceof ctx.SignedOut || e.status === 409 || !state.G) throw e; return null; });
    if (old()) return null;
    const sync = G || state.G, end = garmin.today(sync), from = shift(end, 1 - WEEK), kind = instead(sync);
    if (kind) {
      const undoUntil = kind === 'erased' ? await undoable(['sleep', 'all'], sync.zone).catch(e => { if (e instanceof ctx.SignedOut) throw e; return ''; }) : '';
      if (old()) return null;
      Object.assign(state, {G: sync, noZone: false, undoUntil, sel: '', asked: '', picked: null, days: {}, targets: {}, today: end, loaded: true, failed: false, behind: false});
      return {told: !!G, days: true};
    }
    const sel = state.sel && state.sel < from && state.today === end ? state.sel : '', waited = state.wait?.date;
    const [week, chosen, asked] = await Promise.all([readDays(from, end), sel ? older(sel) : null, waited && waited < from && waited !== sel ? older(waited) : null]);
    if (old()) return null;
    const moved = state.loaded && state.today !== end;
    if (moved) Object.assign(state, {sel: '', asked: '', picked: null});
    // The older day on screen stays, also when it was opened during this read or could not be read again.
    const at = state.sel && state.sel < from ? state.sel : '', read = [chosen, asked].find(x => x?.days[at]) || state;
    const all = {...asked?.days, ...chosen?.days, ...week.days};
    state.days = {...asked?.days, ...week.days, ...(at && {[at]: read.days[at]})};
    state.targets = {...asked?.targets, ...week.targets, ...(at && {[at]: read.targets[at]})};
    Object.assign(state, {G: sync, noZone: false, undoUntil: '', today: end, loaded: true, failed: false, behind: !!waited && !all[waited]});
    if (moved) ctx.say(`Today, ${longDay(end)}`);
    return {told: !!G, days: !state.behind};
  } catch (e) {
    if (e instanceof ctx.SignedOut || old()) return null;
    if (e.status === 409) return withoutProfile(state, old);
    state.failed = !state.loaded;
    // The days on screen stay with what is wrong now. While the owner waits, the end is told only with its days.
    if (state.loaded && G && state.G && !instead(state.G) && !instead(G) && !state.wait?.sent) state.G = G;
    state.behind = state.loaded && !!told;
    return {told: !!G, days: false};
  }
}

async function withoutProfile(state, old) {
  let undoUntil = '', failed = false;
  try {
    undoUntil = await undoable(['all'], deviceZone());
  } catch (e) {
    if (e instanceof ctx.SignedOut) return null;
    failed = true;
  }
  if (old()) return null;
  Object.assign(state, {...fresh(), turn: state.turn, wait: state.wait, noZone: !failed, undoUntil, loaded: !failed, failed, today: today()});
  return {told: true, days: true};
}

async function reload(told = null) {
  const read = await load(told);
  if (!read) return;
  const said = read.days && ended();
  render();
  if (said) tell(...said);
  plan();
}

// ---------- a sync or a day the owner asked for ----------
function tell(title, text) {
  ctx.toast('garmin', title, text, true, '[data-act="sl-sync"], [data-act="sl-again"]');
  ctx.say(`${title}. ${text}`);
}

const over = (wait, G) => wait.sent && (wait.kind === 'day' ? !G.running || !G.fetching.includes(wait.date) : !G.running || garmin.worked(G, wait.last));

// Answers the message for what the owner waited for, once it has ended and its days are here.
function ended() {
  const {wait, G} = S;
  if (!wait || (G && !over(wait, G))) return null;
  S.wait = null;
  if (wait.kind === 'sync') return G && garmin.worked(G, wait.last) ? garmin.SYNCED : ['Not synced', garmin.why(G)];
  if (!G || S.days[wait.date]?.savedAt === wait.saved || !S.days[wait.date]) return ['Not fetched', dayWhy(G)];
  // A kind that could not be read names a new time to try again at.
  if (G.trouble === 'part' && G.againAt !== wait.againAt) return ['Not everything arrived', garmin.why(G)];
  return ['Fetched', `${longDay(wait.date)} is as Garmin has it now.`];
}
const dayWhy = G => G?.connected && !G.stoppedBy && !G.trouble ? 'The day could not be fetched. Try again.' : garmin.why(G);

async function ask(kind, date = '') {
  const state = S, {G} = state;
  const own = {kind, date, last: G.lastSyncAt, againAt: G.againAt, saved: state.days[date]?.savedAt, sent: false};
  state.wait = own;
  render();
  ctx.say(kind === 'day' ? 'Fetching this day again.' : 'Syncing with Garmin.');
  let status = 0, body = null;
  try {
    const res = await ctx.api(kind === 'day' ? `/api/wearable/days/${date}/fetch` : `${STATE}/sync`, {method: 'POST', timeout: ASK_TIMEOUT});
    ({status} = res);
    body = await res.json().catch(() => null);
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  const mine = () => S === state && state.wait === own;
  if (!mine()) return;
  if (status === 202 && body) {
    // A read asked for before this answer says nothing about it.
    state.turn++;
    own.sent = true;
    state.G = body;
    render();
    plan();
    return;
  }
  const read = await load();
  if (!mine()) return;
  const now = state.G, taken = read?.told && now && (kind === 'day' ? now.fetching.includes(date) || state.days[date]?.savedAt !== own.saved : now.running || garmin.worked(now, own.last));
  if (taken && (status === 0 || status === 202)) {
    own.sent = true;
    const said = read.days && ended();
    render();
    if (said) tell(...said);
    plan();
    return;
  }
  state.wait = null;
  render();
  tell(kind === 'day' ? 'Not fetched' : 'Not synced', read?.told && status === 409 ? garmin.why(now) : 'TopEnd can’t reach its server. Try again.');
  plan();
}

// While something runs the state is asked for again, for as long as this screen is open.
const open = () => !!root && root.isConnected && shellState === 'home';
function plan() {
  clearTimeout(pollTimer);
  if (open() && S.loaded && (S.wait?.sent || S.G?.running || S.behind)) pollTimer = setTimeout(check, POLL);
}

// Whether the days have changed with the state: a sync ended or worked, a day arrived, or the first fetch passed through the week.
function newDays(was, now) {
  return instead(was) !== instead(now) || (was.running && !now.running) || was.lastSyncAt !== now.lastSyncAt || was.hasRecords !== now.hasRecords
    || was.fetching.some(date => !now.fetching.includes(date)) || (was.reachedDay !== now.reachedDay && (!was.reachedDay || was.reachedDay > weekStart()));
}

async function check() {
  if (!open()) return;
  const state = S, {turn} = state;
  let now = null, gone = false;
  try {
    now = await get(STATE);
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
    gone = e.status === 409;
  }
  if (S !== state || state.turn !== turn || !open()) return;
  if (gone || (now && (state.behind || !state.G || newDays(state.G, now) || (state.wait && over(state.wait, now))))) { await reload(now); return; }
  if (now && JSON.stringify(now) !== JSON.stringify(state.G)) {
    state.G = now;
    render();
  }
  plan();
}

function select(date) {
  Object.assign(S, {sel: date === today() ? '' : date, asked: '', picked: null});
  ctx.toast(LATE);
  render({focus: true});
  ctx.say(longDay(date));
}

// The shown day, the week and the picked date stay until the older day is here (KTD8).
async function show(date) {
  if (S.asked) return;
  if (date >= weekStart() && S.days[date]) { select(date); return; }
  const state = S;
  Object.assign(state, {asked: date, picked: date});
  ctx.toast(LATE);
  render();
  let read = null;
  try {
    read = shellState === 'home' ? await older(date) : null;
  } catch {
    return;
  }
  if (S !== state || state.asked !== date) return;
  state.asked = '';
  if (read?.days[date]) {
    state.days = {...state.days, ...read.days};
    state.targets = {...state.targets, ...read.targets};
    select(date);
    return;
  }
  render();
  const title = 'The day could not load', text = `${longDay(date)} is not shown. Press Show to try again.`;
  ctx.toast(LATE, title, text, true, '#sl-older [type="submit"]');
  ctx.say(`${title}. ${text}`);
}

function backToToday() {
  if (S.today === today()) { select(S.today); return; }
  if (shellState !== 'home') return;
  Object.assign(S, {sel: '', loaded: false, asked: '', picked: null});
  render({focus: true});
  reload();
}

// ---------- events ----------
const free = act => b => { if (b.getAttribute('aria-disabled') !== 'true') act(); };
const ACTS = {
  'sl-sync': free(() => ask('sync')),
  'sl-again': free(() => ask('day', shown())),
  'sl-settings': () => ctx.go('settings', 'garmin'),
  'sl-setup': () => location.reload(),
  'sl-day': b => select(b.dataset.id),
  'sl-today': backToToday,
  'sl-reload': () => { S.failed = false; render({focus: true}); reload(); },
};

function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && ACTS[b.dataset.act]) ACTS[b.dataset.act](b);
}

function onInput(e) {
  if (e.target.id === 'older') S.picked = e.target.value;
}

function onSubmit(e) {
  e.preventDefault();
  show(root.querySelector('#older').value);
}

// ---------- the day changes, or the app comes back ----------
function watchDay() {
  clearTimeout(dayTimer);
  dayTimer = setTimeout(newDay, Math.max(0, fromWall(`${shift(today(), 1)}T00:00`, tz()) - Date.now()));
}

const here = () => root && root.isConnected && shellState === 'home' && (S.loaded || S.failed);

function newDay() {
  if (!root || !root.isConnected) return;
  if (here() && S.today !== today()) reload(); else render();
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && here()) reload(); });

// ---------- the shell's side ----------
export async function mount(el, shellCtx, {focus = false, state = 'home', opened = false, reload: again = false} = {}) {
  ctx = shellCtx;
  shellState = state;
  if (root !== el) {
    root = el;
    el.addEventListener('click', onClick);
    el.addEventListener('input', onInput);
    el.addEventListener('submit', onSubmit);
  }
  const anew = opened || focus;
  if (anew) {
    Object.assign(S, {sel: '', asked: '', picked: null, wait: null, failed: false});
    if (state === 'home' && S.loaded && S.today !== today()) S.loaded = false;
  }
  week.inBody(el, shellCtx, {state, draw: render, anew, reload: again});
  render({focus});
  if (state === 'home' && (anew || again || !S.loaded)) await reload();
}

export function reset() {
  S = fresh();
  clearTimeout(dayTimer);
  clearTimeout(pollTimer);
}

// After an erase or an undo: nothing read before it may show again, also when this is the part on screen.
export function forget() {
  reset();
  render();
  if (root && root.isConnected && shellState === 'home') reload();
}
