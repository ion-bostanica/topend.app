import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import {withPolicy} from './csp.js';

// The device stands in another zone than the profile, so a time read in the device's zone shows.
test.use({serviceWorkers: 'block', timezoneId: 'America/New_York'});

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const NOW = '2026-12-28T12:20:00Z', ZONE = 'Europe/Berlin', KEY = 'zq-invented-key-7731';
const STATES = JSON.parse(fs.readFileSync(new URL('./fixtures/garmin.json', import.meta.url), 'utf8'));
const PLANS = JSON.parse(fs.readFileSync(new URL('./fixtures/plans.json', import.meta.url), 'utf8'));
const PROFILE = {id: 'p1', heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: ZONE, savedAt: '2026-12-20T08:00:00Z'};
const day = {plannedActivityKcal: 300, proteinGPerKg: 1.8, fatGPerKg: 1};
const CURRENT = {id: 's0', effectiveFrom: '2026-12-20', dailyLivingFactor: 1.2, hard: day, easy: day, rest: day, week: Array(7).fill('easy'), goalPhase: 'staySteady', phaseShares: {loseFat: -0.2, getStronger: 0.1, staySteady: 0}, fastingWindows: [], edited: [], savedAt: '2026-12-20T08:00:00Z'};
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
const LAST = 'today at 07:00', PLAN = 'Every morning from 07:00, and when you press Sync now';

// `answer['<method> <path>']` replaces the answers of that address; `answer.GET` those of the state.
async function setup(page, state = 'connect', change = {}) {
  await page.clock.setFixedTime(new Date(NOW));
  const service = {state: {...STATES[state], ...change}, erases: [], calls: [], reads: 0, answer: {}};
  const set = service.set = more => { service.state = {...service.state, ...more}; return service.state; };
  const DOES = {
    'POST key': ({lastDay, firstDay}) => [200, set({connected: true, lastDay, trouble: null, ...(firstDay ? {firstDay, stoppedBy: null, running: true} : {})})],
    'DELETE key': () => { set({connected: false, lastDay: null, running: false, trouble: null}); return [204]; },
    'POST first-day': ({firstDay}) => [200, set({firstDay, stoppedBy: null, running: true, reachedDay: '2026-12-27'})],
    'POST sync': () => [202, set({running: true})],
  };
  const answers = {me: {email: 'owner@example.com'}, 'nutrition/profile': PROFILE, 'nutrition/settings': {current: CURRENT, defaults: []}, 'nutrition/settings/history': [CURRENT], 'nutrition/targets?*': [], 'nutrition/days?*': [],
    'nutrition/ai-error': {photo: {count: 0}, typed: {count: 0}}, 'data/backup-copy': {lastCopy: NOW, late: false}, 'care/plans': {today: '2026-12-28', zone: ZONE, plans: []}, planning: PLANS['week-none'], 'planning/rules': {rules: []}};
  for (const [at, body] of Object.entries(answers)) await page.route(`**/api/${at}`, route => json(route, 200, body));
  await page.route('**/api/data/erases', route => json(route, 200, service.erases));
  await page.route('**/api/data/erases/*/undo', route => { service.erases = []; set({hasRecords: true}); return json(route, 200, {}); });
  await page.route('**/api/nutrition/data/**', route => {
    const part = new URL(route.request().url()).pathname.split('/').pop(), made = {id: 'e1', part, erasedAt: NOW, deleteAt: '2027-01-04T12:20:00Z'};
    service.erases = [{...made, state: 'waiting', added: {plans: [], bodyData: false, meals: 0, days: 0}}];
    set({stoppedBy: 'erase', hasRecords: false, running: false, reachedDay: null, trouble: null, ...(part === 'all' ? {connected: false, lastDay: null} : {})});
    return json(route, 200, {...made, erased: {watchDays: 3}});
  });
  await page.route('**/api/wearable/days?*', route => {
    const q = new URL(route.request().url()).searchParams, days = [];
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += 86400000) days.push({date: new Date(at).toISOString().slice(0, 10), savedAt: null, complete: false, night: null, napMin: null, hrv: null, bodyBattery: null, restingHeartRate: null, activities: []});
    return json(route, 200, days);
  });
  await page.route('**/api/wearable/garmin', route => {
    service.reads++;
    return service.answer.GET ? service.answer.GET(route) : json(route, 200, service.state);
  });
  await page.route('**/api/wearable/garmin/*', route => {
    const req = route.request(), what = `${req.method()} ${new URL(req.url()).pathname.split('/').pop()}`, body = req.postData() ? req.postDataJSON() : undefined;
    service.calls.push(body ? [what, body] : [what]);
    const work = () => DOES[what](body);
    if (service.answer[what]) return service.answer[what](route, work);
    const [status, told] = work();
    return told ? json(route, status, told) : route.fulfill({status});
  });
  return service;
}

const go = (page, name) => page.getByRole('button', {name, exact: true}).filter({visible: true}).first().click();
async function openSettings(page) {
  await go(page, 'More');
  await page.getByRole('button', {name: /^Settings/}).click();
  await expect(page.locator('#ga-h')).toBeVisible();
  await expect(page.locator('#se-part [aria-busy="true"]')).toHaveCount(0);
}
async function open(page, state, change) {
  const service = await setup(page, state, change);
  await page.goto('/');
  await openSettings(page);
  return service;
}
const block = page => page.getByRole('region', {name: 'Garmin', exact: true});
const part = page => page.locator('#se-garmin');
const sheet = page => page.getByRole('dialog');
const press = (page, name) => block(page).getByRole('button', {name, exact: true}).click();
const pressIn = (page, name) => sheet(page).getByRole('button', {name, exact: true}).click();
const message = page => page.locator('.te-toast--done');
const says = (page, term) => block(page).locator('.te-lines > div').filter({has: page.locator('dt', {hasText: new RegExp(`^${term}$`)})}).locator('dd');
const refuse = (status, code) => route => json(route, status, {code});
async function fill(page, key = KEY, ends = '2027-12-20') {
  await page.getByLabel('Garmin key', {exact: true}).fill(key);
  await page.getByLabel('Last day of the key').fill(ends);
}
async function connect(page) {
  await fill(page);
  await press(page, 'Connect Garmin');
}
async function kept(page) {
  await expect(page.getByLabel('Garmin key', {exact: true})).toHaveValue(KEY);
  await expect(page.getByLabel('Last day of the key')).toHaveValue('2027-12-20');
  await expect(page.getByLabel('First day to fetch')).toHaveValue('2025-12-28');
  await expect(block(page).getByRole('button', {name: 'Connect Garmin'})).not.toHaveAttribute('aria-disabled', 'true');
}

// ---------- each drawn state, at both widths and in both palettes ----------
const DRAWN = {
  connect: {state: 'connect', act: async page => {
    await expect(block(page)).toContainText('TopEnd reads your sleep, recovery and activities with a key you make in Garmin. It never sees your Garmin password.');
    await expect(block(page)).not.toContainText('The last sync');
    await expect(block(page).getByRole('link', {name: 'the key page in Garmin Connect'})).toHaveAttribute('href', 'https://connect.garmin.com/app/settings/personalApiToken');
    for (const [label, hint] of [['Garmin key', 'TopEnd keeps it in its encrypted database and never shows it again.'], ['Last day of the key', 'As Garmin shows it. TopEnd reminds you in Settings and under Body.'], ['First day to fetch', 'One year back to start with. An earlier day can be set later.']]) await expect(page.getByLabel(label)).toHaveAccessibleDescription(hint);
    await expect(page.getByLabel('Garmin key', {exact: true})).toHaveAttribute('type', 'password');
    await expect(page.getByLabel('First day to fetch')).toHaveValue('2025-12-28');
  }},
  'connect-errors': {state: 'connect', act: async (page, service) => {
    await page.getByLabel('First day to fetch').fill('');
    await press(page, 'Connect Garmin');
    await expect(page.getByLabel('Garmin key', {exact: true})).toBeFocused();
    for (const [label, text] of [['Garmin key', /Paste the key from Garmin\./], ['Last day of the key', /Enter the last day Garmin shows for the key\./], ['First day to fetch', /Pick the first day to fetch\./]]) {
      await expect(page.getByLabel(label)).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByLabel(label)).toHaveAccessibleDescription(text);
    }
    expect(service.calls).toEqual([]);
  }},
  checking: {state: 'connect', act: async (page, service) => {
    service.answer['POST key'] = () => {};
    await connect(page);
    const button = block(page).getByRole('button', {name: 'Checking the key with Garmin'});
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#live')).toHaveText('Checking the key with Garmin.');
    await page.keyboard.press('Enter');
    await page.getByLabel('Garmin key', {exact: true}).press('Enter');
    expect(service.calls).toHaveLength(1);
  }},
  'connect-refused': {state: 'connect', act: async (page, service) => {
    service.answer['POST key'] = refuse(422, 'refused');
    await connect(page);
    await expect(page.getByLabel('Garmin key', {exact: true})).toHaveAccessibleDescription(/Garmin does not accept this key\. Copy it again, or make a new one\./);
    await expect(page.getByLabel('Garmin key', {exact: true})).toBeFocused();
    await kept(page);
  }},
  'connect-down': {state: 'connect', act: async (page, service) => {
    service.answer['POST key'] = refuse(503, 'unreachable');
    await connect(page);
    await expect(block(page).getByRole('alert')).toHaveText('Garmin could not be reachedNothing is saved, and your entries stay here. Try again in a few minutes.');
    await kept(page);
  }},
  connected: {state: 'connected', act: async page => {
    await expect(says(page, 'Sync')).toHaveText(PLAN);
    await expect(says(page, 'Last sync that worked')).toHaveText(LAST);
    await expect(says(page, 'First day')).toHaveText('28 Dec 2025');
    await expect(says(page, 'Last day of the key')).toHaveText('1 Dec 2027');
    await expect(block(page).getByRole('button')).toHaveText(['Sync now', 'Enter a new key', 'Set an earlier first day', 'Remove the key']);
  }},
  'connected-first': {state: 'connected-first', change: {reachedDay: '2026-08-30'}, act: async page => {
    await expect(says(page, 'Sync')).toHaveText('Fetching earlier days, back to 30 Aug 2026 so far');
    await expect(block(page).getByRole('button', {name: 'Sync now'})).not.toHaveAttribute('aria-disabled', 'true');
  }},
  'connected-failed': {state: 'connected-failed', change: {lastSyncAt: '2026-12-27T06:05:00Z'}, act: async page => {
    await expect(says(page, 'Sync')).toHaveText('Garmin could not be reached; TopEnd tries again in an hour');
    await expect(says(page, 'Last sync that worked')).toHaveText('yesterday at 07:05');
  }},
  'connected-part': {state: 'connected-part', act: async page => {
    await expect(says(page, 'Sync')).toHaveText('Activities could not be read; TopEnd tries again in an hour');
  }},
  'connected-limited': {state: 'connected-limited', act: async page => {
    await expect(says(page, 'Sync')).toHaveText('Garmin asks to wait; TopEnd goes on at 14:05');
    await expect(block(page).getByRole('button', {name: 'Sync now'})).toHaveCount(0);
  }},
  'connected-ends': {state: 'connected-ends', act: async page => {
    await expect(page.getByRole('region', {name: 'Your Garmin key ends soon'})).toContainText('Its last day is Fri 8 Jan 2027. Make a new one in Garmin and enter it here straight away: Garmin may end the old key when you make the new one.');
    await expect(part(page).getByRole('button', {name: 'Enter a new key'})).toHaveCount(1);
  }},
  'connected-refused': {state: 'connected-refused', act: async page => {
    await expect(page.getByRole('region', {name: 'Garmin does not accept the key'})).toContainText('It has ended or was removed in Garmin. Make a new one and enter it here. What is saved stays.');
    await expect(says(page, 'Sync')).toHaveText('Not syncing: Garmin does not accept the key');
    await expect(part(page).getByRole('button')).toHaveText(['Enter a new key', 'Remove the key']);
  }},
  'new-key': {state: 'connected', act: async page => {
    await press(page, 'Enter a new key');
    await expect(sheet(page).getByRole('heading', {name: 'A new Garmin key'})).toBeVisible();
    await expect(sheet(page)).toContainText('Copy it into the field here straight away: Garmin may end the old key when you make a new one.');
    await expect(sheet(page).getByLabel('First day to fetch')).toHaveCount(0);
  }},
  'first-day': {state: 'connected', act: async page => {
    await press(page, 'Set an earlier first day');
    await expect(sheet(page)).toContainText('Now it is 28 Dec 2025. TopEnd fetches the days in between. Days it has saved stay as they are.');
    await expect(sheet(page).getByLabel('First day to fetch')).toHaveAttribute('max', '2025-12-27');
  }},
  'remove-key': {state: 'connected', act: async page => {
    await press(page, 'Remove the key');
    await expect(sheet(page)).toContainText('The sync stops. Your saved nights and activities stay.');
    await expect(sheet(page)).toContainText('TopEnd deletes the key at once; encrypted backups keep it, normally for seven days. Remove it in Garmin Connect too, so that it opens nothing any more.');
  }},
  stopped: {state: 'stopped', act: async page => {
    await expect(says(page, 'Sync')).toHaveText('Stopped, since you erased sleep and training');
    await expect(block(page).getByRole('button')).toHaveText(['Start again', 'Enter a new key', 'Remove the key']);
  }},
};

for (const width of [375, 1440]) {
  for (const colorScheme of ['dark', 'light']) {
    for (const [name, {state, change, act}] of Object.entries(DRAWN)) {
      test(`${name} at ${width}, ${colorScheme}: as drawn, WCAG 2.2 AA, under the production header (R39, R110 to R116, R122)`, async ({page}) => {
        await page.setViewportSize({width, height: 900});
        await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
        const violations = await withPolicy(page), service = await open(page, state, change);
        await act(page, service);
        expect(await page.locator('dialog button, dialog input, #se-garmin button, #se-garmin input').evaluateAll(all => all.map(el => el.getBoundingClientRect()).filter(r => Math.min(r.width, r.height) < 44).length)).toBe(0);
        const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
        expect(result.violations.map(v => `${v.id}: ${v.nodes.map(x => x.target.join(' ')).join(', ')}`)).toEqual([]);
        expect(await page.evaluate(() => { const m = document.querySelector('.s1-main'); return [document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth]; })).toEqual([0, 0]);
        expect(await violations()).toEqual([]);
      });
    }
  }
}

// ---------- connecting ----------
test('connecting sends the key once, asks again while the sync runs, and says so when today and yesterday are here (R110, R113)', async ({page}) => {
  const service = await open(page, 'connect');
  await connect(page);
  await expect(block(page).getByRole('button', {name: 'Syncing with Garmin'})).toHaveAttribute('aria-disabled', 'true');
  await expect(says(page, 'Last sync that worked')).toHaveText('None yet');
  await expect(page.locator('#s1-h')).toBeFocused();
  expect(service.calls).toEqual([['POST key', {key: KEY, lastDay: '2027-12-20', firstDay: '2025-12-28'}]]);
  const before = service.reads;
  await expect.poll(() => service.reads).toBeGreaterThan(before);
  await expect(message(page)).toHaveCount(0);
  service.set({reachedDay: '2026-12-27', hasRecords: true});
  await expect(message(page)).toContainText('Garmin is connectedToday and yesterday are here. Earlier days follow by themselves.');
  await expect(says(page, 'Sync')).toHaveText('Fetching earlier days, back to 27 Dec 2026 so far');
  service.set({running: false, reachedDay: null, lastSyncAt: NOW});
  await expect(says(page, 'Last sync that worked')).toHaveText('today at 13:20');
  await expect(says(page, 'Sync')).toHaveText(PLAN);
  const ended = service.reads;
  await page.waitForTimeout(2500);
  expect(service.reads).toBe(ended);
});

test('the state is not asked for once Settings is left', async ({page}) => {
  const service = await open(page, 'connected-first');
  await expect.poll(() => service.reads).toBeGreaterThan(1);
  await go(page, 'More');
  await expect(page.getByRole('heading', {level: 1, name: 'More'})).toBeVisible();
  const left = service.reads;
  await page.waitForTimeout(2500);
  expect(service.reads).toBe(left);
});

test('a first piece that fails says how the sync stands, not that the days are here (R39)', async ({page}) => {
  const service = await open(page, 'connect');
  await connect(page);
  await expect(block(page).getByRole('button', {name: 'Syncing with Garmin'})).toBeVisible();
  service.set({running: false, trouble: 'unreachable', againAt: '2026-12-28T13:20:00Z'});
  await expect(message(page)).toContainText('Garmin is connectedGarmin could not be reached; TopEnd tries again in an hour.');
});

for (const [what, change, said] of [
  ['of which a measure failed', {reachedDay: '2026-12-27', trouble: 'part', missing: ['sleep', 'bodyBattery']}, 'Garmin is connectedSleep and Body Battery could not be read; TopEnd tries again in an hour.'],
  ['that came whole before an earlier day failed', {reachedDay: '2026-11-27', lastSyncAt: '2026-12-28T12:19:00Z', trouble: 'part', missing: ['sleep']}, 'Garmin is connectedToday and yesterday are here. Earlier days follow by themselves.'],
]) {
  test(`a first piece ${what} is told as it is (R39, R113, R115)`, async ({page}) => {
    const service = await open(page, 'connect');
    await connect(page);
    await expect(block(page).getByRole('button', {name: 'Syncing with Garmin'})).toBeVisible();
    service.set({running: false, hasRecords: true, againAt: '2026-12-28T13:20:00Z', ...change});
    await expect(message(page)).toContainText(said);
  });
}

for (const [what, ends, text] of [['over', '2026-12-27', /That day is over\. Make a new key in Garmin\./], ['too far', '2027-12-30', /One year is the longest\. Enter the day Garmin shows\./]]) {
  test(`a last day that is ${what} is said at its field and sends nothing (R110)`, async ({page}) => {
    const service = await open(page, 'connect');
    await fill(page, KEY, ends);
    await press(page, 'Connect Garmin');
    await expect(page.getByLabel('Last day of the key')).toBeFocused();
    await expect(page.getByLabel('Last day of the key')).toHaveAccessibleDescription(text);
    await expect(page.getByLabel('Garmin key', {exact: true})).toHaveValue(KEY);
    expect(service.calls).toEqual([]);
  });
}

test('without a connection the block says so and keeps what was typed, also across the reconnect (R110)', async ({page, context}) => {
  const service = await open(page, 'connect');
  await fill(page);
  await context.setOffline(true);
  await expect(block(page)).toContainText('No connection. What you enter stays here.');
  await press(page, 'Connect Garmin');
  await expect(block(page).getByRole('alert')).toContainText('Nothing is saved, and your entries stay here. Try again when you’re back online.');
  await kept(page);
  expect(service.calls).toEqual([]);
  await context.setOffline(false);
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
  await expect(block(page)).not.toContainText('What you enter stays here.');
  await kept(page);
});

for (const [what, saved] of [['was saved', true], ['was not saved', false]]) {
  test(`a connection that breaks while connecting: the state is read before anything is said, and the key ${what} (R110)`, async ({page}) => {
    const service = await open(page, 'connect');
    service.answer['POST key'] = (route, work) => {
      if (saved) { work(); service.set({running: false, lastSyncAt: NOW}); }
      return route.abort('timedout');
    };
    await connect(page);
    if (saved) {
      await expect(message(page)).toContainText('Garmin is connectedToday and yesterday are here.');
      await expect(page.getByLabel('Garmin key', {exact: true})).toHaveCount(0);
    } else {
      await expect(block(page).getByRole('alert')).toHaveText('TopEnd can’t reach its serverNothing is saved, and your entries stay here. Try again in a few minutes.');
      await kept(page);
    }
    expect(service.calls).toHaveLength(1);
  });
}

test('without an answer to the key and to the state the block claims neither', async ({page}) => {
  const service = await open(page, 'connect');
  service.answer['POST key'] = route => { service.answer.GET = r => r.abort('connectionrefused'); return route.abort('timedout'); };
  await connect(page);
  await expect(block(page).getByRole('alert')).toContainText('TopEnd can’t tell yet whether the key is saved.');
  await kept(page);
});

test('the key is in no storage, no address, no message and not in the page after it was saved (R12, R111)', async ({page}) => {
  const addresses = [], logs = [];
  page.on('request', r => addresses.push(r.url()));
  page.on('console', m => logs.push(m.text()));
  const service = await open(page, 'connect');
  await connect(page);
  await expect(block(page).getByRole('button', {name: 'Syncing with Garmin'})).toBeVisible();
  service.set({running: false, lastSyncAt: NOW});
  await expect(message(page)).toContainText('Garmin is connected');
  await press(page, 'Enter a new key');
  await expect(sheet(page).getByLabel('Garmin key', {exact: true})).toHaveValue('');
  await fill(page, KEY, '2027-12-21');
  await pressIn(page, 'Save the new key');
  await expect(message(page)).toContainText('The new key is saved');
  const left = await page.evaluate(async () => {
    const all = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
    const out = [document.documentElement.outerHTML, location.href, JSON.stringify(localStorage), JSON.stringify(sessionStorage), document.cookie, ...[...document.querySelectorAll('input')].map(el => el.value)];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).matchAll()) out.push(await r.text());
    for (const {name} of await indexedDB.databases()) {
      const db = await all(indexedDB.open(name));
      for (const s of db.objectStoreNames) out.push(JSON.stringify(await all(db.transaction(s).objectStore(s).getAll())));
      db.close();
    }
    return out.join('\n');
  });
  expect(left).not.toContain(KEY);
  expect([...addresses, ...logs].join('\n')).not.toContain(KEY);
  expect(service.calls.map(([, body]) => body.key)).toEqual([KEY, KEY]);
});

test('a key typed and not sent is gone after leaving Settings and coming back', async ({page}) => {
  await open(page, 'connect');
  await fill(page);
  await openSettings(page);
  await expect(page.getByLabel('Garmin key', {exact: true})).toHaveValue('');
});

// ---------- the key's end, the kinds and the times ----------
for (const [ends, title, count] of [['2027-01-11', 'Your Garmin key ends soon', 1], ['2027-01-12', 'Your Garmin key ends soon', 0], ['2026-12-27', 'Your Garmin key has ended', 1]]) {
  test(`a key whose last day is ${ends}: "${title}" ${count ? 'shows' : 'does not show'} (R112)`, async ({page}) => {
    await open(page, 'connected', {lastDay: ends});
    await expect(says(page, 'Sync')).toBeVisible();
    await expect(page.getByRole('region', {name: title})).toHaveCount(count);
  });
}

test('several kinds are named together, and a wait until another day names the day (R115, R116)', async ({page}) => {
  const service = await open(page, 'connected-part', {missing: ['hrv', 'bodyBattery', 'activities']});
  await expect(says(page, 'Sync')).toHaveText('Heart rate variability, Body Battery and activities could not be read; TopEnd tries again in an hour');
  service.set({trouble: 'limited', missing: [], againAt: '2026-12-28T23:30:00Z'});
  await openSettings(page);
  await expect(says(page, 'Sync')).toHaveText('Garmin asks to wait; TopEnd goes on Tue 29 Dec at 00:30');
});

test('the times stand in the profile’s zone, not the device’s (R10)', async ({page}) => {
  await open(page, 'connected', {zone: 'Pacific/Auckland', lastSyncAt: '2026-12-28T10:30:00Z'});
  await expect(says(page, 'Last sync that worked')).toHaveText('yesterday at 23:30');
});

// ---------- Sync now ----------
for (const [what, change, said, line] of [
  ['worked', {lastSyncAt: '2026-12-28T12:19:00Z'}, 'SyncedToday and yesterday are as Garmin has them now.', PLAN],
  ['failed', {trouble: 'unreachable'}, 'Not syncedGarmin could not be reached; TopEnd tries again in an hour.', 'Garmin could not be reached; TopEnd tries again in an hour'],
  ['got a part', {trouble: 'part', missing: ['sleep']}, 'Not syncedSleep could not be read; TopEnd tries again in an hour.', 'Sleep could not be read; TopEnd tries again in an hour'],
]) {
  test(`Sync now that ${what} (R39, R115)`, async ({page}) => {
    const service = await open(page, 'connected');
    await press(page, 'Sync now');
    await expect(block(page).getByRole('button', {name: 'Syncing with Garmin'})).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => service.calls).toEqual([['POST sync']]);
    service.set({...change, running: false});
    await expect(message(page)).toContainText(said);
    await expect(says(page, 'Sync')).toHaveText(line);
    await expect(block(page).getByRole('button', {name: 'Sync now'})).toBeFocused();
    expect(service.calls).toHaveLength(1);
  });
}

for (const [code, change, line] of [
  ['limited', {trouble: 'limited', againAt: '2026-12-28T13:05:00Z'}, 'Garmin asks to wait; TopEnd goes on at 14:05'],
  ['stopped', {stoppedBy: 'erase', hasRecords: false}, 'Stopped, since you erased sleep and training'],
]) {
  test(`Sync now answered with "${code}", from another device: the block shows what the service says (R116, R122)`, async ({page}) => {
    const service = await open(page, 'connected');
    service.answer['POST sync'] = route => { service.set(change); return json(route, 409, {code}); };
    await press(page, 'Sync now');
    await expect(message(page)).toContainText(`Not synced${line}.`);
    await expect(says(page, 'Sync')).toHaveText(line);
    await expect(block(page).getByRole('button', {name: 'Sync now'})).toHaveCount(0);
    await expect(page.locator('#s1-h')).toBeFocused();
  });
}

test('Sync now without the server says so, and the button is back', async ({page}) => {
  const service = await open(page, 'connected');
  service.answer['POST sync'] = route => route.abort('connectionrefused');
  await press(page, 'Sync now');
  await expect(message(page)).toContainText('Not syncedTopEnd can’t reach its server. Try again.');
  await expect(block(page).getByRole('button', {name: 'Sync now'})).not.toHaveAttribute('aria-disabled', 'true');
});

// ---------- the sheets ----------
test('a new key asks for no first day and the sync goes on; the sheet gives the focus back (R112)', async ({page}) => {
  const service = await open(page, 'connected-refused'), opener = part(page).getByRole('button', {name: 'Enter a new key'});
  await opener.click();
  await pressIn(page, 'Cancel');
  await expect(opener).toBeFocused();
  await opener.click();
  await fill(page);
  await pressIn(page, 'Save the new key');
  await expect(message(page)).toContainText('The new key is savedThe sync goes on.');
  await expect(sheet(page)).toHaveCount(0);
  await expect(says(page, 'Last day of the key')).toHaveText('20 Dec 2027');
  await expect(opener).toBeFocused();
  expect(service.calls).toEqual([['POST key', {key: KEY, lastDay: '2027-12-20'}]]);
});

test('a new key that Garmin refuses keeps its sheet and its fields (R110)', async ({page}) => {
  const service = await open(page, 'connected');
  service.answer['POST key'] = refuse(422, 'refused');
  await press(page, 'Enter a new key');
  await fill(page);
  await pressIn(page, 'Save the new key');
  await expect(sheet(page).getByLabel('Garmin key', {exact: true})).toHaveAccessibleDescription(/Garmin does not accept this key/);
  await expect(sheet(page).getByLabel('Garmin key', {exact: true})).toHaveValue(KEY);
  await expect(sheet(page).getByLabel('Last day of the key')).toHaveValue('2027-12-20');
});

test('only an earlier first day is taken, and then the days in between are fetched (R113)', async ({page}) => {
  const service = await open(page, 'connected');
  await press(page, 'Set an earlier first day');
  const input = sheet(page).getByLabel('First day to fetch');
  await input.fill('2026-01-05');
  await pressIn(page, 'Start fetching');
  expect(await input.evaluate(el => el.validity.rangeOverflow)).toBe(true);
  await expect(sheet(page)).toBeVisible();
  expect(service.calls).toEqual([]);
  await input.fill('2025-06-01');
  await pressIn(page, 'Start fetching');
  await expect(message(page)).toContainText('Fetching startedTopEnd goes back to 1 Jun 2025 by itself.');
  await expect(says(page, 'First day')).toHaveText('1 Jun 2025');
  expect(service.calls).toEqual([['POST first-day', {firstDay: '2025-06-01'}]]);
});

test('a first day that cannot be sent stays in its sheet, with the reason', async ({page}) => {
  const service = await open(page, 'connected');
  service.answer['POST first-day'] = route => route.abort('connectionrefused');
  await press(page, 'Set an earlier first day');
  await sheet(page).getByLabel('First day to fetch').fill('2025-06-01');
  await pressIn(page, 'Start fetching');
  await expect(sheet(page).getByLabel('First day to fetch')).toHaveAccessibleDescription(/TopEnd can’t reach its server\. Try again\./);
  await expect(sheet(page).getByLabel('First day to fetch')).toHaveValue('2025-06-01');
});

test('removing the key is asked once; then the connect form stands with the last sync’s time (R111)', async ({page}) => {
  const service = await open(page, 'connected');
  await press(page, 'Remove the key');
  await pressIn(page, 'Keep it');
  await expect(block(page).getByRole('button', {name: 'Remove the key'})).toBeFocused();
  expect(service.calls).toEqual([]);
  await press(page, 'Remove the key');
  await pressIn(page, 'Remove the key');
  await expect(message(page)).toContainText('Key removedThe sync is stopped. What is saved stays.');
  await expect(block(page)).toContainText(`What is saved stays. The last sync was ${LAST}.`);
  await expect(page.getByLabel('First day to fetch')).toHaveValue('2025-12-28');
  await expect(page.locator('#s1-h')).toBeFocused();
  expect(service.calls).toEqual([['DELETE key']]);
});

test('a key that could not be removed is still there, and the message says so', async ({page}) => {
  const service = await open(page, 'connected');
  service.answer['DELETE key'] = route => json(route, 503, {});
  await press(page, 'Remove the key');
  await pressIn(page, 'Remove the key');
  await expect(message(page)).toContainText('Key not removed');
  await expect(says(page, 'Sync')).toHaveText(PLAN);
});

// ---------- stopped ----------
async function startAgain(page, service) {
  await press(page, 'Start again');
  await expect(sheet(page).getByRole('heading', {name: 'Start the sync again'})).toBeVisible();
  const input = sheet(page).getByLabel('First day to fetch');
  await expect(input).toHaveValue('2025-12-28');
  await expect(input).toHaveAttribute('max', '2026-12-28');
  await input.fill('2026-12-01');
  await pressIn(page, 'Start fetching');
  await expect(message(page).filter({hasText: 'Fetching started'})).toContainText('TopEnd goes back to 1 Dec 2026 by itself.');
  await expect(block(page).getByRole('button', {name: 'Start again'})).toHaveCount(0);
  expect(service.calls.at(-1)).toEqual(['POST first-day', {firstDay: '2026-12-01'}]);
}

test('stopped by a restore says so, and starts again with a first day (R122)', async ({page}) => {
  const service = await open(page, 'stopped-restore');
  await expect(says(page, 'Sync')).toHaveText('Stopped, since a backup was restored');
  await press(page, 'Start again');
  await expect(sheet(page)).not.toContainText('undo the erase');
  await page.keyboard.press('Escape');
  await startAgain(page, service);
});

test('stopped by an erase, it stays stopped after a new key, and starts again with a first day (R122)', async ({page}) => {
  const service = await open(page, 'stopped');
  await press(page, 'Enter a new key');
  await fill(page);
  await pressIn(page, 'Save the new key');
  await expect(message(page)).toContainText('The new key is savedThe sync is still stopped: start it again above.');
  await expect(says(page, 'Sync')).toHaveText('Stopped, since you erased sleep and training');
  await press(page, 'Start again');
  await expect(sheet(page)).toContainText('If you also undo the erase, days fetched since keep their newer record.');
  await page.keyboard.press('Escape');
  await startAgain(page, service);
});

async function erase(page, name, action) {
  await page.getByRole('button', {name: 'Erase my data'}).click();
  await sheet(page).getByRole('radio', {name}).check();
  await pressIn(page, action);
  await pressIn(page, action);
  await expect(message(page)).toContainText('You can undo it until');
}
const undo = page => page.getByRole('button', {name: /^Undo erasing/}).click();

test('an erase of sleep and training stops the block, and an undo says that it is still stopped (R122)', async ({page}) => {
  const service = await open(page, 'connected');
  await erase(page, 'Sleep and training', 'Erase sleep and training');
  await expect(says(page, 'Sync')).toHaveText('Stopped, since you erased sleep and training');
  await undo(page);
  await expect(message(page)).toContainText('UndoneYour nights and activities are back. The sync is still stopped: start it again above.');
  await startAgain(page, service);
});

test('after an erase of everything the key is deleted, and an undo asks to connect again (R122)', async ({page}) => {
  await open(page, 'connected');
  await erase(page, 'Everything', 'Erase everything');
  await expect(block(page)).toContainText('The key is deleted, and nothing is fetched until you connect again.');
  await undo(page);
  await expect(message(page)).toContainText('UndoneThe records are back. Connect Garmin again to go on.');
  await expect(block(page)).toContainText(`What is saved stays. The last sync was ${LAST}.`);
});

// ---------- the way from Sleep and training ----------
for (const [state, name] of [['connected-refused', 'Enter a new key'], ['connected-ends', 'Enter a new key'], ['removed', 'Connect Garmin'], ['connect', 'Connect Garmin'], ['stopped-restore', 'Start again in Settings'], ['stopped', 'Open Settings']]) {
  test(`${name} on Sleep and training (${state}) leads to the Garmin heading at 375, in view and in focus, on a first and a later visit (R112, R122)`, async ({page}) => {
    await page.setViewportSize({width: 375, height: 700});
    await setup(page, state);
    await page.goto('/');
    for (const visit of ['first', 'later']) {
      await go(page, 'Body');
      await page.locator('#sl-part').getByRole('button', {name, exact: true}).click();
      await expect(page.locator('#ga-h'), visit).toBeFocused();
      await expect(part(page).locator('.te-row').first()).toBeAttached();
      await expect(page.locator('#ga-h')).toBeInViewport({ratio: 1});
      await expect(page.locator('#ga-h')).toBeFocused();
    }
  });
}

test('from Sleep and training to a slow Garmin block: an owner who has gone on to a field is left there', async ({page}) => {
  const service = await setup(page, 'connected-refused');
  await page.goto('/');
  await go(page, 'Body');
  await expect(page.locator('#sl-part').getByRole('button', {name: 'Enter a new key'})).toBeVisible();
  let answer;
  service.answer.GET = route => new Promise(ok => { answer = () => ok(json(route, 200, service.state)); });
  await go(page, 'Enter a new key');
  await expect(page.locator('#ga-h')).toBeFocused();
  await page.locator('#se-fold-fasting').click();
  await page.locator('#se-fw-hours').focus();
  answer();
  await expect(part(page).getByRole('button', {name: 'Enter a new key'})).toBeVisible();
  await expect(page.locator('#se-fw-hours')).toBeFocused();
});

test('Settings from More opens at its top, with the focus on its own heading', async ({page}) => {
  await page.setViewportSize({width: 375, height: 700});
  await open(page, 'connected');
  await expect(page.locator('#s1-h')).toBeFocused();
  expect(await page.locator('.s1-main').evaluate(el => el.scrollTop)).toBe(0);
});

// ---------- the answer itself ----------
test('a state that cannot be read says so and loads again; a sign-in that ended leaves nothing behind', async ({page}) => {
  const service = await setup(page, 'connected');
  service.answer.GET = route => json(route, 503, {});
  await page.goto('/');
  await openSettings(page);
  await expect(block(page)).toContainText('How the sync stands could not load.');
  delete service.answer.GET;
  await press(page, 'Load again');
  await expect(says(page, 'Sync')).toHaveText(PLAN);
  await press(page, 'Enter a new key');
  await fill(page);
  service.answer['POST key'] = route => json(route, 401, {});
  await pressIn(page, 'Save the new key');
  await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible();
  await expect(page.locator('dialog, .te-toast, #se-garmin')).toHaveCount(0);
});

test('a redraw while the sync runs keeps the focus and what is typed', async ({page}) => {
  const service = await open(page, 'connected-first');
  await page.locator('#se-fold-fasting').click();
  await page.locator('#se-fw-hours').fill('20');
  service.set({reachedDay: '2026-06-02'});
  await expect(says(page, 'Sync')).toContainText('2 Jun 2026');
  await expect(page.locator('#se-fw-hours')).toBeFocused();
  await expect(page.locator('#se-fw-hours')).toHaveValue('20');
  await block(page).getByRole('button', {name: 'Remove the key'}).focus();
  service.set({reachedDay: '2026-05-02'});
  await expect(says(page, 'Sync')).toContainText('2 May 2026');
  await expect(block(page).getByRole('button', {name: 'Remove the key'})).toBeFocused();
});
