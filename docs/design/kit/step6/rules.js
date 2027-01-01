// D2 the plan rules: the list, their order, and the form for each of the five types.
import {TYPES, FULL, DAYS, ruleText} from './data.js';
import {S, VIEW, ACT, FORM, CHANGE, INPUT, $, esc, btn, link, head, small, note, PRIME, SMALL, BOTH, SKEL, field, text, openDialog, render, done} from './bits.js';
import {OFFLINE} from './plan.js';

const ONE = ['hard', 'rest', 'most'], soft = r => r.type === 'text';
const label = r => soft(r) ? `“${r.text}”` : ruleText(r);
VIEW.rules = () => {
  const top = head('Plan rules', small('A plan has to keep the rules the app checks. The AI reads your guidance too.'), ['Body', 'body']);
  if (S.problem === 'loading') return top + SKEL;
  if (S.problem === 'failed') return top + note('Plan rules could not load.', '', btn('Load again', 'reload', BOTH));
  if (S.problem === 'offline') return top + `<section class="blk">${small(OFFLINE)}</section>`;
  const add = btn('New rule', 'rule-new', S.rules.length ? SMALL : PRIME);
  const clash = S.clashRule ? note('This rule was changed on another device', 'Your change was not saved. The list shows the rule as it is now.') : '';
  if (!S.rules.length) return top + clash + `<section class="blk"><p>No rules yet. The app checks nothing in a plan until you add one.</p><div class="te-row">${add}</div></section>`;
  const row = r => `<li><i aria-hidden="true">${S.rules.indexOf(r) + 1}</i><span><b>${esc(ruleText(r))}</b></span>${r.type === 'hard' ? link('Remove', 'rule-drop', {id: r.id}, `Remove: ${ruleText(r)}`) : link('Change', 'rule', {id: r.id}, `Change: ${ruleText(r)}`)}</li>`;
  const group = (id, title, l, none) => `<section class="go-sec" aria-labelledby="${id}"><h2 class="heading" id="${id}">${title}</h2>${l.length ? `<ul class="go-rows pl-list">${l.map(row).join('')}</ul>` : small(none)}</section>`;
  return top + clash + `<div class="pl-rulesgrid">${group('rh-h', 'Checked by the app', S.rules.filter(r => !soft(r)), 'None. The app checks nothing in a plan.')}${group('rs-h', 'Guidance for the AI, not checked', S.rules.filter(soft), 'None.')}
<section class="go-sec pl-foot"><div class="te-row">${add}${S.rules.length > 1 ? btn('Change the order', 'rule-order', SMALL) : ''}</div>${small('The number is the place in your order. If a plan keeps breaking several rules, the first of them is named. The order also tells the AI which guidance matters more.')}${small('A changed rule changes no saved plan.')}</section></div>`;
};

function orderSheet() {
  openDialog('The order of your rules', `<ul class="go-rows pl-order" id="order">${orderRows()}</ul><p class="te-small te-soft" role="status" id="order-say"></p><div class="te-row">${btn('Done', 'close', PRIME)}</div>`);
}
function orderRows() {
  const l = S.rules;
  return l.map((r, i) => `<li><span><b>${esc(ruleText(r))}</b><small>${soft(r) ? 'Guidance' : 'Checked by the app'}</small></span><span class="te-row">${btn('Up', 'rule-move', SMALL, {item: r.id, by: -1}, ` aria-label="Move up: ${esc(ruleText(r))}"${i ? '' : ' disabled'}`)}${btn('Down', 'rule-move', SMALL, {item: r.id, by: 1}, ` aria-label="Move down: ${esc(ruleText(r))}"${i < l.length - 1 ? '' : ' disabled'}`)}</span></li>`).join('');
}
function typeSheet() {
  openDialog('New rule', `<p>What kind of rule?</p><div class="te-bands">${TYPES.map(([t, l, sub]) => { const has = ONE.includes(t) && S.rules.some(r => r.type === t); return `<button class="te-band" type="button" data-act="rule-type" data-type="${t}"${has ? ' aria-disabled="true"' : ''}><span><b>${l}</b><small>${has ? 'You have this rule. Change it in the list.' : sub}</small></span><span></span></button>`; }).join('')}</div>`);
}

const FRESH = {hard: {}, rest: {least: '2', days: []}, most: {most: '5'}, window: {from: '21:00', to: '07:00', every: 'every', days: []}, text: {text: ''}};
const days = (legend, on, e) => `<div class="te-field"><span class="te-legend" id="rd-l">${legend}</span><div class="ca-pick" role="group" aria-labelledby="rd-l"${e ? ' aria-describedby="rd-e"' : ''}>${DAYS.map((d, i) => `<label><input type="checkbox" name="rule-day" id="rd-${i}" value="${i}" aria-label="${FULL[i]}"${e ? ' aria-invalid="true"' : ''}${on.includes(i) ? ' checked' : ''}><span>${d}</span></label>`).join('')}</div>${e ? `<p class="ca-err" id="rd-e" role="alert">${e}</p>` : ''}</div>`;
const num = (id, l, v, hint, e) => field(id, l, text(id, v, e, ' inputmode="numeric" maxlength="2"'), hint, e);
const BODY = {
  hard: () => '<p>A day with a hard session is a hard day. The app also looks at the days next to the plan where you have a confirmed one.</p>',
  rest: (v, e) => num('rule-least', 'At least this many days a week', v.least, 'Leave it empty if you only want fixed days.', e.least) + days('Always on', v.days, e.days),
  most: (v, e) => num('rule-most', 'Sessions a week, at most', v.most, 'A day has up to three sessions.', e.most),
  window: (v, e) => `<div class="pl-pair">${field('rule-from', 'From', text('rule-from', v.from, e.from, ' type="time"', false), '', e.from)}${field('rule-to', 'To', text('rule-to', v.to, e.to, ' type="time"', false), '', e.to)}</div><div class="te-field"><span class="te-legend" id="re-l">On</span><div class="te-seg" role="radiogroup" aria-labelledby="re-l">${[['every', 'Every day'], ['some', 'Chosen weekdays']].map(([k, l]) => `<label><input type="radio" name="rule-every" id="re-${k}" value="${k}"${v.every === k ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></div>${v.every === 'some' ? days('Weekdays', v.days, e.days) : ''}<p class="te-small te-soft" id="rule-over"${v.from > v.to ? '' : ' hidden'}>A window over midnight belongs to the day it starts on.</p>`,
  text: (v, e) => field('rule-text', 'Your words', `<textarea class="te-input pl-text" id="rule-text" maxlength="300" rows="4" aria-describedby="rule-text-h${e.text ? ' rule-text-e' : ''}"${e.text ? ' aria-invalid="true"' : ''}>${esc(v.text)}</textarea>`, `<span id="rule-left">${300 - v.text.length} characters left</span>. The AI reads this. The app does not check it.`, e.text),
};
function ruleForm() {
  const {id, type, v, errs: e} = S.R, name = TYPES.find(t => t[0] === type)[1];
  openDialog(id ? 'Change the rule' : name, `${id ? `<p class="te-small te-soft">${name}</p>` : ''}<form class="go-form pl-form" data-form="rule" novalidate>${BODY[type](v, e)}${small('Saved plans stay as they are.')}<div class="te-row">${id && type === 'hard' ? '' : `<button class="te-btn te-btn--primary" type="submit" id="rule-save">${id ? 'Save' : 'Add the rule'}</button>`}${id ? btn('Remove', 'rule-drop') : btn('Back', 'rule-new')}</div></form>`);
}
const read = () => { const v = S.R.v, on = [...document.querySelectorAll('[name="rule-day"]:checked')].map(x => +x.value); if ($('[name="rule-day"]')) v.days = on; for (const k of ['least', 'most', 'from', 'to', 'text']) if ($(`#rule-${k}`)) v[k] = $(`#rule-${k}`).value.trim(); return v; };
CHANGE['rule-every'] = el => { read(); S.R.v.every = el.value; S.R.errs = {}; ruleForm(); };
INPUT['rule-from'] = INPUT['rule-to'] = () => { const f = $('#rule-from').value, t = $('#rule-to').value; $('#rule-over').hidden = !(f && t && f > t); };
INPUT['rule-text'] = el => { $('#rule-left').textContent = `${300 - el.value.length} characters left`; };
FORM.rule = () => {
  const {type, id} = S.R, v = read(), e = {}, whole = x => /^\d+$/.test(x);
  if (type === 'rest') {
    if (!v.least && !v.days.length) e.least = 'Give a number, choose days, or both.';
    else if (v.least && (!whole(v.least) || +v.least > 7 || +v.least < 1)) e.least = 'From 1 to 6.';
    else if (+v.least === 7 || v.days.length === 7) e[v.days.length === 7 ? 'days' : 'least'] = 'Seven rest days leave no day for a session. Choose six at most.';
  }
  if (type === 'most' && (!whole(v.most) || +v.most < 1 || +v.most > 21)) e.most = v.most === '0' ? '0 sessions leave no plan to write. Choose 1 or more.' : 'From 1 to 21.';
  if (type === 'window') { if (!v.from) e.from = 'Set a time.'; if (!v.to) e.to = 'Set a time.'; else if (v.from === v.to) e.to = 'The end is the same as the start. Choose another time.'; if (v.every === 'some' && !v.days.length) e.days = 'Choose at least one day.'; }
  if (type === 'text' && !v.text) e.text = 'Write what the AI should keep in mind.';
  if (Object.keys(e).length) { S.R.errs = e; ruleForm(); return; }
  const r = {id: id || `n${Date.now()}`, type, ...(type === 'rest' ? {least: +v.least || 0, days: v.days} : type === 'most' ? {most: +v.most} : type === 'window' ? {from: v.from, to: v.to, days: v.every === 'every' ? [0, 1, 2, 3, 4, 5, 6] : v.days} : type === 'text' ? {text: v.text} : {})};
  const i = S.rules.findIndex(x => x.id === id);
  if (i < 0) S.rules.push(r); else S.rules[i] = r;
  done(id ? 'Saved' : 'Added', 'It counts from the next plan on. Saved plans stay as they are.');
};
Object.assign(ACT, {
  'rule-new': typeSheet, 'rule-order': orderSheet,
  'rule-type': b => { S.R = {id: '', type: b.dataset.type, v: JSON.parse(JSON.stringify(FRESH[b.dataset.type])), errs: {}}; ruleForm(); },
  rule: b => { const r = S.rules.find(x => x.id === b.dataset.id); S.R = {id: r.id, type: r.type, v: {...r, least: String(r.least || ''), most: String(r.most || ''), every: r.days?.length === 7 ? 'every' : 'some', days: r.days || []}, errs: {}}; ruleForm(); },
  'rule-drop': b => { if (b.dataset.id) S.R = {id: b.dataset.id}; const r = S.rules.find(x => x.id === S.R.id); openDialog('Remove this rule?', `<p>${esc(label(r))}</p>${small('The next plan does not have to keep it. Saved plans stay as they are.')}<div class="te-row">${btn('Remove the rule', 'rule-gone', ' te-btn--danger')}${btn('Keep the rule', 'close', PRIME)}</div>`); },
  'rule-gone': () => { S.rules = S.rules.filter(x => x.id !== S.R.id); done('Removed', 'Saved plans stay as they are.'); },
  'rule-move': b => { const l = S.rules, i = l.findIndex(x => x.id === b.dataset.item), k = i + +b.dataset.by; [l[i], l[k]] = [l[k], l[i]]; render(); $('#order').innerHTML = orderRows(); const two = [...document.querySelectorAll(`[data-item="${b.dataset.item}"]`)]; (two.find(x => x.dataset.by === b.dataset.by && !x.disabled) || two.find(x => !x.disabled)).focus(); $('#order-say').textContent = `“${ruleText(l[k])}” is now number ${k + 1} of ${l.length}.`; },
});
