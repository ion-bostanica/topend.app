import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

test.use({serviceWorkers: 'block', timezoneId: 'Pacific/Auckland'});

const ANSWER = JSON.parse(fs.readFileSync(new URL('./fixtures/care-plans.json', import.meta.url), 'utf8'));
const TRAINING = JSON.parse(fs.readFileSync(new URL('./fixtures/plans.json', import.meta.url), 'utf8'))['week-none'];
const TODAY = ANSWER.today;
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AWAY = 'TopEnd can’t reach its server.';
const MARKUP = '<img src=x onerror="window.__ran=1"><b>Iron</b>';
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});

// A fake service: the plans of the fixture, with what the page saves. `next` answers the next write; as a function it
// answers every write, and 'save' from it means: save it after all.
async function setup(page, {plans = ANSWER.plans} = {}) {
  await page.clock.setFixedTime(new Date('2026-12-23T12:20:00Z'));
  const service = {plans: structuredClone(plans), today: TODAY, read: null, next: null, calls: []};
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: 'Europe/Berlin'}));
  await page.route('**/api/planning', route => json(route, 200, TRAINING));
  await page.route('**/api/planning/rules', route => json(route, 200, {rules: []}));
  await page.route('**/api/care/plans**', async route => {
    const req = route.request(), url = new URL(req.url()), [, id, what] = /\/care\/plans(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(url.pathname);
    if (req.method() === 'GET') return service.read ? service.read(route) : json(route, 200, {today: service.today, zone: 'Europe/Berlin', plans: service.plans});
    const body = req.postDataJSON() || {}, next = service.next;
    const call = {method: req.method(), id: id || body.id, what: what || (id ? 'removal' : 'plan'), versionId: body.versionId || url.searchParams.get('versionId'), version: body.version, lastDay: body.lastDay};
    service.calls.push(call);
    if (typeof next !== 'function') service.next = null;
    if (next && await (typeof next === 'function' ? next(route, call) : json(route, ...next)) !== 'save') return;
    save(service, call);
    if (call.what === 'removal') return route.fulfill({status: 204});
    return json(route, 201, {id: call.id, versionId: call.versionId});
  });
  return service;
}

function save(service, {id, what, versionId, version, lastDay}) {
  const plan = service.plans.find(p => p.id === id);
  if (what === 'removal') { service.plans = service.plans.filter(p => p !== plan); return; }
  if (what === 'stop') { plan.versions.at(-1).end = lastDay; plan.ended = lastDay < service.today; return; }
  const next = {versionId, countedFrom: version.every ? version.from : null, ...version}, kept = plan ? plan.versions.filter(v => v.from < version.from && v.from <= service.today) : [];
  const saved = {id, kind: next.kind, name: next.name, purpose: next.purpose, start: (kept[0] || next).from, ended: false, versions: [...kept, next]};
  if (plan) Object.assign(plan, saved); else service.plans.push(saved);
}

const tab = (page, name) => page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name, exact: true});
const heading = (page, name) => page.getByRole('heading', {level: 1, name, exact: true});
const button = (page, name) => page.locator('#ca-part').getByRole('button', {name, exact: true});
const row = (page, name) => page.locator('#ca-part article').filter({has: page.locator('h3', {hasText: new RegExp(`^${name}$`)})});
const toast = page => page.locator('#toasts .te-toast');
const say = page => page.locator('#f-say');
const pick = (page, role, name) => page.locator('#ca-part').getByRole(role, {name, exact: true}).check();
const fill = async (page, fields) => { for (const [id, value] of Object.entries(fields)) await page.locator('#' + id).fill(value); };

async function openCare(page) {
  await page.goto('/');
  await tab(page, 'More').click();
  await page.getByRole('button', {name: /^Plans and care/}).click();
  await expect(heading(page, 'Plans and care')).toBeFocused();
}
async function openList(page) {
  await openCare(page);
  await expect(page.locator('#ca-part [aria-busy="true"]')).toHaveCount(0);
}
async function openNew(page, kind = 'Add medication or supplement') {
  await openList(page);
  await button(page, kind).click();
  await expect(heading(page, kind.includes('routine') ? 'New care routine' : 'New plan')).toBeFocused();
}
async function openChange(page, name) {
  await openList(page);
  await button(page, `Change ${name}`).click();
  await expect(heading(page, `Change ${name}`)).toBeFocused();
}
async function course(page) {
  await fill(page, {'f-name': 'Prednisolone', 'f-amount': '10', 'tm-morning': '07:30', 'f-end': '2027-01-12'});
  await pick(page, 'checkbox', 'Bedtime');
  await button(page, 'Add a dose step').click();
  await expect(page.locator('#ma-0')).toBeFocused();
  await expect(page.locator('#md-0')).toHaveValue('2026-12-30');
  await page.locator('#ma-0').fill('5');
}

// ---------- every drawn state ----------
const STATES = {
  care: async page => { await openList(page); await expect(page.getByRole('heading', {level: 2, name: 'Supplements'})).toBeVisible(); },
  'care-ended': async page => { await openList(page); await page.locator('#ca-fold-ended').click(); await expect(row(page, 'Amoxicillin')).toBeVisible(); },
  'care-empty': async (page, service) => { service.plans = []; await openList(page); await expect(page.getByRole('heading', {level: 2, name: 'Nothing planned yet'})).toBeVisible(); },
  'care-loading': async (page, service) => { await page.goto('/'); await tab(page, 'More').click(); await expect(page.getByText('4 plans and 1 routine')).toBeVisible(); service.read = () => {}; await page.getByRole('button', {name: /^Plans and care/}).click(); await expect(page.locator('#ca-part [aria-busy="true"]')).toBeVisible(); },
  'care-failed': async (page, service) => { service.read = route => json(route, 503, {}); await openCare(page); await expect(page.getByRole('heading', {level: 2, name: 'Your plans could not load.'})).toBeVisible(); },
  'care-offline': async page => { await openList(page); await page.context().setOffline(true); await expect(page.getByText('Your plans show when you’re back online.')).toBeVisible(); },
  stop: async page => { await openList(page); await button(page, 'Stop Prednisolone').click(); await expect(page.getByRole('dialog', {name: 'Stop Prednisolone'})).toBeVisible(); },
  remove: async page => { await STATES.stop(page); await page.getByRole('dialog').getByRole('button', {name: 'Remove it instead'}).click(); await expect(page.getByRole('dialog', {name: 'Remove Prednisolone?'})).toBeVisible(); },
  saved: async page => { await openChange(page, 'Foot care'); await button(page, 'Save the change').click(); await expect(toast(page)).toContainText('Foot care changes on Wed 23 Dec.'); },
  'plan-new': async page => { await openNew(page); },
  'plan-days': async page => { await openNew(page); await pick(page, 'radio', 'Chosen weekdays'); await pick(page, 'checkbox', 'Monday'); },
  'plan-every': async page => { await openNew(page); await pick(page, 'radio', 'Every few days'); await expect(page.locator('#h-every')).toHaveText('Counted from Wed 23 Dec.'); },
  'plan-course': async page => { await openNew(page); await course(page); },
  'plan-need': async page => { await openNew(page); await pick(page, 'radio', 'As needed'); await expect(page.getByText('It is never due.')).toBeVisible(); },
  'plan-change': async page => { await openChange(page, 'Vitamin B12'); await page.locator('#ca-fold-versions').click(); await expect(page.locator('.history tbody tr')).toHaveCount(2); },
  'plan-errors': async page => { await openNew(page); await button(page, 'Save the plan').click(); await expect(page.locator('#e-name')).toBeVisible(); },
  'plan-saving': async (page, service) => { service.next = () => {}; await openNew(page); await course(page); await button(page, 'Save the plan').click(); await expect(button(page, 'Saving')).toBeDisabled(); },
  'plan-failed': async (page, service) => { service.next = [503, {}]; await openNew(page); await course(page); await button(page, 'Save the plan').click(); await expect(page.getByRole('alert')).toContainText('Not saved'); },
  'routine-new': async page => { await openNew(page, 'Add a care routine'); },
  'routine-change': async page => { await openChange(page, 'Foot care'); await expect(page.locator('#st-2')).toHaveValue('Cream'); },
  'routine-errors': async page => { await openNew(page, 'Add a care routine'); await button(page, 'Save the routine').click(); await expect(page.locator('#e-steps')).toBeVisible(); },
};

for (const [state, open] of Object.entries(STATES)) for (const width of [375, 1440]) for (const colorScheme of ['dark', 'light']) {
  test(`drawn state ${state} at ${width}, ${colorScheme}: WCAG 2.2 AA, 44 px targets, no sideways scroll, no violation of the production header`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
    const violations = await withPolicy(page), service = await setup(page);
    await open(page, service);
    const small = await page.locator('#ca-part button:visible, dialog button:visible, #ca-part input:visible, #ca-part summary:visible').evaluateAll(els => els.map(el => [el.id || el.textContent, el.getBoundingClientRect()]).filter(([, r]) => r.height < 44 || r.width < 44).map(([name, r]) => `${name} ${r.width}x${r.height}`));
    expect(small).toEqual([]);
    expect(await page.evaluate(() => { const main = document.querySelector('.s1-main'); return [document.documentElement.scrollWidth <= innerWidth, main.scrollWidth <= main.clientWidth]; })).toEqual([true, true]);
    const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
    expect(result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    expect(await violations()).toEqual([]);
  });
}

// ---------- the list ----------
test('the list groups what runs, names a planned change and the coming dose steps, and folds what ended (R31, R92)', async ({page}) => {
  await setup(page);
  await openList(page);
  await expect(page.locator('#ca-part h2')).toHaveText(['Medication', 'Supplements', 'Care routines']);
  const pre = row(page, 'Prednisolone');
  await expect(pre).toContainText('10 mg');
  await expect(pre).toContainText('Every day, in the morning (07:30)');
  await expect(pre).toContainText('5 mg from Mon 28 Dec, last day Tue 5 Jan 2027');
  await expect(pre).toContainText('Since 16 Dec. Course from the doctor. With breakfast.');
  await expect(row(page, 'Vitamin D')).toContainText('From Mon 28 Dec: Vitamin D3, 25 µg, every day, in the morning');
  await expect(row(page, 'Vitamin B12')).toContainText('250 µg');
  await expect(row(page, 'Ibuprofen')).toContainText('As needed');
  await expect(row(page, 'Foot care')).toContainText('Soak, File, Cream');
  await expect(row(page, 'Foot care')).toContainText('Every Wed and Sat, in the evening');
  await expect(row(page, 'Amoxicillin')).toBeHidden();
  await page.locator('#ca-fold-ended').click();
  await expect(page.locator('#ca-fold-ended')).toContainText('1 plan, kept with every mark');
  await expect(row(page, 'Amoxicillin')).toContainText('1 Dec to 7 Dec. Every day, in the morning, at midday and at bedtime');
  await expect(row(page, 'Amoxicillin').getByRole('button')).toHaveText(['Remove']);
});

test('a plan that starts later says so, and a dose step behind a planned change is not named', async ({page}) => {
  const plans = structuredClone(ANSWER.plans.slice(0, 2)), [pre, soon] = plans;
  pre.versions.push({...pre.versions[0], versionId: 'x', from: '2026-12-26', doses: [{day: '2026-12-26', amount: 7}]});
  soon.start = soon.versions[0].from = soon.versions[0].doses[0].day = '2027-01-04';
  await setup(page, {plans});
  await openList(page);
  await expect(row(page, 'Prednisolone')).toContainText('From Sat 26 Dec: 7 mg, every day, in the morning (07:30)');
  await expect(row(page, 'Prednisolone')).not.toContainText('5 mg from');
  await expect(row(page, 'Ibuprofen')).toContainText('Starts Mon 4 Jan 2027. Headache.');
});

test('could not load: Load again reads once more; without a profile the way out is the setup', async ({page}) => {
  const service = await setup(page);
  service.read = route => json(route, 503, {});
  await openCare(page);
  await expect(button(page, 'Load again')).toBeVisible();
  service.read = null;
  await button(page, 'Load again').click();
  await expect(row(page, 'Prednisolone')).toBeVisible();
  await expect(page.locator('#s1-h')).toBeFocused();
  service.read = route => json(route, 409, {code: 'noZone'});
  await tab(page, 'More').click();
  await page.getByRole('button', {name: /^Plans and care/}).click();
  await expect(button(page, 'Set up')).toBeVisible();
  await expect(row(page, 'Prednisolone')).toHaveCount(0);
});

test('a lost connection hides the list and the reconnect brings it back', async ({page}) => {
  await setup(page);
  await openList(page);
  await page.context().setOffline(true);
  await expect(page.getByText('Your plans show when you’re back online.')).toBeVisible();
  await expect(button(page, 'Add a care routine')).toHaveCount(0);
  await page.context().setOffline(false);
  await expect(row(page, 'Prednisolone')).toBeVisible();
});

// ---------- stop and remove ----------
test('stop: today stands in the field; after a past last day the plan stands under Ended (R92)', async ({page}) => {
  const service = await setup(page);
  await openList(page);
  await button(page, 'Stop Ibuprofen').click();
  const sheet = page.getByRole('dialog', {name: 'Stop Ibuprofen'}), last = page.locator('#stop-d'), go = sheet.getByRole('button', {name: 'Stop it'});
  await expect(sheet.getByRole('button', {name: 'Close'})).toBeFocused();
  await expect(last).toHaveValue(TODAY);
  await expect(sheet).toContainText('After that day Today no longer offers it, and it stands under Ended. Its marks stay.');
  await last.fill('2026-10-01');
  await go.click();
  await expect(sheet.getByRole('alert')).toHaveText('Enter a day from Sat 24 Oct on, the plan’s first day.');
  await expect(last).toBeFocused();
  expect(service.calls).toEqual([]);
  await last.fill('2026-12-20');
  await go.click();
  await expect(sheet).toHaveCount(0);
  expect(service.calls).toEqual([expect.objectContaining({method: 'POST', id: 'ibu', what: 'stop', lastDay: '2026-12-20'})]);
  await expect(toast(page)).toContainText('Ibuprofen has its last day on Sun 20 Dec.');
  await expect(page.locator('#live')).toHaveText('Stopped. Ibuprofen has its last day on Sun 20 Dec.');
  await expect(heading(page, 'Plans and care')).toBeFocused();
  await expect(page.locator('#ca-fold-ended')).toContainText('2 plans');
});

test('stop on a plan that has not started offers its first day', async ({page}) => {
  const later = structuredClone(ANSWER.plans[1]);
  later.start = later.versions[0].from = later.versions[0].doses[0].day = '2027-01-04';
  await setup(page, {plans: [later]});
  await openList(page);
  await button(page, 'Stop Ibuprofen').click();
  await expect(page.locator('#stop-d')).toHaveValue('2027-01-04');
});

test('a stop that fails stays open with its day; the repeat goes out under the same id, another day under a new one', async ({page}) => {
  const service = await setup(page);
  await openList(page);
  await button(page, 'Stop Prednisolone').click();
  const sheet = page.getByRole('dialog'), go = sheet.getByRole('button', {name: 'Stop it'}), last = page.locator('#stop-d');
  await last.fill('2026-12-24');
  service.next = [503, {}];
  await go.click();
  await expect(sheet.getByRole('alert')).toHaveText(`${AWAY} Try again.`);
  await expect(go).toBeFocused();
  await expect(last).toHaveValue('2026-12-24');
  service.next = [422, {code: 'lastDay'}];
  await go.click();
  await expect(sheet.getByRole('alert')).toHaveText('Enter a day from Wed 16 Dec on, the plan’s first day.');
  await expect(last).toBeFocused();
  await last.fill('2026-12-25');
  await go.click();
  await expect(sheet).toHaveCount(0);
  const ids = service.calls.map(c => c.versionId);
  expect(ids[0]).toMatch(ID);
  expect(ids[1]).toBe(ids[0]);
  expect(ids[2]).not.toBe(ids[0]);
});

test('remove is asked first, then the plan is off the list; Keep it, Escape and Close give the focus back (R92)', async ({page}) => {
  const service = await setup(page);
  await openList(page);
  const stop = button(page, 'Stop Prednisolone'), sheet = page.getByRole('dialog'), instead = sheet.getByRole('button', {name: 'Remove it instead'});
  for (const leave of [() => sheet.getByRole('button', {name: 'Close'}).click(), () => page.keyboard.press('Escape')]) {
    await stop.click();
    await expect(sheet).toBeVisible();
    await leave();
    await expect(sheet).toHaveCount(0);
    await expect(stop).toBeFocused();
  }
  await stop.click();
  await instead.click();
  await expect(sheet).toContainText('It goes from Today and from your plans, with every mark on it.');
  await expect(sheet).toContainText('To keep the marks, stop it instead. The saved history keeps both until you erase medication and care in Settings.');
  await sheet.getByRole('button', {name: 'Keep it'}).click();
  await expect(stop).toBeFocused();
  expect(service.calls).toEqual([]);
  await stop.click();
  await instead.click();
  await sheet.getByRole('button', {name: 'Remove it', exact: true}).click();
  await expect(toast(page)).toContainText('Prednisolone and its marks are off your screens.');
  await expect(row(page, 'Prednisolone')).toHaveCount(0);
  await expect(heading(page, 'Plans and care')).toBeFocused();
  expect(service.calls).toEqual([expect.objectContaining({method: 'DELETE', id: 'pre', versionId: expect.stringMatching(ID)})]);
});

test('an ended plan can be removed, and one removed elsewhere is named as gone', async ({page}) => {
  const service = await setup(page);
  await openList(page);
  await page.locator('#ca-fold-ended').click();
  await button(page, 'Remove Amoxicillin').click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).not.toContainText('stop it instead');
  await sheet.getByRole('button', {name: 'Remove it', exact: true}).click();
  await expect(page.locator('#ca-fold-ended')).toHaveCount(0);
  await button(page, 'Stop Ibuprofen').click();
  service.plans = service.plans.filter(p => p.id !== 'ibu');
  service.next = [422, {code: 'gone'}];
  await sheet.getByRole('button', {name: 'Stop it'}).click();
  await expect(sheet.getByRole('alert')).toHaveText('This plan was removed or erased.');
  await page.keyboard.press('Escape');
  await expect(row(page, 'Ibuprofen')).toHaveCount(0);
  await expect(heading(page, 'Plans and care')).toBeFocused();
});

// ---------- a new plan ----------
const BASE = {from: TODAY, kind: 'medication', purpose: null, note: null, unit: 'mg', schedule: 'daily', weekdays: [], every: null, parts: [{part: 'morning', time: null}], end: null, steps: []};

test('a new plan is saved as the form shows it, from the day the service calls today (R30)', async ({page}) => {
  const service = await setup(page);
  await openNew(page);
  await expect(page.getByLabel('First day')).toHaveValue(TODAY);
  await expect(say(page)).toHaveText('An amount every day, in the morning, from Wed 23 Dec.');
  await fill(page, {'f-name': '  Cetirizine ', 'f-amount': '1'});
  await page.getByLabel('Unit').selectOption('tablet');
  await expect(say(page)).toHaveText('1 tablet every day, in the morning, from Wed 23 Dec.');
  await page.getByLabel('What it is for').fill('Allergy');
  await page.getByLabel('Note').fill('With water');
  await page.getByLabel('First day').fill('2026-12-01');
  await button(page, 'Save the plan').click();
  await expect(heading(page, 'Plans and care')).toBeFocused();
  await expect(toast(page)).toContainText('Cetirizine is in your plans from Tue 1 Dec.');
  await expect(page.locator('#live')).toHaveText('Saved. Cetirizine is in your plans from Tue 1 Dec.');
  await expect(row(page, 'Cetirizine')).toBeVisible();
  const [call] = service.calls;
  expect(call.version).toEqual({...BASE, from: '2026-12-01', name: 'Cetirizine', purpose: 'Allergy', note: 'With water', unit: 'tablet', doses: [{day: '2026-12-01', amount: 1}]});
  for (const id of [call.id, call.versionId]) expect(id).toMatch(ID);
});

test('chosen weekdays, every few days and as needed each save the version they show (R90)', async ({page}) => {
  const service = await setup(page);
  await openNew(page);
  const done = async name => { await button(page, 'Save the plan').click(); await expect(row(page, name)).toBeVisible(); return service.calls.at(-1).version; };
  await fill(page, {'f-name': 'K2', 'f-amount': '100'});
  await pick(page, 'radio', 'Supplement');
  await expect(page.locator('#kind-supplement')).toBeFocused();
  await pick(page, 'radio', 'Chosen weekdays');
  await expect(page.locator('#freq-days')).toBeFocused();
  await expect(say(page)).toContainText('on the weekdays you choose');
  for (const d of ['Friday', 'Monday', 'Wednesday']) await pick(page, 'checkbox', d);
  await page.locator('#pt-morning').uncheck();
  await pick(page, 'checkbox', 'Midday');
  await expect(say(page)).toHaveText('100 mg every Mon, Wed and Fri, at midday, from Wed 23 Dec.');
  expect(await done('K2')).toEqual({...BASE, kind: 'supplement', name: 'K2', doses: [{day: TODAY, amount: 100}], schedule: 'days', weekdays: ['MONDAY', 'WEDNESDAY', 'FRIDAY'], parts: [{part: 'midday', time: null}]});

  await button(page, 'Add medication or supplement').click();
  await fill(page, {'f-name': 'Folate', 'f-amount': '100'});
  await pick(page, 'radio', 'Every few days');
  await fill(page, {'f-every': '5', 'f-start': '2026-12-21'});
  await expect(page.locator('#h-every')).toHaveText('Counted from Mon 21 Dec.');
  await expect(say(page)).toHaveText('100 mg every 5 days, in the morning, from Mon 21 Dec.');
  expect(await done('Folate')).toEqual({...BASE, from: '2026-12-21', name: 'Folate', doses: [{day: '2026-12-21', amount: 100}], schedule: 'every', every: 5});

  await button(page, 'Add medication or supplement').click();
  await fill(page, {'f-name': 'Paracetamol', 'f-amount': '100'});
  await button(page, 'Add a dose step').click();
  await pick(page, 'radio', 'As needed');
  await expect(page.getByRole('heading', {name: 'If the dose changes'})).toHaveCount(0);
  await expect(page.getByRole('group', {name: 'Part of the day'})).toHaveCount(0);
  await expect(say(page)).toHaveText('100 mg as needed, from Wed 23 Dec.');
  expect(await done('Paracetamol')).toEqual({...BASE, name: 'Paracetamol', doses: [{day: TODAY, amount: 100}], schedule: 'need', parts: []});
});

test('a course carries its dose steps in order, its times and its last day (R31)', async ({page}) => {
  const service = await setup(page);
  await openNew(page);
  await course(page);
  await button(page, 'Add a dose step').click();
  await expect(page.locator('#md-1')).toHaveValue('2027-01-06');
  await fill(page, {'md-1': '2026-12-26', 'ma-1': '7.5'});
  await button(page, 'Add a dose step').click();
  await button(page, 'Remove dose step 3').click();
  await expect(button(page, 'Add a dose step')).toBeFocused();
  await expect(say(page)).toHaveText('10 mg every day, in the morning (07:30) and at bedtime, from Wed 23 Dec. 7.5 mg from Sat 26 Dec. 5 mg from Wed 30 Dec. Last day Tue 12 Jan 2027.');
  await button(page, 'Save the plan').click();
  await expect(toast(page)).toBeVisible();
  expect(service.calls[0].version).toEqual({...BASE, name: 'Prednisolone', doses: [{day: TODAY, amount: 10}, {day: '2026-12-26', amount: 7.5}, {day: '2026-12-30', amount: 5}], parts: [{part: 'morning', time: '07:30'}, {part: 'bedtime', time: null}], end: '2027-01-12'});
});

// ---------- a change ----------
test('a change starts today by default, keeps the count, and names what it replaces (R90, R91)', async ({page}) => {
  const service = await setup(page), KEEPS = 'The days before keep what was planned then. What you already marked stays as you marked it.';
  await openChange(page, 'Vitamin B12');
  const from = page.getByLabel('This change starts on');
  await expect(from).toHaveValue(TODAY);
  await expect(page.getByLabel('First day')).toHaveCount(0);
  await expect(page.locator('#h-from')).toHaveText(`${KEEPS} It replaces the version from Wed 23 Dec.`);
  await expect(page.locator('#h-every')).toHaveText('Counted from Mon 14 Dec.');
  await fill(page, {'f-every': '4'});
  await expect(page.locator('#h-every')).toHaveText('Counted from Wed 23 Dec.');
  await fill(page, {'f-every': '3', 'f-from': '2026-12-26'});
  await expect(page.locator('#h-from')).toHaveText(KEEPS);
  await page.locator('#ca-fold-versions').click();
  await expect(page.locator('.history tbody tr')).toHaveText(['23 Dec250 µg, every 3 days, at midday', '14 Dec500 µg, every 3 days, at midday']);
  await from.fill('2026-12-01');
  await button(page, 'Save the change').click();
  await expect(page.locator('#e-from')).toHaveText('Enter a day from Mon 14 Dec on, the plan’s first day.');
  await expect(from).toBeFocused();
  await fill(page, {'f-from': '2026-12-26', 'f-amount': '1000'});
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Vitamin B12 changes on Sat 26 Dec.');
  expect(service.calls).toEqual([expect.objectContaining({method: 'POST', id: 'b12', what: 'versions'})]);
  expect(service.calls[0].version).toMatchObject({from: '2026-12-26', schedule: 'every', every: 3, doses: [{day: '2026-12-26', amount: 1000}]});
  await expect(row(page, 'Vitamin B12')).toContainText('From Sat 26 Dec: 1000 µg');
});

test('a change over a planned one opens on that one and says it is replaced (R91)', async ({page}) => {
  await setup(page);
  await openChange(page, 'Vitamin D3');
  await expect(page.getByLabel('This change starts on')).toHaveValue('2026-12-28');
  await expect(page.locator('#f-amount')).toHaveValue('25');
  await expect(page.locator('#h-from')).toContainText('A change is already planned for Mon 28 Dec. This one replaces it.');
  await page.locator('#ca-fold-versions').click();
  await expect(page.locator('.history tbody tr').last()).toHaveText('24 OctVitamin D, 50 µg, every day, in the morning');
});

test('a plan that has not started shows its first day instead, and is saved as a whole (R91)', async ({page}) => {
  const later = structuredClone(ANSWER.plans[1]);
  later.start = later.versions[0].from = later.versions[0].doses[0].day = '2027-01-04';
  const service = await setup(page, {plans: [later]});
  await openChange(page, 'Ibuprofen');
  await expect(page.getByLabel('This change starts on')).toHaveCount(0);
  await page.getByLabel('First day').fill('2026-12-30');
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Ibuprofen is in your plans from Wed 30 Dec.');
  expect(service.calls[0]).toMatchObject({what: 'versions', version: {from: '2026-12-30', doses: [{day: '2026-12-30', amount: 400}]}});
});

// ---------- errors, saving, failing ----------
test('every message stands at its field, and the first one takes the focus', async ({page}) => {
  const service = await setup(page);
  await openNew(page);
  await pick(page, 'radio', 'Chosen weekdays');
  await page.locator('#pt-morning').uncheck();
  await fill(page, {'f-end': '2026-12-21'});
  await button(page, 'Save the plan').click();
  await expect(page.getByRole('alert')).toHaveText('5 fields need your attention');
  await expect(page.locator('.ca-err')).toHaveText(['Give the plan a name.', 'Enter an amount above 0.', 'Choose at least one weekday.', 'Choose at least one part of the day.', 'The last day is before the first day.']);
  await expect(page.locator('#f-name')).toBeFocused();
  await expect(page.locator('#f-name')).toHaveAccessibleDescription(/Give the plan a name\.$/);
  await expect(page.locator('#live')).toHaveText('Some fields need your attention.');
  await fill(page, {'f-name': 'Iron'});
  await pick(page, 'checkbox', 'Monday');
  await expect(page.locator('.ca-err')).toHaveCount(3);
  await expect(page.locator('#wd-0')).toBeFocused();
  await pick(page, 'radio', 'Every few days');
  await fill(page, {'f-every': '2.5', 'f-amount': '4', 'f-end': ''});
  await pick(page, 'checkbox', 'Morning');
  await button(page, 'Save the plan').click();
  await expect(page.locator('.ca-err')).toHaveText(['Enter 2 to 90 days.']);
  await expect(page.locator('#f-every')).toBeFocused();
  expect(service.calls).toEqual([]);
});

test('a dose step without an amount, or on the day of another one, is named and focused', async ({page}) => {
  await setup(page);
  await openNew(page);
  await course(page);
  await fill(page, {'ma-0': ''});
  await button(page, 'Save the plan').click();
  await expect(page.locator('#e-more')).toHaveText('Each dose step needs an amount and a day after the first one, no later than the last day.');
  await expect(page.locator('#ma-0')).toBeFocused();
  await fill(page, {'ma-0': '5'});
  await button(page, 'Add a dose step').click();
  await fill(page, {'ma-1': '2', 'md-1': '2026-12-30'});
  await button(page, 'Save the plan').click();
  await expect(page.locator('#e-more')).toHaveText('Two dose steps start on the same day.');
  await expect(page.locator('#md-1')).toBeFocused();
});

test('a 422 of the service stands at its field; one without a field is said above the form', async ({page}) => {
  const service = await setup(page);
  await openNew(page);
  await course(page);
  for (const [code, id] of Object.entries({name: 'name', unit: 'amount', doses: 'more', parts: 'parts', from: 'start', end: 'end', purpose: 'purpose'})) {
    service.next = [422, {code}];
    await button(page, 'Save the plan').click();
    await expect(page.locator(`#e-${id}`)).toBeVisible();
    await expect(page.locator('.ca-err')).toHaveCount(1);
    await expect(page.locator('#f-name')).toHaveValue('Prednisolone');
  }
  service.next = [422, {code: 'versionId'}];
  await button(page, 'Save the plan').click();
  await expect(page.getByRole('alert')).toContainText('TopEnd did not accept it. What you entered is still here.');
  await expect(page.locator('.ca-err')).toHaveCount(0);
});

const held = service => { const hold = {}; service.next = () => new Promise(ok => { hold.answer = () => ok('save'); }); return hold; };

test('while it saves a second click sends nothing and the fields are closed', async ({page}) => {
  const service = await setup(page), hold = held(service);
  await openNew(page);
  await course(page);
  await button(page, 'Save the plan').evaluate(b => { b.click(); b.click(); document.querySelector('[data-act="ca-save"]').click(); });
  await expect(button(page, 'Saving')).toBeDisabled();
  await expect(button(page, 'Cancel')).toBeDisabled();
  expect(await page.locator('#f-name').evaluate(el => !!el.closest('[inert]'))).toBe(true);
  await expect.poll(() => service.calls.length).toBe(1);
  hold.answer();
  await expect(toast(page)).toContainText('Prednisolone is in your plans');
  expect(service.calls).toHaveLength(1);
});

test('a save that fails keeps the entries; the repeat goes out under the same ids', async ({page}) => {
  const service = await setup(page);
  await openNew(page);
  await course(page);
  service.next = route => route.abort('connectionrefused');
  await button(page, 'Save the plan').click();
  await expect(page.getByRole('alert')).toContainText(`${AWAY} What you entered is still here.`);
  await expect(page.locator('#ca-problem')).toBeInViewport();
  await expect(button(page, 'Save the plan')).toBeFocused();
  for (const [id, value] of Object.entries({'f-name': 'Prednisolone', 'f-amount': '10', 'tm-morning': '07:30', 'md-0': '2026-12-30', 'ma-0': '5', 'f-end': '2027-01-12'})) await expect(page.locator('#' + id)).toHaveValue(value);
  service.next = null;
  await button(page, 'Save the plan').click();
  await expect(toast(page)).toContainText('Saved');
  expect(service.calls).toHaveLength(2);
  expect(service.calls[1]).toEqual(service.calls[0]);
});

test('a new plan changed after a save without an answer is not saved twice', async ({page}) => {
  const service = await setup(page);
  await openNew(page);
  await fill(page, {'f-name': 'Iron', 'f-amount': '10'});
  service.next = (route, call) => { save(service, call); return route.abort('connectionrefused'); };
  await button(page, 'Save the plan').click();
  await expect(page.getByRole('alert')).toContainText('Not saved');
  service.next = null;
  await fill(page, {'f-amount': '20'});
  await button(page, 'Save the plan').click();
  await expect(toast(page)).toContainText('Saved');
  const [first, taken, second] = service.calls;
  expect(taken).toMatchObject({method: 'DELETE', id: first.id});
  expect(second).toMatchObject({what: 'plan', version: {doses: [{amount: 20}]}});
  expect(second.id).not.toBe(first.id);
  expect(second.versionId).not.toBe(first.versionId);
  await expect(row(page, 'Iron')).toHaveCount(1);
});

test('the entries and the focus stay through a lost connection and the reconnect', async ({page}) => {
  const service = await setup(page);
  await openNew(page);
  await course(page);
  await page.getByLabel('Note').fill('With breakfast');
  await page.context().setOffline(true);
  await expect(page.locator('.s1-off')).toBeVisible();
  await expect(page.getByLabel('Note')).toBeFocused();
  await expect(page.getByLabel('Note')).toHaveValue('With breakfast');
  service.next = route => route.abort('internetdisconnected');
  await button(page, 'Save the plan').click();
  await expect(page.getByRole('alert')).toContainText('Not saved');
  service.next = null;
  await page.context().setOffline(false);
  await expect(page.locator('.s1-off')).toHaveCount(0);
  await expect(page.locator('#ma-0')).toHaveValue('5');
  await button(page, 'Save the plan').click();
  await expect(toast(page)).toContainText('Saved');
  expect(service.calls.at(-1).version.note).toBe('With breakfast');
});

test('leaving the form while it saves still says how it ended, and Cancel saves nothing', async ({page}) => {
  const service = await setup(page), hold = held(service);
  await openNew(page);
  await course(page);
  await button(page, 'Save the plan').click();
  await tab(page, 'Today').click();
  await expect.poll(() => service.calls.length).toBe(1);
  hold.answer();
  await expect(toast(page)).toContainText('Prednisolone is in your plans');
  await expect(heading(page, 'Today')).toBeVisible();
  service.next = null;
  await openChange(page, 'Foot care');
  await fill(page, {'f-name': 'Other'});
  await button(page, 'Cancel').click();
  await expect(row(page, 'Foot care')).toBeVisible();
  expect(service.calls).toHaveLength(1);
});

test('a form opened after midnight starts from the new day of the service', async ({page}) => {
  const service = await setup(page);
  await openList(page);
  service.today = '2026-12-24';
  await button(page, 'Add medication or supplement').click();
  await expect(page.getByLabel('First day')).toHaveValue('2026-12-24');
  await expect(heading(page, 'New plan')).toBeFocused();
});

// ---------- a routine ----------
test('a new routine saves its steps in order, without the empty ones (R32)', async ({page}) => {
  const service = await setup(page);
  await openNew(page, 'Add a care routine');
  await expect(page.locator('[data-step]')).toHaveCount(1);
  await expect(button(page, 'Remove step 1')).toHaveCount(0);
  await expect(page.getByRole('heading', {name: 'If the dose changes'})).toHaveCount(0);
  await fill(page, {'f-name': 'Skin care', 'st-0': 'Cleanse'});
  await button(page, 'Add a step').click();
  await expect(page.locator('#st-1')).toBeFocused();
  await page.keyboard.type('Sunscreen');
  await button(page, 'Add a step').click();
  await expect(say(page)).toHaveText('2 steps every day, in the morning, from Wed 23 Dec.');
  await button(page, 'Save the routine').click();
  await expect(row(page, 'Skin care')).toContainText('Cleanse, Sunscreen');
  const {version} = service.calls[0], id = expect.stringMatching(ID);
  expect(version).toEqual({...BASE, kind: 'routine', name: 'Skin care', unit: null, doses: [], steps: [{id, text: 'Cleanse'}, {id, text: 'Sunscreen'}]});
  expect(new Set(version.steps.map(x => x.id)).size).toBe(2);
});

test('steps added, moved up and removed keep their ids and the focus (R32, R91)', async ({page}) => {
  const service = await setup(page);
  await openChange(page, 'Foot care');
  await button(page, 'Move step 3 up').click();
  await expect(page.locator('#st-1')).toBeFocused();
  await expect(page.locator('#st-1')).toHaveValue('Cream');
  await button(page, 'Remove step 1').click();
  await expect(page.locator('#st-0')).toBeFocused();
  await button(page, 'Add a step').click();
  await page.keyboard.type('Socks');
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Foot care changes on Wed 23 Dec.');
  expect(service.calls[0]).toMatchObject({id: 'fee', what: 'versions', version: {from: TODAY, steps: [{id: 'fee2', text: 'Cream'}, {id: 'fee1', text: 'File'}, {id: expect.stringMatching(/^[A-Za-z0-9_-]{8,64}$/), text: 'Socks'}]}});
});

test('a routine without a name or a step names both fields', async ({page}) => {
  await setup(page);
  await openNew(page, 'Add a care routine');
  await button(page, 'Save the routine').click();
  await expect(page.locator('.ca-err')).toHaveText(['Give the routine a name.', 'Add at least one step.']);
  await expect(page.locator('#f-name')).toBeFocused();
  await expect(page.locator('#st-0')).toHaveAccessibleDescription(/Add at least one step\.$/);
});

// ---------- safety ----------
test('a name with markup in it is text in the list, the forms, the sheets and the messages', async ({page}) => {
  const plans = structuredClone([ANSWER.plans[0], ...ANSWER.plans.slice(4)]);
  for (const p of plans) { p.name = MARKUP; for (const v of p.versions) { Object.assign(v, {name: MARKUP, purpose: MARKUP, note: MARKUP}); v.steps.forEach(x => { x.text = MARKUP; }); } }
  const service = await setup(page, {plans});
  await openList(page);
  await page.locator('#ca-fold-ended').click();
  await expect(page.locator('#ca-part h3')).toHaveText([MARKUP, MARKUP, MARKUP]);
  await page.locator('[data-act="ca-stop"]').first().click();
  await expect(page.locator('#sheet-t')).toHaveText(`Stop ${MARKUP}`);
  await page.getByRole('dialog').getByRole('button', {name: 'Remove it instead'}).click();
  await expect(page.locator('#sheet-t')).toHaveText(`Remove ${MARKUP}?`);
  await page.keyboard.press('Escape');
  await page.locator('[data-act="ca-change"]').last().click();
  await expect(page.locator('#s1-h')).toHaveText(`Change ${MARKUP}`);
  await expect(page.locator('#f-name')).toHaveValue(MARKUP);
  await expect(page.locator('.history td').last()).toContainText(MARKUP);
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText(MARKUP);
  expect(service.calls[0].version.name).toBe(MARKUP);
  expect(await page.locator('#ca-part img, #toasts img, dialog img').count()).toBe(0);
  expect(await page.evaluate(() => window.__ran)).toBeUndefined();
});

test('after a sign-out nothing read before it is kept', async ({page}) => {
  const service = await setup(page);
  await openList(page);
  await button(page, 'Stop Ibuprofen').click();
  service.next = [401, {}];
  await page.getByRole('dialog').getByRole('button', {name: 'Stop it'}).click();
  await expect(page.locator('.s1-app')).toHaveCount(0);
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Ibuprofen');
});
