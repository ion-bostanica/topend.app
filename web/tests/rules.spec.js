import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

test.use({serviceWorkers: 'block', timezoneId: 'Pacific/Auckland'});

const FIXTURE = JSON.parse(fs.readFileSync(new URL('./fixtures/plan-rules.json', import.meta.url), 'utf8'));
const {'week-none': PLANS} = JSON.parse(fs.readFileSync(new URL('./fixtures/plans.json', import.meta.url), 'utf8'));
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const WINDOW = 'No session between 21:00 and 07:00, on Monday to Friday', TEXT = 'Long runs on Saturday when the weather allows';
const OVER = 'A window over midnight belongs to the day it starts on.';
const NO_CONNECTION = 'Plans need a connection. Nothing of a plan is kept on this device.';
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});

// A fake service over the contract's answers. `next` answers the next write: [status, body], or a function of the route. `list` takes the reads over.
async function setup(page, change = () => {}) {
  const service = {rules: structuredClone(FIXTURE.rules.rules), next: null, list: null, sent: [], reads: 0};
  change(service);
  await page.route('**/api/**', route => json(route, 404, {}));
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: 'Europe/Berlin'}));
  await page.route('**/api/data/erases', route => json(route, 200, []));
  await page.route('**/api/planning', route => json(route, 200, PLANS));
  await page.route(/\/api\/planning\/rules(\/|$|\?)/, route => {
    const url = new URL(route.request().url()), method = route.request().method(), {next} = service;
    if (method === 'GET') { service.reads++; return service.list ? service.list(route) : json(route, 200, {rules: service.rules}); }
    service.next = null;
    service.sent.push({call: `${method} ${url.pathname.replace('/api/planning/rules', '')}`, body: route.request().postDataJSON(), query: Object.fromEntries(url.searchParams)});
    if (next) return typeof next === 'function' ? next(route) : json(route, ...next);
    return method === 'POST' ? json(route, 201, {id: 'x', versionId: 'y'}) : route.fulfill({status: 204});
  });
  return service;
}

const part = page => page.locator('#ru-part');
const title = page => page.locator('#s1-h');
const live = page => page.locator('#live');
const toast = page => page.locator('.te-toast');
const sheet = page => page.getByRole('dialog');
const button = (page, name) => part(page).getByRole('button', {name, exact: true});
const inSheet = (page, name) => sheet(page).getByRole('button', {name, exact: true});
const field = (page, name) => sheet(page).getByLabel(name, {exact: true});
const group = (page, name) => part(page).getByRole('region', {name, exact: true});
const tab = (page, name) => page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name, exact: true});
const without = type => service => { service.rules = service.rules.filter(r => r.type !== type); };
const never = () => new Promise(() => {});

async function toRules(page) {
  await page.goto('/');
  await tab(page, 'Body').click();
  await page.getByRole('button', {name: 'Plan rules', exact: true}).click();
  await expect(title(page)).toHaveText('Plan rules');
}
async function open(page) {
  await toRules(page);
  await expect(part(page).locator('[aria-busy]')).toHaveCount(0);
}
async function newRule(page, name) {
  await open(page);
  await button(page, 'New rule').click();
  await sheet(page).getByRole('button', {name}).click();
}
const newMost = page => newRule(page, /^Most sessions/), newRest = page => newRule(page, /^Rest days/), newWindow = page => newRule(page, /^No session/), newText = page => newRule(page, /^Guidance/);
async function change(page, words = WINDOW) {
  await open(page);
  await button(page, `Change: ${words}`).click();
  await expect(sheet(page)).toHaveAccessibleName('Change the rule');
}
const add = page => inSheet(page, 'Add the rule').click();
async function refused(page, el, words) {
  await expect(el).toBeFocused();
  await expect(el).toHaveAttribute('aria-invalid', 'true');
  await expect(el).toHaveAccessibleDescription(new RegExp(`${words.replace(/[.?]/g, '\\$&')}$`));
}

// ---------- every drawn state ----------
const STATES = {
  rules: {act: async page => {
    await open(page);
    await expect(title(page)).toBeFocused();
    await expect(group(page, 'Checked by the app').locator('li')).toHaveText([/^1No two hard days in a row/, /^2Rest days: at least 2 a week, and always Sunday/, /^4At most 5 sessions a week/, /^5No session between 21:00 and 07:00, on Monday to Friday/]);
    await expect(group(page, 'Guidance for the AI, not checked').locator('li')).toHaveText([/^3Long runs on Saturday/, /^6Keep Wednesday short/]);
    await expect(part(page)).toContainText('A changed rule changes no saved plan.');
    await expect(tab(page, 'Body')).toHaveAttribute('aria-current', 'page');
  }},
  'rules-none': {change: s => { s.rules = []; }, act: async page => {
    await open(page);
    await expect(part(page)).toContainText('No rules yet. The app checks nothing in a plan until you add one.');
    await expect(button(page, 'Change the order')).toHaveCount(0);
  }},
  'rules-noguide': {change: without('text'), act: async page => { await open(page); await expect(group(page, 'Guidance for the AI, not checked')).toContainText('None.'); }},
  'rules-nocheck': {change: s => { s.rules = s.rules.filter(r => r.type === 'text'); }, act: async page => { await open(page); await expect(group(page, 'Checked by the app')).toContainText('None. The app checks nothing in a plan.'); }},
  'rules-order': {act: async page => {
    await open(page);
    await button(page, 'Change the order').click();
    await expect(sheet(page).locator('li')).toHaveCount(6);
    await expect(inSheet(page, 'Move up: No two hard days in a row')).toBeDisabled();
    await expect(inSheet(page, 'Move down: Keep Wednesday short. I work late')).toBeDisabled();
  }},
  'rule-new': {act: async page => {
    await open(page);
    await button(page, 'New rule').click();
    await expect(sheet(page).locator('.te-band')).toHaveCount(5);
    await expect(sheet(page).locator('.te-band[aria-disabled="true"] b')).toHaveText(['No two hard days in a row', 'Rest days', 'Most sessions a week']);
    await sheet(page).getByRole('button', {name: /^Rest days/}).click({force: true});
    await expect(sheet(page)).toHaveAccessibleName('New rule');
  }},
  'rule-hard': {change: without('hard'), act: async page => { await newRule(page, /^No two hard/); await expect(sheet(page)).toContainText('A day with a hard session is a hard day.'); }},
  'rule-rest': {change: without('rest'), act: async page => { await newRest(page); await expect(field(page, 'At least this many days a week')).toHaveValue('2'); await expect(sheet(page).getByRole('checkbox', {checked: true})).toHaveCount(0); }},
  'rule-most': {change: without('most'), act: async page => { await newMost(page); await expect(field(page, 'Sessions a week, at most')).toHaveValue('5'); }},
  'rule-window': {act: async page => {
    await newWindow(page);
    await sheet(page).getByRole('radio', {name: 'Chosen weekdays'}).check();
    await expect(sheet(page).getByRole('radio', {name: 'Chosen weekdays'})).toBeFocused();
    await expect(sheet(page).getByRole('group', {name: 'Weekdays'}).getByRole('checkbox')).toHaveCount(7);
    await expect(sheet(page).getByText(OVER)).toBeVisible();
  }},
  'rule-text': {act: async page => { await newText(page); await expect(field(page, 'Your words')).toHaveAccessibleDescription('300 characters left. The AI reads this. The app does not check it.'); }},
  'rule-most-zero': {change: without('most'), act: async page => { await newMost(page); await field(page, 'Sessions a week, at most').fill('0'); await add(page); await refused(page, field(page, 'Sessions a week, at most'), '0 sessions leave no plan to write. Choose 1 or more.'); }},
  'rule-rest-seven': {change: without('rest'), act: async page => { await newRest(page); await field(page, 'At least this many days a week').fill('7'); await add(page); await refused(page, field(page, 'At least this many days a week'), 'Seven rest days leave no day for a session. Choose six at most.'); }},
  'rule-rest-empty': {change: without('rest'), act: async page => { await newRest(page); await field(page, 'At least this many days a week').fill(''); await add(page); await refused(page, field(page, 'At least this many days a week'), 'Give a number, choose days, or both.'); }},
  'rule-window-same': {act: async page => { await newWindow(page); await field(page, 'To').fill('21:00'); await add(page); await refused(page, field(page, 'To'), 'The end is the same as the start. Choose another time.'); }},
  'rule-text-empty': {act: async page => { await newText(page); await add(page); await refused(page, field(page, 'Your words'), 'Write what the AI should keep in mind.'); }},
  'rule-change': {act: async page => {
    await change(page);
    await expect(sheet(page)).toContainText('No session between two times');
    await expect(field(page, 'From')).toHaveValue('21:00');
    await expect(field(page, 'To')).toHaveValue('07:00');
    await expect(sheet(page).getByRole('checkbox', {checked: true})).toHaveCount(5);
    await expect(sheet(page)).toContainText('Saved plans stay as they are.');
  }},
  'rule-remove': {act: async page => { await change(page); await inSheet(page, 'Remove').click(); await expect(sheet(page)).toHaveAccessibleName('Remove this rule?'); await expect(sheet(page)).toContainText(WINDOW); }},
  'rules-clash': {act: async (page, service) => {
    await change(page, 'Rest days: at least 2 a week, and always Sunday');
    await field(page, 'At least this many days a week').fill('4');
    Object.assign(service.rules[1], {versionId: 'r2-2', least: 3, words: 'Rest days: at least 3 a week, and always Sunday'});
    service.next = [409, FIXTURE.changed];
    await inSheet(page, 'Save').click();
    await expect(part(page).locator('.s1-note')).toContainText('This rule was changed on another device');
    await expect(sheet(page)).toHaveCount(0);
    await expect(part(page)).toContainText('at least 3 a week');
    await expect(live(page)).toHaveText('This rule was changed on another device. Your change was not saved. The list shows the rule as it is now.');
    expect(service.sent).toHaveLength(1);
    expect(service.sent[0].body).toMatchObject({after: 'r2-1', version: {least: 4}});
  }},
  'rules-loading': {change: s => { s.list = never; }, act: async page => { await toRules(page); await expect(part(page).locator('[aria-busy="true"]')).toBeVisible(); }},
  'rules-failed': {change: s => { s.list = route => json(route, 500, {}); }, act: async (page, service) => {
    await open(page);
    await expect(part(page).locator('.s1-note')).toHaveText('Plan rules could not load.Load again');
    service.list = null;
    await button(page, 'Load again').click();
    await expect(part(page).locator('li')).toHaveCount(6);
    await page.reload();
    service.list = route => json(route, 500, {});
    await toRules(page);
    await expect(button(page, 'Load again')).toBeVisible();
  }},
  'rules-offline': {act: async (page, service, context) => {
    await open(page);
    await context.setOffline(true);
    await expect(part(page)).toContainText(NO_CONNECTION);
    await expect(part(page).locator('li')).toHaveCount(0);
  }},
};
for (const [state, {change: prepare, act}] of Object.entries(STATES)) for (const width of [375, 1440]) for (const colorScheme of ['dark', 'light']) {
  test(`${state} at ${width}, ${colorScheme}: as drawn, WCAG 2.2 AA, 44 px targets (R49, R170, R172)`, async ({page, context}) => {
    await page.setViewportSize({width, height: 900});
    await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
    const violations = await withPolicy(page);
    await act(page, await setup(page, prepare), context);
    expect(await page.locator('#ru-part button:visible, dialog button:visible, dialog .te-input:visible, dialog .ca-pick label:visible').evaluateAll(all => all.filter(el => el.getBoundingClientRect().height < 44 || (el.matches('.ca-pick label') && el.getBoundingClientRect().width < 24)).map(el => el.id || el.textContent))).toEqual([]);
    expect(await page.evaluate(() => [document.querySelector('.s1-main'), document.querySelector('dialog .sheet')].filter(Boolean).every(el => el.scrollWidth <= el.clientWidth))).toBe(true);
    expect((await new AxeBuilder({page}).withTags(WCAG).analyze()).violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    expect(await violations()).toEqual([]);
  });
}

// ---------- what goes out ----------
const EVERY = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const NEW = {
  hard: [/^No two hard/, async () => {}, {type: 'hard'}],
  rest: [/^Rest days/, async page => { await field(page, 'At least this many days a week').fill(''); await field(page, 'Sunday').check(); }, {type: 'rest', least: null, days: ['SUNDAY']}],
  most: [/^Most sessions/, async page => field(page, 'Sessions a week, at most').fill('4'), {type: 'most', most: 4}],
  window: [/^No session/, async page => field(page, 'From').fill('22:00'), {type: 'window', from: '22:00', to: '07:00', days: EVERY}],
  text: [/^Guidance/, async page => field(page, 'Your words').fill('  <b>Swim</b> outside in June  '), {type: 'text', text: '<b>Swim</b> outside in June'}],
};
for (const [type, [name, fill, version]] of Object.entries(NEW)) {
  test(`a new rule, ${type}, goes out with the fields of its type, and shows once it is saved (R49, R170)`, async ({page}) => {
    const service = await setup(page, s => { s.rules = []; });
    await newRule(page, name);
    await fill(page);
    service.rules = [{id: 'n1', versionId: 'n1-1', ...version, words: version.text || 'The new rule', checked: type !== 'text'}];
    await add(page);
    await expect(sheet(page)).toHaveCount(0);
    await expect(part(page).locator('li b')).toHaveText(version.text || 'The new rule');
    await expect(toast(page)).toContainText('It counts from the next plan on. Saved plans stay as they are.');
    await expect(button(page, 'New rule')).toBeFocused();
    expect(service.sent).toEqual([{call: 'POST ', body: {id: expect.any(String), versionId: expect.any(String), version}, query: {}}]);
  });
}

test('a change goes out after the version it was opened on; without a change nothing goes out (R172)', async ({page}) => {
  const service = await setup(page);
  await change(page);
  await inSheet(page, 'Save').click();
  await expect(toast(page)).toContainText('Nothing changed');
  expect(service.sent).toEqual([]);
  await button(page, `Change: ${WINDOW}`).click();
  await sheet(page).getByRole('checkbox', {name: 'Saturday'}).check();
  await inSheet(page, 'Save').click();
  await expect(toast(page)).toContainText('Saved');
  await expect(button(page, `Change: ${WINDOW}`)).toBeFocused();
  expect(service.sent).toEqual([{call: 'POST /r4/versions', body: {versionId: expect.any(String), after: 'r4-1', version: {type: 'window', from: '21:00', to: '07:00', days: EVERY.slice(0, 6)}}, query: {}}]);
});

test('a window says to which day it belongs only when it runs over midnight (R170)', async ({page}) => {
  await setup(page);
  await newWindow(page);
  await expect(sheet(page).getByText(OVER)).toBeVisible();
  await field(page, 'To').fill('23:00');
  await expect(sheet(page).getByText(OVER)).toBeHidden();
  await field(page, 'From').fill('23:30');
  await expect(sheet(page).getByText(OVER)).toBeVisible();
});

test('chosen weekdays need a day, all seven rest days are refused, and typing counts the characters left', async ({page}) => {
  const service = await setup(page, without('rest'));
  await newWindow(page);
  await sheet(page).getByRole('radio', {name: 'Chosen weekdays'}).check();
  await add(page);
  await expect(sheet(page).getByRole('group', {name: 'Weekdays'})).toHaveAccessibleDescription(/Choose at least one day\.$/);
  await inSheet(page, 'Back').click();
  await sheet(page).getByRole('button', {name: /^Rest days/}).click();
  for (const day of await sheet(page).getByRole('checkbox').all()) await day.check();
  await add(page);
  await expect(sheet(page).getByRole('group', {name: 'Always on'})).toHaveAccessibleDescription(/Seven rest days leave no day for a session\. Choose six at most\.$/);
  await inSheet(page, 'Back').click();
  await sheet(page).getByRole('button', {name: /^Guidance/}).click();
  await field(page, 'Your words').fill('Swim');
  await expect(sheet(page)).toContainText('296 characters left');
  expect(service.sent).toEqual([]);
});

test('a rule is removed once it is asked for, and the focus goes to the heading (R172)', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await button(page, 'Remove: No two hard days in a row').click();
  await inSheet(page, 'Keep the rule').click();
  await expect(button(page, 'Remove: No two hard days in a row')).toBeFocused();
  expect(service.sent).toEqual([]);
  await button(page, 'Remove: No two hard days in a row').click();
  service.rules.shift();
  await inSheet(page, 'Remove the rule').click();
  await expect(toast(page)).toContainText('Removed');
  await expect(part(page).locator('li')).toHaveCount(5);
  await expect(title(page)).toBeFocused();
  expect(service.sent).toEqual([{call: 'DELETE /r1', body: null, query: {versionId: expect.any(String), after: 'r1-1'}}]);
});

// ---------- the order ----------
test('the order is changed with the keyboard, the focus stays on the moved rule, and the last order is saved (R172)', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await button(page, 'Change the order').click();
  await inSheet(page, 'Move up: At most 5 sessions a week').focus();
  for (const place of [3, 2]) {
    await page.keyboard.press('Enter');
    await expect(inSheet(page, 'Move up: At most 5 sessions a week')).toBeFocused();
    await expect(sheet(page).getByRole('status')).toHaveText(`“At most 5 sessions a week” is now number ${place} of 6.`);
  }
  await page.keyboard.press('Enter');
  await expect(inSheet(page, 'Move down: At most 5 sessions a week')).toBeFocused();
  await expect.poll(() => service.sent.at(-1)).toEqual({call: 'PUT /order', body: {ids: ['r3', 'r1', 'r2', 'r5', 'r4', 'r6']}, query: {}});
  await inSheet(page, 'Done').click();
  await expect(button(page, 'Change the order')).toBeFocused();
  await expect(group(page, 'Checked by the app').locator('li').first()).toHaveText(/^1At most 5/);
});

test('an order that is not saved goes back, and one over a changed list shows the present one (R178)', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await button(page, 'Change the order').click();
  const first = sheet(page).locator('li b').first(), down = inSheet(page, 'Move down: No two hard days in a row');
  service.next = route => route.abort();
  await down.click();
  await expect(sheet(page).getByRole('status')).toHaveText('Order not saved. TopEnd can’t reach its server, and plans need a connection. The order is as it was.');
  await expect(first).toHaveText('No two hard days in a row');
  service.rules = service.rules.filter(r => r.id !== 'r2');
  service.next = [422, {code: 'ids'}];
  await down.click();
  await expect(sheet(page).getByRole('status')).toHaveText('Order not saved. The list changed on another device. This is how it is now.');
  await expect(sheet(page).locator('li')).toHaveCount(5);
});

// ---------- another device, and no answer ----------
test('a rule removed on another device is not saved over, and says so (R178)', async ({page}) => {
  const service = await setup(page);
  await change(page);
  await field(page, 'From').fill('20:00');
  service.rules = service.rules.filter(r => r.id !== 'r4');
  service.next = [409, FIXTURE.changed];
  await inSheet(page, 'Save').click();
  await expect(part(page).locator('.s1-note')).toContainText('This rule was removed on another device');
  await expect(part(page)).not.toContainText('No session between');
  expect(service.sent).toHaveLength(1);
});

test('a removal of a rule that changed on another device removes nothing (R178)', async ({page}) => {
  const service = await setup(page);
  await change(page);
  await inSheet(page, 'Remove').click();
  service.next = [409, FIXTURE.changed];
  await inSheet(page, 'Remove the rule').click();
  await expect(part(page).locator('.s1-note')).toContainText('This rule was changed on another device');
  await expect(button(page, `Change: ${WINDOW}`)).toBeVisible();
});

test('a rule of which there is one at most, added on another device meanwhile, is shown as it is (R178)', async ({page}) => {
  const service = await setup(page, without('most'));
  await newMost(page);
  service.rules = structuredClone(FIXTURE.rules.rules);
  service.next = [422, {code: 'type'}];
  await add(page);
  await expect(part(page).locator('.s1-note')).toContainText('This rule was added on another device');
  await expect(part(page)).toContainText('At most 5 sessions a week');
});

test('no answer to a save keeps the form; the same entries go out under the same id, changed ones follow what was saved (R187)', async ({page}) => {
  const service = await setup(page);
  await change(page);
  await field(page, 'From').fill('20:00');
  service.next = route => route.abort();
  await inSheet(page, 'Save').click();
  await expect(sheet(page).getByRole('alert')).toContainText('TopEnd can’t reach its server, and plans need a connection. Your entries stay here.');
  await expect(field(page, 'From')).toHaveValue('20:00');
  service.next = route => route.abort();
  await inSheet(page, 'Save').click();
  await expect.poll(() => service.sent.length).toBe(2);
  await expect(inSheet(page, 'Save')).toBeVisible();
  const [one, two] = service.sent.map(x => x.body);
  expect(two).toEqual(one);
  service.rules.find(r => r.id === 'r4').versionId = one.versionId;
  await field(page, 'From').fill('19:00');
  await inSheet(page, 'Save').click();
  await expect(toast(page)).toContainText('Saved');
  expect(service.sent[2].body).toMatchObject({after: one.versionId, version: {from: '19:00'}});
  expect(service.sent[2].body.versionId).not.toBe(one.versionId);
});

test('a form closed while it is saved: the end is told on the list', async ({page}) => {
  const service = await setup(page);
  let answer = null;
  await change(page);
  await field(page, 'From').fill('20:00');
  service.next = route => { answer = () => json(route, 500, {}); };
  await inSheet(page, 'Save').click();
  await expect(inSheet(page, 'Saving')).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await expect.poll(() => !!answer).toBe(true);
  await answer();
  await expect(toast(page)).toContainText('Not saved');
});

test('no answer to the list says that plans need a connection; no profile says so (R187)', async ({page}) => {
  const service = await setup(page, s => { s.list = route => route.abort(); });
  await open(page);
  await expect(part(page).locator('.s1-note')).toContainText(NO_CONNECTION);
  service.list = route => json(route, 409, {code: 'noZone'});
  await button(page, 'Load again').click();
  await expect(part(page)).toContainText('No body data or targets.');
});

test('back in view the rules are read again; Body leads back; nothing of a rule is stored on the device (R187)', async ({page}) => {
  const service = await setup(page);
  await open(page);
  service.rules = service.rules.slice(0, 2);
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange', {bubbles: true})); });
  await expect(part(page).locator('li')).toHaveCount(2);
  expect(await page.evaluate(async () => JSON.stringify({...localStorage, ...sessionStorage}) + (await caches.keys()).join())).not.toMatch(/hard days|rule/i);
  await button(page, 'Body').click();
  await expect(title(page)).toHaveText('Body');
});

// ---------- nothing stays ----------
const memory = page => page.evaluate(() => document.body.innerText + [...document.querySelectorAll('input, textarea')].map(x => x.value).join());

test('a session that ended while a rule is saved leaves nothing of the rules on the screen', async ({page}) => {
  const service = await setup(page);
  await change(page, TEXT);
  await field(page, 'Your words').fill('Something private');
  service.next = [401, {}];
  await inSheet(page, 'Save').click();
  await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
  expect(await memory(page)).not.toMatch(/Something private|Long runs|hard days/);
});

test('signing out and an erase leave nothing of the rules in memory', async ({page}) => {
  const service = await setup(page);
  await page.goto('/');
  await expect(tab(page, 'Body')).toBeVisible();
  const left = await page.evaluate(async () => {
    const rules = await import('/js/rules.js'), {rules: list} = await (await fetch('/api/planning/rules')).json(), out = {};
    const fetched = window.fetch, ctx = {api: path => window.fetch(path), SignedOut: class extends Error {}, toast() {}, say() {}, go() {}};
    const el = document.body.appendChild(Object.assign(document.createElement('div'), {id: 'ru-part'}));
    for (const end of ['reset', 'forget']) {
      await rules.mount(el, ctx, {opened: true});
      out.before = el.querySelectorAll('li').length === list.length;
      el.querySelector('[data-act="rule"][data-id="r5"]').click();
      window.fetch = () => new Promise(() => {});
      rules[end]();
      rules.mount(el, ctx, {});
      out[end] = [el.querySelectorAll('li').length, document.querySelectorAll('dialog').length, !!el.querySelector('[aria-busy]')];
      window.fetch = fetched;
      rules.reset();
    }
    return out;
  });
  expect(left).toEqual({before: true, reset: [0, 0, true], forget: [0, 0, true]});
  expect(service.sent).toEqual([]);
});
