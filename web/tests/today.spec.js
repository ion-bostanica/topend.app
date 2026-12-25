import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

test.use({serviceWorkers: 'block', timezoneId: 'Pacific/Auckland'});

const ANSWER = JSON.parse(fs.readFileSync(new URL('./fixtures/care-days.json', import.meta.url), 'utf8'));
const TODAY = ANSWER.today, YESTERDAY = '2026-12-22', NOW = '2026-12-23T12:20:00Z';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AWAY = 'TopEnd can’t reach its server.';
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
const shift = (date, k) => new Date(Date.parse(date + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
const markOf = (it, state, madeAt) => ({id: `seed-${it.plan}-${it.part}`, state, steps: Object.fromEntries(it.steps.map(s => [s.id, state])), madeAt});

// A fake service over the fixture's days. Marks and uses count by the service's rule: never one that another names,
// else the one made last. `next` answers the next write; as a function it answers every write, and 'save' from it
// means: save it after all.
async function setup(page, {change = () => {}, now = NOW} = {}) {
  await page.clock.setFixedTime(new Date(now));
  const service = {answer: structuredClone(ANSWER), now: Date.parse(now), read: null, next: null, calls: [], reads: [], records: [], older: {}};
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
const keptList = page => device(page, 'readList');

async function open(page) {
  await page.goto('/');
  await expect(page.locator('.s1-app')).toBeVisible();
}
async function openToday(page) {
  await open(page);
  await expect(part(page).locator('.td-grid')).toBeVisible();
}
// The app opened without a connection: the sign-in is known and the list stands on the device.
async function openOffline(page) {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', {get: () => !window.name.includes('off'), configurable: true}));
  await openToday(page);
  await expect.poll(async () => (await keptList(page))?.date).toBe(TODAY);
  await page.evaluate(() => { window.name = 'off'; });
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
  failed: {act: async (page, service) => { service.read = route => json(route, 503, {}); await open(page); await expect(part(page).getByRole('heading', {level: 2, name: 'Your day could not load.'})).toBeVisible(); }},
};

for (const [state, {change, act}] of Object.entries(STATES)) for (const width of [375, 1440]) for (const colorScheme of ['dark', 'light']) {
  test(`drawn state ${state} at ${width}, ${colorScheme}: WCAG 2.2 AA, 44 px targets, no sideways scroll, no violation of the production header`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
    const violations = await withPolicy(page), service = await setup(page, {change});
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
  await setup(page, {change: a => { for (const d of a.days) { for (const i of d.items) { i.name += bad; i.note = bad; for (const s of i.steps) s.text += bad; } d.asNeeded[0].name += bad; } a.next.name += bad; }});
  await openToday(page);
  await part(page).locator('.td-parts > section .td-open').first().click();
  await offline(page);
  await part(page).locator('.td-parts > section .td-check').first().click();
  await expect(unsent(page)).toContainText('<img');
  await part(page).getByRole('button', {name: /^Log /}).click();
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
