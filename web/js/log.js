import * as pending from './pending.js';

export const TOP_MS = 5000;
export const TOP_TOKENS = 15000;
export const LIMIT_MS = 60000;
const LONG_EDGE = 1280;
const CONF = ['', 'A guess: check the portion', 'Fairly sure', 'Sure of this'];
const SETTLED = {title: 'Already settled.', text: 'This meal was already added or discarded. Nothing more was counted.'};
const GONE = {title: 'This proposal is gone.', text: 'It is no longer stored, so it can’t be added. Nothing was counted. Log the meal again.'};
const NO_CONNECTION = 'No connection. Your meal is kept on this device until you send or discard it.';

let ctx = null;
let root = null;
let zone = '';
let zoneAsked = false;
let ticker = 0;
let S = fresh();

function fresh(keep = {}) {
  return {stage: 'capture', capture: null, proposal: null, items: [], time: '', meal: null, day: null, dayDate: '', sentOn: new Set(), error: '', notice: null, unsent: keep.unsent || [], typed: '', adding: '', busy: ''};
}

export const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
export const n = x => Math.round(+x || 0).toLocaleString('en-US');
const sec = ms => (ms / 1000).toFixed(1);
const r2 = x => Math.round((+x || 0) * 100) / 100;
export const r4 = x => +(+x || 0).toFixed(4);
export const btn = (label, act, cls = '', extra = '') => `<button class="te-btn${cls}" type="button" data-act="${act}"${extra}>${label}</button>`;
const head = (title, sub) => `<header class="top"><h1 class="title" id="lg-h" tabindex="-1">${title}</h1>${sub ? `<p class="te-small te-soft">${sub}</p>` : ''}</header>`;
export const blk = (html, attrs = '') => `<section class="blk"${attrs}>${html}</section>`;
export const line = (k, v, c = '') => `<div${c ? ` class="${c}"` : ''}><dt>${k}</dt><dd>${v}</dd></div>`;

// ---------- time, in the owner's zone (R10) ----------
export const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };

function wallParts(ms, tz) {
  const f = new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return {y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute};
}
const pad = x => String(x).padStart(2, '0');
export function toWall(ms, tz) {
  const p = wallParts(ms, tz);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`;
}
export function fromWall(wall, tz) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(wall || '');
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const offset = at => { const p = wallParts(at, tz); return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) - Math.floor(at / 60000) * 60000; };
  let at = guess - offset(guess);
  at = guess - offset(at);
  return new Date(at);
}
const tz = () => zone || deviceZone();
const hhmm = iso => toWall(Date.parse(iso), tz()).slice(11);
const today = () => toWall(Date.now(), tz()).slice(0, 10);
const dateOf = iso => toWall(Date.parse(iso), tz()).slice(0, 10);
const mealDate = () => (S.time || '').slice(0, 10) || today();
function dayWord(date) {
  if (date === today()) return 'today';
  const year = date.slice(0, 4) === today().slice(0, 4) ? {} : {year: 'numeric'};
  return new Date(date + 'T12:00:00Z').toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short', ...year, timeZone: 'UTC'}).replace(',', '');
}
function madeAt(iso) {
  const wall = toWall(Date.parse(iso), tz());
  if (wall.slice(0, 10) === today()) return wall.slice(11);
  const d = new Date(wall.slice(0, 10) + 'T12:00:00Z');
  return `${d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC'})}, ${wall.slice(11)}`;
}

// ---------- the photo: capture time from EXIF, else the file's time; reduced on the device ----------
function ascii(v, at, len) {
  let s = '';
  for (let i = 0; i < len && at + i < v.byteLength; i++) { const c = v.getUint8(at + i); if (!c) break; s += String.fromCharCode(c); }
  return s;
}

function readTiff(v, t) {
  const le = v.getUint16(t) === 0x4949;
  const u16 = o => v.getUint16(t + o, le), u32 = o => v.getUint32(t + o, le);
  const ifd = o => {
    const out = {}, count = u16(o);
    for (let i = 0; i < count; i++) { const e = o + 2 + i * 12; out[u16(e)] = {count: u32(e + 4), at: e + 8}; }
    return out;
  };
  const str = ent => ascii(v, t + (ent.count > 4 ? u32(ent.at) : ent.at), ent.count);
  const ptr = ifd(u32(4))[0x8769];
  if (!ptr) return null;
  const ex = ifd(u32(ptr.at));
  const when = ex[0x9003] || ex[0x9004];
  const m = when && /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/.exec(str(when));
  if (!m) return null;
  const off = ex[0x9011] ? str(ex[0x9011]) : '';
  return {wall: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`, offset: /^[+-]\d{2}:\d{2}$/.test(off) ? off : ''};
}

export async function exifTime(file) {
  try {
    const v = new DataView(await file.slice(0, 262144).arrayBuffer());
    if (v.getUint16(0) !== 0xFFD8) return null;
    let at = 2;
    while (at + 4 < v.byteLength) {
      const marker = v.getUint16(at), size = v.getUint16(at + 2);
      if ((marker & 0xFF00) !== 0xFF00 || marker === 0xFFDA) return null;
      if (marker === 0xFFE1 && ascii(v, at + 4, 4) === 'Exif') {
        const found = readTiff(v, at + 10);
        if (!found) return null;
        if (found.offset) return new Date(`${found.wall}:00${found.offset}`);
        return fromWall(found.wall, tz());
      }
      at += 2 + size;
    }
  } catch {
    return null;
  }
  return null;
}

async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file, {imageOrientation: 'from-image'});
    const k = Math.min(1, LONG_EDGE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * k);
    canvas.height = Math.round(bmp.height * k);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    if (bmp.close) bmp.close();
    const out = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', 0.85));
    return out || file;
  } catch {
    return file;
  }
}

// ---------- items: TopEnd does the sums from the AI's values for its portion ----------
const confStep = c => c < 0.5 ? 1 : c < 0.8 ? 2 : 3;
export const toItem = (src, how) => ({src, how, q: +src.quantity || 0, was: +src.quantity || 0});
// A portion has to be above 0; a food stored at 0 has no values left to scale.
export function portionProblem(it) {
  if (!(+it.src.quantity > 0)) return `No values at 0 ${it.src.unit || 'g'}. Remove it and add it again.`;
  return it.q > 0 ? '' : 'Enter a portion above 0, or remove it.';
}
export function badPortion({ctx, root, items}) {
  const i = items.findIndex(portionProblem);
  if (i < 0) return false;
  ctx.say(`Not saved. ${items[i].src.name || 'Food'}: ${portionProblem(items[i])}`);
  root.querySelector(`#qty-${i}`)?.focus();
  return true;
}
const isGuess = it => it.how === 'ai' && it.q === it.was;

export function scaled(it) {
  const s = it.src, base = +s.quantity || 0, f = base ? it.q / base : 0, m = s.macros || {};
  const each = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, typeof v === 'number' ? r2(v * f) : v]));
  return {...s, quantity: it.q, kcal: r2(s.kcal * f), macros: {...m, proteinG: r2((m.proteinG || 0) * f), fat: each(m.fat), carbs: each(m.carbs)},
    micros: (s.micros || []).map(x => ({...x, amount: r2(x.amount * f)}))};
}

export function totals(items) {
  const t = {k: 0, p: 0, c: 0, f: 0};
  for (const it of items) {
    const m = it.macros || {};
    t.k += +it.kcal || 0;
    t.p += +m.proteinG || 0;
    t.c += +(m.carbs && m.carbs.totalG) || 0;
    t.f += +(m.fat && m.fat.totalG) || 0;
  }
  return t;
}
const current = () => S.items.map(scaled);
const unitWord = u => u === 'ml' ? 'millilitres' : 'grams';
function itemState(it) {
  const problem = portionProblem(it);
  if (problem) return problem;
  if (it.how === 'mine') return 'Added by you';
  if (it.q !== it.was) return `Changed by you. ${it.how === 'ai' ? 'The AI guessed' : 'It was'} ${n(it.was)} ${it.src.unit || 'g'}`;
  return it.how === 'ai' ? `AI guess. ${CONF[confStep(+it.src.confidence || 0)]}` : 'As confirmed';
}

// ---------- working and cost (R17) ----------
function tokensOf(p) {
  const t = p.tokens;
  if (t && typeof t === 'object') { const i = +(t.input ?? t.in ?? 0), o = +(t.output ?? t.out ?? 0); return {total: +(t.total ?? i + o), i, o}; }
  return {total: +t || 0};
}
export const isOver = p => tokensOf(p).total > TOP_TOKENS || (+p.durationMs || 0) > TOP_MS;

function costHtml(p) {
  const tok = tokensOf(p), ms = +p.durationMs || 0;
  const over = [tok.total > TOP_TOKENS && `${n(tok.total - TOP_TOKENS)} tokens`, ms > TOP_MS && `${sec(ms - TOP_MS)} s`].filter(Boolean);
  const feature = p.source === 'typed' ? 'Typed meal' : 'Meal photo';
  return `<p><strong>${over.length ? `Over its top end by ${over.join(' and ')}.` : 'Inside both top ends.'}</strong> ${feature}${p.createdAt ? `, ${hhmm(p.createdAt)}` : ''}.</p>
<div class="te-tubes">${tube(`Tokens: ${n(tok.total)} of ${n(TOP_TOKENS)}`, tok.total / TOP_TOKENS, n(Math.abs(TOP_TOKENS - tok.total)), tok.total > TOP_TOKENS ? `tokens over the top end of ${n(TOP_TOKENS)}` : `tokens of headroom, of ${n(TOP_TOKENS)}`)}${tube(`Time: ${sec(ms)} of ${sec(TOP_MS)} seconds`, ms / TOP_MS, sec(Math.abs(TOP_MS - ms)), ms > TOP_MS ? `seconds over the top end of ${sec(TOP_MS)}` : `seconds of headroom, of ${sec(TOP_MS)}`)}</div>
<dl class="te-lines">${line('Provider', esc(p.provider || 'Unknown'))}${p.model ? line('Model', esc(p.model)) : ''}${tok.i != null ? line('Tokens sent', n(tok.i)) + line('Tokens in the answer', n(tok.o)) : line('Tokens', n(tok.total))}${line('Time', sec(ms) + ' s')}</dl>`;
}

function tube(label, lv, fig, cap) {
  return `<figure class="te-tube${lv > 1 ? ' te-tube--over' : ''}" aria-label="${label}" data-v="--lv:${r4(lv)}"><div class="te-tube__glass"><i></i></div><figcaption><b class="te-fig" data-v="--fs:${String(fig).length > 5 ? 44 : 56}px">${fig}</b><span>${cap}</span></figcaption></figure>`;
}
const costLink = p => `<button class="te-link" type="button" data-act="lg-cost">Working and cost${isOver(p) ? ': over its top end' : ''}</button>`;

// ---------- the day's energy as a level (kit), when the day's target is known ----------
export const figSize = (s, past) => { const L = String(s).length, i = L <= 3 ? 0 : L === 4 ? 1 : L === 5 ? 2 : 3; return (past ? [64, 64, 56, 48] : [140, 116, 92, 72])[i]; };

const TOP_LINE = 52, ROOM = 508, FIGURE_GAP = 24, FIGURE_REST = 54, LABEL = 36, LAYER = 44;

// Only as tall as its content: the gap above the figure is fixed, what is counted keeps its share of the
// rest, and the layers, the label of what is proposed and the part under the sheet keep the room they need.
function fitted(o, fs, full) {
  const at = o.lv + (o.pv || 0), foot = o.foot || 0, layers = (o.layers || []).length;
  const head = Math.min(FIGURE_GAP + FIGURE_REST + Math.round(fs * 0.8), (1 - at) * ROOM), all = head / (1 - at);
  const rows = o.lv > 0 ? Math.min(o.lv * full, 24 + foot + layers * LAYER + (layers - 1) * 8) : 0;
  let light = Math.max(o.lv * all, rows);
  const mist = o.pv ? Math.max(o.pv * all, LABEL, foot + LABEL - light) : 0;
  light = Math.min(light, full - head - mist);
  const H = Math.round(head + light + mist);
  return {h: TOP_LINE + H, lv: r4(light / H), pv: r4(mist / H)};
}

export function level(id, o) {
  let h = o.h || 520, lv = r4(o.lv), pv = r4(o.pv);
  const at = Math.min(1, lv + pv), over = lv + pv > 1;
  const H = h - (over ? 150 : 52), fs0 = figSize(o.fig), high = !over && (1 - at) * (o.fit ? ROOM : H) < Math.round(fs0 * 0.8) + 64;
  const fs = high ? Math.round(fs0 * 0.66) : fs0, heroH = Math.round(fs * 0.8) + 64;
  const gh = Math.round(Math.min(pv, Math.max(0, 1 - lv)) * H);
  const under = high && pv && gh < heroH && Math.min(1, lv) * H >= heroH + 30, thru = high && pv && gh < heroH && !under;
  if (o.fit && !over && !high) ({h, lv, pv} = fitted(o, fs, H));
  const vars = `--h:${h}px;--lv:${lv};--pv:${pv};--hero-h:${high && pv && !under ? Math.max(0, heroH - gh) : heroH}px${under ? ';--hl:min(var(--lv),1)' : ''}${o.foot ? `;--foot:${o.foot}px` : ''}`;
  return `<section class="te-level${over ? ' te-level--over' : ''}${high ? ' te-level--high' : ''}${thru ? ' te-level--thru' : ''}" id="${id}" aria-label="${o.label}" data-v="${vars}">
<p class="te-top"><span>${o.top[0]}</span><span>${o.top[1]}</span></p>
${over ? `<p class="te-past"><b class="te-fig" data-v="--sfs:${figSize(o.over[0], 1)}px">${o.over[0]}</b><span>${o.over[1]}</span></p>` : `<p class="te-hero"><b class="te-fig" data-v="--fs:${fs}px">${o.fig}</b><span>${o.cap}</span></p>`}
<div class="te-light">${(o.layers || []).map(l => `<div class="te-layer" data-v="--w:${Math.max(1, Math.round(l.w))}"><div><span><b>${l.name}</b>${l.sub ? `<small>${l.sub}</small>` : ''}</span><i>${l.num}</i></div></div>`).join('')}</div>
${pv ? `<div class="te-mist"><em>${o.mist}</em></div>` : ''}</section>`;
}

export const mealName = items => (items || []).map(i => i.name).filter(Boolean).join(', ') || 'Meal';
const mealKcal = m => m.totals && m.totals.kcal != null ? +m.totals.kcal : totals(m.items || []).k;
const mealLayers = meals => meals.map(m => ({w: mealKcal(m), name: esc(mealName(m.items || [])), sub: `${m.eatenAt ? hhmm(m.eatenAt) : ''}, ${m.source === 'typed' ? 'typed' : 'from a photo'}`, num: n(mealKcal(m))}));

function dayLevel(id, o = {}) {
  const d = S.day, top = d.top, k = d.meals.reduce((a, m) => a + mealKcal(m), 0), pend = o.pend || 0, sum = k + pend, sfx = pend ? ' if you add it' : '';
  return level(id, {h: o.h, foot: o.foot, fit: true, lv: k / top, pv: pend / top, top: ['Top end', n(top) + ' kcal'], fig: n(Math.max(0, top - sum)), cap: 'kcal of headroom' + sfx,
    over: ['+' + n(sum - top), 'kcal over the top end' + sfx], layers: mealLayers(d.meals), mist: 'Proposed, not counted yet',
    label: `Energy: ${n(k)} of ${n(top)} kilocalories counted${pend ? `, ${n(pend)} more proposed and not counted yet` : ''}`});
}

async function readDay(date) {
  const q = `from=${date}&to=${date}`;
  try {
    const [days, targets] = await Promise.all([
      ctx.api(`/api/nutrition/days?${q}&zone=${encodeURIComponent(tz())}`),
      ctx.api(`/api/nutrition/targets?${q}`).catch(e => { if (e instanceof ctx.SignedOut) throw e; return null; }),
    ]);
    if (!days.ok) return null;
    const [d] = await days.json(), [t] = targets && targets.ok ? await targets.json().catch(() => []) : [];
    return {top: t && +t.kcal > 0 ? +t.kcal : 0, meals: (d && d.meals) || []};
  } catch {
    return null;
  }
}

async function loadDay(date) {
  const state = S;
  state.dayDate = date;
  const d = await readDay(date);
  if (S === state && state.dayDate === date) state.day = d && d.top ? d : null;
}

async function loadZone() {
  if (zoneAsked) return;
  zoneAsked = true;
  try {
    const res = await ctx.api('/api/nutrition/profile');
    if (res.ok) { const p = await res.json(); if (p && p.zone) zone = p.zone; }
  } catch { /* the device's zone stands in until the profile answers */ }
}

// ---------- screens ----------
export const keptWhere = unsent => unsent.some(u => u.unstored) ? 'This device does not store it: send it before you close TopEnd.' : 'Kept on this device until you send or discard it.';

function unsentHtml() {
  if (!S.unsent.length) return '';
  const rows = S.unsent.map(u => {
    const what = u.kind === 'photo' ? 'Meal photo' : `“${esc(u.text)}”`, at = madeAt(u.takenAt), name = `${u.kind === 'photo' ? 'meal photo' : esc(u.text)}, made at ${at}`;
    return `<div class="s1-row"><div><strong>${what}</strong><br><span class="te-small te-soft">Made at ${at}</span></div><div class="te-row">${btn('Send', 'lg-send', ' te-btn--small te-btn--primary', ` data-id="${u.id}" aria-label="Send ${name}"`)}${btn('Discard', 'lg-drop', ' te-btn--small', ` data-id="${u.id}" aria-label="Discard ${name}"`)}</div></div>`;
  }).join('');
  return `<section class="blk blk--rows" aria-labelledby="us-h"><h2 class="heading" id="us-h">Not sent yet</h2><p class="te-small te-soft">${keptWhere(S.unsent)}</p>${rows}</section>`;
}

function captureHtml() {
  const note = S.notice ? `<section class="s1-note" aria-labelledby="lg-note"><h2 id="lg-note">${S.notice.title}</h2><p class="te-small">${S.notice.text}</p></section>` : '';
  return head('Log a meal', 'Take a photo of your plate. The AI names the foods, you check the portions, TopEnd does the sums.') + note
    + '<div class="viewfinder" aria-hidden="true"><div class="plate"><i class="f1"></i><i class="f2"></i><i class="f3"></i></div></div>'
    + blk(`<input type="file" id="lg-photo" accept="image/*" hidden>${btn('Take or choose a photo', 'lg-shoot', ' te-btn--primary te-btn--block')}<p class="te-small te-soft">The photo goes to your AI provider to name the foods. Top ends for each meal: ${n(TOP_TOKENS)} tokens and ${sec(TOP_MS)} s.</p>`)
    + `<form class="blk" id="lg-typed"><h2 class="heading">Or type the meal</h2><div class="te-field"><label for="lg-text">What you ate</label><input class="te-input" id="lg-text" type="text" autocomplete="off" maxlength="500" required value="${esc(S.typed)}" placeholder="Two eggs and a slice of toast"></div><div class="te-row"><button class="te-btn" type="submit">Send typed meal</button></div></form>`
    + unsentHtml();
}

function waitHtml() {
  const photo = S.capture && S.capture.kind === 'photo';
  return head(photo ? 'Reading your photo' : 'Reading your meal', 'Stay on this screen. The AI names the foods and guesses the grams; after 60 seconds it gives up.')
    + `<div class="te-bands" aria-busy="true"><div class="te-band" id="lg-wait" data-v="--lv:0"><span><b>Naming the foods</b><small id="lg-elapsed">0 s</small></span><span><small>of 60 s</small></span></div></div>`
    + blk(`<p class="te-small te-soft">Top ends: ${n(TOP_TOKENS)} tokens and ${sec(TOP_MS)} s. Past a top end shows as over, not failed.</p>`);
}

const FAIL = {
  slow: ['The AI took too long', 'No answer within 60 seconds.'],
  error: ['The AI could not read it', 'Something went wrong while reading.'],
  empty: ['No food found', ''],
};

function failedHtml() {
  const photo = S.capture.kind === 'photo', [title, why] = FAIL[S.error];
  const what = S.error === 'empty' ? (photo ? 'The AI found no food on this photo.' : 'The AI found no food in what you typed.') : why;
  return head(title, `${what} ${photo ? 'Your photo is kept here.' : 'What you typed is kept here.'} Try again, or type the meal instead.`)
    + blk(`<div class="te-row">${btn('Try again', 'lg-retry', ' te-btn--primary')}${btn('Type it instead', 'lg-type')}</div>`);
}

function itemRow(it, i) {
  const s = it.src, name = esc(s.name || 'Food'), unit = s.unit === 'ml' ? 'ml' : 'g';
  return `<li class="te-item"><div><strong>${name}</strong><br><span class="te-small te-soft">${s.fdcId ? `USDA FoodData Central ${esc(s.fdcId)}` : 'No USDA match'}</span></div>
<label class="te-item__qty"><span class="te-sr">Portion of ${name} in ${unitWord(unit)}</span><input class="te-input te-input--num${isGuess(it) ? ' is-ai' : ''}" id="qty-${i}" type="number" inputmode="numeric" min="0" max="5000" step="5" value="${r2(it.q)}" data-in="qty" data-id="${i}"><span class="te-unit">${unit}</span></label>
<div class="te-item__foot"><span id="st-${i}">${itemState(it)}</span>${btn('Remove', 'lg-remove', ' te-btn--small', ` data-id="${i}" aria-label="Remove ${name}"`)}</div></li>`;
}

function totalsHtml(items) {
  const t = totals(items.map(scaled));
  return `<p class="te-small te-soft">Totals, added up by TopEnd from USDA values</p><dl class="te-lines">${line('Energy', n(t.k) + ' kcal', 'is-sum')}${line('Protein', n(t.p) + ' g')}${line('Carbohydrate', n(t.c) + ' g')}${line('Fat', n(t.f) + ' g')}</dl>`;
}

// The check of a meal's foods: a proposal here, a saved meal in Change the meal (nutrition.js).
export const checkHtml = (items, time, busy, adding = '') => `<ul>${items.map(itemRow).join('')}</ul>
<form class="te-field" id="lg-add"><label for="p-add">Add a food the AI missed</label><div class="coach-form"><input class="te-input" id="p-add" type="text" autocomplete="off" maxlength="200" required placeholder="A glass of milk" value="${esc(adding)}"><button class="te-btn" type="submit"${busy === 'add' ? ' disabled' : ''}>${busy === 'add' ? 'Adding' : 'Add'}</button></div></form>
<div class="te-field"><label for="p-time">Meal time</label><input class="te-input" id="p-time" type="datetime-local" required value="${time}" data-in="time"></div>
<div class="te-totals" id="p-totals">${totalsHtml(items)}</div>`;

const saveLabel = () => !S.items.length ? 'Add one food first' : `${S.busy === 'save' ? 'Adding to' : 'Add to'} ${dayWord(mealDate())}`;
const proposalLevel = () => S.day ? dayLevel('p-level', {h: 560, foot: 56, pend: totals(current()).k}) : '';

function proposalHtml() {
  const p = S.proposal, count = S.items.length, any = count > 0;
  return head('Check the proposal', 'The AI named the foods and guessed the grams. Correct a portion, remove what is wrong, add what is missing. TopEnd does the sums.')
    + proposalLevel()
    + `<section class="te-sheet${S.day ? ' te-sheet--dock' : ''}" aria-label="AI proposal"><p class="te-small te-soft">${esc(p.provider || 'The AI')} found ${p.items.length} ${p.items.length === 1 ? 'food' : 'foods'}. Nothing is counted until you add it.</p>
${checkHtml(S.items, S.time, S.busy, S.adding)}
<div class="te-row">${btn(saveLabel(), 'lg-save', ' te-btn--primary', any && !S.busy ? '' : ' disabled')}${btn('Discard', 'lg-reject', '', S.busy ? ' disabled' : '')}</div>
${costLink(p)}</section>`;
}

function mealRow(m) {
  const items = m.items || [], t = totals(items), p = S.proposal;
  return `<article class="te-meal"><div class="te-meal__top"><h3>${esc(mealName(items))}</h3><span class="te-num">${n(t.k)} <small>kcal</small></span></div>
<p class="te-small">Protein ${n(t.p)} g, carbs ${n(t.c)} g, fat ${n(t.f)} g</p>
<p class="te-small te-soft">${hhmm(m.eatenAt)}, ${m.source === 'typed' ? 'typed by you, checked by you' : 'from a photo, checked by you'}.</p>
${p ? costLink(p) : ''}</article>`;
}

function savedHtml() {
  const m = S.meal, day = dayWord(dateOf(m.eatenAt));
  return head(`Added to ${day}`, `${n(totals(m.items || []).k)} kcal now counts toward ${day}.`)
    + (S.day ? dayLevel('s-day', {h: 420}) : '')
    + blk(mealRow(m) + `<div class="te-row">${btn('Done', 'lg-done', ' te-btn--primary')}${btn('Log another', 'lg-again')}</div>`);
}

const SCREENS = {capture: captureHtml, wait: waitHtml, failed: failedHtml, proposal: proposalHtml, saved: savedHtml};

export function applyVars(el) {
  for (const node of el.querySelectorAll('[data-v]')) {
    for (const pair of node.dataset.v.split(';')) {
      const at = pair.indexOf(':');
      if (at > 0) node.style.setProperty(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
    }
  }
}

function render({focus = false, keep = ''} = {}) {
  if (!root || !root.isConnected) return;
  const was = document.activeElement, wasId = was && root.contains(was) ? was.id || '' : '';
  const typing = root.querySelector('#lg-text');
  if (typing) S.typed = typing.value;
  root.innerHTML = SCREENS[S.stage]();
  applyVars(root);
  tick();
  const target = keep ? root.querySelector(keep) : null;
  if (target) target.focus({preventScroll: true});
  else if (focus) root.querySelector('#lg-h').focus({preventScroll: true});
  else if (wasId && root.querySelector('#' + CSS.escape(wasId))) root.querySelector('#' + CSS.escape(wasId)).focus({preventScroll: true});
}

function tick() {
  const band = root && root.querySelector('#lg-wait');
  if (!band) return;
  const s = Math.floor((Date.now() - S.started) / 1000);
  band.querySelector('#lg-elapsed').textContent = `${s} s`;
  band.style.setProperty('--lv', String(r4(Math.min(1, s / 60))));
}

function go(stage, say, keep = '') {
  S.stage = stage;
  if (stage !== 'wait') { clearInterval(ticker); ticker = 0; }
  render({focus: true, keep});
  root.scrollTop = 0;
  if (say) ctx.say(say);
}

// ---------- the calls ----------
async function refreshUnsent() {
  S.unsent = await pending.list();
}

async function keepCapture() {
  const c = S.capture;
  const rec = await pending.keep(c);
  c.pendingId = rec.id;
  await refreshUnsent();
}

async function keepUnsent() {
  await keepCapture();
  const text = S.unsent.some(u => u.unstored) ? `No connection. ${keptWhere(S.unsent)}` : NO_CONNECTION;
  S.notice = {title: 'No connection.', text};
  S.typed = '';
  go('capture', text);
}

async function send() {
  const state = S, c = S.capture;
  S.notice = null;
  if (!navigator.onLine) return keepUnsent();
  S.started = Date.now();
  clearInterval(ticker);
  ticker = setInterval(tick, 1000);
  go('wait', c.kind === 'photo' ? 'Reading your photo.' : 'Reading your meal.');
  let res;
  try {
    const init = {method: 'POST', timeout: LIMIT_MS};
    if (c.kind === 'photo') {
      const form = new FormData();
      form.append('photo', c.photo, 'meal.jpg');
      form.append('takenAt', c.takenAt);
      init.body = form;
    } else {
      init.headers = {'Content-Type': 'application/json'};
      init.body = JSON.stringify({text: c.text});
    }
    res = await ctx.api('/api/nutrition/proposals', init);
  } catch (e) {
    clearInterval(ticker);
    if (e instanceof ctx.SignedOut) return;
    if (e instanceof ctx.TimedOut) return fail('slow');
    return keepUnsent();
  }
  if (res.status === 502 || res.status === 503) return keepUnsent();
  if (res.status === 504) return fail('slow');
  if (!res.ok) return fail('error');
  const p = await res.json().catch(() => null);
  if (!p || !Array.isArray(p.items)) return fail('error');
  if (!p.items.length) return fail('empty');
  if (c.pendingId) { await pending.discard(c.pendingId).catch(() => {}); await refreshUnsent(); }
  S.proposal = p;
  S.items = p.items.map(it => toItem(it, 'ai'));
  S.time = toWall(Date.parse(c.takenAt) || Date.now(), tz());
  await loadDay(mealDate());
  if (S !== state) return;
  go('proposal', `Check the proposal. ${p.items.length} ${p.items.length === 1 ? 'food' : 'foods'} found.`);
}

async function fail(kind) {
  await keepCapture();
  S.error = kind;
  const [title] = FAIL[kind];
  go('failed', title + '.');
}

const checking = () => {
  const state = S;
  return {ctx, root, state, items: S.items, render, open: () => S === state};
};

export async function addFood({ctx, root, state, items, render, open}, text) {
  state.busy = 'add';
  state.adding = text;
  render({keep: '#p-add'});
  let found = null, why = 'Could not add it. Try again.';
  try {
    const res = await ctx.api('/api/nutrition/proposals', {method: 'POST', timeout: LIMIT_MS, headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text})});
    if (res.ok) { const p = await res.json().catch(() => null); found = p && Array.isArray(p.items) ? p.items : null; if (found && !found.length) why = `No food found in “${text}”.`; }
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  if (!open()) return;
  state.busy = '';
  if (found && found.length) {
    items.push(...found.map(it => toItem(it, 'mine')));
    state.adding = '';
    render({keep: '#p-add'});
    ctx.say(`Added ${found.map(i => i.name).join(', ')}.`);
    return;
  }
  render({keep: '#p-add'});
  ctx.say(why);
}

export function removeFood({ctx, items, render}, i) {
  const [gone] = items.splice(i, 1);
  render({keep: items.length ? `[data-act="lg-remove"][data-id="${Math.min(i, items.length - 1)}"]` : '#p-add'});
  ctx.say(`Removed ${gone.src.name || 'the food'}.`);
}

export function changePortion({root, items}, el) {
  const i = +el.dataset.id, it = items[i];
  if (!it) return;
  const v = +el.value;
  it.q = Number.isFinite(v) && v > 0 ? v : 0;
  el.setAttribute('aria-invalid', String(!!portionProblem(it)));
  el.classList.toggle('is-ai', isGuess(it));
  root.querySelector(`#st-${i}`).textContent = itemState(it);
  root.querySelector('#p-totals').innerHTML = totalsHtml(items);
}

const leave = notice => {
  S = fresh({unsent: S.unsent});
  S.notice = notice;
  go('capture', `${notice.title} ${notice.text}`);
};

// 409: the proposal is a meal already, or discarded. The day says which.
async function settled(state) {
  for (const date of new Set([...state.sentOn, mealDate()])) {
    const d = await readDay(date);
    if (S !== state) return;
    const meal = d && d.meals.find(m => m.proposalId === state.proposal.id);
    if (!meal) continue;
    state.busy = '';
    state.meal = meal;
    state.day = d.top ? d : null;
    const day = dayWord(dateOf(meal.eatenAt));
    go('saved', `This meal was already added to ${day}. It counts once.`);
    return;
  }
  leave(SETTLED);
}

// True when the answer ended the proposal: settled earlier, or erased.
async function ended(res, state) {
  if (res && res.status === 409) { await settled(state); return true; }
  if (res && res.status === 404) { leave(GONE); return true; }
  return false;
}

async function save() {
  const state = S, eaten = fromWall(S.time, tz());
  if (!eaten) { ctx.say('Enter the meal time.'); root.querySelector('#p-time')?.focus(); return; }
  if (badPortion(checking())) return;
  S.busy = 'save';
  S.sentOn.add(mealDate());
  render({keep: '[data-act="lg-save"]'});
  let res = null;
  try {
    res = await ctx.api('/api/nutrition/meals', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({proposalId: S.proposal.id, eatenAt: eaten.toISOString(), items: current()})});
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  ctx.wrote();
  if (S !== state || await ended(res, state)) return;
  S.busy = '';
  if (!res || !res.ok) {
    render({keep: '[data-act="lg-save"]'});
    ctx.say('Not added. TopEnd can’t reach its server. Try again.');
    return;
  }
  const meal = await res.json().catch(() => ({}));
  S.meal = {eatenAt: eaten.toISOString(), source: S.proposal.source, items: current(), ...meal};
  const date = dateOf(S.meal.eatenAt);
  await loadDay(date);
  if (S === state) go('saved', `Added to ${dayWord(date)}.`);
}

async function reject() {
  const state = S;
  S.busy = 'reject';
  render();
  let res = null;
  try {
    res = await ctx.api(`/api/nutrition/proposals/${encodeURIComponent(S.proposal.id)}/reject`, {method: 'POST'});
  } catch (e) {
    if (e instanceof ctx.SignedOut) return;
  }
  if (S !== state || await ended(res, state)) return;
  S.busy = '';
  if (!res || !res.ok) { render({keep: '[data-act="lg-reject"]'}); ctx.say('Not discarded. TopEnd can’t reach its server. Try again.'); return; }
  S = fresh({unsent: S.unsent});
  go('capture', 'Discarded. Nothing was counted.');
}

async function pickPhoto(file) {
  if (!file) return;
  const taken = await exifTime(file);
  const at = taken && !isNaN(taken) ? taken : new Date(file.lastModified || Date.now());
  const photo = await shrink(file);
  S.capture = {kind: 'photo', photo, takenAt: at.toISOString()};
  send();
}

async function sendUnsent(id) {
  const rec = await pending.get(id).catch(() => null);
  if (!rec) { await refreshUnsent(); render(); return; }
  S.capture = {kind: rec.kind, photo: rec.photo, text: rec.text, takenAt: rec.takenAt, pendingId: rec.id};
  send();
}

async function dropUnsent(id) {
  await pending.discard(id).catch(() => {});
  await refreshUnsent();
  if (!S.unsent.length) S.notice = null;
  render({focus: !S.unsent.length});
  if (S.unsent.length) root.querySelector('[data-act="lg-send"]')?.focus();
  ctx.say('Discarded.');
}

// ---------- events ----------
const ACTS = {
  'lg-shoot': () => root.querySelector('#lg-photo').click(),
  'lg-retry': () => send(),
  'lg-type': async () => {
    const c = S.capture, words = c.kind === 'typed';
    S.typed = words ? c.text : '';
    if (words && c.pendingId) { await pending.discard(c.pendingId).catch(() => {}); await refreshUnsent(); }
    go('capture', '', '#lg-text');
  },
  'lg-remove': el => removeFood(checking(), +el.dataset.id),
  'lg-save': save,
  'lg-reject': reject,
  'lg-cost': () => { const box = ctx.openSheet('Working and cost', costHtml(S.proposal)); applyVars(box); },
  'lg-done': () => { S = fresh({unsent: S.unsent}); ctx.home(); },
  'lg-again': () => { S = fresh({unsent: S.unsent}); go('capture'); },
  'lg-send': el => sendUnsent(el.dataset.id),
  'lg-drop': el => dropUnsent(el.dataset.id),
};

function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (b && ACTS[b.dataset.act] && !b.disabled) ACTS[b.dataset.act](b);
}

function onInput(e) {
  const el = e.target;
  if (el.id === 'p-add') { S.adding = el.value; return; }
  if (el.dataset.in === 'time') { S.time = el.value; followDay(); return; }
  if (el.dataset.in !== 'qty') return;
  changePortion(checking(), el);
  drawDay();
}

// In place, so the field being typed in keeps its focus.
function drawDay() {
  const sheet = root.querySelector('.te-sheet'), button = root.querySelector('[data-act="lg-save"]');
  if (S.stage !== 'proposal' || !sheet) return;
  root.querySelector('#p-level')?.remove();
  sheet.insertAdjacentHTML('beforebegin', proposalLevel());
  sheet.classList.toggle('te-sheet--dock', !!S.day);
  applyVars(root);
  button.textContent = saveLabel();
}

async function followDay() {
  const date = mealDate();
  drawDay();
  if (date === S.dayDate) return;
  await loadDay(date);
  if (root && root.isConnected) drawDay();
}

function onSubmit(e) {
  e.preventDefault();
  if (e.target.id === 'lg-typed') {
    const text = root.querySelector('#lg-text').value.trim();
    if (!text) return;
    S.typed = text;
    S.capture = {kind: 'typed', text, takenAt: new Date().toISOString()};
    send();
  }
  if (e.target.id === 'lg-add' && !S.busy) {
    const text = root.querySelector('#p-add').value.trim();
    if (text) addFood(checking(), text);
  }
}

function onChange(e) {
  if (e.target.id === 'lg-photo') { const f = e.target.files && e.target.files[0]; e.target.value = ''; pickPhoto(f); }
}

// ---------- the shell's side ----------
export async function mount(el, shellCtx, {focus = false} = {}) {
  ctx = shellCtx;
  if (root !== el) {
    root = el;
    el.addEventListener('click', onClick);
    el.addEventListener('input', onInput);
    el.addEventListener('submit', onSubmit);
    el.addEventListener('change', onChange);
  }
  render({focus});
  if (focus && S.stage === 'capture') ctx.say('Log a meal');
  const hadZone = zoneAsked, had = S.unsent.length;
  await loadZone();
  await refreshUnsent();
  if (root === el && S.stage === 'capture' && (S.unsent.length !== had || !hadZone)) render();
}

// A failed capture is under "Not sent yet" by now. A note on Log a meal belongs to the visit that caused it.
export function again() {
  if (S.stage === 'saved' || S.stage === 'failed') S = fresh({unsent: S.unsent});
  if (S.stage === 'capture') S.notice = null;
}

// After an erase that covers meals: the open proposal is gone from the store. What waits on the device stays.
export function forget() {
  if (!S.proposal) return;
  S = fresh({unsent: S.unsent});
  if (root && root.isConnected) go('capture');
}
