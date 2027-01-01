import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

test.use({serviceWorkers: 'block', timezoneId: 'Pacific/Auckland'});

const ANSWER = JSON.parse(fs.readFileSync(new URL('./fixtures/care-days.json', import.meta.url), 'utf8'));
// The habits of the contract, a week earlier, so that their day is the one of the plans; one of them is ticked by hand.
const HABITS = JSON.parse(fs.readFileSync(new URL('./fixtures/goals.json', import.meta.url), 'utf8').replace(/\d{4}-\d\d-\d\d/g, d => new Date(Date.parse(d) - 7 * 86400000).toISOString().slice(0, 10))).today;
// The plans of the contract, moved to the day of the others.
const PLANS = JSON.parse(fs.readFileSync(new URL('./fixtures/plans.json', import.meta.url), 'utf8').replace(/\d{4}-\d\d-\d\d/g, d => new Date(Date.parse(d) - 15 * 86400000).toISOString().slice(0, 10)));
const TODAY = ANSWER.today, YESTERDAY = '2026-12-22', NOW = '2026-12-23T12:20:00Z';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AWAY = 'TopEnd can’t reach its server.';
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
const shift = (date, k) => new Date(Date.parse(date + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
const markOf = (it, state, madeAt) => ({id: `seed-${it.plan}-${it.part}`, state, steps: Object.fromEntries(it.steps.map(s => [s.id, state])), madeAt});

// A fake service over the fixture's days. Marks and uses count by the service's rule: never one that another names,
// else the one made last. `next` answers the next write; as a function it answers every write, and 'save' from it
// means: save it after all.
async function setup(page, {change = () => {}, now = NOW, habits = [], places = [], plans = PLANS['week-none']} = {}) {
  await page.clock.setFixedTime(new Date(now));
  const service = {answer: structuredClone(ANSWER), now: Date.parse(now), read: null, next: null, calls: [], reads: [], records: [], older: {}, habits: structuredClone(habits), habitReads: 0, readHabits: null, tick: null, ticks: [], places, readPlaces: null, use: null, used: []};
  change(service.answer);
  const dayOn = date => service.answer.days.find(d => d.date === date) || (service.older[date] ||= {...structuredClone(ANSWER.days[0]), date});
  service.day = dayOn;
  service.save = body => {
    if (!service.records.some(r => r.id === body.id)) service.records.push({...body, madeAt: service.now - body.ageMs, n: service.records.length});
    const same = service.records.filter(r => r.planId === body.planId && r.date === body.date && r.part === body.part && r.useId === body.useId);
    const top = same.filter(r => !same.some(x => x.after === r.id)).sort((a, b) => b.madeAt - a.madeAt || b.n - a.n)[0], day = dayOn(body.date);
    if (body.useId) {
      const e = day.asNeeded.find(x => x.plan === body.planId);
      e.uses = [...e.uses.filter(u => u.useId !== body.useId), ...(top.removed ? [] : [{useId: top.useId, id: top.id, time: top.time, amount: top.amount, unit: top.unit}])];
      return;
    }
    const it = day.items.find(x => x.plan === body.planId && x.part === body.part), values = Object.values(top.steps);
    const open = values.length ? values.every(x => x === 'open') : top.state === 'open';
    it.mark = open ? null : {id: top.id, state: top.state, steps: top.steps, madeAt: new Date(top.madeAt).toISOString()};
  };
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/**', route => json(route, 200, []));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: 'Europe/Berlin'}));
  await page.route('**/api/care/plans', route => json(route, 200, {today: TODAY, zone: 'Europe/Berlin', plans: []}));
  await page.route('**/api/care/days?*', route => {
    const q = new URL(route.request().url()).searchParams, from = q.get('from'), to = q.get('to');
    service.reads.push(`${from}..${to}`);
    if (service.read) return service.read(route);
    if (to > service.answer.today) return json(route, 400, {code: 'range'});
    const days = [];
    for (let d = from; d <= to; d = shift(d, 1)) days.push(dayOn(d));
    return json(route, 200, {...service.answer, days});
  });
  await page.route('**/api/planning', route => json(route, 200, plans));
  await page.route('**/api/planning/rules', route => json(route, 200, {rules: []}));
  await page.route('**/api/habits/today', route => { service.habitReads++; return service.readHabits ? service.readHabits(route) : json(route, 200, {today: service.answer.today, zone: 'Europe/Berlin', habits: service.habits}); });
  await page.route('**/api/dependency/places', route => service.readPlaces ? service.readPlaces(route) : json(route, 200, service.places));
  await page.route('**/api/dependency/tracks/*/uses', async route => {
    service.used.push([new URL(route.request().url()).pathname.split('/')[4], route.request().postDataJSON()]);
    return service.use ? service.use(route) : json(route, 201, {id: 'x'});
  });
  service.saveTick = (id, body) => {
    const h = service.habits.find(x => x.id === id), i = (Date.parse(body.date) - Date.parse(h.week.from)) / 86400000;
    h.week.days[i] = body.removed ? 'open' : 'held';
    h.tick = body.removed ? null : body.id;
    h.week.count = h.week.days.filter(d => d === 'held').length;
    h.week.left = h.week.days.filter(d => d === 'open').length;
    h.week.state = h.week.count >= h.week.want ? 'kept' : 'run';
  };
  await page.route('**/api/habits/*/ticks', async route => {
    const body = route.request().postDataJSON(), id = new URL(route.request().url()).pathname.split('/')[3];
    service.ticks.push({habit: id, ...body});
    if (service.tick && await service.tick(route, body) !== 'save') return;
    service.saveTick(id, body);
    await json(route, 201, {id: body.id}).catch(() => {});
  });
  for (const kind of ['marks', 'uses']) {
    await page.route(`**/api/care/${kind}`, async route => {
      const body = route.request().postDataJSON(), next = service.next;
      service.calls.push(body);
      if (typeof next !== 'function') service.next = null;
      if (next && await (typeof next === 'function' ? next(route, body) : json(route, ...next)) !== 'save') return;
      service.save(body);
      await json(route, 201, {id: body.id}).catch(() => {});
    });
  }
  return service;
}

const part = page => page.locator('#td-part');
const button = (page, name) => part(page).getByRole('button', {name, exact: true});
const done = (page, name) => button(page, `Done: ${name}`);
const row = (page, name) => part(page).locator('.td-item').filter({has: page.locator('h3', {hasText: new RegExp(`^${name}$`)})});
const unsent = page => part(page).getByRole('region', {name: 'Not sent yet'});
const live = page => page.locator('#live');
const title = page => page.locator('#s1-h');
const tab = (page, name) => page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name, exact: true});
const bar = (page, day) => part(page).locator(`.te-day[data-id="${day}"]`);
const offline = (page, on = true) => page.context().setOffline(on);
const device = (page, name, ...args) => page.evaluate(([fn, given]) => import('/js/pending.js').then(p => p[fn](...given)), [name, args]);
const held = page => device(page, 'list', ['mark', 'use']);
const habits = page => part(page).getByRole('region', {name: 'Habits'});
const phone = page => habits(page).getByRole('button', {name: /^Done.*Phone out of the bedroom/});
const keptHabits = page => device(page, 'readList', 'habits');
const keptTicks = page => device(page, 'list', ['tick']);
const keptPlaces = page => device(page, 'readList', 'places');
const sheet = page => page.getByRole('dialog');
const PLACE = {id: 't1', place: 1, takesAmount: false}, TWO = [PLACE, {id: 't2', place: 2, takesAmount: true}];
const keptList = page => device(page, 'readList');

async function open(page) {
  await page.goto('/');
  await expect(page.locator('.s1-app')).toBeVisible();
}
async function openToday(page) {
  await open(page);
  await expect(part(page).locator('.td-days')).toBeVisible();
}
// The app opened without a connection: the sign-in is known and the list stands on the device.
async function openOffline(page) {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', {get: () => !window.name.includes('off'), configurable: true}));
  await openToday(page);
  await expect.poll(async () => (await keptList(page))?.date).toBe(TODAY);
  await page.evaluate(() => { window.name = 'off'; });
}
async function openHabitsOffline(page) {
  await openOffline(page);
  await expect.poll(async () => (await keptHabits(page))?.date).toBe(TODAY);
}
const keepMeal = page => device(page, 'keep', {kind: 'typed', text: 'Two eggs and toast', takenAt: '2026-12-23T07:05:00Z'});
const unmark = days => { for (const d of days) for (const it of d.items) it.mark = null; };
const markAll = days => { for (const d of days) for (const it of d.items) it.mark ||= markOf(it, 'done', `${d.date}T11:00:00Z`); };
const byDate = (answer, date) => answer.days.find(d => d.date === date);

// ---------- every drawn state ----------
const STATES = {
  today: {act: async page => { await openToday(page); await expect(title(page)).toHaveText('Today'); }},
  morning: {change: a => { unmark([byDate(a, TODAY)]); markAll([byDate(a, YESTERDAY)]); }, act: async page => { await openToday(page); await expect(part(page)).toContainText('10 to mark'); }},
  routine: {change: a => { byDate(a, TODAY).items.find(i => i.plan === 'skm').mark = {id: 'x', state: 'open', steps: {skm0: 'done', skm1: 'done'}, madeAt: '2026-12-23T06:42:00Z'}; }, act: async page => { await openToday(page); await button(page, 'Skin care').click(); await expect(row(page, 'Skin care')).toContainText('2 of 3 done'); }},
  done: {change: a => markAll(a.days), act: async page => { await openToday(page); await expect(part(page).locator('.te-tag')).toHaveText('All marked'); }},
  earlier: {act: async page => { await openToday(page); await bar(page, '2026-12-20').click(); await expect(title(page)).toHaveText('Sun 20 Dec'); }},
  older: {act: async page => { await openToday(page); await page.locator('#older').fill('2026-12-03'); await button(page, 'Show').click(); await expect(part(page).locator('.td-ring')).toContainText('Thu 3 Dec on the ring'); }},
  need: {act: async page => { await openToday(page); await button(page, 'Log Ibuprofen').click(); await expect(page.getByRole('dialog', {name: 'Log Ibuprofen'})).toBeVisible(); }},
  'need-change': {act: async page => { await openToday(page); await button(page, 'Change Ibuprofen at 09:10').click(); await expect(page.getByRole('dialog', {name: 'Change Ibuprofen'})).toBeVisible(); }},
  offline: {act: async page => { await openToday(page); await offline(page); await done(page, 'Vitamin B12').click(); await expect(unsent(page)).toBeVisible(); }},
  'offline-old': {act: async page => { await openOffline(page); await page.clock.setFixedTime(new Date('2026-12-24T12:20:00Z')); await page.reload(); await expect(title(page)).toHaveText('Wed 23 Dec'); }},
  'offline-none': {act: async (page, service) => { service.next = [503, {}]; await openOffline(page); await done(page, 'Vitamin B12').click(); await expect(unsent(page)).toBeVisible(); await page.clock.setFixedTime(new Date('2026-12-26T12:20:00Z')); await page.reload(); await expect(part(page)).toContainText('No list on this device'); }},
  unsent: {act: async (page, service) => { service.next = [503, {}]; await openToday(page); await keepMeal(page); await done(page, 'Vitamin B12').click(); await expect(unsent(page).locator('.s1-row')).toHaveCount(2); }},
  refused: {act: async (page, service) => { service.next = [422, {code: 'notDue'}]; await openToday(page); await done(page, 'Magnesium, Tue 22 Dec').click(); await expect(unsent(page)).toContainText('Not accepted. Magnesium is not due on that day any more.'); }},
  'nothing-due': {change: a => { byDate(a, TODAY).items = []; a.next = {name: 'Vitamin B12', date: '2026-12-25'}; }, act: async page => { await openToday(page); await expect(part(page)).toContainText('Next: Vitamin B12, Fri 25 Dec.'); }},
  empty: {change: a => { a.firstDay = a.next = null; for (const d of a.days) d.items = d.asNeeded = []; }, act: async page => { await open(page); await expect(part(page).getByRole('heading', {level: 2, name: 'Nothing planned yet'})).toBeVisible(); }},
  loading: {act: async (page, service) => { service.read = () => {}; await open(page); await expect(part(page).locator('[aria-busy="true"]')).toBeVisible(); }},
  'today-habits': {habits: HABITS.habits, act: async page => { await openToday(page); await expect(habits(page).locator('.td-item')).toHaveCount(4); }},
  'today-offline': {habits: HABITS.habits, act: async page => { await openHabitsOffline(page); await page.reload(); await expect(phone(page)).toBeVisible(); await phone(page).click(); await expect(unsent(page)).toBeVisible(); }},
  'today-failed': {act: async (page, service) => { service.readHabits = route => json(route, 503, {}); await openToday(page); await expect(part(page).getByRole('heading', {level: 2, name: 'Habits could not load.'})).toBeVisible(); }},
  'today-private': {places: [PLACE], act: async page => { await openToday(page); await button(page, 'Private entry').click(); await expect(sheet(page)).toHaveAccessibleName('Private entry'); }},
  'today-two': {places: TWO, act: async page => { await openToday(page); await button(page, 'Private entry').click(); await sheet(page).getByRole('radio', {name: 'Second'}).check(); await sheet(page).getByRole('button', {name: 'Save'}).click(); await expect(sheet(page).getByLabel('How much')).toBeFocused(); }},
  failed: {act: async (page, service) => { service.read = route => json(route, 503, {}); await open(page); await expect(part(page).getByRole('heading', {level: 2, name: 'Your day could not load.'})).toBeVisible(); }},
};

for (const [state, {change, habits: list, places, act}] of Object.entries(STATES)) for (const width of [375, 1440]) for (const colorScheme of ['dark', 'light']) {
  test(`drawn state ${state} at ${width}, ${colorScheme}: WCAG 2.2 AA, 44 px targets, no sideways scroll, no violation of the production header`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
    const violations = await withPolicy(page), service = await setup(page, {change, habits: list, places});
    await act(page, service);
    const small = await page.locator('#td-part button:visible, dialog button:visible, #td-part input:visible, dialog input:visible, #td-part summary:visible').evaluateAll(els => els.map(el => [el.getAttribute('aria-label') || el.id || el.textContent, el.getBoundingClientRect()]).filter(([, r]) => r.height < 44 || r.width < 40).map(([name, r]) => `${name} ${r.width}x${r.height}`));
    expect(small).toEqual([]);
    expect(await page.evaluate(() => { const main = document.querySelector('.s1-main'); return [document.documentElement.scrollWidth <= innerWidth, main.scrollWidth <= main.clientWidth]; })).toEqual([true, true]);
    const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
    expect(result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    expect(await violations()).toEqual([]);
  });
}

// ---------- the day ----------
test('today by part, with the finished part folded, yesterday apart, as needed and seven days, read in one request (R33, R82, R98)', async ({page}) => {
  const service = await setup(page);
  await openToday(page);
  expect(service.reads.filter(r => r === '2026-12-17..2026-12-23')).toHaveLength(1);
  await expect(part(page).locator('.td-parts > *')).toHaveCount(4);
  await expect(part(page).locator('.td-parts summary')).toHaveText('MorningAll 4 marked');
  await expect(part(page).locator('.td-parts h2')).toHaveText(['Midday', 'Evening', 'Bedtime']);
  await expect(row(page, 'Omega-3')).toContainText('Skipped at 13:05. 2 g. With lunch');
  await expect(row(page, 'Vitamin B12')).toContainText('500 µg. Not marked');
  const late = part(page).getByRole('region', {name: 'Yesterday'});
  await expect(late.locator('h3')).toHaveText(['Magnesium', 'Teeth']);
  await expect(late).toContainText('3 steps, at bedtime, at 22:15. Not marked');
  await expect(part(page).getByRole('img', {name: '6 of 10 marked'})).toBeVisible();
  await expect(part(page).locator('.td-ring p')).toHaveText('5 done, 1 skipped, 4 not marked. The dot is now.');
  await expect(row(page, 'Ibuprofen')).toContainText('09:10, 400 mg');
  await expect(bar(page, YESTERDAY)).toHaveAccessibleName('Tue 22 Dec: 6 of 8 marked');
  await expect(bar(page, TODAY)).toHaveAttribute('data-sum', '6 of 10');
});

test('under the production header the ring, the bars and the part-filled circle show their values', async ({page}) => {
  const violations = await withPolicy(page);
  await setup(page, STATES.routine);
  await openToday(page);
  expect(await bar(page, YESTERDAY).evaluate(el => getComputedStyle(el).getPropertyValue('--lv'))).toBe('0.75');
  expect(+await done(page, 'Skin care').evaluate(el => getComputedStyle(el).getPropertyValue('--part'))).toBeCloseTo(2 / 3);
  expect(await part(page).locator('.td-arc path[stroke]').evaluateAll(els => els.map(el => +el.getAttribute('stroke-dasharray').split(' ')[0]))).toEqual([0.75, expect.closeTo(2 / 3)]);
  expect(await violations()).toEqual([]);
});

test('the device is a day ahead of the owner’s zone: the service’s day counts (R10)', async ({page}) => {
  const service = await setup(page);
  await openToday(page);
  expect(service.reads[0]).toBe('2026-12-18..2026-12-24');
  await expect(title(page)).toHaveText('Today');
  await expect(part(page)).toContainText('Wed 23 Dec');
});

test('one tap marks at once and is sent in the background; the focus stays and the new state is said (R34)', async ({page}) => {
  const service = await setup(page);
  let answer;
  service.next = () => new Promise(ok => { answer = () => ok('save'); });
  await openToday(page);
  const b12 = done(page, 'Vitamin B12');
  await b12.focus();
  await page.keyboard.press('Enter');
  await expect(b12).toHaveAttribute('aria-pressed', 'true');
  await expect(b12).toBeFocused();
  await expect(live(page)).toHaveText('Vitamin B12: done.');
  await expect(row(page, 'Vitamin B12')).toContainText('Done at 13:20. 500 µg');
  await expect(unsent(page)).toHaveCount(0);
  await expect(part(page).locator('.td-parts summary')).toHaveCount(1);
  await expect.poll(() => service.calls.length).toBe(1);
  expect(service.calls[0]).toMatchObject({planId: 'b12', versionId: 'b12-1', date: TODAY, part: 'midday', state: 'done', steps: {}, after: null, ageMs: 0});
  answer();
  await expect.poll(() => held(page)).toEqual([]);
  await expect(bar(page, TODAY)).toHaveAttribute('data-sum', '7 of 10');
  await expect(b12).toBeFocused();
  await expect.poll(async () => (await keptList(page)).list.days.at(-1).items.find(i => i.plan === 'b12').mark?.state).toBe('done');
});

test('a part whose last open item was marked in another window of this device is folded when the day is opened (R33)', async ({page}) => {
  await setup(page);
  await openToday(page);
  await device(page, 'keep', {kind: 'mark', about: `b12 ${TODAY} midday`, state: {state: 'done', steps: {}}, takenAt: '2026-12-23T12:18:00Z', detail: {planId: 'b12', versionId: 'b12-1', date: TODAY, part: 'midday', name: 'Vitamin B12'}});
  await expect(part(page).locator('.td-parts summary')).toHaveText(['MorningAll 4 marked']);
  await tab(page, 'More').click();
  await tab(page, 'Today').click();
  await expect(part(page).locator('.td-parts summary')).toHaveText(['MorningAll 4 marked', 'MiddayAll 3 marked']);
  await expect(unsent(page)).toContainText('Vitamin B12, done');
  await expect(title(page)).toBeFocused();
});

test('Skip and Undo stand in for each other in focus, and a mark names the one before (R94)', async ({page}) => {
  const service = await setup(page);
  await openToday(page);
  await button(page, 'Skip Vitamin B12').click();
  await expect(button(page, 'Undo Vitamin B12')).toBeFocused();
  await expect.poll(() => held(page)).toEqual([]);
  await button(page, 'Undo Vitamin B12').click();
  await expect(button(page, 'Skip Vitamin B12')).toBeFocused();
  await expect(live(page)).toHaveText('Vitamin B12: not marked.');
  await expect(row(page, 'Vitamin B12')).toContainText('Not marked');
  await expect.poll(() => service.calls.map(c => c.state)).toEqual(['skipped', 'open']);
  expect(service.calls[1].after).toBe(service.calls[0].id);
});

test('a routine: single steps, then the whole of it, then undo (R97)', async ({page}) => {
  const service = await setup(page, STATES.routine);
  await openToday(page);
  await button(page, 'Skin care').click();
  const care = row(page, 'Skin care').first();
  await expect(care).toContainText('2 of 3 done');
  await expect(done(page, 'Skin care')).toHaveAttribute('aria-pressed', 'mixed');
  await button(page, 'Skip Sunscreen').click();
  await expect(care).toContainText('2 of 3 done, 1 skipped');
  await expect.poll(() => service.calls.at(-1)?.steps).toEqual({skm0: 'done', skm1: 'done', skm2: 'skipped'});
  expect(service.calls[0].state).toBe('open');
  await done(page, 'Skin care').click();
  await expect(care).toContainText('Done at 13:20');
  await expect.poll(() => service.calls.at(-1).steps).toEqual({skm0: 'done', skm1: 'done', skm2: 'done'});
  await button(page, 'Undo Skin care').click();
  await expect(care.locator('.td-steps p')).toHaveText(['Not marked', 'Not marked', 'Not marked']);
  await expect.poll(() => service.calls.at(-1)).toMatchObject({state: 'open', steps: {}});
});

test('yesterday’s item marked on Today counts for yesterday and stays in place until the screen is opened again (R34, R82)', async ({page}) => {
  const service = await setup(page);
  await openToday(page);
  await done(page, 'Magnesium, Tue 22 Dec').click();
  await expect(part(page).getByRole('region', {name: 'Yesterday'})).toContainText('Done, marked on 23 Dec at 13:20');
  await expect.poll(() => service.calls[0]?.date).toBe(YESTERDAY);
  await expect(bar(page, YESTERDAY)).toHaveAttribute('data-sum', '7 of 8');
  await tab(page, 'More').click();
  await tab(page, 'Today').click();
  await expect(part(page).getByRole('region', {name: 'Yesterday'}).locator('h3')).toHaveText(['Teeth']);
});

test('an earlier day by its bar and an older one by its date, asked for alone; none before the first plan or ahead (R34, R98)', async ({page}) => {
  const service = await setup(page, {change: a => { a.firstDay = '2026-12-18'; }});
  await openToday(page);
  await expect(bar(page, '2026-12-17')).toBeDisabled();
  await bar(page, '2026-12-20').click();
  await expect(title(page)).toBeFocused();
  await expect(live(page)).toHaveText('Sun 20 Dec');
  await done(page, 'Creatine, Sun 20 Dec').click();
  await expect(row(page, 'Creatine')).toContainText('Done, marked on 23 Dec at 13:20');
  await expect.poll(() => service.calls[0]?.date).toBe('2026-12-20');
  await button(page, 'Back to today').click();
  await expect(title(page)).toHaveText('Today');
  await expect(page.locator('#older')).toHaveAttribute('min', '2026-12-18');
  await expect(page.locator('#older')).toHaveAttribute('max', TODAY);
  await page.locator('#older').fill('2026-12-24');
  await button(page, 'Show').click();
  await expect(title(page)).toHaveText('Today');
  service.answer.firstDay = '2026-10-24';
  await tab(page, 'More').click();
  await tab(page, 'Today').click();
  await expect(page.locator('#older')).toHaveAttribute('min', '2026-10-24');
  service.reads.length = 0;
  await page.locator('#older').fill('2026-12-03');
  await button(page, 'Show').click();
  await expect(title(page)).toHaveText('Thu 3 Dec');
  await expect(row(page, 'Creatine')).toBeVisible();
  expect(service.reads).toEqual(['2026-12-03..2026-12-03']);
  await button(page, 'Undo Creatine, Thu 3 Dec').click();
  await expect(row(page, 'Creatine')).toContainText('Not marked');
  await expect.poll(() => service.calls.at(-1)).toMatchObject({date: '2026-12-03', state: 'open'});
});

// ---------- as needed ----------
test('a use is logged, changed and removed; a time ahead shows its error (R93)', async ({page}) => {
  const service = await setup(page);
  await openToday(page);
  await button(page, 'Log Ibuprofen').click();
  const sheet = page.getByRole('dialog', {name: 'Log Ibuprofen'});
  await expect(page.locator('#u-t')).toHaveValue('13:20');
  await expect(page.locator('#u-a')).toHaveValue('400');
  await page.locator('#u-t').fill('14:00');
  await sheet.getByRole('button', {name: 'Log it'}).click();
  await expect(sheet.getByRole('alert')).toHaveText('That time is still ahead.');
  await expect(page.locator('#u-t')).toBeFocused();
  expect(service.calls).toEqual([]);
  await page.locator('#u-t').fill('13:10');
  await page.locator('#u-a').fill('200');
  await sheet.getByRole('button', {name: 'Log it'}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button(page, 'Log Ibuprofen')).toBeFocused();
  await expect(live(page)).toHaveText('Ibuprofen logged at 13:10.');
  await expect(row(page, 'Ibuprofen')).toContainText('13:10, 200 mg');
  await expect.poll(() => service.calls[0]).toMatchObject({planId: 'ibu', date: TODAY, time: '13:10', amount: 200, unit: 'mg', removed: false});
  await expect.poll(() => held(page)).toEqual([]);
  await button(page, 'Change Ibuprofen at 13:10').click();
  await page.locator('#u-a').fill('300');
  await page.getByRole('button', {name: 'Save the change'}).click();
  await expect(row(page, 'Ibuprofen')).toContainText('13:10, 300 mg');
  await expect.poll(() => service.calls[1]).toMatchObject({useId: service.calls[0].useId, after: service.calls[0].id, amount: 300});
  await expect.poll(() => held(page)).toEqual([]);
  await button(page, 'Change Ibuprofen at 09:10').click();
  await page.getByRole('button', {name: 'Remove Ibuprofen at 09:10'}).click();
  await expect(row(page, 'Ibuprofen')).not.toContainText('09:10');
  await expect.poll(() => service.calls[2]).toMatchObject({useId: 'u1', after: 'u1-1', removed: true, time: '09:10', amount: 400, unit: 'mg'});
});

test('a routine’s use has a time and no amount, and a plan that ended still shows its uses (R93)', async ({page}) => {
  const service = await setup(page, {change: a => { const list = byDate(a, TODAY).asNeeded; list[0].offered = false; list[0].notOffered = {reason: 'ended', lastDay: '2026-12-21', schedule: null, weekdays: [], every: null}; list.push({...list[0], plan: 'phy', versionId: 'phy-1', kind: 'routine', name: 'Stretching', amount: null, unit: null, steps: [{id: 'a', text: 'Neck'}], offered: true, notOffered: null, lastUse: null, uses: []}); }});
  await openToday(page);
  await expect(row(page, 'Ibuprofen')).toContainText('Last day Mon 21 Dec');
  await expect(button(page, 'Log Ibuprofen')).toHaveCount(0);
  await expect(row(page, 'Stretching')).toContainText('1 step. Never logged');
  await button(page, 'Log Stretching').click();
  await expect(page.locator('#u-a')).toHaveCount(0);
  await page.getByRole('button', {name: 'Log it'}).click();
  await expect.poll(() => service.calls[0]).toMatchObject({planId: 'phy', amount: null, unit: null, time: '13:20'});
});

// ---------- without a connection ----------
test('offline a mark waits with its time, other days are off, and it is sent from the list on reconnect (R78)', async ({page}) => {
  const service = await setup(page);
  await openToday(page);
  await offline(page);
  await expect(bar(page, YESTERDAY)).toBeDisabled();
  await expect(part(page)).toContainText('Other days open when you’re back online.');
  await done(page, 'Vitamin B12').click();
  await expect(row(page, 'Vitamin B12')).toContainText('Done at 13:20, kept on this device. 500 µg');
  await expect(live(page)).toHaveText('Vitamin B12: done, kept on this device.');
  await expect(unsent(page)).toContainText('Vitamin B12, done');
  await expect(unsent(page)).toContainText('For today, made at 13:20');
  await expect(unsent(page)).toContainText('Kept on this device until you send or discard it.');
  await expect(button(page, 'Send Vitamin B12, done')).toBeDisabled();
  await button(page, 'Undo Vitamin B12').click();
  await expect(unsent(page)).toHaveCount(0);
  await done(page, 'Vitamin B12').click();
  await expect(unsent(page)).toBeVisible();
  await offline(page, false);
  await expect(button(page, 'Send Vitamin B12, done')).toBeEnabled();
  expect(service.calls).toEqual([]);
  await page.clock.setFixedTime(new Date('2026-12-23T12:50:00Z'));
  await button(page, 'Send Vitamin B12, done').click();
  await expect(unsent(page)).toHaveCount(0);
  await expect(live(page)).toHaveText('Sent: Vitamin B12, done.');
  expect(service.calls).toHaveLength(1);
  expect(service.calls[0].ageMs).toBe(30 * 60000);
});

test('opened offline the next day: yesterday’s list under its own day, and a mark counts for that day (R96)', async ({page}) => {
  await setup(page);
  await STATES['offline-old'].act(page);
  await expect(part(page)).toContainText('The last list TopEnd read');
  await expect(part(page)).toContainText('A mark here counts for Wed 23 Dec.');
  await expect(part(page).getByRole('region', {name: 'Yesterday'})).toHaveCount(0);
  await done(page, 'Vitamin B12, Wed 23 Dec').click();
  await expect(unsent(page)).toContainText('For Wed 23 Dec, made at 13:20');
  expect((await held(page))[0].detail.date).toBe(TODAY);
});

test('opened offline after the next day has ended: no list, the unsent mark stays (R96)', async ({page}) => {
  const service = await setup(page);
  await STATES['offline-none'].act(page, service);
  await expect(title(page)).toHaveText('Today');
  await expect(row(page, 'Vitamin B12')).toHaveCount(0);
  await expect(unsent(page)).toContainText('For Wed 23 Dec, made at 13:20');
});

test('the list removed at midnight leaves the open screen too, with an open sheet (R96)', async ({page}) => {
  await setup(page);
  await openToday(page);
  await expect.poll(async () => (await keptList(page))?.date).toBe(TODAY);
  await offline(page);
  await button(page, 'Log Ibuprofen').click();
  await page.clock.setFixedTime(new Date('2026-12-24T23:00:01Z'));
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange', {bubbles: true})); });
  await expect(part(page)).toContainText('No list on this device');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(part(page)).not.toContainText('Ibuprofen');
});

test('the day turns while the screen is open: the new day is read', async ({page}) => {
  const service = await setup(page);
  await openToday(page);
  const next = {...structuredClone(ANSWER.days.at(-1)), date: '2026-12-24'};
  unmark([next]);
  Object.assign(service.answer, {today: '2026-12-24', days: [...service.answer.days.slice(1), next]});
  await page.clock.setFixedTime(new Date('2026-12-23T23:01:00Z'));
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange', {bubbles: true})); });
  await expect(part(page)).toContainText('Thu 24 Dec');
  await expect(part(page)).toContainText('10 to mark');
});

// ---------- not sent yet ----------
test('a mark without an answer waits; Send repeats the same record (R78)', async ({page}) => {
  const service = await setup(page);
  service.next = [503, {}];
  await openToday(page);
  await done(page, 'Vitamin B12').click();
  await expect(live(page)).toHaveText('Vitamin B12: done, kept on this device.');
  service.next = [503, {}];
  await button(page, 'Send Vitamin B12, done').click();
  await expect(live(page)).toHaveText(`Not sent. ${AWAY}`);
  await button(page, 'Send Vitamin B12, done').click();
  await expect(unsent(page)).toHaveCount(0);
  await expect(title(page)).toBeFocused();
  expect(new Set(service.calls.map(c => c.id)).size).toBe(1);
});

test('a 409 noZone leaves the mark under Not sent yet', async ({page}) => {
  const service = await setup(page);
  service.next = [409, {code: 'noZone'}];
  await openToday(page);
  await done(page, 'Vitamin B12').click();
  await expect(unsent(page)).toContainText('Vitamin B12, done');
  await expect(button(page, 'Send Vitamin B12, done')).toBeEnabled();
});

test('Discard shows what the server holds, also when the send had arrived after all (R78)', async ({page}) => {
  const service = await setup(page);
  service.next = [503, {}];
  await openToday(page);
  await button(page, 'Undo Creatine').click();
  await expect(row(page, 'Creatine')).toContainText('Not marked, kept on this device');
  await button(page, 'Discard Creatine, not marked').click();
  await expect(row(page, 'Creatine')).toContainText('Done at 13:05');
  await expect(live(page)).toHaveText('Discarded: Creatine, not marked.');
  service.next = (route, body) => { service.save(body); return json(route, 503, {}); };
  await done(page, 'Vitamin B12').click();
  await button(page, 'Discard Vitamin B12, done').click();
  await expect(unsent(page)).toHaveCount(0);
  await expect(row(page, 'Vitamin B12')).toContainText('Done at 13:20. 500 µg');
});

test('unsent meals stand in the same list; Send all sends the marks and opens the meal in the log screen (R78)', async ({page}) => {
  const service = await setup(page);
  await page.route('**/api/nutrition/proposals', () => {});
  await STATES.unsent.act(page, service);
  await expect(unsent(page)).toContainText('Meal: “Two eggs and toast”');
  await expect(unsent(page)).toContainText('Made at 08:05');
  await button(page, 'Send all 2').click();
  await expect(page.locator('.s1-app')).toHaveAttribute('data-view', 'log');
  expect(await held(page)).toEqual([]);
  expect(service.calls).toHaveLength(2);
});

test('Send all with marks only says so, and a meal can be discarded here', async ({page}) => {
  const service = await setup(page);
  service.next = route => json(route, 503, {});
  await openToday(page);
  await keepMeal(page);
  await done(page, 'Vitamin B12').click();
  await done(page, 'Foot care').click();
  await expect(unsent(page).locator('.s1-row')).toHaveCount(3);
  await button(page, 'Discard Meal: “Two eggs and toast”').click();
  await expect(unsent(page).locator('.s1-row')).toHaveCount(2);
  service.next = null;
  await button(page, 'Send all 2').click();
  await expect(live(page)).toHaveText('Everything is sent.');
  await expect(unsent(page)).toHaveCount(0);
});

test('a refused mark names the reason and offers only Discard (R100)', async ({page}) => {
  const service = await setup(page);
  await STATES.refused.act(page, service);
  await expect(live(page)).toHaveText('Not accepted. Magnesium is not due on that day any more.');
  await expect(unsent(page).getByRole('button')).toHaveText(['Discard']);
  await expect(done(page, 'Magnesium, Tue 22 Dec')).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'Discard Magnesium, done').click();
  await expect(unsent(page)).toHaveCount(0);
  expect(service.calls).toHaveLength(1);
});

test('a mark and a use kept by the version before this one are still sent (R78)', async ({page}) => {
  const service = await setup(page);
  await openToday(page);
  await page.evaluate(date => new Promise((ok, no) => {
    const line = {before: null, after: null, takenAt: '2026-12-23T12:10:00Z', keptAt: '2026-12-23T12:10:01Z', sent: false, doubt: false, prev: null, refused: ''};
    const r = indexedDB.open('topend');
    r.onsuccess = () => {
      const tx = r.result.transaction('unsent', 'readwrite'), s = tx.objectStore('unsent');
      s.put({...line, id: 'old-mark', kind: 'mark', about: `b12 ${date} midday`, state: {state: 'done', steps: {}}, detail: {planId: 'b12', versionId: 'b12-1', date, part: 'midday', name: 'Vitamin B12', zone: 'Europe/Berlin'}});
      s.put({...line, id: 'old-use', kind: 'use', about: 'use-old', state: {time: '12:05', amount: 400, unit: 'mg'}, detail: {planId: 'ibu', versionId: 'ibu-1', date, name: 'Ibuprofen', time: '12:05', amount: 400, unit: 'mg', zone: 'Europe/Berlin'}});
      tx.oncomplete = () => { r.result.close(); ok(); };
      tx.onerror = () => no(tx.error);
    };
  }), TODAY);
  await tab(page, 'More').click();
  await tab(page, 'Today').click();
  await expect(unsent(page).locator('.s1-row')).toHaveCount(2);
  await button(page, 'Send all 2').click();
  await expect(unsent(page)).toHaveCount(0);
  expect(service.calls.map(c => c.id).sort()).toEqual(['old-mark', 'old-use']);
});

test('Log weight stands under today only, also when nothing is planned and when the day could not load (R157)', async ({page}) => {
  const service = await setup(page);
  await openToday(page);
  await expect(part(page).getByRole('region', {name: 'Log', exact: true})).toBeVisible();
  await bar(page, '2026-12-20').click();
  await expect(button(page, 'Log weight')).toHaveCount(0);
  STATES.empty.change(service.answer);
  await tab(page, 'More').click();
  await tab(page, 'Today').click();
  await expect(part(page)).toContainText('Nothing planned yet');
  await expect(button(page, 'Log weight')).toBeVisible();
  service.read = route => json(route, 503, {});
  await page.reload();
  await expect(part(page)).toContainText('Your day could not load.');
  await expect(button(page, 'Log weight')).toBeVisible();
});

// ---------- habits ----------
const PHONE = 'Phone out of the bedroom';
test('today: a habit ticked by hand is ticked and cleared, one TopEnd checks says so with its count, and without a track no private entry is offered (R140, R157)', async ({page}) => {
  const service = await setup(page, {habits: HABITS.habits});
  await openToday(page);
  await expect(habits(page).locator('h3')).toHaveText(['Protein of at least 120 g', 'Yoga', 'Creatine', PHONE]);
  await expect(row(page, 'Yoga')).toContainText('2 of 3 sessions this week, 5 days left');
  await expect(row(page, 'Yoga').getByRole('img', {name: 'TopEnd checks it'})).toHaveText('2');
  await expect(row(page, 'Yoga').getByRole('button')).toHaveText(['Open']);
  await expect(row(page, PHONE)).toContainText('3 of 6 days this week, 4 days left');
  await expect(phone(page)).toHaveAccessibleName(`Done today: ${PHONE}`);
  await expect(phone(page)).toHaveAttribute('aria-pressed', 'true');
  await phone(page).focus();
  await page.keyboard.press('Enter');
  await expect(phone(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(phone(page)).toBeFocused();
  await expect(row(page, PHONE)).toContainText('2 of 6 days this week, 5 days left');
  await expect(live(page)).toHaveText(`${PHONE}, today: cleared.`);
  await expect.poll(() => service.ticks).toEqual([expect.objectContaining({habit: 'phone', date: TODAY, removed: true, after: 't-2026-12-23', ageMs: 0})]);
  await expect.poll(() => keptTicks(page)).toEqual([]);
  await phone(page).click();
  await expect(row(page, PHONE)).toContainText('3 of 6 days this week, 4 days left');
  await expect.poll(() => service.ticks.length).toBe(2);
  expect(service.ticks[1]).toMatchObject({removed: false, after: service.ticks[0].id});
  await expect.poll(() => keptTicks(page)).toEqual([]);
  await expect(unsent(page)).toHaveCount(0);
  await expect(part(page)).not.toContainText('Private entry');
  await button(page, `Open ${PHONE}`).click();
  await expect(page.locator('.s1-app')).toHaveAttribute('data-view', 'habit');
});

test('today-bare: without a habit the section is absent and the weight can be logged (R157)', async ({page}) => {
  const service = await setup(page);
  await openToday(page);
  await expect.poll(() => service.habitReads).toBeGreaterThan(0);
  await expect(button(page, 'Log weight')).toBeVisible();
  await expect(habits(page)).toHaveCount(0);
  await expect(part(page)).not.toContainText('Habits');
});

test('habits stand under today only, also with nothing planned', async ({page}) => {
  const service = await setup(page, {habits: HABITS.habits});
  await openToday(page);
  await expect(habits(page)).toBeVisible();
  await bar(page, '2026-12-20').click();
  await expect(title(page)).toHaveText('Sun 20 Dec');
  await expect(habits(page)).toHaveCount(0);
  STATES.empty.change(service.answer);
  await tab(page, 'More').click();
  await tab(page, 'Today').click();
  await expect(part(page)).toContainText('Nothing planned yet');
  await expect(habits(page)).toBeVisible();
});

test('today-offline: opened without a connection the hand habits come from the kept list, and a tick and a weight are kept (R150, R159)', async ({page}) => {
  const service = await setup(page, {habits: HABITS.habits});
  service.habits.at(-1).week.days[2] = 'open';
  service.habits.at(-1).week.count = 2;
  await openHabitsOffline(page);
  expect((await keptHabits(page)).list).toEqual([{id: 'phone', text: PHONE, days: 6, state: 'run', ticks: ['2026-12-21', '2026-12-22']}]);
  await page.reload();
  await expect(habits(page).locator('h3')).toHaveText([PHONE]);
  await expect(habits(page)).toContainText('The habits TopEnd checks itself show when you’re back online.');
  await expect(row(page, PHONE)).toContainText('2 of 6 days this week, 5 days left');
  await expect(row(page, PHONE).getByRole('button')).toHaveCount(1);
  await phone(page).click();
  await expect(row(page, PHONE)).toContainText('3 of 6 days this week, 4 days left');
  await expect(live(page)).toHaveText(`${PHONE}, today: done, kept on this device.`);
  await page.clock.setFixedTime(new Date('2026-12-23T12:21:00Z'));
  await button(page, 'Log weight').click();
  await page.getByLabel('Weight in kg').fill('79,6');
  await page.getByRole('dialog').getByRole('button', {name: 'Save', exact: true}).click();
  await expect(unsent(page).locator('strong')).toHaveText([`${PHONE}, today: done`, 'Weight, 79.6 kg, today']);
  await expect(unsent(page)).toContainText('Made at 13:20');
  await page.reload();
  await expect(phone(page)).toHaveAttribute('aria-pressed', 'true');
  expect(service.ticks).toEqual([]);
});

// ---------- the private entry ----------
test('today-private: one press opens the sheet, which names nothing, and the entry goes out for the track (R149, R157)', async ({page}) => {
  const service = await setup(page, {places: [PLACE]});
  await openToday(page);
  await button(page, 'Private entry').click();
  await expect(sheet(page)).toHaveAccessibleName('Private entry');
  await expect(sheet(page).getByRole('radio')).toHaveCount(0);
  await expect(sheet(page).getByLabel('Day')).toHaveValue(TODAY);
  await expect(sheet(page).getByLabel('Time')).toHaveValue('13:20');
  await expect(sheet(page).getByLabel('How much')).toHaveCount(0);
  await expect(sheet(page)).toContainText('If it counts the time since the last use, a new run starts at this time. The runs before it stay.');
  await sheet(page).getByLabel('Time').fill('13:21');
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(sheet(page).getByRole('alert')).toHaveText('That time is still ahead.');
  await sheet(page).getByLabel('Time').fill('09:15');
  await sheet(page).getByRole('button', {name: 'Save'}).dblclick();
  await expect(page.locator('.te-toast')).toContainText('SavedOne private entry.');
  await expect(sheet(page)).toHaveCount(0);
  await expect(button(page, 'Private entry')).toBeFocused();
  await expect(unsent(page)).toHaveCount(0);
  expect(service.used).toEqual([['t1', {id: expect.any(String), after: null, about: null, at: '2026-12-23T08:15:00.000Z', amount: null, removed: false, ageMs: 0}]]);
});

test('today-two: two tracks are named by their place, and an amount is asked without its unit (R149)', async ({page}) => {
  const service = await setup(page, {places: TWO});
  await openToday(page);
  await button(page, 'Private entry').click();
  const which = sheet(page).getByRole('radiogroup', {name: 'Which one'});
  await expect(which.locator('span')).toHaveText(['First', 'Second']);
  await expect(which.getByRole('radio', {name: 'First'})).toBeChecked();
  await expect(sheet(page).getByLabel('How much')).toHaveCount(0);
  await sheet(page).getByLabel('Time').fill('10:00');
  await which.getByRole('radio', {name: 'Second'}).check();
  await expect(which.getByRole('radio', {name: 'Second'})).toBeFocused();
  await expect(sheet(page).getByLabel('Time')).toHaveValue('10:00');
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(sheet(page).getByLabel('How much')).toHaveAccessibleDescription(/Enter more than 0\.$/);
  await sheet(page).getByLabel('How much').fill('1,5');
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(service.used).toEqual([['t2', expect.objectContaining({at: '2026-12-23T09:00:00.000Z', amount: 1.5})]]);
});

test('today-offline: a private entry is kept without name and unit, listed once, and Dependency tracking then names it (R149, R150, R159, AE18)', async ({page}) => {
  const service = await setup(page, {places: TWO});
  await openOffline(page);
  await expect.poll(async () => (await keptPlaces(page))).toEqual({date: TODAY, zone: 'Europe/Berlin', list: TWO});
  await page.reload();
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
  await button(page, 'Private entry').click();
  await sheet(page).getByRole('radio', {name: 'Second'}).check();
  await sheet(page).getByLabel('How much').fill('7.25');
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(page.locator('.te-toast')).toContainText('Kept on this deviceIt counts once it is sent.');
  await expect(unsent(page).locator('.s1-row')).toHaveCount(1);
  await expect(unsent(page).locator('.s1-row')).toContainText('Private entryMade at 13:20');
  await expect(unsent(page)).not.toContainText('7.25');
  await expect(button(page, 'Send Private entry')).toBeDisabled();
  const [line] = await device(page, 'list', ['private']);
  expect(line.state).toEqual({at: '2026-12-23T12:20:00.000Z', amount: 7.25});
  expect(line.detail).toEqual({of: 't2', place: 2, use: null, zone: 'Europe/Berlin'});
  expect(service.used).toEqual([]);
  const {tracks, uses} = JSON.parse(fs.readFileSync(new URL('./fixtures/dependency.json', import.meta.url), 'utf8'));
  await page.route('**/api/dependency/tracks', route => json(route, 200, tracks));
  await page.route('**/api/dependency/tracks/*/uses', route => json(route, 200, uses.t2));
  await page.evaluate(() => { window.name = ''; });
  await page.reload();
  await expect(button(page, 'Send Private entry')).toBeEnabled();
  await tab(page, 'More').click();
  await page.getByRole('button', {name: /^Dependency tracking/}).click();
  await expect(page.locator('#dp-part').getByRole('region', {name: 'Not sent yet'})).toContainText('Alcohol, 7.25 drinks, today at 13:20');
});

test('without a track there is no private entry, an earlier day offers none, and one that ended meanwhile takes it away (R157)', async ({page}) => {
  const service = await setup(page, {places: [PLACE]});
  await openToday(page);
  await expect(button(page, 'Private entry')).toBeVisible();
  await bar(page, '2026-12-20').click();
  await expect(button(page, 'Private entry')).toHaveCount(0);
  service.places = [];
  await tab(page, 'More').click();
  await tab(page, 'Today').click();
  await expect(button(page, 'Log weight')).toBeVisible();
  await expect(button(page, 'Private entry')).toHaveCount(0);
  await expect.poll(() => keptPlaces(page)).toBeNull();
});

test('when the places cannot be read the kept ones stand in, and on the second day after they are gone (R96, R159)', async ({page}) => {
  const service = await setup(page, {places: [PLACE]});
  await openToday(page);
  await expect.poll(async () => (await keptPlaces(page))?.date).toBe(TODAY);
  service.readPlaces = route => json(route, 503, {});
  await page.reload();
  await expect(button(page, 'Private entry')).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-24T23:00:01Z'));
  await page.reload();
  await expect(button(page, 'Log weight')).toBeVisible();
  await expect(button(page, 'Private entry')).toHaveCount(0);
});

test('a private entry the service refuses says why without a name, and has only Discard (R149, R152)', async ({page}) => {
  const service = await setup(page, {places: [PLACE]});
  service.use = route => json(route, 422, {code: 'gone'});
  await openToday(page);
  await button(page, 'Private entry').click();
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(page.locator('.te-toast')).toContainText('Not savedOne private entry was not accepted.');
  await expect(unsent(page).locator('.ca-err')).toHaveText('This track was removed on another device. The entry was not saved.');
  await expect(unsent(page).getByRole('button')).toHaveText(['Discard']);
  await button(page, 'Discard Private entry').click();
  await expect(unsent(page)).toHaveCount(0);
});

test('a 401 with the sheet of a private entry open closes it; the entry stays on the device', async ({page}) => {
  const service = await setup(page, {places: [PLACE]});
  service.use = route => json(route, 401, {});
  await openToday(page);
  await button(page, 'Private entry').click();
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(page.locator('.s1-in')).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
  expect(await device(page, 'list', ['private'])).toHaveLength(1);
});

test('two ticks in a row on one day leave one line or none (R150)', async ({page}) => {
  const service = await setup(page, {habits: HABITS.habits});
  await openToday(page);
  await expect(habits(page)).toBeVisible();
  await offline(page);
  await expect(habits(page).locator('h3')).toHaveText([PHONE]);
  await phone(page).click();
  await expect(unsent(page)).toContainText(`${PHONE}, today: cleared`);
  await phone(page).click();
  await expect(unsent(page)).toHaveCount(0);
  expect(await keptTicks(page)).toEqual([]);
  await phone(page).click();
  await expect(unsent(page).locator('.s1-row')).toHaveCount(1);
  await offline(page, false);
  await button(page, `Send ${PHONE}, today: cleared`).click();
  await expect(unsent(page)).toHaveCount(0);
  await expect(live(page)).toHaveText(`Sent: ${PHONE}, today: cleared.`);
  await expect(row(page, PHONE)).toContainText('2 of 6 days this week, 5 days left');
  expect(service.ticks).toHaveLength(1);
});

test('a second tick while the first is being sent ends in the last state, one after another', async ({page}) => {
  const service = await setup(page, {habits: HABITS.habits});
  let first;
  service.tick = () => service.ticks.length === 1 ? new Promise(ok => { first = () => ok('save'); }) : 'save';
  await openToday(page);
  await phone(page).click();
  await expect.poll(() => service.ticks.length).toBe(1);
  await phone(page).click();
  await expect(phone(page)).toHaveAttribute('aria-pressed', 'true');
  expect(service.ticks).toHaveLength(1);
  first();
  await expect.poll(() => service.ticks.map(t => t.removed)).toEqual([true, false]);
  await expect.poll(() => keptTicks(page)).toEqual([]);
  await expect(phone(page)).toHaveAttribute('aria-pressed', 'true');
});

test('the kept habits stand under their own day on the next one, and a tick counts for it; on the second day after, the list is gone (R96, R159)', async ({page}) => {
  await setup(page, {habits: HABITS.habits});
  await openHabitsOffline(page);
  await page.clock.setFixedTime(new Date('2026-12-24T12:20:00Z'));
  await page.reload();
  await expect(habits(page).locator('.td-head')).toContainText('Wed 23 Dec');
  await expect(phone(page)).toHaveAccessibleName(`Done: ${PHONE}, Wed 23 Dec`);
  await phone(page).click();
  await expect(unsent(page)).toContainText(`${PHONE}, Wed 23 Dec: cleared`);
  expect((await keptTicks(page))[0].detail.day).toBe(TODAY);
  await page.clock.setFixedTime(new Date('2026-12-25T00:00:01+01:00'));
  await page.reload();
  await expect(part(page)).toContainText('No list on this device');
  await expect(habits(page)).toHaveCount(0);
  await expect(unsent(page)).toContainText(`${PHONE}, Wed 23 Dec: cleared`);
  expect(await keptHabits(page)).toBeNull();
});

test('today-failed: the habits’ failure stands alone and loads again, and the plans still show (R157)', async ({page}) => {
  const service = await setup(page, {habits: HABITS.habits});
  await STATES['today-failed'].act(page, service);
  await expect(row(page, 'Vitamin B12')).toBeVisible();
  await expect(button(page, 'Log weight')).toBeVisible();
  service.readHabits = null;
  await button(page, 'Load again').click();
  await expect(habits(page)).toBeVisible();
  await expect(part(page)).not.toContainText('could not load');
});

test('a tick the service refuses reads "Not accepted" words with only Discard, and the habit shows what the service holds (R152)', async ({page}) => {
  const service = await setup(page, {habits: HABITS.habits});
  service.tick = route => json(route, 422, {code: 'gone'});
  await openToday(page);
  await phone(page).click();
  await expect(unsent(page)).toContainText('This habit was removed on another device. The tick was not saved.');
  await expect(unsent(page).getByRole('button')).toHaveText(['Discard']);
  await expect(phone(page)).toHaveAttribute('aria-pressed', 'true');
  await button(page, `Discard ${PHONE}, today: cleared`).click();
  await expect(unsent(page)).toHaveCount(0);
});

test('a mark of a plan that a habit rests on reads the habits again', async ({page}) => {
  const service = await setup(page, {habits: HABITS.habits.map(h => h.plan ? {...h, plan: 'b12'} : h)});
  await openToday(page);
  await expect(habits(page)).toBeVisible();
  service.habits.find(h => h.plan).week.count = 2;
  await done(page, 'Vitamin B12').click();
  await expect(row(page, 'Creatine').last()).toContainText('2 of 6 days this week');
});

test('a habit whose source stopped says so, and a large count fits its circle (R142)', async ({page}) => {
  await setup(page, {habits: [{...HABITS.habits[0], reason: 'keyRefused'}, {...HABITS.habits[0], id: 'kcal', measure: 'energy', way: 'week', amount: 15000, days: null, week: {...HABITS.habits[0].week, count: 14230, want: 15000}}]});
  await openToday(page);
  await expect(habits(page).locator('.td-item').first()).toContainText('No new data');
  await expect(habits(page).locator('.go-auto').last()).toHaveText('14.2K');
});

// ---------- two taps ----------
test('a second tap while a mark is being sent ends in the last state, one after another', async ({page}) => {
  const service = await setup(page);
  let first;
  service.next = () => service.calls.length === 1 ? new Promise(ok => { first = () => ok('save'); }) : 'save';
  await openToday(page);
  await done(page, 'Vitamin B12').click();
  await expect.poll(() => service.calls.length).toBe(1);
  await button(page, 'Undo Vitamin B12').click();
  await button(page, 'Skip Vitamin B12').click();
  await expect(row(page, 'Vitamin B12')).toContainText('Skipped at 13:20');
  expect(service.calls).toHaveLength(1);
  first();
  await expect.poll(() => held(page)).toEqual([]);
  expect(service.calls.at(-1)).toMatchObject({state: 'skipped', after: service.calls.at(-2).id});
  expect(service.day(TODAY).items.find(i => i.plan === 'b12').mark.state).toBe('skipped');
  await expect(row(page, 'Vitamin B12')).toContainText('Skipped at 13:20. 500 µg');
  await expect(live(page)).toHaveText('Vitamin B12: skipped.');
});

test('the first send runs out of time and reaches the service later: the last state still counts', async ({page}) => {
  const service = await setup(page);
  let late;
  service.next = (route, body) => { if (service.calls.length > 1) return 'save'; late = () => service.save(body); return route.abort('timedout'); };
  await openToday(page);
  await done(page, 'Vitamin B12').click();
  await expect(unsent(page)).toBeVisible();
  await button(page, 'Undo Vitamin B12').click();
  await expect.poll(() => service.calls.length).toBe(2);
  expect(service.calls[1]).toMatchObject({state: 'open', after: service.calls[0].id});
  await expect(unsent(page)).toHaveCount(0);
  late();
  expect(service.day(TODAY).items.find(i => i.plan === 'b12').mark).toBeNull();
  await tab(page, 'More').click();
  await tab(page, 'Today').click();
  await expect(row(page, 'Vitamin B12')).toContainText('Not marked');
});

// ---------- the rest ----------
test('today’s training stands first under today, also with nothing planned and when the day could not load, and never under an earlier day (R184)', async ({page}) => {
  const service = await setup(page, {plans: PLANS.week}), training = part(page).getByRole('region', {name: 'Today’s training'});
  await openToday(page);
  await expect(part(page).locator('.td-list > *').first()).toHaveAccessibleName('Today’s training');
  await expect(training).toContainText('18:00Intervals60 min · Hard');
  await bar(page, '2026-12-20').click();
  await expect(title(page)).toHaveText('Sun 20 Dec');
  await expect(training).toHaveCount(0);
  await button(page, 'Back to today').click();
  await expect(training).toBeVisible();
  service.answer.firstDay = null;
  await tab(page, 'More').click();
  await tab(page, 'Today').click();
  await expect(part(page)).toContainText('Nothing planned yet');
  await expect(training).toContainText('Intervals');
  service.read = route => json(route, 503, {});
  await page.reload();
  await expect(part(page)).toContainText('Your day could not load.');
  await expect(training).toContainText('Intervals');
});

test('nothing due: the next item, also from a plan that starts later, or that none is due again', async ({page}) => {
  const service = await setup(page, {change: a => { STATES['nothing-due'].change(a); a.firstDay = '2027-01-04'; a.next = {name: 'Iron', date: '2027-01-04'}; for (const d of a.days) d.items = d.asNeeded = []; }});
  await openToday(page);
  await expect(part(page)).toContainText('Next: Iron, Mon 4 Jan 2027.');
  await expect(page.locator('#older')).toHaveAttribute('min', TODAY);
  service.answer.next = null;
  await tab(page, 'More').click();
  await tab(page, 'Today').click();
  await expect(part(page)).toContainText('None of your plans is due again.');
  await button(page, 'Add medication or supplement').click();
  await expect(title(page)).toHaveText('New plan');
});

test('empty: both ways to add, and unsent captures still stand', async ({page}) => {
  await setup(page, STATES.empty);
  await open(page);
  await keepMeal(page);
  await tab(page, 'More').click();
  await tab(page, 'Today').click();
  await expect(unsent(page)).toContainText('Two eggs and toast');
  await button(page, 'Add a care routine').click();
  await expect(title(page)).toHaveText('New care routine');
});

test('could not load: Load again reads once more; without a profile the way out is the setup', async ({page}) => {
  const service = await setup(page);
  await STATES.failed.act(page, service);
  service.read = null;
  await button(page, 'Load again').click();
  await expect(row(page, 'Vitamin B12')).toBeVisible();
  await expect(title(page)).toBeFocused();
  service.read = route => json(route, 409, {code: 'noZone'});
  await tab(page, 'More').click();
  await tab(page, 'Today').click();
  await expect(button(page, 'Set up')).toBeVisible();
  await expect(row(page, 'Vitamin B12')).toHaveCount(0);
});

test('names, notes and steps are text, never markup, and no permission for notifications is asked (R35)', async ({page}) => {
  await page.addInitScript(() => { window.__asked = 0; if (window.Notification) Notification.requestPermission = () => { window.__asked++; return Promise.resolve('denied'); }; });
  const bad = '<img src=x onerror="window.__ran=1">';
  await setup(page, {habits: [{...HABITS.habits.at(-1), text: `Read ${bad}`}], change: a => { for (const d of a.days) { for (const i of d.items) { i.name += bad; i.note = bad; for (const s of i.steps) s.text += bad; } d.asNeeded[0].name += bad; } a.next.name += bad; }});
  await openToday(page);
  await part(page).locator('.td-parts > section .td-open').first().click();
  await offline(page);
  await part(page).locator('.td-parts > section .td-check').first().click();
  await expect(unsent(page)).toContainText('<img');
  await part(page).getByRole('button', {name: /^Log Ibuprofen/}).click();
  expect(await page.evaluate(() => [window.__ran, document.querySelectorAll('#app img[src="x"], dialog img').length, window.__asked])).toEqual([undefined, 0, 0]);
});

test('signed out while a mark is being sent: the day goes, the mark stays on the device', async ({page}) => {
  const service = await setup(page);
  service.next = [401, {}];
  await openToday(page);
  await done(page, 'Vitamin B12').click();
  await expect(page.locator('.s1-in')).toBeVisible();
  expect(await held(page)).toHaveLength(1);
  expect(await keptList(page)).toBeNull();
});

test('habits that could not be read again say so beside those from before; without a connection they do not (R157)', async ({page}) => {
  const service = await setup(page, {habits: HABITS.habits}), failure = part(page).getByRole('heading', {name: 'Habits could not load.'});
  await openToday(page);
  await expect(habits(page)).toBeVisible();
  await expect(failure).toHaveCount(0);
  service.readHabits = route => json(route, 503, {});
  await tab(page, 'More').click();
  await tab(page, 'Today').click();
  await expect(failure).toBeVisible();
  await expect(phone(page)).toBeVisible();
  await offline(page);
  await expect(page.locator('.s1-off')).toBeVisible();
  await expect(phone(page)).toBeVisible();
  await expect(failure).toHaveCount(0);
  await expect(button(page, 'Load again')).toHaveCount(0);
  const {habitReads} = service;
  await offline(page, false);
  await expect(failure).toBeVisible();
  await expect.poll(() => service.habitReads).toBeGreaterThan(habitReads);
  service.readHabits = null;
  await button(page, 'Load again').click();
  await expect(failure).toHaveCount(0);
  await expect(phone(page)).toBeVisible();
});

for (const [state, words] of [['missed', '1 of 6 days, this week can’t be kept any more'], ['none', '1 of 6 days in this first week']]) {
  test(`a week that is lost reads the same from the kept list: ${state} (R159)`, async ({page}) => {
    const service = await setup(page, {habits: HABITS.habits, now: '2026-12-27T12:20:00Z', change: a => { a.today = '2026-12-27'; }});
    Object.assign(service.habits.at(-1).week, {state, count: 1, left: 1, days: ['held', 'not', 'not', 'not', 'not', 'not', 'open']});
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', {get: () => !window.name.includes('off'), configurable: true}));
    await openToday(page);
    await expect(row(page, PHONE)).toContainText(words);
    await expect.poll(async () => (await keptHabits(page))?.date).toBe('2026-12-27');
    await page.evaluate(() => { window.name = 'off'; });
    await page.reload();
    await expect(row(page, PHONE)).toContainText(words);
  });
}

test('a waiting weight sent from the list: that it was sent and the changed days are both said (R130)', async ({page}) => {
  const service = await setup(page);
  let answer = [503, {}];
  await page.route('**/api/nutrition/weigh-ins', route => route.request().method() === 'GET' ? json(route, 200, []) : json(route, ...answer));
  await openToday(page);
  const keep = async () => {
    answer = [503, {}];
    await button(page, 'Log weight').click();
    await page.getByLabel('Weight in kg').fill('79.6');
    await page.getByLabel('Day', {exact: true}).fill('2026-12-20');
    await page.getByRole('dialog').getByRole('button', {name: 'Save', exact: true}).click();
    await expect(unsent(page)).toContainText('Weight, 79.6 kg, Sun 20 Dec');
    answer = [201, {id: 'x', changed: [{from: '2026-12-20', to: '2026-12-22'}]}];
  };
  const both = /Sent: Weight, 79\.6 kg, Sun 20 Dec\. Weight saved\. Food targets from Sun 20 Dec to Tue 22 Dec changed with it\./;
  await keep();
  await button(page, 'Send Weight, 79.6 kg, Sun 20 Dec').click();
  await expect(live(page)).toHaveText(both);
  await keep();
  service.next = route => json(route, 503, {});
  await done(page, 'Vitamin B12').click();
  await expect(unsent(page).locator('.s1-row')).toHaveCount(2);
  service.next = null;
  await button(page, 'Send all 2').click();
  await expect(live(page)).toHaveText(new RegExp(`${both.source} Everything is sent\\.$`));
});

// A weight for 20 Dec waits, whose answer will name changed days.
async function keepWeight(page) {
  let answer = [503, {}];
  await page.route('**/api/nutrition/weigh-ins', route => route.request().method() === 'GET' ? json(route, 200, []) : json(route, ...answer));
  await openToday(page);
  await button(page, 'Log weight').click();
  await page.getByLabel('Weight in kg').fill('79.6');
  await page.getByLabel('Day', {exact: true}).fill('2026-12-20');
  await page.getByRole('dialog').getByRole('button', {name: 'Save', exact: true}).click();
  await expect(unsent(page)).toContainText('Weight, 79.6 kg, Sun 20 Dec');
  answer = [201, {id: 'x', changed: [{from: '2026-12-20', to: '2026-12-22'}]}];
}
const WEIGHT_SENT = 'Sent: Weight, 79.6 kg, Sun 20 Dec. Weight saved. Food targets from Sun 20 Dec to Tue 22 Dec changed with it.';

test('Send all that stops at a line without an answer still says what was sent, what was refused and which days changed (R130)', async ({page}) => {
  const service = await setup(page);
  await keepWeight(page);
  service.next = route => json(route, 503, {});
  for (const [i, name] of ['Vitamin B12', 'Foot care', 'Magnesium, Tue 22 Dec'].entries()) {
    await page.clock.setFixedTime(new Date(`2026-12-23T12:3${i}:00Z`));
    await done(page, name).click();
    await expect(unsent(page).locator('.s1-row')).toHaveCount(i + 2);
  }
  let sends = 0;
  service.next = route => [() => 'save', () => json(route, 422, {code: 'notDue'}), () => json(route, 503, {})][sends++]();
  await button(page, 'Send all 4').click();
  await expect(live(page)).toHaveText(`${WEIGHT_SENT} Sent: Vitamin B12, done. Not accepted. Foot care is not due on that day any more. Not sent. ${AWAY}`);
  await expect(unsent(page).locator('.s1-row')).toHaveCount(2);
});

test('Send all that opens a waiting meal still says what was sent and which days changed (R78, R130)', async ({page}) => {
  const service = await setup(page);
  await page.route('**/api/nutrition/proposals', () => {});
  await keepWeight(page);
  await page.clock.setFixedTime(new Date('2026-12-23T12:30:00Z'));
  service.next = [503, {}];
  await done(page, 'Vitamin B12').click();
  await expect(unsent(page).locator('.s1-row')).toHaveCount(2);
  await keepMeal(page);
  await button(page, 'Send all 2').click();
  await expect(page.locator('.s1-app')).toHaveAttribute('data-view', 'log');
  await expect(live(page)).toHaveText(`${WEIGHT_SENT} Sent: Vitamin B12, done. Reading your meal.`);
});

const KEPT_MEAL = 'No connection. Your meal is kept on this device until you send or discard it.';
const FOUND = {id: 'p-1', source: 'typed', provider: 'Claude', model: 'claude-sonnet', durationMs: 3200, tokens: 9000, items: [{name: 'Eggs, whole, cooked', fdcId: 173424, quantity: 100, unit: 'g', liquid: false, kcal: 155, proteinG: 12.6, carbsG: 1.1, fatG: 10.6}]};
for (const [what, answer, words] of [
  ['gets a 503 at once', route => json(route, 503, {}), KEPT_MEAL],
  ['gets a 503 after 300 ms', async route => { await new Promise(ok => setTimeout(ok, 300)); await json(route, 503, {}); }, KEPT_MEAL],
  ['gets a 502', route => json(route, 502, {}), KEPT_MEAL],
  ['gets no answer', route => route.abort('connectionreset'), KEPT_MEAL],
  ['gets a 500', route => json(route, 500, {}), 'The AI could not read it.'],
  ['gets a 504', route => json(route, 504, {}), 'The AI took too long.'],
  ['has no food in it', route => json(route, 200, {...FOUND, items: []}), 'No food found.'],
  ['is read at once', route => json(route, 200, FOUND), 'Check the proposal. 1 food found.'],
]) {
  test(`Send all that opens a waiting meal which ${what} still says what was sent and which days changed (R78, R130)`, async ({page}) => {
    const service = await setup(page);
    await page.route('**/api/nutrition/proposals', answer);
    await keepWeight(page);
    await page.clock.setFixedTime(new Date('2026-12-23T12:30:00Z'));
    service.next = [503, {}];
    await done(page, 'Vitamin B12').click();
    await expect(unsent(page).locator('.s1-row')).toHaveCount(2);
    await keepMeal(page);
    await button(page, 'Send all 2').click();
    await expect(live(page)).toHaveText(`${WEIGHT_SENT} Sent: Vitamin B12, done. ${words}`);
  });
}
