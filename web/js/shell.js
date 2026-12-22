import {wordmark, dayRing} from './signin.js';
import * as nutrition from './nutrition.js';

export const STEPS = ['Foundation', 'Meals and targets', 'Medication, supplements and care', 'Sleep and training', 'Goals, habits and dependencies', 'Training and day plans', 'Dashboards'];
export const PARTS = [['home', 'Home'], ['nutrition', 'Nutrition']];
export const OPENS_ON = 'nutrition';
export const OFFLINE = 'No connection. Nothing is sent until you’re back online.';
export const UNREACHABLE = 'TopEnd can’t reach its server.';
const EMAIL = 'topend.email';
const DISMISSED = 'topend.installDismissed';

const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage off: nothing is remembered */ } },
  drop: k => { try { localStorage.removeItem(k); } catch { /* storage off */ } },
};

export function greeting(d = new Date()) {
  const h = d.getHours();
  return h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 18 ? 'Good afternoon' : 'Good evening';
}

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
let root = null;
let state = 'home';
let view = OPENS_ON;
let log = null;
let logMounted = null;
let arrived = false;
let wired = false;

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

function mainHtml(draw) {
  if (view === 'log') return '';
  if (state === 'loading') {
    return '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--hello"></div><div class="s1-skel s1-skel--line"></div><div class="s1-skel s1-skel--ring"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div></div></section>';
  }
  if (view === 'nutrition') return noteHtml() + '<div class="nu-part" id="nu-part"></div>';
  const bands = STEPS.map((t, i) => `<div class="te-band${draw ? ' te-rise' : ''}" data-lv="${i === 0 ? 1 : i === 1 ? 0.12 : 0}"><span><b>${t}</b><small>${i === 0 ? 'Live' : i === 1 ? 'Next' : 'Ahead'}</small></span><span><small>Step ${i + 1}</small></span></div>`).join('');
  return noteHtml()
    + `<section class="blk"><header class="s1-hello"><h1 class="display" id="s1-h" tabindex="-1">${greeting()}</h1><p>TopEnd is set up. Meals and targets come next.</p></header></section>`
    + `<div class="blk s1-ringbox">${dayRing('rgHome', draw)}<p class="te-small te-soft">Your day on one ring. Meals, care, sleep and training land on it, step by step.</p></div>`
    + `<section class="te-stack" aria-labelledby="st-h"><div class="blk"><h2 class="heading" id="st-h">The first release</h2></div><div class="te-bands">${bands}</div></section>`;
}

function frameHtml(draw) {
  const email = ctx.email;
  const init = email ? esc(email[0].toUpperCase()) : '';
  const name = email ? `Account, signed in as ${esc(email)}` : 'Account';
  const nav = PARTS.map(([id, label]) => `<li><button type="button" data-act="part" data-id="${id}"${view === id ? ' aria-current="page"' : ''}><span>${label}</span></button></li>`).join('');
  const plus = `<button class="tab-log" type="button" data-act="log-open" aria-label="Log a meal"${view === 'log' ? ' aria-current="page"' : ''}>+</button>`;
  const tab = ([id, label]) => `<button type="button" data-act="part" data-id="${id}"${view === id ? ' aria-current="page"' : ''}>${label}</button>`;
  const tabs = PARTS.map(tab);
  tabs.splice(Math.ceil(tabs.length / 2), 0, plus);
  return `${state === 'offline' ? `<p class="s1-off"><span>${OFFLINE}</span></p>` : ''}`
    + `<header class="s1-bar">${wordmark('gwBar')}<button class="s1-who" type="button" data-act="acct" aria-haspopup="dialog" aria-label="${name}">${init}</button></header>`
    + `<nav class="s1-side" aria-label="Main">${wordmark('gwSide')}<ul class="s1-nav">${nav}</ul>${plus}<button class="s1-who" type="button" data-act="acct" aria-haspopup="dialog"><i aria-hidden="true">${init}</i><span>${email ? `<span class="te-sr">Account, signed in as </span>${wbr(email)}` : 'Account'}</span></button></nav>`
    + `<div class="s1-main" tabindex="0">${mainHtml(draw)}</div>`
    + `<nav class="te-nav s1-tabs" aria-label="Main">${tabs.join('')}</nav>`;
}

const ANNOUNCE = {offline: OFFLINE, unreachable: UNREACHABLE, loading: 'Loading'};

function render({focus = false} = {}) {
  const was = document.activeElement;
  const key = was && was.dataset && was.dataset.act ? `[data-act="${was.dataset.act}"]` : '';
  const draw = view === 'home' && !arrived;
  if (view === 'home') arrived = true;
  const app = document.createElement('div');
  app.className = 's1 s1-app';
  app.dataset.state = state;
  app.innerHTML = frameHtml(draw);
  for (const band of app.querySelectorAll('.te-band')) {
    band.style.setProperty('--lv', band.dataset.lv);
    band.style.setProperty('--pv', '0');
    band.style.setProperty('--from', '0');
    band.style.setProperty('--pfrom', '0');
  }
  app.addEventListener('click', onClick);
  root.replaceChildren(app);
  if (view === 'log' && log) logMounted = log.mount(app.querySelector('.s1-main'), logCtx(), {focus});
  const part = app.querySelector('#nu-part');
  if (part) nutrition.mount(part, nutritionCtx(), {focus, state});
  const heading = app.querySelector('#s1-h, #lg-h') || app.querySelector('.s1-main');
  const same = key ? [...app.querySelectorAll(key)].find(b => b.getClientRects().length) : null;
  if (focus) { if (view !== 'log') heading.focus({preventScroll: true}); }
  else if (was && !was.isConnected) (same || heading).focus({preventScroll: true});
}

function show(next, {focus = true} = {}) {
  state = next;
  render({focus});
  if (view !== 'log' || ANNOUNCE[state]) ctx.say(ANNOUNCE[state] || (view === 'nutrition' ? 'Nutrition' : greeting()));
}

function logCtx() {
  return {api: ctx.api, SignedOut: ctx.SignedOut, TimedOut: ctx.TimedOut, say: ctx.say, openSheet, home: () => { view = OPENS_ON; show(state === 'loading' ? 'home' : state); }};
}

function nutritionCtx() {
  return {api: ctx.api, SignedOut: ctx.SignedOut, TimedOut: ctx.TimedOut, say: ctx.say, openSheet, closeSheet: closeAccount, resend};
}

async function resend(id) {
  await openLog();
  if (view !== 'log') return;
  await logMounted;
  root.querySelector(`.s1-main [data-act="lg-send"][data-id="${CSS.escape(id)}"]`)?.click();
}

async function openLog() {
  try {
    log = log || await import('./log.js');
  } catch {
    ctx.say(UNREACHABLE);
    return;
  }
  if (view === 'log') log.again();
  view = 'log';
  render({focus: true});
}

async function ask() {
  show('loading');
  const answer = await ctx.askMe();
  if (answer.state === 'signedout') return;
  if (answer.me) remember(answer.me);
  show(answer.state);
}

function remember(me) {
  if (me && me.email) { ctx.email = me.email; store.set(EMAIL, me.email); }
}

let lastFocus = null;
const sheet = () => document.getElementById('sheet');

function openSheet(title, body) {
  const wrap = sheet();
  if (wrap.hidden) lastFocus = document.activeElement;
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
  if (!restore) return;
  if (lastFocus && lastFocus.isConnected) lastFocus.focus(); else root.querySelector('#s1-h, #lg-h')?.focus({preventScroll: true});
}

async function signOut() {
  closeAccount({restore: false});
  store.drop(EMAIL);
  const done = await ctx.signOut();
  if (done) { ctx.email = ''; return; }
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
  part: b => { view = PARTS.some(([id]) => id === b.dataset.id) ? b.dataset.id : OPENS_ON; show(state === 'loading' ? 'home' : state); },
  'log-open': openLog,
  retry: ask,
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
  addEventListener('online', () => { if (live() && (state === 'offline' || state === 'unreachable')) ask(); });
  addEventListener('offline', () => { if (live() && state !== 'offline') show('offline', {focus: false}); });
  ctx.install.listeners.add(() => { if (live() && state === 'home') render(); });
}

export function renderShell(el, options) {
  root = el;
  ctx = {...options, email: ''};
  arrived = false;
  view = OPENS_ON;
  nutrition.reset();
  if (options.me) remember(options.me); else ctx.email = store.get(EMAIL) || '';
  wire();
  show(options.state || 'home');
}
