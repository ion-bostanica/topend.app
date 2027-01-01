import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.use({serviceWorkers: 'block', timezoneId: 'UTC'});

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const ZONE = 'Pacific/Auckland';
const NOW = new Date('2026-12-22T12:30:00Z');
const LOCAL_TODAY = '2026-12-23';
const WEEK = ['hard', 'easy', 'hard', 'easy', 'rest', 'hard', 'rest'];
const DEFAULTS = ['dailyLivingFactor', 'hard', 'easy', 'rest', 'week', 'goalPhase', 'phaseShares', 'fastingWindows'];
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
const plus = (date, k) => new Date(Date.parse(date + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
const weekday = date => (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;

// A fake service: settings versions with the defaults the owner has not touched, and targets from the latest version and profile.
async function setup(page) {
  await page.clock.setFixedTime(NOW);
  const calls = {settings: [], profile: [], targets: []};
  let profile = {id: 'p1', heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: ZONE, author: 'sub-1', savedAt: '2026-12-20T08:00:00Z'};
  let current = {id: 's0', effectiveFrom: '2026-12-20', dailyLivingFactor: 1.2, hard: {plannedActivityKcal: 600, proteinGPerKg: 2, fatGPerKg: 1}, easy: {plannedActivityKcal: 300, proteinGPerKg: 1.8, fatGPerKg: 0.9},
    rest: {plannedActivityKcal: 0, proteinGPerKg: 1.6, fatGPerKg: 0.8}, week: WEEK, goalPhase: 'staySteady', phaseShares: {loseFat: -0.15, getStronger: 0.1, staySteady: 0}, fastingWindows: [], edited: [], author: 'sub-1', savedAt: '2026-12-20T08:00:00Z'};
  const history = [current];
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => {
    const req = route.request();
    if (req.method() === 'PUT') { calls.profile.push(req.postDataJSON()); profile = {...profile, ...req.postDataJSON()}; }
    return json(route, 200, profile);
  });
  const answer = () => ({current, defaults: DEFAULTS.filter(k => !current.edited.includes(k))});
  await page.route('**/api/nutrition/settings', route => {
    const req = route.request();
    if (req.method() === 'PUT') {
      const change = req.postDataJSON();
      calls.settings.push(change);
      current = {...current, ...change, id: `s${history.length}`, effectiveFrom: LOCAL_TODAY, edited: [...new Set([...current.edited, ...Object.keys(change)])], savedAt: NOW.toISOString()};
      history.push(current);
    }
    return json(route, 200, answer());
  });
  await page.route('**/api/nutrition/settings/history', route => json(route, 200, history));
  await page.route('**/api/nutrition/targets?*', route => {
    const url = new URL(route.request().url()), from = url.searchParams.get('from');
    calls.targets.push([from, url.searchParams.get('to')]);
    return json(route, 200, Array.from({length: 7}, (_, i) => {
      const date = plus(from, i), type = current.week[weekday(date)], f = current[type];
      const fast = current.fastingWindows.some(w => w.startDay === 'SUNDAY' && w.hours >= 28 && weekday(date) === 0);
      return {date, dayType: type, goalPhase: current.goalPhase, fast, kcal: Math.round(1800 * current.dailyLivingFactor + f.plannedActivityKcal), proteinG: Math.round(f.proteinGPerKg * profile.weightKg),
        fatG: Math.round(f.fatGPerKg * profile.weightKg), carbsG: 200, restingKcal: 1800, activityKcal: f.plannedActivityKcal, activitySource: 'planned', weightKg: profile.weightKg, weightDate: profile.weightDate, settingsId: current.id};
    }));
  });
  await page.route('**/api/nutrition/days?*', route => json(route, 200, []));
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, {photo: {count: 0}, typed: {count: 0}}));
  return calls;
}

async function openSettings(page) {
  await page.goto('/');
  await expect(page.getByRole('heading', {level: 1, name: 'Today'})).toBeVisible();
  await page.getByRole('button', {name: 'More', exact: true}).filter({visible: true}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'More'})).toBeFocused();
  await page.getByRole('button', {name: /^Settings/}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Settings'})).toBeFocused();
  await expect(page.locator('#live')).toHaveText('Settings');
  await expect(page.locator('#se-part [aria-busy="true"]')).toHaveCount(0);
}

// Opens the three folds, so what is set once can be used.
const unfold = async page => { for (const id of ['fasting', 'factors', 'history']) await page.locator(`#se-fold-${id}`).click(); };
const targets = page => page.locator('section[aria-labelledby="st-h"] article');

for (const width of [375, 1440]) {
  test(`at ${width}: Settings from More shows the targets; every factor starts marked default; the next 7 days in the profile's zone, with their weight and its date (R80, R10)`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    const calls = await setup(page);
    await openSettings(page);
    const more = page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name: 'More', exact: true});
    await expect(more).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', {level: 2, name: /^Your next 7 days/})).toBeVisible();
    await expect(page.locator('.te-tag', {hasText: 'default'})).toHaveCount(DEFAULTS.length);
    await expect(page.locator('.se-body')).toHaveText('Body weight80.0 kg, weighed Sun 20 Dec.Your food targets use the last weigh-in. Change or add one under Goals.Open Goals');
    await expect(page.locator('.se-body input')).toHaveCount(0);
    expect(calls.targets.at(-1)).toEqual([LOCAL_TODAY, '2026-12-29']);
    await expect(targets(page)).toHaveCount(7);
    await expect(targets(page).first()).toContainText('Wed 23 Dec');
    await expect(targets(page).first().getByRole('radio', {name: 'Hard'})).toBeChecked();
    await expect(targets(page).first()).toContainText('2,760 kcal');
    await expect(page.locator('.se-targets')).toContainText('From 80.0 kg, weighed 20 Dec 2026. A day type applies to that weekday every week. Days in a confirmed plan use the plan. On a fast day the target counts only if you eat.');
    for (const unit of await page.locator('#se-part .te-unit').allTextContents()) expect(['kg', 'kcal', 'g/kg', '%', '×', 'h']).toContain(unit);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('day type in a target row: a change is a PUT of the whole week, Day types loses "default", and the targets update in place (R80)', async ({page}) => {
  const calls = await setup(page);
  await openSettings(page);
  const wed = page.getByRole('radiogroup', {name: 'Day type, every Wednesday'});
  await wed.getByRole('radio', {name: 'Rest', exact: true}).check();
  await expect(page.locator('#live')).toHaveText('Saved. Your targets are updated.');
  expect(calls.settings).toEqual([{week: ['hard', 'easy', 'rest', 'easy', 'rest', 'hard', 'rest']}]);
  await expect(page.locator('#st-h .te-tag')).toHaveCount(0);
  await expect(targets(page).first()).toContainText('Wed 23 Dec');
  await expect(targets(page).first()).toContainText('2,160 kcal');
  await expect(page.locator('#se-day-2-rest')).toBeFocused();
  await expect(page.locator('#se-day-2-rest')).toBeChecked();
});

test('goal phase: Lose fat / Get stronger / Stay steady, the choice is saved and shown in History', async ({page}) => {
  const calls = await setup(page);
  await openSettings(page);
  await unfold(page);
  const phase = page.getByRole('radiogroup', {name: /^Goal phase/});
  await expect(phase.getByRole('radio')).toHaveCount(3);
  await expect(phase.getByRole('radio', {name: 'Stay steady'})).toBeChecked();
  await phase.getByRole('radio', {name: 'Get stronger'}).check();
  await expect(page.locator('#live')).toHaveText('Saved. Your targets are updated.');
  expect(calls.settings).toEqual([{goalPhase: 'getStronger'}]);
  await expect(page.getByRole('radiogroup', {name: 'Goal phase'})).toBeVisible();
  const rows = page.locator('.history tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('23 Dec 2026 01:30');
  await expect(rows.first()).toContainText('Goal phase: Get stronger');
  await expect(rows.last()).toContainText('First targets');
});

test('a factor edited loses "default"; the others keep it (R80)', async ({page}) => {
  const calls = await setup(page);
  await openSettings(page);
  await unfold(page);
  await expect(page.getByLabel(/^Protein/).first()).toHaveValue('2');
  const protein = page.locator('#se-hard-p');
  await protein.fill('2.2');
  await protein.press('Enter');
  await protein.blur();
  await expect(page.locator('#live')).toHaveText('Saved. Your targets are updated.');
  expect(calls.settings).toEqual([{hard: {plannedActivityKcal: 600, proteinGPerKg: 2.2, fatGPerKg: 1}}]);
  await expect(page.locator('.te-tag', {hasText: 'default'})).toHaveCount(DEFAULTS.length - 1);
  await expect(page.locator('.te-legend', {hasText: 'Hard days'}).locator('.te-tag')).toHaveCount(0);
  await expect(page.locator('.te-legend', {hasText: 'Easy days'}).locator('.te-tag')).toHaveText('default');
  await expect(targets(page).first()).toContainText('Protein 176 g');
});

test('a planned activity of 1,000 kcal or more stays in its number field after the save (R80)', async ({page}) => {
  const calls = await setup(page);
  await openSettings(page);
  await unfold(page);
  const activity = page.locator('#se-hard-act');
  await expect(activity).toHaveValue('600');
  await activity.fill('1200');
  await activity.press('Enter');
  await activity.blur();
  await expect(page.locator('#live')).toHaveText('Saved. Your targets are updated.');
  expect(calls.settings).toEqual([{hard: {plannedActivityKcal: 1200, proteinGPerKg: 2, fatGPerKg: 1}}]);
  await expect(page.locator('#se-hard-act')).toHaveAttribute('value', '1200');
  await expect(page.locator('#se-hard-act')).toHaveValue('1200');
});

test('fasting window Sunday 20:00 for 36 h lists "covers Monday", is saved, and can be removed (R80)', async ({page}) => {
  const calls = await setup(page);
  await openSettings(page);
  await unfold(page);
  await expect(page.getByText('No fasting windows.')).toBeVisible();
  await page.getByLabel('Starts on').selectOption('SUNDAY');
  await page.getByLabel('At', {exact: true}).fill('20:00');
  await page.getByLabel('Lasts').fill('36');
  await expect(page.locator('#se-fw-covers')).toHaveText('Covers Monday');
  await page.getByLabel('Lasts').fill('16');
  await expect(page.locator('#se-fw-covers')).toHaveText('Covers no whole day');
  await page.getByLabel('Lasts').fill('36');
  await page.getByRole('button', {name: 'Add the window'}).click();
  await expect(page.locator('#live')).toHaveText('Saved. Your targets are updated.');
  expect(calls.settings).toEqual([{fastingWindows: [{startDay: 'SUNDAY', startTime: '20:00', hours: 36}]}]);
  await expect(page.locator('#se-fold-fasting small')).toHaveText('Sunday 20:00 for 36 h, covers Monday');
  await expect(page.locator('#se-fw-list .s1-row').getByText('Covers Monday')).toBeVisible();
  await expect(page.locator('#se-fold-fasting .te-tag')).toHaveCount(0);
  await page.getByRole('button', {name: 'Remove Sunday 20:00 for 36 h'}).click();
  await expect(page.getByText('No fasting windows.')).toBeVisible();
  expect(calls.settings.at(-1)).toEqual({fastingWindows: []});
});

test('settings: the weight is the one the targets rest on, not the profile’s, and Open Goals leads to the tab (R80)', async ({page}) => {
  const calls = await setup(page);
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, [{date: LOCAL_TODAY, dayType: 'hard', fast: false, kcal: 2400, proteinG: 150, fatG: 80, carbsG: 200, weightKg: 78.4, weightDate: '2026-12-22'}]));
  await openSettings(page);
  await expect(page.locator('.se-body')).toContainText('78.4 kg, weighed Tue 22 Dec.');
  await page.getByRole('button', {name: 'Open Goals'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Goals'})).toBeFocused();
  expect(calls.profile).toEqual([]);
});

test('a save that cannot reach the server says so and keeps the value it had', async ({page}) => {
  await setup(page);
  await openSettings(page);
  await page.route('**/api/nutrition/settings', route => route.abort('connectionrefused'));
  await page.getByRole('radiogroup', {name: /^Goal phase/}).getByRole('radio', {name: 'Lose fat'}).click();
  await expect(page.locator('#live')).toHaveText('Not saved. TopEnd can’t reach its server. Try again.');
  await expect(page.getByRole('radio', {name: 'Stay steady'})).toBeChecked();
});

async function slowSaves(page, refuse = () => false) {
  await page.route(/\/api\/nutrition\/(settings|profile)$/, async route => {
    if (route.request().method() !== 'PUT') return route.fallback();
    await new Promise(done => setTimeout(done, 400));
    return refuse(route.request().postDataJSON()) ? json(route, 400, {}) : route.fallback();
  });
}

test('quick changes: a second and third change made while the first is being saved are all sent, each on top of the one before (R80)', async ({page}) => {
  const calls = await setup(page);
  await openSettings(page);
  await slowSaves(page);
  await page.locator('label:has(#se-day-0-rest)').click();
  await page.locator('label:has(#se-day-1-hard)').click();
  await page.locator('label:has(#se-phase-loseFat)').click();
  await expect(page.locator('#live')).toHaveText('Saved. Your targets are updated.');
  expect(calls.settings).toEqual([
    {week: ['rest', 'easy', 'hard', 'easy', 'rest', 'hard', 'rest']},
    {week: ['rest', 'hard', 'hard', 'easy', 'rest', 'hard', 'rest']},
    {goalPhase: 'loseFat'},
  ]);
  for (const id of ['#se-day-0-rest', '#se-day-1-hard', '#se-phase-loseFat']) await expect(page.locator(id)).toBeChecked();
});

test('quick changes: factors, and a fasting window tapped twice are each saved once (R80)', async ({page}) => {
  const calls = await setup(page);
  await openSettings(page);
  await unfold(page);
  await slowSaves(page);
  await page.locator('#se-hard-act').fill('700');
  await page.locator('#se-hard-p').fill('2.2');
  await page.getByRole('button', {name: 'Add the window'}).dblclick();
  await expect(page.locator('#live')).toHaveText('Saved. Your targets are updated.');
  expect(calls.settings).toEqual([
    {hard: {plannedActivityKcal: 700, proteinGPerKg: 2, fatGPerKg: 1}},
    {hard: {plannedActivityKcal: 700, proteinGPerKg: 2.2, fatGPerKg: 1}},
    {fastingWindows: [{startDay: 'SUNDAY', startTime: '20:00', hours: 36}]},
  ]);
});

test('quick changes: a second window removed before the redraw is the one tapped, and a second tap on the first changes nothing (R80)', async ({page}) => {
  const calls = await setup(page);
  await openSettings(page);
  await unfold(page);
  for (const [day, title] of [['MONDAY', 'Monday'], ['WEDNESDAY', 'Wednesday'], ['FRIDAY', 'Friday']]) {
    await page.getByLabel('Starts on').selectOption(day);
    await page.getByRole('button', {name: 'Add the window'}).click();
    await expect(page.getByRole('button', {name: `Remove ${title} 20:00 for 36 h`})).toBeVisible();
  }
  await page.route('**/api/nutrition/settings/history', async route => {
    await new Promise(done => setTimeout(done, 1500));
    return route.fallback();
  });
  const saved = page.waitForResponse(res => res.request().method() === 'PUT');
  await page.getByRole('button', {name: 'Remove Monday 20:00 for 36 h'}).click();
  await (await saved).finished();
  await page.getByRole('button', {name: 'Remove Monday 20:00 for 36 h'}).click();
  await page.getByRole('button', {name: 'Remove Wednesday 20:00 for 36 h'}).click();
  await expect(page.getByRole('button', {name: /^Remove /})).toHaveCount(1);
  await expect(page.getByRole('button', {name: 'Remove Friday 20:00 for 36 h'})).toBeVisible();
  expect(calls.settings.slice(3).map(c => c.fastingWindows.map(w => w.startDay))).toEqual([['WEDNESDAY', 'FRIDAY'], ['FRIDAY']]);
});

test('quick changes: when one is refused the others are saved without it, and the message says so (R80)', async ({page}) => {
  const calls = await setup(page);
  await openSettings(page);
  await slowSaves(page, change => change.week && change.week[0] === 'rest');
  await page.locator('label:has(#se-day-0-rest)').click();
  await page.locator('label:has(#se-day-1-hard)').click();
  await expect(page.locator('#live')).toHaveText('Not every change is saved. Check the value.');
  expect(calls.settings).toEqual([{week: ['hard', 'hard', 'hard', 'easy', 'rest', 'hard', 'rest']}]);
  await expect(page.locator('#se-day-0-hard')).toBeChecked();
  await expect(page.locator('#se-day-1-hard')).toBeChecked();
});

test('"More" above the title goes back to More', async ({page}) => {
  await setup(page);
  await openSettings(page);
  await page.locator('#se-part').getByRole('button', {name: 'More'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'More'})).toBeFocused();
});

for (const width of [375, 1440]) {
  test(`Settings at ${width}: every visible control has a name and a 44 px target`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await setup(page);
    await openSettings(page);
    await unfold(page);
    const controls = page.locator('#se-part button:visible, #se-part summary:visible, #se-part .te-seg label:visible, #se-part input:not([type="radio"]):visible, #se-part select:visible');
    const n = await controls.count();
    for (let i = 0; i < n; i++) {
      const box = await controls.nth(i).boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
  });
}

for (const colorScheme of ['dark', 'light']) {
  for (const width of [375, 1440]) {
    test(`WCAG 2.2 AA, ${colorScheme} palette at ${width}: More and Settings (R63)`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
      await setup(page);
      await openSettings(page);
      let result = await new AxeBuilder({page}).withTags(WCAG).analyze();
      expect(result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
      await unfold(page);
      result = await new AxeBuilder({page}).withTags(WCAG).analyze();
      expect(result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
      await page.locator('#se-part').getByRole('button', {name: 'More'}).click();
      result = await new AxeBuilder({page}).withTags(WCAG).analyze();
      expect(result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    });
  }
}

test('a fold shows its present value, and stays open, as a closed one stays closed, across a redraw and a save', async ({page}) => {
  await setup(page);
  await openSettings(page);
  await expect(page.locator('details[open]')).toHaveCount(0);
  await expect(page.locator('#se-fold-factors small')).toHaveText('Daily living 1.2, protein 1.6 to 2.0 and fat 0.8 to 1.0 g/kg');
  await expect(page.locator('#se-fold-history small')).toHaveText('1 version, last saved 20 Dec 2026');
  await page.locator('#se-fold-factors').click();
  await page.locator('#se-dlf').fill('1.3');
  await page.locator('#se-dlf').press('Enter');
  await expect(page.locator('#live')).toHaveText('Saved. Your targets are updated.');
  await expect(page.locator('#se-fold-factors small')).toContainText('Daily living 1.3,');
  await expect(page.locator('details[open]')).toHaveCount(1);
  await expect(page.locator('#se-dlf')).toBeVisible();
  await page.context().setOffline(true);
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
  await expect(page.locator('#se-dlf')).toBeVisible();
  await expect(page.locator('details[open]')).toHaveCount(1);
});

test('a save that ends while the next field is being typed in keeps its focus, its value and the scroll, and the value is saved on leaving it', async ({page}) => {
  const calls = await setup(page);
  await openSettings(page);
  await unfold(page);
  await slowSaves(page);
  await page.locator('#se-hard-act').fill('700');
  const protein = page.locator('#se-hard-p');
  await protein.fill('2.4');
  const main = page.locator('.s1-main'), before = await main.evaluate(el => el.scrollTop);
  await expect(page.locator('#live')).toHaveText('Saved. Your targets are updated.');
  await expect(protein).toBeFocused();
  await expect(protein).toHaveValue('2.4');
  expect(await main.evaluate(el => el.scrollTop)).toBe(before);
  await protein.press('Tab');
  await expect.poll(() => calls.settings.length).toBe(2);
  expect(calls.settings.at(-1)).toEqual({hard: {plannedActivityKcal: 700, proteinGPerKg: 2.4, fatGPerKg: 1}});
});

test('a factor typed and put back to its old value is not saved, and keeps "default" (R80)', async ({page}) => {
  const calls = await setup(page);
  await openSettings(page);
  await unfold(page);
  for (const [id, typed, old] of [['#se-dlf', '1.3', '1.2'], ['#se-hard-act', '700', '600'], ['#se-easy-p', '2', '1.8'], ['#se-share-loseFat', '-20', '-15']]) {
    await page.locator(id).fill(typed);
    await page.locator(id).fill(old);
    await page.locator(id).press('Tab');
  }
  await page.locator('#se-rest-f').fill('0.9');
  await page.locator('#se-rest-f').press('Tab');
  await expect(page.locator('#live')).toHaveText('Saved. Your targets are updated.');
  expect(calls.settings).toEqual([{rest: {plannedActivityKcal: 0, proteinGPerKg: 1.6, fatGPerKg: 0.9}}]);
  await expect(page.locator('.te-tag', {hasText: 'default'})).toHaveCount(DEFAULTS.length - 1);
  await expect(page.locator('.history tbody tr')).toHaveCount(2);
});

test('a factor put back while its change is still being saved is saved too', async ({page}) => {
  const calls = await setup(page);
  await openSettings(page);
  await unfold(page);
  await slowSaves(page);
  const factor = page.locator('#se-dlf');
  await factor.fill('1.3');
  await factor.press('Enter');
  await factor.fill('1.2');
  await factor.press('Enter');
  await expect(page.locator('#live')).toHaveText('Saved. Your targets are updated.');
  expect(calls.settings).toEqual([{dailyLivingFactor: 1.3}, {dailyLivingFactor: 1.2}]);
  await expect(factor).toHaveValue('1.2');
});

test('a lost connection and a reconnect save no half-typed factor: it stays in its field, in focus, and is saved on leaving it', async ({page, context}) => {
  const calls = await setup(page);
  await openSettings(page);
  await unfold(page);
  const factor = page.locator('#se-hard-act'), main = page.locator('.s1-main');
  await factor.fill('650');
  const before = await main.evaluate(el => el.scrollTop);
  for (const [offline, state] of [[true, 'offline'], [false, 'home']]) {
    await context.setOffline(offline);
    await expect(page.locator('.s1-app')).toHaveAttribute('data-state', state);
    await expect(factor).toBeFocused();
    await expect(factor).toHaveValue('650');
  }
  await page.waitForTimeout(300);
  await expect(factor).toBeFocused();
  expect(await main.evaluate(el => el.scrollTop)).toBe(before);
  expect(calls.settings).toEqual([]);
  await factor.press('Tab');
  await expect.poll(() => calls.settings).toEqual([{hard: {plannedActivityKcal: 650, proteinGPerKg: 2, fatGPerKg: 1}}]);
});

test('no sideways overflow at any width; the columns stand side by side from 1200 px, and below it weight, goal, targets, folds and data follow each other', async ({page}) => {
  await setup(page);
  await openSettings(page);
  const read = () => page.evaluate(() => ['.se-body', '.se-goal', '.se-targets', '.te-folds', '.se-data'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return {x: Math.round(r.x), y: Math.round(r.y), right: Math.round(r.right), bottom: Math.round(r.bottom)}; }));
  for (const open of [false, true]) {
    if (open) await unfold(page);
    for (const width of [375, 900, 1199, 1200, 1440, 2046, 2550]) {
      await page.setViewportSize({width, height: 900});
      expect(await page.evaluate(() => { const m = document.querySelector('.s1-main'); return [document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth]; }), `at ${width}`).toEqual([0, 0]);
      const [body, goal, next, folds, data] = await read();
      if (width >= 1200) {
        expect(next.y).toBe(body.y);
        expect(next.x).toBeGreaterThan(body.right);
        expect([goal.y - body.bottom, folds.y - goal.bottom, data.y - next.bottom]).toEqual([24, 24, 24]);
        expect([folds.x, data.x]).toEqual([body.x, next.x]);
      } else {
        const all = [body, goal, next, folds, data];
        for (let i = 1; i < all.length; i++) expect(all[i].y).toBeGreaterThanOrEqual(all[i - 1].bottom);
      }
    }
  }
});

const LATE = {lastCopy: '2026-12-19T13:10:00Z', late: true};
const notice = page => page.locator('#se-part .s1-note');
async function openWithCopy(page, answer) {
  const asked = [];
  await setup(page);
  await page.route('**/api/data/backup-copy', route => { asked.push(1); return answer(route); });
  await openSettings(page);
  await expect.poll(() => asked.length).toBe(1);
  return asked;
}

for (const width of [375, 1440]) {
  test(`at ${width}: a late backup copy is said under "Your data", with the day of the last copy in the profile's zone (R107, AE2)`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    const asked = await openWithCopy(page, route => json(route, 200, LATE));
    await expect(notice(page)).toHaveCount(1);
    await expect(notice(page).getByRole('heading', {level: 2})).toHaveText('The backup copy is late');
    await expect(notice(page).locator('p')).toHaveText('The last copy outside the server is from Sun 20 Dec. TopEnd keeps trying. Your records on the server are not affected.');
    const data = await page.locator('section[aria-labelledby="pd-h"]').boundingBox(), note = await notice(page).boundingBox();
    expect(Math.round(note.y - data.y - data.height)).toBe(24);
    expect([Math.round(note.x - data.x), Math.round(data.width - note.width)]).toEqual([10, 20]);
    expect(note.height).toBeLessThan(200);
    await page.getByRole('radiogroup', {name: /^Goal phase/}).getByRole('radio', {name: 'Get stronger'}).check();
    await expect(page.locator('#live')).toHaveText('Saved. Your targets are updated.');
    await expect(notice(page)).toHaveCount(1);
    expect(asked).toHaveLength(1);
  });
}

test('a last copy from another year is said with its year (R107)', async ({page}) => {
  await openWithCopy(page, route => json(route, 200, {lastCopy: '2025-12-30T13:10:00Z', late: true}));
  await expect(notice(page)).toContainText('is from Wed 31 Dec 2025.');
});

test('no copy yet: the notice says that none has left the server (R107)', async ({page}) => {
  await openWithCopy(page, route => json(route, 200, {lastCopy: null, late: true}));
  await expect(notice(page).locator('p')).toHaveText('No copy has left the server yet. TopEnd keeps trying. Your records on the server are not affected.');
});

for (const [why, answer] of [['the copy is on time', route => json(route, 200, {lastCopy: '2026-12-22T03:10:00Z', late: false})], ['the answer fails', route => json(route, 500, {})], ['no answer comes', route => route.abort('connectionrefused')]]) {
  test(`no notice about the backup copy when ${why} (R107)`, async ({page}) => {
    const done = page.waitForEvent(why === 'no answer comes' ? 'requestfailed' : 'requestfinished', r => r.url().endsWith('/api/data/backup-copy'));
    await openWithCopy(page, answer);
    await done;
    await expect(page.locator('#pd-h')).toBeVisible();
    await page.evaluate(() => new Promise(r => setTimeout(r, 100)));
    await expect(notice(page)).toHaveCount(0);
  });
}

test('the backup copy is asked for again each time Settings opens, and an answer while a field is typed in keeps its focus (R107)', async ({page}) => {
  let answer = null;
  const asked = await openWithCopy(page, async route => {
    if (answer) return json(route, 200, {lastCopy: null, late: false});
    await new Promise(r => { answer = r; });
    return json(route, 200, LATE);
  });
  await page.locator('#se-fold-fasting').click();
  await page.getByLabel('Lasts').fill('40');
  answer();
  await expect(notice(page)).toBeVisible();
  await expect(page.getByLabel('Lasts')).toBeFocused();
  await expect(page.getByLabel('Lasts')).toHaveValue('40');
  await page.locator('#se-part').getByRole('button', {name: 'More'}).click();
  await page.getByRole('button', {name: /^Settings/}).click();
  await expect.poll(() => asked.length).toBe(2);
  await expect(page.locator('#pd-h')).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test('the erases that can be undone stand under the notice of the late copy, and arrive without touching a field being typed in (R106, R107)', async ({page}) => {
  let answer = null;
  await page.route('**/api/data/erases', async route => {
    await new Promise(r => { answer = r; });
    return json(route, 200, [{id: 'w1', part: 'meals', erasedAt: '2026-12-22T08:15:00Z', deleteAt: '2026-12-29T08:15:00Z', state: 'waiting', added: {plans: [], bodyData: false, meals: 0}}]);
  });
  await openWithCopy(page, route => json(route, 200, LATE));
  await expect(notice(page)).toBeVisible();
  await page.locator('#se-fold-fasting').click();
  await page.getByLabel('Lasts').fill('40');
  answer();
  await expect(page.locator('.se-data h2')).toHaveText(['Garmin', 'Your data', 'The backup copy is late', 'Erased, can be undone']);
  await expect(page.locator('.se-data article')).toContainText('You can undo it until Tue 29 Dec at 21:15.');
  await expect(page.getByLabel('Lasts')).toBeFocused();
  await expect(page.getByLabel('Lasts')).toHaveValue('40');
});

for (const colorScheme of ['dark', 'light']) {
  for (const width of [375, 1440]) {
    test(`WCAG 2.2 AA, ${colorScheme} palette at ${width}: Settings with the late backup copy (R107)`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
      await openWithCopy(page, route => json(route, 200, LATE));
      await notice(page).scrollIntoViewIfNeeded();
      const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
      expect(result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    });
  }
}

test('Garmin stands above "Your data", and a save keeps the key being typed there', async ({page}) => {
  await setup(page);
  await page.route('**/api/wearable/garmin', route => json(route, 200, {today: LOCAL_TODAY, zone: ZONE, connected: false, lastDay: null, firstDay: null, reachedDay: null, lastSyncAt: null, stoppedBy: null, trouble: null, missing: [], againAt: null, running: false, hasRecords: false}));
  await openSettings(page);
  await expect(page.locator('.se-data h2')).toHaveText(['Garmin', 'Your data']);
  await expect(page.getByLabel('First day to fetch')).toHaveValue('2025-12-23');
  await slowSaves(page);
  await page.locator('label:has(#se-phase-loseFat)').click();
  const key = page.getByLabel('Garmin key', {exact: true});
  await key.fill('invented-key');
  await page.getByLabel('Last day of the key').fill('2027-06-01');
  await key.focus();
  await expect(page.locator('#live')).toHaveText('Saved. Your targets are updated.');
  await expect(key).toBeFocused();
  await expect(key).toHaveValue('invented-key');
  await expect(page.getByLabel('Last day of the key')).toHaveValue('2027-06-01');
});

test('a day in the next 7 says whether its type comes from the plan or from Settings, and the choice in its row stays that of Settings (R181)', async ({page}) => {
  await setup(page);
  const day = (date, dayType, dayTypeSource) => ({date, dayType, dayTypeSource, fast: false, kcal: 2400, proteinG: 150, fatG: 80, carbsG: 200, weightKg: 80, weightDate: '2026-12-20'});
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, [day(LOCAL_TODAY, 'rest', 'plan'), day('2026-12-24', 'easy', 'settings')]));
  await openSettings(page);
  await expect(targets(page).nth(0).locator('.te-macros')).toHaveText('Rest day, from your planProtein 150 gCarbs 200 gFat 80 g');
  await expect(targets(page).nth(0).getByRole('radio', {name: 'Hard'})).toBeChecked();
  await expect(targets(page).nth(1).locator('.te-macros')).toHaveText('Easy day, from SettingsProtein 150 gCarbs 200 gFat 80 g');
  await expect(targets(page).nth(2).locator('.te-macros')).toHaveCount(0);
});

test('"Your data" lists what the AI provider gets for a meal, for a plan and never, and keeps the Garmin key out of the export (R121, R123, R151, R164)', async ({page}) => {
  await setup(page);
  await openSettings(page);
  const data = page.getByRole('region', {name: 'Your data', exact: true});
  await expect(data.getByRole('heading', {level: 3})).toHaveText('What the AI provider gets');
  await expect(data).toContainText('Anthropic or OpenAI, whichever TopEnd is set to.');
  await expect(data.locator('dt')).toHaveText(['Meals', 'Plans, only when you ask', 'Never']);
  await expect(data.locator('dd')).toHaveText([
    'The photo and the text of a meal, when you log one.',
    'Goals, habits, weight, sleep and recovery, training, food totals, food targets, day types, fasting windows, plan rules and your confirmed plan.',
    'Medication, supplements, routines and dependency tracking, and goals or habits measured by them.',
  ]);
  await expect(data).toContainText('Export every record and photo in one zip, your plans and plan rules too, or erase one part or everything.');
  await expect(data).toContainText('The export shows everything in readable form, what you track under Dependency tracking too. Your Garmin key is not in the export. Keep the file safe.');
  await expect(data).not.toContainText('not sent to');
});
