import * as pending from './pending.js';
import * as forms from './track-form.js';
import {seg} from './onboarding.js';
import {applyVars, btn, day as dayIn, deviceZone, dialogs, esc, fromWall, keptWhere, keyOf, level, longDay as longDayIn, plural, toWall} from './log.js';

const PRIME = ' te-btn--primary', SMALL = ' te-btn--small', BOTH = PRIME + SMALL;
const HOUR = 3600000, DAY = 24 * HOUR;
const MILESTONES = [1, 7, 30, 90, 365];
const PLACES = ['First', 'Second', 'Third', 'Fourth', 'Fifth'];
const LISTED = 12, RUNS = 5, PERIODS = 8, LEVEL = 400;
const AWAY = 'TopEnd can’t reach its server.';
const PRIVATE = 'Private entry';
const HELP = 'TopEnd only measures. It gives no treatment and can’t help in an emergency. A doctor, a pharmacist or a local support service can help, also before you stop or cut down: with alcohol and some medicines, stopping suddenly can be dangerous.';
// The messages of this screen; they go with it.
const TOLD = 'dependency', OLD = 'dependency-old';

let ctx = null;
let root = null;
let shellState = 'home';
let view = 'dependency';
let S = fresh();
// The open sheet for a use: t its track, edit the use to change, v what is typed, errs by field. Opened from Today, away is what Today gives, and places,
// of which t is one, are all that is known of the tracks: no name and no unit.
let F = null;
let timer = 0;
const sheet = dialogs(() => F?.away ? F.away.root : root);

// Only in memory. all: the tracks as the service answers them; uses: by track, those of the active ones. lines: what waits on this device.
// writes: counts what changed here, so an answer asked for before it is asked for again. runs: the tracks whose earlier runs all show.
// ids: the id of a step on a track, kept until there is a clear answer, so a repeat does nothing twice.
function fresh() {
  return {all: null, uses: {}, undoUntil: '', noZone: false, failed: false, readAt: 0, lines: [], runs: new Set(), open: false, ids: {}, busy: false, writes: 0, turn: 0, listed: 0, zone: ''};
}
// The names may be written: the screen is the one on view.
const here = () => !!root?.isConnected;
const inForm = () => view === 'track-form';

// ---------- days and words ----------
const zone = () => S.all?.zone || S.lines.find(l => l.detail.zone)?.detail.zone || S.zone || deviceZone();
const wall = at => toWall(new Date(at).getTime(), zone());
const today = () => wall(Date.now()).slice(0, 10);
const day = date => dayIn(date, today());
const longDay = date => longDayIn(date, today());
const dayOf = at => wall(at).slice(0, 10);
function momentWord(at) {
  const [date, time] = wall(at).split('T');
  return `${date === today() ? 'today' : longDay(date)} at ${time}`;
}
const back = () => shellState === 'offline' ? 'you’re back online' : 'TopEnd can reach its server';
const lengthWord = days => days === 7 ? '1 week' : plural(days, 'day', 'days');
const num = v => (+v).toLocaleString('en-US', {maximumFractionDigits: 2});
const amount = ({unit}, v) => unit ? `${num(v)} ${unit}` : `${num(v)} ${v === 1 ? 'use' : 'uses'}`;
const average = ({unit}, v) => `${v.toFixed(1)} ${unit || 'uses'}`;

const active = () => S.all?.tracks.filter(t => !t.ended) || [];
const ended = () => S.all?.tracks.filter(t => t.ended) || [];
const trackOf = id => S.all?.tracks.find(t => t.id === id);

// ---------- pieces ----------
const data = (act, id) => ` data-act="${act}"${id ? ` data-id="${esc(id)}"` : ''}`;
const link = (label, act, id = '', aria = '') => `<button class="te-link" type="button"${data(act, id)}${aria ? ` aria-label="${esc(aria)}"` : ''}>${label}</button>`;
const press = (label, act, cls = '', id = '', extra = '') => `<button class="te-btn${cls}" type="button"${data(act, id)}${extra}>${label}</button>`;
const small = text => `<p class="te-small te-soft">${text}</p>`;
const row = html => `<div class="te-row">${html}</div>`;
const note = (title, buttons) => `<section class="s1-note"><h2>${title}</h2>${row(buttons)}</section>`;
const lines = rows => `<dl class="te-lines">${rows.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const empty = (title, text, button) => `<div class="te-empty"><b class="te-fig" aria-hidden="true">0</b><h2>${title}</h2><p>${text}</p>${row(button)}</div>`;
const SKEL = '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--ring"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div></div></section>';
const topHtml = (title, back) => `<header class="top"><div>${back}</div><h1 class="title" id="s1-h" tabindex="-1">${title}</h1></header><section class="s1-note"><p class="te-small">${HELP}</p></section>`;
const TOP = topHtml('Dependency tracking', link('More', 'part', 'more'));
const placeWord = place => PLACES[place - 1] || `Number ${place}`;

// ---------- a track ----------
function titleHtml(t) {
  const list = active(), place = placeWord(list.indexOf(t) + 1);
  return `<div class="go-head"><h2 class="heading" id="t-${esc(t.id)}">${esc(t.name)}</h2>${list.length > 1 ? `<span class="te-small te-soft">“${place}” on Today</span>` : ''}</div>`;
}
const buttonsHtml = t => row(press('Log a use', 'use', PRIME, t.id, ` aria-label="Log a use: ${esc(t.name)}"`) + press('Change', 'track-change', '', t.id, ` aria-label="Change ${esc(t.name)}"`))
  + row(link('All uses', 'uses', t.id, `All uses of ${t.name}`) + link('Finish or stop', 'track-end', t.id, `Finish or stop ${t.name}`) + link('Remove', 'track-remove', t.id, `Remove ${t.name}`));

// The running time counts on from the moment the service named, so it and the milestones are true without a new read.
function running(t) {
  const hours = Math.max(0, Date.now() - Date.parse(t.since)) / HOUR, days = Math.floor(hours / 24), marks = [...new Set([...MILESTONES, ...(t.own || [])])].sort((a, b) => a - b);
  return {hours, days, next: marks.find(k => k > days), last: marks.findLast(k => k <= days), longest: Math.max(t.longest, days)};
}

function stopHtml(t) {
  const {hours, days, next, last, longest} = running(t), h = Math.floor(hours), short = h < 24, name = esc(t.name), id = esc(t.id);
  const fig = short ? h : days, word = short ? h === 1 ? 'hour' : 'hours' : days === 1 ? 'day' : 'days', since = momentWord(t.since);
  const layers = last ? [{w: last, name: lengthWord(last), sub: `Reached on ${day(dayOf(Date.parse(t.since) + last * DAY))}`, num: '✓'}] : [];
  if (last && hours / 24 > last) layers.push({w: hours / 24 - last, name: 'Since then', num: plural(days - last, 'day', 'days')});
  const shown = level(`lv-${id}`, {fit: true, h: LEVEL, lv: Math.min(1, hours / 24 / (next || Math.max(days, MILESTONES.at(-1)))), top: next ? ['Next milestone', lengthWord(next)] : ['All milestones reached', lengthWord(last)], fig: String(fig), cap: `${word} since ${t.first ? 'the start' : 'the last use'}, ${since}`, layers, label: `${name}: ${fig} ${word} since ${since}. ${next ? `Next milestone ${lengthWord(next)}.` : 'All milestones reached.'}`});
  const all = S.runs.has(t.id), more = t.earlier.length - RUNS;
  const runs = t.earlier.slice(0, all ? undefined : RUNS).map(x => `<li><span><b>${plural(x.days, 'day', 'days')}</b><small>${day(dayOf(x.from))} to ${day(dayOf(x.to))}</small></span>${x.days === longest ? '<span class="te-tag">Longest</span>' : ''}</li>`).join('');
  return `<div class="go-two"><section class="go-sec go-track" aria-labelledby="t-${id}">${titleHtml(t)}${shown}</section>
<section class="go-sec" aria-label="${name}: the time so far">${lines([longest > 0 && ['Longest run', plural(longest, 'day', 'days')], t.span >= 7 && [`Days without a use, last ${t.span}`, `${t.clear} of ${t.span}, ${Math.floor(t.clear / t.span * 100)}%`]])}${buttonsHtml(t)}</section>
${runs ? `<section class="go-sec" aria-labelledby="r-${id}"><h2 class="heading" id="r-${id}">Earlier runs</h2><ul class="go-rows">${runs}</ul>${more > 0 && !all ? row(link(`Show ${more} more`, 'runs-all', t.id, `Show ${more} more runs of ${t.name}`)) : ''}</section>` : ''}</div>`;
}

// The running period day by day. A use without an amount counts as 1, as the service counts it.
function layersOf(t) {
  const sums = new Map();
  for (const u of [...S.uses[t.id] || []].reverse()) {
    const date = dayOf(u.at);
    if (date >= t.now.from && date <= t.now.to) sums.set(date, (sums.get(date) || 0) + (u.amount ?? 1));
  }
  return [...sums].map(([date, sum]) => ({w: sum, name: t.per === 'week' ? longDay(date) : 'Today', num: num(sum)}));
}

// Each earlier period is drawn against its own maximum, so the line stands for the one it had.
function cutHtml(t) {
  const {sum} = t.now, week = t.per === 'week', word = week ? 'week' : 'day', name = esc(t.name), id = esc(t.id), of = v => esc(amount(t, v)), full = t.past.length;
  const later = '<span class="te-soft">Not enough data yet</span>', mean = v => v == null ? later : esc(average(t, v));
  const shown = level(`lv-${id}`, {fit: true, h: LEVEL, lv: sum / t.max, top: [`Your maximum a ${word}`, of(t.max)], fig: num(sum), cap: `of ${of(t.max)} this ${word}, up to ${longDay(t.now.to)}`, over: [num(sum - t.max), `${esc(t.unit || 'uses')} over your maximum this ${word}`], layers: layersOf(t), label: `${name}: ${of(sum)} of ${of(t.max)} this ${word}`});
  const bars = t.past.map(x => `<span class="go-cut" role="img" data-v="--lv:${(x.sum / x.max).toFixed(3)}" aria-label="${week ? 'Week' : 'Day'} from ${day(x.from)}: ${of(x.sum)}${x.sum > x.max ? ', over the maximum' : ''}">${num(x.sum)}</span>`).join('');
  return `<div class="go-two"><section class="go-sec go-track" aria-labelledby="t-${id}">${titleHtml(t)}${shown}</section>
<section class="go-sec" aria-labelledby="p-${id}"><div class="go-head"><h2 class="heading" id="p-${id}">${full === PERIODS ? `The eight ${word}s before` : `The ${word}s before`}</h2>${full ? '<span class="te-small te-soft">The line is your maximum</span>' : ''}</div>${full ? `<div class="go-cuts">${bars}</div>` : small(`Each ${word} shows here once it is over. Only full ${word}s count.`)}${lines([[`Average, last four ${word}s`, mean(t.late)], ['The four before', mean(t.early)]])}${buttonsHtml(t)}</section></div>`;
}

function endedHtml() {
  const list = ended(), when = t => dayOf(t.ended) === today() ? 'Ended today' : `Ended on ${day(dayOf(t.ended))}`;
  if (!list.length) return '';
  return `<details class="te-fold"${S.open ? ' open' : ''}><summary id="dp-ended"><span><b>Ended</b><small>${list.length} not counted any further</small></span></summary><div><ul class="go-rows">${list.map(t => `<li><span><b>${esc(t.name)}</b><small>${when(t)}</small></span><span class="te-row">${link('Start again', 'track-again', t.id, `Start again: ${t.name}`)}${link('Remove', 'track-remove', t.id, `Remove ${t.name}`)}</span></li>`).join('')}</ul></div></details>`;
}

// ---------- the screen ----------
function html() {
  if (S.noZone) return TOP + note('No body data or targets.', press('Set up', 'setup', BOTH));
  const top = TOP + unsentHtml();
  if (S.failed) return top + note('This could not load.', press('Load again', 'reload', BOTH));
  if (!S.all) return top + (shellState === 'home' ? SKEL : `<section class="go-sec">${small(`What you track shows when ${back()}. An entry you make on Today is kept on this device.`)}</section>`);
  if (S.undoUntil) return top + empty('Dependency tracking is erased', `You can undo the erase until ${longDay(S.undoUntil)}.`, press('Open Settings', 'part', PRIME, 'settings'));
  const list = active();
  if (!list.length) return top + empty('Nothing is tracked', 'Track something you stopped, or something you want less of. Its name shows on this screen only.', press('Start tracking', 'track-new', PRIME)) + endedHtml();
  return top + list.map(t => t.kind === 'stop' ? stopHtml(t) : cutHtml(t)).join('') + `<section class="go-sec">${row(press('Track something else', 'track-new', SMALL))}</section>` + endedHtml();
}

// at: the control that takes the focus.
function render({focus = false, at = ''} = {}) {
  if (!here() || (inForm() && !forms.isOpen())) return;
  const key = keyOf(document.activeElement, root), main = root.closest('.s1-main'), top = main?.scrollTop, fold = root.querySelector('details');
  if (fold) S.open = fold.open;
  root.innerHTML = inForm() ? forms.html() : html();
  applyVars(root);
  forms.drawn(root);
  watch();
  if (focus || key) ((!focus && root.querySelector(key)) || root.querySelector('#s1-h')).focus({preventScroll: true});
  if (main) main.scrollTop = focus ? 0 : top;
  if (at) root.querySelector(at)?.focus();
}

// Draws again when the next hour or day of a running time is full, and at midnight in the owner's zone, when a new period can begin.
function watch() {
  clearTimeout(timer);
  if (inForm()) return;
  const now = Date.now(), tomorrow = new Date(Date.parse(`${today()}T00:00:00Z`) + DAY).toISOString().slice(0, 10);
  const due = active().filter(t => t.kind === 'stop').map(t => { const past = Math.max(0, now - Date.parse(t.since)), step = past < DAY ? HOUR : DAY; return step - past % step; });
  timer = setTimeout(again, Math.max(1000, Math.min(...due, fromWall(`${tomorrow}T00:00`, zone()) - now)));
}
function again() {
  if (!here() || inForm()) return;
  render();
  refresh();
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') again(); });

// ---------- not sent yet ----------
const aboutUse = id => `private ${id}`;
const waitingOf = id => S.lines.find(l => l.about === aboutUse(id) && !l.refused);
const SAVED = 'The entry was not saved.';
const NO = {
  gone: l => `This ${l.detail.use ? 'track or use' : 'track'} was removed on another device. ${SAVED}`,
  ended: () => `This track had ended by then. ${SAVED}`,
  ahead: () => `That time is still ahead. ${SAVED}`,
  before: () => `That time is before the start. ${SAVED}`,
  amount: () => `It needs an amount above 0. ${SAVED}`,
};
const refusalOf = l => l.refused && (NO[l.refused] || (() => 'Not accepted. TopEnd can’t save it as it is.'))(l);

// All that another screen may say of a line (R149).
export const hidden = l => ({what: PRIVATE, no: refusalOf(l) || ''});

// Only this screen says what a line is of. One made on Today has no name of its own, so without its track it stays private here too.
function whatOf(l) {
  const of = trackOf(l.detail.of) || l.detail, value = l.state || l.before;
  return of.name ? `${of.name}, ${amount(of, value.amount ?? 1)}, ${momentWord(value.at)}${l.state ? '' : ': removed'}` : PRIVATE;
}
function madeAt(iso) {
  const [date, time] = wall(iso).split('T');
  return date === today() ? `Made at ${time}` : `Made ${longDay(date)} at ${time}`;
}

function unsentHtml() {
  if (!S.lines.length) return '';
  const rows = S.lines.map(l => {
    const what = esc(whatOf(l)), no = refusalOf(l);
    return `<div class="s1-row"><div><strong>${what}</strong><br><span class="te-small te-soft">${madeAt(l.takenAt)}</span>${no ? `<p class="ca-err">${no}</p>` : ''}</div>${row((no ? '' : press('Send', 'send', BOTH, l.id, `${shellState === 'home' ? '' : ' disabled'} aria-label="Send ${what}"`)) + press('Discard', 'drop', SMALL, l.id, ` aria-label="Discard ${what}"`))}</div>`;
  }).join('');
  return `<section class="s1-note" aria-labelledby="us-h"><h2 id="us-h">Not sent yet</h2>${small(keptWhere(S.lines))}${rows}</section>`;
}

async function settle() {
  const s = S, asked = ++s.listed, list = await pending.list(['private']);
  if (S === s && s.listed === asked) s.lines = list;
}

function tell(title, text) {
  ctx.toast(TOLD, title, text, true);
  ctx.say(`${title}. ${text}`);
}
function tellLeft(l) {
  if (!l.refused) tell('Kept on this device', l.unstored ? keptWhere([l]) : 'It counts once it is sent.');
  else tell('Not saved', here() ? refusalOf(l) : 'One private entry was not accepted.');
}

pending.sendsWith(['private'], {
  request: l => [`/api/dependency/tracks/${encodeURIComponent(l.detail.of)}/uses`, {id: l.id, after: l.after, about: l.detail.use || null, at: l.state?.at ?? null, amount: l.state?.amount ?? null, removed: !l.state, ageMs: Math.max(0, Date.now() - Date.parse(l.takenAt))}],
  // The service lists a changed use under the id of its last record.
  took: l => {
    S.writes++;
    const {of, use} = l.detail, list = S.uses[of];
    if (use && list) S.uses[of] = list.flatMap(u => u.id !== use ? [u] : l.state ? [{...l.state, id: l.id}] : []);
  },
});

async function sendOne(id) {
  const s = S, l = s.lines.find(x => x.id === id);
  if (!l || pending.isSending(l.about)) return;
  await pending.send(l.about, ctx);
  await settle();
  if (S !== s) return;
  const left = s.lines.find(x => x.about === l.about);
  render();
  if (left && !left.refused) { ctx.say(`Not sent. ${AWAY}`); return; }
  if (left) tellLeft(left); else tell('Sent', 'It counts now.');
  await refresh();
}

async function dropOne(id) {
  const s = S;
  await pending.discard(id).catch(() => {});
  await settle();
  if (S !== s) return;
  render();
  tell('Discarded', 'It is gone from this device.');
}

// ---------- reading ----------
async function get(path) {
  const res = await ctx.api(path);
  if (!res.ok) throw Object.assign(new Error(`${res.status}`), {status: res.status});
  return res.json();
}

// The last day an erase that took the tracks can be undone until, '' without one.
async function undoable(tz) {
  const list = await get('/api/data/erases').catch(e => { if (e instanceof ctx.SignedOut) throw e; return []; });
  const ends = list.filter(e => e.state === 'waiting' && ['dependency', 'all'].includes(e.part)).map(e => Date.parse(e.deleteAt));
  return ends.length ? toWall(Math.max(...ends), tz).slice(0, 10) : '';
}
// A track removed on another device meanwhile has no uses to show.
const readUses = async ({id}) => [id, await get(`/api/dependency/tracks/${encodeURIComponent(id)}/uses`).catch(e => { if (e.status === 404) return []; throw e; })];
async function read() {
  const all = await get('/api/dependency/tracks'), uses = await Promise.all(all.tracks.filter(t => !t.ended).map(readUses));
  return {readAt: Date.now(), all, uses: Object.fromEntries(uses), undoUntil: all.tracks.length ? '' : await undoable(all.zone)};
}

// Only the last read counts, and none from before a sign-out or an erase. Answers whether there is something to draw.
async function load() {
  const s = S, turn = ++s.turn, old = () => S !== s || s.turn !== turn;
  try {
    for (;;) {
      const {writes} = s, answer = await read();
      if (old()) return false;
      if (writes !== s.writes) continue;
      Object.assign(s, answer, {failed: false, noZone: false});
      ctx.toast(OLD);
      return true;
    }
  } catch (e) {
    if (e instanceof ctx.SignedOut || old()) return false;
    if (e.status === 409) Object.assign(s, {all: null, uses: {}, noZone: true});
    else if (!s.all) s.failed = true;
    else if (here()) ctx.toast(OLD, 'Not up to date', `${AWAY} This is as it was read at ${wall(s.readAt).slice(11)}.`, true);
    return true;
  }
}

async function refresh() {
  if (shellState === 'home' && await load() && !inForm()) render();
}

async function fill() {
  const s = S;
  await settle();
  if (S !== s) return;
  render();
  await refresh();
}

// ---------- a use ----------
const field = (id, label, value, extra, e = '', own = true) => `<div class="te-field"><label for="${id}">${label}</label><input class="te-input" id="${id}" value="${esc(value)}"${extra}${e ? ` aria-describedby="${own ? id : 'u-at'}-e" aria-invalid="true"` : ''}>${e && own ? `<p class="ca-err" id="${id}-e" role="alert">${e}</p>` : ''}</div>`;

const takes = t => t.takesAmount ?? !!t.unit;
function formHtml() {
  const {t, edit, v, errs, busy, away, places} = F;
  const which = places.length > 1 ? seg('which', 'Which one', places.map(p => [p.id, placeWord(p.place)]), t.id) : '';
  const says = away ? 'If it counts the time since the last use, a new run starts at this time. The runs before it stay.' : !edit && t.kind === 'stop' ? 'A new run starts at this time. The runs before it stay.' : '';
  return `<form class="te-stack" id="us-form" novalidate>${which}<div class="set2">${field('u-date', 'Day', v.date, ` type="date" max="${today()}"`, errs.at, false)}${field('u-time', 'Time', v.time, ' type="time"', errs.at, false)}</div>${errs.at ? `<p class="ca-err" id="u-at-e" role="alert">${errs.at}</p>` : ''}${takes(t) ? field('u-amount', away ? 'How much' : `How much, in ${esc(t.unit)}`, v.amount, ' inputmode="decimal" autocomplete="off"', errs.amount) : ''}${says && small(says)}`
    + `${row(`<button class="te-btn te-btn--primary" type="submit" id="go-save"${busy ? ' aria-disabled="true"' : ''}>${busy ? 'Saving' : 'Save'}</button>${edit ? btn('Remove', 'use-drop') : btn('Cancel', 'close')}`)}</form>`;
}
function draw(focus) {
  const form = sheet.el?.querySelector('#us-form');
  if (!form) return;
  form.outerHTML = formHtml();
  sheet.el.querySelector(focus).focus();
}

function openUse(t, edit = null, away = null) {
  const [date, time] = wall(edit ? edit.at : Date.now()).split('T'), f = F = {t, edit, away, places: away?.places || [], v: {date, time, amount: edit?.amount ?? ''}, errs: {}, busy: false};
  const box = sheet.open(away ? PRIVATE : edit ? 'Change a use' : `Log a use: ${esc(t.name)}`, formHtml());
  box.addEventListener('submit', e => { e.preventDefault(); if (F === f) save(f); });
  box.addEventListener('click', e => { if (e.target.closest('[data-act="use-drop"]') && F === f) drop(f); });
  box.addEventListener('change', e => {
    if (e.target.name !== 'which' || F !== f || f.busy) return;
    readForm(f);
    f.t = f.places.find(p => p.id === e.target.value);
    draw(`#${CSS.escape(e.target.id)}`);
  });
  box.addEventListener('close', () => { if (F === f) F = null; });
}

// The sheet as Today opens it. given: its ctx and root, whether it is online, the owner's zone, the places of the active tracks, and what it does once an entry is on the device.
export function logPrivate(given) {
  const [first] = given.places;
  if (!first) return;
  ctx = given.ctx;
  S.zone = given.zone || S.zone;
  openUse(first, null, given);
}

function readForm({v}) {
  for (const key of Object.keys(v)) v[key] = sheet.el.querySelector(`#u-${key}`)?.value ?? v[key];
}
function parsed(text) {
  const typed = String(text).trim().replace(',', '.');
  return typed && isFinite(typed) ? +typed : null;
}
// A time that was not touched stays to the second.
function momentOf({edit, v}) {
  const typed = `${v.date}T${v.time}`;
  return edit && typed === wall(edit.at) ? edit.at : fromWall(typed, zone())?.toISOString() || null;
}
function errorsOf({t, edit, v}, at) {
  const errs = {}, value = parsed(v.amount), kept = edit && edit.amount == null && String(v.amount).trim() === '';
  if (!at) errs.at = 'Pick a day and a time.';
  else if (Date.parse(at) > Date.now()) errs.at = 'That time is still ahead.';
  else if (Date.parse(at) < Date.parse(t.from)) errs.at = `That is before the start, ${momentWord(t.from)}.`;
  if (takes(t) && !kept && !(value > 0)) errs.amount = 'Enter more than 0.';
  return errs;
}

// Keeps an entry on the device and sends it. Answers its line while it still waits or was refused.
// One made on Today holds neither the name nor the unit.
async function put({t, edit, away}, state) {
  const about = aboutUse(edit?.id || pending.newId()), online = away ? away.online : shellState === 'home', before = edit && {at: edit.at, amount: edit.amount};
  await pending.keep({kind: 'private', about, state, before, after: edit?.id || null, takenAt: new Date().toISOString(), detail: {of: t.id, ...(away ? {place: t.place} : {place: active().indexOf(t) + 1, name: t.name, unit: t.unit}), use: edit?.id || null, zone: zone()}});
  if (online) await pending.send(about, ctx);
  await settle();
  return S.lines.find(l => l.about === about);
}

// told: what the message says while this screen is on view; elsewhere it names nothing.
async function finish(f, state, told, elsewhere) {
  const s = S;
  f.busy = true;
  draw('#go-save');
  const left = await put(f, state);
  if (S !== s) return;
  if (F === f) sheet.close();
  if (f.away) await f.away.changed();
  render();
  if (here()) await refresh();
  if (S !== s) return;
  if (left) tellLeft(left); else tell(...here() && !f.away ? told() : elsewhere);
}

function save(f) {
  if (f.busy) return;
  readForm(f);
  const at = momentOf(f), {t, edit, v} = f;
  f.errs = errorsOf(f, at);
  if (Object.keys(f.errs).length) { draw('[aria-invalid="true"]'); return; }
  finish(f, {at, amount: takes(t) ? parsed(v.amount) : edit?.amount ?? null}, () => ['Saved', `${t.name}, ${momentWord(at)}.`], ['Saved', 'One private entry.']);
}
function drop(f) {
  const words = ['Use removed', 'The runs and averages follow.'];
  if (!f.busy) finish(f, null, () => words, ['Removed', 'One private entry.']);
}

// The uses as the service holds them, with what waits on this device on top.
const usesOf = t => (S.uses[t.id] || []).flatMap(u => { const l = waitingOf(u.id); return !l ? [u] : l.state ? [{...u, ...l.state}] : []; }).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
function openUses(t, k = LISTED) {
  const list = usesOf(t), more = list.length - k;
  const rows = list.slice(0, k).map(u => `<li><span><b>${momentWord(u.at)}</b>${t.unit ? `<small>${esc(amount(t, u.amount ?? 1))}</small>` : ''}</span>${link('Change', 'use-edit', u.id, `Change the use of ${momentWord(u.at)}`)}</li>`).join('');
  const box = sheet.open(`All uses: ${esc(t.name)}`, `<ul class="go-rows">${rows || '<li>No use logged.</li>'}</ul>${more > 0 ? row(link(`Show ${more} more`, 'uses-all')) : ''}`);
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-act]');
    if (b?.dataset.act === 'uses-all') { openUses(t, list.length); sheet.el.querySelectorAll('[data-act="use-edit"]')[k].focus(); }
    if (b?.dataset.act === 'use-edit') openUse(t, list.find(u => u.id === b.dataset.id));
  });
}

// ---------- end, start again, remove ----------
const post = (path, body) => ctx.api(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
const pathOf = t => `/api/dependency/tracks/${encodeURIComponent(t.id)}`;
const STEP = {
  end: {call: (t, id) => post(`${pathOf(t)}/end`, {versionId: id}), apply: t => { t.ended = new Date().toISOString(); }, told: ['Tracking ended', 'It is under Ended.']},
  again: {call: (t, id) => post(`${pathOf(t)}/resume`, {versionId: id}), apply: t => { t.ended = null; }, told: ['Tracking again', 'It counts on from its last entry. Add what happened in between.']},
  remove: {call: (t, id) => ctx.api(`${pathOf(t)}?versionId=${id}`, {method: 'DELETE'}), apply: t => { S.all.tracks = S.all.tracks.filter(x => x.id !== t.id); }, told: ['Done', 'It is off this screen.']},
};
// Another device was first: the list is read again and says how it is.
const THERE = {ended: 'It had ended already.', active: 'It was started again already.', gone: 'It was removed on another device.'};

// Answers why it was not saved, or '' when there is nothing left to do.
async function step(what, t) {
  const s = S, key = `${what} ${t.id}`, {call, apply, told} = STEP[what];
  if (s.busy) return '';
  s.busy = true;
  let res = null;
  try {
    res = await call(t, s.ids[key] ||= pending.newId());
  } catch (e) {
    if (e instanceof ctx.SignedOut) return '';
  }
  const code = res?.status === 422 ? (await res.json().catch(() => null))?.code || 'refused' : '';
  if (S !== s) return '';
  s.busy = false;
  if (!res?.ok && !THERE[code]) return code ? 'TopEnd did not accept it.' : `${AWAY} Try again.`;
  delete s.ids[key];
  s.writes++;
  const now = trackOf(t.id);
  if (res.ok && now) apply(now);
  sheet.close();
  render();
  await refresh();
  if (S !== s) return '';
  if (res.ok) tell(...told); else tell('Not saved', THERE[code]);
  return '';
}

function ask(what, t, title, body, act, problem = '') {
  const box = sheet.open(title, `${problem && `<div class="s1-note" role="alert"><h2>Could not save</h2>${small(problem)}</div>`}${body}`);
  box.addEventListener('click', async e => {
    const b = e.target.closest(`[data-act="${act}"]`);
    if (!b || S.busy) return;
    b.setAttribute('aria-disabled', 'true');
    const s = S, failed = await step(what, t);
    if (!failed || S !== s) return;
    if (sheet.el === box) ask(what, t, title, body, act, failed); else tell('Not saved', failed);
  });
}
const askEnd = t => ask('end', t, 'Finish or stop tracking?', `<p>It moves under Ended, at the end of this screen, and is not counted any further.</p>${small('Everything saved for it stays, in your export too. You can start it again from there.')}${row(btn('Stop tracking', 'end-yes', PRIME) + btn('Keep tracking', 'close'))}`, 'end-yes');
const askRemove = t => ask('remove', t, `Remove “${esc(t.name)}”?`, `<p>It goes from every screen.</p>${small('TopEnd keeps it saved, and in your export, until you erase dependency tracking in Settings.')}${row(btn('Remove', 'remove-yes', ' te-btn--danger') + btn('Keep it', 'close', PRIME))}`, 'remove-yes');
async function startAgain(t) {
  const failed = await step('again', t);
  if (failed) tell('Not saved', failed);
}

// ---------- the form for a track ----------
forms.connect({
  get ctx() { return ctx; }, get root() { return root; }, get shown() { return inForm() && here(); },
  now: () => wall(Date.now()).split('T'),
  moment: typed => fromWall(typed, zone())?.toISOString() || null,
  top: title => topHtml(title, link('Dependency tracking', 'track-cancel')),
  milestones: MILESTONES, lengthWord, parsed, tell,
  redraw: render,
  // What was read before counts no more, so a changed track does not show as it was.
  saved: () => { S.zone = zone(); S.writes++; S.all = null; },
});
const toForm = prepare => { prepare(); ctx.go('track-form'); };

// ---------- events ----------
const withTrack = fn => id => { const t = trackOf(id); if (t) fn(t); };
const ACTS = {
  setup: () => location.reload(),
  reload: () => { S.failed = false; render({focus: true}); refresh(); },
  send: sendOne,
  drop: dropOne,
  use: withTrack(t => openUse(t)),
  uses: withTrack(t => openUses(t)),
  'runs-all': id => { S.runs.add(id); render(); },
  'track-new': () => toForm(forms.begin),
  'track-change': withTrack(t => toForm(() => forms.change(t))),
  'track-cancel': () => { forms.close(); ctx.go('dependency'); },
  'track-end': withTrack(askEnd),
  'track-remove': withTrack(askRemove),
  'track-again': withTrack(startAgain),
};
function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && !b.disabled && Object.hasOwn(ACTS, b.dataset.act)) ACTS[b.dataset.act](b.dataset.id);
}

// ---------- the shell's side ----------
export async function mount(el, shellCtx, {focus = false, state = 'home', opened = false, reload = false, view: at = 'dependency'} = {}) {
  ctx = shellCtx;
  shellState = state;
  view = at;
  if (!inForm() && opened && forms.waiting()) { ctx.go('track-form'); return; }
  if (!inForm()) forms.leave();
  else if (!forms.isOpen()) { ctx.go('dependency'); return; }
  if (root !== el) {
    root = el;
    el.addEventListener('click', onClick);
    el.addEventListener('input', forms.onInput);
    el.addEventListener('change', forms.onChange);
    el.addEventListener('submit', e => { e.preventDefault(); forms.save(); });
  }
  const anew = opened || focus;
  if (anew) Object.assign(S, {failed: false, runs: new Set(), open: false, turn: S.turn + 1});
  render({focus});
  if (inForm()) return;
  if (anew || reload || state !== 'home' || !S.all) await fill();
}

// The owner goes to another screen: no name stays in a sheet, a form, a message or the live region (R149).
export function leave() {
  clearTimeout(timer);
  F = null;
  forms.leave();
  sheet.close({restore: false});
  for (const id of [TOLD, OLD]) ctx?.toast(id);
  ctx?.say('');
  root = null;
}

// The sign-in is over.
export function reset() {
  clearTimeout(timer);
  F = null;
  forms.drop();
  sheet.close({restore: false});
  S = fresh();
}

// After an erase or an undo, of any part.
export function forget() {
  const focus = !!sheet.el || !!root?.contains(document.activeElement), tz = zone();
  reset();
  S.zone = tz;
  if (!here()) return;
  if (inForm()) { ctx.go('dependency'); return; }
  render({focus});
  fill();
}
