import {test, expect} from '@playwright/test';

test.use({serviceWorkers: 'block'});

const ZONE = 'Europe/Berlin';
const MONDAY = {date: '2026-12-21', zone: ZONE, list: {items: [{name: 'Magnesium'}]}};
const MARK = {kind: 'mark', about: 'magnesium 2026-12-21', takenAt: '2026-12-21T08:00:00Z', detail: {planId: 'pl1', versionId: 'v1'}};
const USE = {kind: 'use', about: 'use-1', state: {amount: 1}, takenAt: '2026-12-21T08:05:00Z'};
const PRIVATE = {kind: 'private', about: 'private u-1', state: {at: '2026-12-21T08:00:00.000Z', amount: 2}, takenAt: '2026-12-21T08:05:00Z', detail: {of: 't2', place: 1, name: 'Alcohol', unit: 'drinks', use: null, zone: ZONE}};
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});

async function setup(page, now = '2026-12-21T09:00:00Z') {
  await page.clock.install({time: new Date(now)});
  await page.route('**/api/**', route => json(route, 200, []));
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: ZONE}));
}

async function open(page) {
  await page.goto('/');
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
}

const device = (page, name, ...args) => page.evaluate(([fn, given]) => import('/js/pending.js').then(p => p[fn](...given)), [name, args]);
const mark = (page, state, more = {}) => device(page, 'keep', {...MARK, state, ...more});
const WEIGHT = {kind: 'weigh', about: 'weigh 2026-12-21', takenAt: '2026-12-21T06:10:00Z', detail: {date: '2026-12-21', zone: ZONE}};
const weight = (page, kg, more = {}) => device(page, 'keep', {...WEIGHT, state: {kg, movedFrom: null}, ...more});
const lines = page => device(page, 'list', ['mark', 'use', 'weigh']);

// Straight from the store, so no call of the app can have removed it on the way.
const stored = page => page.evaluate(() => new Promise((ok, no) => {
  const r = indexedDB.open('topend');
  r.onerror = () => no(r.error);
  r.onsuccess = () => {
    const q = r.result.transaction('lists').objectStore('lists').getAll();
    q.onsuccess = () => { r.result.close(); ok(q.result.map(x => x.date)); };
  };
}));

// Counts how often the app tells the shell that the list is gone.
const countDrops = page => page.route('**/js/shell.js', async route => {
  const res = await route.fetch();
  await route.fulfill({response: res, body: (await res.text()).replace('export function listDropped() {', "export function listDropped() { (window.drops ||= []).push('list');")});
});
const drops = page => page.evaluate(() => window.drops || []);

test('meals that waited in the old version are still listed after the upgrade (R78)', async ({page}) => {
  await setup(page);
  await page.route('**/old.html', route => route.fulfill({contentType: 'text/html', body: '<!doctype html><title>Old</title>'}));
  await page.goto('/old.html');
  await page.evaluate(() => new Promise((ok, no) => {
    const r = indexedDB.open('topend', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('unsent', {keyPath: 'id'});
    r.onsuccess = () => {
      const tx = r.result.transaction('unsent', 'readwrite');
      tx.objectStore('unsent').put({id: 'u1', kind: 'typed', photo: null, text: 'porridge', takenAt: '2026-12-21T07:05:00Z', keptAt: '2026-12-21T07:05:01Z'});
      tx.oncomplete = () => { r.result.close(); ok(); };
      tx.onerror = () => no(tx.error);
    };
  }));
  await open(page);
  await page.locator('.tab-log').filter({visible: true}).click();
  const list = page.getByRole('region', {name: 'Not sent yet'});
  await expect(list.locator('.s1-row')).toHaveCount(1);
  await expect(list).toContainText('“porridge”');
  expect(await device(page, 'keepList', MONDAY)).toBe(true);
});

test('a mark, a use and a meal wait together: Log a meal and Nutrition list only the meal (R78)', async ({page}) => {
  await setup(page);
  await open(page);
  await mark(page, 'done');
  await device(page, 'keep', USE);
  await device(page, 'keep', {kind: 'typed', text: 'an apple', takenAt: '2026-12-21T08:10:00Z'});
  expect(await device(page, 'list')).toHaveLength(3);
  const rows = page.getByRole('region', {name: 'Not sent yet'}).locator('.s1-row');
  await page.locator('.tab-log').filter({visible: true}).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('“an apple”');
  await page.getByRole('button', {name: 'Nutrition', exact: true}).filter({visible: true}).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('“an apple”');
  await device(page, 'dropPart', 'care');
  expect((await device(page, 'list')).map(r => r.kind)).toEqual(['typed']);
});

test('one line per item; back to what the service holds leaves none (R78)', async ({page}) => {
  await setup(page);
  await open(page);
  const first = await mark(page, 'done', {after: 'r0'});
  expect(await mark(page, 'skipped', {takenAt: '2026-12-21T08:30:00Z'})).toMatchObject({id: first.id, state: 'skipped', after: 'r0', takenAt: '2026-12-21T08:30:00Z'});
  expect(await lines(page)).toHaveLength(1);
  expect(await mark(page, null)).toBeNull();
  expect(await lines(page)).toHaveLength(0);
  await mark(page, {state: 'done', steps: {a: 1, b: 2}}, {before: 'open'});
  await mark(page, 'open');
  expect(await lines(page)).toHaveLength(0);
  expect(await mark(page, {steps: {b: 2, a: 1}, state: 'done'}, {before: {state: 'done', steps: {a: 1, b: 2}}})).toBeNull();
});

test('two quick taps leave one line with the last state', async ({page}) => {
  await setup(page);
  await open(page);
  await page.evaluate(m => import('/js/pending.js').then(p => Promise.all(['done', 'skipped'].map(state => p.keep({...m, state})))), MARK);
  expect((await lines(page)).map(l => l.state)).toEqual(['skipped']);
});

test('Done sent without an answer and then undone leaves a line that sends "not marked" and names the one before', async ({page}) => {
  await setup(page);
  await open(page);
  const done = await mark(page, 'done');
  expect(await device(page, 'sending', done.id)).toMatchObject({id: done.id, state: 'done'});
  const undone = await mark(page, null);
  expect(undone).toMatchObject({state: null, after: done.id});
  expect(undone.id).not.toBe(done.id);
  expect(await mark(page, null)).toMatchObject({id: undone.id, after: done.id});
  expect(await lines(page)).toHaveLength(1);
  await page.reload();
  expect(await device(page, 'sending', undone.id)).toMatchObject({state: null, after: done.id});
  await device(page, 'taken', undone.id);
  expect(await lines(page)).toHaveLength(0);
});

test('an answer that comes after the next change settles what the service holds', async ({page}) => {
  await setup(page);
  await open(page);
  const done = await mark(page, 'done');
  await device(page, 'sending', done.id);
  await mark(page, 'skipped');
  expect(await device(page, 'taken', done.id)).toMatchObject({state: 'skipped', before: 'done', after: done.id});
  expect(await mark(page, 'done')).toBeNull();
  const again = await mark(page, 'done');
  await device(page, 'sending', again.id);
  await mark(page, null);
  expect(await device(page, 'refused', again.id, 'gone')).toBeNull();
  expect(await lines(page)).toHaveLength(0);
});

test('a refused line keeps its reason and is not sent again; a new mark takes its place', async ({page}) => {
  await setup(page);
  await open(page);
  const line = await mark(page, 'done');
  await device(page, 'sending', line.id);
  await device(page, 'refused', line.id, 'notDue');
  await page.reload();
  expect(await lines(page)).toMatchObject([{id: line.id, refused: 'notDue'}]);
  expect(await device(page, 'sending', line.id)).toBeNull();
  const next = await mark(page, 'skipped');
  expect(next).toMatchObject({refused: '', after: null, state: 'skipped'});
  expect(next.id).not.toBe(line.id);
  expect(await lines(page)).toHaveLength(1);
  await device(page, 'discard', next.id);
  expect(await lines(page)).toHaveLength(0);
});

test('until Today lists private entries, one that waits puts nothing of itself there (R149)', async ({page}) => {
  await setup(page);
  await open(page);
  await device(page, 'keep', PRIVATE);
  await page.reload();
  await expect(page.locator('#s1-h')).toHaveText('Today');
  await expect(page.locator('#td-part')).toContainText('Log weight');
  await expect(page.locator('body')).not.toContainText(/Alcohol|drinks/);
});

test('two weights for one date leave one line, and a new one after a refusal names what the service holds now (R150)', async ({page}) => {
  await setup(page);
  await open(page);
  const first = await weight(page, 79.6, {after: 'w-1', before: {kg: 80, movedFrom: null}});
  expect(await weight(page, 79.4)).toMatchObject({id: first.id, after: 'w-1', state: {kg: 79.4}});
  expect(await lines(page)).toHaveLength(1);
  await device(page, 'sending', first.id);
  await device(page, 'refused', first.id, 'gone');
  const next = await weight(page, 79.4);
  expect(next).toMatchObject({refused: '', after: null});
  expect(next.id).not.toBe(first.id);
  expect(await lines(page)).toHaveLength(1);
});

for (const [part, left] of [['targets', ['mark', 'private', 'typed', 'use']], ['care', ['private', 'typed', 'weigh']], ['dependency', ['mark', 'typed', 'use', 'weigh']], ['goals', ['mark', 'private', 'typed', 'use', 'weigh']], ['all', ['typed']], ['meals', ['mark', 'private', 'typed', 'use', 'weigh']], ['sleep', ['mark', 'private', 'typed', 'use', 'weigh']]]) {
  test(`an erase of ${part} takes only its own waiting entries (R151)`, async ({page}) => {
    await setup(page);
    await open(page);
    await mark(page, 'done');
    await device(page, 'keep', USE);
    await weight(page, 79.6);
    await device(page, 'keep', PRIVATE);
    await device(page, 'keep', {kind: 'typed', text: 'an apple', takenAt: '2026-12-21T08:10:00Z'});
    await device(page, 'dropPart', part);
    expect((await device(page, 'list')).map(r => r.kind).sort()).toEqual(left);
  });
}

test('on opening: Monday’s list is there on Tuesday and gone on Wednesday, in the owner’s zone (R96, AE3)', async ({page}) => {
  await setup(page);
  await open(page);
  expect(await device(page, 'keepList', MONDAY)).toBe(true);
  await page.clock.setFixedTime(new Date('2026-12-22T22:59:00Z'));
  await page.reload();
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
  expect(await stored(page)).toEqual(['2026-12-21']);
  expect(await device(page, 'readList')).toEqual(MONDAY);
  await page.clock.setFixedTime(new Date('2026-12-22T23:00:01Z'));
  await page.reload();
  await expect(page.locator('.s1-app, .s1-in')).toBeVisible();
  expect(await stored(page)).toEqual([]);
  expect(await device(page, 'keepList', MONDAY)).toBe(false);
});

test('reading the list removes it first when its time is over', async ({page}) => {
  await setup(page);
  await open(page);
  await device(page, 'keepList', MONDAY);
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  expect(await device(page, 'readList')).toBeNull();
  expect(await stored(page)).toEqual([]);
});

test('on return from the background the list goes and the shell hears of it once (R96)', async ({page}) => {
  await setup(page);
  await countDrops(page);
  await open(page);
  await device(page, 'keepList', MONDAY);
  const back = () => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange', {bubbles: true})); });
  await page.clock.setFixedTime(new Date('2026-12-22T20:00:00Z'));
  await back();
  expect(await device(page, 'readList')).toEqual(MONDAY);
  expect(await drops(page)).toEqual([]);
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  await back();
  expect(await drops(page)).toEqual(['list']);
  await expect.poll(() => stored(page)).toEqual([]);
  expect(await drops(page)).toEqual(['list']);
});

test('the app stays open over midnight: the list goes by itself (R96)', async ({page}) => {
  await setup(page, '2026-12-22T22:30:00Z');
  await countDrops(page);
  await open(page);
  await device(page, 'keepList', MONDAY);
  await page.clock.runFor(20 * 60000);
  expect(await stored(page)).toEqual(['2026-12-21']);
  await page.clock.runFor(11 * 60000);
  await expect.poll(() => stored(page)).toEqual([]);
  expect(await drops(page)).toEqual(['list']);
});

test('the day after ends on time when the clocks change', async ({page}) => {
  await setup(page, '2026-03-28T12:00:00Z');
  await open(page);
  await device(page, 'keepList', {...MONDAY, date: '2026-03-28'});
  await page.clock.setFixedTime(new Date('2026-03-29T21:59:00Z'));
  expect(await device(page, 'readList')).not.toBeNull();
  await page.clock.setFixedTime(new Date('2026-03-29T22:00:00Z'));
  expect(await device(page, 'readList')).toBeNull();
});

test('with device storage off a mark waits until the app closes, and no list is kept (R78, R96)', async ({page}) => {
  await page.addInitScript(() => { indexedDB.open = () => { throw new Error('storage off'); }; });
  await setup(page);
  await open(page);
  const line = await mark(page, 'done');
  expect(line).toMatchObject({unstored: true, state: 'done'});
  expect(await mark(page, 'skipped')).toMatchObject({id: line.id, state: 'skipped'});
  expect(await lines(page)).toHaveLength(1);
  expect(await mark(page, null)).toBeNull();
  expect(await lines(page)).toHaveLength(0);
  await mark(page, 'done');
  expect(await device(page, 'keepList', MONDAY)).toBe(false);
  expect(await device(page, 'readList')).toBeNull();
  await page.reload();
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
  expect(await lines(page)).toHaveLength(0);
});
