import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

// The device stands in another zone than the profile, so a day or a time read in the device's zone shows.
test.use({serviceWorkers: 'block', timezoneId: 'Pacific/Auckland'});

const read = name => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const PLANS = read('plans'), RULES = read('plan-rules').rules.rules, GARMIN = read('garmin').connected;
const NOW = '2027-01-07T06:20:00Z';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
const copy = x => structuredClone(x);
const WINDOW = {id: 'r4', words: 'No session between 21:00 and 07:00, on Monday to Friday'};
const LATE = name => `This breaks your rule “${WINDOW.words}”. ${name} on Thursday 14 January is at 21:30, for 55 minutes.`;
const KEEPS = 'Keeps every rule the app checks.';

// A fake service over the answers of the real one (OverviewFixtureTest). Its check knows one rule: no session from 21:00 on.
// `next` answers the next write of a version in its place: [status, body, state after it], or a function of the route.
async function setup(page, state, {now = NOW} = {}) {
  const service = {state: copy(PLANS[state]), next: null, check: null, sent: [], checks: []};
  await page.clock.setFixedTime(new Date(now));
  await page.route('**/api/**', route => json(route, 404, {}));
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: 'Europe/Berlin'}));
  await page.route('**/api/data/erases', route => json(route, 200, []));
  await page.route('**/api/wearable/garmin', route => json(route, 200, GARMIN));
  await page.route('**/api/wearable/days?*', route => {
    const q = new URL(route.request().url()).searchParams, days = [];
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += 86400000) days.push({date: new Date(at).toISOString().slice(0, 10), savedAt: null, complete: false, night: null, napMin: null, hrv: null, bodyBattery: null, restingHeartRate: null, activities: []});
    return json(route, 200, days);
  });
  await page.route('**/api/planning', route => json(route, 200, service.state));
  await page.route('**/api/planning/rules', route => json(route, 200, {rules: RULES}));
  await page.route('**/api/planning/check', route => {
    const {days} = route.request().postDataJSON();
    service.checks.push(days);
    if (service.check) return service.check(route);
    const late = days.flatMap(d => d.sessions.map(s => ({...s, date: d.date}))).find(s => s.start >= '21:00');
    const day = late && new Intl.DateTimeFormat('en-GB', {weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC'}).format(new Date(late.date)).replace(',', '');
    return json(route, 200, {broken: late ? [{...WINDOW, why: `${late.kind} on ${day} is at ${late.start}, for ${late.minutes} minutes.`}] : []});
  });
  await page.route('**/api/planning/plans/*/versions', route => {
    const {next} = service, body = route.request().postDataJSON();
    service.next = null;
    service.sent.push({plan: new URL(route.request().url()).pathname.split('/').at(-2), body});
    if (typeof next === 'function') return next(route);
    if (next?.[2]) service.state = copy(next[2]);
    return next ? json(route, next[0], next[1]) : json(route, 500, {});
  });
  return service;
}
// The plan that waits after an edit: the day's sessions as they were sent, by the owner.
function edited(from, sent) {
  const state = copy(from), {week} = state.waiting, day = week.days.find(d => d.date === sent.days[0].date), had = day.sessions.map(s => JSON.stringify([s.start, s.kind, s.minutes]));
  day.sessions = sent.days[0].sessions.map(s => ({...s, stays: false, byOwner: had.includes(JSON.stringify([s.start, s.kind, s.minutes])) ? null : {at: NOW, added: day.sessions.length < sent.days[0].sessions.length}}));
  Object.assign(week.about, {versionId: sent.id, touched: true});
  return state;
}
const takesEdit = service => { service.next = route => { service.state = edited(service.state, route.request().postDataJSON()); return json(route, 201, {}); }; };

const block = page => page.locator('#sl-part .pl-sec');
const one = page => page.locator('#wk-part');
const title = page => page.locator('#s1-h');
const live = page => page.locator('#live');
const toast = page => page.locator('.te-toast');
const sheet = page => page.getByRole('dialog');
const rules = page => sheet(page).locator('#ses-rules');
const button = (at, name) => at.getByRole('button', {name, exact: true});
const day = (at, name) => at.locator('.pl-day').filter({has: at.page().getByRole('heading', {name})});
const tab = (page, name) => page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name, exact: true});
const again = page => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', {bubbles: true})));

async function open(page) {
  await page.goto('/');
  await tab(page, 'Body').click();
  await expect(title(page)).toHaveText('Body');
  await expect(block(page).locator('[aria-busy]')).toHaveCount(0);
}
async function openEdit(page) {
  await open(page);
  await button(block(page), 'Open the plan').click();
  await button(one(page), 'Edit').click();
}
async function openChange(page) {
  await open(page);
  await button(block(page), 'Change the plan').click();
  await expect(title(page)).toHaveText('Change the week plan');
}
const INTERVALS = 'Change Intervals, Thursday 14 January at 18:00', TODAYS = 'Change Intervals, Thursday 7 January at 18:00';
async function openForm(page, name = INTERVALS) {
  await button(one(page), name).click();
  await expect(rules(page)).not.toContainText('Checking');
}
const fill = async (page, {kind, start, minutes, aim}) => {
  if (kind !== undefined) await sheet(page).getByLabel('Kind').fill(kind);
  if (start !== undefined) await sheet(page).getByLabel('Start').fill(start);
  if (minutes !== undefined) await sheet(page).getByLabel('Minutes').fill(minutes);
  if (aim !== undefined) await sheet(page).getByLabel('For', {exact: true}).selectOption({label: aim});
};
const send = (page, name = 'Change') => sheet(page).locator('#ses-save').filter({hasText: name}).click();

// ---------- every drawn state ----------
const STATES = {
  edit: {state: 'proposal', act: async page => {
    await openEdit(page);
    await expect(button(one(page), 'Done editing')).toBeFocused();
    await expect(one(page).getByRole('button', {name: /^Change /})).toHaveCount(5);
    await expect(one(page).getByRole('button', {name: /^Remove /})).toHaveCount(5);
    await expect(one(page).getByRole('button', {name: /^Add a session on /})).toHaveCount(7);
    await button(one(page), 'Done editing').click();
    await expect(one(page).getByRole('button', {name: /^(Change|Remove|Add) /})).toHaveCount(0);
    await button(one(page), 'Edit').click();
  }},
  'edit-week': {state: 'week', act: async page => {
    await openChange(page);
    await expect(title(page)).toBeFocused();
    await expect(one(page).locator('.top')).toHaveText('BodyChange the week planThursday 7 January to Sunday 10 JanuaryYour change is not confirmed yetYou can change Thursday to Sunday; Monday to Wednesday stay.');
    await expect(one(page).locator('.pl-act')).toHaveText('Change the plan?The food targets of these days follow the plan once you confirm it.Confirm the changeDiscard the change');
    await expect(one(page).getByRole('region', {name: 'How it was made'})).toHaveCount(0);
  }},
  'edit-open': {state: 'week', act: async page => {
    await openChange(page);
    await button(one(page), 'Body').click();
    await expect(block(page).locator('.s1-note')).toHaveText('Your change to this week is not confirmed yetYour confirmed plan counts until you confirm the change.Open the change');
  }},
  'edit-form': {state: 'proposal', act: async page => {
    await openEdit(page);
    await openForm(page);
    await expect(sheet(page)).toHaveAccessibleName('Change the session');
    await expect(sheet(page).getByLabel('Kind')).toHaveValue('Intervals');
    await expect(sheet(page).getByLabel('Start')).toHaveValue('18:00');
    await expect(sheet(page).getByLabel('Minutes')).toHaveValue('55');
    await expect(sheet(page).getByRole('radio', {name: 'Hard'})).toBeChecked();
    await expect(sheet(page).locator('#ses-aim option')).toHaveText(['Goal: Bench press 80 kg', 'Goal: Run 10 km in 50 minutes', 'Goal: Body weight 78 kg', 'Habit: Train on 4 days of the week']);
    await expect(sheet(page).locator('#ses-aim')).toHaveValue('goal run');
    await expect(rules(page)).toHaveText(KEEPS);
  }},
  'edit-add': {state: 'proposal', act: async page => {
    await openEdit(page);
    await button(one(page), 'Add a session on Friday 15 January').click();
    await expect(sheet(page)).toHaveAccessibleName('Add a session');
    await expect(rules(page)).toHaveText('The app checks your rules once kind, start and minutes are filled in.');
    await expect(sheet(page).getByRole('radio', {name: 'Easy'})).toBeChecked();
  }},
  'edit-errors': {state: 'proposal', act: async page => {
    await openEdit(page);
    await openForm(page);
    await fill(page, {kind: '', minutes: '0'});
    await send(page);
    await expect(sheet(page).getByRole('alert')).toHaveText(['Name the kind of training.', 'From 5 to 600.']);
    await expect(sheet(page).getByLabel('Kind')).toBeFocused();
    await expect(sheet(page).getByLabel('Kind')).toHaveAccessibleDescription(/Name the kind of training\.$/);
  }},
  'edit-form-breaks': {state: 'proposal', act: async page => {
    await openEdit(page);
    await openForm(page);
    await fill(page, {start: '21:30'});
    await expect(rules(page)).toHaveText(LATE('This session'));
  }},
  'edit-breaks': {state: 'proposal', act: async (page, service) => {
    await openEdit(page);
    await openForm(page);
    await fill(page, {start: '21:30'});
    service.next = [201, {}, PLANS['edit-breaks']];
    await send(page);
    await expect(sheet(page)).toHaveCount(0);
    await expect(one(page).locator('.pl-act')).toHaveText(`A rule is broken${LATE('Intervals')}You can confirm anyway. The plan then keeps which rule was overridden, and when.The food targets of these days follow the plan once you confirm it.Confirm anywayDone editingReject`);
    await expect(one(page).getByRole('region', {name: 'Rules'}).locator('.is-no')).toContainText('Broken: Intervals on Thursday 14 January is at 21:30');
    const changed = day(one(page), /^Thursday/);
    await expect(changed).toContainText('Changed by you today at 07:20');
    await expect(changed).not.toContainText('You have trained on most Thursdays');
  }},
};
for (const width of [375, 1440]) {
  for (const [name, {state, act}] of Object.entries(STATES)) {
    test(`${name} at ${width}: as drawn, WCAG 2.2 AA in both palettes, under the production header`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await page.emulateMedia({reducedMotion: 'reduce'});
      const violated = await withPolicy(page), service = await setup(page, state);
      await act(page, service);
      for (const colorScheme of ['dark', 'light']) {
        await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
        const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
        expect(result.violations.map(v => `${colorScheme} ${v.id}: ${v.nodes.map(x => x.target.join(' ')).join(', ')}`)).toEqual([]);
      }
      expect(await page.locator('.s1-main').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
      for (const height of await page.locator('.nu-part button, dialog button, dialog .te-seg label, dialog .te-input').evaluateAll(all => all.filter(el => el.getClientRects().length).map(el => el.getBoundingClientRect().height))) expect(height).toBeGreaterThanOrEqual(44);
      expect(await violated()).toEqual([]);
    });
  }
}

// ---------- the fields ----------
for (const [what, name, typed, field, says] of [
  ['a kind of 41 characters', INTERVALS, {kind: 'x'.repeat(41)}, 'Kind', 'At most 40 characters.'],
  ['4 minutes', INTERVALS, {minutes: '4'}, 'Minutes', 'From 5 to 600.'],
  ['601 minutes', INTERVALS, {start: '06:00', minutes: '601'}, 'Minutes', 'From 5 to 600.'],
  ['a length that is no whole number', INTERVALS, {minutes: '5.5'}, 'Minutes', 'From 5 to 600.'],
  ['an end after midnight', INTERVALS, {start: '23:30', minutes: '31'}, 'Minutes', 'It has to end by midnight.'],
  ['no start', INTERVALS, {start: ''}, 'Start', 'Set a start.'],
]) {
  test(`${what} is refused beside the field and nothing is sent (R161)`, async ({page}) => {
    const service = await setup(page, 'proposal');
    await openEdit(page);
    await openForm(page, name);
    await sheet(page).getByLabel('Kind').evaluate(el => el.removeAttribute('maxlength'));
    await fill(page, typed);
    await send(page);
    await expect(sheet(page).getByRole('alert')).toHaveText(says);
    await expect(sheet(page).getByLabel(field)).toBeFocused();
    await expect(sheet(page).getByLabel(field)).toHaveAttribute('aria-invalid', 'true');
    expect(service.sent).toEqual([]);
  });
}

test('5 and 600 minutes, 40 characters and an end at midnight are taken (R161)', async ({page}) => {
  const service = await setup(page, 'week');
  await openChange(page);
  for (const typed of [{minutes: '5'}, {start: '14:00', minutes: '600', kind: 'x'.repeat(40)}]) {
    await one(page).getByRole('button', {name: /^Change .*Thursday 7 January/}).click();
    await fill(page, typed);
    await send(page);
    await expect(sheet(page)).toHaveCount(0);
  }
  await expect(day(one(page), /^Thursday/)).toContainText('600 min');
  expect(service.sent).toEqual([]);
});

test('a start before now is refused today, when it is new or changed, by the clock of the profile (R174)', async ({page}) => {
  await setup(page, 'week');
  await openChange(page);
  await openForm(page, TODAYS);
  await fill(page, {start: '07:19'});
  await send(page);
  await expect(sheet(page).getByRole('alert')).toHaveText('It is 07:20 already. Choose a later start.');
  await fill(page, {start: '07:20'});
  await send(page);
  await expect(sheet(page)).toHaveCount(0);
  await button(one(page), 'Add a session on Thursday 7 January').click();
  await fill(page, {kind: 'Walk', start: '06:00', minutes: '20'});
  await send(page, 'Add');
  await expect(sheet(page).getByRole('alert')).toHaveText('It is 07:20 already. Choose a later start.');
  await button(sheet(page), 'Cancel').click();
  await button(one(page), 'Add a session on Friday 8 January').click();
  await fill(page, {kind: 'Walk', start: '06:00', minutes: '20'});
  await send(page, 'Add');
  await expect(day(one(page), /^Friday/)).toContainText('Easy06:00Walk20 min · Easy · for Bench press 80 kgAdded by you today at 07:20');
});

test('a session of a goal that is gone asks for another one (R161, R186)', async ({page}) => {
  const service = await setup(page, 'proposal');
  service.state.aims = service.state.aims.filter(a => a.aim.id !== 'run');
  await openEdit(page);
  await openForm(page);
  await expect(sheet(page).locator('#ses-aim option').first()).toHaveText('Choose a goal or a habit');
  await send(page);
  await expect(sheet(page).getByRole('alert')).toHaveText('Choose what it is for.');
  await fill(page, {aim: 'Habit: Train on 4 days of the week'});
  takesEdit(service);
  await send(page);
  await expect(day(one(page), /^Thursday/)).toContainText('for Train on 4 days of the week');
  expect(service.sent[0].body.days[0].sessions[0].aim).toEqual({kind: 'habit', id: 'train'});
});

test('the check follows what is typed, with the days around it, and a late answer says nothing (KTD3)', async ({page}) => {
  const service = await setup(page, 'proposal');
  await openEdit(page);
  await openForm(page);
  expect(service.checks.at(-1)).toHaveLength(7);
  let answer;
  service.check = route => new Promise(ok => { answer = () => ok(json(route, 200, {broken: []})); });
  await fill(page, {start: '20:00'});
  await expect.poll(() => !!answer).toBe(true);
  service.check = null;
  await fill(page, {start: '21:30'});
  await expect(rules(page)).toContainText('This breaks your rule');
  answer();
  await page.waitForTimeout(100);
  await expect(rules(page)).toContainText('This breaks your rule');
  service.check = route => route.abort();
  await fill(page, {start: '19:00'});
  await expect(rules(page)).toHaveText('Your rules could not be checked now. They are checked when you confirm.');
});

// ---------- a plan that waits ----------
test('AE24: a session moved to 21:30 names the rule, can be confirmed, and the saved plan says which rule was overridden and when (R52, R83)', async ({page}) => {
  const service = await setup(page, 'proposal');
  await openEdit(page);
  await openForm(page);
  await fill(page, {start: '21:30'});
  takesEdit(service);
  await send(page);
  await expect(live(page)).toHaveText(`Changed. This breaks your rule ${WINDOW.words}.`);
  await expect(button(one(page), 'Change Intervals, Thursday 14 January at 21:30')).toBeFocused();
  expect(service.sent[0]).toEqual({plan: 'proposal', body: {id: expect.any(String), after: 'proposal-1', seen: null, action: 'edit', broken: [], days: [{date: '2027-01-14', sessions: [{start: '21:30', kind: 'Intervals', minutes: 55, effort: 'hard', reason: null, aim: {kind: 'goal', id: 'run'}}]}]}});
  const saved = copy(PLANS['week-next']);
  saved.confirmed[1].about.overridden = [{id: 'r4', at: NOW}];
  service.next = [201, {}, saved];
  await button(one(page), 'Confirm anyway').click();
  await expect(toast(page)).toContainText('ConfirmedThe plan keeps that you overrode a rule.');
  expect(service.sent[1].body).toMatchObject({action: 'confirm', after: service.sent[0].body.id, broken: ['r4']});
  await block(page).getByRole('button', {name: /^Next week/}).click();
  await expect(one(page).locator('.is-no')).toHaveText(`!${WINDOW.words}Overridden by you on Thu 7 Jan at 07:20`);
});

test('a session is added and one removed; each is saved with the plan that waits (R174)', async ({page}) => {
  const service = await setup(page, 'proposal');
  await openEdit(page);
  await button(one(page), 'Add a session on Saturday 16 January').click();
  await fill(page, {kind: 'Swim', start: '12:00', minutes: '30', aim: 'Habit: Train on 4 days of the week'});
  await expect(rules(page)).toHaveText(KEEPS);
  takesEdit(service);
  await send(page, 'Add');
  const saturday = day(one(page), /^Saturday/);
  await expect(saturday.locator('.pl-ses time')).toHaveText(['09:30', '12:00', '17:00']);
  await expect(saturday).toContainText('Added by you today at 07:20');
  await expect(saturday.getByRole('button', {name: /^Add/})).toHaveCount(0);
  expect(service.sent[0].body.days[0].sessions.map(s => s.reason)).toEqual(['Ten minutes longer than the last one. Friday and Sunday are free.', null, 'Short and easy, at home.']);
  takesEdit(service);
  await button(one(page), 'Remove Swim, Saturday 16 January at 12:00').click();
  await expect(toast(page)).toContainText('RemovedSwim, Saturday 16 January. Nothing is saved until you confirm.');
  await expect(saturday.getByRole('button', {name: /^Add/})).toBeFocused();
  await expect(saturday.locator('.pl-ses')).toHaveCount(2);
  await expect(button(one(page), 'Confirm')).toBeEnabled();
});

test('an edit without an answer keeps the form, and sent again it is the same one (R187)', async ({page}) => {
  const service = await setup(page, 'proposal');
  await openEdit(page);
  await openForm(page);
  await fill(page, {start: '19:00'});
  service.next = route => route.abort();
  await send(page);
  await expect(sheet(page).getByRole('alert')).toHaveText('Your change was not savedTopEnd can’t reach its server, and plans need a connection. Your entries stay here.');
  await expect(sheet(page).getByLabel('Start')).toHaveValue('19:00');
  takesEdit(service);
  await send(page);
  await expect(sheet(page)).toHaveCount(0);
  expect(service.sent[1]).toEqual(service.sent[0]);
});

test('an edit whose answer was lost and that was saved is followed by the next one, and is no other device (R178)', async ({page}) => {
  const service = await setup(page, 'proposal');
  await openEdit(page);
  await openForm(page);
  await fill(page, {start: '19:00'});
  service.next = route => { service.state = edited(service.state, route.request().postDataJSON()); return route.abort(); };
  await send(page);
  await expect(sheet(page).getByRole('alert')).toBeVisible();
  await fill(page, {start: '20:00'});
  takesEdit(service);
  await send(page);
  await expect(sheet(page)).toHaveCount(0);
  expect(service.sent[1].body.after).toBe(service.sent[0].body.id);
  await expect(day(one(page), /^Thursday/)).toContainText('20:00');
});

test('a plan changed on another device is shown, and no edit is saved over it (R178)', async ({page}) => {
  const service = await setup(page, 'proposal-replaces');
  await openEdit(page);
  await one(page).getByRole('button', {name: /^Change Long run/}).click();
  await fill(page, {minutes: '70'});
  service.next = [409, {code: 'changed', at: '2027-01-07T06:12:00Z'}, PLANS.clash];
  await send(page);
  await expect(sheet(page)).toHaveCount(0);
  await expect(block(page).locator('.s1-note')).toHaveText('Your week plan was changed on another deviceThat was today at 07:12. Your change was not saved, and the present one is shown here.');
  await expect(block(page)).not.toContainText('70 min');
});

test('a session that stays since it started before the plan was asked for has no control (R175)', async ({page}) => {
  await setup(page, 'proposal-planned');
  await openEdit(page);
  const today = day(one(page), /^Thursday/);
  await expect(today).toContainText('it stays.');
  await expect(today.getByRole('button')).toHaveText(['Add a session']);
});

test('a changed plan that is opened is checked again, so its broken rule is named (R83)', async ({page}) => {
  await setup(page, 'edit-breaks');
  await open(page);
  await button(block(page), 'Open the plan').click();
  await expect(one(page).locator('.pl-act')).toContainText(LATE('Intervals'));
  await expect(button(one(page), 'Confirm anyway')).toBeVisible();
});

// ---------- a confirmed plan ----------
test('a change counts once it is confirmed: a new version with the days from today on (R52, R174)', async ({page}) => {
  const service = await setup(page, 'week');
  await openChange(page);
  await openForm(page, TODAYS);
  await fill(page, {start: '21:30'});
  await send(page);
  await expect(live(page)).toHaveText(`Changed. This breaks your rule ${WINDOW.words}.`);
  const today = day(one(page), /^Thursday/);
  await expect(today).toContainText('Changed by you today at 07:20');
  await expect(today).not.toContainText('Two days after');
  expect(service.sent).toEqual([]);
  await button(one(page), 'Body').click();
  await expect(day(block(page), /^Thursday/)).toContainText('18:00');
  await button(block(page), 'Open the change').click();
  await expect(today).toContainText('21:30');
  service.next = [201, {}, PLANS['week-over']];
  await button(one(page), 'Confirm anyway').click();
  await expect(toast(page)).toContainText('The plan keeps that you overrode a rule.');
  await expect(block(page).locator('.s1-note')).toHaveCount(0);
  await expect(block(page).locator('.is-no').last()).toContainText('Overridden by you on Wed 6 Jan at 19:40');
  const {plan, body} = service.sent[0];
  expect(plan).toBe('week');
  expect(body).toMatchObject({after: PLANS.week.confirmed[0].about.versionId, seen: 'week-2', action: 'change', broken: ['r4']});
  expect(body.days.map(d => d.date)).toEqual(['2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10']);
  expect(body.days[0].sessions).toEqual([{start: '21:30', kind: 'Intervals', minutes: 60, effort: 'hard', reason: null, aim: {kind: 'goal', id: 'run'}}]);
});

test('a session that started already today can be changed and removed in a confirmed plan (R174)', async ({page}) => {
  await setup(page, 'week', {now: '2027-01-07T18:00:00Z'});
  await openChange(page);
  await openForm(page, TODAYS);
  await fill(page, {minutes: '45'});
  await send(page);
  await expect(sheet(page)).toHaveCount(0);
  await expect(day(one(page), /^Thursday/)).toContainText('45 min');
  await button(one(page), 'Remove Intervals, Thursday 7 January at 18:00').click();
  await expect(day(one(page), /^Thursday/)).toContainText('Rest');
  await expect(day(one(page), /^Thursday/).locator('.pl-ses')).toHaveCount(0);
});

test('a rule that was not named is named by the service, and the change stays (R83)', async ({page}) => {
  const service = await setup(page, 'week');
  await openChange(page);
  service.check = route => route.abort();
  await button(one(page), 'Remove Intervals, Thursday 7 January at 18:00').click();
  await expect(live(page)).toContainText('Your rules could not be checked now.');
  service.next = [422, {code: 'broken', broken: [{...WINDOW, why: 'Why.'}]}];
  await button(one(page), 'Confirm the change').click();
  await expect(one(page).locator('.pl-act')).toContainText('A rule is broken');
  service.next = [201, {}, PLANS['week-over']];
  await button(one(page), 'Confirm anyway').click();
  await expect(title(page)).toHaveText('Body');
  expect(service.sent[1].body.broken).toEqual(['r4']);
});

test('Discard leaves the confirmed plan, and a change that changes nothing saves nothing (R52)', async ({page}) => {
  const service = await setup(page, 'week');
  await openChange(page);
  await button(one(page), 'Remove Intervals, Thursday 7 January at 18:00').click();
  await button(one(page), 'Discard the change').click();
  await expect(toast(page)).toContainText('DiscardedYour confirmed plan stays as it was.');
  await expect(day(block(page), /^Thursday/)).toContainText('Intervals');
  await expect(block(page).locator('.s1-note')).toHaveCount(0);
  await button(block(page), 'Change the plan').click();
  await button(one(page), 'Confirm the change').click();
  await expect(toast(page)).toContainText('Nothing changed');
  expect(service.sent).toEqual([]);
});

test('a confirmed plan changed on another device: the change is not saved over it, at the confirm and when the app comes back (R178)', async ({page}) => {
  const service = await setup(page, 'week');
  await openChange(page);
  await button(one(page), 'Remove Intervals, Thursday 7 January at 18:00').click();
  await expect(toast(page)).toContainText('Removed');
  service.next = [409, {code: 'changed', at: '2027-01-07T06:12:00Z'}, PLANS.clash];
  await button(one(page), 'Confirm the change').click();
  const says = 'Your week plan was changed on another deviceThat was today at 07:12. Your change was not confirmed, and the present one is shown here.';
  await expect(block(page).locator('.s1-note')).toHaveText(says);
  service.state = copy(PLANS.week);
  await again(page);
  await expect(day(block(page), /^Thursday/)).toContainText('Intervals');
  await button(block(page), 'Change the plan').click();
  await openForm(page, TODAYS);
  service.state = copy(PLANS.clash);
  await again(page);
  await expect(sheet(page)).toHaveCount(0);
  await expect(title(page)).toHaveText('Body');
  await expect(block(page).locator('.s1-note')).toHaveText(says.replace('That was today at 07:12. ', ''));
  expect(service.sent).toHaveLength(1);
});

test('a confirm whose answer was lost: sent again it is the same one; saved already, it is no other device (R178, R187)', async ({page}) => {
  const service = await setup(page, 'week');
  await openChange(page);
  await button(one(page), 'Remove Intervals, Thursday 7 January at 18:00').click();
  await expect(toast(page)).toContainText('Removed');
  service.next = route => route.abort();
  await button(one(page), 'Confirm the change').click();
  await expect(toast(page).last()).toContainText('Your change is still here.');
  service.next = route => route.abort();
  await button(one(page), 'Confirm the change').click();
  await expect.poll(() => service.sent.length).toBe(2);
  expect(service.sent[1]).toEqual(service.sent[0]);
  const saved = copy(PLANS.week), {id} = service.sent[0].body;
  Object.assign(saved.confirmed[0].about, {versionId: id, seen: id});
  Object.assign(saved.days[3], {type: 'rest', sessions: []});
  service.state = saved;
  await expect(button(one(page), 'Confirm the change')).toBeEnabled();
  await button(one(page), 'Confirm the change').click();
  await expect(title(page)).toHaveText('Body');
  await expect(block(page).locator('.s1-note')).toHaveCount(0);
  await expect(toast(page).last()).toContainText('Confirmed');
  expect(service.sent).toHaveLength(2);
});

test('a change is not kept on the device and goes with an erase (R187)', async ({page}) => {
  await setup(page, 'week');
  await openChange(page);
  await openForm(page, TODAYS);
  await fill(page, {kind: 'Tempo run'});
  await send(page);
  await expect(one(page)).toContainText('Tempo run');
  expect(await page.evaluate(() => JSON.stringify({...localStorage, ...sessionStorage}))).not.toContain('Tempo');
  await page.evaluate(async () => (await import('/js/week.js')).forget());
  await button(one(page), 'Body').click();
  await expect(day(block(page), /^Thursday/)).toContainText('Intervals');
  await expect(block(page).locator('.s1-note')).toHaveCount(0);
});

test('markup in a kind is shown as text', async ({page}) => {
  const service = await setup(page, 'week'), kind = '<img src=x onerror=alert(1)>"';
  service.state.days[3].sessions[0].kind = kind;
  await openChange(page);
  await one(page).getByRole('button', {name: /^Change .*Thursday 7 January/}).click();
  await expect(sheet(page).getByLabel('Kind')).toHaveValue(kind);
  await expect(page.locator('#wk-part img, dialog img')).toHaveCount(0);
});
