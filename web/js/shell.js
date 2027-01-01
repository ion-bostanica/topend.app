import {wordmark} from './signin.js';
import * as today from './today.js';
import * as nutrition from './nutrition.js';
import * as sleep from './sleep.js';
import * as week from './week.js';
import * as dayPlan from './day-plan.js';
import * as rules from './rules.js';
import * as goals from './goals.js';
import * as dependency from './dependency.js';
import * as care from './care.js';
import * as onboarding from './onboarding.js';
import * as settings from './settings.js';
import * as pending from './pending.js';
import {keyOf, applyVars, plural} from './log.js';

export const STEPS = ['Foundation', 'Meals and targets', 'Medication, supplements and care', 'Sleep and training', 'Goals, habits and dependencies', 'Training and day plans', 'Dashboards'];
const LIVE_STEPS = 6;
export const PARTS = [['today', 'Today'], ['nutrition', 'Nutrition'], ['sleep', 'Body'], ['goals', 'Goals'], ['more', 'More']];
// The + of the tab bar stands after this many parts.
const BEFORE_PLUS = 2;
const UNDER = {day: 'today', week: 'sleep', rules: 'sleep', goal: 'goals', habit: 'goals', 'goal-form': 'goals', 'habit-form': 'goals', care: 'more', form: 'more', dependency: 'more', 'track-form': 'more', settings: 'more'};
export const OPENS_ON = 'today';
// The element each view is drawn in, and the module that draws it. The day plan stands under Today, one week plan by itself under Body. The plan form is care's second view; one goal, one habit and their forms are views of goals, the form for a track one of dependency.
const SCREENS = {today: ['td-part', today], day: ['dy-part', dayPlan], nutrition: ['nu-part', nutrition], sleep: ['sl-part', sleep], week: ['wk-part', week], rules: ['ru-part', rules], goals: ['go-part', goals], goal: ['go-part', goals], habit: ['go-part', goals], 'goal-form': ['go-part', goals], 'habit-form': ['go-part', goals], care: ['ca-part', care], form: ['ca-part', care], dependency: ['dp-part', dependency], 'track-form': ['dp-part', dependency], settings: ['se-part', settings]};
export const OFFLINE = 'No connection. Nothing is sent until you’re back online.';
export const UNREACHABLE = 'TopEnd can’t reach its server.';
const EMAIL = 'topend.email';
const DISMISSED = 'topend.installDismissed';

const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage off: nothing is remembered */ } },
  drop: k => { try { localStorage.removeItem(k); } catch { /* storage off */ } },
};

const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const wbr = s => esc(s).replace('@', '@<wbr>');
const btn = (label, act, cls = ' te-btn--primary') => `<button class="te-btn${cls}" type="button" data-act="${act}">${label}</button>`;

export function standalone() {
  return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
}

export function iosSafari(ua = navigator.userAgent) {
  return /iP(hone|ad|od)/.test(ua) && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

let ctx = null;
let screenCtx = null;
let root = null;
let state = 'home';
let view = OPENS_ON;
let arg = null;
let counts = '';
let log = null;
let logMounted = null;
let wired = false;
let profile = 'unknown';

function installKind() {
  if (state !== 'home' || store.get(DISMISSED) === '1' || standalone()) return null;
  if (ctx.install.prompt) return 'prompt';
  return iosSafari() ? 'ios' : null;
}

function noteHtml() {
  if (state === 'unreachable') {
    return `<section class="s1-note" aria-labelledby="nt-h"><h2 id="nt-h">${UNREACHABLE}</h2><p class="te-small te-soft">What you capture waits on this device.</p><div class="te-row">${btn('Try again', 'retry', ' te-btn--primary te-btn--small')}</div></section>`;
  }
  const kind = installKind();
  if (!kind) return '';
  const text = kind === 'prompt' ? 'Open it from your home screen or dock, like any other app.' : 'Share → Add to Home Screen';
  return `<section class="s1-note s1-note--glow" aria-labelledby="nt-h"><h2 id="nt-h">Install TopEnd</h2><p class="te-small">${text}</p><div class="te-row">${kind === 'prompt' ? btn('Install', 'install', ' te-btn--primary te-btn--small') : ''}${btn('Not now', 'notnow', ' te-btn--small')}</div></section>`;
}

function mainHtml() {
  if (view === 'log') return '';
  if (state === 'loading') {
    return '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--hello"></div><div class="s1-skel s1-skel--line"></div><div class="s1-skel s1-skel--ring"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div></div></section>';
  }
  if (view === 'more') return `<div class="nu-part">${moreHtml()}</div>`;
  return `${view === 'today' || view === 'nutrition' ? noteHtml() : ''}<div class="nu-part" id="${SCREENS[view][0]}"></div>`;
}

const countHtml = () => counts && state === 'home' ? `<small>${counts}</small>` : '';

function moreHtml() {
  const band = (id, title, sub) => `<button class="te-band" type="button" data-act="part" data-id="${id}"><span><b>${title}</b>${sub}</span><span></span></button>`;
  const at = i => i < LIVE_STEPS ? ['Live', 1] : i === LIVE_STEPS ? ['Next', 0.12] : ['Ahead', 0];
  const steps = STEPS.map((t, i) => `<li class="te-band" data-v="--lv:${at(i)[1]}"><span><b>${t}</b><small>${at(i)[0]}</small></span><span><small>Step ${i + 1}</small></span></li>`).join('');
  return '<header class="top"><h1 class="title" id="s1-h" tabindex="-1">More</h1><p class="te-small te-soft">Everything else, each at its level.</p></header>'
    + `<div class="mo-grid"><nav class="te-bands" aria-label="More screens">${band('care', 'Plans and care', countHtml())}${band('dependency', 'Dependency tracking', '<small>Private: its names show in there only</small>')}${band('settings', 'Settings', '<small>Targets, body weight, fasting windows, Garmin, your data</small>')}</nav>`
    + `<section class="te-stack" aria-labelledby="st-h"><div class="blk"><h2 class="heading" id="st-h">The first release</h2><p class="te-small te-soft">${LIVE_STEPS} of ${STEPS.length} steps are live. ${STEPS[LIVE_STEPS]} come next.</p></div><ul class="te-bands">${steps}</ul></section></div>`;
}

let countsAsked = 0;
// Written into the band, not by a redraw: the owner may be on a control. Without an answer the band has no count.
async function readCounts() {
  const asked = ++countsAsked;
  let plans = null;
  try {
    const res = await screenCtx.api('/api/care/plans');
    if (res.ok) ({plans} = await res.json());
  } catch { /* no answer: no count */ }
  if (asked !== countsAsked) return;
  const live = Array.isArray(plans) ? plans.filter(p => !p.ended) : null, routines = live ? live.filter(p => p.kind === 'routine').length : 0;
  counts = live ? `${plural(live.length - routines, 'plan', 'plans')} and ${plural(routines, 'routine', 'routines')}` : '';
  const band = view === 'more' && root.querySelector('.mo-grid [data-id="care"] > span');
  if (!band) return;
  band.querySelector('small')?.remove();
  band.insertAdjacentHTML('beforeend', countHtml());
}

const offHtml = () => state === 'offline' ? `<p class="s1-off"><span>${OFFLINE}</span></p>` : '';

function frameHtml() {
  const email = ctx.email;
  const init = email ? esc(email[0].toUpperCase()) : '';
  const name = email ? `Account, signed in as ${esc(email)}` : 'Account';
  const at = UNDER[view] || view;
  const nav = PARTS.map(([id, label]) => `<li><button type="button" data-act="part" data-id="${id}"${at === id ? ' aria-current="page"' : ''}><span>${label}</span></button></li>`).join('');
  const plus = `<button class="tab-log" type="button" data-act="log-open" aria-label="Log a meal"${view === 'log' ? ' aria-current="page"' : ''}>+</button>`;
  const tab = ([id, label]) => `<button type="button" data-act="part" data-id="${id}"${at === id ? ' aria-current="page"' : ''}>${label}</button>`;
  const tabs = PARTS.map(tab);
  tabs.splice(BEFORE_PLUS, 0, plus);
  return offHtml()
    + `<header class="s1-bar">${wordmark('gwBar')}<button class="s1-who" type="button" data-act="acct" aria-haspopup="dialog" aria-label="${name}">${init}</button></header>`
    + `<nav class="s1-side" aria-label="Main">${wordmark('gwSide')}<ul class="s1-nav">${nav}</ul>${plus}<button class="s1-who" type="button" data-act="acct" aria-haspopup="dialog"><i aria-hidden="true">${init}</i><span>${email ? `<span class="te-sr">Account, signed in as </span>${wbr(email)}` : 'Account'}</span></button></nav>`
    + `<div class="s1-main s1-main--wide" tabindex="0">${mainHtml()}</div>`
    + `<nav class="te-nav s1-tabs" aria-label="Main">${tabs.join('')}</nav>`;
}

const SAY = {today: 'Today', day: 'My day', nutrition: 'Nutrition', sleep: 'Body', rules: 'Plan rules', goals: 'Goals', more: 'More', care: 'Plans and care', dependency: 'Dependency tracking', settings: 'Settings', onboarding: 'Set up TopEnd'};
const ANNOUNCE = {offline: OFFLINE, unreachable: UNREACHABLE, loading: 'Loading'};

function onboarded() {
  profile = 'known';
  view = OPENS_ON;
  show('home');
}

// Onboarding scrolls as a whole; the other views scroll inside the frame.
const paneOf = app => app.querySelector('.s1-main') || app;

// The views that may show the names of what is tracked (R149).
const isPrivate = name => SCREENS[name]?.[1] === dependency;

function render({focus = false, opened = false, reload = false} = {}) {
  const setup = view === 'onboarding', was = document.activeElement, key = keyOf(was);
  const old = live();
  if (isPrivate(old?.dataset.view) && !isPrivate(view)) dependency.leave();
  const scroll = !focus && old && old.dataset.view === view ? paneOf(old).scrollTop : 0;
  const app = document.createElement('div');
  app.className = `s1 s1-app${setup ? ' s1-app--ob' : ''}`;
  app.dataset.state = state;
  app.dataset.view = view;
  app.innerHTML = setup ? `${offHtml()}<div class="ob-wrap" id="ob-part"></div>` : frameHtml();
  applyVars(app);
  app.addEventListener('click', onClick);
  settings.redraw(() => root.replaceChildren(app));
  mountView(app, {focus, state, opened, reload, view, arg});
  const heading = app.querySelector('#s1-h, #lg-h') || paneOf(app);
  const same = was && was.matches('.s1-main') ? app.querySelector('.s1-main') : seen(app, key);
  if (focus) { if (view !== 'log') heading.focus({preventScroll: true}); }
  else if (was && !was.isConnected) (same || heading).focus({preventScroll: true});
  if (scroll) paneOf(app).scrollTop = scroll;
}

function mountView(app, options) {
  if (view === 'onboarding') { onboarding.mount(app.querySelector('#ob-part'), screenCtx, options); return; }
  if (view === 'log') { if (log) logMounted = log.mount(app.querySelector('.s1-main'), screenCtx, options); return; }
  if (state === 'loading') return;
  if (view === 'more') { if (state === 'home' && (options.focus || options.reload)) readCounts(); return; }
  const [id, screen] = SCREENS[view];
  screen.mount(app.querySelector('#' + id), screenCtx, options);
}

const seen = (el, key) => key ? [...el.querySelectorAll(key)].find(b => b.getClientRects().length) : null;

// opened: the owner went to this part. Without it a redraw, such as a reconnect, keeps an open edit.
function show(next, {focus = true, opened = false, reload = false} = {}) {
  state = next;
  render({focus, opened, reload});
  if (view !== 'log' || ANNOUNCE[state]) ctx.say(ANNOUNCE[state] || SAY[view] || root.querySelector('#s1-h')?.textContent || '');
}

// What every screen gets. A 401 has put the sign-in screen up by the time it is thrown, so nothing read before it may stay.
function contextOf(app) {
  const api = async (...call) => {
    try {
      return await app.api(...call);
    } catch (e) {
      if (e instanceof app.SignedOut) dropAll();
      throw e;
    }
  };
  return {api, SignedOut: app.SignedOut, TimedOut: app.TimedOut, say: app.say, toast, openSheet, closeSheet: closeAccount, go, unsent: kinds => pending.list(kinds), resend, erased, undone, wrote: nutrition.wrote, done: onboarded, home: () => go('nutrition')};
}

function forget(part) {
  for (const screen of [today, nutrition, sleep, week, dayPlan, rules, goals, dependency, care, settings]) screen.forget(part);
  counts = '';
  countsAsked++;
  if (view === 'more' && state === 'home') readCounts();
}

// An open proposal goes only with the meals: no other erase, and no undo, takes it from the store.
function erased(part) {
  forget(part);
  if (log && (part === 'meals' || part === 'all')) log.forget(part);
}

function undone(part) {
  forget(part);
  if (view === 'onboarding') onboarded();
}

// The device's own list of the day is gone (app.js).
export function listDropped() {
  today.forget('care');
}

function dropAll() {
  closeAccount({restore: false});
  for (const screen of [today, nutrition, sleep, week, dayPlan, rules, goals, dependency, care, onboarding, settings]) screen.reset();
  if (log) (log.reset || log.forget)();
  document.getElementById('toasts')?.remove();
  measure();
  counts = '';
  countsAsked++;
  arg = null;
  profile = 'unknown';
}

// before: what the screen that sends it said last; it is said again with the first words of the log screen.
async function resend(id, before = '') {
  await openLog(before);
  if (view !== 'log') return;
  await logMounted;
  log.resend(id, before);
}

async function openLog(before = '') {
  try {
    log = log || await import('./log.js');
  } catch {
    ctx.say(before ? `${before} ${UNREACHABLE}` : UNREACHABLE);
    return;
  }
  log.again();
  view = 'log';
  render({focus: true});
}

// quiet: the connection came back by itself, so the screen stays, with its focus and scroll, until the answer.
async function ask({quiet = false} = {}) {
  if (!quiet) show('loading');
  const answer = await ctx.askMe();
  if (answer.state === 'signedout') { dropAll(); return; }
  if (answer.me) remember(answer.me);
  const settingUp = view === 'onboarding';
  if (answer.state === 'home' && !(await gate())) return;
  show(answer.state, {focus: !quiet || settingUp !== (view === 'onboarding'), reload: true});
}

// R84: no profile yet, so onboarding comes before the first screen. Any other answer leaves the shell as it is.
async function gate() {
  if (profile === 'known') return true;
  let res = null;
  try {
    res = await screenCtx.api('/api/nutrition/profile');
  } catch (e) {
    if (e instanceof ctx.SignedOut) return false;
  }
  if (res && res.ok) profile = 'known';
  if (res && res.status === 404) view = 'onboarding';
  else if (view === 'onboarding') view = OPENS_ON;
  return true;
}

// given: what the next screen is asked to show, such as the plan to change. It stays while that screen does.
function go(next, given = null) {
  arg = given;
  view = PARTS.some(([id]) => id === next) || UNDER[next] ? next : OPENS_ON;
  show(state === 'loading' ? 'home' : state, {opened: true});
}

function remember(me) {
  if (me && me.email) { ctx.email = me.email; store.set(EMAIL, me.email); }
}

// ---------- messages ----------
const SIDE = matchMedia('(min-width: 900px)');
const GAP = 8;
const sizes = new ResizeObserver(() => measure());

// The page leaves room for all the messages that stand (kit.css).
function measure() {
  document.documentElement.style.setProperty('--said', `${document.getElementById('toasts')?.offsetHeight || 0}px`);
}

// One message per id, in plain text; without a title the message goes. `from` finds the control it came from, which gets the focus on Close.
function toast(id, title = '', text = '', done = false, from = '') {
  let box = document.getElementById('toasts');
  if (!box) {
    if (!title) return;
    box = Object.assign(document.createElement('div'), {id: 'toasts', className: 'toasts'});
    document.body.append(box);
    sizes.observe(box);
  }
  const row = seen(root, from)?.closest('.te-row'), at = row?.getBoundingClientRect(), shown = at && at.bottom > 0 && at.top < innerHeight;
  box.querySelector(`[data-job="${CSS.escape(id)}"]`)?.remove();
  if (title) {
    const el = document.createElement('div');
    el.className = `te-toast${done ? ' te-toast--done' : ''}`;
    el.dataset.job = id;
    el.innerHTML = `<div class="te-toast__top"><strong></strong></div><div class="te-toast__top"><span class="te-small"></span>${done ? '<button class="te-link" type="button">Close</button>' : ''}</div>`;
    el.querySelector('strong').textContent = title;
    el.querySelector('.te-small').textContent = text;
    el.querySelector('button')?.addEventListener('click', () => {
      el.remove();
      measure();
      (seen(root, from) || root.querySelector('#s1-h, #lg-h'))?.focus({preventScroll: true});
    });
    box.append(el);
  }
  measure();
  const on = document.activeElement;
  if (title && shown && (on === document.body || row.contains(on))) uncover(row, box);
}

// Scrolls a row the messages cover, or pushed under the tab bar, back into view: below them on a phone, above them beside the side rail.
function uncover(row, box) {
  const main = row.closest('.s1-main'), at = row.getBoundingClientRect(), said = box.getBoundingClientRect();
  if (at.right <= said.left || at.left >= said.right) return;
  const top = SIDE.matches ? main.getBoundingClientRect().top : said.bottom + GAP;
  const end = (SIDE.matches ? said : root.querySelector('.s1-tabs').getBoundingClientRect()).top - GAP;
  if (at.top < top) main.scrollTop += at.top - top;
  else if (at.bottom > end) main.scrollTop += Math.min(at.bottom - end, at.top - top);
}

// ---------- the sheet ----------
let lastFocus = null;
let lastKey = '';
const sheet = () => document.getElementById('sheet');

// side: on a laptop the sheet stands beside the page's right column instead of over the page (kit.css).
function openSheet(title, body, {side = false} = {}) {
  const wrap = sheet();
  if (wrap.hidden) { lastFocus = document.activeElement; lastKey = keyOf(lastFocus); }
  wrap.classList.toggle('sheet-wrap--side', side);
  root.classList.toggle('has-side', side);
  wrap.innerHTML = `<div class="sheet te-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-t"><div class="te-row te-row--between"><h2 class="heading" id="sheet-t">${title}</h2><button class="te-btn te-btn--small" type="button" id="sheet-x" data-act="close">Close</button></div>${body}</div>`;
  wrap.hidden = false;
  root.inert = true;
  wrap.querySelector('#sheet-x').focus();
  return wrap.firstElementChild;
}

function openAccount() {
  const box = openSheet('Signed in', '<p class="s1-mail"></p><div class="te-row">' + btn('Sign out', 'signout', '') + '</div>');
  const mail = box.querySelector('.s1-mail');
  if (ctx.email) mail.innerHTML = wbr(ctx.email); else mail.remove();
}

function closeAccount({restore = true} = {}) {
  const wrap = sheet();
  if (wrap.hidden) return;
  wrap.hidden = true;
  wrap.innerHTML = '';
  root.inert = false;
  root.classList.remove('has-side');
  if (!restore) return;
  const back = lastFocus && lastFocus.isConnected ? lastFocus : seen(root, lastKey);
  if (back) back.focus(); else root.querySelector('#s1-h, #lg-h')?.focus({preventScroll: true});
}

async function signOut() {
  closeAccount({restore: false});
  store.drop(EMAIL);
  const done = await ctx.signOut();
  if (done) { ctx.email = ''; dropAll(); return; }
  if (ctx.email) store.set(EMAIL, ctx.email);
  show(navigator.onLine ? 'unreachable' : 'offline');
}

async function onInstall() {
  const prompt = ctx.install.prompt;
  if (!prompt) return;
  ctx.install.prompt = null;
  await prompt.prompt();
  const choice = await prompt.userChoice.catch(() => ({outcome: 'dismissed'}));
  show('home');
  if (choice && choice.outcome === 'accepted') ctx.say('Installed. Open TopEnd from your home screen.');
}

const ACTIONS = {
  acct: openAccount,
  part: b => go(b.dataset.id),
  'log-open': () => openLog(),
  retry: () => ask(),
  install: onInstall,
  notnow: () => { store.set(DISMISSED, '1'); show('home'); },
};

function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && ACTIONS[b.dataset.act]) ACTIONS[b.dataset.act](b);
}

function onSheetClick(e) {
  if (e.target === sheet()) { closeAccount(); return; }
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  if (b.dataset.act === 'close') closeAccount();
  if (b.dataset.act === 'signout') signOut();
}

function live() { return root && root.querySelector('.s1-app'); }

function wire() {
  if (wired) return;
  wired = true;
  sheet().addEventListener('click', onSheetClick);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet().hidden) closeAccount(); });
  addEventListener('online', () => { if (live() && (state === 'offline' || state === 'unreachable')) ask({quiet: true}); });
  addEventListener('offline', () => { if (live() && state !== 'offline') show('offline', {focus: false}); });
  ctx.install.listeners.add(() => { if (live() && state === 'home' && view !== 'onboarding') render(); });
}

export async function renderShell(el, options) {
  root = el;
  ctx = {...options, email: ''};
  screenCtx = contextOf(options);
  view = OPENS_ON;
  dropAll();
  if (options.me) remember(options.me); else ctx.email = store.get(EMAIL) || '';
  wire();
  const first = options.state || 'home';
  if (first === 'home' && !(await gate())) return;
  show(first);
}
