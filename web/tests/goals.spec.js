import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

test.use({serviceWorkers: 'block', timezoneId: 'Europe/Berlin'});

const read = name => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const GOALS = read('goals'), {weighIns: WEIGH_INS} = read('weigh-ins');
const NOW = '2026-12-30T12:20:00Z', TODAY = '2026-12-30', YESTERDAY = '2026-12-29', ZONE = 'Europe/Berlin';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
const NONE = {...GOALS.goals, goals: [], habits: [], ended: {goals: [], habits: []}};
const ERASE = {id: 'e1', part: 'goals', erasedAt: '2026-12-29T10:00:00Z', deleteAt: '2027-01-05T10:00:00Z', state: 'waiting', added: {plans: [], bodyData: false, meals: 0, days: 0, goals: [], habits: []}};

// A fake service over the contract's answers. `next` answers the next write: [status, body], or a function of the route.
// A tick is held from then on, as the real service answers it: the day, the count and the days left.
async function setup(page, change = () => {}) {
  await page.clock.setFixedTime(new Date(NOW));
  const service = {
    all: structuredClone(GOALS.goals), weights: structuredClone(WEIGH_INS), now: structuredClone(GOALS.nowWeight), erases: [], next: null, hold: null, sent: [], reads: [],
    goal: Object.fromEntries([GOALS.goalWeight, GOALS.goalSleep, GOALS.goalBench].map(x => [x.goal.id, structuredClone(x)])),
    habit: Object.fromEntries([GOALS.habitProtein, GOALS.habitYoga, GOALS.habitPhone].map(x => [x.habit.id, structuredClone(x)])),
  };
  change(service);
  const write = async (route, work, usual) => {
    const {next} = service;
    service.next = null;
    service.sent.push([`${route.request().method()} ${new URL(route.request().url()).pathname}`, route.request().postDataJSON()]);
    if (typeof next === 'function') return next(route, work);
    if (next) return json(route, ...next);
    work();
    return usual ? json(route, ...usual) : route.fulfill({status: 204});
  };
  const answer = async (route, body) => {
    const {hold} = service, now = structuredClone(typeof body === 'function' ? body() : body);
    service.reads.push(new URL(route.request().url()).pathname);
    if (hold) { service.hold = null; await hold; }
    return now ? json(route, 200, now).catch(() => {}) : json(route, 404, {code: 'gone'});
  };
  const last = path => path.split('/').pop();
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: ZONE}));
  await page.route('**/api/care/days?*', route => {
    const q = new URL(route.request().url()).searchParams, days = [];
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += 86400000) days.push({date: new Date(at).toISOString().slice(0, 10), items: [], asNeeded: []});
    return json(route, 200, {today: TODAY, zone: ZONE, firstDay: null, next: null, days});
  });
  await page.route('**/api/nutrition/weigh-ins', route => route.request().method() === 'GET' ? service.weights ? json(route, 200, service.weights) : json(route, 500, {}) : write(route, () => {}, [201, {id: 'w-9', changed: []}]));
  await page.route('**/api/data/erases', route => json(route, 200, service.erases));
  await page.route('**/api/goals', route => service.fail ? json(route, ...service.fail) : answer(route, () => service.all));
  await page.route('**/api/goals/now?*', route => json(route, 200, service.now));
  await page.route(/\/api\/(goals|habits)\/(?!order|now)[^/]+$/, route => {
    const {pathname} = new URL(route.request().url());
    return service.fail ? json(route, ...service.fail) : answer(route, () => service[pathname.includes('/goals/') ? 'goal' : 'habit'][last(pathname)]);
  });
  await page.route('**/api/habits/today', route => json(route, 200, {today: TODAY, zone: ZONE, habits: []}));
  await page.route('**/api/goals/order', route => write(route, () => { const {ids} = route.request().postDataJSON(); service.all.goals.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); }));
  await page.route('**/api/habits/order', route => write(route, () => {}));
  await page.route('**/api/habits/*/ticks', route => write(route, () => {
    const {date, removed} = route.request().postDataJSON(), {weeks} = service.habit.phone.habit.result, w = weeks.findLast(x => x.from <= date);
    w.days[(Date.parse(date) - Date.parse(w.from)) / 86400000] = removed ? date === TODAY ? 'open' : 'not' : 'held';
    w.count = w.days.filter(x => x === 'held').length;
    w.left = w.days.filter(x => x === 'open').length;
  }, [201, {id: 'r-1'}]));
  await page.route('**/api/habits/*/sessions', route => write(route, () => {
    const {about, removed, both} = route.request().postDataJSON(), h = service.habit.yoga;
    if (removed) h.sessions = h.sessions.filter(s => s.id !== about); else h.sessions.find(s => s.id === about).both = both;
  }, [201, {id: 'r-2'}]));
  return service;
}

const part = page => page.locator('#go-part');
const title = page => page.locator('#s1-h');
const live = page => page.locator('#live');
const toast = page => page.locator('.te-toast');
const sheet = page => page.getByRole('dialog');
const unsent = page => part(page).getByRole('region', {name: 'Not sent yet'});
const button = (page, name) => part(page).getByRole('button', {name, exact: true});
const tab = (page, name) => page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name, exact: true});
const band = (page, name) => part(page).locator('.go-band', {hasText: name});
const evidence = page => part(page).locator('.body-strong');
const line = (page, name) => part(page).locator('.te-lines > div', {hasText: name}).locator('dd');

async function open(page) {
  await page.goto('/');
  await tab(page, 'Goals').click();
  await expect(title(page)).toHaveText('Goals');
}
async function openOne(page, name) {
  await open(page);
  await band(page, name).click();
  await expect(title(page)).toHaveText(name);
  await expect(part(page).locator('.go-two')).toBeVisible();
}
const goal = (id, result, more = {}) => s => { const g = s.goal[id].goal; Object.assign(g, more); Object.assign(g.result, result); };
const habit = (id, result, more = {}) => s => { const h = s.habit[id]; Object.assign(h, more); Object.assign(h.habit.result, result); };

// ---------- the drawn states ----------
const EVIDENCE = {
  goal: ['Body weight', () => {}, 'On track', 'The average is 0.3 kg below the line, within the margin of 0.5 kg.'],
  'goal-ahead': ['Body weight', goal('weight', {status: 'ahead', now: 79.9}), 'Ahead', 'The average is 0.8 kg below the line, outside the margin of 0.5 kg.'],
  'goal-risk': ['Body weight', goal('weight', {status: 'risk', now: 81.4}), 'At risk', 'The average is 0.7 kg above the line, outside the margin of 0.5 kg.'],
  'goal-off': ['Body weight', goal('weight', {status: 'off', now: 82.4}), 'Off track', 'The average is 1.7 kg above the line, outside the margin of 0.5 kg.'],
  'goal-stalled': ['Body weight', goal('weight', {status: 'stalled', now: 82, moved: 0.3}), 'Stalled', 'It moved 0.3 kg in 28 days, and the line asked for 2 kg.'],
  'goal-nodata': ['Body weight', goal('weight', {status: 'none', used: ['2026-12-27', TODAY]}), 'Not enough data yet', 'Weigh-ins on 2 of the last 14 days. It takes 3.'],
  'goal-keep': ['Sleep', () => {}, 'On track', 'The average is 7:27 h. Wanted is 7:30 h, give or take 20 min.'],
  'goal-own': ['Bench press', () => {}, 'On track', 'Your last entry is 1.1 kg above the line, within the margin of 1.5 kg.'],
  'goal-own-old': ['Bench press', s => { goal('bench', {status: 'none', used: ['2026-11-20']})(s); s.goal.bench.numbers = [{id: 'n-1', date: '2026-11-20', value: 85}]; }, 'Not enough data yet', 'The last entry is from Fri 20 Nov, more than 30 days ago.'],
  'goal-reached': ['Body weight', goal('weight', {status: 'reached', now: 80.4, line: 80.7}, {end: YESTERDAY}), 'Reached', 'The average at the end was 80.4 kg. The line was at 80.7 kg over the same days.'],
  'goal-notreached': ['Body weight', goal('weight', {status: 'not', now: 80.4, line: 78.6}, {end: YESTERDAY}), 'Not reached', 'The average at the end was 80.4 kg, 1.8 kg above the line.'],
  'goal-source': ['Sleep', s => { s.goal.sleep.goal = structuredClone(GOALS.goalStopped); }, 'No new data', 'Garmin does not accept the key any more, so no new nights arrive. What is saved stays.'],
};
const says = ([, , word, sentence]) => async page => {
  await expect(part(page).locator('.nu-sub .te-tag')).toHaveText(word);
  await expect(evidence(page)).toHaveText(sentence);
};
const aGoal = state => ({change: EVIDENCE[state][1], act: page => openOne(page, EVIDENCE[state][0]), check: says(EVIDENCE[state])});

const STATES = {
  goals: {act: open, check: async page => {
    await expect(part(page).getByRole('region', {name: 'Weight'})).toContainText('79.9kgtoday');
    await expect(part(page).getByRole('region', {name: 'Weight'})).toContainText('The average of the last 14 days is 80.4 kg. Your food targets use the last weigh-in.');
    await expect(band(page, 'Body weight')).toContainText('80.4 kg now, 78 kg by 31 Jan 2027');
    await expect(band(page, 'Body weight').locator('.go-due')).toHaveCount(1);
    await expect(band(page, 'Sleep')).toContainText('7:27 h now, keep 7:30 h');
    await expect(band(page, 'Sleep').locator('.go-due')).toHaveCount(0);
    await expect(band(page, 'Protein of at least 120 g')).toContainText('1 of 5 days this week, 5 days left');
    await expect(band(page, 'Yoga')).toContainText('2 of 3 sessions this week, 5 days left');
    await expect(band(page, 'Creatine')).toContainText('1 of 6 days this week, 5 days left');
    await expect(band(page, 'Yoga').getByRole('img')).toHaveAccessibleName('The four weeks before: missed, missed, missed, missed');
  }},
  empty: {change: s => { s.all = NONE; }, act: open, check: async page => {
    await expect(part(page)).toContainText('Pick something TopEnd measures already, a number to reach and a day.');
    await expect(part(page)).toContainText('Something you want to do every week.');
    for (const name of ['New goal', 'New habit']) await expect(button(page, name)).toBeVisible();
    await expect(part(page).getByRole('button', {name: /Change the order/})).toHaveCount(0);
  }},
  ended: {act: async page => { await open(page); await part(page).locator('summary').click(); }, check: async page => {
    await expect(part(page).locator('summary')).toContainText('2 goals and habits');
    await expect(part(page).locator('details li').nth(0)).toContainText('Run 8 km a weekFinished on 12 Dec');
    await expect(part(page).locator('details li').nth(1)).toContainText('No screen after 22:00Stopped on 12 Dec');
  }},
  order: {act: async page => { await open(page); await button(page, 'Change the order of goals').click(); }, check: async page => {
    await expect(sheet(page)).toHaveAccessibleName('The order of goals');
    await expect(sheet(page).getByRole('button', {name: 'Move Bench press up'})).toBeDisabled();
    await expect(sheet(page).getByRole('button', {name: 'Move Sleep down'})).toBeDisabled();
  }},
  weighins: {act: async page => { await open(page); await button(page, 'All weigh-ins').click(); }, check: async page => {
    await expect(sheet(page).locator('li')).toHaveCount(5);
    await expect(sheet(page).locator('li').first()).toContainText('79.9 kgWed 30 Dec');
  }},
  unsent: {act: async page => { await open(page); await expect(band(page, 'Body weight')).toBeVisible(); await page.context().setOffline(true); await expect(page.locator('.s1-off')).toBeVisible(); await logWeight(page, '79,6'); }, check: async page => {
    await expect(unsent(page)).toContainText('Weight, 79.6 kg, today');
    await expect(unsent(page).getByRole('button', {name: /^Send/})).toBeDisabled();
    await expect(band(page, 'Body weight')).toBeVisible();
  }},
  refused: {act: async page => { await openOne(page, 'Phone out of the bedroom'); await page.context().setOffline(true); await day(page, 'Mon 21 Dec').click(); await expect(unsent(page)).toBeVisible(); }, change: s => { s.next = [422, {code: 'gone'}]; }, check: async page => {
    await page.context().setOffline(false);
    await unsent(page).getByRole('button', {name: /^Send/}).click();
    await expect(unsent(page)).toContainText('This habit was removed on another device. The tick was not saved.');
    await expect(unsent(page).getByRole('button')).toHaveText(['Discard']);
  }},
  loading: {change: s => { s.hold = new Promise(() => {}); }, act: open, check: async page => { await expect(part(page).locator('[aria-busy="true"]')).toBeVisible(); }},
  failed: {change: s => { s.fail = [500, {}]; }, act: open, check: async page => { await expect(part(page).getByRole('heading', {name: 'Goals could not load.'})).toBeVisible(); }},
  offline: {act: async page => { await page.goto('/'); await expect(page.locator('#td-part')).toBeVisible(); await page.context().setOffline(true); await expect(page.locator('.s1-off')).toBeVisible(); await tab(page, 'Goals').click(); }, check: async page => {
    await expect(part(page)).toContainText('Your goals and habits show when you’re back online. You can still log your weight.');
    await expect(button(page, 'Log weight')).toBeVisible();
  }},
  erased: {change: s => { s.all = NONE; s.erases = [ERASE]; }, act: open, check: async page => {
    await expect(part(page)).toContainText('Goals and habits are erased');
    await expect(part(page)).toContainText('You can undo the erase until Tue 5 Jan 2027.');
    await expect(part(page).getByRole('region', {name: 'Weight'})).toContainText('79.9');
    await expect(button(page, 'New goal')).toHaveCount(0);
  }},
  ...Object.fromEntries(Object.keys(EVIDENCE).map(state => [state, aGoal(state)])),
  'goal-changed': {act: async page => { await openOne(page, 'Body weight'); await part(page).locator('summary').click(); }, check: async page => {
    await expect(part(page).locator('summary')).toContainText('Changed on 23 Nov');
    await expect(line(page, 'From 9 Nov')).toHaveText('79 kg by 31 Jan 2027');
  }},
  habit: {act: page => openOne(page, 'Protein of at least 120 g'), check: async page => {
    await expect(part(page).locator('.nu-sub')).toHaveText('5 days a weekFrom your meals');
    await expect(part(page).locator('.go-fig')).toHaveText('7weeks kept in a row');
    await expect(part(page).locator('.go-week')).toHaveCount(5);
    await expect(part(page).locator('.go-week').nth(1)).toContainText('21 Dec to 27 DecKept, 5 of 5');
    await expect(part(page).locator('.go-days button')).toHaveCount(0);
    await expect(part(page).getByRole('img', {name: 'Wed 30 Dec: not over yet'})).toBeVisible();
  }},
  'habit-training': {act: page => openOne(page, 'Yoga'), change: s => { s.habit.yoga.sessions = s.habit.yoga.sessions.filter(x => x.id !== 's-1'); }, check: async page => {
    await expect(part(page).locator('.nu-sub')).toHaveText('3 sessions a weekFrom your watch, and sessions you add');
    await expect(part(page).getByRole('region', {name: 'Sessions since 21 Dec'}).locator('li')).toHaveCount(3);
    await expect(part(page)).toContainText('A session you add counts for this habit only.');
    await expect(part(page).locator('.s1-note')).toHaveCount(0);
  }},
  'habit-double': {act: page => openOne(page, 'Yoga'), check: async page => {
    await expect(part(page).locator('.s1-note')).toContainText('On Tue 29 Dec you added 45 min by hand, and the watch recorded a session. Both count now.');
    await expect(part(page).locator('li', {hasText: 'Tue 29 Dec'})).toHaveCount(2);
  }},
  'habit-changed': {act: page => openOne(page, 'Protein of at least 120 g'), check: async page => { await expect(part(page)).toContainText('From Mon 4 Jan 2027: Protein at least 130 g on 5 days of the week.'); }},
  'habit-nodata': {act: page => openOne(page, 'Protein of at least 120 g'), change: s => { Object.assign(s.habit.protein.habit.result.weeks[2], {state: 'none', count: 2}); }, check: async page => {
    await expect(part(page).locator('.go-week').nth(2)).toContainText('Not enough data yet, 2 of 5');
    await expect(part(page)).toContainText('A week without enough data does not add to the weeks kept, and does not break them.');
  }},
  'habit-source': {act: page => openOne(page, 'Yoga'), change: s => { s.habit.yoga.habit = structuredClone(GOALS.habitStopped); s.habit.yoga.sessions = []; }, check: async page => {
    await expect(part(page).locator('.s1-note')).toContainText('No new dataGarmin does not accept the key any more, so no new activities arrive. What is saved stays.');
    await expect(part(page)).not.toContainText('this week, 5 days left');
    await expect(button(page, 'Open Settings')).toBeVisible();
  }},
  'habit-hand': {act: page => openOne(page, 'Phone out of the bedroom'), check: async page => {
    await expect(part(page).locator('.go-days button')).toHaveCount(31);
    await expect(part(page).locator('.go-week').first().locator('span[role="img"]')).toHaveCount(4);
    await expect(part(page)).toContainText('Press a day to tick it, or to clear it. A day without a tick counts as not done.');
  }},
};
const day = (page, name) => part(page).locator('.go-days').getByRole('button', {name, exact: true});
async function logWeight(page, kg) {
  await part(page).getByRole('button', {name: 'Log weight', exact: true}).first().click();
  await page.getByLabel('Weight in kg').fill(kg);
  await sheet(page).getByRole('button', {name: 'Save', exact: true}).click();
  await expect(sheet(page)).toHaveCount(0);
}

for (const [state, {change, act, check}] of Object.entries(STATES)) for (const width of [375, 1440]) {
  test(`drawn state ${state} at ${width}: as drawn, WCAG 2.2 AA in both palettes, 44 px targets, no sideways scroll, under the production header`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await page.emulateMedia({colorScheme: 'dark', reducedMotion: 'reduce'});
    const violations = await withPolicy(page);
    await setup(page, change);
    await act(page);
    await check(page);
    expect(await page.locator('#go-part button, dialog button').evaluateAll(els => els.filter(el => el.checkVisibility()).map(el => [el.textContent, el.getBoundingClientRect().height]).filter(([, h]) => h < 44))).toEqual([]);
    expect(await page.locator('.s1-main').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    for (const colorScheme of ['dark', 'light']) {
      await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
      const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
      expect(result.violations.map(v => `${colorScheme} ${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    }
    expect(await violations()).toEqual([]);
  });
}

// ---------- what a goal rests on ----------
test('a goal names its figures and the days it counted (R42, R155)', async ({page}) => {
  await setup(page);
  await openOne(page, 'Body weight');
  for (const [name, value] of [['Average', '80.4 kg'], ['The line over those days', '80.7 kg'], ['Margin', '0.5 kg'], ['Moved in 28 days', 'down 2.5 kg'], ['Counted', '5 of the last 14 days']]) await expect(line(page, name)).toHaveText(value);
  await expect(part(page)).toContainText('Days without a weigh-in are left out.');
  await expect(part(page).locator('svg[role="img"]')).toHaveAccessibleName('Body weight from 82.9 kg on 23 Nov to 78 kg on 31 Jan 2027. Average now 80.4 kg, the line 80.7 kg.');
  await expect(part(page).locator('.go-dot')).toHaveCount(13);
  await button(page, 'Goals').click();
  await openOne(page, 'Bench press');
  await expect(line(page, 'Counted')).toHaveText('The entry of Tue 8 Dec');
});

for (const [missing, words] of [[['2026-12-20', '2026-12-25'], 'Left out: 20 Dec, 25 Dec, no night from your watch.'], [['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-25'], 'Left out: 5 days, no night from your watch.']]) {
  test(`${missing.length} nights without data are named as left out (R155)`, async ({page}) => {
    await setup(page, s => { const r = s.goal.sleep.goal.result; r.used = r.used.filter(d => !missing.includes(d)); });
    await openOne(page, 'Sleep');
    await expect(part(page)).toContainText(words);
  });
}

test('a goal that moved the wrong way did not move, and says which way it went', async ({page}) => {
  await setup(page, goal('weight', {status: 'stalled', moved: -0.4}));
  await openOne(page, 'Body weight');
  await expect(evidence(page)).toContainText('It moved nothing in 28 days');
  await expect(line(page, 'Moved in 28 days')).toHaveText('up 0.4 kg');
});

for (const [measure, more, wanted, now] of [
  ['bedtime', {target: 690, start: 720}, '23:30 by 31 Jan 2027', '23:40'],
  ['wakeTime', {target: 420, start: 450}, '07:00 by 31 Jan 2027', '07:10'],
  ['training', {kind: 'running', how: 'km', target: 20, start: 10}, '20 km by 31 Jan 2027', '12.5 km'],
  ['energy', {target: 2400, start: 2600}, '2,400 kcal by 31 Jan 2027', '2,510 kcal'],
]) {
  test(`a goal on ${measure} reads in its own words`, async ({page}) => {
    await setup(page, s => {
      const value = {bedtime: 700, wakeTime: 430, training: 12.5, energy: 2510}[measure];
      goal('weight', {status: 'on', now: value, line: value, margin: 10, moved: null}, {measure, ...more})(s);
      s.goal.weight.series = s.goal.weight.series.map(p => ({...p, value}));
      Object.assign(s.all.goals.find(g => g.id === 'weight'), structuredClone(s.goal.weight.goal));
    });
    await openOne(page, {bedtime: 'Bedtime', wakeTime: 'Wake time', training: 'Run', energy: 'Energy'}[measure]);
    await expect(part(page).locator('.nu-sub')).toContainText(wanted);
    await expect(line(page, 'Average')).toHaveText(now);
    await expect(evidence(page)).toHaveText('The average is on the line.');
  });
}

for (const [reason, words, settings] of [
  ['notConnected', 'Garmin is not connected any more, so no new nights arrive.', true], ['syncStopped', 'The sync with Garmin is stopped, so no new nights arrive.', true],
  ['planEnded', 'Creatine has ended, so no new marks arrive.', false], ['planRemoved', 'Creatine was removed, so no new marks arrive.', false], ['erased', 'The nights it rests on were erased.', true],
]) {
  test(`the source of a goal: ${reason} is named in place of a result${settings ? ', with Open Settings' : ''} (R142)`, async ({page}) => {
    await setup(page, goal('sleep', {status: 'noSource', reason}, reason.startsWith('plan') ? {measure: 'plan', plan: 'cr', planName: 'Creatine'} : {}));
    await open(page);
    await band(page, 'Sleep').click();
    await expect(evidence(page)).toContainText(words);
    await expect(button(page, 'Open Settings')).toHaveCount(settings ? 1 : 0);
  });
}

test('a name the owner typed is shown as text, never as markup', async ({page}) => {
  const name = '<img src=x onerror=alert(1)>';
  await setup(page, s => { for (const g of [s.goal.bench.goal, s.all.goals[0]]) Object.assign(g, {name, unit: '<b>&'}); });
  await openOne(page, name);
  await expect(part(page).locator('.nu-sub')).toContainText('95 <b>& by');
  await expect(part(page).locator('img, .go-chart b b')).toHaveCount(0);
  await expect(part(page).locator('svg[role="img"]')).toHaveAccessibleName(/^<img src=x onerror=alert\(1\)> from 80 <b>& on/);
});

// ---------- the order ----------
test('order: Up and Down move a goal, by keyboard too, the focus stays on the moved one, and the last order is saved (R136)', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await button(page, 'Change the order of goals').click();
  const names = sheet(page).locator('li b');
  await sheet(page).getByRole('button', {name: 'Move Bench press down'}).focus();
  await page.keyboard.press('Enter');
  await expect(names).toHaveText(['Body weight', 'Bench press', 'Sleep']);
  await expect(live(page)).toHaveText('Moved to place 2.');
  await expect(sheet(page).getByRole('button', {name: 'Move Bench press down'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(names).toHaveText(['Body weight', 'Sleep', 'Bench press']);
  await expect(sheet(page).getByRole('button', {name: 'Move Bench press up'})).toBeFocused();
  await expect.poll(() => service.sent.at(-1)).toEqual(['PUT /api/goals/order', {ids: ['weight', 'sleep', 'bench']}]);
  await sheet(page).getByRole('button', {name: 'Done'}).click();
  await expect(button(page, 'Change the order of goals')).toBeFocused();
  await expect(part(page).getByRole('region', {name: 'Goals'}).locator('.go-band b')).toHaveText(['Body weight', 'Sleep', 'Bench press']);
});

for (const [what, next, words] of [['without the server', route => route.abort(), 'TopEnd can’t reach its server. The order is as it was.'], ['after a change on another device', [422, {code: 'ids'}], 'The list changed on another device. This is how it is now.']]) {
  test(`an order that is not saved ${what} goes back and says so (R136)`, async ({page}) => {
    const service = await setup(page);
    await open(page);
    await button(page, 'Change the order of goals').click();
    service.next = next;
    await sheet(page).getByRole('button', {name: 'Move Sleep up'}).click();
    await expect(toast(page)).toContainText(words);
    await expect(sheet(page).locator('li b')).toHaveText(['Bench press', 'Body weight', 'Sleep']);
    await expect(part(page).locator('.go-band b').nth(0)).toHaveText('Bench press');
  });
}

// ---------- ticks ----------
test('habit-hand: a day of the last weeks is ticked and cleared, and the count follows the service (R140)', async ({page}) => {
  const service = await setup(page);
  await openOne(page, 'Phone out of the bedroom');
  const friday = day(page, 'Fri 25 Dec'), now = day(page, 'Wed 30 Dec');
  await expect(friday).toHaveAttribute('aria-pressed', 'false');
  await friday.click();
  await expect(friday).toHaveAttribute('aria-pressed', 'true');
  await expect(friday).toBeFocused();
  await expect(live(page)).toHaveText('Phone out of the bedroom, Fri 25 Dec: done. 3 of 6 days this week, 4 days left.');
  await expect(now).toHaveAttribute('aria-pressed', 'true');
  await now.click();
  await expect(now).toHaveAttribute('aria-pressed', 'false');
  await expect(live(page)).toHaveText('Phone out of the bedroom, today: cleared. 2 of 6 days this week, 5 days left.');
  expect(service.sent).toEqual([
    ['POST /api/habits/phone/ticks', {id: expect.any(String), after: null, date: '2026-12-25', removed: false, ageMs: 0}],
    ['POST /api/habits/phone/ticks', {id: expect.any(String), after: null, date: TODAY, removed: true, ageMs: 0}],
  ]);
  await now.click();
  await expect.poll(() => service.sent.length).toBe(3);
  expect(service.sent[2][1]).toMatchObject({after: service.sent[1][1].id, removed: false});
  await expect(unsent(page)).toHaveCount(0);
});

test('an answer that was asked before a tick does not take the tick back', async ({page}) => {
  const service = await setup(page);
  await openOne(page, 'Phone out of the bedroom');
  let late;
  service.hold = new Promise(ok => { late = ok; });
  const before = service.reads.length;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', {bubbles: true})));
  await expect.poll(() => service.reads.length).toBe(before + 1);
  await day(page, 'Fri 25 Dec').click();
  await expect(live(page)).toContainText('Fri 25 Dec: done');
  late();
  await page.waitForTimeout(200);
  await expect(day(page, 'Fri 25 Dec')).toHaveAttribute('aria-pressed', 'true');
  await expect(part(page).locator('.go-week').nth(1)).toContainText('7 of 6');
});

test('two quick presses on a day end as it was, and nothing waits', async ({page}) => {
  const service = await setup(page);
  await openOne(page, 'Phone out of the bedroom');
  await day(page, 'Fri 25 Dec').dblclick();
  await expect(live(page)).toContainText('Fri 25 Dec: cleared');
  await expect(day(page, 'Fri 25 Dec')).toHaveAttribute('aria-pressed', 'false');
  expect(service.habit.phone.habit.result.weeks[3].days[4]).toBe('not');
  await expect(unsent(page)).toHaveCount(0);
});

test('unsent: a tick without a connection waits on its habit and on the tab, and is sent from there once (R150)', async ({page}) => {
  const service = await setup(page);
  await openOne(page, 'Phone out of the bedroom');
  await page.context().setOffline(true);
  await expect(page.locator('.s1-off')).toBeVisible();
  await day(page, 'Fri 25 Dec').click();
  await expect(live(page)).toHaveText('Phone out of the bedroom, Fri 25 Dec: done. Kept on this device. It counts once it is sent.');
  await expect(day(page, 'Fri 25 Dec')).toHaveAttribute('aria-pressed', 'true');
  await expect(unsent(page)).toContainText('Phone out of the bedroom, Fri 25 Dec: doneMade at 13:20');
  await button(page, 'Goals').click();
  await expect(unsent(page)).toContainText('Phone out of the bedroom, Fri 25 Dec: done');
  await page.context().setOffline(false);
  await unsent(page).getByRole('button', {name: /^Send/}).click();
  await expect(toast(page)).toContainText('SentIt counts now.');
  await expect(unsent(page)).toHaveCount(0);
  expect(service.sent.map(([path, body]) => [path, body.date, body.removed])).toEqual([['POST /api/habits/phone/ticks', '2026-12-25', false]]);
});

test('refused: an entry for a habit that is gone stays with its reason until it is discarded (R152)', async ({page}) => {
  const service = await setup(page);
  await openOne(page, 'Phone out of the bedroom');
  service.next = [422, {code: 'gone'}];
  await day(page, 'Fri 25 Dec').click();
  await expect(live(page)).toHaveText('This habit was removed on another device. The tick was not saved.');
  await expect(day(page, 'Fri 25 Dec')).toHaveAttribute('aria-pressed', 'false');
  await expect(unsent(page).getByRole('button')).toHaveText(['Discard']);
  await unsent(page).getByRole('button', {name: 'Discard'}).click();
  await expect(toast(page)).toContainText('Discarded');
  await expect(unsent(page)).toHaveCount(0);
});

test('Today leaves the waiting ticks to the Goals tab for now', async ({page}) => {
  await setup(page);
  await openOne(page, 'Phone out of the bedroom');
  await page.context().setOffline(true);
  await day(page, 'Fri 25 Dec').click();
  await expect(unsent(page)).toBeVisible();
  await tab(page, 'Today').click();
  await expect(page.locator('#td-part')).toContainText('Log weight');
  await expect(page.locator('#td-part')).not.toContainText('undefined');
});

// ---------- sessions ----------
test('habit-double: the session added by hand goes, and the recorded one stays (R141)', async ({page}) => {
  const service = await setup(page);
  await openOne(page, 'Yoga');
  await button(page, 'Remove the one I added').click();
  await expect(toast(page)).toContainText('Session removed');
  await expect(part(page).locator('li', {hasText: 'Tue 29 Dec'})).toHaveCount(1);
  await expect(part(page).locator('.s1-note')).toHaveCount(0);
  expect(service.sent).toEqual([['POST /api/habits/yoga/sessions', {id: expect.any(String), after: null, about: 's-1', date: YESTERDAY, minutes: null, both: null, removed: true, ageMs: 0}]]);
});

test('habit-double: Keep both keeps them, and the question does not come back (R141)', async ({page}) => {
  const service = await setup(page);
  await openOne(page, 'Yoga');
  await button(page, 'Keep both').click();
  await expect(toast(page)).toContainText('Both stayThey count as two sessions.');
  await expect(part(page).locator('.s1-note')).toHaveCount(0);
  await expect(part(page).locator('li', {hasText: 'Tue 29 Dec'})).toHaveCount(2);
  expect(service.sent[0][1]).toMatchObject({about: 's-1', minutes: 45, both: true, removed: false});
});

// ---------- the weight ----------
test('weighins: Change opens the weigh-in, and its save shows on the tab (R43)', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await button(page, 'All weigh-ins').click();
  await sheet(page).getByRole('button', {name: 'Change the weigh-in of Wed 30 Dec'}).click();
  await expect(sheet(page)).toHaveAccessibleName('Change a weigh-in');
  await page.getByLabel('Weight in kg').fill('79.4');
  service.next = (route, work) => { service.weights[0].kg = 79.4; return json(route, 201, {id: 'w-9', changed: []}); };
  await sheet(page).getByRole('button', {name: 'Save', exact: true}).click();
  await expect(toast(page)).toContainText('Weight saved');
  await expect(part(page).getByRole('region', {name: 'Weight'})).toContainText('79.4');
  await expect(button(page, 'All weigh-ins')).toBeFocused();
});

test('weighins: twelve at first, the rest on asking, with the focus on the first of them', async ({page}) => {
  await setup(page, s => { s.weights = Array.from({length: 15}, (_, i) => ({id: `w${i}`, date: new Date(Date.parse(TODAY) - i * 86400000).toISOString().slice(0, 10), kg: 80, only: false})); });
  await open(page);
  await button(page, 'All weigh-ins').click();
  await expect(sheet(page).locator('li')).toHaveCount(12);
  await sheet(page).getByRole('button', {name: 'Show 3 more'}).click();
  await expect(sheet(page).locator('li')).toHaveCount(15);
  await expect(sheet(page).getByRole('button', {name: 'Change the weigh-in of Fri 18 Dec'})).toBeFocused();
});

test('the weight says what it knows: too few for an average, none yet, or not loaded', async ({page}) => {
  const service = await setup(page, s => { s.now.used = [TODAY]; }), weight = part(page).getByRole('region', {name: 'Weight'});
  await open(page);
  await expect(weight).toContainText('1 weigh-in in the last 14 days. An average takes 3.');
  service.weights = [];
  await tab(page, 'Goals').click();
  await expect(weight).toContainText('No weigh-in yet.');
  service.weights = null;
  await tab(page, 'Goals').click();
  await expect(weight).toContainText('Your weigh-ins could not load.');
  await expect(band(page, 'Body weight')).toBeVisible();
});

// ---------- failures, and what may not stay ----------
test('failed: Load again reads again; with the list on screen a failure keeps it and says from when it is', async ({page}) => {
  const service = await setup(page, s => { s.fail = [500, {}]; });
  await open(page);
  await expect(part(page).getByRole('heading', {name: 'Goals could not load.'})).toBeVisible();
  service.fail = null;
  await button(page, 'Load again').click();
  await expect(band(page, 'Body weight')).toBeVisible();
  service.fail = [500, {}];
  await tab(page, 'Goals').click();
  await expect(toast(page)).toContainText('Not up to dateTopEnd can’t reach its server. This is as it was read at 13:20.');
  await expect(band(page, 'Body weight')).toBeVisible();
});

test('a goal that is gone says so, and leads back', async ({page}) => {
  await setup(page, s => { delete s.goal.weight; });
  await open(page);
  await band(page, 'Body weight').click();
  await expect(part(page)).toContainText('This goal is not there any more.');
  await button(page, 'Goals').click();
  await expect(title(page)).toHaveText('Goals');
  await expect(title(page)).toBeFocused();
});

test('without a profile the tab offers the set-up', async ({page}) => {
  await setup(page, s => { s.fail = [409, {code: 'noZone'}]; });
  await open(page);
  await expect(part(page)).toContainText('No body data or targets.');
  await expect(button(page, 'Set up')).toBeVisible();
});

test('one goal and one habit keep Goals marked in the menu, open at the top and are read out by name', async ({page}) => {
  await page.setViewportSize({width: 375, height: 600});
  await setup(page);
  await open(page);
  await band(page, 'Phone out of the bedroom').scrollIntoViewIfNeeded();
  await band(page, 'Phone out of the bedroom').click();
  await expect(title(page)).toBeFocused();
  await expect(live(page)).toHaveText('Phone out of the bedroom');
  await expect(tab(page, 'Goals')).toHaveAttribute('aria-current', 'page');
  expect(await page.locator('.s1-main').evaluate(el => el.scrollTop)).toBe(0);
});

test('a session that ended leaves no goal, no habit and no open sheet in the page (KTD13)', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await button(page, 'Change the order of goals').click();
  service.next = route => json(route, 401, {});
  await sheet(page).getByRole('button', {name: 'Move Sleep up'}).click();
  await expect(page.locator('.s1-in')).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
  for (const word of ['Bench press', 'Phone out of the bedroom', '79.9']) expect(await page.content()).not.toContain(word);
});

test('after a sign-out and a new sign-in without a load nothing read before shows (KTD13)', async ({page}) => {
  const service = await setup(page);
  await page.route('**/logout', route => route.fulfill({status: 204}));
  await openOne(page, 'Body weight');
  await page.locator('.s1-who').filter({visible: true}).click();
  await page.getByRole('button', {name: 'Sign out'}).click();
  await expect(page.locator('.s1-in')).toBeVisible();
  expect(await page.content()).not.toContain('80.4 kg');
  expect(service.sent).toEqual([]);
});

// Puts one goal as it is in the list too.
const inList = (s, id) => Object.assign(s.all.goals.find(g => g.id === id), structuredClone(s.goal[id].goal));

test('a goal past its last day shows its result in the list and on its page, also when its source has stopped since (R142)', async ({page}) => {
  await setup(page, s => {
    goal('sleep', {status: 'reached', reason: null}, {end: YESTERDAY})(s);
    inList(s, 'sleep');
    s.all.goals.find(g => g.id === 'weight').result = {...s.all.goals.find(g => g.id === 'weight').result, status: 'noSource', reason: 'erased'};
  });
  await open(page);
  await expect(band(page, 'Sleep').locator('.te-tag')).toHaveText('Reached');
  await expect(band(page, 'Body weight').locator('.te-tag')).toHaveText('No new data');
  await band(page, 'Sleep').click();
  await expect(part(page).locator('.nu-sub .te-tag')).toHaveText('Reached');
  await expect(evidence(page)).toHaveText('The average at the end was 7:27 h. The target was 7:30 h.');
  await expect(button(page, 'Open Settings')).toHaveCount(0);
});

test('a goal past its target whose deadline was moved is full in the list and reads as reached (R135)', async ({page}) => {
  await setup(page, s => { goal('weight', {status: 'early', now: 77, line: 78, moved: null, asked: null}, {start: 78, target: 78})(s); inList(s, 'weight'); });
  await open(page);
  expect(await band(page, 'Body weight').evaluate(el => el.style.getPropertyValue('--lv'))).toBe('1.000');
  await band(page, 'Body weight').click();
  await expect(evidence(page)).toHaveText('The average is at 77 kg, so the target of 78 kg is reached before 31 Jan 2027.');
  await button(page, 'Change').click();
  await expect(part(page)).toContainText('It stands at 80.4 kg now. The new line starts today. The earlier version stays in view.');
});

for (const [what, id, name, result, more] of [
  ['past its target whose deadline was moved', 'weight', 'Body weight', {now: 77, line: 78}, {start: 78, target: 78}],
  ['to keep a number', 'sleep', 'Sleep', {}, {}],
]) {
  test(`a goal that says Reached shows a full level: one ${what}, past its last day (R42)`, async ({page}) => {
    await setup(page, s => { goal(id, {...result, status: 'reached', reason: null}, {...more, end: YESTERDAY})(s); inList(s, id); });
    await open(page);
    await expect(band(page, name).locator('.te-tag')).toHaveText('Reached');
    expect(await band(page, name).evaluate(el => el.style.getPropertyValue('--lv'))).toBe('1.000');
  });
}

test('a typed number to keep is judged by the last entry, and says so', async ({page}) => {
  const keep = {type: 'keep', target: 85, start: null};
  const service = await setup(page, goal('bench', {status: 'on', now: 86, line: 85, margin: 2}, keep));
  await openOne(page, 'Bench press');
  await expect(evidence(page)).toHaveText('Your last entry is 86 kg. Wanted is 85 kg, give or take 2 kg.');
  goal('bench', {status: 'off', now: 90})(service);
  await tab(page, 'Goals').click();
  await band(page, 'Bench press').click();
  await expect(evidence(page)).toHaveText('Your last entry is 90 kg, more than 2 kg from the 85 kg you want.');
});

for (const [status, now, line, margin, words] of [
  ['on', 78.002, 78.602, 0.6, 'The average is 0.6 kg below the line, within the margin of 0.6 kg.'],
  ['risk', 79.242, 78.602, 0.6, 'The average is 0.64 kg above the line, outside the margin of 0.6 kg.'],
  ['risk', 78.645, 78.602, 0.04, 'The average is 0.043 kg above the line, outside the margin of 0.04 kg.'],
  ['on', 78.61, 78.602, 0.6, 'The average is on the line.'],
]) {
  test(`the sentence of a goal never contradicts its status: ${status}, ${now} beside ${line}, margin ${margin}`, async ({page}) => {
    await setup(page, goal('weight', {status, now, line, margin}));
    await openOne(page, 'Body weight');
    await expect(evidence(page)).toHaveText(words);
  });
}

test('a typed goal that is over names the entry that was counted, not a newer one', async ({page}) => {
  await setup(page, s => { goal('bench', {status: 'not', now: 85, used: ['2026-12-08']}, {end: '2026-12-10'})(s); s.goal.bench.numbers.unshift({id: 'n-9', date: '2026-12-20', value: 99}); });
  await openOne(page, 'Bench press');
  await expect(line(page, 'Counted')).toHaveText('The entry of Tue 8 Dec');
});

test('the message about old data names the time its own screen was read', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await expect(band(page, 'Body weight')).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-30T12:45:00Z'));
  await band(page, 'Body weight').click();
  await expect(part(page).locator('.go-two')).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-30T12:50:00Z'));
  service.fail = [500, {}];
  await tab(page, 'Goals').click();
  await expect(toast(page)).toContainText('This is as it was read at 13:20.');
  await band(page, 'Body weight').click();
  await expect(toast(page)).toContainText('This is as it was read at 13:45.');
});
