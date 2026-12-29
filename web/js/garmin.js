import {esc, btn, line, keyOf, toWall} from './log.js';
import {todayIn} from './onboarding.js';

const KEY_PAGE = 'https://connect.garmin.com/app/settings/personalApiToken';
const BASE = '/api/wearable/garmin';
const TIMEOUT = 60000;
const POLL = 2000;
const EARLIEST = '2000-01-01';
const LONGEST_KEY = 366;
const REMIND = 14;
const KIND = {sleep: 'sleep', hrv: 'heart rate variability', bodyBattery: 'Body Battery', restingHeartRate: 'resting heart rate', activities: 'activities'};
const NO_SERVER = 'TopEnd can’t reach its server';

// What Settings gives: the shell's context, its element and state, its dialog and its messages.
let host = null;
// The state as the service last told, null until it has.
let G = null;
let F = blank();
let asked = false;
let failed = false;
// No profile, so nothing can be connected yet.
let none = false;
// Told before an erase or an undo, so it stays only until the next answer.
let stale = false;
// Whether the state was told since the owner came to Settings.
let answered = false;
// What the owner started and waits for: {kind, last, sent}.
let wait = null;
let timer = 0;
let turn = 0;
let era = 0;
let drawn = '';

export function use(settings) { host = settings; }

// The key is not in here: it stands only in its field (R111).
function blank() { return {ends: '', first: null, errs: {}, busy: false, note: null}; }

const small = text => `<p class="te-small te-soft">${text}</p>`;
const link = (label, act) => `<button class="te-link" type="button" data-act="${act}">${label}</button>`;

// ---------- the words about the sync, for this block and for Sleep and training ----------
export const shift = (date, k) => new Date(Date.parse(date + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
export const onDate = (date, o = {day: 'numeric', month: 'short', year: 'numeric'}) => new Date(date + 'T12:00:00Z').toLocaleDateString('en-GB', {...o, timeZone: 'UTC'}).replace(',', '');
export const and = list => list.join(', ').replace(/, ([^,]*)$/, ' and $1');
export const today = state => todayIn(state.zone);
const yearBack = () => shift(today(G), -365);
const wall = (iso, state) => toWall(Date.parse(iso), state.zone).split('T');
const longDate = (date, state) => onDate(date, {weekday: 'short', day: 'numeric', month: 'short', ...(date.slice(0, 4) === today(state).slice(0, 4) ? {} : {year: 'numeric'})});

export function when(iso, state) {
  const [date, time] = wall(iso, state);
  return `${date === today(state) ? 'today' : date === shift(today(state), -1) ? 'yesterday' : longDate(date, state)} at ${time}`;
}

export function goesOn(state) {
  if (!state.againAt) return 'in an hour';
  const [date, time] = wall(state.againAt, state);
  return `${date === today(state) ? '' : `${longDate(date, state)} `}at ${time}`;
}

export function missing(state) {
  const text = and(state.missing.map(kind => KIND[kind] || kind)) || 'something';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function standing(state) {
  if (state.stoppedBy) return state.stoppedBy === 'restore' ? 'Stopped, since a backup was restored' : 'Stopped, since you erased sleep and training';
  switch (state.trouble) {
    case 'refused': return 'Not syncing: Garmin does not accept the key';
    case 'unreachable': return 'Garmin could not be reached; TopEnd tries again in an hour';
    case 'limited': return `Garmin asks to wait; TopEnd goes on ${goesOn(state)}`;
    case 'part': return `${missing(state)} could not be read; TopEnd tries again in an hour`;
    default: return state.reachedDay ? `Fetching earlier days, back to ${onDate(state.reachedDay)} so far` : 'Every morning from 07:00, and when you press Sync now';
  }
}

export const REFUSED_KEY = ['Garmin does not accept the key', 'It has ended or was removed in Garmin.'];
// The note about the key's last day, apart from any trouble; null while it is far off, and for a key Garmin refuses.
export function keyEnd(state, make = 'in Garmin', enter = 'here') {
  const left = state.connected && state.trouble !== 'refused' ? (Date.parse(state.lastDay) - Date.parse(today(state))) / 86400000 : Infinity;
  if (left > REMIND) return null;
  return left < 0 ? ['Your Garmin key has ended', `Its last day was ${longDate(state.lastDay, state)}. Make a new one ${make} and enter it ${enter}.`]
    : ['Your Garmin key ends soon', `Its last day is ${longDate(state.lastDay, state)}. Make a new one ${make} and enter it ${enter} straight away: Garmin may end the old key when you make the new one.`];
}

export const canSync = state => state.connected && !state.stoppedBy && !['limited', 'refused'].includes(state.trouble);
// A sync asked for during the first fetch is served before the next earlier days, so that fetch leaves the button free.
export const syncing = state => state.running && !state.reachedDay;
export const erased = state => state.stoppedBy === 'erase' && !!state.firstDay && !state.hasRecords;
// Whether a sync asked for when the last one that worked was at `last` has worked.
export const worked = (state, last) => !!state.lastSyncAt && state.lastSyncAt !== last;
export const why = state => !state || !state.connected ? 'The key was removed.' : state.stoppedBy || state.trouble ? `${standing(state)}.` : 'The sync did not finish. TopEnd tries again by itself.';
export const SYNCED = ['Synced', 'Today and yesterday are as Garmin has them now.'];

// ---------- the block ----------
const busy = () => !!wait || syncing(G);
const err = (id, text) => text ? `<p class="ca-err" id="${id}-e" role="alert">${text}</p>` : '';
const field = (id, label, input, hint, e) => `<div class="te-field"><label for="${id}">${label}</label>${input}<span class="te-small te-soft" id="${id}-h">${hint}</span>${err(id, e)}</div>`;
const told = (id, e) => ` aria-describedby="${id}-h${e ? ` ${id}-e` : ''}"${e ? ' aria-invalid="true"' : ''}`;

function formHtml(fresh) {
  const E = F.errs, off = F.busy ? ' readonly' : '';
  return `<form class="sl-form" data-form="key" novalidate>${F.note ? `<div class="s1-note" role="alert"><h3>${F.note[0]}</h3>${small(F.note[1])}</div>` : ''}`
    + field('g-key', 'Garmin key', `<input class="te-input" id="g-key" type="password" autocomplete="off" spellcheck="false"${told('g-key', E.key)}${off}>`, 'TopEnd keeps it in its encrypted database and never shows it again.', E.key)
    + field('g-end', 'Last day of the key', `<input class="te-input" id="g-end" type="date" min="${today(G)}" max="${shift(today(G), LONGEST_KEY)}" value="${esc(F.ends)}"${told('g-end', E.ends)}${off}>`, 'As Garmin shows it. TopEnd reminds you in Settings and on Sleep & training.', E.ends)
    + (fresh ? field('g-first', 'First day to fetch', `<input class="te-input" id="g-first" type="date" max="${today(G)}" value="${esc(F.first)}"${told('g-first', E.first)}${off}>`, 'One year back to start with. An earlier day can be set later.', E.first) : '')
    + `<div class="te-row"><button class="te-btn te-btn--primary" type="submit" id="g-go"${F.busy ? ' aria-disabled="true"' : ''}>${F.busy ? 'Checking the key with Garmin' : fresh ? 'Connect Garmin' : 'Save the new key'}</button>${fresh ? '' : btn('Cancel', 'er-close')}</div></form>`;
}

const keyForm = fresh => `<ol class="sl-steps"><li><span>Open <a class="te-link" id="g-page" href="${KEY_PAGE}" target="_blank" rel="noreferrer">the key page in Garmin Connect</a> and make a key. One year is the longest.</span></li><li><span>Garmin shows the key once. Copy it into the field here${fresh ? '' : ' straight away: Garmin may end the old key when you make a new one'}.</span></li></ol>${formHtml(fresh)}`;

const wrap = html => `<section class="blk" aria-labelledby="ga-h"><h2 class="heading" id="ga-h" tabindex="-1">Garmin</h2>${html}</section>`;
const note = (title, text) => `<section class="s1-note" aria-labelledby="gn-h"><h2 id="gn-h">${title}</h2>${small(text)}<div class="te-row">${btn('Enter a new key', 'ga-key', ' te-btn--primary te-btn--small')}</div></section>`;

function cutOff(rest) {
  if (host.state === 'home') return '';
  return small(`${host.state === 'offline' ? 'No connection.' : `${NO_SERVER}.`} ${rest}`);
}

function unknownHtml() {
  if (host.state === 'offline') return wrap(small('How the sync stands shows when you’re back online.'));
  if (host.state !== 'home') return wrap(small('How the sync stands shows when TopEnd can reach its server.'));
  if (failed) return wrap(small('How the sync stands could not load.') + `<div class="te-row">${btn('Load again', 'ga-reload', ' te-btn--small')}</div>`);
  return wrap('<div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--band"></div></div>');
}

function connectHtml() {
  const rest = erased(G) ? ' The key is deleted, and nothing is fetched until you connect again.' : G.lastSyncAt ? ` What is saved stays. The last sync was ${when(G.lastSyncAt, G)}.` : '';
  return wrap(small(`TopEnd reads your sleep, recovery and activities with a key you make in Garmin. It never sees your Garmin password.${rest}`) + cutOff('What you enter stays here.') + keyForm(true));
}

function connectedHtml() {
  const refused = G.trouble === 'refused', near = keyEnd(G);
  const sync = G.stoppedBy ? btn('Start again', 'ga-first', ' te-btn--primary') : canSync(G) ? btn(busy() ? 'Syncing with Garmin' : 'Sync now', 'ga-sync', ' te-btn--primary', busy() ? ' aria-disabled="true"' : '') : '';
  return (refused ? note(REFUSED_KEY[0], `${REFUSED_KEY[1]} Make a new one and enter it here. What is saved stays.`) : near ? note(...near) : '')
    + wrap(`<dl class="te-lines">${line('Sync', standing(G))}${line('Last sync that worked', G.lastSyncAt ? when(G.lastSyncAt, G) : 'None yet')}${line('First day', onDate(G.firstDay))}${line('Last day of the key', onDate(G.lastDay))}</dl>${cutOff('This is how the sync last stood.')}`
      + `<div class="te-row">${sync}${near || refused ? '' : btn('Enter a new key', 'ga-key')}${G.stoppedBy || refused ? '' : link('Set an earlier first day', 'ga-first')}${link('Remove the key', 'ga-remove')}</div>`);
}

const seen = () => JSON.stringify([G, G && today(G), failed, none, !!wait, host.state]);

export function html() {
  drawn = seen();
  if (G && !G.connected && F.first === null) F.first = yearBack();
  return `<div class="ga-part" id="se-garmin">${none ? '' : !G ? unknownHtml() : G.connected ? connectedHtml() : connectHtml()}</div>`;
}

// Drawn in its place, and only when something changed: the owner may be typing.
function draw() {
  const at = host.root && host.root.isConnected && host.root.querySelector('#se-garmin');
  if (!at || seen() === drawn) return;
  const on = keyOf(document.activeElement, at), key = keyIn(at);
  at.outerHTML = html();
  putKey(host.root, key);
  if (on) (host.root.querySelector(on) || host.root.querySelector('#s1-h')).focus({preventScroll: true});
}

// ---------- the key's field ----------
export const keyIn = el => el?.querySelector('#g-key')?.value || '';
export function putKey(el, key) {
  const input = el.querySelector('#g-key');
  if (input) input.value = key;
}

const formOnPage = () => document.querySelector('form[data-form="key"]');

function drawForm(focus = '') {
  const old = formOnPage();
  if (!old) return;
  const box = old.parentElement, on = keyOf(document.activeElement, old), key = keyIn(old);
  old.outerHTML = formHtml(!old.closest('dialog'));
  putKey(box, key);
  if (focus || on) box.querySelector(focus || on)?.focus({preventScroll: !focus});
}

// ---------- the calls ----------
async function send(path, method, payload) {
  try {
    const res = await host.ctx.api(BASE + path, {method, timeout: TIMEOUT, ...(payload ? {headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)} : {})});
    return {status: res.status, body: await res.json().catch(() => null)};
  } catch (e) {
    if (e instanceof host.ctx.SignedOut) throw e;
    return {status: 0, body: null};
  }
}

// Answers the state, or null when it can't be told. An answer that a later one has overtaken is dropped.
async function read() {
  const own = ++turn;
  asked = true;
  let status = 0, body = null;
  try {
    const res = await host.ctx.api(BASE);
    ({status} = res);
    if (res.ok) body = await res.json();
  } catch (e) {
    if (e instanceof host.ctx.SignedOut) throw e;
  }
  if (own !== turn) return G;
  if (body) { take(body); return body; }
  if (stale || status === 409) G = null;
  stale = false;
  none = status === 409;
  failed = !G && !none;
  draw();
  plan();
  return null;
}

function take(state) {
  turn++;
  G = state;
  failed = none = stale = false;
  answered = true;
  const say = ended();
  draw();
  host.drawn();
  if (say) say();
  plan();
}

const open = () => host.state === 'home' && !!host.root && host.root.isConnected;

// While a sync runs the state is asked for again, for as long as Settings is open.
function plan() {
  clearTimeout(timer);
  if (G && G.running && open()) timer = setTimeout(() => { if (open()) quietly(read)(); }, POLL);
}

// A sign-in that ended has put its own screen up.
const quietly = work => async (...given) => {
  try {
    await work(...given);
  } catch (e) {
    if (!(e instanceof host.ctx.SignedOut)) throw e;
  }
};

// ---------- the messages ----------
const tell = (title, text, from = '') => host.tell('garmin', title, text, true, from);

// Answers the message for what the owner waited for, once it has ended.
function ended() {
  if (!wait || !wait.sent) return null;
  const connect = wait.kind === 'connect', arrived = worked(G, wait.last) || (connect && !!G.reachedDay && G.trouble !== 'part');
  if (G.running && !arrived) return null;
  wait = null;
  if (connect && G.connected) return () => tell('Garmin is connected', !arrived ? why(G) : `Today and yesterday are here.${G.firstDay < shift(today(G), -1) ? ' Earlier days follow by themselves.' : ''}`);
  return arrived ? () => tell(...SYNCED, '[data-act="ga-sync"]') : () => tell('Not synced', why(G), '[data-act="ga-sync"]');
}

// What an undo of this part says about the sync; empty when it has nothing to add.
export async function undoneText(part) {
  if (part !== 'sleep' && part !== 'all') return '';
  const now = await read(), nights = 'Your nights and activities are back.';
  if (now && !now.connected && now.firstDay) return 'The records are back. Connect Garmin again to go on.';
  if (now && now.connected && now.stoppedBy) return `${part === 'all' ? 'The records are back.' : nights} The sync is still stopped: start it again above.`;
  return part === 'all' ? '' : nights;
}

// ---------- the sheets ----------
function sheet(title, body) {
  const back = keyOf(document.activeElement, host.root), box = host.open(title, body);
  box.addEventListener('submit', onSubmit);
  box.addEventListener('input', onInput);
  // A redraw behind the sheet may have replaced the control it came from.
  box.addEventListener('close', () => {
    if (document.activeElement === document.body) ((back && host.root.querySelector(back)) || host.root.querySelector('#s1-h'))?.focus({preventScroll: true});
  });
  return box;
}

function askKey() {
  F = blank();
  sheet('A new Garmin key', keyForm(false));
}

function askFirst() {
  const stopped = !!G.stoppedBy, now = today(G);
  const text = !stopped ? `Now it is ${onDate(G.firstDay)}. TopEnd fetches the days in between. Days it has saved stay as they are.`
    : `TopEnd fetches from this day on.${G.stoppedBy === 'erase' && !G.hasRecords ? ' If you also undo the erase, days fetched since keep their newer record.' : ''}`;
  sheet(stopped ? 'Start the sync again' : 'Set an earlier first day', `<form class="te-stack" data-form="first"><div class="te-field"><label for="fd">First day to fetch</label><input class="te-input" id="fd" type="date" required min="${EARLIEST}" max="${stopped ? now : shift(G.firstDay, -1)}" value="${stopped ? G.firstDay || yearBack() : ''}"></div>${small(text)}<div class="te-row"><button class="te-btn te-btn--primary" type="submit">Start fetching</button></div></form>`);
}

function askRemove() {
  const box = sheet('Remove the Garmin key?', `<p>The sync stops. Your saved nights and activities stay.</p>${small('TopEnd deletes the key at once; encrypted backups keep it, normally for seven days. Remove it in Garmin Connect too, so that it opens nothing any more.')}<div class="te-row">${btn('Remove the key', 'ga-remove-yes', ' te-btn--danger')}${btn('Keep it', 'er-close', ' te-btn--primary')}</div>`);
  box.addEventListener('click', e => { if (e.target.closest('[data-act="ga-remove-yes"]')) { box.close(); quietly(remove)(); } });
}

// ---------- what the owner does ----------
function wrong(key, fresh) {
  const now = today(G), errs = {};
  if (!key) errs.key = 'Paste the key from Garmin.';
  if (!F.ends) errs.ends = 'Enter the last day Garmin shows for the key.';
  else if (F.ends < now) errs.ends = 'That day is over. Make a new key in Garmin.';
  else if (F.ends > shift(now, LONGEST_KEY)) errs.ends = 'One year is the longest. Enter the day Garmin shows.';
  if (fresh && !F.first) errs.first = 'Pick the first day to fetch.';
  else if (fresh && (F.first > now || F.first < EARLIEST)) errs.first = `Pick a day from ${onDate(EARLIEST)} to today.`;
  return errs;
}

const REFUSED = {
  key: {key: 'Paste the key from Garmin.'},
  refused: {key: 'Garmin does not accept this key. Copy it again, or make a new one.'},
  lastDay: {ends: 'Enter the last day Garmin shows for the key.'},
  firstDay: {first: 'Pick the first day to fetch.'},
};
const FIELD = {key: '#g-key', ends: '#g-end', first: '#g-first'};
const GARMIN_DOWN = ['Garmin could not be reached', 'Nothing is saved, and your entries stay here. Try again in a few minutes.'];
const OFFLINE = ['No connection', 'Nothing is saved, and your entries stay here. Try again when you’re back online.'];
const SERVER_DOWN = [NO_SERVER, 'Nothing is saved, and your entries stay here. Try again in a few minutes.'];
const UNSURE = [NO_SERVER, 'TopEnd can’t tell yet whether the key is saved. Your entries stay here: try again in a few minutes.'];

async function enterKey(form) {
  const own = F, fresh = !form.closest('dialog'), key = keyIn(form).trim(), was = G, mine = era;
  if (own.busy) return;
  own.note = null;
  own.errs = wrong(key, fresh);
  const bad = Object.keys(own.errs)[0];
  if (bad) { drawForm(FIELD[bad]); return; }
  if (!navigator.onLine) { own.note = OFFLINE; drawForm(); return; }
  own.busy = true;
  drawForm();
  host.ctx.say('Checking the key with Garmin.');
  let {status, body} = await send('/key', 'POST', {key, lastDay: own.ends, ...(fresh ? {firstDay: own.first} : {})});
  if (mine !== era) { if (asked) await read(); return; }
  let unsure = false;
  if (status === 0 || (status === 200 && !body)) {
    const now = await read();
    if (mine !== era) return;
    if (now && now.connected && (status === 200 || (fresh ? !was.connected : now.lastDay === own.ends && was.lastDay !== own.ends))) { status = 200; body = now; }
    else unsure = !now || (!fresh && was.lastDay === own.ends);
  }
  own.busy = false;
  if (status === 200) { keySaved(body, fresh, was, own); return; }
  own.errs = (status === 422 && body && REFUSED[body.code]) || {};
  const at = FIELD[Object.keys(own.errs)[0]];
  if (!at) own.note = status === 503 && body && body.code === 'unreachable' ? GARMIN_DOWN : unsure ? UNSURE : SERVER_DOWN;
  if (F === own && formOnPage()) drawForm(at);
  else tell(fresh ? 'Garmin is not connected' : 'The new key is not saved', at ? Object.values(own.errs)[0] : `${own.note[0]}.`);
}

function keySaved(state, fresh, was, own) {
  if (F === own) {
    const form = formOnPage();
    if (form) putKey(form, '');
    if (form?.closest('dialog')) host.shut();
    F = blank();
  }
  if (fresh) {
    wait = {kind: 'connect', last: was.lastSyncAt, sent: true};
    host.ctx.say('Syncing with Garmin.');
  }
  take(state);
  if (!fresh) tell('The new key is saved', state.stoppedBy ? 'The sync is still stopped: start it again above.' : 'The sync goes on.');
}

async function setFirst(form) {
  const go = form.querySelector('[type="submit"]'), firstDay = form.querySelector('#fd').value, mine = era;
  if (go.getAttribute('aria-disabled') === 'true') return;
  go.setAttribute('aria-disabled', 'true');
  let {status, body} = await send('/first-day', 'POST', {firstDay});
  if (mine !== era) return;
  if (status !== 200 || !body) {
    const now = await read();
    if (mine !== era) return;
    if (now && now.connected && now.firstDay === firstDay && !now.stoppedBy) { status = 200; body = now; }
  }
  if (status === 200 && body) {
    if (form.isConnected) host.shut();
    take(body);
    if (body.trouble === 'refused') tell('Not syncing', 'Garmin does not accept the key. Enter a new one.');
    else tell('Fetching started', `TopEnd goes back to ${onDate(firstDay)} by itself.`);
    return;
  }
  const text = status === 422 ? 'Pick an earlier day.' : status === 409 ? 'Garmin is not connected any more.' : `${NO_SERVER}. Try again.`;
  if (!form.isConnected) { tell('Not started', text); return; }
  go.removeAttribute('aria-disabled');
  const input = form.querySelector('#fd');
  form.querySelector('#fd-e')?.remove();
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', 'fd-e');
  input.insertAdjacentHTML('afterend', err('fd', text));
  input.focus();
}

async function remove() {
  const mine = era, {status} = await send('/key', 'DELETE');
  if (mine !== era) return;
  if (status === 204) {
    F = blank();
    wait = null;
    take({...G, connected: false, lastDay: null, reachedDay: null, trouble: null, missing: [], againAt: null, running: false});
  }
  const now = await read();
  if (mine !== era) return;
  if (status === 204 || (now && !now.connected)) tell('Key removed', 'The sync is stopped. What is saved stays.');
  else tell('Key not removed', `${NO_SERVER}. Try again.`, '[data-act="ga-remove"]');
}

async function syncNow() {
  const own = {kind: 'sync', last: G.lastSyncAt, sent: false}, mine = era;
  wait = own;
  draw();
  host.ctx.say('Syncing with Garmin.');
  const {status, body} = await send('/sync', 'POST');
  if (mine !== era || wait !== own) return;
  own.sent = status === 202;
  if (own.sent && body) { take(body); return; }
  const now = await read();
  if (mine !== era || wait !== own) return;
  if (now && now.running && (own.sent || status === 0)) { own.sent = true; return; }
  wait = null;
  draw();
  tell('Not synced', now && status === 409 ? why(G) : `${NO_SERVER}. Try again.`, '[data-act="ga-sync"]');
}

const free = act => el => { if (el.getAttribute('aria-disabled') !== 'true') act(); };
export const ACTS = {
  'ga-key': askKey,
  'ga-first': askFirst,
  'ga-remove': askRemove,
  'ga-sync': free(() => quietly(syncNow)()),
  'ga-reload': () => { failed = false; draw(); quietly(read)(); },
};

export function onSubmit(e) {
  const kind = e.target.dataset.form;
  if (kind !== 'key' && kind !== 'first') return;
  e.preventDefault();
  quietly(kind === 'key' ? enterKey : setFirst)(e.target);
}

export function onInput(e) {
  const at = {'g-end': 'ends', 'g-first': 'first'}[e.target.id];
  if (at) F[at] = e.target.value;
}

// ---------- Settings' side ----------
export const known = () => answered;

export function mount({opened = false, reload = false} = {}) {
  if (opened) { F = blank(); wait = null; asked = answered = false; }
  if (host.state === 'home' && (reload || !asked)) quietly(read)();
}

export function reset() {
  clearTimeout(timer);
  if (host.root) putKey(host.root, '');
  turn++;
  era++;
  G = wait = null;
  F = blank();
  asked = answered = failed = none = stale = false;
}

// After an erase or an undo: the sync may stand differently now.
export function forget() {
  era++;
  wait = null;
  if (F.busy) { F.busy = false; drawForm(); }
  stale = true;
  if (open()) quietly(read)();
  else { G = null; asked = false; }
}
