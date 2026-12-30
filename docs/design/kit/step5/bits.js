// What the screens of this round share: the pieces they draw with, the sheet, the toast and the frame.
import {wordmark} from '../app/js/signin.js';
import {applyVars} from '../app/js/log.js';
import {GOALS, HABITS, TRACKS, CUT, SERIES, LIVE} from './data.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const data = o => Object.entries(o).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
export const btn = (label, act, cls = '', o = {}, extra = '') => `<button class="te-btn${cls}" type="button" data-act="${act}"${data(o)}${extra}>${label}</button>`;
export const link = (label, act, o = {}, aria = '') => `<button class="te-link" type="button" data-act="${act}"${data(o)}${aria ? ` aria-label="${esc(aria)}"` : ''}>${label}</button>`;
export const head = (title, sub = '', back = null) => `<header class="top">${back ? `<div>${link(back[0], 'go', {to: back[1]})}</div>` : ''}<h1 class="title" id="s1-h" tabindex="-1">${title}</h1>${sub}</header>`;
export const small = text => `<p class="te-small te-soft">${text}</p>`;
export const note = (title, text, buttons = '') => `<section class="s1-note"><h2>${title}</h2>${text ? small(text) : ''}${buttons ? `<div class="te-row">${buttons}</div>` : ''}</section>`;
export const lines = rows => `<dl class="te-lines">${rows.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
export const PRIME = ' te-btn--primary', SMALL = ' te-btn--small', BOTH = PRIME + SMALL;
export const $ = (q, el = document) => el.querySelector(q);
export const say = text => { $('#live').textContent = text; };
export const SKEL = '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--ring"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div></div></section>';

const err = (id, text) => text ? `<p class="ca-err" id="${id}-e" role="alert">${text}</p>` : '';
export const field = (id, label, input, hint, e) => `<div class="te-field"><label for="${id}">${label}</label>${input}${hint ? `<span class="te-small te-soft" id="${id}-h">${hint}</span>` : ''}${err(id, e)}</div>`;
export const text = (id, value, e, extra = '', hint = true) => `<input class="te-input" id="${id}" value="${esc(value)}"${extra}${hint || e ? ` aria-describedby="${[hint && `${id}-h`, e && `${id}-e`].filter(Boolean).join(' ')}"` : ''}${e ? ' aria-invalid="true"' : ''}>`;
export const seg = (name, legend, options, on) => `<div class="te-field"><span class="te-legend" id="${name}-l">${legend}</span><div class="te-seg" role="radiogroup" aria-labelledby="${name}-l">${options.map(([v, l]) => `<label><input type="radio" name="${name}" id="${name}-${v}" value="${v}"${String(v) === String(on) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></div>`;

// ---------- what the round remembers ----------
export const S = {view: 'goals', id: '', off: false, problem: '', unsent: [], refused: null, goals: GOALS(), habits: HABITS(), tracks: TRACKS(), series: SERIES(), ended: [], endedTracks: [], F: null, waiting: [], stopped: ''};
LIVE.series = S.series;
export const VIEW = {}, ACT = {}, FORM = {}, START = {}, CHANGE = {}, INPUT = {};
// One more entry that waits on the device. A second tick of the same day takes the place of the first.
export const keep = u => { S.unsent = S.unsent.filter(x => !u.same || x.same !== u.same); S.unsent.push({at: '13:20', on: 'goals', ...u}); };
export const cut = () => { S.tracks = [CUT()]; };

// ---------- the sheet and the toast ----------
let dialog = null;
export function openDialog(title, body, big = false) {
  const back = dialog ? dialog.back : keyOf(document.activeElement), at = dialog ? keyOf(document.activeElement) : '';
  if (dialog) { const was = dialog; dialog = null; was.remove(); }
  const el = document.createElement('dialog');
  el.className = 'sheet-wrap se-dialog'; el.back = back;
  el.setAttribute('aria-labelledby', 'sheet-t');
  el.innerHTML = `<div class="sheet te-sheet${big ? ' go-big' : ''}"><div class="te-row te-row--between te-row--nowrap"><h2 class="heading" id="sheet-t">${title}</h2>${btn('Close', 'close', SMALL, {}, ' id="sheet-x"')}</div>${body}</div>`;
  el.addEventListener('close', () => { if (dialog !== el) return; el.remove(); dialog = null; (back && $(back) || $('#s1-h')).focus({preventScroll: true}); });
  el.addEventListener('click', e => { if (e.target === el) el.close(); });
  document.body.append(el);
  dialog = el;
  el.showModal();
  (at && $(at, el) || $('[aria-invalid]', el) || $('#sheet-x', el)).focus();
  applyVars(el);
}
export const shut = () => dialog && dialog.close();
export function toast(title, body = '') {
  const el = document.createElement('div');
  el.className = 'te-toast te-toast--done';
  el.innerHTML = `<div class="te-toast__top"><strong>${title}</strong></div><div class="te-toast__top"><span class="te-small">${body}</span><button class="te-link" type="button">Close</button></div>`;
  $('button', el).onclick = () => { el.remove(); $('#s1-h').focus({preventScroll: true}); };
  $('#toasts').replaceChildren(el);
  say(`${title}. ${body}`);
}
export const done = (title, body) => { shut(); render(); toast(title, body); };

// ---------- the frame: five parts, and the + where it was ----------
const TABS = [['today', 'Today'], ['nutrition', 'Nutrition'], ['body', 'Body'], ['goals', 'Goals'], ['more', 'More']];
const UNDER = {goal: 'goals', habit: 'goals', goalForm: 'goals', habitForm: 'goals', track: 'more', trackForm: 'more', settings: 'more'};
function frame() {
  const here = UNDER[S.view] || S.view, cur = id => here === id ? ' aria-current="page"' : '';
  const plus = `<button class="tab-log" type="button" data-act="other" aria-label="Log a meal">+</button>`, tabs = TABS.map(([id, l]) => `<button type="button" data-act="go" data-to="${id}"${cur(id)}>${l}</button>`);
  tabs.splice(2, 0, plus);
  return `<div class="s1 s1-app">${S.off ? '<p class="s1-off"><span>No connection. Nothing is sent until you’re back online.</span></p>' : ''}<header class="s1-bar">${wordmark('gb')}<button class="s1-who" type="button" data-act="who" aria-haspopup="dialog" aria-label="Account, signed in as owner@example.com">O</button></header>
<nav class="s1-side" aria-label="Main">${wordmark('gs')}<ul class="s1-nav">${TABS.map(([id, l]) => `<li><button type="button" data-act="go" data-to="${id}"${cur(id)}><span>${l}</span></button></li>`).join('')}</ul>${plus}<button class="s1-who" type="button" data-act="who" aria-haspopup="dialog"><i aria-hidden="true">O</i><span>owner@<wbr>example.com</span></button></nav>
<div class="s1-main s1-main--wide" tabindex="0"><div class="nu-part">${VIEW[S.view]()}</div></div><nav class="te-nav s1-tabs" aria-label="Main">${tabs.join('')}</nav></div>`;
}
function keyOf(el) {
  if (!el || el === document.body) return '';
  if (el.id) return '#' + CSS.escape(el.id);
  if (!el.dataset || !el.dataset.act) return '';
  return Object.entries(el.dataset).map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join('');
}
export function render({focus = false} = {}) {
  const key = keyOf(document.activeElement), top = $('.s1-main')?.scrollTop || 0;
  $('#app').innerHTML = frame();
  applyVars($('#app'));
  if (focus) $('#s1-h').focus({preventScroll: true});
  else { $('.s1-main').scrollTop = top; if (key) ([...document.querySelectorAll(key)].find(e => e.getClientRects().length) || $('#s1-h')).focus({preventScroll: true}); }
}
export function go(to, id = '') { S.view = to; S.id = id; render({focus: true}); $('.s1-main').scrollTop = 0; say($('#s1-h').textContent); }

Object.assign(ACT, {
  go: b => go(b.dataset.to, b.dataset.id), close: shut, reload: () => { S.problem = ''; render({focus: true}); },
  other: () => toast('Not in this round', 'It stands in the rounds of the earlier steps.'),
  who: () => openDialog('Signed in', `<p class="s1-mail">owner@<wbr>example.com</p><div class="te-row">${btn('Sign out', 'close')}</div>`),
});
export function listen() {
  document.addEventListener('click', e => { const b = e.target.closest('button[data-act]'); if (b && b.getAttribute('aria-disabled') !== 'true') ACT[b.dataset.act](b); });
  document.addEventListener('change', e => CHANGE[e.target.name || e.target.id]?.(e.target));
  document.addEventListener('input', e => INPUT[e.target.id]?.(e.target));
  document.addEventListener('submit', e => { e.preventDefault(); if (!S.F?.busy) FORM[e.target.dataset.form]?.(e.target); });
}

// ---------- not sent yet, on every screen that logs something ----------
export function unsentHtml(where) {
  const l = S.unsent.map((u, i) => ({...u, i})).filter(u => where === 'today' || u.on === where || (u.on === 'goals' && u.of === S.id && ['goal', 'habit'].includes(where)));
  if (!l.length) return '';
  const rows = l.map(u => { const i = u.i, what = where === 'track' ? u.what : u.hidden || u.what; return `<div class="s1-row"><div><strong>${esc(what)}</strong><br><span class="te-small te-soft">Made at ${u.at}</span>${u.no ? `<p class="ca-err">${u.no}</p>` : ''}</div><div class="te-row">${u.no ? '' : btn('Send', 'send', BOTH, {i}, `${S.off ? ' disabled' : ''} aria-label="Send ${esc(what)}"`)}${btn('Discard', 'drop', SMALL, {i}, ` aria-label="Discard ${esc(what)}"`)}</div></div>`; }).join('');
  return `<section class="s1-note" aria-labelledby="us-h"><h2 id="us-h">Not sent yet</h2>${small('Kept on this device until you send or discard it.')}${rows}</section>`;
}
const take = b => { S.unsent.splice(+b.dataset.i, 1); render(); };
ACT.send = b => { take(b); toast('Sent', 'It counts now.'); };
ACT.drop = b => { take(b); toast('Discarded', 'It is gone from this device.'); };
