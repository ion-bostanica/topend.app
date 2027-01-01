import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

test.use({serviceWorkers: 'block', timezoneId: 'Europe/Berlin'});

const ANSWER = JSON.parse(fs.readFileSync(new URL('./fixtures/weigh-ins.json', import.meta.url), 'utf8'));
const PLANS = JSON.parse(fs.readFileSync(new URL('./fixtures/plans.json', import.meta.url), 'utf8'))['week-none'];
const TODAY = '2026-12-31', NOW = '2026-12-31T12:20:00Z', ZONE = 'Europe/Berlin';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const HINT = 'One weigh-in counts per day.', PAST = 'Food targets of the days after it change too, up to the next weigh-in.';
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});

// A fake service over the contract's weigh-ins. `next` answers the next write, as [status, body] or a function of the route.
async function setup(page, {weighIns = ANSWER.weighIns} = {}) {
  await page.clock.setFixedTime(new Date(NOW));
  const service = {weighIns: structuredClone(weighIns), next: null, read: null, sent: [], removed: []};
  const write = (route, usual) => {
    const {next} = service;
    service.next = null;
    return typeof next === 'function' ? next(route) : json(route, ...(next || usual));
  };
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: ZONE}));
  await page.route('**/api/planning', route => json(route, 200, PLANS));
  await page.route('**/api/planning/rules', route => json(route, 200, {rules: []}));
  await page.route('**/api/care/days?*', route => {
    const q = new URL(route.request().url()).searchParams, days = [];
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += 86400000) days.push({date: new Date(at).toISOString().slice(0, 10), items: [], asNeeded: []});
    return json(route, 200, {today: TODAY, zone: ZONE, firstDay: null, next: null, days});
  });
  await page.route('**/api/nutrition/weigh-ins', route => {
    if (route.request().method() === 'GET') return service.read ? service.read(route) : json(route, 200, service.weighIns);
    service.sent.push(route.request().postDataJSON());
    return write(route, [201, ANSWER.savedToday]);
  });
  await page.route('**/api/nutrition/weigh-ins/*', route => {
    const url = new URL(route.request().url());
    service.removed.push([route.request().method(), url.pathname.split('/').pop(), url.searchParams.get('id')]);
    return typeof service.next === 'function' || service.next ? write(route) : route.fulfill({status: 204});
  });
  return service;
}

const sheet = page => page.getByRole('dialog');
const kg = page => page.getByLabel('Weight in kg');
const day = page => page.getByLabel('Day', {exact: true});
const hint = page => page.locator('#we-date-h');
const press = (page, name) => sheet(page).getByRole('button', {name, exact: true}).click();
const opener = page => page.locator('#td-part').getByRole('button', {name: 'Log weight'});
const toast = page => page.locator('.te-toast');
const unsent = page => page.getByRole('region', {name: 'Not sent yet'});
const waiting = page => page.evaluate(() => import('/js/pending.js').then(p => p.list(['weigh'])));

async function open(page) {
  await page.goto('/');
  await opener(page).click();
  await expect(sheet(page)).toHaveAccessibleName('Log weight');
}
async function pick(page, date) {
  await day(page).fill(date);
  await day(page).dispatchEvent('change');
}
// As the list of all weigh-ins opens it for one of them.
async function change(page, weighIn) {
  await page.goto('/');
  await opener(page).focus();
  await page.evaluate(async edit => {
    const weigh = await import('/js/weigh.js'), app = await import('/js/app.js'), box = document.getElementById('live');
    const toast = (id, title, text) => { document.getElementById('said')?.remove(); document.body.append(Object.assign(document.createElement('p'), {id: 'said', className: 'te-toast', textContent: `${title}. ${text}`})); };
    window.drawn = 0;
    weigh.open({ctx: {api: (path, o) => fetch(path, o), SignedOut: app.SignedOut, say: t => { box.textContent = t; }, toast, wrote: () => {}}, root: document.getElementById('td-part'), online: true, today: '2026-12-31', zone: 'Europe/Berlin', changed: async () => { window.drawn++; }}, {edit});
  }, weighIn);
  await expect(sheet(page)).toHaveAccessibleName('Change a weigh-in');
}
const LAST = ANSWER.weighIns[0], ONLY = ANSWER.only[0];

const STATES = {
  weigh: {act: open},
  'weigh-taken': {act: async page => { await open(page); await pick(page, '2026-12-30'); await expect(hint(page)).toContainText('already'); }},
  'weigh-past': {act: async page => { await open(page); await pick(page, '2026-12-21'); await expect(hint(page)).toHaveText(PAST); }},
  'weigh-errors': {act: async page => { await open(page); await day(page).fill(''); await press(page, 'Save'); await expect(sheet(page).getByRole('alert')).toHaveCount(2); }},
  'weigh-change': {act: page => change(page, LAST)},
  'weigh-remove': {act: async page => { await change(page, LAST); await press(page, 'Remove'); await expect(sheet(page)).toHaveAccessibleName('Remove the weigh-in of Wed 30 Dec?'); }},
  'weigh-only': {weighIns: ANSWER.only, act: async page => { await change(page, ONLY); await press(page, 'Remove'); await expect(sheet(page)).toHaveAccessibleName('This is your only weigh-in'); }},
};
for (const [state, {act, weighIns}] of Object.entries(STATES)) for (const width of [375, 1440]) for (const colorScheme of ['dark', 'light']) {
  test(`drawn state ${state} at ${width}, ${colorScheme}: WCAG 2.2 AA, 44 px targets, no sideways scroll, no violation of the production header`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
    const violations = await withPolicy(page);
    await setup(page, {weighIns});
    await act(page);
    expect(await page.locator('dialog button, dialog input').evaluateAll(els => els.map(el => el.getBoundingClientRect().height).filter(h => h < 44))).toEqual([]);
    expect(await page.locator('dialog .sheet').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
    expect(result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    expect(await violations()).toEqual([]);
  });
}

test('weigh: the sheet opens on today with an empty field, saves, says so and gives the focus back (R43)', async ({page}) => {
  const service = await setup(page);
  let answer;
  service.next = route => new Promise(ok => { answer = () => ok(json(route, 201, ANSWER.savedToday)); });
  await open(page);
  await expect(kg(page)).toBeFocused();
  await expect(kg(page)).toHaveValue('');
  await expect(day(page)).toHaveValue(TODAY);
  await expect(hint(page)).toHaveText(HINT);
  await kg(page).fill('79,64');
  await page.keyboard.press('Enter');
  await expect(sheet(page).getByRole('button', {name: 'Saving'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => service.sent.length).toBe(1);
  answer();
  await expect(sheet(page)).toHaveCount(0);
  await expect(toast(page)).toContainText('Weight saved');
  await expect(toast(page)).toContainText('79.6 kg, today. Your food targets follow.');
  await expect(page.locator('#live')).toHaveText('Weight saved. 79.6 kg, today. Your food targets follow.');
  await expect(opener(page)).toBeFocused();
  await expect(unsent(page)).toHaveCount(0);
  expect(service.sent).toEqual([{id: expect.any(String), after: null, date: TODAY, kg: 79.6, movedFrom: null, ageMs: 0}]);
  expect(await waiting(page)).toEqual([]);
});

test('weigh-taken: a date with a weight says that saving replaces it, and the record names the one it replaces (R129)', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await pick(page, '2026-12-30');
  await expect(hint(page)).toHaveText('Wed 30 Dec has 79.9 kg already. Saving replaces it.');
  await kg(page).fill('80');
  await press(page, 'Save');
  await expect(sheet(page)).toHaveCount(0);
  expect(service.sent[0]).toMatchObject({date: '2026-12-30', kg: 80, after: 'w-5'});
});

for (const [what, date, changed, text] of [
  ['a range', '2026-12-20', ANSWER.savedPast.changed, 'Food targets from Sun 20 Dec to Sat 26 Dec changed with it.'],
  ['every earlier day', '2026-12-10', ANSWER.savedFirst.changed, 'Food targets of every day up to Sat 12 Dec changed with it.'],
  ['a range and a day', '2026-12-20', ANSWER.moved.changed, 'Food targets from Sun 20 Dec to Sat 26 Dec and of Mon 28 Dec changed with it.'],
  ['none', '2026-12-28', [], '80.9 kg, Mon 28 Dec. No food target of a past day changed.'],
]) {
  test(`weigh-past: the message after saving names the days the service answered: ${what} (R130)`, async ({page}) => {
    const service = await setup(page);
    service.next = [201, {id: 'x', changed}];
    await open(page);
    await pick(page, date);
    await kg(page).fill('80.9');
    await press(page, 'Save');
    await expect(toast(page)).toContainText(text);
  });
}

test('weigh-errors: an empty, a too low and a too high weight, no day and a day ahead are named at their fields (R129)', async ({page}) => {
  const service = await setup(page);
  await open(page);
  for (const typed of ['', 'abc', '29.9', '300.1']) {
    await kg(page).fill(typed);
    await press(page, 'Save');
    await expect(kg(page)).toHaveAccessibleDescription(/Enter a weight between 30 and 300 kg\./);
    await expect(kg(page)).toBeFocused();
    await expect(kg(page)).toHaveValue(typed);
  }
  await kg(page).fill('80');
  for (const [date, text] of [['', 'Pick a day.'], ['0026-12-30', 'Pick a day.'], ['2027-01-01', 'That day is still ahead.']]) {
    await pick(page, date);
    await press(page, 'Save');
    await expect(day(page)).toHaveAccessibleDescription(new RegExp(text.replace('.', '\\.')));
    await expect(day(page)).toBeFocused();
    await expect(kg(page)).not.toHaveAttribute('aria-invalid');
  }
  expect(service.sent).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(opener(page)).toBeFocused();
});

test('a moved weigh-in sends the date it frees (R129)', async ({page}) => {
  const service = await setup(page);
  await change(page, LAST);
  await expect(kg(page)).toHaveValue('79.9');
  await expect(hint(page)).toHaveText(HINT);
  await pick(page, '2026-12-28');
  await press(page, 'Save');
  await expect(sheet(page)).toHaveCount(0);
  expect(service.sent[0]).toMatchObject({date: '2026-12-28', movedFrom: '2026-12-30', after: 'w-5', kg: 79.9});
});

test('weigh-remove: removing asks once; a repeat after a lost answer goes out under the same id (R129)', async ({page}) => {
  const service = await setup(page);
  await change(page, LAST);
  await press(page, 'Remove');
  expect(service.removed).toEqual([]);
  await expect(sheet(page)).toContainText('Food targets from that day up to the next weigh-in change with it.');
  service.next = route => route.abort('connectionreset');
  await press(page, 'Remove');
  await expect(sheet(page).getByRole('alert')).toContainText('Could not remove');
  await press(page, 'Remove');
  await expect(sheet(page)).toHaveCount(0);
  await expect(toast(page)).toHaveText('Weigh-in removed. Your food targets use the one before it.');
  expect(service.removed.map(r => r.slice(0, 2))).toEqual([['DELETE', '2026-12-30'], ['DELETE', '2026-12-30']]);
  expect(new Set(service.removed.map(r => r[2])).size).toBe(1);
  expect(await page.evaluate(() => window.drawn)).toBe(1);
});

test('weigh-only: the only weigh-in offers no removal and says why, also when only the service knows (R129)', async ({page}) => {
  const service = await setup(page, {weighIns: ANSWER.only});
  await change(page, ONLY);
  await press(page, 'Remove');
  await expect(sheet(page)).toContainText('Your food targets need a weight, so it can’t be removed. Change it instead.');
  await expect(sheet(page).getByRole('button')).toHaveText(['Close', 'Change it']);
  await press(page, 'Change it');
  await expect(kg(page)).toHaveValue('81.6');
  service.weighIns = ANSWER.weighIns;
  await change(page, LAST);
  service.next = [422, ANSWER.refused];
  await press(page, 'Remove');
  await press(page, 'Remove');
  await expect(sheet(page)).toHaveAccessibleName('This is your only weigh-in');
});

test('a service out of reach: the weight waits under Not sent yet, and Send says which days changed (R130, R150)', async ({page}) => {
  const service = await setup(page);
  service.next = [503, {}];
  await open(page);
  await pick(page, '2026-12-20');
  await kg(page).fill('80.9');
  await press(page, 'Save');
  await expect(toast(page)).toContainText('Kept on this device');
  await expect(toast(page)).toContainText('It counts once it is sent.');
  await expect(unsent(page)).toContainText('Weight, 80.9 kg, Sun 20 Dec');
  await expect(unsent(page)).toContainText('Made at 13:20');
  await page.clock.setFixedTime(new Date('2026-12-31T12:50:00Z'));
  service.next = [200, ANSWER.savedPast];
  await unsent(page).getByRole('button', {name: 'Send Weight, 80.9 kg, Sun 20 Dec'}).click();
  await expect(unsent(page)).toHaveCount(0);
  await expect(page.locator('#toasts')).toContainText('Food targets from Sun 20 Dec to Sat 26 Dec changed with it.');
  expect(service.sent.map(s => [s.id === service.sent[0].id, s.ageMs])).toEqual([[true, 0], [true, 30 * 60000]]);
});

test('a refused weight shows its reason and only Discard (R152)', async ({page}) => {
  const service = await setup(page);
  service.next = [422, {code: 'gone'}];
  await open(page);
  await kg(page).fill('79.6');
  await press(page, 'Save');
  await expect(toast(page)).toContainText('Weight not saved');
  await expect(unsent(page)).toContainText('Not accepted. The weight of that day was removed, moved or erased since.');
  await expect(unsent(page).getByRole('button')).toHaveText(['Discard']);
  await unsent(page).getByRole('button', {name: 'Discard Weight, 79.6 kg, today'}).click();
  await expect(unsent(page)).toHaveCount(0);
  expect(await waiting(page)).toEqual([]);
  expect(service.sent).toHaveLength(1);
});

test('without the list the sheet still saves; a list that comes late only changes the hint', async ({page}) => {
  const service = await setup(page);
  let late;
  service.read = route => new Promise(ok => { late = () => ok(json(route, 200, [{id: 'w-9', date: TODAY, kg: 80.2, only: false}])); });
  await open(page);
  await kg(page).fill('79.6');
  await expect.poll(() => !!late).toBe(true);
  late();
  await expect(hint(page)).toHaveText('Thu 31 Dec has 80.2 kg already. Saving replaces it.');
  await expect(kg(page)).toHaveValue('79.6');
  await expect(kg(page)).toBeFocused();
  await press(page, 'Cancel');
  service.read = route => json(route, 503, {});
  await opener(page).click();
  await kg(page).fill('79.6');
  await press(page, 'Save');
  await expect(toast(page)).toContainText('Weight saved');
});

test('a sign-in that ends while a weight is saved takes the sheet away and keeps the weight', async ({page}) => {
  const service = await setup(page);
  service.next = [401, {}];
  await open(page);
  await kg(page).fill('79.6');
  await press(page, 'Save');
  await expect(page.locator('.s1-in')).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
  await expect(toast(page)).toHaveCount(0);
  expect(await waiting(page)).toHaveLength(1);
});

for (const [what, there, movedFrom] of [
  ['still frees the date it moved from', {}, '2026-12-30'],
  ['frees it also when the list shows that the move arrived', {weighIns: l => l.filter(w => w.date !== '2026-12-30')}, '2026-12-30'],
  ['leaves a weigh-in that was made for that date since', {weighIns: l => l.map(w => w.date === '2026-12-30' ? {...w, id: 'w-new', kg: 79} : w)}, null],
]) {
  test(`a weight logged after a move without an answer ${what} (R129, R150)`, async ({page}) => {
    const service = await setup(page);
    await change(page, LAST);
    await pick(page, '2026-12-28');
    service.next = route => route.abort('connectionreset');
    await press(page, 'Save');
    await expect(sheet(page)).toHaveCount(0);
    if (there.weighIns) service.weighIns = there.weighIns(service.weighIns);
    const read = page.waitForResponse(r => r.url().endsWith('/weigh-ins') && r.request().method() === 'GET');
    await page.goto('/');
    await opener(page).click();
    await read;
    await pick(page, '2026-12-28');
    await expect(hint(page)).toContainText('already');
    await kg(page).fill('80.5');
    await press(page, 'Save');
    await expect(sheet(page)).toHaveCount(0);
    const [first, second] = service.sent;
    expect(second).toMatchObject({date: '2026-12-28', kg: 80.5, movedFrom, after: first.id, unanswered: true});
    expect(first).not.toHaveProperty('unanswered');
    expect(first.moved).toBe('w-5');
    expect(second.moved).toBe(movedFrom ? 'w-5' : undefined);
  });
}
