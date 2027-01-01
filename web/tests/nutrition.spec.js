import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.use({serviceWorkers: 'block'});

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const ZONE = 'Europe/Berlin';
const NOW = new Date('2026-12-22T09:30:00Z');
const TODAY = '2026-12-22';
const WEEK = ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', TODAY];

const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
const item = (name, kcal, quantity = 100) => ({name, fdcId: 170000, quantity, unit: 'g', liquid: false, kcal,
  macros: {proteinG: kcal / 40, carbs: {totalG: kcal / 16}, fat: {totalG: kcal / 90}}, micros: [], confidence: 0.8});
const sums = items => items.reduce((t, i) => ({kcal: t.kcal + i.kcal, proteinG: t.proteinG + i.macros.proteinG, carbsG: t.carbsG + i.macros.carbs.totalG, fatG: t.fatG + i.macros.fat.totalG}), {kcal: 0, proteinG: 0, carbsG: 0, fatG: 0});

function meal(id, date, utc, kcal, o = {}) {
  const items = o.items || [item(o.name || `Meal ${id}`, kcal)];
  return {id, proposalId: `p-${id}`, source: o.source || 'photo', author: 'sub-1', eatenAt: `${date}T${utc}:00Z`, version: 1, items, totals: sums(items),
    aiError: {kcal: o.err ?? 0, proteinG: 0, carbsG: 0, fatG: 0}, changedAt: o.changedAt || null, deleted: false, proposed: o.proposed ?? kcal};
}

const avg = (photo, typed) => ({photo: {count: photo[0], meanKcal: photo[1], meanAbsKcal: Math.abs(photo[1])}, typed: {count: typed[0], meanKcal: typed[1], meanAbsKcal: Math.abs(typed[1])}});

// A fake service: meals by id, targets per date (fast dates have no energy shortfall), PUT and DELETE change the store.
async function setup(page, {meals = [], fast = [], ai = avg([0, 0], [0, 0]), targets = true, training = {}} = {}) {
  await page.clock.setFixedTime(NOW);
  const store = new Map(meals.map(m => [m.id, m]));
  const calls = {put: [], del: [], proposals: 0, days: 0, holdDays: null, daysStatus: 200, answer: null, targets, training};
  const dateOf = m => new Date(Date.parse(m.eatenAt) + 3600000).toISOString().slice(0, 10);
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: ZONE}));
  await page.route('**/api/nutrition/days?*', async route => {
    calls.days++;
    const url = new URL(route.request().url());
    expect(url.searchParams.get('zone')).toBe(ZONE);
    const dates = WEEK.filter(d => d >= url.searchParams.get('from') && d <= url.searchParams.get('to'));
    const body = dates.map(date => {
      const list = [...store.values()].filter(m => !m.deleted && dateOf(m) === date);
      return {date, totals: list.reduce((t, m) => ({kcal: t.kcal + m.totals.kcal}), {kcal: 0}), meals: list};
    });
    const {daysStatus} = calls;
    await calls.holdDays;
    return json(route, daysStatus, body);
  });
  await page.route('**/api/nutrition/targets?*', route => calls.targets
    ? json(route, 200, WEEK.filter(date => calls.training[date] !== null).map(date => ({date, dayType: 'easy', goalPhase: 'staySteady', fast: fast.includes(date), kcal: 2400, proteinG: 60, fatG: 27, carbsG: 150, restingKcal: 1750, activityKcal: 300, activitySource: 'planned', plannedActivityKcal: 300, recordedActivityKcal: 0, dayComplete: date < TODAY, weightKg: 80, weightDate: '2026-12-20', settingsId: null, ...calls.training[date]})))
    : json(route, 404, {}));
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, ai));
  await page.route('**/api/nutrition/meals/*', route => {
    const req = route.request(), id = decodeURIComponent(new URL(req.url()).pathname.split('/').pop()), m = store.get(id);
    const status = calls.answer && calls.answer(req.method(), store, id);
    if (status) return json(route, status, {});
    if (req.method() === 'DELETE') { calls.del.push(id); store.set(id, {...m, deleted: true}); return route.fulfill({status: 204}); }
    const body = req.postDataJSON();
    calls.put.push({id, body});
    const totals = sums(body.items);
    const next = {...m, eatenAt: body.eatenAt, items: body.items, totals, version: m.version + 1, changedAt: NOW.toISOString(), aiError: {kcal: m.proposed - totals.kcal, proteinG: 0, carbsG: 0, fatG: 0}};
    store.set(id, next);
    return json(route, 200, next);
  });
  await page.route('**/api/nutrition/proposals', route => {
    calls.proposals++;
    return json(route, 201, {id: 'p9', source: 'typed', provider: 'Claude', model: 'claude-sonnet', durationMs: 3000, tokens: 8000, items: [item('Porridge', 350)], totals: {kcal: 350}, confidence: 0.8, photo: null, status: 'unconfirmed', createdAt: NOW.toISOString()});
  });
  return calls;
}

async function open(page) {
  await page.goto('/');
  await page.getByRole('button', {name: 'Nutrition', exact: true}).filter({visible: true}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Nutrition'})).toBeFocused();
  await expect(page.locator('.te-week')).toBeVisible();
}

async function axe(page) {
  for (const colorScheme of ['dark', 'light']) {
    await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
    const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
    expect(result.violations.map(v => `${colorScheme} ${v.id}: ${v.nodes.map(x => x.target.join(' ')).join(', ')}`)).toEqual([]);
  }
}

const day = (page, label) => page.getByRole('group', {name: 'Energy per day, last 7 days'}).getByRole('button', {name: new RegExp('^' + label)});

for (const width of [375, 1440]) {
  test.describe(`at ${width}`, () => {
    test.use({viewport: {width, height: 900}});

    test('a day under, at and over its target; the week shows seven bars against the top end (R27, R10)', async ({page}) => {
      await setup(page, {meals: [
        meal('a', TODAY, '07:00', 1200, {name: 'Oats with yogurt'}), meal('b', TODAY, '11:30', 600, {name: 'Chicken salad'}),
        meal('c', '2026-12-21', '12:00', 2400, {name: 'Big lunch'}),
        meal('d', '2026-12-20', '18:00', 2700, {name: 'Feast'}),
      ]});
      await open(page);
      const bars = page.getByRole('group', {name: 'Energy per day, last 7 days'}).getByRole('button');
      await expect(bars).toHaveCount(7);
      await expect(bars.nth(6)).toHaveAttribute('aria-pressed', 'true');
      await expect(bars.nth(6)).toHaveAccessibleName('Tue 22 Dec: 1,800 of 2,400 kcal');
      await expect(bars.nth(0)).toHaveAccessibleName('Wed 16 Dec: 0 of 2,400 kcal');
      expect(await bars.nth(6).evaluate(el => el.style.getPropertyValue('--lv'))).toBe('0.75');
      await expect(page.locator('#s1-h + .nu-sub')).toContainText('Today, Tue 22 Dec');

      const level = page.locator('#n-day');
      await expect(level).toHaveAccessibleName('Energy: 1,800 of 2,400 kilocalories counted');
      await expect(level.locator('.te-hero')).toContainText('600');
      await expect(level.locator('.te-hero')).toContainText('kcal of headroom');
      await expect(level.locator('.te-layer')).toHaveCount(2);
      await expect(level.locator('.te-layer').first()).toContainText('08:00, from a photo');
      await expect(page.locator('.te-bands .te-band').filter({hasText: 'Protein'})).toContainText('45');
      await expect(page.locator('.te-bands .te-band').filter({hasText: 'Protein'})).toContainText('of 60 g');
      const meals = page.getByRole('region', {name: 'Meals', exact: true});
      await expect(meals.locator('.te-meal h3')).toHaveText(['Oats with yogurt', 'Chicken salad']);
      await expect(meals.locator('.te-meal').first()).toContainText('08:00, from a photo. AI guess was right');
      await axe(page);

      await day(page, 'Mon 21 Dec').click();
      await expect(day(page, 'Mon 21 Dec')).toHaveAttribute('aria-pressed', 'true');
      await expect(day(page, 'Mon 21 Dec')).toBeFocused();
      await expect(page.locator('#s1-h + .nu-sub')).toHaveText('Mon 21 DecEasy day, from Settings');
      await expect(level.locator('.te-hero')).toContainText('0');
      await expect(level).not.toHaveClass(/te-level--over/);

      await day(page, 'Sun 20 Dec').click();
      await expect(level).toHaveClass(/te-level--over/);
      await expect(level.locator('.te-past')).toContainText('+300');
      await expect(level.locator('.te-past')).toContainText('kcal over the top end');
      await axe(page);
    });

    test('the line under the date names the training energy in the shown day’s target and its source (R126)', async ({page}) => {
      const recorded = (kcal, o) => ({activityKcal: kcal, activitySource: 'recorded', recordedActivityKcal: kcal, ...o});
      const calls = await setup(page, {training: {
        [TODAY]: {activityKcal: 600, plannedActivityKcal: 600, recordedActivityKcal: 64},
        '2026-12-20': recorded(1284, {plannedActivityKcal: 600}), '2026-12-19': recorded(180), '2026-12-18': recorded(438, {dayComplete: false}), '2026-12-17': null,
      }});
      await open(page);
      const line = page.locator('#nu-part .top > .nu-sub + p');
      await expect(line).toHaveText('Training in this target: 600 kcal, planned. 64 kcal recorded so far.');
      await axe(page);
      for (const [label, text] of [
        ['Mon 21 Dec', '300 kcal, planned. Nothing was recorded.'], ['Sun 20 Dec', '1,284 kcal, recorded. Planned: 600 kcal.'],
        ['Sat 19 Dec', '180 kcal, recorded. Planned: 300 kcal.'], ['Fri 18 Dec', '438 kcal, recorded. More than the 300 kcal planned.'],
      ]) {
        await day(page, label).click();
        await expect(line).toHaveText(`Training in this target: ${text}`);
      }
      await axe(page);
      await day(page, 'Thu 17 Dec').click();
      await expect(page.getByText('No target for this day yet.')).toBeVisible();
      await expect(page.getByText('Training in this target')).toHaveCount(0);

      calls.training = {[TODAY]: recorded(720, {kcal: 2520, plannedActivityKcal: 600})};
      await goTo(page, 'Today');
      await goTo(page, 'Nutrition');
      await day(page, 'Tue 22 Dec').click();
      await expect(line).toHaveText('Training in this target: 720 kcal, recorded. More than the 600 kcal planned.');
      await expect(page.locator('#n-day')).toHaveAccessibleName('Energy: 0 of 2,520 kilocalories counted');
      calls.training = {};
      await goTo(page, 'Today');
      await goTo(page, 'Nutrition');
      await expect(line).toHaveText('Training in this target: 300 kcal, planned. No activity from your watch yet.');

      calls.targets = false;
      await goTo(page, 'Today');
      await goTo(page, 'Nutrition');
      await expect(page.getByText('No target for this day yet.')).toBeVisible();
      await expect(page.getByText('Training in this target')).toHaveCount(0);
    });

    test('a fast day with no meals shows "Fast", not a shortfall; a fast day with meals says so (R28, AE4)', async ({page}) => {
      await setup(page, {fast: ['2026-12-21', TODAY], meals: [meal('a', TODAY, '18:00', 500, {name: 'Broth'})]});
      await open(page);
      await day(page, 'Mon 21 Dec').click();
      await expect(day(page, 'Mon 21 Dec')).toHaveAccessibleName('Mon 21 Dec: fast');
      const fast = page.locator('#n-fast');
      await expect(fast.getByRole('heading', {level: 2, name: 'Fast'})).toBeVisible();
      await expect(fast).toContainText('An empty log is not a shortfall.');
      await expect(page.locator('.nu-sub .te-tag')).toHaveText('Fast');
      await expect(page.locator('#n-day')).toHaveCount(0);
      await expect(page.getByText('kcal of headroom')).toHaveCount(0);
      await expect(page.getByText('No meals yet')).toHaveCount(0);
      const none = page.getByRole('region', {name: 'Meals', exact: true});
      await expect(none).toContainText('No meals on this fast day.');
      await expect(none.getByRole('button', {name: 'Log a meal'})).toBeVisible();
      await axe(page);
      await day(page, 'Tue 22 Dec').click();
      await expect(page.locator('.nu-sub .te-tag')).toHaveText('Fast day, meals logged');
      await expect(page.locator('#n-day')).toBeVisible();
      await expect(page.getByRole('region', {name: 'Meals', exact: true}).locator('.te-meal h3')).toHaveText('Broth');
      await axe(page);
    });

    test('each meal shows how far the AI was off; the averages are not on Nutrition (R81, AE2)', async ({page}) => {
      await setup(page, {meals: [meal('a', TODAY, '11:00', 800, {name: 'Pasta', err: -180, proposed: 620}), meal('b', TODAY, '07:00', 300, {name: 'Toast', source: 'typed', err: 40})],
        ai: avg([4, -95], [2, 30])});
      await open(page);
      const meals = page.getByRole('region', {name: 'Meals', exact: true}).locator('.te-meal');
      await expect(meals.filter({hasText: 'Pasta'})).toContainText('AI guessed 180 kcal too low');
      await expect(meals.filter({hasText: 'Toast'})).toContainText('AI guessed 40 kcal too high');
      await expect(meals.filter({hasText: 'Toast'})).toContainText('08:00, typed');
      await expect(page.getByText('How far the AI was off')).toHaveCount(0);
      await expect(page.getByText('Photo meals')).toHaveCount(0);
      await axe(page);
    });

    test('changing a meal saves a new version, the totals follow and it shows "changed on"; deleting takes it out of the totals (R85, AE14)', async ({page}) => {
      const calls = await setup(page, {meals: [meal('a', TODAY, '11:00', 800, {name: 'Rice bowl', items: [item('Rice bowl', 800, 400)]}), meal('b', TODAY, '07:00', 400, {name: 'Eggs'})]});
      await open(page);
      const level = page.locator('#n-day');
      await expect(level).toHaveAccessibleName('Energy: 1,200 of 2,400 kilocalories counted');
      await page.getByRole('button', {name: 'Change Rice bowl'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Change the meal'})).toBeFocused();
      await expect(page.getByLabel('Meal time')).toHaveValue('2026-12-22T12:00');
      await page.getByLabel('Portion of Rice bowl in grams').fill('350');
      await expect(page.locator('#p-totals')).toContainText('700 kcal');
      await expect(page.locator('#st-0')).toHaveText('Changed by you. It was 400 g');
      await axe(page);
      await page.getByRole('button', {name: 'Save the change'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Nutrition'})).toBeVisible();
      expect(calls.put).toHaveLength(1);
      expect(calls.put[0].id).toBe('a');
      expect(calls.put[0].body.eatenAt).toBe('2026-12-22T11:00:00.000Z');
      expect(calls.put[0].body.items.map(i => [i.name, i.quantity, i.kcal])).toEqual([['Rice bowl', 350, 700]]);
      await expect(level).toHaveAccessibleName('Energy: 1,100 of 2,400 kilocalories counted');
      const rice = page.getByRole('region', {name: 'Meals', exact: true}).locator('.te-meal').filter({hasText: 'Rice bowl'});
      await expect(rice).toContainText('700');
      await expect(rice).toContainText('Changed on 22 Dec 2026');
      await expect(page.locator('#live')).toHaveText('Changed. The earlier version is kept.');

      await page.getByRole('button', {name: 'Delete Eggs'}).click();
      const dialog = page.getByRole('dialog', {name: 'Delete this meal?'});
      await expect(dialog).toContainText('stays saved, with its earlier versions');
      await axe(page);
      await dialog.getByRole('button', {name: 'Keep'}).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(calls.del).toHaveLength(0);
      await page.getByRole('button', {name: 'Delete Eggs'}).click();
      await page.getByRole('dialog').getByRole('button', {name: 'Delete', exact: true}).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByRole('region', {name: 'Meals', exact: true}).locator('.te-meal')).toHaveCount(1);
      await expect(level).toHaveAccessibleName('Energy: 700 of 2,400 kilocalories counted');
      expect(calls.del).toEqual(['b']);
      await expect(page.locator('#live')).toHaveText('Deleted. It no longer counts.');
    });

    test('Change the meal starts at the top, also when opened from a scrolled day', async ({page}) => {
      await page.setViewportSize({width, height: 500});
      const before = ['06:00', '07:00', '08:00', '09:00'].map((at, i) => meal(`m${i}`, TODAY, at, 200, {name: `Snack ${i}`}));
      await setup(page, {meals: [...before, meal('a', TODAY, '11:00', 800, {name: 'Rice bowl'})]});
      await open(page);
      const main = page.locator('.s1-main');
      await page.getByRole('button', {name: 'Change Rice bowl'}).scrollIntoViewIfNeeded();
      expect(await main.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
      await page.getByRole('button', {name: 'Change Rice bowl'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Change the meal'})).toBeFocused();
      expect(await main.evaluate(el => el.scrollTop)).toBe(0);
    });

    test('Change the meal adds a food the AI missed, as the check of a proposal does (R85)', async ({page}) => {
      const calls = await setup(page, {meals: [meal('a', TODAY, '11:00', 800, {name: 'Rice bowl'})]});
      await open(page);
      await page.getByRole('button', {name: 'Change Rice bowl'}).click();
      await expect(page.locator('#st-0')).toHaveText('As confirmed');
      await page.getByLabel('Add a food the AI missed').fill('porridge');
      await page.getByRole('button', {name: 'Add', exact: true}).click();
      await expect(page.locator('#st-1')).toHaveText('Added by you');
      await expect(page.locator('#p-totals .is-sum dd')).toHaveText('1,150 kcal');
      await expect(page.getByLabel('Add a food the AI missed')).toBeFocused();
      await axe(page);
      await page.getByRole('button', {name: 'Save the change'}).click();
      await expect(page.locator('#n-day')).toHaveAccessibleName('Energy: 1,150 of 2,400 kilocalories counted');
      expect(calls.put[0].body.items.map(i => [i.name, i.quantity, i.kcal])).toEqual([['Rice bowl', 100, 800], ['Porridge', 100, 350]]);
    });

    test('Cancel leaves the meal as it was', async ({page}) => {
      const calls = await setup(page, {meals: [meal('a', TODAY, '11:00', 800, {name: 'Rice bowl'})]});
      await open(page);
      await page.getByRole('button', {name: 'Change Rice bowl'}).click();
      await page.getByRole('button', {name: 'Remove Rice bowl'}).click();
      await expect(page.getByRole('button', {name: 'Add one food, or delete the meal'})).toBeDisabled();
      await page.getByRole('button', {name: 'Cancel'}).click();
      await expect(page.getByRole('button', {name: 'Change Rice bowl'})).toBeFocused();
      expect(calls.put).toHaveLength(0);
    });

    test('captures not sent yet are listed on Nutrition with Send and Discard (R78)', async ({page}) => {
      const calls = await setup(page);
      await page.goto('/');
      await page.getByRole('button', {name: 'Nutrition', exact: true}).filter({visible: true}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Nutrition'})).toBeVisible();
      await page.evaluate(() => new Promise((ok, no) => {
        const req = indexedDB.open('topend');
        req.onsuccess = () => {
          const tx = req.result.transaction('unsent', 'readwrite');
          tx.objectStore('unsent').put({id: 'u1', kind: 'typed', photo: null, text: 'porridge with berries', takenAt: '2026-12-22T07:05:00Z', keptAt: '2026-12-22T07:05:01Z'});
          tx.objectStore('unsent').put({id: 'u2', kind: 'typed', photo: null, text: 'an apple', takenAt: '2026-12-21T15:00:00Z', keptAt: '2026-12-22T07:06:00Z'});
          tx.oncomplete = () => { req.result.close(); ok(); };
          tx.onerror = () => no(tx.error);
        };
      }));
      await page.reload();
      await page.getByRole('button', {name: 'Nutrition', exact: true}).filter({visible: true}).click();
      const list = page.getByRole('region', {name: 'Not sent yet'});
      await expect(list.locator('.s1-row')).toHaveCount(2);
      await expect(list).toContainText('Made at 08:05');
      await expect(list).toContainText('Made at 21 Dec, 16:00');
      await axe(page);
      await list.getByRole('button', {name: 'Discard an apple, made at 21 Dec, 16:00'}).click();
      const dialog = page.getByRole('dialog', {name: 'Discard this capture?'});
      await expect(dialog).toContainText('It can’t be recovered.');
      await dialog.getByRole('button', {name: 'Discard'}).click();
      await expect(list.locator('.s1-row')).toHaveCount(1);
      await expect(page.locator('#live')).toHaveText('Discarded.');
      await list.getByRole('button', {name: 'Send porridge with berries, made at 08:05'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeVisible();
      expect(calls.proposals).toBe(1);
    });

    test('opening offline shows the screen and what waits on the device, nothing loading', async ({page, context}) => {
      await setup(page);
      await open(page);
      await context.setOffline(true);
      await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
      await expect(page.getByRole('heading', {level: 1, name: 'Nutrition'})).toBeVisible();
      await expect(page.locator('.te-week')).toBeVisible();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    });

    test('with no target for the day, the totals show without a level, and today with no meals invites a log', async ({page}) => {
      await setup(page, {targets: false});
      await open(page);
      await expect(page.locator('#n-day')).toHaveCount(0);
      await expect(page.getByText('No target for this day yet.')).toBeVisible();
      await expect(page.getByText('No meals yet. Tap + to log one.')).toBeVisible();
      await page.getByRole('button', {name: 'Log a meal', exact: true}).filter({hasText: 'Log a meal'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeFocused();
      await axe(page);
    });
  });
}

const held = () => { let release; const until = new Promise(ok => { release = ok; }); return {until, release}; };
const change = (page, name) => page.getByRole('button', {name: `Change ${name}`}).click();
const goTo = (page, name) => page.getByRole('button', {name, exact: true}).filter({visible: true}).click();

for (const write of ['Delete', 'Change']) {
  test(`${write}: a week read before it and answered after it is never drawn`, async ({page}) => {
    const calls = await setup(page, {meals: [meal('a', TODAY, '11:00', 800, {name: 'Rice bowl'}), meal('b', TODAY, '07:00', 400, {name: 'Eggs'})]});
    await open(page);
    const wait = held(), before = calls.days;
    calls.holdDays = wait.until;
    await goTo(page, 'Today');
    await goTo(page, 'Nutrition');
    await expect.poll(() => calls.days).toBe(before + 1);
    calls.holdDays = null;
    if (write === 'Delete') {
      await page.getByRole('button', {name: 'Delete Eggs'}).click();
      await page.getByRole('dialog').getByRole('button', {name: 'Delete', exact: true}).click();
      await expect.poll(() => calls.del).toEqual(['b']);
    } else {
      await change(page, 'Eggs');
      await page.getByLabel('Portion of Eggs in grams').fill('50');
      await page.getByRole('button', {name: 'Save the change'}).click();
      await expect.poll(() => calls.put.length).toBe(1);
    }
    wait.release();
    await expect(page.locator('#live')).toHaveText(write === 'Delete' ? 'Deleted. It no longer counts.' : 'Changed. The earlier version is kept.');
    await expect(page.locator('#n-day')).toHaveAccessibleName(`Energy: ${write === 'Delete' ? '800' : '1,000'} of 2,400 kilocalories counted`);
  });
}

for (const width of [375, 1440]) {
  test(`at ${width}: the day type says that it comes from the plan, with the way to the week plan, or from Settings (R181)`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    const plan = {dayType: 'hard', dayTypeSource: 'plan'};
    await setup(page, {fast: ['2026-12-20', '2026-12-19'], meals: [meal('a', '2026-12-20', '12:00', 500, {name: 'Broth'})],
      training: {[TODAY]: plan, '2026-12-21': {dayType: 'rest', dayTypeSource: 'settings'}, '2026-12-20': plan, '2026-12-19': plan, '2026-12-18': null}});
    await open(page);
    const tags = page.locator('.nu-sub .te-tag'), way = page.locator('.nu-sub').getByRole('button', {name: 'Open the week plan'});
    await expect(tags).toHaveText(['Hard day, from your plan']);
    expect((await way.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await axe(page);
    for (const [label, texts, ways] of [['Mon 21 Dec', ['Rest day, from Settings'], 0], ['Sun 20 Dec', ['Fast day, meals logged', 'Hard day, from your plan'], 1], ['Sat 19 Dec', ['Fast'], 0], ['Fri 18 Dec', [], 0]]) {
      await day(page, label).click();
      await expect(tags).toHaveText(texts);
      await expect(way).toHaveCount(ways);
    }
    await day(page, 'Tue 22 Dec').click();
    await way.click();
    await expect(page.getByRole('heading', {level: 1, name: 'Body'})).toBeFocused();
  });
}

test('the weight line names the weight and date the shown day’s targets rest on, and opens the sheet; a saved weight shows at once (R80, R43)', async ({page}) => {
  const calls = await setup(page, {training: {[TODAY]: {weightKg: 79.94, weightDate: '2026-12-21'}, '2026-12-17': null}}), sent = [];
  await page.route('**/api/nutrition/weigh-ins', route => {
    if (route.request().method() === 'GET') return json(route, 200, [{id: 'w1', date: '2026-12-21', kg: 79.9, only: true}]);
    sent.push(route.request().postDataJSON());
    calls.training[TODAY] = {weightKg: 79.6, weightDate: TODAY};
    return json(route, 201, {id: sent[0].id, changed: []});
  });
  await open(page);
  const box = page.getByRole('region', {name: 'Weight', exact: true}), log = box.getByRole('button', {name: 'Log weight'});
  await expect(box.locator('p')).toHaveText('Targets for Tue 22 Dec rest on 79.9 kg, weighed Mon 21 Dec.');
  await day(page, 'Sun 20 Dec').click();
  await expect(box.locator('p')).toHaveText('Targets for Sun 20 Dec rest on 80.0 kg, weighed Sun 20 Dec.');
  await day(page, 'Thu 17 Dec').click();
  await expect(box.locator('p')).toHaveCount(0);
  await day(page, 'Tue 22 Dec').click();
  await axe(page);
  await log.click();
  await expect(page.getByLabel('Day', {exact: true})).toHaveValue(TODAY);
  await page.getByLabel('Weight in kg').fill('79.6');
  await page.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(page.locator('.te-toast')).toContainText('79.6 kg, today. Your food targets follow.');
  await expect(box.locator('p')).toHaveText('Targets for Tue 22 Dec rest on 79.6 kg, weighed Tue 22 Dec.');
  await expect(log).toBeFocused();
  expect(sent).toHaveLength(1);
});

test('without a connection Nutrition keeps a weight, and Today lists it (R150)', async ({page}) => {
  await setup(page);
  await open(page);
  await page.context().setOffline(true);
  await page.getByRole('button', {name: 'Log weight'}).click();
  await page.getByLabel('Weight in kg').fill('79.6');
  await page.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(page.locator('.te-toast')).toContainText('Kept on this device');
  await page.getByRole('button', {name: 'Today', exact: true}).filter({visible: true}).click();
  await expect(page.getByRole('region', {name: 'Not sent yet'})).toContainText('Weight, 79.6 kg, today');
});

test('a deleted meal leaves the screen also when the week cannot be read again', async ({page}) => {
  const calls = await setup(page, {meals: [meal('a', TODAY, '11:00', 800, {name: 'Rice bowl'}), meal('b', TODAY, '07:00', 400, {name: 'Eggs'})]});
  await open(page);
  calls.daysStatus = 503;
  await page.getByRole('button', {name: 'Delete Eggs'}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Delete', exact: true}).click();
  await expect(page.locator('#live')).toHaveText('Deleted. It no longer counts.');
  await expect(page.locator('#n-day')).toHaveAccessibleName('Energy: 800 of 2,400 kilocalories counted');
});

test('a food stored at 0 g never becomes a portion with 0 kcal; a portion of 0 is not saved', async ({page}) => {
  const calls = await setup(page, {meals: [meal('a', TODAY, '11:00', 800, {items: [item('Rice', 800), item('Oil', 0, 0)]})]});
  await open(page);
  await change(page, 'Rice, Oil');
  const save = page.getByRole('button', {name: 'Save the change'});
  await expect(page.locator('#st-1')).toHaveText('No values at 0 g. Remove it and add it again.');
  await page.getByLabel('Portion of Oil in grams').fill('100');
  await expect(page.locator('#st-1')).toHaveText('No values at 0 g. Remove it and add it again.');
  await save.click();
  await expect(page.locator('#live')).toHaveText('Not saved. Oil: No values at 0 g. Remove it and add it again.');
  await page.getByRole('button', {name: 'Remove Oil'}).click();
  await page.getByLabel('Portion of Rice in grams').fill('');
  await save.click();
  await expect(page.getByLabel('Portion of Rice in grams')).toBeFocused();
  expect(calls.put).toHaveLength(0);
  await page.getByLabel('Portion of Rice in grams').fill('50');
  await save.click();
  await expect(page.getByRole('heading', {level: 1, name: 'Nutrition'})).toBeVisible();
  expect(calls.put[0].body.items.map(i => [i.name, i.quantity, i.kcal])).toEqual([['Rice', 50, 400]]);
});

test('a reconnect keeps an open change; going to Nutrition again leaves it', async ({page, context}) => {
  await setup(page, {meals: [meal('a', TODAY, '11:00', 800, {name: 'Rice bowl'})]});
  await open(page);
  await change(page, 'Rice bowl');
  await page.getByLabel('Portion of Rice bowl in grams').fill('350');
  await page.getByLabel('Meal time').fill('2026-12-22T13:15');
  await page.getByLabel('Add a food the AI missed').fill('an ap');
  await context.setOffline(true);
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
  await context.setOffline(false);
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
  await expect(page.getByRole('heading', {level: 1, name: 'Change the meal'})).toBeVisible();
  await expect(page.getByLabel('Portion of Rice bowl in grams')).toHaveValue('350');
  await expect(page.getByLabel('Meal time')).toHaveValue('2026-12-22T13:15');
  await expect(page.getByLabel('Add a food the AI missed')).toHaveValue('an ap');
  await goTo(page, 'Nutrition');
  await expect(page.locator('.te-week')).toBeVisible();
});

for (const [status, how] of [[409, 'was changed or deleted meanwhile'], [404, 'is no longer stored']]) {
  test(`Delete answered ${status}: says so, never "server", and reads the week again`, async ({page}) => {
    const calls = await setup(page, {meals: [meal('a', TODAY, '11:00', 800, {name: 'Rice bowl'}), meal('b', TODAY, '07:00', 400, {name: 'Eggs'})]});
    await open(page);
    calls.answer = (method, store, id) => { store.delete(id); return status; };
    await page.getByRole('button', {name: 'Delete Eggs'}).click();
    await page.getByRole('dialog').getByRole('button', {name: 'Delete', exact: true}).click();
    await expect(page.locator('#live')).toHaveText(`Not deleted. This meal ${how}. The day is up to date now.`);
    await expect(page.getByRole('button', {name: 'Delete Eggs'})).toHaveCount(0);
    await expect(page.locator('#n-day')).toHaveAccessibleName('Energy: 800 of 2,400 kilocalories counted');
    await expect(page.getByRole('heading', {level: 1, name: 'Nutrition'})).toBeFocused();
  });

  test(`Save the change answered ${status}: says so, never "server", and shows the day as stored`, async ({page}) => {
    const calls = await setup(page, {meals: [meal('a', TODAY, '11:00', 800, {name: 'Rice bowl'}), meal('b', TODAY, '07:00', 400, {name: 'Eggs'})]});
    await open(page);
    await change(page, 'Eggs');
    calls.answer = (method, store, id) => { store.delete(id); return status; };
    await page.getByRole('button', {name: 'Save the change'}).click();
    await expect(page.locator('#live')).toHaveText(`Not changed. This meal ${how}. The day is up to date now.`);
    await expect(page.getByRole('heading', {level: 1, name: 'Nutrition'})).toBeFocused();
    await expect(page.locator('#n-day')).toHaveAccessibleName('Energy: 800 of 2,400 kilocalories counted');
  });
}

test('after a 409 with the week out of reach the meal stays on screen and the message does not promise a fresh day', async ({page}) => {
  const calls = await setup(page, {meals: [meal('b', TODAY, '07:00', 400, {name: 'Eggs'})]});
  await open(page);
  calls.answer = () => 409;
  calls.daysStatus = 503;
  await page.getByRole('button', {name: 'Delete Eggs'}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Delete', exact: true}).click();
  await expect(page.locator('#live')).toHaveText('Not deleted. This meal was changed or deleted meanwhile. Open Nutrition again to see the day.');
  await expect(page.getByRole('button', {name: 'Delete Eggs'})).toBeVisible();
});

const edges = locator => locator.evaluate(el => { const r = el.getBoundingClientRect(); return {top: r.top, bottom: r.bottom, height: r.height}; });

for (const width of [375, 1440]) {
  for (const share of [0, 0.05, 0.25, 0.6]) {
    test(`the day level is as tall as its content at ${width}: ${share * 100} % eaten`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await setup(page, {meals: share ? [meal('a', TODAY, '07:00', 2400 * share, {name: 'Porridge'})] : []});
      await open(page);
      const level = page.locator('#n-day'), gap = (await edges(level.locator('.te-fig'))).top - (await edges(level.locator('.te-top'))).bottom;
      expect(gap).toBeGreaterThanOrEqual(8);
      expect(gap).toBeLessThanOrEqual(26);
      expect((await edges(level)).height).toBeLessThanOrEqual(width < 1200 ? 360 : 380);
      if (share >= 0.25) {
        const layer = await edges(level.locator('.te-layer b')), light = await edges(level.locator('.te-light'));
        expect(layer.top).toBeGreaterThanOrEqual(light.top);
        expect(layer.bottom).toBeLessThanOrEqual(light.bottom);
      }
    });
  }

  test(`the day level nearly full and over the top end keeps its full height at ${width}`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await setup(page, {meals: [meal('a', TODAY, '07:00', 2280), meal('b', '2026-12-21', '07:00', 2700)]});
    await open(page);
    await expect(page.locator('#n-day')).toHaveClass(/te-level--high/);
    expect((await edges(page.locator('#n-day'))).height).toBe(width < 1200 ? 360 : 380);
    await day(page, 'Mon 21 Dec').click();
    await expect(page.locator('#n-day')).toHaveClass(/te-level--over/);
    expect((await edges(page.locator('#n-day'))).height).toBe(width < 1200 ? 360 : 380);
  });

  test(`a delete, a change and a day switch keep the focused control where it was at ${width}`, async ({page}) => {
    await page.setViewportSize({width, height: 600});
    const many = ['02:00', '03:00', '04:00', '05:00', '06:00', '07:00', '08:00', '09:00'].map((at, i) => meal(`m${i}`, TODAY, at, 255, {name: `Dish ${i}`}));
    await setup(page, {meals: [...many, ...['08:00', '12:00', '15:00', '18:00'].map((at, i) => meal(`z${i}`, '2026-12-21', at, 30, {name: `Soup ${i}`}))]});
    await open(page);
    const main = page.locator('.s1-main'), top = async locator => (await edges(locator)).top;
    const near = async (locator, before) => expect(Math.abs(await top(locator) - before)).toBeLessThanOrEqual(1);

    const monday = day(page, 'Mon 21 Dec');
    await main.evaluate(el => { el.scrollTop = 60; });
    let before = await top(monday);
    await monday.click();
    await expect(monday).toBeFocused();
    await near(monday, before);
    await day(page, 'Tue 22 Dec').click();

    const edit = page.getByRole('button', {name: 'Change Dish 3'});
    await edit.scrollIntoViewIfNeeded();
    before = await top(edit);
    await edit.click();
    await page.getByLabel('Portion of Dish 3 in grams').fill('5');
    await page.getByRole('button', {name: 'Save the change'}).click();
    await expect(page.locator('#live')).toHaveText('Changed. The earlier version is kept.');
    await expect(edit).toBeFocused();
    await near(edit, before);

    const gone = page.getByRole('button', {name: 'Delete Dish 3'});
    before = await top(gone);
    await gone.click();
    await page.getByRole('dialog').getByRole('button', {name: 'Delete', exact: true}).click();
    await expect(page.locator('#live')).toHaveText('Deleted. It no longer counts.');
    const next = page.getByRole('button', {name: 'Delete Dish 4'});
    await expect(next).toBeFocused();
    await near(next, before);
  });
}

const places = (page, selectors) => page.evaluate(list => list.map(s => { const r = document.querySelector(s).getBoundingClientRect(); return {x: Math.round(r.x), y: Math.round(r.y), right: Math.round(r.right), bottom: Math.round(r.bottom)}; }), selectors);

test('no sideways overflow at any width; week, level and meals stand side by side from 1200 px and stack below it', async ({page}) => {
  await setup(page, {fast: ['2026-12-21'], meals: [meal('a', TODAY, '07:00', 1200, {name: 'Oats with yogurt, blueberries, almonds and honey'}), meal('b', TODAY, '11:30', 600, {name: 'Chicken salad'})]});
  await open(page);
  for (const width of [375, 900, 1199, 1200, 1440, 2046, 2550]) {
    // Everything below is found and read in one step: the screen draws its days anew when the width passes 1200 px.
    await page.setViewportSize({width, height: 900});
    expect(await page.evaluate(() => { const m = document.querySelector('.s1-main'); return [document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth]; }), `at ${width}`).toEqual([0, 0]);
    const [week, level, meals, macros] = await places(page, ['.nu-week', '.nu-level', '.nu-meals', '.nu-macros']);
    if (width >= 1200) {
      expect([level.y, meals.y]).toEqual([week.y, week.y]);
      expect(level.x).toBeGreaterThan(week.right);
      expect(meals.x).toBeGreaterThan(level.right);
      expect([macros.x, macros.y >= level.bottom]).toEqual([level.x, true]);
    } else {
      expect(level.y).toBeGreaterThanOrEqual(week.bottom);
      expect(meals.y).toBeGreaterThanOrEqual(level.bottom);
      expect(macros.y).toBeGreaterThanOrEqual(meals.bottom);
      expect(await page.evaluate(() => document.querySelector('.te-week').getBoundingClientRect().height)).toBe(128);
    }
    expect(await page.evaluate(() => [...document.querySelectorAll('.te-day')].map(el => getComputedStyle(el, '::before').content)), `at ${width}`).toEqual(WEEK.map((date, i) => i === 5 ? '"Fast"' : width < 1200 ? 'none' : i === 6 ? '"1,800"' : '"0"'));
  }
});
