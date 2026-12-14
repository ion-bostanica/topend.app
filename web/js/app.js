import {renderSignIn, resetSignIn, announcement, wordmark} from './signin.js';

const FLAG = 'topend.signedIn';
const GOOGLE_CHECK = 'https://accounts.google.com/';
const SIGN_IN = '/oauth2/authorization/google';

const root = document.getElementById('app');
const live = document.getElementById('live');

export class SignedOut extends Error {}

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
  const res = await fetch(path, {...options, method, headers, credentials: 'same-origin'});
  if (res.status === 401) {
    showSignIn(flagSet() ? 'ended' : 'out');
    throw new SignedOut();
  }
  return res;
}

export async function signOut() {
  try { await api('/logout', {method: 'POST'}); } catch (e) { if (!(e instanceof SignedOut)) throw e; }
  setFlag(false);
  showSignIn('out');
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

async function showShell(me) {
  resetSignIn();
  try {
    const shell = await import('./shell.js');
    shell.renderShell(root, me, {api, say, signOut});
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
  showSignIn('signing');
  if (!navigator.onLine && !flagSet()) { showSignIn('unavailable'); return; }
  let res;
  try {
    res = await api('/api/me');
  } catch (e) {
    if (e instanceof SignedOut) return;
    if (flagSet()) { showShell(null); return; }
    showSignIn('unavailable');
    return;
  }
  if (!res.ok) { showSignIn('unavailable'); return; }
  const me = await res.json().catch(() => ({}));
  setFlag(true);
  showShell(me);
}

start();
