import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

test.use({serviceWorkers: 'block', timezoneId: 'Pacific/Auckland'});

const read = name => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const DAYS = read('sleep-days'), SYNC = read('garmin'), GARMIN = SYNC.connected, PLANS = read('plans'), RULES = read('plan-rules').rules;
const TODAY = '2026-12-28', YESTERDAY = '2026-12-27', NAP = '2026-12-26', NOT_WORN = '2026-12-25', OLDER = '2026-11-18', NEVER = '2026-11-16', NOW = '2026-12-28T12:20:00Z';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const PLAN = {[TODAY]: ['hard', 600], [YESTERDAY]: ['easy', 300], [NOT_WORN]: ['rest', 0], '2026-12-23': ['easy', 300]};
const STRENGTH = {...DAYS.week[0].activities[0], id: '1002', start: `${TODAY}T10:30:00Z`};
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
const shift = (date, k) => new Date(Date.parse(date + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);

// The service's rule for a day's training energy (R87), as TrainingTargetScenarios holds it.
function targetOf({date, complete, activities}) {
  const [dayType, planned] = PLAN[date] || ['hard', 600], recorded = activities.reduce((k, a) => k + (a.kcal || 0), 0), counts = recorded > 0 && (complete || recorded >= planned);
  return {date, dayType, fast: false, kcal: 2400, proteinG: 140, carbsG: 240, fatG: 80, activityKcal: counts ? recorded : planned, activitySource: counts ? 'recorded' : 'planned', plannedActivityKcal: planned, recordedActivityKcal: recorded, dayComplete: complete};
}

// A fake service over the fixtures. `answer.days`, `answer.targets`, `answer.garmin` and `answer.ask` take a request over when set.
// A sync or a fetch asked for runs until the test calls `end`.
async function setup(page, {change = () => {}, now = NOW, garmin = {}} = {}) {
  await page.clock.setFixedTime(new Date(now));
  const days = Object.fromEntries(structuredClone([...DAYS.week, ...DAYS.older, ...DAYS['without-watch'], ...DAYS['never-fetched']]).map(d => [d.date, d]));
  change(days);
  const service = {days, reads: [], garmin: 0, answer: {}, asked: [], erases: [], sync: {...GARMIN, ...garmin}}, dayOn = date => days[date] || {...structuredClone(DAYS['never-fetched'][0]), date};
  const span = route => {
    const q = new URL(route.request().url()).searchParams, out = [];
    for (let d = q.get('from'); d <= q.get('to'); d = shift(d, 1)) out.push(dayOn(d));
    return out;
  };
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/**', route => json(route, 200, []));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: 'Europe/Berlin'}));
  await page.route('**/api/nutrition/targets?*', route => service.answer.targets ? service.answer.targets(route) : json(route, 200, span(route).map(targetOf)));
  await page.route('**/api/wearable/garmin', route => { service.garmin++; return service.answer.garmin ? service.answer.garmin(route) : json(route, 200, service.sync); });
  service.set = more => { service.sync = {...service.sync, ...more}; };
  service.end = (more = {}) => service.set({running: false, fetching: [], ...more});
  const asks = what => route => {
    const {pathname} = new URL(route.request().url()), date = pathname.split('/').at(-2);
    service.asked.push(`${route.request().method()} ${pathname.replace('/api/wearable/', '')}`);
    if (service.answer.ask) return service.answer.ask(route);
    service.set({running: true, ...(what === 'day' ? {fetching: [...service.sync.fetching, date]} : {})});
    return json(route, 202, service.sync);
  };
  await page.route('**/api/wearable/garmin/sync', asks('sync'));
  await page.route('**/api/wearable/days/*/fetch', asks('day'));
  await page.route('**/api/planning', route => service.answer.plans ? service.answer.plans(route) : json(route, 200, PLANS['week-none']));
  await page.route('**/api/planning/rules', route => json(route, 200, RULES));
  await page.route('**/api/data/erases', route => service.answer.erases ? service.answer.erases(route) : json(route, 200, service.erases));
  await page.route('**/api/wearable/days?*', route => {
    const q = new URL(route.request().url()).searchParams;
    service.reads.push(`${q.get('from')}..${q.get('to')}`);
    return service.answer.days ? service.answer.days(route, () => json(route, 200, span(route))) : json(route, 200, span(route));
  });
  return service;
}

const part = page => page.locator('#sl-part');
const title = page => page.locator('#s1-h');
const live = page => page.locator('#live');
const region = (page, name) => part(page).getByRole('region', {name, exact: true});
const button = (page, name) => part(page).getByRole('button', {name, exact: true});
const tab = (page, name) => page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name, exact: true});
const bar = (page, date) => part(page).locator(`.te-day[data-id="${date}"]`);
const target = page => part(page).locator('section[aria-labelledby="ta-h"]');
const sub = page => part(page).locator('.nu-sub');
const comeBack = page => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange', {bubbles: true})); });

async function goTo(page) {
  await page.goto('/');
  await tab(page, 'Body').click();
  await expect(title(page)).toHaveText('Body');
}
async function open(page) {
  await goTo(page);
  await expect(part(page).locator('.sl-grid')).toBeVisible();
}
async function pick(page, date) {
  await page.locator('#older').fill(date);
  await part(page).locator('#sl-older [type="submit"]').click();
}

const NOTES = {failed: 'Garmin could not be reached', part: 'Not everything arrived', limited: 'Garmin asks TopEnd to wait', refused: 'Garmin does not accept the key', ends: 'Your Garmin key ends soon', removed: 'Garmin is not connected', stopped: 'The sync is stopped', first: 'Fetching your earlier days'};
const toast = page => page.locator('.te-toast');
const noNight = d => { Object.assign(d[TODAY], {night: null, activities: []}); };
const YESTERDAY_AT = '2026-12-27T06:05:00Z';
const erase = (name, more = {}) => ({id: name, part: name, erasedAt: NOW, deleteAt: '2027-01-04T12:20:00Z', state: 'waiting', added: {plans: [], bodyData: false, meals: 0, days: 0}, ...more});
const noZone = route => json(route, 409, {code: 'noZone'});
const weekStays = page => expect(part(page).locator('.te-day')).toHaveCount(7);

// ---------- every drawn state ----------
const never = () => new Promise(() => {});
const STATES = {
  day: {act: async page => {
    await open(page);
    await expect(title(page)).toBeFocused();
    await expect(sub(page)).toHaveText('Today, Mon 28 DecHard day');
    await expect(part(page).locator('.te-day')).toHaveCount(7);
    await expect(bar(page, TODAY)).toHaveAccessibleName('Mon 28 Dec: 6 h 54 min asleep, 1 activity');
    await expect(bar(page, TODAY)).toHaveAttribute('aria-pressed', 'true');
    expect(await bar(page, TODAY).evaluate(el => el.style.getPropertyValue('--lv'))).toBe('0.863');
    await expect(bar(page, NOT_WORN)).toHaveAccessibleName('Fri 25 Dec: no night, no activity');
    await expect(part(page).getByRole('group')).toHaveAccessibleName('Hours asleep, last 7 nights. The line is 8 hours.');
    await expect(page.locator('#night')).toHaveAccessibleName('Asleep 6 h 54 min of a night of 7 h 34 min: Deep 1 h 22 min, Light 3 h 48 min, REM 1 h 44 min, awake 40 min');
    await expect(page.locator('#night')).toContainText('Night 23:18 to 06:52');
    await expect(region(page, 'Recovery').locator('.te-band b')).toHaveText(['Sleep score', 'Body Battery on waking', 'Heart rate variability', 'Resting heart rate']);
    await expect(region(page, 'Recovery')).toContainText('Balanced. Your usual: 52 to 66 ms');
    await expect(target(page)).toContainText('64 kcal recorded so far');
    await expect(target(page)).toContainText('600kcal, planned');
    await expect(target(page)).toContainText('Hard day. Until the day is over, the higher of plan and recording counts.');
  }},
  workout: {change: d => d[TODAY].activities.push(STRENGTH), act: async page => {
    await open(page);
    await expect(target(page)).toContainText('720kcal, recorded');
    await expect(target(page)).toContainText('More than the 600 kcal planned');
    await expect(region(page, 'Training')).toContainText('11:30, 58 min. Anaerobic capacity. Effect of 5: aerobic 2.4, anaerobic 3.1');
  }},
  gaps: {change: d => { Object.assign(d[TODAY], {hrv: null, bodyBattery: {atBedtime: null, onWaking: 86}}); Object.assign(d[TODAY].night, {score: null, awakeMin: 28, unmeasuredMin: 12}); }, act: async page => {
    await open(page);
    await expect(region(page, 'Recovery')).toContainText('Garmin has no sleep score or heart rate variability for this night.');
    await expect(region(page, 'Recovery')).not.toContainText('bedtime');
    await expect(region(page, 'Last night')).toContainText('The watch could not measure 12 min of this night.');
  }},
  earlier: {act: async page => {
    await open(page);
    await bar(page, NAP).click();
    await expect(title(page)).toBeFocused();
    await expect(live(page)).toHaveText('Sat 26 Dec');
    await expect(region(page, 'The night to Sat 26 Dec')).toContainText('And a nap of 25 min in the day. It is not in the figure above.');
    await expect(target(page)).toContainText('The day is complete, so the recording counts.');
    await expect(target(page)).toContainText('Planned: 600 kcal');
  }},
  'not-worn': {act: async page => {
    await open(page);
    await bar(page, NOT_WORN).click();
    await expect(region(page, 'The night to Fri 25 Dec')).toContainText('No night recorded');
    await expect(region(page, 'Recovery')).toHaveCount(0);
    await expect(region(page, 'Training')).toContainText('No activity recorded.');
    await expect(target(page)).toContainText('Rest day. The day is complete and nothing was recorded, so the plan counts.');
  }},
  incomplete: {change: d => { d[YESTERDAY].complete = false; }, act: async page => {
    await open(page);
    await bar(page, YESTERDAY).click();
    await expect(region(page, 'This day is not complete')).toBeVisible();
    await expect(target(page)).toContainText('Until this day is complete, the higher of plan and recording counts.');
    await expect(target(page)).toContainText('300kcal, planned');
  }},
  older: {act: async (page, service) => {
    await open(page);
    await expect(page.locator('#older')).toHaveAttribute('min', '2025-12-28');
    await expect(page.locator('#older')).toHaveAttribute('max', TODAY);
    await expect(part(page)).toContainText('Back to 28 Dec 2025');
    await pick(page, OLDER);
    await expect(sub(page)).toContainText('Wed 18 Nov');
    await expect(page.locator('#older')).toHaveValue(OLDER);
    await expect(region(page, 'Training')).toContainText('7.6 km');
    expect(service.reads).toEqual(['2026-12-22..2026-12-28', `${OLDER}..${OLDER}`]);
  }},
  'never-fetched': {act: async page => {
    await open(page);
    await pick(page, NEVER);
    await expect(part(page)).toContainText('Not fetched yet');
    await expect(part(page)).toContainText('No night from your watch yet');
    await expect(part(page)).not.toContainText('This day is not complete');
    await expect(part(page)).not.toContainText('The watch');
    await expect(button(page, 'Fetch this day again')).toBeVisible();
  }},
  'no-night': {change: noNight, act: async page => {
    await open(page);
    await expect(region(page, 'Last night')).toContainText('No night from your watch yetOpen Garmin Connect on your phone near the watch, then press Sync now.');
  }},
  none: {garmin: SYNC.connect, act: async page => {
    await goTo(page);
    await expect(part(page)).toContainText('Nothing from your watch yetConnect Garmin once. TopEnd then fetches your nights and activities every morning.');
    await expect(button(page, 'Connect Garmin')).toBeVisible();
    await expect(part(page).locator('.te-day')).toHaveCount(0);
  }},
  first: {garmin: {...SYNC['connected-first'], reachedDay: '2026-08-30'}, act: async page => {
    await open(page);
    await expect(region(page, NOTES.first)).toContainText('Back to 30 Aug 2026 so far, on the way to 28 Dec 2025. You can close TopEnd: it goes on by itself.');
    await expect(page.locator('#older')).toHaveAttribute('min', '2026-08-30');
    await expect(button(page, 'Sync now')).not.toHaveAttribute('aria-disabled', 'true');
  }},
  syncing: {act: async (page, service) => {
    await open(page);
    await expect(part(page)).toContainText('Last sync today at 07:00');
    await button(page, 'Sync now').click();
    const busy = button(page, 'Syncing with Garmin');
    await expect(busy).toHaveAttribute('aria-disabled', 'true');
    await expect(busy).toBeFocused();
    await expect(live(page)).toHaveText('Syncing with Garmin.');
    await page.keyboard.press('Enter');
    await busy.click({force: true});
    expect(service.asked).toEqual(['POST garmin/sync']);
  }},
  synced: {change: noNight, act: async (page, service) => {
    await open(page);
    await button(page, 'Sync now').click();
    await expect.poll(() => service.asked.length).toBe(1);
    service.days[TODAY] = structuredClone(DAYS.week.at(-1));
    let answer;
    service.answer.days = (route, give) => new Promise(ok => { answer = () => ok(give()); });
    service.end({lastSyncAt: NOW});
    await expect.poll(() => !!answer).toBe(true);
    await expect(toast(page)).toHaveCount(0);
    answer();
    await expect(toast(page)).toContainText('SyncedToday and yesterday are as Garmin has them now.');
    await expect(page.locator('#night')).toBeVisible();
    await expect(part(page)).toContainText('Last sync today at 13:20');
    await expect(button(page, 'Sync now')).toBeFocused();
    service.answer.days = null;
  }},
  failed: {garmin: {...SYNC['connected-failed'], lastSyncAt: YESTERDAY_AT}, change: noNight, act: async page => {
    await open(page);
    await expect(region(page, NOTES.failed)).toContainText('The last sync that worked was yesterday at 07:05. TopEnd tries again in an hour. What is saved stays below.');
    await expect(region(page, 'Last night')).toContainText('It comes with the next sync that works.');
    await expect(button(page, 'Sync now')).toHaveCount(0);
    await expect(button(page, 'Try again')).toBeVisible();
    await weekStays(page);
  }},
  part: {garmin: {...SYNC['connected-part'], lastSyncAt: YESTERDAY_AT}, act: async page => {
    await open(page);
    await expect(region(page, NOTES.part)).toContainText('Sleep is up to date. Activities could not be read: they are as of yesterday at 07:05. TopEnd tries again in an hour.');
    await weekStays(page);
  }},
  'part-sleep': {garmin: {...SYNC['connected-part'], missing: ['sleep', 'bodyBattery'], lastSyncAt: YESTERDAY_AT}, change: noNight, act: async page => {
    await open(page);
    await expect(region(page, NOTES.part).locator('p')).toHaveText('Sleep and Body Battery could not be read. The last sync that worked was yesterday at 07:05. TopEnd tries again in an hour.');
    await expect(region(page, 'Last night')).toContainText('then press Try again.');
    await weekStays(page);
  }},
  limited: {garmin: SYNC['connected-limited'], act: async page => {
    await open(page);
    await expect(region(page, NOTES.limited)).toContainText('Too many requests in a short time. TopEnd goes on at 14:05. What is saved stays below.');
    for (const name of ['Sync now', 'Try again']) await expect(button(page, name)).toHaveCount(0);
    await weekStays(page);
  }},
  refused: {garmin: {...SYNC['connected-refused'], lastDay: YESTERDAY}, act: async page => {
    await open(page);
    await expect(region(page, NOTES.refused)).toContainText('It has ended or was removed in Garmin. The last sync that worked was today at 07:00. What is saved stays below.');
    await expect(button(page, 'Enter a new key')).toHaveCount(1);
    await expect(button(page, 'Sync now')).toHaveCount(0);
    await weekStays(page);
  }},
  ends: {garmin: SYNC['connected-ends'], act: async page => {
    await open(page);
    await expect(region(page, NOTES.ends)).toContainText('Its last day is Fri 8 Jan 2027. Make a new one in Garmin Connect and enter it in Settings straight away: Garmin may end the old key when you make the new one.');
    await expect(button(page, 'Enter a new key')).toBeVisible();
    await expect(button(page, 'Sync now')).toBeVisible();
  }},
  removed: {garmin: SYNC.removed, act: async page => {
    await open(page);
    await expect(region(page, NOTES.removed)).toContainText('Nothing new arrives. The last sync was today at 07:00. What is saved stays below.');
    await expect(button(page, 'Connect Garmin')).toBeVisible();
    await expect(button(page, 'Sync now')).toHaveCount(0);
    await expect(page.locator('#night')).toBeVisible();
    await weekStays(page);
  }},
  erased: {garmin: SYNC.stopped, erases: [erase('meals', {deleteAt: '2027-01-05T12:20:00Z'}), erase('sleep')], act: async page => {
    await goTo(page);
    await expect(part(page)).toContainText('Sleep and training are erasedThe sync is stopped, so nothing comes back by itself. You can undo the erase until Mon 4 Jan 2027, or start again from a day you pick.');
    await expect(part(page).locator('.te-day, #night, .te-meal')).toHaveCount(0);
    await expect(button(page, 'Open Settings')).toBeVisible();
  }},
  // Without a profile only the device's zone is left, where the undo ends on the next day.
  'erased-all': {prepare: service => { service.answer.garmin = service.answer.days = noZone; }, erases: [erase('all')], act: async page => {
    await goTo(page);
    await expect(part(page)).toContainText('The sync is stopped and the Garmin key is deleted, so nothing comes back by itself. You can undo the erase until Tue 5 Jan 2027, or connect Garmin again.');
    await expect(part(page).locator('.te-day, #night, .te-meal')).toHaveCount(0);
  }},
  'no-profile': {prepare: service => { service.answer.garmin = service.answer.days = noZone; }, erases: [erase('all', {state: 'deleting'}), erase('targets')], act: async page => {
    await goTo(page);
    await expect(region(page, 'No body data or targets.').getByRole('button', {name: 'Set up'})).toBeVisible();
    await expect(part(page)).not.toContainText('undo');
  }},
  'stopped-undone': {garmin: {...SYNC.stopped, hasRecords: true}, act: async page => {
    await open(page);
    await expect(region(page, NOTES.stopped)).toContainText('It stopped with the erase, and an undo does not start it. The last sync was today at 07:00. What is saved stays below.');
    await expect(button(page, 'Start again in Settings')).toBeVisible();
    await weekStays(page);
  }},
  loading: {prepare: service => { service.answer.days = never; }, act: async page => { await goTo(page); await expect(part(page).locator('> .blk [aria-busy="true"]')).toBeVisible(); }},
  'load-failed': {prepare: service => { service.answer.days = route => json(route, 500, {}); }, act: async (page, service) => {
    await goTo(page);
    await expect(region(page, 'Sleep and training could not load.')).toBeVisible();
    service.answer.days = null;
  }},
  offline: {act: async (page, service) => {
    await page.goto('/');
    await expect(title(page)).toHaveText('Today');
    await page.context().setOffline(true);
    await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
    await tab(page, 'Body').click();
    await expect(part(page)).toContainText('Your nights and activities show when you’re back online.');
    expect([service.reads, service.garmin]).toEqual([[], 0]);
  }},
};

for (const width of [375, 1440]) {
  for (const [name, {change, garmin, erases = [], prepare = () => {}, act}] of Object.entries(STATES)) {
    test(`${name} at ${width}: as drawn, WCAG 2.2 AA in both palettes, under the production header (R73, R126)`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await page.emulateMedia({reducedMotion: 'reduce'});
      const broken = await withPolicy(page), service = await setup(page, {change, garmin});
      service.erases = erases;
      prepare(service);
      await act(page, service);
      for (const colorScheme of ['dark', 'light']) {
        await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
        const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
        expect(result.violations.map(v => `${colorScheme} ${v.id}: ${v.nodes.map(x => x.target.join(' ')).join(', ')}`)).toEqual([]);
      }
      expect(await page.locator('.s1-main').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
      for (const box of await part(page).locator('button').evaluateAll(all => all.map(el => el.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44);
      expect(await broken()).toEqual([]);
    });
  }
}

// ---------- the days ----------
test('Body leads to the plan rules, also without days from the watch, but not without a connection or a profile (R49)', async ({page, context}) => {
  const service = await setup(page);
  await open(page);
  await expect(region(page, 'Week plan').getByRole('button', {name: 'Plan rules'})).toBeVisible();
  await context.setOffline(true);
  await expect(button(page, 'Plan rules')).toHaveCount(0);
  await context.setOffline(false);
  await expect(button(page, 'Plan rules')).toBeVisible();
  service.sync = SYNC.connect;
  await tab(page, 'Body').click();
  await expect(part(page)).toContainText('Nothing from your watch yet');
  await expect(button(page, 'Plan rules')).toBeVisible();
  service.answer.garmin = noZone;
  await tab(page, 'Body').click();
  await expect(part(page)).toContainText('No body data or targets.');
  await expect(button(page, 'Plan rules')).toHaveCount(0);
});

test('the week plan stands above the recorded training, and neither waits for the other (R184)', async ({page}) => {
  const service = await setup(page);
  service.answer.days = never;
  service.answer.plans = route => json(route, 200, PLANS.week);
  await goTo(page);
  await expect(region(page, 'Week plan').locator('.pl-day').first()).toContainText('Thursday 7 January');
  await expect(part(page).locator('.sl-grid')).toHaveCount(0);
  service.answer.days = null;
  service.answer.plans = route => json(route, 500, {});
  await page.reload();
  await tab(page, 'Body').click();
  await expect(part(page).locator('.sl-grid')).toBeVisible();
  await expect(region(page, 'Week plan')).toContainText('The week plan could not load.');
  expect(await part(page).evaluate(el => [...el.children].map(x => x.className))).toEqual(['top', 'pl-sec', 'sl-grid']);
});

test('Back to today brings today back, with the focus on the heading and the page at its top', async ({page}) => {
  await setup(page);
  await open(page);
  await bar(page, NAP).click();
  await page.locator('.s1-main').evaluate(el => { el.scrollTop = 300; });
  await button(page, 'Back to today').evaluate(el => el.click());
  await expect(sub(page)).toContainText('Today, Mon 28 Dec');
  await expect(title(page)).toBeFocused();
  await expect(button(page, 'Back to today')).toHaveCount(0);
  expect(await page.locator('.s1-main').evaluate(el => el.scrollTop)).toBe(0);
});

test('every missing measure is named once, and none is drawn', async ({page}) => {
  await setup(page, {change: d => { Object.assign(d[TODAY], {hrv: null, bodyBattery: {atBedtime: 24, onWaking: null}, restingHeartRate: null}); d[TODAY].night.score = null; }});
  await open(page);
  await expect(region(page, 'Recovery').locator('.te-band')).toHaveCount(0);
  await expect(region(page, 'Recovery').locator('p')).toHaveText('Garmin has no sleep score, heart rate variability, Body Battery or resting heart rate for this night.');
});

test('a word of Garmin’s the app does not know shows nothing for an effect or a status', async ({page}) => {
  await setup(page, {change: d => { d[TODAY].hrv.status = 'NONE'; d[TODAY].activities[0].effectLabel = 'SOMETHING_NEW'; }});
  await open(page);
  await expect(region(page, 'Recovery').locator('.te-band').nth(2).locator('small').first()).toHaveText('Your usual: 52 to 66 ms');
  await expect(region(page, 'Training').locator('.te-meal > .te-small')).toHaveText('08:05, 24 min');
});

test('the field takes no day before the first one fetched and none after today; a day of the week needs no request', async ({page}) => {
  const service = await setup(page);
  await open(page);
  for (const date of ['2025-12-27', '2026-12-29']) {
    await pick(page, date);
    expect(await page.locator('#older').evaluate(el => el.validity.valid)).toBe(false);
  }
  await expect(sub(page)).toContainText('Today');
  await pick(page, NAP);
  await expect(sub(page)).toContainText('Sat 26 Dec');
  expect(service.reads).toHaveLength(1);
});

test('during the first fetch the field goes back to the day reached so far', async ({page}) => {
  await setup(page, {garmin: {reachedDay: '2026-09-01'}});
  await open(page);
  await expect(page.locator('#older')).toHaveAttribute('min', '2026-09-01');
  await expect(part(page)).toContainText('Back to 1 Sep 2026 so far');
});

test('while an older day is read the shown day stays and Show is busy with its focus; when it fails, the day, the week and the picked date stay', async ({page}) => {
  const service = await setup(page);
  await open(page);
  let answer;
  service.answer.days = route => new Promise(ok => { answer = () => ok(json(route, 500, {})); });
  await pick(page, OLDER);
  const show = part(page).locator('#sl-older [type="submit"]');
  await expect(show).toHaveAttribute('aria-disabled', 'true');
  await expect(show).toBeFocused();
  await expect(sub(page)).toContainText('Today, Mon 28 Dec');
  await show.click({force: true});
  expect(service.reads).toHaveLength(2);
  answer();
  await expect(page.locator('.te-toast')).toContainText('Wed 18 Nov is not shown. Press Show to try again.');
  await expect(live(page)).toHaveText('The day could not load. Wed 18 Nov is not shown. Press Show to try again.');
  await expect(show).toHaveText('Show');
  await expect(sub(page)).toContainText('Today, Mon 28 Dec');
  await expect(part(page).locator('.te-day')).toHaveCount(7);
  await expect(page.locator('#older')).toHaveValue(OLDER);
  service.answer.days = null;
  await show.click();
  await expect(sub(page)).toContainText('Wed 18 Nov');
  await expect(page.locator('.te-toast')).toHaveCount(0);
});

test('a day opened while an older one is read stays: the late answer does not take its place', async ({page}) => {
  const service = await setup(page);
  await open(page);
  let answer;
  service.answer.days = (route, give) => new Promise(ok => { answer = () => ok(give()); });
  await pick(page, OLDER);
  await bar(page, NAP).click();
  const done = page.waitForResponse(/wearable\/days/);
  answer();
  await done;
  await expect(button(page, 'Show')).toBeVisible();
  await expect(sub(page)).toContainText('Sat 26 Dec');
});

// ---------- the day changes ----------
const nextDay = days => { days['2026-12-29'] = {...structuredClone(days[TODAY]), date: '2026-12-29', night: {...days[TODAY].night, start: '2026-12-28T23:00:00Z', end: '2026-12-29T05:00:00Z', deepMin: 60, lightMin: 200, remMin: 80, awakeMin: 20}, activities: []}; };

test('left open in the evening and seen again the next morning: today and last night are the new ones', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await bar(page, NAP).click();
  nextDay(service.days);
  await page.clock.setFixedTime(new Date('2026-12-29T06:30:00Z'));
  await comeBack(page);
  await expect(sub(page)).toContainText('Today, Tue 29 Dec');
  await expect(region(page, 'Last night')).toContainText('Night 00:00 to 06:00');
  await expect(bar(page, '2026-12-29')).toHaveAttribute('aria-pressed', 'true');
  await expect(bar(page, '2026-12-22')).toHaveCount(0);
});

test('at midnight in the profile’s zone the open screen goes to the new day', async ({page}) => {
  const service = await setup(page);
  await page.clock.install({time: new Date('2026-12-28T22:58:00Z')});
  await open(page);
  await expect(sub(page)).toContainText('Today, Mon 28 Dec');
  nextDay(service.days);
  await page.clock.fastForward(130000);
  await expect(sub(page)).toContainText('Today, Tue 29 Dec');
});

test('back in view on the same day: the days and targets are read again, and the older day stays', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await pick(page, OLDER);
  await expect(sub(page)).toContainText('Wed 18 Nov');
  service.days[OLDER].activities = [];
  await comeBack(page);
  await expect(region(page, 'Training')).toContainText('No activity recorded.');
  await expect(sub(page)).toContainText('Wed 18 Nov');
  service.answer.days = route => json(route, 500, {});
  const failed = page.waitForResponse(r => r.url().includes('/wearable/days') && r.status() === 500);
  await comeBack(page);
  await failed;
  await expect(sub(page)).toContainText('Wed 18 Nov');
});

// ---------- activities ----------
test('an activity without distance, load, heart rate or effect has no empty label; an unknown kind is readable; a name with < is text', async ({page}) => {
  const bare = {id: 'x', kind: 'indoor_cardio', start: `${TODAY}T08:00:00Z`, seconds: 1800, meters: null, kcal: 90, averageHeartRate: null, highestHeartRate: null, load: null, aerobicEffect: null, anaerobicEffect: null, effectLabel: null};
  await setup(page, {change: d => { d[TODAY].activities = [bare, {...bare, id: 'y', meters: 0, kind: '<img src=x onerror="window.__ran=1">'}]; }});
  await open(page);
  const rows = region(page, 'Training').locator('.te-meal');
  await expect(rows.nth(0)).toHaveText('Indoor cardio90 kcal09:00, 30 min');
  await expect(rows.nth(1).locator('h3')).toContainText('<img src=x');
  await expect(rows.locator('.sl-facts')).toHaveCount(0);
  expect(await page.evaluate(() => [window.__ran, document.querySelectorAll('#sl-part img').length])).toEqual([undefined, 0]);
});

// ---------- times ----------
test('a night over the clock change has its real length, in the profile’s zone on a device in another one', async ({page}) => {
  const date = '2026-10-25';
  await setup(page, {change: d => { d[date] = {...structuredClone(d[OLDER]), date, night: {start: '2026-10-24T21:00:00Z', end: '2026-10-25T06:00:00Z', deepMin: 90, lightMin: 300, remMin: 110, awakeMin: 40, unmeasuredMin: 0, score: 80}}; }});
  await open(page);
  await pick(page, date);
  await expect(page.locator('#night')).toContainText('Night 23:00 to 07:00');
  await expect(page.locator('#night .te-top')).toContainText('9 h');
  await expect(page.locator('#night')).toHaveAccessibleName(/^Asleep 8 h 20 min of a night of 9 h:/);
});

// ---------- failures and the session ----------
test('the targets fail: the night and the activities show, the target’s block and the day type do not', async ({page}) => {
  const service = await setup(page);
  service.answer.targets = route => json(route, 500, {});
  await open(page);
  await expect(page.locator('#night')).toBeVisible();
  await expect(region(page, 'Training')).toContainText('Walk');
  await expect(target(page)).toHaveCount(0);
  await expect(part(page).locator('.te-tag')).toHaveCount(0);
});

test('Load again reads the days again', async ({page}) => {
  const service = await setup(page);
  service.answer.days = route => json(route, 500, {});
  await goTo(page);
  await expect(button(page, 'Load again')).toBeVisible();
  service.answer.days = null;
  await button(page, 'Load again').click();
  await expect(page.locator('#night')).toBeVisible();
  await expect(title(page)).toBeFocused();
});

test('a connection lost with the week on screen keeps it, with the day the owner chose', async ({page, context}) => {
  const service = await setup(page);
  await open(page);
  await bar(page, NAP).click();
  await context.setOffline(true);
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
  await expect(sub(page)).toContainText('Sat 26 Dec');
  const before = service.reads.length;
  await pick(page, OLDER);
  await expect(page.locator('.te-toast')).toContainText('Wed 18 Nov is not shown.');
  expect(service.reads).toHaveLength(before);
  await context.setOffline(false);
  await expect.poll(() => service.reads.length).toBeGreaterThan(before);
  await expect(sub(page)).toContainText('Sat 26 Dec');
});

test('a session that ended leads to the sign-in, and nothing read before it is still held', async ({page}) => {
  const service = await setup(page);
  await open(page);
  service.answer.days = route => json(route, 401, {});
  await pick(page, OLDER);
  await expect(page.locator('.s1-in')).toBeVisible();
  const held = await page.evaluate(async () => {
    const screen = await import('/js/sleep.js'), el = document.createElement('div');
    document.body.append(el);
    screen.mount(el, {say() {}, toast() {}, api: () => new Promise(() => {})}, {state: 'home', focus: true});
    return el.textContent;
  });
  expect(held).toBe('BodyWeek planLoading the week planLoading');
});

test('after an erase or an undo the days are read again', async ({page}) => {
  const service = await setup(page);
  await open(page);
  const gone = structuredClone(DAYS['never-fetched'][0]);
  for (const date of Object.keys(service.days)) service.days[date] = {...gone, date};
  await page.evaluate(() => import('/js/sleep.js').then(m => m.forget('sleep')));
  await expect(part(page)).toContainText('No night from your watch yet');
  await expect(page.locator('#night')).toHaveCount(0);
  expect(service.reads).toHaveLength(2);
});

// ---------- how the sync stands ----------
for (const [name, garmin, shown, hidden] of [
  ['14 days before its last day the key’s end is named', {lastDay: '2027-01-11'}, [NOTES.ends], []],
  ['15 days before it is not', {lastDay: '2027-01-12'}, [], [NOTES.ends]],
  ['the day after its last day the key has ended', {lastDay: YESTERDAY}, ['Your Garmin key has ended'], [NOTES.ends]],
  ['Garmin out of reach nine days before the key’s last day: both notes show, the key’s below', {...SYNC['connected-failed'], lastDay: '2027-01-06'}, [NOTES.failed, NOTES.ends], []],
  ['a key Garmin refuses has no second note about its end', {...SYNC['connected-refused'], lastDay: '2027-01-06'}, [NOTES.refused], [NOTES.ends]],
]) {
  test(`${name} (R112)`, async ({page}) => {
    await setup(page, {garmin});
    await open(page);
    await expect(part(page).locator('.s1-note h2')).toHaveText(shown);
    for (const title of hidden) await expect(region(page, title)).toHaveCount(0);
  });
}

test('stopped by a restore says so (R122)', async ({page}) => {
  await setup(page, {garmin: SYNC['stopped-restore']});
  await open(page);
  await expect(region(page, NOTES.stopped)).toContainText('It stopped, since a backup was restored. The last sync was today at 07:00. What is saved stays below.');
});

test('a sync that never worked is not given a time', async ({page}) => {
  await setup(page, {garmin: {...SYNC['connected-part'], lastSyncAt: null}});
  await open(page);
  await expect(part(page).locator('.sl-sync')).toContainText('Last sync none yet');
  await expect(region(page, NOTES.part).locator('p')).toHaveText('Activities could not be read. TopEnd tries again in an hour.');
});

test('erased with no undo left names none (R122)', async ({page}) => {
  await setup(page, {garmin: SYNC.stopped});
  await goTo(page);
  await expect(part(page)).toContainText('so nothing comes back by itself. You can start again from a day you pick.');
});

test('a day before the first day to fetch has no Fetch this day again and is not told to press it', async ({page}) => {
  await setup(page, {garmin: {firstDay: NAP}, change: d => { Object.assign(d[NOT_WORN], {savedAt: null, complete: false}); }});
  await open(page);
  await bar(page, NOT_WORN).click();
  await expect(part(page).locator('.sl-sync')).toHaveText('Not fetched yet');
  await expect(part(page)).not.toContainText('press');
});

for (const [what, more, said, note] of [
  ['Garmin out of reach', {trouble: 'unreachable', againAt: '2026-12-28T13:20:00Z'}, 'Not syncedGarmin could not be reached; TopEnd tries again in an hour.', NOTES.failed],
  ['a wait', {trouble: 'limited', againAt: '2026-12-28T13:05:00Z'}, 'Not syncedGarmin asks to wait; TopEnd goes on at 14:05.', NOTES.limited],
]) {
  test(`a sync that ends in ${what} says so, and the saved days stay (R39, R116)`, async ({page}) => {
    const service = await setup(page);
    await open(page);
    await button(page, 'Sync now').click();
    await expect(button(page, 'Syncing with Garmin')).toBeVisible();
    service.end(more);
    await expect(toast(page)).toContainText(said);
    await expect(region(page, note)).toBeVisible();
    await expect(page.locator('#night')).toBeVisible();
  });
}

test('Try again stays in place while it tries, and the focus goes to Sync now when it worked', async ({page}) => {
  const service = await setup(page, {garmin: SYNC['connected-failed']});
  await open(page);
  await button(page, 'Try again').click();
  await expect(button(page, 'Trying again')).toBeFocused();
  service.end({trouble: null, againAt: null, lastSyncAt: NOW});
  await expect(toast(page)).toContainText('Synced');
  await expect(region(page, NOTES.failed)).toHaveCount(0);
  await expect(button(page, 'Sync now')).toBeFocused();
});

test('the days that cannot be read after a sync: it says Synced only once they are here', async ({page}) => {
  const service = await setup(page, {change: noNight});
  await open(page);
  await button(page, 'Sync now').click();
  await expect.poll(() => service.asked.length).toBe(1);
  service.days[TODAY] = structuredClone(DAYS.week.at(-1));
  service.answer.days = route => json(route, 500, {});
  service.end({lastSyncAt: NOW});
  await page.waitForResponse(r => r.url().includes('/wearable/days') && r.status() === 500);
  await expect(button(page, 'Syncing with Garmin')).toBeVisible();
  await expect(toast(page)).toHaveCount(0);
  service.answer.days = null;
  await expect(toast(page)).toContainText('Synced');
  await expect(page.locator('#night')).toBeVisible();
});

for (const [what, answer, said] of [
  ['without the server', (route, service) => { service.answer.garmin = r => r.abort('connectionrefused'); return route.abort('connectionrefused'); }, 'Not syncedTopEnd can’t reach its server. Try again.'],
  ['stopped on another device', (route, service) => { service.set({...SYNC.stopped}); return json(route, 409, {code: 'stopped'}); }, 'Not syncedStopped, since you erased sleep and training.'],
]) {
  test(`Sync now ${what} says why (R39, R122)`, async ({page}) => {
    const service = await setup(page);
    service.answer.ask = route => answer(route, service);
    await open(page);
    await button(page, 'Sync now').click();
    await expect(toast(page)).toContainText(said);
    if (what.startsWith('without')) await expect(button(page, 'Sync now')).not.toHaveAttribute('aria-disabled', 'true');
    else await expect(part(page)).toContainText('Sleep and training are erased');
  });
}

test('a sync whose answer is lost is followed when the service runs it', async ({page}) => {
  const service = await setup(page);
  service.answer.ask = route => { service.set({running: true}); return route.abort('timedout'); };
  await open(page);
  await button(page, 'Sync now').click();
  await expect(button(page, 'Syncing with Garmin')).toBeVisible();
  service.end({lastSyncAt: NOW});
  await expect(toast(page)).toContainText('SyncedToday and yesterday');
});

test('leaving the tab ends the asking; coming back shows how it stands now', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await button(page, 'Sync now').click();
  await expect.poll(() => service.garmin).toBeGreaterThan(1);
  await tab(page, 'More').click();
  await expect(title(page)).toHaveText('More');
  const left = service.garmin;
  await page.waitForTimeout(2500);
  expect(service.garmin).toBe(left);
  service.end({trouble: 'limited', againAt: '2026-12-28T13:05:00Z'});
  await tab(page, 'Body').click();
  await expect(region(page, NOTES.limited)).toBeVisible();
  await expect(toast(page)).toHaveCount(0);
});

test('a first fetch that reaches the week brings its days without a tap, and then the asking ends', async ({page}) => {
  const service = await setup(page, {change: noNight, garmin: {...SYNC['connected-first'], reachedDay: null, lastSyncAt: null}});
  await open(page);
  await expect(button(page, 'Syncing with Garmin')).toBeVisible();
  service.days[TODAY] = structuredClone(DAYS.week.at(-1));
  service.set({reachedDay: YESTERDAY});
  await expect(page.locator('#night')).toBeVisible();
  await expect(region(page, NOTES.first)).toContainText('Back to 27 Dec 2026 so far');
  service.end({reachedDay: null, lastSyncAt: NOW});
  await expect(region(page, NOTES.first)).toHaveCount(0);
  const ended = service.garmin;
  await page.waitForTimeout(2500);
  expect(service.garmin).toBe(ended);
});

// ---------- Fetch this day again ----------
async function fetchOlder(page) {
  await open(page);
  await expect(button(page, 'Fetch this day again')).toHaveCount(0);
  await pick(page, OLDER);
  await expect(part(page)).toContainText('Fetched Tue 22 Dec at 19:40');
  await button(page, 'Fetch this day again').click();
}

test('an earlier day fetched again: it says that it fetches, sends once, and shows the new values before the message (R125, AE4)', async ({page}) => {
  const service = await setup(page);
  await fetchOlder(page);
  const busy = button(page, 'Fetching this day again');
  await expect(busy).toHaveAttribute('aria-disabled', 'true');
  await expect(busy).toBeFocused();
  await expect(live(page)).toHaveText('Fetching this day again.');
  await busy.click({force: true});
  expect(service.asked).toEqual([`POST days/${OLDER}/fetch`]);
  Object.assign(service.days[OLDER], {activities: [], savedAt: NOW});
  service.end();
  await expect(toast(page)).toContainText('FetchedWed 18 Nov is as Garmin has it now.');
  await expect(region(page, 'Training')).toContainText('No activity recorded.');
  await expect(target(page)).toContainText('600kcal, planned');
  await expect(part(page)).toContainText('Fetched today at 13:20');
  await expect(button(page, 'Fetch this day again')).toBeFocused();
});

for (const [what, more, said] of [
  ['a failure', {trouble: 'unreachable', againAt: '2026-12-28T13:20:00Z'}, 'Not fetchedGarmin could not be reached; TopEnd tries again in an hour.'],
  ['a wait', {trouble: 'limited', againAt: '2026-12-28T13:05:00Z'}, 'Not fetchedGarmin asks to wait; TopEnd goes on at 14:05.'],
  ['a stop on another device', {stoppedBy: 'erase', hasRecords: false}, 'Not fetchedStopped, since you erased sleep and training.'],
]) {
  test(`an earlier day fetched again that ends in ${what} says so (R125)`, async ({page}) => {
    const service = await setup(page);
    await fetchOlder(page);
    await expect(button(page, 'Fetching this day again')).toBeVisible();
    service.end(more);
    await expect(toast(page)).toContainText(said);
    if (more.stoppedBy) await expect(part(page).locator('.te-day')).toHaveCount(0);
    else await expect(sub(page)).toContainText('Wed 18 Nov');
  });
}

for (const [code, more, said] of [['limited', {trouble: 'limited', againAt: '2026-12-28T13:05:00Z'}, 'Garmin asks to wait; TopEnd goes on at 14:05.'], ['stopped', {stoppedBy: 'restore'}, 'Stopped, since a backup was restored.']]) {
  test(`Fetch this day again answered with "${code}" says why and is not offered any more (R116, R125)`, async ({page}) => {
    const service = await setup(page);
    service.answer.ask = route => { service.set(more); return json(route, 409, {code}); };
    await fetchOlder(page);
    await expect(toast(page)).toContainText(`Not fetched${said}`);
    await expect(sub(page)).toContainText('Wed 18 Nov');
    await expect(button(page, 'Fetch this day again')).toHaveCount(0);
  });
}

test('a day of which a kind could not be read again does not count as fetched (R125)', async ({page}) => {
  const service = await setup(page);
  await fetchOlder(page);
  await expect(button(page, 'Fetching this day again')).toBeVisible();
  service.days[OLDER].savedAt = NOW;
  service.end({trouble: 'part', missing: ['activities'], againAt: '2026-12-28T13:20:00Z'});
  await expect(toast(page)).toContainText('Not everything arrivedActivities could not be read; TopEnd tries again in an hour.');
});

test('after a reload the day still says that it is being fetched, and its new values come by themselves (R125)', async ({page}) => {
  const service = await setup(page, {garmin: SYNC['connected-fetching']});
  await open(page);
  await pick(page, OLDER);
  await expect(button(page, 'Fetching this day again')).toHaveAttribute('aria-disabled', 'true');
  Object.assign(service.days[OLDER], {activities: [], savedAt: NOW});
  service.end();
  await expect(region(page, 'Training')).toContainText('No activity recorded.');
  await expect(button(page, 'Fetch this day again')).not.toHaveAttribute('aria-disabled', 'true');
});

test('the owner goes on to another day while one is fetched: the message names the fetched day, the shown day stays', async ({page}) => {
  const service = await setup(page);
  await fetchOlder(page);
  await expect(button(page, 'Fetching this day again')).toBeVisible();
  await bar(page, NAP).click();
  await expect(button(page, 'Fetch this day again')).toHaveAttribute('aria-disabled', 'true');
  service.days[OLDER].savedAt = NOW;
  service.end();
  await expect(toast(page)).toContainText('FetchedWed 18 Nov is as Garmin has it now.');
  await expect(sub(page)).toContainText('Sat 26 Dec');
});
