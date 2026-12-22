import {renderSignIn, resetSignIn, announcement, wordmark} from './signin.js';

const FLAG = 'topend.signedIn';
const GOOGLE_CHECK = 'https://accounts.google.com/';
const SIGN_IN = '/oauth2/authorization/google';
export const API_TIMEOUT = 10000;

const root = document.getElementById('app');
const live = document.getElementById('live');

export class SignedOut extends Error {}
export class TimedOut extends Error {}

export const install = {prompt: null, listeners: new Set()};
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  install.prompt = e;
  install.listeners.forEach(fn => fn());
});
addEventListener('appinstalled', () => {
  install.prompt = null;
  install.listeners.forEach(fn => fn());
});

export function say(text) {
  if (live.textContent === text) live.textContent = '';
  live.textContent = text;
}

export function readCookie(name) {
  const hit = document.cookie.split('; ').find(c => c.startsWith(name + '='));
  if (!hit) return '';
  const raw = hit.slice(name.length + 1).replace(/^"|"$/g, '');
  try { return decodeURIComponent(raw); } catch { return raw; }
}

export function deleteCookie(name) {
  document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`;
}

const flagSet = () => { try { return localStorage.getItem(FLAG) === '1'; } catch { return false; } };
const setFlag = on => { try { on ? localStorage.setItem(FLAG, '1') : localStorage.removeItem(FLAG); } catch { /* storage off: the app treats every 401 as signed out */ } };

function dropSignInParam() {
  const url = new URL(location.href);
  if (!url.searchParams.has('signin')) return;
  url.searchParams.delete('signin');
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
}

const actions = {
  continue: () => continueWithGoogle(false),
  retry: () => continueWithGoogle(false),
  another: () => continueWithGoogle(true),
  signout: () => {
    deleteCookie('te_refused');
    dropSignInParam();
    setFlag(false);
    showSignIn('out');
  },
};

export function showSignIn(state, {email = '', focus = state !== 'signing'} = {}) {
  renderSignIn(root, state, {email, actions, focus});
  say(announcement(state));
}

export async function api(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers);
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const token = readCookie('XSRF-TOKEN');
    if (token) headers.set('X-XSRF-TOKEN', token);
  }
  const {timeout = API_TIMEOUT, ...rest} = options;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), timeout);
  let res;
  try {
    res = await fetch(path, {...rest, method, headers, credentials: 'same-origin', signal: stop.signal});
  } catch (e) {
    if (stop.signal.aborted) throw new TimedOut();
    throw e;
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401) {
    showSignIn(flagSet() ? 'ended' : 'out');
    throw new SignedOut();
  }
  return res;
}

export async function signOut() {
  let res;
  try {
    res = await api('/logout', {method: 'POST'});
  } catch (e) {
    if (!(e instanceof SignedOut)) return false;
  }
  if (res && !res.ok) return false;
  setFlag(false);
  showSignIn('out');
  return true;
}

export async function askMe() {
  if (!navigator.onLine) return {state: 'offline'};
  let res;
  try {
    res = await api('/api/me');
  } catch (e) {
    if (e instanceof SignedOut) return {state: 'signedout'};
    return {state: navigator.onLine ? 'unreachable' : 'offline'};
  }
  if (!res.ok) return {state: 'unreachable'};
  const me = await res.json().catch(() => ({}));
  setFlag(true);
  return {state: 'home', me};
}

async function googleReachable() {
  if (!navigator.onLine) return false;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 6000);
  try {
    await fetch(GOOGLE_CHECK, {mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: stop.signal});
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function continueWithGoogle(another) {
  showSignIn('signing');
  if (!(await googleReachable())) {
    showSignIn('unavailable');
    return;
  }
  location.assign(SIGN_IN + (another ? '?prompt=select_account' : ''));
}

async function showShell(state, me) {
  resetSignIn();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  try {
    const shell = await import('./shell.js');
    await shell.renderShell(root, {state, me, say, signOut, askMe, install, api, SignedOut, TimedOut});
  } catch {
    const h = document.createElement('h1');
    h.className = 's1-mark';
    h.innerHTML = wordmark('gwApp');
    root.replaceChildren(h);
  }
}

async function start() {
  const signin = new URLSearchParams(location.search).get('signin');
  if (signin === 'refused') {
    const email = readCookie('te_refused');
    deleteCookie('te_refused');
    setFlag(false);
    if (email) { showSignIn('refused', {email}); return; }
    dropSignInParam();
  }
  if (signin === 'unavailable') {
    dropSignInParam();
    showSignIn('unavailable');
    return;
  }
  if (!navigator.onLine) {
    if (flagSet()) showShell('offline', null); else showSignIn('unavailable');
    return;
  }
  showSignIn('signing');
  const answer = await askMe();
  if (answer.state === 'signedout') return;
  if (answer.state === 'home') { showShell('home', answer.me); return; }
  if (flagSet()) { showShell(answer.state, null); return; }
  showSignIn('unavailable');
}

start();
