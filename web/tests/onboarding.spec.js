import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.use({serviceWorkers: 'block', timezoneId: 'Europe/Berlin'});

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const NOW = new Date('2026-12-22T09:30:00Z');
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});

// A fake service with no profile until the onboarding saves one (R84).
async function setup(page, {profileStatus = 404, failPut = false} = {}) {
  await page.clock.setFixedTime(NOW);
  const calls = {profile: [], settings: [], gets: 0};
  let profile = profileStatus === 200 ? {heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: 'Europe/Berlin'} : null;
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => {
    const req = route.request();
    if (req.method() === 'PUT') {
      if (failPut) return route.abort('connectionrefused');
      calls.profile.push(req.postDataJSON());
      profile = {...req.postDataJSON(), author: 'sub-1', savedAt: NOW.toISOString()};
      return json(route, 200, profile);
    }
    calls.gets++;
    return profile ? json(route, 200, profile) : json(route, 404, {});
  });
  await page.route('**/api/nutrition/settings', route => {
    calls.settings.push(route.request().postDataJSON());
    return json(route, 200, {current: {}, defaults: []});
  });
  await page.route('**/api/nutrition/days?*', route => json(route, 200, []));
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, []));
  await page.route('**/api/habits/today', route => profile ? json(route, 200, {today: '2026-12-22', zone: 'Europe/Berlin', habits: []}) : json(route, 409, {code: 'noZone'}));
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, {photo: {count: 0}, typed: {count: 0}}));
  return calls;
}

const ob = page => page.locator('.s1-app--ob');
const next = page => ob(page).getByRole('button', {name: 'Next'});

async function toBody(page) {
  await page.goto('/');
  await expect(ob(page).getByText('Everything has a top end.')).toBeVisible();
  await ob(page).getByRole('button', {name: 'Set up'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'What are you working toward?'})).toBeFocused();
  await next(page).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Your body'})).toBeFocused();
}

async function fillBody(page) {
  await page.getByLabel('Height').fill('182');
  await page.getByLabel('Body weight').fill('81.5');
  await page.getByLabel('Birth date').fill('1990-04-02');
  await page.getByRole('radio', {name: 'Male', exact: true}).check({force: true});
}

for (const width of [375, 1440]) {
  test(`first login at ${width}: no profile, so onboarding asks main goal, body and time zone, saves, opens Today; the next login skips it (R84)`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    const calls = await setup(page);
    await page.goto('/');
    await expect(ob(page)).toBeVisible();
    await expect(page.locator('#live')).toHaveText('Set up TopEnd');
    await expect(page.getByRole('navigation', {name: 'Main'})).toHaveCount(0);
    await expect(page.locator('#nu-part')).toHaveCount(0);
    await ob(page).getByRole('button', {name: 'Set up'}).click();
    await expect(ob(page).getByText('Step 1 of 3')).toBeVisible();
    const goal = page.getByRole('radiogroup', {name: 'Main goal'});
    await expect(goal.getByRole('radio')).toHaveCount(3);
    for (const name of ['Lose fat', 'Get stronger', 'Stay steady']) await expect(goal.getByText(name, {exact: true})).toBeVisible();
    await goal.getByRole('radio', {name: 'Lose fat'}).check();
    await next(page).click();
    await expect(ob(page).getByText('Step 2 of 3')).toBeVisible();
    await expect(page.getByLabel('Weighed on')).toHaveValue('2026-12-22');
    await expect(ob(page).locator('.te-unit')).toHaveText(['cm', 'kg']);
    await fillBody(page);
    await next(page).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Your time zone'})).toBeFocused();
    await expect(page.getByLabel('Time zone')).toHaveValue('Europe/Berlin');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole('button', {name: 'Open TopEnd'}).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Today'})).toBeFocused();
    await expect(page.locator('#live')).toHaveText('Today');
    expect(calls.profile).toEqual([{heightCm: 182, birthDate: '1990-04-02', sex: 'male', weightKg: 81.5, weightDate: '2026-12-22', zone: 'Europe/Berlin'}]);
    expect(calls.settings).toEqual([{goalPhase: 'loseFat'}]);
    await page.reload();
    await expect(page.getByRole('heading', {level: 1, name: 'Today'})).toBeVisible();
    await expect(ob(page)).toHaveCount(0);
  });
}

test('the body step stays until every field is given, and says which one is missing', async ({page}) => {
  await setup(page);
  await toBody(page);
  await next(page).click();
  await expect(page.getByLabel('Height')).toBeFocused();
  await expect(page.getByRole('heading', {level: 1, name: 'Your body'})).toBeVisible();
  await page.getByLabel('Height').fill('182');
  await page.getByLabel('Body weight').fill('81.5');
  await page.getByLabel('Birth date').fill('1990-04-02');
  await next(page).click();
  await expect(page.locator('#live')).toHaveText('Choose your sex.');
  await expect(page.getByRole('radio', {name: 'Female'})).toBeFocused();
});

test('Back keeps what was typed', async ({page}) => {
  await setup(page);
  await toBody(page);
  await fillBody(page);
  await ob(page).getByRole('button', {name: 'Back'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'What are you working toward?'})).toBeFocused();
  await next(page).click();
  await expect(page.getByLabel('Height')).toHaveValue('182');
  await expect(page.getByRole('radio', {name: 'Male', exact: true})).toBeChecked();
});

test('each step starts at the top, forward and back', async ({page}) => {
  await page.setViewportSize({width: 375, height: 300});
  await setup(page);
  await toBody(page);
  const toEnd = async () => expect(await ob(page).evaluate(el => { el.scrollTop = el.scrollHeight; return el.scrollTop; })).toBeGreaterThan(0);
  const top = () => ob(page).evaluate(el => el.scrollTop);
  await fillBody(page);
  await toEnd();
  await next(page).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Your time zone'})).toBeFocused();
  expect(await top()).toBe(0);
  await ob(page).getByRole('button', {name: 'Back'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Your body'})).toBeFocused();
  await toEnd();
  await ob(page).getByRole('button', {name: 'Back'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'What are you working toward?'})).toBeFocused();
  expect(await top()).toBe(0);
});

test('a lost connection and a reconnect keep the field or button in focus and the scroll position (R89)', async ({page, context}) => {
  await page.setViewportSize({width: 375, height: 300});
  await setup(page);
  await toBody(page);
  await fillBody(page);
  const lose = async held => {
    await held.focus();
    await ob(page).evaluate(el => { el.scrollTop = 200; });
    for (const [offline, state] of [[true, 'offline'], [false, 'home']]) {
      await context.setOffline(offline);
      await expect(ob(page)).toHaveAttribute('data-state', state);
      await expect(held).toBeFocused();
      expect(await ob(page).evaluate(el => el.scrollTop)).toBe(200);
    }
  };
  await lose(page.getByLabel('Height'));
  await expect(page.getByLabel('Height')).toHaveValue('182');
  await lose(ob(page).getByRole('button', {name: 'Back'}));
  await lose(next(page));
  await expect(page.getByRole('radio', {name: 'Male', exact: true})).toBeChecked();
});

test('a save that cannot reach the server stays on the last step and says so', async ({page}) => {
  await setup(page, {failPut: true});
  await toBody(page);
  await fillBody(page);
  await next(page).click();
  await page.getByRole('button', {name: 'Open TopEnd'}).click();
  await expect(page.locator('#live')).toHaveText('Not saved. TopEnd can’t reach its server. Try again.');
  await expect(page.getByRole('heading', {level: 1, name: 'Your time zone'})).toBeVisible();
});

test('with a profile, the app opens on Today and never shows onboarding', async ({page}) => {
  await setup(page, {profileStatus: 200});
  await page.goto('/');
  await expect(page.getByRole('heading', {level: 1, name: 'Today'})).toBeFocused();
  await expect(ob(page)).toHaveCount(0);
});

const STEPS = ['welcome', 'goal', 'body', 'zone'];
async function openStep(page, step) {
  await setup(page);
  await page.goto('/');
  await expect(ob(page)).toBeVisible();
  if (step === 'welcome') return;
  await ob(page).getByRole('button', {name: 'Set up'}).click();
  if (step === 'goal') return;
  await next(page).click();
  if (step === 'body') return;
  await fillBody(page);
  await next(page).click();
}

for (const width of [375, 1440]) {
  for (const step of STEPS) {
    test(`${step} at ${width}: every visible control has a name and a 44 px target`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await openStep(page, step);
      const controls = page.locator('button:visible, .te-seg label:visible, input:not([type="radio"]):visible, select:visible');
      const n = await controls.count();
      for (let i = 0; i < n; i++) {
        const box = await controls.nth(i).boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }
}

for (const colorScheme of ['dark', 'light']) {
  for (const step of STEPS) {
    test(`WCAG 2.2 AA, ${colorScheme} palette: onboarding ${step} (R63)`, async ({page}) => {
      await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
      await openStep(page, step);
      const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
      expect(result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    });
  }
}
