import {wordmark} from './signin.js';

export const GOALS = [['loseFat', 'Lose fat'], ['getStronger', 'Get stronger'], ['staySteady', 'Stay steady']];
export const SEXES = [['female', 'Female'], ['male', 'Male']];
const STEPS = 3;

let ctx = null;
let root = null;
let S = fresh();
// The erases that took the body data and can still be undone.
let again = [];

function fresh() {
  return {step: 0, busy: false, goal: 'staySteady', heightCm: '', birthDate: '', sex: '', weightKg: '', weightDate: '', zone: deviceZone()};
}

export function deviceZone() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } }
export function zones(current) {
  let all = [];
  try { all = Intl.supportedValuesOf('timeZone'); } catch { all = []; }
  if (!all.includes('UTC')) all = ['UTC', ...all];
  return all.includes(current) ? all : [current, ...all];
}
export function todayIn(zone) {
  try { return new Intl.DateTimeFormat('en-CA', {timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date()); } catch { return new Date().toISOString().slice(0, 10); }
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
export const radios = (name, opts, val) => opts.map(([v, l]) => `<label><input type="radio" name="${name}" id="${name}-${v}" value="${v}" data-in="${name}"${v === val ? ' checked' : ''}><span>${l}</span></label>`).join('');
export const seg = (name, legend, opts, val) => `<div class="te-field"><span class="te-legend" id="${name}-l">${legend}</span><div class="te-seg" role="radiogroup" aria-labelledby="${name}-l">${radios(name, opts, val)}</div></div>`;
export const numField = (id, label, val, unit, attrs = '', hint = '') => `<div class="te-field"><label for="${id}">${label}</label><div class="te-row te-row--nowrap"><input class="te-input te-input--num" id="${id}" type="number" inputmode="decimal" value="${esc(val)}" data-in="${id}" ${attrs}><span class="te-unit">${unit}</span></div>${hint ? `<p class="te-hint">${hint}</p>` : ''}</div>`;
export const dateField = (id, label, val, attrs = '') => `<div class="te-field"><label for="${id}">${label}</label><input class="te-input" id="${id}" type="date" value="${esc(val)}" data-in="${id}" ${attrs}></div>`;
export const zoneField = (id, val) => `<div class="te-field"><label for="${id}">Time zone</label><select class="te-input" id="${id}" data-in="${id}">${zones(val).map(z => `<option value="${esc(z)}"${z === val ? ' selected' : ''}>${esc(z.replace(/_/g, ' '))}</option>`).join('')}</select></div>`;

const nav = next => `<div class="te-row"><button class="te-btn" type="button" data-act="ob-back"${S.busy ? ' disabled' : ''}>Back</button><button class="te-btn te-btn--primary" type="submit"${S.busy ? ' disabled' : ''}>${S.busy ? 'Saving' : next}</button></div>`;
const step = (title, sub) => `<header class="te-stack"><p class="ob-step">Step ${S.step} of ${STEPS}</p><h1 class="title" id="s1-h" tabindex="-1">${title}</h1><p class="te-small">${sub}</p></header>`;

function body() {
  const today = todayIn(S.zone);
  switch (S.step) {
    case 0:
      return `<h1 class="ob-mark" id="s1-h" tabindex="-1">${wordmark('gwOb')}</h1><p class="display">Everything has a top end.</p><p>Energy, protein, carbohydrate and fat. TopEnd draws each one as a level and tells you the headroom you have left.</p><p>Your targets come from your body and your days. Tell TopEnd about them once.</p><div class="te-row"><button class="te-btn te-btn--primary" type="submit">Set up</button></div>`;
    case 1:
      return step('What are you working toward?', 'You can change this later in Settings.') + seg('ob-goal', 'Main goal', GOALS, S.goal) + nav('Next');
    case 2:
      return step('Your body', 'Your targets are computed from these. Metric units.')
        + `<div class="set2">${numField('ob-height', 'Height', S.heightCm, 'cm', 'step="0.5" min="100" max="250" required')}${numField('ob-weight', 'Body weight', S.weightKg, 'kg', 'step="0.1" min="30" max="300" required')}</div>`
        + dateField('ob-wdate', 'Weighed on', S.weightDate || today, `max="${today}" required`)
        + dateField('ob-birth', 'Birth date', S.birthDate, `min="1900-01-01" max="${+today.slice(0, 4) - 10}${today.slice(4)}" required`)
        + seg('ob-sex', 'Sex', SEXES, S.sex)
        + nav('Next');
    default:
      return step('Your time zone', 'Times show in this zone. TopEnd took it from this device.') + zoneField('ob-zone', S.zone) + nav('Open TopEnd');
  }
}

// ---------- after an erase of the targets or of everything ----------
const againHtml = () => again.map(e => `<section class="s1-note" aria-labelledby="ag-${esc(e.id)}"><h2 id="ag-${esc(e.id)}">${e.title}</h2><p class="te-small te-soft">${e.text}</p>${e.waits ? `<div class="te-row"><button class="te-btn te-btn--primary te-btn--small" type="button" data-act="ob-undo" data-id="${esc(e.id)}"${S.busy ? ' disabled' : ''}>Undo</button></div>` : ''}</section>`).join('');

// Settings takes its fields from this module, so it is fetched when needed.
const erases = () => import('./settings.js');

// Put above the step without a redraw: the owner may be typing in it.
async function readAgain() {
  const had = again.length;
  try {
    again = await (await erases()).bodyErases(ctx);
  } catch { return; }
  const form = root.isConnected && root.querySelector('form');
  if (!form) return;
  const on = document.activeElement, id = form.contains(on) && on.dataset.act === 'ob-undo' ? on.dataset.id : '';
  for (const note of form.querySelectorAll('.s1-note')) note.remove();
  form.insertAdjacentHTML('afterbegin', againHtml());
  if (id) (form.querySelector(`[data-act="ob-undo"][data-id="${CSS.escape(id)}"]`) || form.querySelector('#s1-h')).focus({preventScroll: true});
  if (again.length && !had) ctx.say(again.map(e => `${e.title}. ${e.text}`).join(' '));
}

// An undo that is done opens Today (shell.js); any other end leaves the set-up, with what the list then says.
async function undo(id) {
  if (S.busy) return;
  await (await erases()).undoErase(id);
  if (root.isConnected) readAgain(); else reset();
}

function render({focus = true} = {}) {
  const lv = S.step ? S.step / STEPS : 0.14;
  root.innerHTML = `<form class="ob" novalidate aria-label="Set up TopEnd">${againHtml()}${body()}</form>`;
  const form = root.firstElementChild;
  form.style.setProperty('--lv', String(+lv.toFixed(4)));
  form.addEventListener('submit', onSubmit);
  if (!focus) return;
  root.querySelector('#s1-h').focus({preventScroll: true});
  root.closest('.s1-app').scrollTop = 0;
}

const FIELDS = {'ob-height': 'heightCm', 'ob-weight': 'weightKg', 'ob-wdate': 'weightDate', 'ob-birth': 'birthDate', 'ob-zone': 'zone', 'ob-goal': 'goal', 'ob-sex': 'sex'};

function onInput(e) {
  const key = FIELDS[e.target.dataset.in];
  if (key) S[key] = e.target.value;
}

function invalid() {
  const form = root.querySelector('form');
  for (const el of form.querySelectorAll('input[required], select')) {
    if (!el.checkValidity()) return el;
  }
  if (S.step === 2 && !S.sex) return form.querySelector('#ob-sex-female');
  return null;
}

async function onSubmit(e) {
  e.preventDefault();
  if (S.busy) return;
  const bad = invalid();
  if (bad) {
    bad.focus();
    ctx.say(bad.type === 'radio' ? 'Choose your sex.' : bad.validationMessage || 'Check this field.');
    return;
  }
  if (S.step < STEPS) {
    if (S.step === 2 && !S.weightDate) S.weightDate = todayIn(S.zone);
    S.step++;
    render();
    ctx.say(root.querySelector('#s1-h').textContent);
    return;
  }
  await save();
}

async function save() {
  S.busy = true;
  render({focus: false});
  root.querySelector('button[type="submit"]').focus({preventScroll: true});
  const put = (path, body) => ctx.api(path, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  let ok = false, status = 0;
  try {
    const profile = await put('/api/nutrition/profile', {heightCm: +S.heightCm, birthDate: S.birthDate, sex: S.sex, weightKg: +S.weightKg, weightDate: S.weightDate, zone: S.zone});
    status = profile.status;
    if (profile.ok) {
      const settings = await put('/api/nutrition/settings', {goalPhase: S.goal});
      status = settings.status;
      ok = settings.ok;
    }
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  S.busy = false;
  if (!ok) {
    render({focus: false});
    root.querySelector('button[type="submit"]').focus({preventScroll: true});
    ctx.say(status === 400 ? 'Not saved. Go back and check your height, weight and birth date.' : 'Not saved. TopEnd can’t reach its server. Try again.');
    return;
  }
  S = fresh();
  ctx.done();
}

const ACTS = {
  'ob-undo': b => undo(b.dataset.id),
  'ob-back': () => { S.step = Math.max(0, S.step - 1); render(); ctx.say(S.step ? root.querySelector('#s1-h').textContent : 'Set up TopEnd'); },
};

function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && ACTS[b.dataset.act] && !b.disabled) ACTS[b.dataset.act](b);
}

export function mount(el, shellCtx, {focus = true, state = 'home'} = {}) {
  ctx = shellCtx;
  if (root !== el) {
    root = el;
    el.addEventListener('click', onClick);
    el.addEventListener('input', onInput);
    el.addEventListener('change', onInput);
  }
  render({focus});
  if (state === 'home') readAgain();
}

export function reset() {
  S = fresh();
  again = [];
}
