import * as pending from './pending.js';
import {applyVars, btn, dialogs, esc, keyOf} from './log.js';

const PRIME = ' te-btn--primary', SMALL = ' te-btn--small', BOTH = PRIME + SMALL;
const PATH = '/api/planning/rules';
const DAYS = [['MONDAY', 'Mon', 'Monday'], ['TUESDAY', 'Tue', 'Tuesday'], ['WEDNESDAY', 'Wed', 'Wednesday'], ['THURSDAY', 'Thu', 'Thursday'], ['FRIDAY', 'Fri', 'Friday'], ['SATURDAY', 'Sat', 'Saturday'], ['SUNDAY', 'Sun', 'Sunday']];
const EVERY = DAYS.map(([day]) => day);
const LONGEST = 300, MOST = 21;
const TYPES = [
  ['hard', 'No two hard days in a row', 'Checked by the app'],
  ['rest', 'Rest days', 'A least number a week, fixed weekdays, or both. Checked by the app'],
  ['most', 'Most sessions a week', 'Checked by the app'],
  ['window', 'No session between two times', 'On every day or on chosen weekdays. Checked by the app'],
  ['text', 'Guidance in your own words', 'For the AI, not checked'],
];
// The types of which there is one rule at most.
const ONCE = ['hard', 'rest', 'most'];
const NO_CONNECTION = 'Plans need a connection. Nothing of a plan is kept on this device.';
const AWAY = 'TopEnd can’t reach its server, and plans need a connection.';
const STAYS = 'Saved plans stay as they are.';

let ctx = null;
let root = null;
let shellState = 'home';
let S = fresh();
// The open form: id and after the rule and the version it was opened on ('' for a new one), v what is typed, errs by field,
// sent the last body that went out without a clear answer, versionId the id it went out under, base the body the form held at first.
let F = null;
const sheet = dialogs(() => root);

// Only in memory (R187). failed: 'away' without any answer, 'error' for a wrong one. clash: what another device did to the rule being saved.
// writes: counts what changed here, so an answer asked for before it is asked for again. savedOrder: the order the service holds while a new one is being saved.
function fresh() {
  return {rules: null, failed: '', noZone: false, clash: null, turn: 0, writes: 0, moved: false, savedOrder: null, ordering: null};
}

// ---------- pieces ----------
const small = text => `<p class="te-small te-soft">${text}</p>`;
const row = html => `<div class="te-row">${html}</div>`;
const press = (label, act, cls = '', id = '', extra = '') => btn(label, act, cls, `${id ? ` data-id="${esc(id)}"` : ''}${extra}`);
const link = (label, act, id = '', aria = '') => `<button class="te-link" type="button" data-act="${act}"${id ? ` data-id="${esc(id)}"` : ''}${aria ? ` aria-label="${esc(aria)}"` : ''}>${label}</button>`;
const note = (title, text, buttons = '') => `<section class="s1-note"><h2>${title}</h2>${text ? small(text) : ''}${buttons ? row(buttons) : ''}</section>`;
const alarm = text => `<div class="s1-note" role="alert" id="rule-problem"><h2>Could not save</h2>${small(text)}</div>`;
const SKEL = '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--ring"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--band"></div></div></section>';

const field = (id, label, input, hint = '', e = '') => `<div class="te-field"><label for="${id}">${label}</label>${input}${hint ? `<span class="te-small te-soft" id="${id}-h">${hint}</span>` : ''}${e ? `<p class="ca-err" id="${id}-e" role="alert">${e}</p>` : ''}</div>`;
const described = (id, hint, e) => hint || e ? ` aria-describedby="${[hint && `${id}-h`, e && `${id}-e`].filter(Boolean).join(' ')}"${e ? ' aria-invalid="true"' : ''}` : '';
const input = (id, value, extra, hint = '', e = '') => field(id, LABEL[id], `<input class="te-input" id="${id}" value="${esc(value)}" autocomplete="off"${extra}${described(id, hint, e)}>`, hint, e);
const LABEL = {'rule-least': 'At least this many days a week', 'rule-most': 'Sessions a week, at most', 'rule-from': 'From', 'rule-to': 'To'};
const WHOLE = ' inputmode="numeric" maxlength="2"', TIME = ' type="time"';

function tell(title, text) {
  ctx.toast('rules', title, text, true);
  ctx.say(`${title}. ${text}`);
}

// ---------- the list ----------
const CLASH = {
  changed: ['This rule was changed on another device', 'Your change was not saved. The list shows the rule as it is now.'],
  removed: ['This rule was removed on another device', 'Your change was not saved. The list shows the rules as they are now.'],
  added: ['This rule was added on another device', 'Yours was not saved. The list shows the rule as it is now.'],
};

function rowHtml(r) {
  const words = esc(r.words), action = r.type === 'hard' ? link('Remove', 'rule-drop', r.id, `Remove: ${r.words}`) : link('Change', 'rule', r.id, `Change: ${r.words}`);
  return `<li><i aria-hidden="true">${S.rules.indexOf(r) + 1}</i><span><b>${words}</b></span>${action}</li>`;
}
const group = (id, title, list, none) => `<section class="go-sec" aria-labelledby="${id}"><h2 class="heading" id="${id}">${title}</h2>${list.length ? `<ul class="go-rows pl-list">${list.map(rowHtml).join('')}</ul>` : small(none)}</section>`;

function screenHtml() {
  const top = `<header class="top"><div>${link('Body', 'rules-body')}</div><h1 class="title" id="s1-h" tabindex="-1">Plan rules</h1>${small('A plan has to keep the rules the app checks. The AI reads your guidance too.')}</header>`;
  if (shellState !== 'home') return `${top}<section class="blk">${small(NO_CONNECTION)}</section>`;
  if (S.noZone) return top + note('No body data or targets.', '', press('Set up', 'rules-setup', BOTH));
  if (S.failed) return top + note('Plan rules could not load.', S.failed === 'away' ? NO_CONNECTION : '', press('Load again', 'rules-reload', BOTH));
  if (!S.rules) return top + SKEL;
  const clash = S.clash ? note(...CLASH[S.clash]) : '', add = press('New rule', 'rule-new', S.rules.length ? SMALL : PRIME);
  if (!S.rules.length) return `${top}${clash}<section class="blk"><p>No rules yet. The app checks nothing in a plan until you add one.</p>${row(add)}</section>`;
  return `${top}${clash}<div class="pl-rulesgrid">${group('rh-h', 'Checked by the app', S.rules.filter(r => r.checked), 'None. The app checks nothing in a plan.')}${group('rs-h', 'Guidance for the AI, not checked', S.rules.filter(r => !r.checked), 'None.')}
<section class="go-sec pl-foot">${row(add + (S.rules.length > 1 ? press('Change the order', 'rule-order', SMALL) : ''))}${small('The number is the place in your order. If a plan keeps breaking several rules, the first of them is named. The order also tells the AI which guidance matters more.')}${small('A changed rule changes no saved plan.')}</section></div>`;
}

// The control in focus keeps it, and the heading stands in for one that is gone.
function render({focus = false} = {}) {
  if (!root || !root.isConnected) return;
  const key = keyOf(document.activeElement, root), main = root.closest('.s1-main'), top = main?.scrollTop;
  root.innerHTML = screenHtml();
  applyVars(root);
  if (focus || key) ((!focus && root.querySelector(key)) || root.querySelector('#s1-h')).focus({preventScroll: true});
  if (main) main.scrollTop = focus ? 0 : top;
}

// ---------- the calls ----------
async function read() {
  const res = await ctx.api(PATH);
  if (!res.ok) throw Object.assign(new Error(`${PATH} ${res.status}`), {status: res.status});
  return (await res.json()).rules;
}

// Only the last read counts, and none from before a sign-out or an erase. One asked for before something changed here is asked for again.
async function load() {
  const s = S, turn = ++s.turn, old = () => S !== s || s.turn !== turn;
  try {
    for (;;) {
      await s.ordering;
      if (old()) return false;
      const {writes} = s, rules = await read();
      if (old()) return false;
      if (writes !== s.writes) continue;
      Object.assign(s, {rules, failed: '', noZone: false});
      ctx.toast('rules-old');
      return true;
    }
  } catch (e) {
    if (e instanceof ctx.SignedOut || old()) return false;
    if (e.status === 409) Object.assign(s, {rules: null, noZone: true});
    else if (s.rules) ctx.toast('rules-old', 'Not up to date', 'The plan rules could not be read again. This is as they were before.', true);
    else s.failed = e.status ? 'error' : 'away';
    return true;
  }
}

const here = () => !!root && root.isConnected && shellState === 'home';
async function refresh() {
  if (!here() || !await load()) return;
  render();
  drawOrder();
}

const post = (path, body) => ctx.api(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
const pathOf = id => `${PATH}/${encodeURIComponent(id)}`;
const codeOf = async res => (await res.json().catch(() => null))?.code || 'refused';

// The list from before a write counts no more: the next one shown is read again.
async function wrote(clash = null) {
  S.writes++;
  Object.assign(S, {rules: null, clash});
  await refresh();
}

// Another device was first: the list is read again and says what happened to the rule.
async function lost(id, added = false) {
  const s = S;
  await wrote(added ? 'added' : 'changed');
  if (S !== s || added || !s.rules || s.rules.some(r => r.id === id)) return;
  s.clash = 'removed';
  render();
}

// ---------- the sheets ----------
const nameOf = type => TYPES.find(([t]) => t === type)[1];
const ruleOf = id => S.rules?.find(r => r.id === id);

function openSheet(title, body, acts) {
  const box = sheet.open(title, body);
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-act]');
    if (b && !b.disabled && b.getAttribute('aria-disabled') !== 'true') acts[b.dataset.act]?.(b.dataset.id);
  });
  return box;
}

function typeSheet() {
  const bands = TYPES.map(([type, label, sub]) => {
    const has = ONCE.includes(type) && S.rules?.some(r => r.type === type);
    return `<button class="te-band" type="button" data-act="rule-type" data-id="${type}"${has ? ' aria-disabled="true"' : ''}><span><b>${label}</b><small>${has ? 'You have this rule. Change it in the list.' : sub}</small></span><span></span></button>`;
  }).join('');
  openSheet('New rule', `<p>What kind of rule?</p><div class="te-bands">${bands}</div>`, {'rule-type': newRule});
}

// ---------- the form ----------
const FRESH = {least: '', most: '', from: '', to: '', every: 'every', days: [], text: ''};
const FIRST = {rest: {least: '2'}, most: {most: '5'}, window: {from: '21:00', to: '07:00'}};

const daysHtml = (legend, on, e) => `<div class="te-field"><span class="te-legend" id="rd-l">${legend}</span><div class="ca-pick" role="group" aria-labelledby="rd-l"${e ? ' aria-describedby="rd-e"' : ''}>${DAYS.map(([day, short, full], i) => `<label><input type="checkbox" name="rule-day" id="rd-${i}" value="${day}" aria-label="${full}"${e ? ' aria-invalid="true"' : ''}${on.includes(day) ? ' checked' : ''}><span>${short}</span></label>`).join('')}</div>${e ? `<p class="ca-err" id="rd-e" role="alert">${e}</p>` : ''}</div>`;
const overMidnight = v => !!v.from && !!v.to && v.from > v.to;
const leftOf = text => `${LONGEST - text.length} characters left`;
const BODY = {
  hard: () => '<p>A day with a hard session is a hard day. The app also looks at the days next to the plan where you have a confirmed one.</p>',
  rest: (v, e) => input('rule-least', v.least, WHOLE, 'Leave it empty if you only want fixed days.', e.least) + daysHtml('Always on', v.days, e.days),
  most: (v, e) => input('rule-most', v.most, WHOLE, 'A day has up to three sessions.', e.most),
  window: (v, e) => `<div class="pl-pair">${input('rule-from', v.from, TIME, '', e.from)}${input('rule-to', v.to, TIME, '', e.to)}</div><div class="te-field"><span class="te-legend" id="re-l">On</span><div class="te-seg" role="radiogroup" aria-labelledby="re-l">${[['every', 'Every day'], ['some', 'Chosen weekdays']].map(([k, label]) => `<label><input type="radio" name="rule-every" id="re-${k}" value="${k}"${v.every === k ? ' checked' : ''}><span>${label}</span></label>`).join('')}</div></div>${v.every === 'some' ? daysHtml('Weekdays', v.days, e.days) : ''}<p class="te-small te-soft" id="rule-over"${overMidnight(v) ? '' : ' hidden'}>A window over midnight belongs to the day it starts on.</p>`,
  text: (v, e) => field('rule-text', 'Your words', `<textarea class="te-input pl-text" id="rule-text" maxlength="${LONGEST}" rows="4"${described('rule-text', true, e.text)}>${esc(v.text)}</textarea>`, `<span id="rule-left">${leftOf(v.text)}</span>. The AI reads this. The app does not check it.`, e.text),
};

function formHtml() {
  const {edit, type, v, errs, busy, problem} = F, save = edit && type === 'hard' ? '' : `<button class="te-btn te-btn--primary" type="submit" id="rule-save"${busy ? ' aria-disabled="true"' : ''}>${busy ? 'Saving' : edit ? 'Save' : 'Add the rule'}</button>`;
  return `<form class="go-form pl-form" id="rule-form" novalidate>${problem ? alarm(problem) : ''}${BODY[type](v, errs)}${small(STAYS)}${row(save + (edit ? press('Remove', 'rule-drop') : press('Back', 'rule-new')))}</form>`;
}

// Nothing can be changed while it is being saved; the button keeps the focus.
function drawForm(focus) {
  const form = sheet.el?.querySelector('#rule-form');
  if (!form) return;
  form.outerHTML = formHtml();
  if (F.busy) for (const el of sheet.el.querySelectorAll('#rule-form .te-field')) el.inert = true;
  sheet.el.querySelector(focus)?.focus();
}

function openForm(form) {
  const f = {errs: {}, busy: false, problem: '', sent: '', versionId: '', ...form};
  f.base = JSON.stringify(bodyOf(f));
  F = f;
  const {id, edit, type} = f, box = openSheet(edit ? 'Change the rule' : nameOf(type), (edit ? small(nameOf(type)) : '') + formHtml(), {'rule-new': typeSheet, 'rule-drop': () => { if (!f.busy) askRemove(id); }});
  box.addEventListener('input', onInput);
  box.addEventListener('change', onChange);
  box.addEventListener('submit', e => { e.preventDefault(); save(); });
  box.addEventListener('close', () => { if (F === f) F = null; });
}
const newRule = type => openForm({id: pending.newId(), after: '', edit: false, type, v: {...FRESH, ...FIRST[type]}});
function changeRule(id) {
  const r = ruleOf(id);
  if (!r) return;
  const days = r.days || [];
  openForm({id, after: r.versionId, edit: true, type: r.type, v: {least: String(r.least ?? ''), most: String(r.most ?? ''), from: r.from || '', to: r.to || '', every: days.length === EVERY.length ? 'every' : 'some', days, text: r.text || ''}});
}

const typed = el => F && el.id.startsWith('rule-') && el.matches('.te-input');
function onInput({target: el}) {
  if (!typed(el)) return;
  F.v[el.id.slice(5)] = el.value;
  if (F.type === 'window') sheet.el.querySelector('#rule-over').hidden = !overMidnight(F.v);
  if (F.type === 'text') sheet.el.querySelector('#rule-left').textContent = leftOf(el.value);
}
function onChange({target: el}) {
  if (!F) return;
  if (el.name === 'rule-day') F.v.days = [...sheet.el.querySelectorAll('[name="rule-day"]:checked')].map(x => x.value);
  if (el.name !== 'rule-every') return;
  F.v.every = el.value;
  F.errs = {};
  drawForm(`#${el.id}`);
}

const isWhole = text => /^\d+$/.test(text);
const SEVEN = 'Seven rest days leave no day for a session. Choose six at most.';
const CHECK = {
  hard: () => ({}),
  rest({least, days}) {
    const n = least.trim();
    if (!n && !days.length) return {least: 'Give a number, choose days, or both.'};
    if (n && (!isWhole(n) || +n < 1 || +n > 7)) return {least: 'From 1 to 6.'};
    if (days.length === 7) return {days: SEVEN};
    return +n === 7 ? {least: SEVEN} : {};
  },
  most({most}) {
    const n = most.trim();
    if (isWhole(n) && +n >= 1 && +n <= MOST) return {};
    return {most: isWhole(n) && +n === 0 ? '0 sessions leave no plan to write. Choose 1 or more.' : `From 1 to ${MOST}.`};
  },
  window({from, to, every, days}) {
    return {
      ...(!from && {from: 'Set a time.'}),
      ...(!to ? {to: 'Set a time.'} : from === to && {to: 'The end is the same as the start. Choose another time.'}),
      ...(every === 'some' && !days.length && {days: 'Choose at least one day.'}),
    };
  },
  text: ({text}) => text.trim() ? {} : {text: 'Write what the AI should keep in mind.'},
};

function bodyOf({type, v}) {
  switch (type) {
    case 'rest': return {type, least: v.least.trim() ? +v.least : null, days: v.days};
    case 'most': return {type, most: +v.most};
    case 'window': return {type, from: v.from, to: v.to, days: v.every === 'every' ? EVERY : v.days};
    case 'text': return {type, text: v.text.trim()};
    default: return {type};
  }
}

// The same entries go out under the same id, so a repeat saves nothing twice. When they were changed after a send
// without an answer, that send may be saved already: then the new one follows it, and is no clash with another device.
async function send(f, body) {
  const key = JSON.stringify(body);
  if (f.sent !== key) {
    if (f.sent && (await read()).some(r => r.id === f.id && r.versionId === f.versionId)) f.after = f.versionId;
    Object.assign(f, {versionId: pending.newId(), sent: key});
  }
  const version = {versionId: f.versionId, version: body};
  return f.after ? post(`${pathOf(f.id)}/versions`, {...version, after: f.after}) : post(PATH, {...version, id: f.id});
}

const REFUSED = {noZone: 'TopEnd has no body data or targets of yours. Set them up first.', refused: 'TopEnd did not accept it.', away: AWAY};

async function save() {
  const f = F, s = S;
  if (!f || f.busy) return;
  Object.assign(f, {problem: '', errs: CHECK[f.type](f.v)});
  if (Object.keys(f.errs).length) { drawForm('[aria-invalid="true"]'); return; }
  const body = bodyOf(f);
  if (f.edit && !f.sent && JSON.stringify(body) === f.base) { sheet.close(); tell('Nothing changed', 'The rule stays as it is.'); return; }
  f.busy = true;
  drawForm('#rule-save');
  await s.ordering;
  let res = null;
  try {
    res = await send(f, body);
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  const code = !res || res.status >= 500 ? 'away' : res.ok ? '' : await codeOf(res);
  if (S !== s) return;
  f.busy = false;
  const open = F === f;
  if (!code) {
    if (open) sheet.close();
    await wrote();
    if (S === s) tell(f.edit ? 'Saved' : 'Added', `It counts from the next plan on. ${STAYS}`);
    return;
  }
  if (['changed', 'gone', 'type'].includes(code)) {
    if (open) sheet.close();
    await lost(f.id, code === 'type' && !f.edit);
    if (S === s) ctx.say(s.clash ? CLASH[s.clash].join('. ') : 'Not saved.');
    return;
  }
  if (code !== 'away') f.sent = '';
  if (!open) { tell('Not saved', `${REFUSED[code] || REFUSED.refused} The rule was not saved.`); return; }
  f.problem = `${REFUSED[code] || REFUSED.refused} Your entries stay here.`;
  drawForm('#rule-save');
  sheet.el.querySelector('#rule-problem').scrollIntoView({block: 'nearest'});
}

// ---------- remove ----------
function askRemove(id, versionId = pending.newId(), problem = '') {
  const r = ruleOf(id);
  if (!r) return;
  const after = r.versionId, words = esc(r.checked ? r.words : `“${r.words}”`);
  let busy = false;
  const box = openSheet('Remove this rule?', `${problem ? alarm(problem) : ''}<p>${words}</p>${small(`The next plan does not have to keep it. ${STAYS}`)}${row(press('Remove the rule', 'rule-gone', ' te-btn--danger') + press('Keep the rule', 'close', PRIME))}`, {
    'rule-gone': async () => {
      if (busy) return;
      busy = true;
      box.querySelector('[data-act="rule-gone"]').setAttribute('aria-disabled', 'true');
      await remove(id, versionId, after, box);
    },
  });
}

async function remove(id, versionId, after, box) {
  const s = S;
  await s.ordering;
  let res = null;
  try {
    res = await ctx.api(`${pathOf(id)}?${new URLSearchParams({versionId, after})}`, {method: 'DELETE'});
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  const code = !res || res.status >= 500 ? 'away' : res.ok ? '' : await codeOf(res);
  if (S !== s) return;
  const open = sheet.el === box;
  if (code && !['changed', 'gone'].includes(code)) {
    const text = `${REFUSED[code] || REFUSED.refused} The rule was not removed. Try again.`;
    if (open && ruleOf(id)) askRemove(id, versionId, text); else tell('Not removed', text);
    return;
  }
  if (open) sheet.close();
  if (!code) {
    await wrote();
    if (S === s) tell('Removed', STAYS);
    return;
  }
  await lost(id);
  if (S === s) ctx.say(s.clash ? CLASH[s.clash].join('. ') : 'Not removed.');
}

// ---------- the order ----------
const orderRows = () => S.rules.map((r, i, l) => {
  const words = esc(r.words), move = (label, by, off) => press(label, 'rule-move', SMALL, `${by} ${r.id}`, ` aria-label="Move ${label.toLowerCase()}: ${words}"${off ? ' disabled' : ''}`);
  return `<li><span><b>${words}</b><small>${r.checked ? 'Checked by the app' : 'Guidance'}</small></span><span class="te-row">${move('Up', -1, !i)}${move('Down', 1, i === l.length - 1)}</span></li>`;
}).join('');

function orderSheet() {
  if (!S.rules) return;
  openSheet('The order of your rules', `<ul class="go-rows pl-order" id="order">${orderRows()}</ul><p class="te-small te-soft" role="status" id="order-say"></p>${row(btn('Done', 'close', PRIME))}`, {'rule-move': move});
}

// The moved rule keeps the focus: on the same button, or on its other one at the end of the list.
function drawOrder() {
  const list = sheet.el?.querySelector('#order');
  if (!list) return;
  if (!S.rules) { sheet.close(); return; }
  const at = document.activeElement?.dataset.id || '', inside = list.contains(document.activeElement);
  list.innerHTML = orderRows();
  if (!inside) return;
  const item = at.slice(at.indexOf(' ')), own = [...list.querySelectorAll('button:not(:disabled)')].filter(b => b.dataset.id.endsWith(item));
  (own.find(b => b.dataset.id === at) || own[0] || sheet.el.querySelector('#sheet-x')).focus();
}
const sayOrder = text => { const el = sheet.el?.querySelector('#order-say'); if (el) el.textContent = text; return !!el; };

function move(what) {
  const l = S.rules, i = l.findIndex(r => r.id === what.slice(what.indexOf(' ') + 1)), k = i + parseInt(what, 10);
  if (i < 0 || !l[k]) return;
  S.savedOrder ||= l.map(r => r.id);
  [l[i], l[k]] = [l[k], l[i]];
  S.writes++;
  S.moved = true;
  render();
  drawOrder();
  sayOrder(`“${l[k].words}” is now number ${k + 1} of ${l.length}.`);
  if (!S.ordering) saveOrder();
}

// One call after another, the last order wins. One that is not saved goes back to the order the service holds.
async function saveOrder() {
  const s = S;
  let failed = null;
  s.ordering = (async () => {
    while (s.moved) {
      s.moved = false;
      const ids = s.rules.map(r => r.id);
      let status = 0;
      try {
        ({status} = await ctx.api(`${PATH}/order`, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ids})}));
      } catch { /* no answer: not saved */ }
      if (S !== s) return;
      if (status >= 200 && status < 300) { s.savedOrder = ids; failed = null; continue; }
      failed = status;
      s.moved = false;
      s.rules.sort((a, b) => s.savedOrder.indexOf(a.id) - s.savedOrder.indexOf(b.id));
    }
  })();
  await s.ordering;
  if (S !== s) return;
  Object.assign(s, {ordering: null, savedOrder: null});
  if (failed === null) return;
  if (failed === 422) await refresh();
  if (S !== s) return;
  render();
  drawOrder();
  const text = failed === 422 ? 'The list changed on another device. This is how it is now.' : `${failed ? 'TopEnd did not accept it.' : AWAY} The order is as it was.`;
  if (!sayOrder(`Order not saved. ${text}`)) tell('Order not saved', text);
}

// ---------- events ----------
const ACTS = {
  'rules-body': () => ctx.go('sleep'),
  'rules-setup': () => location.reload(),
  'rules-reload': () => { S.failed = ''; render({focus: true}); refresh(); },
  'rule-new': typeSheet,
  'rule-order': orderSheet,
  rule: changeRule,
  'rule-drop': id => askRemove(id),
};
function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && ACTS[b.dataset.act]) ACTS[b.dataset.act](b.dataset.id);
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && here()) refresh(); });

// ---------- the shell's side ----------
export async function mount(el, shellCtx, {focus = false, state = 'home', opened = false, reload = false} = {}) {
  ctx = shellCtx;
  shellState = state;
  if (root !== el) {
    root = el;
    el.addEventListener('click', onClick);
  }
  const anew = opened || focus;
  if (anew) Object.assign(S, {failed: '', clash: null});
  render({focus});
  if (anew || reload || !S.rules) await refresh();
}

// Nothing of a rule stays: not in memory, not in a sheet.
export function reset() {
  F = null;
  sheet.close({restore: false});
  S = fresh();
}

// After an erase or an undo: nothing read before it may show again.
export function forget() {
  reset();
  render();
  refresh();
}
