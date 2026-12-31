import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

test.use({serviceWorkers: 'block', timezoneId: 'Europe/Berlin'});

const GOALS = JSON.parse(fs.readFileSync(new URL('./fixtures/goals.json', import.meta.url), 'utf8'));
const {weighIns: WEIGH_INS} = JSON.parse(fs.readFileSync(new URL('./fixtures/weigh-ins.json', import.meta.url), 'utf8'));
const NOW = '2026-12-30T12:20:00Z', TODAY = '2026-12-30', ZONE = 'Europe/Berlin';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const START = {weight: GOALS.nowWeight.now, training: 2.5, sleep: 447.286, bedtime: 672, energy: 2310, restingHeartRate: 54};
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});

// A fake service over the contract's answers. `next` answers the next write: [status, body], or a function of the route.
async function setup(page, change = () => {}) {
  await page.clock.setFixedTime(new Date(NOW));
  const service = {
    all: structuredClone(GOALS.goals), start: {...START}, choices: structuredClone(GOALS.choices), next: null, sent: [], asked: [],
    goal: Object.fromEntries([GOALS.goalWeight, GOALS.goalSleep, GOALS.goalBench].map(x => [x.goal.id, structuredClone(x)])),
    habit: Object.fromEntries([GOALS.habitProtein, GOALS.habitYoga, GOALS.habitPhone].map(x => [x.habit.id, structuredClone(x)])),
  };
  change(service);
  const write = async (route, answer) => {
    const {next} = service, request = route.request(), url = new URL(request.url());
    service.next = null;
    service.sent.push({call: `${request.method()} ${url.pathname}`, body: request.postDataJSON(), query: Object.fromEntries(url.searchParams)});
    if (typeof next === 'function') return next(route);
    return next ? json(route, ...next) : answer ? json(route, ...answer) : route.fulfill({status: 204});
  };
  const last = route => new URL(route.request().url()).pathname.split('/').pop();
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/logout', route => route.fulfill({status: 204}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: ZONE}));
  await page.route('**/api/care/days?*', route => json(route, 200, {today: TODAY, zone: ZONE, firstDay: null, next: null, days: []}));
  await page.route('**/api/nutrition/weigh-ins', route => json(route, 200, WEIGH_INS));
  await page.route('**/api/data/erases', route => json(route, 200, []));
  await page.route(/\/api\/(goals|habits)$/, route => route.request().method() === 'GET' ? json(route, 200, service.all) : write(route, [201, {id: 'x', versionId: 'v'}]));
  await page.route(/\/api\/goals\/now\?/, route => {
    const query = Object.fromEntries(new URL(route.request().url()).searchParams), value = service.start[query.measure];
    service.asked.push(query);
    return value === 'fail' ? json(route, 503, {}) : json(route, 200, {now: value ?? null, reason: null, days: [], used: []});
  });
  await page.route('**/api/goals/choices', route => service.choices ? json(route, 200, service.choices) : json(route, 503, {}));
  await page.route(/\/api\/(goals|habits)\/(?!now|choices)[^/?]+(\?.*)?$/, route => {
    if (route.request().method() === 'DELETE') return write(route);
    const one = service[route.request().url().includes('/goals/') ? 'goal' : 'habit'][last(route)];
    return one ? json(route, 200, one) : json(route, 404, {code: 'gone'});
  });
  await page.route(/\/api\/(goals|habits)\/[^/]+\/(versions|end|numbers|sessions)$/, route => write(route, [201, {id: 'x'}]));
  return service;
}

const part = page => page.locator('#go-part');
const title = page => page.locator('#s1-h');
const toast = page => page.locator('.te-toast');
const sheet = page => page.getByRole('dialog');
const button = (page, name) => part(page).getByRole('button', {name, exact: true});
const inSheet = (page, name) => sheet(page).getByRole('button', {name, exact: true});
const box = (page, name) => part(page).getByLabel(name, {exact: true});
const radio = (page, name) => part(page).getByRole('radio', {name, exact: true});
const says = page => part(page).locator('.go-say');
const errors = page => page.locator('.ca-err');
const pick = (page, name, label) => box(page, name).selectOption({label});
const UUID = /^[0-9a-f-]{36}$/;
const waiting = page => page.evaluate(() => import('/js/pending.js').then(p => p.list(['number', 'session'])));

async function open(page) {
  await page.goto('/');
  await page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name: 'Goals', exact: true}).click();
  await expect(part(page).locator('.go-grid')).toBeVisible();
}
async function openOne(page, name) {
  await open(page);
  await part(page).locator('.go-band', {hasText: name}).click();
  await expect(part(page).locator('.go-two')).toBeVisible();
}
async function form(page, name) {
  await open(page);
  await button(page, name).click();
  await expect(title(page)).toHaveText(name);
}
async function changeOf(page, name) {
  await openOne(page, name);
  await button(page, 'Change').click();
  await expect(title(page)).toHaveText(`Change: ${name}`);
}
const offline = async page => { await page.context().setOffline(true); await expect(page.locator('.s1-off')).toBeVisible(); };

// ---------- the drawn states ----------
const STATES = {
  'goal-new': {act: page => form(page, 'New goal'), check: async page => {
    await expect(part(page)).toContainText('It starts today at 80.4 kg, the average of the last 14 days.');
    await expect(box(page, 'Number to reach in kg')).toBeVisible();
    await expect(box(page, 'By')).toHaveAttribute('min', '2026-12-31');
    await expect(part(page)).toContainText('TopEnd draws a straight line from the start to your number');
  }},
  'goal-new-keep': {act: async page => { await form(page, 'New goal'); await pick(page, 'What to measure', 'Sleep'); await radio(page, 'Keep a number').check(); }, check: async page => {
    await expect(box(page, 'Number in h a night')).toHaveAttribute('type', 'time');
    await expect(box(page, 'Give or take, in minutes')).toBeVisible();
    await expect(box(page, 'Until')).toBeVisible();
    await expect(part(page)).toContainText('It starts today at 7:27 h a night, the average of the last 14 days.');
    await expect(part(page)).toContainText('TopEnd compares the average of the last 14 days with your number.');
  }},
  'goal-new-own': {act: async page => { await form(page, 'New goal'); await pick(page, 'What to measure', 'A number of my own'); await box(page, 'Unit').fill('kg'); }, check: async page => {
    for (const name of ['Its name', 'Number to reach in kg', 'Where it stands now, in kg']) await expect(box(page, name)).toBeVisible();
    await expect(box(page, 'Unit')).toBeFocused();
  }},
  'goal-new-training': {act: async page => { await form(page, 'New goal'); await pick(page, 'What to measure', 'Training'); }, check: async page => {
    await expect(box(page, 'Kind').locator('option')).toHaveText(['Run', 'Yoga', 'Any training']);
    await expect(box(page, 'Counted in').locator('option')).toHaveText(['Sessions', 'Minutes', 'Distance', 'Energy', 'Load']);
    await expect(part(page)).toContainText('It starts today at 2.5 sessions a week, the average of the last 4 weeks.');
  }},
  'goal-errors': {act: async page => { await form(page, 'New goal'); await button(page, 'Add the goal').click(); }, check: async page => {
    await expect(errors(page)).toHaveText(['Enter a number.', 'Pick a day.']);
    await expect(box(page, 'Number to reach in kg')).toBeFocused();
    await expect(box(page, 'Number to reach in kg')).toHaveAccessibleDescription(/Enter a number\.$/);
  }},
  'goal-change': {act: page => changeOf(page, 'Body weight'), check: async page => {
    await expect(box(page, 'Number to reach in kg')).toHaveValue('78');
    await expect(box(page, 'By')).toHaveValue('2027-01-31');
    await expect(part(page).locator('select, input[type="radio"]')).toHaveCount(0);
    await expect(part(page)).toContainText('The new line starts today at 80.4 kg, where it stands now. The earlier version stays in view.');
  }},
  'goal-end': {act: async page => { await openOne(page, 'Body weight'); await button(page, 'Finish or stop').click(); }, check: async page => {
    await expect(sheet(page)).toContainText('Finish or stop “Body weight”?');
    await expect(sheet(page)).toContainText('It moves under Ended and is not counted any further.Everything saved for it stays.');
    await expect(sheet(page).locator('.te-row').last().getByRole('button')).toHaveText(['Finished', 'Stopped', 'Keep going']);
  }},
  'goal-remove': {act: async page => { await openOne(page, 'Body weight'); await button(page, 'Remove').click(); }, check: async page => {
    await expect(sheet(page)).toContainText('TopEnd keeps it saved, and in your export, until you erase goals and habits in Settings.');
  }},
  'habit-new': {act: async page => { await form(page, 'New habit'); await box(page, 'Number in g').fill('120'); }, check: async page => {
    await expect(says(page)).toHaveText('Protein at least 120 g on 5 days of the week.');
    await expect(part(page)).toContainText('TopEnd checks it from your meals. You tick nothing.');
  }},
  'habit-new-hand': {act: async page => { await form(page, 'New habit'); await pick(page, 'How it is checked', 'I tick it myself'); await box(page, 'What you want to do').fill('Phone out of the bedroom'); await radio(page, '6').check(); }, check: async page => {
    await expect(says(page)).toHaveText('“Phone out of the bedroom” on 6 days of the week.');
    await expect(part(page)).toContainText('Everything else in this list TopEnd checks from what is saved.');
  }},
  'habit-new-total': {act: async page => { await form(page, 'New habit'); await pick(page, 'How it is checked', 'Training'); await pick(page, 'Kind', 'Yoga'); await radio(page, 'Over the week').check(); await box(page, 'How many sessions').fill('3'); }, check: async page => {
    await expect(says(page)).toHaveText('Yoga: at least 3 sessions from Monday to Sunday.');
    await expect(part(page)).toContainText('You can add a session the watch did not record.');
    await expect(part(page).getByRole('radiogroup', {name: 'Days a week'})).toHaveCount(0);
  }},
  'habit-errors': {act: async page => { await form(page, 'New habit'); await button(page, 'Add the habit').click(); }, check: async page => {
    await expect(errors(page)).toHaveText(['Enter a number.']);
    await expect(box(page, 'Number in g')).toBeFocused();
    await expect(says(page)).toBeHidden();
  }},
  'habit-change': {change: s => { s.habit.protein.next = null; }, act: page => changeOf(page, 'Protein of at least 120 g'), check: async page => {
    await expect(box(page, 'From Monday').locator('option')).toHaveText(['Mon 4 Jan 2027', 'Mon 11 Jan 2027', 'Mon 18 Jan 2027', 'Mon 25 Jan 2027']);
    await expect(box(page, 'From Monday')).toHaveValue('2027-01-04');
    await expect(box(page, 'Number in g')).toHaveValue('120');
    await expect(says(page)).toHaveText('Protein at least 120 g on 5 days of the week.');
    await expect(part(page)).toContainText('The weeks before it keep the earlier condition.');
  }},
  number: {act: async page => { await openOne(page, 'Bench press'); await button(page, 'Log a number').click(); }, check: async page => {
    await expect(sheet(page)).toContainText('Log a number: Bench press');
    await expect(page.getByLabel('Value in kg')).toBeFocused();
    await expect(page.getByLabel('Day')).toHaveValue(TODAY);
  }},
  session: {act: async page => { await openOne(page, 'Yoga'); await button(page, 'Add a session').click(); }, check: async page => {
    await expect(sheet(page)).toContainText('Add a session: Yoga');
    await expect(page.getByLabel('Minutes')).toBeFocused();
    await expect(page.locator('#min-h')).toHaveText('It counts for this habit only. Your calorie target stays as it is.');
  }},
  saving: {act: async (page, service) => { await fillGoal(page); service.next = () => {}; await button(page, 'Add the goal').click(); }, check: async page => {
    await expect(button(page, 'Saving')).toHaveAttribute('aria-disabled', 'true');
    await expect(button(page, 'Saving')).toBeFocused();
  }},
  'save-failed': {act: async (page, service) => { await fillGoal(page); service.next = route => route.abort(); await button(page, 'Add the goal').click(); }, check: async page => {
    await expect(page.locator('#go-problem')).toHaveText('Could not saveTopEnd can’t reach its server. Your entries stay here.');
    await expect(box(page, 'Number to reach in kg')).toHaveValue('76');
    await expect(box(page, 'By')).toHaveValue('2027-03-01');
  }},
};
async function fillGoal(page) {
  await form(page, 'New goal');
  await box(page, 'Number to reach in kg').fill('76');
  await box(page, 'By').fill('2027-03-01');
}

for (const [state, {change, act, check}] of Object.entries(STATES)) for (const width of [375, 1440]) {
  test(`drawn state ${state} at ${width}: as drawn, WCAG 2.2 AA in both palettes, 44 px targets, no sideways scroll, under the production header`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await page.emulateMedia({colorScheme: 'dark', reducedMotion: 'reduce'});
    const violations = await withPolicy(page), service = await setup(page, change);
    await act(page, service);
    await check(page);
    expect(await page.locator('#go-part button, #go-part input:not([type="radio"]), #go-part select, #go-part label:has(input), dialog button, dialog input').evaluateAll(els => els.filter(el => el.checkVisibility()).map(el => [el.id || el.textContent, el.getBoundingClientRect().height]).filter(([, h]) => h < 44))).toEqual([]);
    expect(await page.locator('.s1-main').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    for (const colorScheme of ['dark', 'light']) {
      await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
      const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
      expect(result.violations.map(v => `${colorScheme} ${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    }
    expect(await violations()).toEqual([]);
  });
}

// ---------- goals ----------
test('a new goal goes out with its start, and leads back to the tab (R41, R132)', async ({page}) => {
  const service = await setup(page);
  await fillGoal(page);
  await box(page, 'Number to reach in kg').press('Enter');
  await expect(title(page)).toHaveText('Goals');
  await expect(title(page)).toBeFocused();
  await expect(toast(page)).toContainText('Goal addedIt has a status once there is enough data.');
  expect(service.sent).toHaveLength(1);
  const [{call, body}] = service.sent;
  expect(call).toBe('POST /api/goals');
  expect(body).toEqual({id: expect.stringMatching(UUID), versionId: expect.stringMatching(UUID), version: {measure: 'weight', kind: null, how: null, plan: null, unit: null, name: null, type: 'reach', start: 80.42, target: 76, end: '2027-03-01', margin: null}});
});

const VERSIONS = [
  ['a bedtime, in minutes from noon', async page => { await pick(page, 'What to measure', 'Bedtime'); await expect(part(page)).toContainText('It starts today at 23:12,'); await box(page, 'Number to reach').fill('00:15'); }, {measure: 'bedtime', start: 672, target: 735}],
  ['a sleep length to keep, in minutes', async page => { await pick(page, 'What to measure', 'Sleep'); await radio(page, 'Keep a number').check(); await box(page, 'Number in h a night').fill('07:30'); await box(page, 'Give or take, in minutes').fill('20'); }, {measure: 'sleep', type: 'keep', start: 447.286, target: 450, margin: 20}],
  ['energy written as TopEnd writes it', async page => { await pick(page, 'What to measure', 'Energy'); await box(page, 'Number to reach in kcal a day').fill('2,500'); }, {measure: 'energy', start: 2310, target: 2500}],
  ['a weight with a comma', async page => { await box(page, 'Number to reach in kg').fill('76,5'); }, {measure: 'weight', target: 76.5}],
  ['training of a kind, counted in minutes', async page => { await pick(page, 'What to measure', 'Training'); await pick(page, 'Kind', 'Yoga'); await pick(page, 'Counted in', 'Minutes'); await box(page, 'Number to reach in min a week').fill('90'); }, {measure: 'training', kind: 'yoga', how: 'minutes', start: 2.5, target: 90}],
  ['a plan', async page => { await pick(page, 'What to measure', 'A plan or routine'); await expect(box(page, 'Plan or routine').locator('option')).toHaveText(['Creatine']); await box(page, 'Where it stands now, in days').fill('2'); await box(page, 'Number to reach in days a week').fill('6'); }, {measure: 'plan', plan: 'cr', start: 2, target: 6}],
  ['a number of its own', async page => { await pick(page, 'What to measure', 'A number of my own'); await box(page, 'Its name').fill(' Bench <b> '); await box(page, 'Unit').fill('kg'); await box(page, 'Where it stands now, in kg').fill('80'); await box(page, 'Number to reach in kg').fill('95'); }, {measure: 'typed', name: 'Bench <b>', unit: 'kg', start: 80, target: 95}],
];
for (const [what, act, version] of VERSIONS) {
  test(`a new goal on ${what} (R131)`, async ({page}) => {
    const service = await setup(page);
    await form(page, 'New goal');
    await act(page);
    await box(page, version.type === 'keep' ? 'Until' : 'By').fill('2027-03-01');
    await button(page, 'Add the goal').click();
    await expect(toast(page)).toContainText('Goal added');
    expect(service.sent[0].body.version).toMatchObject(version);
  });
}

test('the start is asked for where there is none, or where it could not be read, and is then required (R132)', async ({page}) => {
  const service = await setup(page, s => { s.start.sleepScore = null; s.start.weight = 'fail'; });
  await form(page, 'New goal');
  await expect(box(page, 'Where it stands now, in kg')).toBeVisible();
  await pick(page, 'What to measure', 'Sleep score');
  const start = box(page, 'Where it stands now, in points of 100');
  await expect(start).toBeVisible();
  await button(page, 'Add the goal').click();
  await expect(errors(page)).toHaveText(['Enter a number.', 'Pick a day.', 'Enter where it stands now.']);
  await box(page, 'Number to reach in points of 100').fill('80');
  await start.fill('80');
  await box(page, 'By').fill(TODAY);
  await button(page, 'Add the goal').click();
  await expect(errors(page)).toHaveText(['That is where it stands now. Pick another number, or keep this one.', 'Pick a day after today.']);
  expect(service.sent).toEqual([]);
});

test('the number a goal stands at, as it is shown, is no target; keeping it is (R137)', async ({page}) => {
  const service = await setup(page);
  await fillGoal(page);
  await box(page, 'Number to reach in kg').fill('80.4');
  await button(page, 'Add the goal').click();
  await expect(errors(page)).toHaveText(['That is where it stands now. Pick another number, or keep this one.']);
  await radio(page, 'Keep a number').check();
  await expect(radio(page, 'Keep a number')).toBeFocused();
  await expect(box(page, 'Number in kg')).toHaveValue('80.4');
  await button(page, 'Add the goal').click();
  await expect(errors(page)).toHaveText(['Enter more than 0.']);
  await box(page, 'Give or take, in kg').fill('1');
  await button(page, 'Add the goal').click();
  await expect(toast(page)).toContainText('Goal added');
  expect(service.sent[0].body.version).toMatchObject({type: 'keep', target: 80.4, margin: 1});
});

test('what is typed stays when a choice changes other fields, a time and a number apart', async ({page}) => {
  await setup(page);
  await fillGoal(page);
  await box(page, 'What to measure').focus();
  await pick(page, 'What to measure', 'Bedtime');
  await expect(box(page, 'What to measure')).toBeFocused();
  await expect(box(page, 'Number to reach')).toHaveValue('');
  await box(page, 'Number to reach').fill('23:00');
  await expect(box(page, 'By')).toHaveValue('2027-03-01');
  await pick(page, 'What to measure', 'Body weight');
  await expect(box(page, 'Number to reach in kg')).toHaveValue('76');
});

test('a changed target starts a new line today from where it stands now (R135)', async ({page}) => {
  const service = await setup(page);
  await changeOf(page, 'Body weight');
  await box(page, 'Number to reach in kg').fill('77');
  await button(page, 'Save the change').click();
  await expect(title(page)).toHaveText('Body weight');
  await expect(toast(page)).toContainText('Goal changedThe new line starts today.');
  expect(service.sent).toEqual([{call: 'POST /api/goals/weight/versions', query: {}, body: {versionId: expect.stringMatching(UUID), version: {name: null, target: 77, end: '2027-01-31', margin: null, start: 80.42}}}]);
});

test('a number of its own changes from its last entry and keeps its name; without a change nothing is sent', async ({page}) => {
  const service = await setup(page);
  await changeOf(page, 'Bench press');
  await expect(part(page)).toContainText('The new line starts today at 85 kg, where it stands now.');
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Nothing changed');
  expect(service.sent).toEqual([]);
  await button(page, 'Change').click();
  await box(page, 'By').fill('2027-04-30');
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Goal changed');
  expect(service.sent[0].body.version).toEqual({name: 'Bench press', target: 95, end: '2027-04-30', margin: null, start: 85});
});

test('no plan yet, or plans that did not load, are named at their field', async ({page}) => {
  const service = await setup(page, s => { s.choices = null; });
  await form(page, 'New goal');
  await pick(page, 'What to measure', 'A plan or routine');
  await expect(box(page, 'Plan or routine')).toHaveText('Could not load');
  service.choices = {kinds: [], plans: [{id: 'old', name: 'Old', kind: 'supplement', lastDay: '2026-12-01', ended: true}]};
  await button(page, 'Add the goal').click();
  await expect(box(page, 'Plan or routine')).toHaveText('None yet');
  await button(page, 'Add the goal').click();
  await expect(errors(page).first()).toHaveText('Add a plan or routine under Plans and care first.');
});

// ---------- saving ----------
test('saving: one press sends once, and a repeat after a lost answer goes out under the same ids', async ({page}) => {
  const service = await setup(page);
  await fillGoal(page);
  let answer;
  service.next = route => { answer = () => route.abort(); };
  await button(page, 'Add the goal').click();
  await button(page, 'Saving').press('Enter');
  await button(page, 'Saving').press('Enter');
  await expect.poll(() => !!answer).toBe(true);
  await answer();
  await expect(page.locator('#go-problem')).toBeVisible();
  await expect(button(page, 'Add the goal')).toBeFocused();
  await button(page, 'Add the goal').click();
  await expect(toast(page)).toContainText('Goal added');
  expect(service.sent).toHaveLength(2);
  expect(service.sent[1].body).toEqual(service.sent[0].body);
});

test('a new goal changed after a lost answer takes the first one back', async ({page}) => {
  const service = await setup(page);
  await fillGoal(page);
  service.next = route => route.abort();
  await button(page, 'Add the goal').click();
  await expect(page.locator('#go-problem')).toBeVisible();
  await box(page, 'Number to reach in kg').fill('75');
  await button(page, 'Add the goal').click();
  await expect(toast(page)).toContainText('Goal added');
  const [first, back, second] = service.sent;
  expect(back.call).toBe(`DELETE /api/goals/${first.body.id}`);
  expect(second.body.id).not.toBe(first.body.id);
  expect(second.body.version.target).toBe(75);
});

test('a code of the service stands at its field; one without a field stands above the form', async ({page}) => {
  const service = await setup(page);
  await fillGoal(page);
  service.next = [422, {code: 'end'}];
  await button(page, 'Add the goal').click();
  await expect(errors(page)).toHaveText(['Pick a day after today.']);
  await expect(box(page, 'By')).toBeFocused();
  for (const [status, body, text] of [[409, {code: 'noZone'}, 'TopEnd has no body data or targets of yours.'], [422, {code: 'versionId'}, 'TopEnd did not accept it.'], [422, {code: 'gone'}, 'This goal was removed on another device.']]) {
    service.next = [status, body];
    await button(page, 'Add the goal').click();
    await expect(page.locator('#go-problem')).toContainText(text);
  }
  await expect(box(page, 'Number to reach in kg')).toHaveValue('76');
});

test('Cancel sends nothing and leads back; the next form is empty', async ({page}) => {
  const service = await setup(page);
  await fillGoal(page);
  await button(page, 'Cancel').click();
  await expect(title(page)).toHaveText('Goals');
  await button(page, 'New goal').click();
  await expect(box(page, 'Number to reach in kg')).toHaveValue('');
  expect(service.sent).toEqual([]);
});

// ---------- habits ----------
test('a new habit goes out as its sentence says it (R44, R138)', async ({page}) => {
  const service = await setup(page);
  await form(page, 'New habit');
  await pick(page, 'How it is checked', 'Bedtime');
  await expect(box(page, 'It has to be').locator('option')).toHaveText(['Before', 'After']);
  await box(page, 'Time').fill('23:30');
  await expect(says(page)).toHaveText('Bedtime before 23:30 on 5 days of the week.');
  await pick(page, 'It has to be', 'After');
  await expect(says(page)).toHaveText('Bedtime after 23:30 on 5 days of the week.');
  await pick(page, 'It has to be', 'Before');
  await radio(page, '1').check();
  await expect(says(page)).toHaveText('Bedtime before 23:30 on 1 day of the week.');
  await button(page, 'Add the habit').click();
  await expect(toast(page)).toContainText('Habit addedIt counts from today.');
  expect(service.sent).toEqual([{call: 'POST /api/habits', query: {}, body: {id: expect.stringMatching(UUID), versionId: expect.stringMatching(UUID), version: {measure: 'bedtime', kind: null, how: null, plan: null, text: null, way: 'days', op: 'most', amount: 690, days: 1}}}]);
});

test('a habit ticked by hand needs its words, a weekly total more than 0', async ({page}) => {
  const service = await setup(page);
  await form(page, 'New habit');
  await radio(page, 'Over the week').check();
  await box(page, 'Number in g').fill('0');
  await button(page, 'Add the habit').click();
  await expect(errors(page)).toHaveText(['Enter more than 0.']);
  await pick(page, 'How it is checked', 'I tick it myself');
  await button(page, 'Add the habit').click();
  await expect(errors(page)).toHaveText(['Write what you want to do.']);
  await box(page, 'What you want to do').fill('Read');
  await radio(page, '7').check();
  await expect(says(page)).toHaveText('“Read” on every day of the week.');
  await button(page, 'Add the habit').click();
  await expect(toast(page)).toContainText('Habit added');
  expect(service.sent[0].body.version).toEqual({measure: 'tick', kind: null, how: null, plan: null, text: 'Read', way: 'days', op: null, amount: null, days: 7});
});

test('a change of a habit applies from the Monday that is picked, and starts from the change still to come (R143)', async ({page}) => {
  const service = await setup(page);
  await changeOf(page, 'Protein of at least 120 g');
  await expect(box(page, 'Number in g')).toHaveValue('130');
  await box(page, 'Number in g').fill('140');
  await pick(page, 'From Monday', 'Mon 11 Jan 2027');
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Habit changedIt applies from Mon 11 Jan 2027.');
  expect(service.sent).toEqual([{call: 'POST /api/habits/protein/versions', query: {}, body: {versionId: expect.stringMatching(UUID), version: {text: null, way: 'days', op: 'least', amount: 140, days: 5, from: '2027-01-11'}}}]);
});

test('another Monday alone moves the change still to come; the same Monday sends nothing (R143)', async ({page}) => {
  const service = await setup(page);
  await changeOf(page, 'Protein of at least 120 g');
  await expect(box(page, 'From Monday')).toHaveValue('2027-01-04');
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Nothing changed');
  expect(service.sent).toEqual([]);
  await button(page, 'Change').click();
  await pick(page, 'From Monday', 'Mon 18 Jan 2027');
  service.habit.protein.next.from = '2027-01-18';
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Habit changedIt applies from Mon 18 Jan 2027.');
  expect(service.sent.map(s => s.body.version)).toEqual([{text: null, way: 'days', op: 'least', amount: 130, days: 5, from: '2027-01-18'}]);
  await expect(part(page)).toContainText('From Mon 18 Jan 2027:');
  await button(page, 'Change').click();
  await expect(box(page, 'From Monday')).toHaveValue('2027-01-18');
  await pick(page, 'From Monday', 'Mon 4 Jan 2027');
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Habit changedIt applies from Mon 4 Jan 2027.');
  expect(service.sent[1].body.version.from).toBe('2027-01-04');
});

test('without a change to come, another Monday alone changes nothing (R143)', async ({page}) => {
  const service = await setup(page, s => { s.habit.protein.next = null; });
  await changeOf(page, 'Protein of at least 120 g');
  await pick(page, 'From Monday', 'Mon 18 Jan 2027');
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Nothing changed');
  expect(service.sent).toEqual([]);
});

// ---------- finish, stop, remove ----------
test('goal-end: Finished moves it off the list; a repeat after a lost answer keeps its id (R136)', async ({page}) => {
  const service = await setup(page);
  await openOne(page, 'Body weight');
  await button(page, 'Finish or stop').click();
  service.next = route => route.abort();
  await inSheet(page, 'Finished').click();
  await expect(sheet(page).getByRole('alert')).toContainText('TopEnd can’t reach its server. Try again.');
  service.all.goals = service.all.goals.filter(g => g.id !== 'weight');
  await inSheet(page, 'Finished').click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(title(page)).toHaveText('Goals');
  await expect(title(page)).toBeFocused();
  await expect(toast(page)).toContainText('Finished“Body weight” is under Ended.');
  await expect(part(page).locator('.go-band', {hasText: 'Body weight'})).toHaveCount(0);
  expect(service.sent.map(s => s.call)).toEqual(Array(2).fill('POST /api/goals/weight/end'));
  expect(service.sent[1].body).toEqual({versionId: expect.stringMatching(UUID), reason: 'finished'});
  expect(service.sent[1].body).toEqual(service.sent[0].body);
});

test('a habit is stopped, and one that ended is removed from the tab (R136)', async ({page}) => {
  const service = await setup(page);
  await openOne(page, 'Yoga');
  await button(page, 'Finish or stop').click();
  await inSheet(page, 'Keep going').click();
  await expect(button(page, 'Finish or stop')).toBeFocused();
  await button(page, 'Finish or stop').click();
  await inSheet(page, 'Stopped').click();
  await expect(toast(page)).toContainText('Stopped“Yoga” is under Ended.');
  expect(service.sent[0]).toMatchObject({call: 'POST /api/habits/yoga/end', body: {reason: 'stopped'}});
  const [ended] = service.all.ended.goals;
  await part(page).locator('summary').click();
  await part(page).locator(`[data-act="remove"][data-id="${ended.id}"]`).click();
  await inSheet(page, 'Remove').click();
  await expect(toast(page)).toContainText('is off every screen.');
  expect(service.sent[1]).toMatchObject({call: `DELETE /api/goals/${ended.id}`, query: {versionId: expect.stringMatching(UUID)}});
});

// ---------- numbers and sessions ----------
test('number: an entry goes out with its day; the list removes one (R131)', async ({page}) => {
  const service = await setup(page);
  await openOne(page, 'Bench press');
  await button(page, 'Log a number').click();
  await inSheet(page, 'Save').click();
  await expect(errors(page)).toHaveText(['Enter a number.']);
  await page.getByLabel('Value in kg').fill('87,5');
  await page.getByLabel('Day').fill('2026-12-31');
  await inSheet(page, 'Save').click();
  await expect(errors(page)).toHaveText(['That day is still ahead.']);
  await page.getByLabel('Day').fill('2026-12-28');
  await inSheet(page, 'Save').click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(toast(page)).toContainText('Saved87.5 kg, Mon 28 Dec.');
  await button(page, 'All entries').click();
  await expect(sheet(page).locator('li')).toHaveText([/85 kg.*8 Dec/, /80 kg.*9 Nov/]);
  await inSheet(page, 'Remove the entry of Tue 8 Dec').click();
  await expect(toast(page)).toContainText('Entry removedTue 8 Dec.');
  expect(service.sent.map(s => s.call)).toEqual(Array(2).fill('POST /api/goals/bench/numbers'));
  expect(service.sent[0].body).toMatchObject({date: '2026-12-28', value: 87.5, removed: false});
  expect(service.sent[1].body).toMatchObject({about: 'n-2', date: '2026-12-08', value: null, removed: true});
});

test('session: 1 to 600 minutes, with the sessions of the day named (R141)', async ({page}) => {
  const service = await setup(page);
  await openOne(page, 'Yoga');
  await button(page, 'Add a session').click();
  await page.getByLabel('Day').fill('2026-12-26');
  await expect(page.locator('#min-h')).toHaveText('Sat 26 Dec has a session of 45 min already. This one counts beside it.');
  for (const wrong of ['', '0', '601', 'x']) {
    await page.getByLabel('Minutes').fill(wrong);
    await inSheet(page, 'Add').click();
    await expect(errors(page)).toHaveText(['Enter 1 to 600 minutes.']);
    await expect(page.getByLabel('Minutes')).toBeFocused();
  }
  await page.getByLabel('Minutes').fill('600');
  await inSheet(page, 'Add').click();
  await expect(toast(page)).toContainText('Session added2 of 3 sessions this week, 5 days left.');
  expect(service.sent).toMatchObject([{call: 'POST /api/habits/yoga/sessions', body: {date: '2026-12-26', minutes: 600, removed: false}}]);
});

for (const [name, opener, label, value, save, line] of [['Bench press', 'Log a number', 'Value in kg', '86', 'Save', 'Bench press, 86 kg, today'], ['Yoga', 'Add a session', 'Minutes', '30', 'Add', 'Yoga, 30 min, today']]) {
  test(`without a connection ${opener} keeps the entry, listed until it is sent (R150)`, async ({page}) => {
    const service = await setup(page);
    await openOne(page, name);
    await offline(page);
    await button(page, opener).click();
    await page.getByLabel(label).fill(value);
    await inSheet(page, save).click();
    await expect(toast(page)).toContainText('Kept on this deviceIt counts once it is sent.');
    await expect(part(page).getByRole('region', {name: 'Not sent yet'})).toContainText(line);
    await expect(part(page).getByRole('region', {name: 'Not sent yet'})).toContainText('Made at 13:20');
    expect(service.sent).toEqual([]);
    await page.context().setOffline(false);
    await button(page, `Send ${line}`).click();
    await expect(toast(page)).toContainText('SentIt counts now.');
    expect(service.sent).toHaveLength(1);
    expect(await waiting(page)).toEqual([]);
  });
}

// ---------- the form stays, or goes ----------
test('a lost connection and a reconnect keep the form, its entries and the focus', async ({page}) => {
  await setup(page);
  await fillGoal(page);
  await box(page, 'Number to reach in kg').focus();
  await offline(page);
  await expect(box(page, 'Number to reach in kg')).toHaveValue('76');
  await expect(box(page, 'Number to reach in kg')).toBeFocused();
  await page.context().setOffline(false);
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
  await expect(box(page, 'Number to reach in kg')).toHaveValue('76');
  await expect(box(page, 'By')).toHaveValue('2027-03-01');
});

test('an answer 401 with a form open closes it and leaves nothing typed behind (KTD13)', async ({page}) => {
  const service = await setup(page);
  await form(page, 'New goal');
  await pick(page, 'What to measure', 'A number of my own');
  await box(page, 'Its name').fill('Secret lift');
  await box(page, 'Where it stands now').fill('80');
  await box(page, 'Number to reach').fill('9531');
  await box(page, 'By').fill('2027-03-01');
  service.next = [401, {}];
  await button(page, 'Add the goal').click();
  await expect(page.locator('.s1-in')).toBeVisible();
  for (const word of ['Secret lift', '9531']) expect(await page.content()).not.toContain(word);
  expect(await page.evaluate(() => import('/js/goal-forms.js').then(f => f.isOpen()))).toBe(false);
  await expect(toast(page)).toHaveCount(0);
});

test('a sign-out with a form open, and a 401 with a sheet open, leave nothing typed behind (KTD13)', async ({page}) => {
  const service = await setup(page);
  await form(page, 'New habit');
  await pick(page, 'How it is checked', 'I tick it myself');
  await box(page, 'What you want to do').fill('Secret habit');
  await page.locator('.s1-who').filter({visible: true}).click();
  await page.getByRole('button', {name: 'Sign out'}).click();
  await expect(page.locator('.s1-in')).toBeVisible();
  expect(await page.content()).not.toContain('Secret habit');
  expect(await page.evaluate(() => import('/js/goal-forms.js').then(f => f.isOpen()))).toBe(false);
  await openOne(page, 'Body weight');
  await button(page, 'Remove').click();
  service.next = [401, {}];
  await inSheet(page, 'Remove').click();
  await expect(page.locator('.s1-in')).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
});

test('nothing typed is offered again by the browser', async ({page}) => {
  await setup(page);
  await form(page, 'New goal');
  await pick(page, 'What to measure', 'A number of my own');
  expect(await part(page).locator('input:not([type="radio"])').evaluateAll(els => els.filter(el => el.autocomplete !== 'off').map(el => el.id))).toEqual([]);
});

// ---------- the owner moves on while a save is under way ----------
const view = page => page.locator('.s1-app');
const tab = (page, name) => page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name, exact: true});
// Presses Add with the answer held back, and leaves for Today.
async function leaveWhileSaving(page, service) {
  let release;
  const held = new Promise(ok => { release = ok; });
  service.next = async route => (await held)(route);
  await fillGoal(page);
  await button(page, 'Add the goal').click();
  await expect.poll(() => service.sent.length).toBe(1);
  await tab(page, 'Today').click();
  await expect(view(page)).toHaveAttribute('data-view', 'today');
  return release;
}

test('a goal saved after the owner moved to another tab does not pull them back', async ({page}) => {
  const service = await setup(page), answer = await leaveWhileSaving(page, service);
  answer(route => json(route, 201, {id: 'x', versionId: 'v'}));
  await expect(toast(page)).toContainText('Goal added');
  await expect(view(page)).toHaveAttribute('data-view', 'today');
  await tab(page, 'Goals').click();
  await expect(title(page)).toHaveText('Goals');
});

for (const [what, reply, message, shown] of [
  ['a lost answer', route => route.abort(), 'TopEnd can’t reach its server. The goal was not saved.', page => expect(page.locator('#go-problem')).toContainText('Your entries stay here.')],
  ['a refusal', route => json(route, 422, {code: 'end'}), 'The goal was not accepted.', page => expect(errors(page)).toHaveText(['Pick a day after today.'])],
]) {
  test(`${what} after the owner moved to another tab is told, and what was typed is there when they open Goals again`, async ({page}) => {
    const service = await setup(page), answer = await leaveWhileSaving(page, service);
    answer(reply);
    await expect(toast(page)).toContainText(`Not saved${message} What you typed is still there under Goals.`);
    await expect(view(page)).toHaveAttribute('data-view', 'today');
    await tab(page, 'Goals').click();
    await expect(title(page)).toHaveText('New goal');
    await expect(box(page, 'Number to reach in kg')).toHaveValue('76');
    await expect(box(page, 'By')).toHaveValue('2027-03-01');
    await shown(page);
    await button(page, 'Add the goal').click();
    await expect(title(page)).toHaveText('Goals');
    expect(service.sent).toHaveLength(2);
  });
}

test('Goals opened again before the answer shows the form still saving, and its failure there', async ({page}) => {
  const service = await setup(page), answer = await leaveWhileSaving(page, service);
  await tab(page, 'Goals').click();
  await expect(button(page, 'Saving')).toHaveAttribute('aria-disabled', 'true');
  answer(route => route.abort());
  await expect(page.locator('#go-problem')).toBeVisible();
  await expect(box(page, 'Number to reach in kg')).toHaveValue('76');
  await expect(toast(page)).toHaveCount(0);
});

for (const [what, opens] of [
  ['New goal', page => form(page, 'New goal')],
  ['New habit', page => form(page, 'New habit')],
  ['a change of a goal', page => changeOf(page, 'Body weight')],
  ['a change of a habit', page => changeOf(page, 'Protein of at least 120 g')],
]) {
  for (const [way, past] of [['', []], [' by way of Today', ['Today']]]) {
    test(`Goals leads from a form that was never saved to the list${way}: ${what}`, async ({page}) => {
      const service = await setup(page);
      await opens(page);
      await part(page).locator('.go-form input:not([type="radio"])').first().fill('77');
      for (const name of [...past, 'Goals']) {
        await tab(page, name).click();
        await expect(view(page)).toHaveAttribute('data-view', name.toLowerCase());
      }
      await expect(title(page)).toHaveText('Goals');
      await expect(part(page).locator('.go-grid')).toBeVisible();
      expect(await page.evaluate(() => import('/js/goal-forms.js').then(f => f.isOpen()))).toBe(false);
      expect(service.sent).toEqual([]);
    });
  }
}

for (const [name, label, was, first] of [['Body weight', 'Number to reach in kg', '78', '77'], ['Protein of at least 120 g', 'Number in g', '130', '140']]) {
  test(`going back to the old values after a lost answer is sent: ${name}`, async ({page}) => {
    const service = await setup(page);
    await changeOf(page, name);
    await box(page, label).fill(first);
    service.next = route => route.abort();
    await button(page, 'Save the change').click();
    await expect(page.locator('#go-problem')).toBeVisible();
    service.next = [422, {code: 'versionId'}];
    await button(page, 'Save the change').click();
    await expect(page.locator('#go-problem')).toContainText('TopEnd did not accept it.');
    await box(page, label).fill(was);
    await button(page, 'Save the change').click();
    await expect(toast(page)).toContainText('changed');
    await expect(toast(page)).not.toContainText('Nothing changed');
    expect(service.sent.map(s => s.body.version.target ?? s.body.version.amount)).toEqual([+first, +first, +was]);
    expect(service.sent[2].body.versionId).not.toBe(service.sent[0].body.versionId);
  });
}

test('a change to come from a Monday the form does not offer moves to the one it shows (R143)', async ({page}) => {
  const service = await setup(page, s => { s.habit.protein.next.from = '2027-02-15'; });
  await changeOf(page, 'Protein of at least 120 g');
  await expect(box(page, 'From Monday')).toHaveValue('2027-01-04');
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Habit changedIt applies from Mon 4 Jan 2027.');
  expect(service.sent[0].body.version).toMatchObject({amount: 130, from: '2027-01-04'});
});

// ---------- numbers as they are typed ----------
test('in a measure without decimals "1,000" is 1000 in every number field (R131)', async ({page}) => {
  const service = await setup(page, s => { s.start.energy = null; });
  await form(page, 'New goal');
  await pick(page, 'What to measure', 'Energy');
  await radio(page, 'Keep a number').check();
  await box(page, 'Number in kcal a day').fill('2,500');
  await box(page, 'Give or take, in kcal').fill('1,000');
  await box(page, 'Where it stands now, in kcal').fill('2,310');
  await box(page, 'Until').fill('2027-03-01');
  await button(page, 'Add the goal').click();
  await expect(toast(page)).toContainText('Goal added');
  expect(service.sent[0].body.version).toMatchObject({target: 2500, margin: 1000, start: 2310});
  await part(page).locator('.go-band', {hasText: 'Yoga'}).click();
  await button(page, 'Add a session').click();
  await page.getByLabel('Minutes').fill('1,000');
  await inSheet(page, 'Add').click();
  await expect(errors(page)).toHaveText(['Enter 1 to 600 minutes.']);
});

for (const [text, value] of [['10,000', 10000], ['1,250,000', 1250000], ['1,250.5', 1250.5], ['-10,000', -10000], ['7,5', 7.5], ['0,500', 0.5], ['1000,500', 1000.5], ['10,00', 10], ['10.000', 10]]) {
  test(`in a number of the owner’s own "${text}" is ${value} (R131)`, async ({page}) => {
    const service = await setup(page);
    await form(page, 'New goal');
    await pick(page, 'What to measure', 'A number of my own');
    await box(page, 'Its name').fill('Steps');
    await box(page, 'Number to reach').fill(text);
    await box(page, 'Where it stands now').fill('3');
    await box(page, 'By').fill('2027-03-01');
    await button(page, 'Add the goal').click();
    await expect(toast(page)).toContainText('Goal added');
    expect(service.sent[0].body.version.target).toBe(value);
    await part(page).locator('.go-band', {hasText: 'Bench press'}).click();
    await button(page, 'Log a number').click();
    await page.getByLabel('Value in kg').fill(text);
    await inSheet(page, 'Save').click();
    await expect(toast(page)).toContainText('Saved');
    expect(service.sent[1].body.value).toBe(value);
  });
}

test('a number that can be negative has a keyboard with a minus key (R131)', async ({page}) => {
  await setup(page);
  await form(page, 'New goal');
  await expect(box(page, 'Number to reach in kg')).toHaveAttribute('inputmode', 'decimal');
  for (const measure of ['Energy over or under the target', 'A number of my own']) {
    await pick(page, 'What to measure', measure);
    await expect(part(page).locator('#target')).toHaveAttribute('inputmode', 'text');
  }
  await expect(part(page).locator('#start')).toHaveAttribute('inputmode', 'text');
  await button(page, 'Cancel').click();
  await part(page).locator('.go-band', {hasText: 'Bench press'}).click();
  await button(page, 'Log a number').click();
  await expect(page.getByLabel('Value in kg')).toHaveAttribute('inputmode', 'text');
});

test('the deadline of a goal that stands on its target can move alone (R135)', async ({page}) => {
  const service = await setup(page, s => { Object.assign(s.goal.bench.goal.result, {status: 'early', now: s.goal.bench.goal.target}); });
  await changeOf(page, 'Bench press');
  await box(page, 'By').fill('2027-05-01');
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Goal changed');
  expect(service.sent[0].body.version).toMatchObject({start: 95, target: 95, end: '2027-05-01'});
});
