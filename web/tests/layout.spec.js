import fs from 'node:fs';
import {test, expect} from '@playwright/test';

// Scrollbars that take up space, as on macOS with "always show scroll bars".
test.use({serviceWorkers: 'block', timezoneId: 'UTC', launchOptions: {ignoreDefaultArgs: ['--hide-scrollbars']}});

const SCROLLBAR = 15;
const WIDTHS = [375, 1200, 1440, 2046, 2550];
const NOW = new Date('2026-12-23T12:30:00Z');
const TODAY = '2026-12-23';
const {connected: GARMIN} = JSON.parse(fs.readFileSync(new URL('./fixtures/garmin.json', import.meta.url), 'utf8'));
const {week: NIGHTS} = JSON.parse(fs.readFileSync(new URL('./fixtures/sleep-days.json', import.meta.url), 'utf8'));
const GOALS = JSON.parse(fs.readFileSync(new URL('./fixtures/goals.json', import.meta.url), 'utf8'));
const {weighIns: WEIGH_INS} = JSON.parse(fs.readFileSync(new URL('./fixtures/weigh-ins.json', import.meta.url), 'utf8'));
const DEPENDENCY = JSON.parse(fs.readFileSync(new URL('./fixtures/dependency.json', import.meta.url), 'utf8'));
const {'week-over': PLANS, 'proposal-planned': PROPOSED, day: DAY} = JSON.parse(fs.readFileSync(new URL('./fixtures/plans.json', import.meta.url), 'utf8')), {rules: RULES} = JSON.parse(fs.readFileSync(new URL('./fixtures/plan-rules.json', import.meta.url), 'utf8'));
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
const food = (name, kcal, quantity) => ({name, fdcId: 170000, quantity, unit: 'g', liquid: false, kcal, macros: {proteinG: kcal / 15, carbs: {totalG: kcal / 9}, fat: {totalG: kcal / 40}}, micros: [], confidence: 0.9});
const meal = (id, utc, name, kcal) => ({id, source: 'photo', eatenAt: `${TODAY}T${utc}:00Z`, version: 1, items: [food(name, kcal, 100)], totals: {kcal, proteinG: kcal / 15, carbsG: kcal / 9, fatG: kcal / 40}, aiError: {kcal: 38}, changedAt: null});
const MEALS = [meal('a', '06:40', 'Porridge, blueberries, yoghurt', 433), meal('b', '11:48', 'Chicken, rice, broccoli', 642), meal('c', '12:10', 'Apple, almonds', 268)];
const CURRENT = {id: 's0', effectiveFrom: '2026-12-20', dailyLivingFactor: 1.2, hard: {plannedActivityKcal: 600, proteinGPerKg: 2, fatGPerKg: 1}, easy: {plannedActivityKcal: 300, proteinGPerKg: 1.8, fatGPerKg: 0.9}, rest: {plannedActivityKcal: 0, proteinGPerKg: 1.6, fatGPerKg: 0.8},
  week: ['hard', 'easy', 'hard', 'easy', 'rest', 'hard', 'rest'], goalPhase: 'staySteady', phaseShares: {loseFat: -0.15, getStronger: 0.1, staySteady: 0}, fastingWindows: [{startDay: 'SUNDAY', startTime: '20:00', hours: 36}], edited: [], savedAt: '2026-12-20T08:00:00Z'};
const PROPOSAL = {id: 'p1', source: 'typed', provider: 'anthropic', model: 'claude-sonnet-5-6', durationMs: 3200, tokens: 9000, createdAt: NOW.toISOString(), items: [food('Potatoes, boiled, cooked in skin, flesh, without salt', 191, 220), food('Salmon, baked', 312, 150), food('Green beans, cooked', 42, 120)]};

async function setup(page, {target = true} = {}) {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(width => addEventListener('DOMContentLoaded', () => {
    document.head.append(Object.assign(document.createElement('style'), {textContent: `::-webkit-scrollbar { width: ${width}px; height: ${width}px; } ::-webkit-scrollbar-thumb { background: #888; }`}));
  }), SCROLLBAR);
  const span = route => {
    const q = new URL(route.request().url()).searchParams, out = [];
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += 86400000) out.push(new Date(at).toISOString().slice(0, 10));
    return out;
  };
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: 'UTC'}));
  await page.route('**/api/nutrition/days?*', route => json(route, 200, span(route).map(date => ({date, meals: date === TODAY ? MEALS : []}))));
  await page.route('**/api/nutrition/targets?*', route => target ? json(route, 200, span(route).map(date => ({date, dayType: 'hard', fast: new Date(date).getUTCDay() === 1, kcal: 2760, proteinG: 140, carbsG: 244, fatG: 80, weightKg: 80, weightDate: '2026-12-20'}))) : json(route, 404, {}));
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, {photo: {count: 4, meanKcal: -95, meanAbsKcal: 95}, typed: {count: 2}}));
  await page.route('**/api/nutrition/settings', route => json(route, 200, {current: CURRENT, defaults: ['week', 'hard']}));
  await page.route('**/api/nutrition/settings/history', route => json(route, 200, [CURRENT]));
  await page.route('**/api/nutrition/proposals', route => json(route, 201, PROPOSAL));
  await page.route('**/api/wearable/garmin', route => json(route, 200, {...GARMIN, zone: 'UTC'}));
  await page.route('**/api/wearable/days?*', route => json(route, 200, span(route).map((date, i) => ({...NIGHTS[i], date}))));
  await page.route('**/api/planning', route => json(route, 200, {...PLANS, waiting: {...PROPOSED.waiting, ...DAY.waiting}}));
  await page.route('**/api/planning/rules', route => json(route, 200, RULES));
  await page.route('**/api/goals', route => json(route, 200, GOALS.goals));
  await page.route('**/api/goals/now?*', route => json(route, 200, GOALS.nowWeight));
  await page.route('**/api/nutrition/weigh-ins', route => json(route, 200, WEIGH_INS));
  await page.route('**/api/dependency/tracks', route => json(route, 200, DEPENDENCY.tracks));
  await page.route('**/api/dependency/tracks/*/uses', route => json(route, 200, DEPENDENCY.uses[new URL(route.request().url()).pathname.split('/').at(-2)]));
  await page.route('**/api/nutrition/export', route => json(route, 500, {}));
  await page.goto('/');
  await expect(page.getByRole('heading', {level: 1, name: 'Today'})).toBeVisible();
}

const heading = (page, name) => expect(page.getByRole('heading', {level: 1, name})).toBeVisible();
const go = (page, name) => page.getByRole('button', {name, exact: true}).filter({visible: true}).click();
const openNutrition = async page => { await go(page, 'Nutrition'); await expect(page.locator('.te-week')).toBeVisible(); };
const openSleep = async page => { await go(page, 'Body'); await expect(page.locator('.sl-grid')).toBeVisible(); };
const openPlan = async page => { await openSleep(page); await go(page, 'Open the plan'); await expect(page.locator('#wk-part .pl-days')).toBeVisible(); };
const openDay = async page => { await go(page, 'Open the day plan'); await expect(page.locator('#dy-part .pl-part').first()).toBeVisible(); };
const openGoals = async page => { await go(page, 'Goals'); await expect(page.locator('.go-grid')).toBeVisible(); };
const openMore = async page => { await go(page, 'More'); await heading(page, 'More'); };
const openDependency = async page => { await openMore(page); await page.getByRole('button', {name: /^Dependency tracking/}).click(); await expect(page.locator('.go-cuts')).toBeVisible(); };
const openLog = async page => { await page.locator('.tab-log').filter({visible: true}).click(); await heading(page, 'Log a meal'); };
const openProposal = async page => {
  await openLog(page);
  await page.getByLabel('What you ate').fill('lunch');
  await page.getByRole('button', {name: 'Send typed meal'}).click();
  await heading(page, 'Check the proposal');
};
const openSettings = async page => {
  await page.getByRole('button', {name: 'More', exact: true}).filter({visible: true}).click();
  await page.getByRole('button', {name: /^Settings/}).click();
  await expect(page.locator('.se-grid')).toBeVisible();
};
const openErase = async page => { await openSettings(page); await page.getByRole('button', {name: 'Erase my data'}).click(); await expect(page.locator('.se-dialog .sheet')).toBeVisible(); };

const box = locator => locator.evaluate(el => { const r = el.getBoundingClientRect(); return {x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height}; });
const apart = (a, b) => a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y;
const gauge = page => page.evaluate(() => {
  const doc = document.scrollingElement, main = document.querySelector('.s1-main');
  document.documentElement.scrollTo(100, 100);
  return {scrolled: [scrollX, scrollY], over: [doc.scrollWidth - doc.clientWidth, doc.scrollHeight - doc.clientHeight, main.scrollWidth - main.clientWidth], bar: innerWidth - doc.clientWidth};
});
const STILL = {scrolled: [0, 0], over: [0, 0, 0], bar: 0};

const SCREENS = {
  Today: {open: async () => {}, grid: '#td-part'},
  'My day': {open: openDay, grid: '#dy-part'},
  Nutrition: {open: openNutrition, grid: '.nu-grid'},
  'Body': {open: openSleep, grid: '.sl-grid'},
  'Week plan': {open: openPlan, grid: '#wk-part'},
  Goals: {open: openGoals, grid: '.go-grid'},
  More: {open: openMore, grid: '.mo-grid'},
  'Log a meal': {open: openLog, grid: '.lg-grid'},
  'Check the proposal': {open: openProposal, grid: '.lg-grid'},
  'Dependency tracking': {open: openDependency, grid: '#dp-part'},
  Settings: {open: openSettings, grid: '.se-grid'},
};
for (const [name, {open, grid}] of Object.entries(SCREENS)) {
  test(`${name}: only the content scrolls, never sideways, and from 1200 px its columns fill the window, light and dark`, async ({page}) => {
    await setup(page);
    await open(page);
    for (const colorScheme of ['dark', 'light']) {
      await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
      for (const width of WIDTHS) {
        await page.setViewportSize({width, height: 900});
        expect(await gauge(page), `${colorScheme} at ${width}`).toEqual(STILL);
        if (width < 1200) continue;
        const main = await page.locator('.s1-main').evaluate(el => el.getBoundingClientRect().left + el.clientWidth - parseFloat(getComputedStyle(el).paddingRight));
        expect(Math.abs((await box(page.locator(grid))).right - main), `${colorScheme} at ${width}`).toBeLessThan(1);
      }
    }
  });
}

test('on a phone a page longer than the window, scrolled to its end, has one scrollbar', async ({page}) => {
  await page.setViewportSize({width: 375, height: 500});
  await setup(page);
  await openProposal(page);
  await page.locator('.s1-main').evaluate(el => { el.scrollTop = el.scrollHeight; });
  expect(await page.locator('.s1-main').evaluate(el => el.offsetWidth - el.clientWidth)).toBe(SCROLLBAR);
  expect(await gauge(page)).toEqual(STILL);
});

test('in a laptop window too low for the side menu the menu scrolls by itself, never the page', async ({page}) => {
  await page.setViewportSize({width: 1200, height: 400});
  await setup(page);
  const side = page.locator('.s1-side'), account = side.locator('.s1-who');
  expect(await side.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
  expect(await gauge(page)).toEqual(STILL);
  await account.focus();
  expect((await box(account)).bottom).toBeLessThanOrEqual(400);
});

test('Settings: a macro and its number stay together, and a target row is at most three macro lines high from 1400 px, beside a scrollbar too', async ({page}) => {
  await setup(page);
  await openSettings(page);
  for (const [width, height] of [[375, 900], [1200, 900], [1400, 900], [1440, 900], [1400, 500], [1440, 500], [2046, 900], [2550, 900]]) {
    await page.setViewportSize({width, height});
    if (height === 500) expect(await page.locator('.s1-main').evaluate(el => el.offsetWidth - el.clientWidth)).toBe(SCROLLBAR);
    const lines = await page.locator('.te-macros span').evaluateAll(all => all.map(el => el.getClientRects().length + Math.round(el.getBoundingClientRect().height / 20) - 1));
    expect(new Set(lines), `at ${width}`).toEqual(new Set([1]));
    if (width >= 1400) for (const row of await page.locator('.se-target').all()) expect((await box(row)).height, `at ${width}x${height}`).toBeLessThanOrEqual(76);
    expect((await gauge(page)).over).toEqual([0, 0, 0]);
  }
});

for (const width of WIDTHS) {
  test(`at ${width}: the erase sheet and a message are ${width >= 1200 ? '460 px wide' : 'as wide as the phone'}, and on a laptop the message covers neither the menu nor the heading`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await page.emulateMedia({reducedMotion: 'reduce'});
    await setup(page);
    await openErase(page);
    const wide = width >= 1200 ? 460 : width - 20;
    const sheet = await box(page.locator('.se-dialog .sheet'));
    expect(sheet.width).toBe(wide);
    expect([sheet.x >= 0, sheet.right <= width, sheet.y >= 0, sheet.bottom <= 900]).toEqual([true, true, true, true]);
    await page.getByRole('dialog').getByRole('button', {name: 'Close'}).click();
    await page.getByRole('button', {name: 'Export my data'}).click();
    const toast = page.locator('.te-toast', {hasText: 'No export'});
    await expect(toast).toBeVisible();
    const said = await box(toast);
    expect(said.width).toBe(wide);
    if (width >= 1200) for (const part of ['.s1-side', '.s1-main .top']) expect(apart(said, await box(page.locator(part))), part).toBe(true);
    else expect(said.y).toBe(12);
    expect(await gauge(page)).toEqual(STILL);
  });
}

test('at 1440 px Today and More are as wide as Nutrition (R88)', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await setup(page);
  const at = {Today: await box(page.locator('#td-part'))};
  await openNutrition(page);
  at.Nutrition = await box(page.locator('#nu-part'));
  await openMore(page);
  at.More = await box(page.locator('.mo-grid'));
  for (const name of ['Today', 'More']) expect([at[name].x, at[name].width], name).toEqual([at.Nutrition.x, at.Nutrition.width]);
});

for (const [width, height] of [[375, 812], [375, 667], [1440, 900], [1440, 600]]) {
  for (const part of ['Meals', 'Everything']) {
    test(`two stacked messages leave the "Your data" buttons fully visible at ${width}x${height}, after erasing ${part.toLowerCase()} (R89)`, async ({page}) => {
      await page.setViewportSize({width, height});
      await page.emulateMedia({reducedMotion: 'reduce'});
      await setup(page);
      await page.route('**/api/nutrition/data/**', async route => {
        if (part === 'Everything') { await page.unroute('**/api/nutrition/profile'); await page.route('**/api/nutrition/profile', r => json(r, 404, {})); }
        return json(route, 200, {erased: {meals: 12, mealVersions: 31, proposals: 14, photos: 11, profile: 3, settings: 9}});
      });
      await openErase(page);
      const go = part === 'Meals' ? 'Erase meals' : 'Erase everything', sheet = page.getByRole('dialog');
      await sheet.getByRole('radio', {name: part}).check();
      await sheet.getByRole('button', {name: go}).click();
      await sheet.getByRole('button', {name: go}).click();
      await expect(page.locator('.te-toast--done')).toHaveCount(1);
      if (part === 'Everything') await expect(page.getByRole('heading', {name: 'No body data or targets.'})).toBeVisible();
      await page.getByRole('button', {name: 'Export my data'}).click();
      await expect(page.locator('.te-toast--done')).toHaveCount(2);
      const stack = await box(page.locator('#toasts')), tabs = page.locator('.s1-tabs');
      const end = await tabs.isVisible() ? (await box(tabs)).y : height;
      for (const name of ['Export my data', 'Erase my data']) {
        const at = await box(page.getByRole('button', {name}));
        expect(apart(at, stack), `${name} ${JSON.stringify([at, stack])}`).toBe(true);
        expect([at.y >= 0, at.bottom <= end], `${name} ${JSON.stringify([at, end])}`).toEqual([true, true]);
      }
      expect((await gauge(page)).over).toEqual([0, 0, 0]);
      for (let left = 1; left >= 0; left--) { await page.locator('.te-toast').first().getByRole('button', {name: 'Close'}).click(); await expect(page.locator('.te-toast')).toHaveCount(left); }
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--said'))).toBe('0px');
    });
  }
}

test('at 1000 px, with the side menu, a message covers neither the menu nor the heading', async ({page}) => {
  await page.setViewportSize({width: 1000, height: 900});
  await setup(page);
  await openSettings(page);
  await page.getByRole('button', {name: 'Export my data'}).click();
  const toast = page.locator('.te-toast', {hasText: 'No export'});
  await expect(toast).toBeVisible();
  await page.locator('.s1-main').evaluate(el => { el.scrollTop = 0; });
  for (const part of ['.s1-side', '.s1-main .top']) expect(apart(await box(toast), await box(page.locator(part))), part).toBe(true);
});

test('Working and cost never covers a food name beside the energy column, and is 460 px wide where that column has the room', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await setup(page);
  await openProposal(page);
  await page.locator('[data-act="lg-cost"]').click();
  const panel = page.getByRole('dialog', {name: 'Working and cost'});
  for (const [width, height] of [[1200, 900], [1200, 500], [1300, 900], [1440, 900], [1440, 500], [2046, 900], [2550, 900]]) {
    await page.setViewportSize({width, height});
    const at = await box(panel);
    expect(at.x).toBe((await box(page.locator('.lg-energy'))).x);
    expect(at.right, `at ${width}x${height}`).toBeLessThanOrEqual((await box(page.locator('.lg-sheet'))).x);
    if (width >= 1440) expect(at.width).toBe(460);
    expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  }
});

test('Working and cost without a target for the day stands clear of the proposal, or covers as little of it as the width allows', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await setup(page, {target: false});
  await openProposal(page);
  await page.locator('[data-act="lg-cost"]').click();
  for (const width of [1200, 1440, 1600, 2046, 2550]) {
    await page.setViewportSize({width, height: 900});
    const at = await box(page.getByRole('dialog', {name: 'Working and cost'})), proposal = await box(page.locator('.lg-sheet'));
    expect(at.width).toBe(460);
    if (width >= 1600) expect(at.x, `at ${width}`).toBeGreaterThanOrEqual(proposal.right);
    else expect(at.right, `at ${width}`).toBe(width - 10);
  }
});
