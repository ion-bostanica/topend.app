export const STATES = ['out', 'signing', 'refused', 'unavailable', 'ended'];

const GMARK = '<svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

export const wordmark = id => `<svg viewBox="0 0 250 80" role="img" aria-label="TopEnd"><defs><linearGradient id="${id}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" class="te-stop-1"/><stop offset="1" class="te-stop-3"/></linearGradient></defs><rect x="4" y="12" width="56" height="2" class="te-fill-ink"/><rect x="4" y="30" width="56" height="42" rx="21" fill="url(#${id})"/><text x="76" y="62" font-family="Geist, system-ui, sans-serif" font-weight="300" font-size="50" letter-spacing="-2.5" class="te-fill-ink">TopEnd</text></svg>`;

const pad = x => String(x).padStart(2, '0');

export function dayRing(id, draw, d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60, a = Math.PI - ((h - 6 + 24) % 24) / 24 * 2 * Math.PI;
  const x = 200 + 150 * Math.cos(a), y = 200 - 150 * Math.sin(a), up = y <= 200.5, now = pad(d.getHours()) + ':' + pad(d.getMinutes());
  const ly = up ? (y < 90 ? y + 44 : y - 26) : (y > 310 ? y - 26 : y + 44), lx = Math.min(330, Math.max(70, x));
  const ticks = [[50, 230, '06:00'], [350, 230, '18:00'], [200, 30, '12:00'], [200, 388, '00:00']]
    .filter(([tx, ty]) => Math.hypot(tx - x, ty - 6 - y) > 40)
    .map(([tx, ty, t]) => `<text class="s1-ring__tick" x="${tx}" y="${ty}" text-anchor="middle">${t}</text>`).join('');
  return `<svg class="s1-ring" viewBox="0 0 400 400" role="img" aria-label="Your day as a ring: daytime above the line, night below. Now ${now}."><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" class="te-stop-1"/><stop offset=".6" class="te-stop-2"/><stop offset="1" class="te-stop-3"/></linearGradient></defs>`
    + `<path class="s1-ring__night" d="M350 200A150 150 0 0 1 50 200"/><path class="s1-ring__day${draw ? ' is-draw' : ''}" pathLength="1" d="M50 200A150 150 0 0 1 350 200" stroke="url(#${id})"/><line class="s1-ring__horizon" x1="16" y1="200" x2="384" y2="200"/>`
    + `${ticks}<circle class="s1-ring__sun${up ? '' : ' is-night'}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12"/><text class="s1-ring__now" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle">now ${now}</text></svg>`;
}

const LEVEL = {signing: 1, out: 0.3, refused: 0.12, unavailable: 0.12, ended: 0.12};
const HEADINGS = {
  out: 'Signed out.',
  signing: 'Signing you in…',
  refused: 'This TopEnd belongs to someone else',
  unavailable: 'Sign-in is unavailable right now',
  ended: 'Your sign-in has ended',
};
export const announcement = state => HEADINGS[state] || HEADINGS.out;

const btn = (label, act, primary = true) => `<button class="te-btn${primary ? ' te-btn--primary' : ''}" type="button" data-act="${act}">${label}</button>`;

function bodyHtml(state) {
  const small = `<p class="s1-mini">${wordmark('gwIn2')}</p>`;
  const google = state === 'signing'
    ? '<button class="te-btn te-btn--primary te-btn--block" type="button" disabled aria-busy="true">Signing you in…</button>'
    : `<button class="te-btn te-btn--primary te-btn--block" type="button" data-act="continue"><span class="s1-g" aria-hidden="true">${GMARK}</span>Continue with Google</button>`;
  switch (state) {
    case 'refused':
      return `${small}<span class="te-tag te-tag--over s1-tag">Not the owner</span><h1 class="title" id="s1-h" tabindex="-1">This TopEnd belongs to someone else</h1><p>You signed in as <span class="s1-mail"></span>. Nothing was saved for this account.</p><div class="te-row">${btn('Use another account', 'another')}${btn('Sign out', 'signout', false)}</div>`;
    case 'unavailable':
      return `${small}<h1 class="title" id="s1-h" tabindex="-1">Sign-in is unavailable right now</h1><p>TopEnd can’t reach Google sign-in. Check your connection and try again.</p><div class="te-row">${btn('Try again', 'retry')}</div>`;
    case 'ended':
      return `${small}<h1 class="title" id="s1-h" tabindex="-1">Your sign-in has ended</h1><p>Sign in again to continue.</p>${google}`;
    default:
      return `<h1 class="s1-mark" id="s1-h" tabindex="-1">${wordmark('gwIn')}</h1><p class="display">Your routine, on one timeline.</p>${google}<p class="te-small">Private app. Only the owner’s Google account can sign in.</p>`;
  }
}

function writeEmail(el, email) {
  const at = email.lastIndexOf('@');
  el.textContent = '';
  if (at < 0) { el.textContent = email; return; }
  el.append(document.createTextNode(email.slice(0, at + 1)), document.createElement('wbr'), document.createTextNode(email.slice(at + 1)));
}

let shownLevel = null;
let drawStart = null;
const DRAW_MS = 1600;

export function renderSignIn(root, state, {email = '', actions = {}, focus = false} = {}) {
  if (!STATES.includes(state)) state = 'out';
  const lv = LEVEL[state], from = shownLevel == null ? 0 : shownLevel, now = performance.now();
  if (shownLevel == null) drawStart = now;
  shownLevel = lv;
  const elapsed = drawStart == null ? DRAW_MS : now - drawStart, draw = elapsed < DRAW_MS;
  const screen = document.createElement('div');
  screen.className = 's1 s1-in' + (from !== lv ? ' te-rise' : '');
  screen.dataset.state = state;
  screen.style.setProperty('--lv', String(lv));
  screen.style.setProperty('--pv', '0');
  screen.style.setProperty('--from', String(from));
  screen.style.setProperty('--pfrom', '0');
  screen.innerHTML = `<div class="s1-in__art" aria-hidden="true">${dayRing('rgIn', draw)}</div><div class="s1-in__body">${bodyHtml(state)}</div>`;
  if (draw && elapsed > 0) screen.querySelector('.s1-ring__day').style.animationDelay = `-${Math.round(elapsed)}ms`;
  const mail = screen.querySelector('.s1-mail');
  if (mail) writeEmail(mail, email);
  screen.addEventListener('click', e => {
    const b = e.target.closest('button[data-act]');
    if (b && actions[b.dataset.act]) actions[b.dataset.act]();
  });
  root.replaceChildren(screen);
  if (focus) screen.querySelector('#s1-h')?.focus({preventScroll: true});
  return screen;
}

export function resetSignIn() { shownLevel = null; drawStart = null; }
