// Example data for the app's own code: a fixed clock, answers for /api, and the clicks that open the state named in the hash.
{
const [name, theme] = (location.hash.slice(1) || 'nutrition').split('.');

const shift = new Date(2026, 11, 23, 19, 10).getTime() - Date.now(), Real = Date;
globalThis.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); } static now() { return Real.now() + shift; } };

const paint = () => { for (const s of document.styleSheets) for (const r of s.cssRules) if (r.media && /prefers-color-scheme: light/.test(r.conditionText || r.media.mediaText)) r.media.mediaText = theme === 'light' ? 'all' : 'not all'; };
paint(); // the stylesheet stands before this script, so it is loaded

const off = name === 'offline';
if (off) Object.defineProperty(navigator, 'onLine', {get: () => false});
try { localStorage.setItem('topend.signedIn', '1'); localStorage.setItem('topend.email', 'owner@example.com'); localStorage.setItem('topend.installDismissed', '1'); } catch { /* storage off */ }

const pad = x => String(x).padStart(2, '0'), iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const back = k => { const d = new Date(); d.setDate(d.getDate() - k); return iso(d); }, plus = (date, k) => { const d = new Date(date + 'T12:00'); d.setDate(d.getDate() + k); return iso(d); };
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const food = (name, quantity, kcal, p, c, f, fdcId = 173424) => ({name, fdcId, quantity, unit: 'g', liquid: false, kcal, macros: {fat: {totalG: f, saturatedG: f / 3, monoG: f / 3, polyG: f / 3}, carbs: {totalG: c, sugarsG: c / 4, fiberG: 2, starchG: c / 2}, proteinG: p}, micros: [], confidence: 0.8});
const sums = items => items.reduce((t, i) => ({kcal: t.kcal + i.kcal, proteinG: t.proteinG + i.macros.proteinG, carbsG: t.carbsG + i.macros.carbs.totalG, fatG: t.fatG + i.macros.fat.totalG}), {kcal: 0, proteinG: 0, carbsG: 0, fatG: 0});
let id = 0;
const meal = (date, at, items, o = {}) => ({id: `m${++id}`, proposalId: `p${id}`, source: o.typed ? 'typed' : 'photo', author: 'owner', eatenAt: new Date(`${date}T${at}`).toISOString(), version: 1, items, totals: sums(items), aiError: {kcal: o.err ?? -60, proteinG: 0, carbsG: 0, fatG: 0}, changedAt: o.changed || null, deleted: false});
const OATS = [food('Oats, rolled, dry', 80, 303, 10.5, 54, 5.2, 173904), food('Yogurt, plain', 200, 122, 10.5, 9, 6.5, 171284)];
const LUNCH = [food('Chicken breast, grilled', 160, 264, 49.6, 0, 5.8, 171477), food('Rice, white, cooked', 220, 286, 5.9, 62, 0.7, 168878), food('Olive oil', 10, 88, 0, 0, 10, 171413)];
const FEAST = [food('Pizza, cheese', 600, 1596, 66, 198, 60, 173292), food('Ice cream, vanilla', 200, 414, 7, 47, 22, 167575)];
const MEALS = {
  nutrition: [meal(back(0), '07:40', OATS), meal(back(0), '12:30', LUNCH, {err: 45}), meal(back(0), '16:05', [food('Banana', 120, 107, 1.3, 27, 0.4, 173944)], {typed: 1, err: 0, changed: new Date().toISOString()})],
  'nutrition-high': [meal(back(0), '07:40', OATS), meal(back(0), '12:30', LUNCH), meal(back(0), '18:40', [food('Pizza, cheese', 420, 1117, 46, 139, 42, 173292)])],
  'nutrition-over': [meal(back(0), '07:40', OATS), meal(back(0), '12:30', LUNCH), meal(back(0), '18:40', FEAST)],
  'nutrition-fast': [], 'nutrition-empty': [],
};
let meals = [...(MEALS[name] || MEALS.nutrition), meal(back(1), '12:00', LUNCH), meal(back(1), '19:00', LUNCH), meal(back(2), '18:00', FEAST), meal(back(3), '12:00', OATS), meal(back(3), '19:30', LUNCH), meal(back(4), '13:00', LUNCH), meal(back(5), '13:00', FEAST), meal(back(6), '08:00', OATS)];
const DAYFACTS = {hard: [2950, 160, 72, 380], easy: [2400, 144, 65, 300], rest: [2100, 130, 58, 250]};
let settings = {id: 's0', effectiveFrom: back(9), dailyLivingFactor: 1.3, hard: {plannedActivityKcal: 850, proteinGPerKg: 2, fatGPerKg: 0.9}, easy: {plannedActivityKcal: 550, proteinGPerKg: 1.8, fatGPerKg: 0.9}, rest: {plannedActivityKcal: 250, proteinGPerKg: 1.6, fatGPerKg: 0.8},
  week: ['easy', 'hard', 'easy', 'hard', 'rest', 'hard', 'rest'], goalPhase: 'staySteady', phaseShares: {loseFat: -0.15, getStronger: 0.1, staySteady: 0}, fastingWindows: [{startDay: 'SUNDAY', startTime: '20:00', hours: 36}], edited: ['week', 'fastingWindows'], author: 'owner', savedAt: new Date(back(3) + 'T18:02').toISOString()};
const history = [{...settings, id: 'sa', effectiveFrom: back(12), edited: [], savedAt: new Date(back(12) + 'T08:00').toISOString()}, settings];
let profile = {heightCm: 178, birthDate: '1988-04-02', sex: 'male', weightKg: 72, weightDate: back(3), zone};
const targets = (from, to) => { const out = []; for (let d = from; d <= to; d = plus(d, 1)) { const type = settings.week[(new Date(d + 'T12:00').getDay() + 6) % 7], [kcal, proteinG, fatG, carbsG] = DAYFACTS[type];
  out.push({date: d, dayType: type, goalPhase: settings.goalPhase, fast: name === 'nutrition-fast' && d === back(0) || new Date(d + 'T12:00').getDay() === 1, kcal, proteinG, fatG, carbsG, restingKcal: 1690, activityKcal: 550, activitySource: 'planned', weightKg: profile.weightKg, weightDate: profile.weightDate, settingsId: 's0'}); } return out; };
const DINNER = [food('Salmon, atlantic, cooked', 170, 350, 37, 0, 21, 175168), food('Potatoes, boiled', 250, 218, 4.7, 50, 0.3, 170438), food('Broccoli, cooked', 120, 42, 2.9, 8.6, 0.5, 169967)];
const answer = async (method, url, body) => {
  const path = url.pathname, q = url.searchParams;
  if (path === '/api/me') return [200, {email: 'owner@example.com'}];
  if (path === '/api/nutrition/profile') { if (method === 'PUT') profile = {...profile, ...body}; return name.startsWith('onboarding') && method !== 'PUT' ? [404, {}] : [200, profile]; }
  if (path === '/api/nutrition/targets') return [200, targets(q.get('from'), q.get('to'))];
  if (path === '/api/nutrition/days') { const out = []; for (let d = q.get('from'); d <= q.get('to'); d = plus(d, 1)) { const list = meals.filter(m => iso(new Date(m.eatenAt)) === d); out.push({date: d, totals: {kcal: 0}, meals: list}); } return [200, out]; }
  if (path === '/api/nutrition/ai-error') return [200, {photo: {count: 14, meanKcal: -85, meanAbsKcal: 95}, typed: {count: 6, meanKcal: 30, meanAbsKcal: 40}}];
  if (path === '/api/nutrition/settings') { if (method === 'PUT') { settings = {...settings, ...body, id: `s${history.length}`, effectiveFrom: back(0), edited: [...new Set([...settings.edited, ...Object.keys(body)])], savedAt: new Date().toISOString()}; history.push(settings); } return [200, {current: settings, defaults: ['dailyLivingFactor', 'hard', 'easy', 'rest', 'week', 'goalPhase', 'phaseShares', 'fastingWindows'].filter(k => !settings.edited.includes(k))}]; }
  if (path === '/api/nutrition/settings/history') return [200, history];
  if (path === '/api/nutrition/proposals') { if (name === 'log-wait') return new Promise(() => {}); await new Promise(r => setTimeout(r, name === 'log' ? 1500 : 30)); return name === 'log-failed' ? [422, {}] : [201, {id: 'p9', source: 'typed', provider: 'anthropic', model: 'claude-haiku-4-5', durationMs: 2600, tokens: 3412, items: DINNER, totals: sums(DINNER), confidence: 0.8, photo: null, status: 'unconfirmed', createdAt: new Date().toISOString()}]; }
  if (path.endsWith('/reject')) return [204];
  if (path === '/api/nutrition/meals') { const m = {...meal(back(0), '19:05', body.items, {typed: 1, err: 0}), eatenAt: body.eatenAt}; meals.push(m); return [201, m]; }
  if (path.startsWith('/api/nutrition/meals/')) { const at = meals.findIndex(m => m.id === path.split('/').pop()); if (method === 'DELETE') { meals.splice(at, 1); return [204]; } meals[at] = {...meals[at], ...body, totals: sums(body.items), changedAt: new Date().toISOString()}; return [200, meals[at]]; }
  if (path.startsWith('/api/nutrition/data/')) return [200, {erased: {meals: 9, mealVersions: 11, proposals: 12, photos: 7}}];
  if (path === '/api/care/plans') return [200, {today: back(0), zone, plans: []}];
  if (path === '/api/care/days') { const days = []; for (let d = q.get('from'); d <= q.get('to'); d = plus(d, 1)) days.push({date: d, items: [], uses: []}); return [200, {today: back(0), zone, firstDay: null, next: null, days, asNeeded: []}]; }
  if (path === '/api/data/erases') return [200, []];
  return [path === '/logout' ? 204 : 404, {}];
};
const real = globalThis.fetch;
globalThis.fetch = async (input, o = {}) => {
  const url = new URL(String(input), 'https://topend.app');
  if (!url.pathname.startsWith('/api') && url.pathname !== '/logout') return real(input, o);
  if (off) throw new TypeError('offline');
  const [status, body] = await answer((o.method || 'GET').toUpperCase(), url, typeof o.body === 'string' ? JSON.parse(o.body) : null);
  return new Response(status === 204 ? null : JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});
};

const wait = async (sel, ms = 8000) => { for (let t = 0; t < ms; t += 30) { const el = [...document.querySelectorAll(sel)].find(e => e.getClientRects().length); if (el) return el; await new Promise(r => setTimeout(r, 30)); } throw new Error('Not found: ' + sel); };
const press = async sel => (await wait(sel)).click(), part = id => press(`[data-act="part"][data-id="${id}"]`);
const typed = async () => { await press('.tab-log'); const el = await wait('#lg-text'); el.value = 'Salmon with potatoes and broccoli'; el.dispatchEvent(new Event('input', {bubbles: true})); await press('#lg-typed button[type=submit]'); };
const set = async (sel, v) => { const el = await wait(sel); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); el.dispatchEvent(new Event('change', {bubbles: true})); };
const OPEN = {
  offline: () => part('nutrition'), more: () => part('more'), account: () => press('.s1-who'),
  'nutrition-edit': async () => { await part('nutrition'); await press('[data-act="n-edit"]'); },
  log: () => press('.tab-log'), 'log-wait': typed, 'log-check': typed, 'log-failed': typed,
  'log-cost': async () => { await typed(); await press('[data-act="lg-cost"]'); },
  'log-saved': async () => { await typed(); await press('[data-act="lg-save"]'); },
  targets: async () => { await part('more'); await part('settings'); },
  'targets-open': async () => { await OPEN.targets(); await wait('.te-fold'); document.querySelectorAll('.te-fold').forEach(d => { d.open = true; }); },
  erase: async () => { await OPEN.targets(); await press('[data-act="se-erase"]'); },
  'onboarding-goal': () => press('.ob .te-btn--primary'),
  'onboarding-body': async () => { await press('.ob .te-btn--primary'); await wait('.ob [role=radiogroup]'); await press('.ob .te-btn--primary'); },
};
addEventListener('load', async () => {
  const pending = await import(new URL('../app/js/pending.js', location.href).href);
  for (const u of await pending.list()) await pending.discard(u.id);
  if (name === 'nutrition-unsent') { await pending.keep({kind: 'typed', text: 'Two eggs and toast', takenAt: new Date(back(0) + 'T18:20').toISOString()}); await part('more'); await part('nutrition'); }
  await wait('.s1-app');
  if (OPEN[name]) await OPEN[name]();
  else if (name.startsWith('nutrition')) await part('nutrition');
  document.documentElement.dataset.ready = '1';
});
addEventListener('hashchange', () => location.reload());
}
