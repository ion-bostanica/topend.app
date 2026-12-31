import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

test.use({serviceWorkers: 'block', timezoneId: 'Europe/Berlin'});

const FIXTURE = JSON.parse(fs.readFileSync(new URL('./fixtures/dependency.json', import.meta.url), 'utf8'));
const NOW = '2026-12-30T12:20:00Z', ZONE = 'Europe/Berlin', DAY = 86400000;
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const HELP = 'TopEnd only measures. It gives no treatment and can’t help in an emergency. A doctor, a pharmacist or a local support service can help, also before you stop or cut down: with alcohol and some medicines, stopping suddenly can be dangerous.';
// The name and the unit of every track; the support text says "alcohol" in general, without a capital.
const NAMES = /Cigarettes|Alcohol|Sweets|drinks/;
const ERASE = {id: 'e1', part: 'dependency', erasedAt: '2026-12-29T10:00:00Z', deleteAt: '2027-01-05T10:00:00Z', state: 'waiting', added: {plans: [], bodyData: false, meals: 0, days: 0, goals: [], habits: []}};
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
const ago = days => new Date(Date.parse(NOW) - days * DAY).toISOString();

// A fake service over the contract's answers. `next` answers the next write: [status, body], or a function of the route and the usual answer.
async function setup(page, change = () => {}, {fixed = true} = {}) {
  if (fixed) await page.clock.setFixedTime(new Date(NOW)); else await page.clock.install({time: new Date(NOW)});
  const service = {all: structuredClone(FIXTURE.tracks), uses: structuredClone(FIXTURE.uses), erases: [], fail: null, next: null, sent: [], reads: 0};
  change(service);
  await page.route('**/api/**', route => json(route, 404, {}));
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: ZONE}));
  await page.route('**/api/data/erases', route => json(route, 200, service.erases));
  await page.route('**/api/dependency/tracks', route => { service.reads++; return service.fail ? json(route, ...service.fail) : json(route, 200, service.all); });
  await page.route(/\/api\/dependency\/tracks\/[^/]+/, route => {
    const {pathname} = new URL(route.request().url()), [, id, what] = /tracks\/([^/]+)\/?(.*)$/.exec(pathname), method = route.request().method(), {next} = service;
    if (method === 'GET') return service.uses[id] ? json(route, 200, service.uses[id]) : json(route, 404, {code: 'gone'});
    service.next = null;
    service.sent.push([`${method} ${pathname}`, route.request().postDataJSON()]);
    const usual = () => method === 'DELETE' ? route.fulfill({status: 204}) : json(route, 201, {id: what});
    return !next ? usual() : typeof next === 'function' ? next(route, usual) : json(route, ...next);
  });
  return service;
}

const only = id => s => { s.all.tracks = s.all.tracks.filter(t => t.id === id); };
const track = (id, more) => s => { only(id)(s); Object.assign(s.all.tracks[0], more); };
const part = page => page.locator('#dp-part');
const button = (page, name) => part(page).getByRole('button', {name, exact: true});
const sheet = page => page.getByRole('dialog');
const live = page => page.locator('#live');
const toast = page => page.locator('.te-toast');
const unsent = page => part(page).getByRole('region', {name: 'Not sent yet'});
const lineOf = (page, name) => part(page).locator('.te-lines > div', {hasText: name}).locator('dd');
const hero = page => part(page).locator('.te-hero').first();
const tab = (page, name) => page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name, exact: true});
const device = (page, name, ...args) => page.evaluate(([fn, given]) => import('/js/pending.js').then(p => p[fn](...given)), [name, args]);

async function toScreen(page) {
  await tab(page, 'More').click();
  await page.getByRole('button', {name: /^Dependency tracking/}).click();
  await expect(page.locator('#s1-h')).toHaveText('Dependency tracking');
}
async function open(page) {
  await page.goto('/');
  await toScreen(page);
}
const settled = page => expect(part(page).locator('[aria-busy]')).toHaveCount(0);
const nameless = async page => {
  expect(await page.content()).not.toMatch(NAMES);
  expect(await page.title()).not.toMatch(NAMES);
  expect(page.url()).not.toMatch(NAMES);
};

// ---------- the drawn states ----------
const MANY = Array.from({length: 7}, (_, i) => ({from: ago(140 - i * 10 - 10), to: ago(140 - i * 10), days: 10 + i}));
const EMPTY = s => { s.all.tracks = []; };
const LINE = {kind: 'private', about: 'private n1', state: {at: '2026-12-30T11:00:00.000Z', amount: null}, takenAt: '2026-12-30T11:05:00Z', detail: {of: 't9', place: 1, use: null, zone: ZONE}};
const refuse = async (page, line) => { const l = await device(page, 'keep', line); await device(page, 'refused', l.id, 'gone'); };
const STATES = {
  track: {change: only('t1'), check: async page => {
    await expect(hero(page)).toHaveText('22days since the last use, Mon 7 Dec at 21:40');
    await expect(part(page).locator('.te-top')).toHaveText('Next milestone30 days');
    await expect(part(page).locator('.te-layer').first()).toContainText('1 weekReached on 14 Dec');
    await expect(part(page).locator('.te-layer').last()).toContainText('Since then15 days');
    await expect(lineOf(page, 'Longest run')).toHaveText('69 days');
    await expect(lineOf(page, 'Days without a use, last 90')).toHaveText('87 of 90, 96%');
    await expect(part(page).locator('.go-rows > li')).toHaveText(['41 days27 Oct to 7 Dec', '6 days20 Oct to 27 Oct', '69 days12 Aug to 20 OctLongest']);
    await expect(part(page)).not.toContainText('on Today');
  }},
  'track-first': {change: track('t1', {from: '2026-12-30T07:05:00Z', since: '2026-12-30T07:05:00Z', first: true, earlier: [], longest: 0, next: 1, passed: [], span: 1, clear: 1}), check: async page => {
    await expect(hero(page)).toHaveText('5hours since the start, today at 08:05');
    await expect(part(page).locator('.te-top')).toHaveText('Next milestone1 day');
    await expect(part(page).locator('.te-lines > div')).toHaveCount(0);
    await expect(part(page)).not.toContainText('Earlier runs');
  }},
  'track-fresh': {change: track('t1', {since: ago(1.6), longest: 69}), check: async page => {
    await expect(hero(page)).toContainText('1day since the last use');
    await expect(part(page).locator('.te-top')).toHaveText('Next milestone1 week');
  }},
  'track-milestone': {change: track('t1', {since: ago(30.1)}), check: async page => {
    await expect(hero(page)).toContainText('30days');
    await expect(part(page).locator('.te-layer').first()).toContainText('30 daysReached on 30 Dec');
    await expect(part(page).locator('.te-top')).toHaveText('Next milestone90 days');
  }},
  'track-far': {change: track('t1', {since: ago(412), from: ago(412), first: true, earlier: [], longest: 412, next: null, clear: 90}), check: async page => {
    await expect(hero(page)).toContainText('412days since the start');
    await expect(part(page).locator('.te-top')).toHaveText('All milestones reached365 days');
  }},
  'track-many': {change: track('t1', {earlier: MANY}), check: async page => {
    await expect(part(page).locator('.go-rows > li')).toHaveCount(5);
    await button(page, 'Show 2 more runs of Cigarettes').click();
    await expect(part(page).locator('.go-rows > li')).toHaveCount(7);
    await expect(page.locator('#s1-h')).toBeFocused();
  }},
  reduce: {change: only('t2'), check: async page => {
    await expect(hero(page)).toHaveText('3of 6 drinks this week, up to Sun 3 Jan 2027');
    await expect(part(page).locator('.te-top')).toHaveText('Your maximum a week6 drinks');
    await expect(part(page).locator('.te-layer')).toHaveText(['Mon 28 Dec1', 'Tue 29 Dec2']);
    await expect(part(page).getByRole('heading', {name: 'The eight weeks before'})).toBeVisible();
    await expect(part(page).locator('.go-cut')).toHaveText(['10', '9', '9', '8', '6', '7', '5', '5']);
    await expect(part(page).locator('.go-cut').first()).toHaveAccessibleName('Week from 2 Nov: 10 drinks, over the maximum');
    // Its own maximum was 8, so eight drinks are not over it.
    await expect(part(page).locator('.go-cut').nth(3)).toHaveAccessibleName('Week from 23 Nov: 8 drinks');
    await expect(lineOf(page, 'Average, last four weeks')).toHaveText('5.8 drinks');
    await expect(lineOf(page, 'The four before')).toHaveText('9.0 drinks');
  }},
  'reduce-over': {change: s => { only('t2')(s); s.all.tracks[0].now.sum = 7.5; }, check: async page => {
    await expect(part(page).locator('.te-past')).toHaveText('1.5drinks over your maximum this week');
  }},
  'reduce-zero': {change: s => { only('t2')(s); s.all.tracks[0].now.sum = 0; s.uses.t2 = s.uses.t2.slice(2); }, check: async page => {
    await expect(hero(page)).toContainText('0of 6 drinks this week');
    await expect(part(page).locator('.te-layer')).toHaveCount(0);
  }},
  'reduce-new': {change: s => { only('t2')(s); const [t] = s.all.tracks; Object.assign(t, {past: t.past.slice(-1), late: null, early: null}); }, check: async page => {
    await expect(part(page).getByRole('heading', {name: 'The weeks before'})).toBeVisible();
    await expect(part(page).locator('.go-cut')).toHaveCount(1);
    await expect(lineOf(page, 'Average, last four weeks')).toHaveText('Not enough data yet');
    await expect(lineOf(page, 'The four before')).toHaveText('Not enough data yet');
  }},
  two: {check: async page => {
    await expect(part(page).locator('.go-head').first()).toHaveText('Cigarettes“First” on Today');
    await expect(part(page).locator('.go-two').nth(1).locator('.go-head').first()).toHaveText('Alcohol“Second” on Today');
  }},
  'track-empty': {change: EMPTY, check: async page => {
    await expect(part(page).locator('.te-empty')).toContainText('Nothing is trackedTrack something you stopped, or something you want less of. Its name shows on this screen only.');
    await expect(button(page, 'Start tracking')).toBeVisible();
  }},
  'track-ended': {change: only('t3'), check: async page => {
    const fold = part(page).locator('.te-fold');
    await expect(fold.locator('summary')).toHaveText('Ended1 not counted any further');
    await fold.locator('summary').click();
    await expect(fold.locator('li')).toContainText('SweetsEnded on 10 Dec');
    await expect(button(page, 'Start again: Sweets')).toBeVisible();
    await expect(button(page, 'Remove Sweets')).toBeVisible();
  }},
  use: {change: only('t1'), check: async page => {
    await button(page, 'Log a use: Cigarettes').click();
    await expect(sheet(page)).toHaveAccessibleName('Log a use: Cigarettes');
    await expect(sheet(page).getByLabel('Day')).toHaveValue('2026-12-30');
    await expect(sheet(page).getByLabel('Time')).toHaveValue('13:20');
    await expect(sheet(page).getByLabel(/How much/)).toHaveCount(0);
    await expect(sheet(page)).toContainText('A new run starts at this time. The runs before it stay.');
  }},
  'use-amount': {change: only('t2'), check: async page => {
    await button(page, 'Log a use: Alcohol').click();
    await expect(sheet(page).getByLabel('How much, in drinks')).toHaveValue('');
    await expect(sheet(page)).not.toContainText('A new run starts');
  }},
  'use-errors': {change: only('t2'), check: async page => {
    await button(page, 'Log a use: Alcohol').click();
    const save = sheet(page).getByRole('button', {name: 'Save'}), at = sheet(page).locator('#u-at-e'), much = sheet(page).getByLabel('How much, in drinks');
    await save.click();
    await expect(much).toHaveAccessibleDescription(/Enter more than 0\.$/);
    await expect(much).toBeFocused();
    for (const [date, time, text] of [['', '10:00', 'Pick a day and a time.'], ['2026-12-30', '13:21', 'That time is still ahead.'], ['2026-10-11', '07:59', 'That is before the start, Sun 11 Oct at 08:00.']]) {
      await sheet(page).getByLabel('Day').fill(date);
      await sheet(page).getByLabel('Time').fill(time);
      await save.click();
      await expect(at).toHaveText(text);
      await expect(sheet(page).getByLabel('Time')).toHaveAccessibleDescription(new RegExp(`${text}$`));
    }
  }},
  uses: {change: only('t2'), check: async page => {
    await button(page, 'All uses of Alcohol').click();
    await expect(sheet(page).locator('li')).toHaveCount(12);
    await expect(sheet(page).locator('li').first()).toHaveText('Tue 29 Dec at 20:002 drinksChange');
  }},
  'uses-all': {change: only('t2'), check: async page => {
    await button(page, 'All uses of Alcohol').click();
    await sheet(page).getByRole('button', {name: 'Show 7 more'}).click();
    await expect(sheet(page).locator('li')).toHaveCount(19);
    await expect(sheet(page).locator('li').nth(12).getByRole('button')).toBeFocused();
  }},
  'use-edit': {change: only('t2'), check: async page => {
    await button(page, 'All uses of Alcohol').click();
    await sheet(page).getByRole('button', {name: 'Change the use of Tue 29 Dec at 20:00'}).click();
    await expect(sheet(page)).toHaveAccessibleName('Change a use');
    await expect(sheet(page).getByLabel('Day')).toHaveValue('2026-12-29');
    await expect(sheet(page).getByLabel('Time')).toHaveValue('20:00');
    await expect(sheet(page).getByLabel('How much, in drinks')).toHaveValue('2');
    await expect(sheet(page).getByRole('button', {name: 'Remove'})).toBeVisible();
  }},
  'track-loading': {hang: true, check: async page => { await expect(part(page).locator('[aria-busy="true"]')).toBeVisible(); }},
  'track-failed': {change: s => { s.fail = [500, {}]; }, check: async (page, service) => {
    await expect(part(page)).toContainText('This could not load.');
    service.fail = null;
    await button(page, 'Load again').click();
    await expect(hero(page)).toBeVisible();
  }},
  'track-offline': {before: async page => { await device(page, 'keep', {...LINE, detail: {...LINE.detail, name: 'Cigarettes', unit: null}}); await page.context().setOffline(true); await expect(page.locator('.s1-off')).toBeVisible(); }, check: async page => {
    await expect(unsent(page)).toContainText('Cigarettes, 1 use, today at 12:00Made at 12:05');
    await expect(unsent(page).getByRole('button', {name: /^Send/})).toBeDisabled();
    await expect(part(page)).toContainText('What you track shows when you’re back online. An entry you make on Today is kept on this device.');
  }},
  'track-refused': {before: page => refuse(page, {...LINE, detail: {...LINE.detail, name: 'Cigarettes', unit: null}}), check: async page => {
    await expect(unsent(page).locator('.ca-err')).toHaveText('This track was removed on another device. The entry was not saved.');
    await expect(unsent(page).getByRole('button', {name: /^Send/})).toHaveCount(0);
  }},
  'track-erased': {change: s => { EMPTY(s); s.erases = [ERASE]; }, check: async page => {
    await expect(part(page).locator('.te-empty')).toContainText('Dependency tracking is erasedYou can undo the erase until Tue 5 Jan 2027.');
    await button(page, 'Open Settings').click();
    await expect(page.locator('#s1-h')).toHaveText('Settings');
  }},
  'no profile': {change: s => { s.fail = [409, {code: 'noZone'}]; }, check: async page => { await expect(part(page)).toContainText('No body data or targets.'); }},
};
for (const [name, {change, before, hang, check}] of Object.entries(STATES)) {
  test(`${name}: as drawn, with the support text word for word (R47, R148)`, async ({page}) => {
    const service = await setup(page, change);
    if (hang) await page.route('**/api/dependency/tracks', () => {});
    await page.goto('/');
    await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
    await before?.(page);
    await toScreen(page);
    if (!hang) await settled(page);
    await expect(part(page).locator('.s1-note > p').first()).toHaveText(HELP);
    // The text of the screen, apart from the support text, names no effect on health and gives no advice on how much.
    expect((await part(page).textContent()).replace(HELP, '')).not.toMatch(/health|lung|heart|liver|risk|recommend|suggest|well done|great|sorry/i);
    await check(page, service);
  });
}

// ---------- logging, changing and removing ----------
test('a use goes out with its moment, the results follow and the message names it (R144, R145)', async ({page}) => {
  const service = await setup(page, only('t1'));
  await open(page);
  await button(page, 'Log a use: Cigarettes').click();
  await sheet(page).getByLabel('Time').fill('09:15');
  service.next = (route, usual) => { Object.assign(service.all.tracks[0], {since: '2026-12-30T08:15:00Z'}); return usual(); };
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(toast(page)).toContainText('SavedCigarettes, today at 09:15.');
  await expect(live(page)).toHaveText('Saved. Cigarettes, today at 09:15.');
  await expect(hero(page)).toContainText('4hours since the last use');
  await expect(button(page, 'Log a use: Cigarettes')).toBeFocused();
  expect(service.sent).toHaveLength(1);
  const [[path, body]] = service.sent;
  expect(path).toBe('POST /api/dependency/tracks/t1/uses');
  expect(body).toEqual({id: expect.any(String), after: null, about: null, at: '2026-12-30T08:15:00.000Z', amount: null, removed: false, ageMs: 0});
  await expect(unsent(page)).toHaveCount(0);
});

test('two presses of Save send one use, and a comma parts the decimals (R144)', async ({page}) => {
  const service = await setup(page, only('t2'));
  await open(page);
  await button(page, 'Log a use: Alcohol').click();
  await sheet(page).getByLabel('How much, in drinks').fill('1,5');
  await sheet(page).getByRole('button', {name: 'Save'}).dblclick();
  await expect(toast(page)).toContainText('Saved');
  expect(service.sent.map(([, b]) => b.amount)).toEqual([1.5]);
});

test('a changed use names the one it changes, and a removed one goes from the list (R144)', async ({page}) => {
  const service = await setup(page, only('t2'));
  await open(page);
  const edit = async name => { await button(page, 'All uses of Alcohol').click(); await sheet(page).getByRole('button', {name}).click(); };
  await edit('Change the use of Tue 29 Dec at 20:00');
  await sheet(page).getByLabel('How much, in drinks').fill('3');
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(toast(page)).toContainText('Saved');
  expect(service.sent[0][1]).toMatchObject({about: 'c0', after: 'c0', at: '2026-12-29T19:00:00Z', amount: 3, removed: false});
  await edit('Change the use of Mon 28 Dec at 20:00');
  await sheet(page).getByRole('button', {name: 'Remove'}).click();
  await expect(toast(page)).toContainText('Use removedThe runs and averages follow.');
  expect(service.sent[1][1]).toMatchObject({about: 'c1', after: 'c1', at: null, amount: null, removed: true});
});

test('without a connection a use waits here under its name, is sent later and can be discarded (R150)', async ({page}) => {
  const service = await setup(page, only('t2'));
  await open(page);
  await settled(page);
  await page.context().setOffline(true);
  await expect(page.locator('.s1-off')).toBeVisible();
  await button(page, 'Log a use: Alcohol').click();
  await sheet(page).getByLabel('How much, in drinks').fill('2');
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(toast(page)).toContainText('Kept on this deviceIt counts once it is sent.');
  await expect(unsent(page)).toContainText('Alcohol, 2 drinks, today at 13:20Made at 13:20');
  expect(service.sent).toHaveLength(0);
  await page.context().setOffline(false);
  await button(page, 'Send Alcohol, 2 drinks, today at 13:20').click();
  await expect(toast(page)).toContainText('SentIt counts now.');
  await expect(unsent(page)).toHaveCount(0);
  expect(service.sent).toHaveLength(1);
  service.next = route => route.abort('connectionrefused');
  await button(page, 'Log a use: Alcohol').click();
  await sheet(page).getByLabel('How much, in drinks').fill('1');
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await button(page, 'Discard Alcohol, 1 drinks, today at 13:20').click();
  await expect(unsent(page)).toHaveCount(0);
});

test('a use of a track that is gone is not accepted, and has only Discard (R152)', async ({page}) => {
  const service = await setup(page, only('t1'));
  await open(page);
  await button(page, 'Log a use: Cigarettes').click();
  service.next = route => { service.all.tracks = []; return json(route, 422, {code: 'gone'}); };
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(toast(page)).toContainText('Not savedThis track was removed on another device. The entry was not saved.');
  await expect(unsent(page).getByRole('button')).toHaveText(['Discard']);
});

test('a line made on Today whose track is gone reads "Private entry", with Discard (R149, R152)', async ({page}) => {
  await setup(page, only('t1'));
  await page.goto('/');
  await refuse(page, LINE);
  await toScreen(page);
  await expect(unsent(page).locator('strong')).toHaveText('Private entry');
  await button(page, 'Discard Private entry').click();
  await expect(unsent(page)).toHaveCount(0);
});

// ---------- end, start again, remove ----------
test('Finish or stop, Start again and Remove change the lists; a failed one can be repeated under the same id (R158)', async ({page}) => {
  const service = await setup(page, only('t1'));
  await open(page);
  await button(page, 'Finish or stop Cigarettes').click();
  await expect(sheet(page)).toContainText('It moves under Ended, at the end of this screen, and is not counted any further.');
  service.next = [503, {}];
  await sheet(page).getByRole('button', {name: 'Stop tracking'}).click();
  await expect(sheet(page).getByRole('alert')).toContainText('Could not save');
  service.next = (route, usual) => { service.all.tracks[0].ended = NOW; return usual(); };
  await sheet(page).getByRole('button', {name: 'Stop tracking'}).click();
  await expect(toast(page)).toContainText('Tracking endedIt is under Ended.');
  expect(service.sent.map(([path]) => path)).toEqual(Array(2).fill('POST /api/dependency/tracks/t1/end'));
  expect(service.sent[0][1]).toEqual(service.sent[1][1]);
  await part(page).locator('.te-fold summary').click();
  await expect(part(page).locator('.te-fold li')).toContainText('CigarettesEnded today');
  service.next = (route, usual) => { service.all.tracks[0].ended = null; return usual(); };
  await button(page, 'Start again: Cigarettes').click();
  await expect(toast(page)).toContainText('Tracking again');
  await expect(hero(page)).toContainText('22days');
  await button(page, 'Remove Cigarettes').click();
  await expect(sheet(page)).toHaveAccessibleName('Remove “Cigarettes”?');
  service.next = (route, usual) => { service.all.tracks = []; return usual(); };
  await sheet(page).getByRole('button', {name: 'Remove'}).click();
  await expect(toast(page)).toContainText('DoneIt is off this screen.');
  await expect(part(page)).toContainText('Nothing is tracked');
});

// ---------- nothing of it anywhere else ----------
test('leaving takes every name out of the page, the title, the address, the messages and the live region (R149)', async ({page}) => {
  await setup(page);
  await open(page);
  await button(page, 'Log a use: Cigarettes').click();
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(live(page)).toContainText('Cigarettes');
  for (const name of ['Today', 'Goals', 'More']) {
    await tab(page, name).click();
    await expect(page.locator('#s1-h')).toHaveText(name);
    await nameless(page);
  }
  await toScreen(page);
  await button(page, 'Log a use: Cigarettes').click();
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(live(page)).toContainText('Cigarettes');
  await page.locator('.tab-log').filter({visible: true}).click();
  await expect(page.locator('#lg-h')).toBeVisible();
  await expect(toast(page)).toHaveCount(0);
  await nameless(page);
});

for (const [what, answer, said] of [['saved', [201, {id: 'x'}], 'SavedOne private entry.'], ['refused', [422, {code: 'gone'}], 'Not savedOne private entry was not accepted.'], ['not answered', [503, {}], 'Kept on this deviceIt counts once it is sent.']]) {
  test(`left while a use is being sent, then ${what}: the message names nothing (R149)`, async ({page}) => {
    const service = await setup(page);
    let go;
    const held = new Promise(ok => { go = ok; });
    await open(page);
    await button(page, 'Log a use: Cigarettes').click();
    service.next = async route => { await held; return json(route, ...answer); };
    await sheet(page).getByRole('button', {name: 'Save'}).click();
    await expect(sheet(page).getByRole('button', {name: 'Saving'})).toBeVisible();
    await sheet(page).getByRole('button', {name: 'Close'}).click();
    await tab(page, 'Today').click();
    await expect(page.locator('#s1-h')).toHaveText('Today');
    go();
    await expect(toast(page)).toContainText(said);
    await nameless(page);
  });
}

test('a 401 with the sheet open, and a sign-out, close it and leave no name', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await button(page, 'Log a use: Cigarettes').click();
  service.next = [401, {}];
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(page.locator('.s1-in')).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
  await nameless(page);
  await page.route('**/logout', route => route.fulfill({status: 204}));
  await open(page);
  await expect(hero(page)).toBeVisible();
  await page.locator('.s1-who').filter({visible: true}).click();
  await page.getByRole('button', {name: 'Sign out'}).click();
  await expect(page.locator('.s1-in')).toBeVisible();
  await nameless(page);
});

// The shell tells every screen of an erase and of an undo in the same way: forget(part).
test('an erase and an undo each close the sheet and drop what was read', async ({page}) => {
  const service = await setup(page, only('t1'));
  await open(page);
  for (const tracks of [[], structuredClone(service.all.tracks)]) {
    if (tracks.length) await expect(part(page)).toContainText('Dependency tracking is erased');
    else await button(page, 'Log a use: Cigarettes').click();
    service.all.tracks = tracks;
    service.erases = tracks.length ? [] : [ERASE];
    await page.evaluate(() => import('/js/dependency.js').then(m => m.forget('dependency')));
    await expect(sheet(page)).toHaveCount(0);
    if (!tracks.length) { await expect(part(page)).toContainText('Dependency tracking is erased'); await nameless(page); }
  }
  await expect(hero(page)).toContainText('22days');
});

// ---------- time ----------
test('the running time moves on while the screen stays open, also when the service is away (R145)', async ({page}) => {
  const service = await setup(page, track('t1', {since: '2026-12-29T13:30:00Z', longest: 69}), {fixed: false});
  await open(page);
  await expect(hero(page)).toContainText('22hours since the last use');
  service.fail = [503, {}];
  await page.clock.runFor(15 * 60000);
  await expect(hero(page)).toContainText('23hours');
  await page.clock.runFor(60 * 60000);
  await expect(hero(page)).toContainText('1day since');
  await expect(part(page).locator('.te-top')).toHaveText('Next milestone1 week');
});

test('with tracks on screen a failed read says from when they are', async ({page}) => {
  const service = await setup(page, only('t1'));
  await open(page);
  await expect(hero(page)).toBeVisible();
  service.fail = [503, {}];
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange', {bubbles: true})); });
  await expect(toast(page)).toContainText('Not up to dateTopEnd can’t reach its server. This is as it was read at 13:20.');
  await expect(hero(page)).toBeVisible();
});

// ---------- accessibility and the production header ----------
for (const colorScheme of ['dark', 'light']) for (const width of [375, 1440]) {
  test(`the screen, its sheets and the header's policy hold at ${width}, ${colorScheme} (WCAG 2.2 AA)`, async ({page}) => {
    await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
    await page.setViewportSize({width, height: 900});
    await setup(page);
    const violations = await withPolicy(page), axe = async () => expect((await new AxeBuilder({page}).withTags(WCAG).analyze()).violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    await open(page);
    await expect(part(page).locator('.go-cuts')).toBeVisible();
    await part(page).locator('.te-fold summary').click();
    await axe();
    const small = await part(page).locator('button').evaluateAll(all => all.filter(b => b.getBoundingClientRect().height < 44).map(b => b.textContent));
    expect(small).toEqual([]);
    await button(page, 'Log a use: Alcohol').click();
    await sheet(page).getByRole('button', {name: 'Save'}).click();
    await axe();
    await page.keyboard.press('Escape');
    await expect(button(page, 'Log a use: Alcohol')).toBeFocused();
    await button(page, 'All uses of Alcohol').click();
    await axe();
    expect(await violations()).toEqual([]);
  });
}
