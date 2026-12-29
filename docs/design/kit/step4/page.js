import {wordmark} from '../app/js/signin.js';
import {level, band, applyVars, n} from '../app/js/log.js';
import {DAYS, TODAY, FIRST, WALK, STRENGTH, shift, weekday, clock, day, longDay, days, older} from './data.js';

const name = location.hash.slice(1).split('.')[0] || 'day';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const data = o => Object.entries(o).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
const btn = (label, act, cls = '', o = {}, extra = '') => `<button class="te-btn${cls}" type="button" data-act="${act}"${data(o)}${extra}>${label}</button>`;
const link = (label, act, o = {}, aria = '', extra = '') => `<button class="te-link" type="button" data-act="${act}"${data(o)}${aria ? ` aria-label="${esc(aria)}"` : ''}${extra}>${label}</button>`;
const head = (title, sub = '', back = '') => `<header class="top">${back ? `<div>${link(back[0], 'go', {to: back[1]})}</div>` : ''}<h1 class="title" id="s1-h" tabindex="-1">${title}</h1>${sub}</header>`;
const small = text => `<p class="te-small te-soft">${text}</p>`;
const note = (title, text, buttons = '', glow = '') => `<section class="s1-note${glow}"><h2>${title}</h2>${text ? small(text) : ''}${buttons ? `<div class="te-row">${buttons}</div>` : ''}</section>`;
const hm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const words = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
const $ = (q, el = document) => el.querySelector(q);
const say = text => { $('#live').textContent = text; };

const D = days();
const S = {view: 'sleep', date: TODAY, off: false, problem: '', busy: '', trouble: '', G: {on: true, first: FIRST, ends: shift(TODAY, 341), last: 'today at 07:08', stopped: false, back: '', missing: 'Activities'}, F: null, waiting: [], part: 'all', gone: false, undo: true, bare: false, since: 0, erased: TODAY};
let dialog = null;
const recorded = x => x.acts.reduce((k, a) => k + a.kcal, 0);
const asleep = g => g.deep + g.light + g.rem;
// Garmin gives the start and the end of the night, not the time in bed.
const mins = t => t.split(':').reduce((h, m) => h * 60 + +m, 0), span = g => (mins(g.to) - mins(g.from) + 1440) % 1440;

// The note about the key's last day, apart from any trouble. A key Garmin refuses has its own note.
function keyEnd(make, enter) {
  const {on, ends} = S.G;
  if (!on || S.trouble === 'refused' || ends > shift(TODAY, 14)) return null;
  return ends < TODAY ? ['Your Garmin key has ended', `Its last day was ${longDay(ends)}. Make a new one ${make} and enter it ${enter}.`]
    : ['Your Garmin key ends soon', `Its last day is ${longDay(ends)}. Make a new one ${make} and enter it ${enter} straight away: Garmin may end the old key when you make the new one.`];
}

// ---------- Sleep and training ----------
function troubleHtml() {
  const G = S.G, today = 'What is saved stays below.', again = btn(S.busy ? 'Trying again' : 'Try again', 'sync', ' te-btn--primary te-btn--small', {}, S.busy ? ' aria-disabled="true"' : '');
  const T = {
    failed: ['Garmin could not be reached', `The last sync that worked was ${G.last}. TopEnd tries again in an hour. ${today}`, again],
    part: ['Not everything arrived', G.missing === 'Activities' ? `Sleep is up to date. Activities could not be read: they are as of ${G.last}. TopEnd tries again in an hour.` : `${G.missing} could not be read. The last sync that worked was ${G.last}. TopEnd tries again in an hour.`, again],
    limited: ['Garmin asks TopEnd to wait', `Too many requests in a short time. TopEnd goes on at 14:05. ${today}`],
    refused: ['Garmin does not accept the key', `It has ended or was removed in Garmin. The last sync that worked was ${G.last}. ${today}`, btn('Enter a new key', 'go', ' te-btn--primary te-btn--small', {to: 'settings'})],
  }[S.trouble];
  if (!G.on) return note('Garmin is not connected', `Nothing new arrives. The last sync was ${G.last}. ${today}`, btn('Connect Garmin', 'go', ' te-btn--primary te-btn--small', {to: 'settings'}));
  if (G.stopped) return note('The sync is stopped', `${G.stopped === 'restore' ? 'It stopped, since a backup was restored.' : 'It stopped with the erase, and an undo does not start it.'} The last sync was ${G.last}. ${today}`, btn('Start again in Settings', 'go', ' te-btn--primary te-btn--small', {to: 'settings'}));
  return T ? note(...T) : '';
}
const canSync = () => S.G.on && !S.G.stopped && !['limited', 'refused'].includes(S.trouble);
function syncLine() {
  const G = S.G, x = D[S.date], now = S.date === TODAY, wait = ' aria-disabled="true"';
  const act = !canSync() ? '' : now ? (['failed', 'part'].includes(S.trouble) ? '' : link(S.busy ? 'Syncing with Garmin' : 'Sync now', 'sync', {}, '', S.busy ? wait : '')) : link(S.busy === 'day' ? 'Fetching this day again' : 'Fetch this day again', 'again', {}, '', S.busy ? wait : '');
  return `<div class="sl-sync te-small"><span class="te-soft">${now ? `Last sync ${G.last}` : x.fetched ? `Fetched ${x.fetched}` : 'Not fetched yet'}</span>${act}</div>`;
}
function weekHtml() {
  const bars = Array.from({length: 7}, (_, i) => shift(TODAY, i - 6)).map(x => {
    const g = D[x].night, m = g ? asleep(g) : 0, acts = D[x].acts.length;
    return `<button class="te-day${g ? '' : ' sl-none'}" type="button" data-act="day" data-day="${x}" aria-pressed="${x === S.date}" style="--lv:${(m / 480).toFixed(3)}" data-sum="${g ? hm(m) : 'No night'}" aria-label="${longDay(x)}: ${g ? `${words(m)} asleep` : 'no night'}, ${acts ? `${acts} ${acts === 1 ? 'activity' : 'activities'}` : 'no activity'}"><span>${DAYS[weekday(x)]}</span></button>`;
  }).join('');
  return `<section class="nu-week sl-week" aria-labelledby="we-h"><div class="sl-weektop"><h2 class="heading" id="we-h">Last 7 nights</h2><span>8 hours</span></div><div class="te-week" role="group" aria-label="Hours asleep, last 7 nights. The line is 8 hours.">${bars}</div></section>`;
}
function nightHtml(x, today) {
  const g = x.night, h = `<h2 class="heading" id="ni-h" style="padding-inline:var(--gutter)">${today ? 'Last night' : `The night to ${longDay(S.date)}`}</h2>`;
  if (!g) {
    const wait = today || x.open, press = !today ? 'press Fetch this day again' : S.trouble === 'part' ? 'press Try again' : 'press Sync now';
    return `<section class="sl-night" aria-labelledby="ni-h">${h}<div class="te-empty"><b class="te-fig" aria-hidden="true">–</b><h3>${wait ? 'No night from your watch yet' : 'No night recorded'}</h3><p>${wait && (!canSync() || S.trouble === 'failed') ? 'It comes with the next sync that works.' : wait ? `Open Garmin Connect on your phone near the watch, then ${press}.` : 'Garmin has no sleep for this night. The watch was probably off.'}</p></div></section>`;
  }
  const m = asleep(g), all = span(g), gap = all - m - g.awake, parts = [['Deep', g.deep], ['Light', g.light], ['REM', g.rem]];
  const nap = g.naps ? small(`And a nap of ${words(g.naps)} in the day. It is not in the figure above.`) : '';
  const lost = gap > 0 ? small(`The watch could not measure ${gap} min of this night.`) : '';
  return `<section class="sl-night" aria-labelledby="ni-h">${h}${level('night', {h: 500, lv: m / all, top: [`Night ${g.from} to ${g.to}`, words(all)], fig: hm(m), cap: `hours asleep, ${g.awake} min awake`, layers: parts.map(([l, v]) => ({w: v, name: l, num: hm(v)})),
    label: `Asleep ${words(m)} of a night of ${words(all)}: ${parts.map(([l, v]) => `${l} ${words(v)}`).join(', ')}, awake ${words(g.awake)}`})}${lost}${nap}</section>`;
}
function bodyHtml(x) {
  const g = x.night;
  if (!g) return '';
  const miss = ['score', 'hrv', 'battery', 'pulse'].filter(k => !g[k]).map(k => ({score: 'sleep score', hrv: 'heart rate variability', battery: 'Body Battery', pulse: 'resting heart rate'}[k]));
  const rows = [g.score && band({lv: g.score / 100, name: 'Sleep score', sub: 'From Garmin', num: g.score, of: 'of 100'}),
    g.battery && band({lv: g.battery[1] / 100, name: 'Body Battery on waking', sub: g.battery[0] ? `${g.battery[0]} at bedtime` : '', num: g.battery[1], of: 'of 100'}),
    g.hrv && band({lv: 0, name: 'Heart rate variability', sub: `${g.hrv[1]}. Your usual: ${g.hrv[2]} to ${g.hrv[3]} ms`, num: g.hrv[0], of: 'ms'}),
    g.pulse && band({lv: 0, name: 'Resting heart rate', sub: 'For this day', num: g.pulse, of: 'beats a minute'})].filter(Boolean).join('');
  return `<section class="sl-body te-stack" aria-labelledby="bo-h"><h2 class="heading" id="bo-h" style="padding-inline:var(--gutter)">Recovery</h2><div class="te-bands">${rows}</div>${miss.length ? small(`Garmin has no ${miss.length > 1 ? `${miss.slice(0, -1).join(', ')} or ${miss.at(-1)}` : miss[0]} for this night.`) : ''}</section>`;
}
function actRow(a) {
  const f = (k, v) => v ? `<span>${k} <b>${v}</b></span>` : '';
  return `<article class="te-meal"><div class="te-meal__top"><h3>${esc(a.name)}</h3><span class="te-num">${n(a.kcal)} <small>kcal</small></span></div><p class="sl-facts">${f('Load', a.load)}${f('Average pulse', a.pulse)}${f('Highest', a.high)}${a.km ? `<span><b>${a.km} km</b></span>` : ''}</p>${small(`${a.at}, ${words(a.min)}${a.effect ? `. ${a.effect}` : ''}${a.aerobic ? `. Effect of 5: aerobic ${a.aerobic}, anaerobic ${a.anaerobic}` : ''}`)}</article>`;
}
// Until a day is over and synced the higher of plan and recording counts; then the recording, or the plan if there is none.
function counted(x, today) {
  const r = recorded(x), open = today || x.open;
  if (open ? r >= x.plan && r > 0 : r > 0) return {k: r, by: 'recorded', sub: open && x.plan ? `More than the ${n(x.plan)} kcal planned` : `Planned: ${n(x.plan)} kcal`, lv: 1};
  return {k: x.plan, by: 'planned', sub: r ? `${n(r)} kcal recorded so far` : open ? 'No activity from your watch yet' : 'Nothing was recorded', lv: x.plan ? r / x.plan : 0};
}
function trainHtml(x, today) {
  const c = counted(x, today);
  const none = today || x.open ? 'No activity from your watch yet.' : 'No activity recorded.';
  const why = today || x.open ? `Until ${today ? 'the day is over' : 'this day is complete'}, the higher of plan and recording counts.` : c.by === 'recorded' ? 'The day is complete, so the recording counts.' : 'The day is complete and nothing was recorded, so the plan counts.';
  return `<section class="nu-list" aria-labelledby="tr-h"><h2 class="heading" id="tr-h">Training</h2>${x.acts.length ? x.acts.map(actRow).join('') : `<div class="blk">${small(none)}</div>`}</section>
<section class="blk" aria-labelledby="ta-h"><h2 class="heading" id="ta-h">In ${today ? 'today’s' : 'this day’s'} calorie target</h2><div class="te-bands">${band({lv: c.lv, name: 'Training', sub: c.sub, num: n(c.k), of: `kcal, ${c.by}`})}</div>${small(`${x.type}. ${why}`)}</section>`;
}
const olderHtml = () => `<form class="te-field sl-older" data-form="older"><label for="older">An older day</label><div class="coach-form"><input class="te-input" id="older" type="date" required min="${S.G.back || S.G.first}" max="${TODAY}" value="${S.date < shift(TODAY, -6) ? S.date : ''}"><button class="te-btn" type="submit">Show</button></div><span class="te-small te-soft">Back to ${day(S.G.back || S.G.first, true)}${S.G.back ? ' so far' : ''}</span></form>`;
const SKEL = '<section class="blk"><div class="te-stack" aria-busy="true"><span class="te-sr">Loading</span><div class="s1-skel s1-skel--band"></div><div class="s1-skel s1-skel--ring"></div><div class="s1-skel s1-skel--band"></div></div></section>';
function sleepHtml() {
  const G = S.G, today = S.date === TODAY, x = D[S.date], title = 'Sleep and training';
  const sub = `<div class="te-small te-soft nu-sub"><span>${today ? 'Today, ' : ''}${longDay(S.date)}</span>${x ? `<span class="te-tag">${x.type}</span>` : ''}${today ? '' : link('Back to today', 'day', {day: TODAY})}</div>`;
  if (S.problem === 'loading') return head(title) + SKEL;
  if (S.problem === 'failed') return head(title) + `<section class="s1-note"><h2>Sleep and training could not load.</h2><div class="te-row">${btn('Load again', 'reload', ' te-btn--primary te-btn--small')}</div></section>`;
  if (S.off) return head(title) + `<section class="blk">${small('Your nights and activities show when you’re back online.')}</section>`;
  if (S.bare) return head(title) + note('No body data or targets.', '', btn('Set up', 'close', ' te-btn--primary te-btn--small'));
  if (S.gone) return head(title) + `<div class="te-empty"><b class="te-fig" aria-hidden="true">0</b><h2>Sleep and training are erased</h2><p>${G.on ? 'The sync is stopped' : 'The sync is stopped and the Garmin key is deleted'}, so nothing comes back by itself. You can ${S.undo ? `undo the erase until ${longDay(shift(S.erased, 7))}, or ` : ''}${G.on ? 'start again from a day you pick' : 'connect Garmin again'}.</p><div class="te-row">${btn('Open Settings', 'go', ' te-btn--primary', {to: 'settings'})}</div></div>`;
  if (!G.on && !G.last) return head(title) + `<div class="te-empty"><b class="te-fig" aria-hidden="true">0</b><h2>Nothing from your watch yet</h2><p>Connect Garmin once. TopEnd then fetches your nights and activities every morning.</p><div class="te-row">${btn('Connect Garmin', 'go', ' te-btn--primary', {to: 'settings'})}</div></div>`;
  const first = G.back ? note('Fetching your earlier days', `Back to ${day(G.back, true)} so far, on the way to ${day(G.first, true)}. You can close TopEnd: it goes on by itself.`) : '';
  const ends = keyEnd('in Garmin Connect', 'in Settings'), end = ends ? note(...ends, btn('Enter a new key', 'go', ' te-btn--primary te-btn--small', {to: 'settings'})) : '';
  const open = !today && x.open && x.fetched ? note('This day is not complete', 'The watch has not sent all of it yet. TopEnd fetches it again with every sync until it is.') : '';
  return head(title, sub + syncLine()) + troubleHtml() + end + first + open + `<div class="sl-grid">${weekHtml()}${nightHtml(x, today)}<div class="sl-side">${bodyHtml(x)}${trainHtml(x, today)}</div>${olderHtml()}</div>`;
}

// ---------- Garmin in Settings ----------
const PAGE = 'https://connect.garmin.com/app/settings/personalApiToken';
const err = (id, text) => text ? `<p class="ca-err" id="${id}-e" role="alert">${text}</p>` : '';
const field = (id, label, input, hint, e) => `<div class="te-field"><label for="${id}">${label}</label>${input}${hint ? `<span class="te-small te-soft" id="${id}-h">${hint}</span>` : ''}${err(id, e)}</div>`;
const say2 = (id, e) => ` aria-describedby="${id}-h${e ? ` ${id}-e` : ''}"${e ? ' aria-invalid="true"' : ''}`;
function keyForm(fresh) {
  const F = S.F, E = F.errs, off = F.busy ? ' readonly' : '';
  return `<ol class="sl-steps"><li><span>Open <a class="te-link" href="${PAGE}" target="_blank" rel="noreferrer">the key page in Garmin Connect</a> and make a key. One year is the longest.</span></li><li><span>Garmin shows the key once. Copy it into the field here${fresh ? '' : ' straight away: Garmin may end the old key when you make a new one'}.</span></li></ol>
<form class="sl-form" data-form="key" novalidate>${F.down ? `<div class="s1-note" role="alert"><h3>Garmin could not be reached</h3>${small('Nothing is saved, and your entries stay here. Try again in a few minutes.')}</div>` : ''}${field('g-key', 'Garmin key', `<input class="te-input" id="g-key" type="password" autocomplete="off" spellcheck="false" value="${esc(F.key)}"${say2('g-key', E.key)}${off}>`, 'TopEnd keeps it in its encrypted database and never shows it again.', E.key)}
${field('g-end', 'Last day of the key', `<input class="te-input" id="g-end" type="date" min="${TODAY}" max="${shift(TODAY, 366)}" value="${F.ends}"${say2('g-end', E.ends)}${off}>`, 'As Garmin shows it. TopEnd reminds you in Settings and on Sleep & training.', E.ends)}
${fresh ? field('g-first', 'First day to fetch', `<input class="te-input" id="g-first" type="date" max="${TODAY}" value="${F.first}"${say2('g-first', E.first)}${off}>`, 'One year back to start with. An earlier day can be set later.', E.first) : ''}
<div class="te-row"><button class="te-btn te-btn--primary" type="submit" id="g-go"${F.busy ? ' aria-disabled="true"' : ''}>${F.busy ? 'Checking the key with Garmin' : fresh ? 'Connect Garmin' : 'Save the new key'}</button>${fresh ? '' : btn('Cancel', 'close')}</div></form>`;
}
const lines = rows => `<dl class="te-lines">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
function garminHtml() {
  const G = S.G, h = '<h2 class="heading" id="ga-h">Garmin</h2>', wrap = html => `<section class="blk" aria-labelledby="ga-h">${h}${html}</section>`;
  if (!G.on) return wrap(small(`TopEnd reads your sleep, recovery and activities with a key you make in Garmin. It never sees your Garmin password.${S.gone ? ' The key is deleted, and nothing is fetched until you connect again.' : G.last ? ` What is saved stays. The last sync was ${G.last}.` : ''}`) + keyForm(true));
  const state = G.stopped ? (G.stopped === 'restore' ? 'Stopped, since a backup was restored' : 'Stopped, since you erased sleep and training') : S.trouble === 'refused' ? 'Not syncing: Garmin does not accept the key' : S.trouble === 'failed' ? 'Garmin could not be reached; TopEnd tries again in an hour' : S.trouble === 'limited' ? 'Garmin asks to wait; TopEnd goes on at 14:05' : S.trouble === 'part' ? `${G.missing} could not be read; TopEnd tries again in an hour` : G.back ? `Fetching earlier days, back to ${day(G.back, true)} so far` : 'Every morning from 07:00, and when you press Sync now';
  const near = keyEnd('in Garmin', 'here');
  return (S.trouble === 'refused' ? note('Garmin does not accept the key', 'It has ended or was removed in Garmin. Make a new one and enter it here. What is saved stays.', btn('Enter a new key', 'key', ' te-btn--primary te-btn--small')) : near ? note(...near, btn('Enter a new key', 'key', ' te-btn--primary te-btn--small')) : '')
    + wrap(lines([['Sync', state], ['Last sync that worked', G.last], ['First day', day(G.first, true)], ['Last day of the key', day(G.ends, true)]])
    + `<div class="te-row">${G.stopped ? btn('Start again', 'start', ' te-btn--primary') : !canSync() ? '' : btn(S.busy ? 'Syncing with Garmin' : 'Sync now', 'sync', ' te-btn--primary', {}, S.busy ? ' aria-disabled="true"' : '')}${near || S.trouble === 'refused' ? '' : btn('Enter a new key', 'key')}${G.stopped || S.trouble === 'refused' ? '' : link('Set an earlier first day', 'first')}${link('Remove the key', 'remove')}</div>`);
}
const PARTS = 'meals, targets, medication and care, sleep and training, or everything';
const settingsHtml = () => head('Settings', small('Only the parts that change in step 4 are drawn here.'), ['More', 'more']) + garminHtml()
  + `<section class="blk"><h2 class="heading">Your data</h2>${small(`Export every record and photo in one zip, or erase ${PARTS}. You can undo an erase for seven days. Then the records are deleted for good, from the backups too. Copies already sent to the AI providers, Anthropic or OpenAI, are outside TopEnd’s reach. Medication, care, sleep and training are not sent to them. Your Garmin key is not in the export.`)}<div class="te-row">${btn('Export my data', 'close')}${btn('Erase my data', 'erase', ' te-btn--danger')}</div></section>`
  + (S.waiting.length ? `<section class="blk"><h2 class="heading">Erased, can be undone</h2>${S.waiting.map(w => `<article class="te-meal"><div class="te-meal__top"><h3>${w}</h3></div><p class="te-small">Erased ${longDay(S.erased)}. You can undo it until ${longDay(shift(S.erased, 7))} at 13:20. Then it is deleted for good, from the backups too.</p><div class="te-row">${link('Undo', 'undo', {}, `Undo erasing: ${w}`)}${link('Delete now', 'close', {}, `Delete now: ${w}`)}</div></article>`).join('')}</section>` : '');

// ---------- sheets ----------
function openDialog(title, body) {
  const back = dialog ? dialog.back : keyOf(document.activeElement);
  dialog?.remove();
  const el = document.createElement('dialog');
  el.className = 'sheet-wrap se-dialog'; el.back = back;
  el.setAttribute('aria-labelledby', 'sheet-t');
  el.innerHTML = `<div class="sheet te-sheet"><div class="te-row te-row--between te-row--nowrap"><h2 class="heading" id="sheet-t">${title}</h2>${btn('Close', 'close', ' te-btn--small', {}, ' id="sheet-x"')}</div>${body}</div>`;
  el.addEventListener('close', () => { el.remove(); if (dialog === el) { dialog = null; ($(el.back || '#none') || $('#s1-h')).focus({preventScroll: true}); } });
  el.addEventListener('click', e => { if (e.target === el) el.close(); });
  document.body.append(el);
  dialog = el;
  el.showModal();
  $('#sheet-x', el).focus();
}
const shut = () => dialog && dialog.close();
function toast(title, text) {
  const el = document.createElement('div');
  el.className = 'te-toast te-toast--done';
  el.innerHTML = `<div class="te-toast__top"><strong>${title}</strong></div><div class="te-toast__top"><span class="te-small">${text}</span><button class="te-link" type="button">Close</button></div>`;
  $('button', el).onclick = () => { el.remove(); $('#s1-h').focus({preventScroll: true}); };
  $('#toasts').replaceChildren(el);
  say(`${title}. ${text}`);
}
const keySheet = () => openDialog('A new Garmin key', keyForm(false));
const removeSheet = () => openDialog('Remove the Garmin key?', `<p>The sync stops. Your saved nights and activities stay.</p>${small('TopEnd deletes the key at once; encrypted backups keep it, normally for seven days. Remove it in Garmin Connect too, so that it opens nothing any more.')}<div class="te-row">${btn('Remove the key', 'remove-yes', ' te-btn--danger')}${btn('Keep it', 'close', ' te-btn--primary')}</div>`);
const firstSheet = () => openDialog(S.G.stopped ? 'Start the sync again' : 'Set an earlier first day', `<form class="te-stack" data-form="first"><div class="te-field"><label for="fd">First day to fetch</label><input class="te-input" id="fd" type="date" required max="${S.G.stopped ? TODAY : shift(S.G.first, -1)}" value="${S.G.stopped ? S.G.first : ''}"></div>${small(S.G.stopped ? 'TopEnd fetches from this day on. If you also undo the erase, days fetched since keep their newer record.' : `Now it is ${day(S.G.first, true)}. TopEnd fetches the days in between. Days it has saved stay as they are.`)}<div class="te-row"><button class="te-btn te-btn--primary" type="submit">Start fetching</button></div></form>`);
const undoSheet = () => openDialog('Undo erasing sleep and training?', `<p>Your nights and activities come back.</p>${small(`Since the erase TopEnd has fetched ${S.since} days from Garmin again. For those days the newer record stays.`)}<div class="te-row">${btn('Undo the erase', 'undo-yes', ' te-btn--primary')}${btn('Not now', 'close')}</div>`);
const BODY = 'every night with its recovery measures and every activity from your watch', AFTER = 'The sync stops until you start it again. Past calorie targets use the planned training again. Garmin keeps its own copy.';
const ERASE = {
  meals: ['Meals', 'Erase your meals?', 'Erase meals', 'every meal with its earlier versions, every AI proposal and every meal photo', 'Your targets, medication, care, sleep and training stay.'],
  targets: ['Targets', 'Erase your targets?', 'Erase targets', 'your body data and every settings version', 'Your meals, medication, care, sleep and training stay. TopEnd asks for your body data again, and syncs with Garmin only after that.'],
  care: ['Medication and care', 'Erase medication and care?', 'Erase medication and care', 'every plan and routine with its earlier versions, and every mark and logged use', 'Your meals, targets, sleep and training stay.'],
  sleep: ['Sleep and training', 'Erase sleep and training?', 'Erase sleep and training', BODY, `${AFTER} Your meals, targets, medication and care stay.`],
  all: ['Everything', 'Erase all your data?', 'Erase everything', `every meal, AI proposal and meal photo, your body data and settings, every plan, routine and mark, and ${BODY}`, 'The sync stops, and your Garmin key is deleted at once: an undo does not bring it back. Encrypted backups keep the key, normally for seven days. Garmin keeps its own copy of your data.'],
};
const unsent = part => `${['care', 'all'].includes(part) ? 'Marks not sent yet are deleted from this device at once, and an undo does not bring them back. A meal not sent yet' : 'What is not sent yet'} stays on this device until you send or discard it.`;
const outside = part => ['meals', 'all'].includes(part) ? small('Copies already sent to the AI providers, Anthropic or OpenAI, are outside TopEnd’s reach.') : '';
function eraseSheet(part) {
  S.part = part;
  openDialog('Erase your data?', `<div class="te-field"><span class="te-legend" id="er-l">What to erase</span><div class="ca-seg" role="radiogroup" aria-labelledby="er-l">${Object.entries(ERASE).map(([v, [l]]) => `<label><input type="radio" name="er" id="er-${v}" value="${v}"${v === part ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></div><p>This removes ${ERASE[part][3]}.</p>${small(ERASE[part][4])}${small(unsent(part))}${small('Export first if you want to keep a copy.')}<div class="te-row">${btn('Export my data', 'close')}${btn(ERASE[part][2], 'erase-ask', ' te-btn--danger')}${btn('Keep my data', 'close', ' te-btn--primary')}</div>`);
}
const askSheet = () => openDialog(ERASE[S.part][1], `<p>This removes ${ERASE[S.part][3]}.</p>${small(ERASE[S.part][4])}<p>You can undo it until ${longDay(shift(TODAY, 7))} at ${clock()}. Then the records are deleted for good, from the backups too.</p>${outside(S.part)}<div class="te-row">${btn(ERASE[S.part][2], 'erase-go', ' te-btn--danger')}${btn('Keep my data', 'close', ' te-btn--primary')}</div>`);

// ---------- More and Nutrition: only what changes ----------
const STEPS = ['Foundation', 'Meals and targets', 'Medication, supplements and care', 'Sleep and training', 'Goals, habits and dependencies', 'Training and day plans', 'Dashboards'], LIVE = 4;
function moreHtml() {
  const to = (id, title, sub) => `<button class="te-band" type="button" data-act="go" data-to="${id}"><span><b>${title}</b><small>${sub}</small></span><span></span></button>`;
  const steps = STEPS.map((t, i) => { const [word, lv] = i < LIVE ? ['Live', 1] : i === LIVE ? ['Next', 0.12] : ['Ahead', 0]; return `<li class="te-band" style="--lv:${lv}"><span><b>${t}</b><small>${word}</small></span><span><small>Step ${i + 1}</small></span></li>`; }).join('');
  return head('More', small('Everything else, each at its level.')) + `<div class="mo-grid"><nav class="te-bands" style="align-content:start" aria-label="More screens">${to('care', 'Plans and care', '8 plans and 3 routines')}${to('settings', 'Settings', 'Targets, body weight, fasting windows, Garmin, your data')}</nav><section class="te-stack"><div class="blk"><h2 class="heading">The first release</h2>${small(`${LIVE} of ${STEPS.length} steps are live. Goals, habits and dependencies come next.`)}</div><ul class="te-bands">${steps}</ul></section></div>`;
}
function nutritionHtml() {
  const x = D[TODAY], c = counted(x, true), top = 2000 + c.k;
  return head('Nutrition', `<div class="te-small te-soft nu-sub"><span>Today, ${longDay(TODAY)}</span><span class="te-tag">${x.type}</span></div>${small(`Training in this target: ${n(c.k)} kcal, ${c.by}. ${c.sub}.`)}`) + `<div class="nu-grid"><div class="nu-level">${level('energy', {fit: true, lv: 1170 / top, top: ['Top end', `${n(top)} kcal`], fig: n(top - 1170), cap: 'kcal of headroom', layers: [{w: 425, name: 'Oats, yogurt', sub: '07:40, from a photo', num: 425}, {w: 745, name: 'Chicken, rice, olive oil', sub: '12:30, from a photo', num: 745}], label: `Energy: 1,170 of ${n(top)} kilocalories counted`})}</div></div><section class="blk">${small('Only the line above and the target change in step 4. The rest of Nutrition stands in the round “Step 2 as built”.')}</section>`;
}

// ---------- the frame ----------
const other = t => () => head(t, small('Built in an earlier step. See the rounds of step 2 and step 3.'));
const VIEW = {sleep: sleepHtml, settings: settingsHtml, more: moreHtml, nutrition: nutritionHtml, today: other('Today'), care: other('Plans and care'), log: other('Log a meal')};
const TABS = [['today', 'Today'], ['nutrition', 'Nutrition'], ['sleep', 'Sleep & training'], ['more', 'More']], UNDER = {settings: 'more', care: 'more'};
function frame() {
  const here = UNDER[S.view] || S.view, cur = id => here === id ? ' aria-current="page"' : '';
  const plus = `<button class="tab-log" type="button" data-act="go" data-to="log" aria-label="Log a meal"${cur('log')}>+</button>`, tabs = TABS.map(([id, l]) => `<button type="button" data-act="go" data-to="${id}"${cur(id)}>${l}</button>`);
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
function render({focus = false} = {}) {
  const key = keyOf(document.activeElement), top = $('.s1-main')?.scrollTop || 0;
  $('#app').innerHTML = frame();
  applyVars($('#app'));
  if (focus) $('#s1-h').focus({preventScroll: true});
  else { $('.s1-main').scrollTop = top; if (key) ([...document.querySelectorAll(key)].find(e => e.getClientRects().length) || $('#s1-h')).focus({preventScroll: true}); }
}
const blank = () => ({key: '', ends: '', first: FIRST, errs: {}, busy: false, down: false});
function go(to) { S.view = to; if (to === 'settings' && !S.G.on) S.F = blank(); if (to === 'sleep') S.date = TODAY; render({focus: true}); say($('#s1-h').textContent); }
function sync(one = false) {
  if (S.busy) return;
  S.busy = one ? 'day' : 'all'; render(); say(one ? 'Fetching this day again.' : 'Syncing with Garmin.');
  setTimeout(() => {
    S.busy = S.trouble = '';
    if (one) D[S.date].fetched = `today at ${clock()}`; else S.G.last = `today at ${clock()}`;
    render(); toast(one ? 'Fetched' : 'Synced', one ? `${longDay(S.date)} is as Garmin has it now.` : 'Today and yesterday are as Garmin has them now.');
  }, 1400);
}
const ACT = {
  go: b => go(b.dataset.to), close: shut, sync: () => sync(), again: () => sync(true), reload: () => { S.problem = ''; render({focus: true}); },
  who: () => openDialog('Signed in', `<p class="s1-mail">owner@<wbr>example.com</p><div class="te-row">${btn('Sign out', 'close')}</div>`),
  day: b => { S.date = b.dataset.day; render({focus: true}); $('.s1-main').scrollTop = 0; say(longDay(S.date)); },
  key: () => { S.F = blank(); keySheet(); }, first: firstSheet, start: firstSheet, remove: removeSheet,
  'remove-yes': () => { shut(); S.G.on = false; S.trouble = ''; S.F = blank(); render({focus: true}); toast('Key removed', 'The sync is stopped. What is saved stays.'); },
  erase: () => eraseSheet('meals'), 'erase-ask': askSheet,
  'erase-go': () => { shut(); if (['sleep', 'all'].includes(S.part)) { S.G.stopped = true; S.gone = true; S.G.back = ''; S.erased = TODAY; S.trouble = ''; if (S.part === 'all') { S.G.on = false; S.F = blank(); } } S.waiting.push(ERASE[S.part][0]); render({focus: true}); toast(S.part === 'all' ? 'Everything is erased' : `${ERASE[S.part][0]} erased`, `You can undo it until ${longDay(shift(TODAY, 7))} at ${clock()}, in Settings under Your data.`); },
  undo: () => { if (S.since) undoSheet(); else ACT['undo-yes'](); },
  'undo-yes': () => { shut(); const was = S.gone; S.since = 0; S.waiting = []; S.gone = false; render({focus: true}); toast('Undone', was && !S.G.on ? 'The records are back. Connect Garmin again to go on.' : was ? 'Your nights and activities are back. The sync is still stopped: start it again above.' : 'The records are back.'); },
};
document.addEventListener('click', e => { const b = e.target.closest('button[data-act]'); if (b && b.getAttribute('aria-disabled') !== 'true') ACT[b.dataset.act](b); });
document.addEventListener('change', e => { if (e.target.name === 'er') { eraseSheet(e.target.value); $(`#er-${e.target.value}`).focus(); } });
function draw() { if (dialog) { const back = dialog.back, at = keyOf(document.activeElement); keySheet(); dialog.back = back; if (at) $(at, dialog)?.focus(); } else render(); }
document.addEventListener('submit', e => {
  e.preventDefault();
  const kind = e.target.dataset.form;
  if (kind === 'older') { S.date = $('#older').value; D[S.date] ||= older(); render({focus: true}); $('.s1-main').scrollTop = 0; say(longDay(S.date)); }
  if (kind === 'first') { const G = S.G; G.back = G.stopped ? shift(TODAY, -1) : G.back || G.first; G.first = $('#fd').value; if (S.gone) S.since = 2; G.stopped = S.gone = false; shut(); render({focus: true}); toast('Fetching started', `TopEnd goes back to ${day(S.G.first, true)} by itself.`); }
  if (kind === 'key') {
    const F = S.F, fresh = !dialog;
    if (F.busy) return;
    F.down = false;
    F.key = $('#g-key').value.trim(); F.ends = $('#g-end').value; if (fresh) F.first = $('#g-first').value;
    F.errs = {...(F.key ? {} : {key: 'Paste the key from Garmin.'}), ...(!F.ends ? {ends: 'Enter the last day Garmin shows for the key.'} : F.ends < TODAY ? {ends: 'That day is over. Make a new key in Garmin.'} : {}), ...(fresh && !F.first ? {first: 'Pick the first day to fetch.'} : {})};
    const bad = Object.keys(F.errs)[0];
    if (bad) { draw(); $({key: '#g-key', ends: '#g-end', first: '#g-first'}[bad]).focus(); return; }
    F.busy = true; draw(); say('Checking the key with Garmin.');
    setTimeout(() => {
      Object.assign(S.G, {on: true, ends: F.ends}); if (fresh) { if (S.gone) S.since = 2; Object.assign(S.G, {first: F.first, last: `today at ${clock()}`, back: shift(TODAY, -1), stopped: false}); S.gone = false; }
      S.trouble = ''; F.busy = false; F.key = ''; shut(); render({focus: true}); toast(fresh ? 'Garmin is connected' : 'The new key is saved', fresh ? 'Today and yesterday are here. Earlier days follow by themselves.' : S.G.stopped ? 'The sync is still stopped: start it again above.' : 'The sync goes on.');
    }, 1400);
  }
});

// ---------- the state named in the hash ----------
const set = o => { S.view = 'settings'; Object.assign(S.G, o); S.F = blank(); };
const late = () => Object.assign(D[shift(TODAY, -1)], {open: true, fetched: 'yesterday at 07:05'}), empty = () => Object.assign(D[TODAY], {night: null, acts: []});
const START = {
  workout: () => { D[TODAY].acts = [WALK, STRENGTH]; D[TODAY].fetched = S.G.last = 'today at 13:02'; }, 'no-night': () => { empty(); D[shift(TODAY, -1)].open = true; },
  gaps: () => { Object.assign(D[TODAY].night, {score: 0, hrv: null, awake: 28}); }, earlier: () => { S.date = shift(TODAY, -2); }, 'not-worn': () => { S.date = shift(TODAY, -3); },
  'gaps-more': () => { const g = D[TODAY].night; g.battery[0] = g.pulse = 0; }, 'not-fetched': () => { S.date = shift(TODAY, -3); Object.assign(D[S.date], {open: true, fetched: ''}); },
  incomplete: () => { S.date = shift(TODAY, -1); empty(); D[S.date].open = true; }, older: () => { S.date = shift(TODAY, -40); D[S.date] = older(); },
  syncing: () => { S.busy = 'all'; }, synced: () => { S.G.last = 'today at 13:20'; setTimeout(() => toast('Synced', 'Today and yesterday are as Garmin has them now.')); },
  failed: () => { S.trouble = 'failed'; S.G.last = 'yesterday at 07:05'; empty(); late(); }, part: () => { S.trouble = 'part'; S.G.last = 'yesterday at 07:05'; D[TODAY].acts = []; late(); }, 'part-sleep': () => { START.failed(); S.trouble = 'part'; S.G.missing = 'Sleep and heart rate variability'; }, limited: () => { S.trouble = 'limited'; },
  refused: () => { START.failed(); S.trouble = 'refused'; S.G.ends = shift(TODAY, -1); }, ends: () => { S.G.ends = shift(TODAY, 9); }, ended: () => { S.G.ends = shift(TODAY, -1); }, 'failed-ends': () => { START.failed(); START.ends(); }, first: () => { S.G.back = shift(TODAY, -120); },
  none: () => { Object.assign(S.G, {on: false, last: ''}); }, erased: () => { S.gone = S.G.stopped = true; }, 'erased-all': () => { S.gone = S.G.stopped = true; S.G.on = false; }, removed: () => { S.G.on = false; }, 'erased-late': () => { START.erased(); S.undo = false; }, 'no-targets': () => { S.bare = true; }, 'stopped-undone': () => { S.G.stopped = true; }, 'stopped-restore': () => { S.G.stopped = 'restore'; }, loading: () => { S.problem = 'loading'; }, 'load-failed': () => { S.problem = 'failed'; }, offline: () => { S.off = true; },
  connect: () => set({on: false, last: ''}), 'connect-errors': () => { START.connect(); S.F.errs = {key: 'Paste the key from Garmin.', ends: 'Enter the last day Garmin shows for the key.'}; }, checking: () => { START.connect(); Object.assign(S.F, {key: 'example-key', ends: shift(TODAY, 365), busy: true}); },
  'connect-refused': () => { START.connect(); Object.assign(S.F, {key: 'example-key', ends: shift(TODAY, 365), errs: {key: 'Garmin does not accept this key. Copy it again, or make a new one.'}}); },
  'connect-down': () => { START.connect(); Object.assign(S.F, {key: 'example-key', ends: shift(TODAY, 365), down: true}); },
  connected: () => set({}), 'connected-first': () => set({back: shift(TODAY, -120)}), 'connected-ends': () => set({ends: shift(TODAY, 9)}), 'connected-refused': () => { set({ends: shift(TODAY, -1), last: 'yesterday at 07:05'}); S.trouble = 'refused'; },
  'connected-failed': () => { set({last: 'yesterday at 07:05'}); S.trouble = 'failed'; }, 'connected-limited': () => { set({}); S.trouble = 'limited'; }, 'connected-part': () => { set({last: 'yesterday at 07:05'}); S.trouble = 'part'; },
  stopped: () => { set({stopped: true}); S.waiting = ['Sleep and training']; S.gone = true; },
  'connected-restored': () => set({stopped: 'restore'}),
  'undo-ask': () => { set({back: ''}); S.waiting = ['Sleep and training']; S.since = 3; S.erased = shift(TODAY, -2); setTimeout(undoSheet); },
  'new-key': () => { set({}); setTimeout(() => ACT.key()); }, 'first-day': () => { set({}); setTimeout(firstSheet); }, 'remove-key': () => { set({}); setTimeout(removeSheet); },
  'nutrition-plan': () => { S.view = 'nutrition'; }, 'nutrition-recorded': () => { START.workout(); S.view = 'nutrition'; }, more: () => { S.view = 'more'; },
  erase: () => { set({}); setTimeout(() => eraseSheet('sleep')); }, 'erase-all': () => { set({}); setTimeout(() => eraseSheet('all')); }, 'erase-ask': () => { set({}); S.part = 'sleep'; setTimeout(askSheet); },
};
START[name]?.();
render();
document.documentElement.dataset.ready = '1';
