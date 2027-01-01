import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

test.use({serviceWorkers: 'block', timezoneId: 'UTC'});

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const NOW = '2026-12-23T12:20:00Z';
const ZONE = 'Europe/Berlin';
const DAY = 86400000;
const AI_COPIES = 'Copies already sent to the AI providers, Anthropic or OpenAI, are outside TopEnd’s reach.';
const PROFILE = {id: 'p1', heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: ZONE, author: 'sub-1', savedAt: '2026-12-20T08:00:00Z'};
const CURRENT = {id: 's0', effectiveFrom: '2026-12-20', dailyLivingFactor: 1.2, hard: {plannedActivityKcal: 600, proteinGPerKg: 2, fatGPerKg: 1}, easy: {plannedActivityKcal: 300, proteinGPerKg: 1.8, fatGPerKg: 0.9},
  rest: {plannedActivityKcal: 0, proteinGPerKg: 1.6, fatGPerKg: 0.8}, week: ['hard', 'easy', 'hard', 'easy', 'rest', 'hard', 'rest'], goalPhase: 'staySteady', phaseShares: {loseFat: -0.15, getStronger: 0.1, staySteady: 0}, fastingWindows: [], edited: [], author: 'sub-1', savedAt: '2026-12-20T08:00:00Z'};
const MEAL = {id: 'm1', proposalId: 'p1', source: 'typed', author: 'sub-1', eatenAt: '2026-12-23T08:00:00Z', version: 1, items: [{name: 'Oats', quantity: 100, unit: 'g', kcal: 380, macros: {proteinG: 13, carbs: {totalG: 60}, fat: {totalG: 7}}, micros: []}],
  totals: {kcal: 380, proteinG: 13, carbsG: 60, fatG: 7}, aiError: null, changedAt: null, deleted: false};
const plan = (id, name) => ({id, kind: 'supplement', name, purpose: null, start: '2026-12-01', ended: false, versions: [{versionId: `${id}-1`, from: '2026-12-01', countedFrom: null, kind: 'supplement', name, purpose: null, note: null, unit: 'mg', doses: [{day: '2026-12-01', amount: 300}], schedule: 'daily', weekdays: [], every: null, parts: [{part: 'bedtime', time: null}], end: null, steps: []}]});
const MAGNESIUM = plan('mag', 'Magnesium'), ZINC = plan('zin', 'Zinc');
const COUNTS = {meals: {meals: 1, mealVersions: 3}, targets: {profile: 1, settings: 2}, care: {planVersions: 3, careMarks: 8, careUses: 1}, sleep: {watchDays: 12, activities: 1}, goals: {goalVersions: 2, goalNumbers: 1, goalOrders: 1, habitVersions: 3, habitTicks: 5, habitSessions: 1}, dependency: {trackVersions: 2, trackUses: 19}, plans: {planRules: 4, planRuleOrder: 1, planRequests: 2, trainingPlanVersions: 5}};
const NOTHING = {plans: [], bodyData: false, meals: 0, days: 0, goals: [], habits: [], privateEntries: 0, rulesAndPlans: 0};
const erase = (id, part, erasedAt, more = {}) => ({id, part, erasedAt, deleteAt: new Date(Date.parse(erasedAt) + 7 * DAY).toISOString(), state: 'waiting', added: NOTHING, ...more});
const CARE = erase('w1', 'care', '2026-12-21T17:40:00Z'), MEALS = erase('w2', 'meals', '2026-12-23T08:15:00Z'), SLEEP = erase('w4', 'sleep', '2026-12-21T17:40:00Z');
// The erases as the service answers them: goals and habits with one of each added since, dependency tracking with three private entries, plans and rules with two.
const [GOALS, TRACKS, PLANNED] = ['goals', 'dependency', 'plans'].map(part => JSON.parse(fs.readFileSync(new URL('./fixtures/erases.json', import.meta.url), 'utf8')).find(e => e.part === part));
const TRACKED = 'everything you track there, with every use you logged', TRACK_STAYS = 'Your meals, targets, medication, care, sleep, training and plans stay. Your goals and habits stay too.';
const OWN = 'every goal and habit with its earlier versions, the numbers you logged, your ticks and the sessions you added';
const PLANS_GO = 'every plan and every request for one, with its earlier versions, and all your plan rules', PLANS_STAY = 'Your meals, targets, medication, care, sleep, training, goals, habits and dependency tracking stay. Every day gets the food target of its day type in Settings again, days that are over too, until you undo the erase.';
const WATCH = 'every night with its recovery measures and every activity from your watch';
const SLEEP_STAYS = 'The sync stops until you start it again. Past calorie targets use the planned training again. Garmin keeps its own copy. Your meals, targets, medication, care and plans stay.';
const ALL_STAYS = 'The sync stops, and your Garmin key is deleted at once: an undo does not bring it back. Encrypted backups keep the key, normally for seven days. Garmin keeps its own copy of your data.';
const SYNC = JSON.parse(fs.readFileSync(new URL('./fixtures/garmin.json', import.meta.url), 'utf8')).connected;
const watchDay = (date, saved) => ({date, savedAt: saved ? '2026-12-23T06:08:00Z' : null, complete: false, napMin: null, hrv: null, bodyBattery: null, restingHeartRate: null, activities: [],
  night: saved ? {start: `${date}T00:00:00Z`, end: `${date}T07:00:00Z`, deepMin: 80, lightMin: 220, remMin: 100, awakeMin: 20, unmeasuredMin: 0, score: 80} : null});
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});

// A fake service that sets records aside per erase and brings them back. `answer` replaces the next answer to an erase, an undo or a deletion:
// it gets the route and a function that does the work. `sync` is how the sync with Garmin stands, for the tests of Body.
async function setup(page, {erases = [], profile = PROFILE, sync = null} = {}) {
  await page.clock.setFixedTime(new Date(NOW));
  const service = {profile, days: [{date: '2026-12-23', totals: MEAL.totals, meals: [MEAL]}], plans: [MAGNESIUM, ZINC], erases: structuredClone(erases), aside: {}, calls: [], answer: null, list: null, reads: 0};
  const covers = (part, one) => part === one || part === 'all';
  const act = async (route, work, body) => {
    const answer = service.answer;
    service.answer = null;
    if (answer) return answer(route, work);
    work();
    return json(route, 200, body());
  };
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => {
    if (route.request().method() === 'PUT') service.profile = {...PROFILE, ...route.request().postDataJSON()};
    return service.profile ? json(route, 200, service.profile) : json(route, 404, {});
  });
  await page.route('**/api/nutrition/settings', route => json(route, 200, {current: CURRENT, defaults: []}));
  await page.route('**/api/nutrition/settings/history', route => json(route, 200, [CURRENT]));
  await page.route('**/api/nutrition/targets?*', route => service.profile ? json(route, 200, []) : json(route, 404, {}));
  await page.route('**/api/nutrition/days?*', route => json(route, 200, service.days));
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, {photo: {count: 0}, typed: {count: 0}}));
  await page.route('**/api/data/backup-copy', route => json(route, 200, {lastCopy: NOW, late: false}));
  await page.route('**/api/nutrition/export', route => route.fulfill({status: 200, contentType: 'application/zip', body: Buffer.from('PK')}));
  await page.route('**/api/care/plans', route => json(route, 200, {today: '2026-12-23', zone: ZONE, plans: service.plans}));
  await page.route('**/api/nutrition/data/**', route => {
    const url = new URL(route.request().url()), part = url.pathname.split('/').pop(), made = erase(`n${service.calls.length + 1}`, part, NOW);
    service.calls.push(`erase ${part} ${url.searchParams.get('confirm')}`);
    const erased = Object.assign({}, ...Object.entries(COUNTS).filter(([one]) => covers(part, one)).map(([, counts]) => counts));
    return act(route, () => {
      service.aside[made.id] = {profile: service.profile, days: service.days, plans: service.plans};
      if (covers(part, 'meals')) service.days = [];
      if (covers(part, 'targets')) service.profile = null;
      if (covers(part, 'care')) service.plans = [];
      if (service.sync && covers(part, 'sleep')) service.sync = {...service.sync, stoppedBy: 'erase', hasRecords: false, ...(part === 'all' ? {connected: false, lastDay: null} : {})};
      service.erases.push(made);
      return made;
    }, () => ({id: made.id, part, erasedAt: made.erasedAt, deleteAt: made.deleteAt, erased}));
  });
  service.sync = sync;
  if (sync) {
    const watch = answer => route => service.profile ? json(route, 200, answer(route)) : json(route, 409, {code: 'noZone'});
    await page.route('**/api/wearable/garmin', watch(() => service.sync));
    await page.route('**/api/wearable/days?*', watch(route => {
      const q = new URL(route.request().url()).searchParams, days = [];
      for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += DAY) days.push(watchDay(new Date(at).toISOString().slice(0, 10), service.sync.hasRecords));
      return days;
    }));
  }
  await page.route('**/api/data/erases', route => { service.reads++; return service.list ? service.list(route) : json(route, 200, service.erases); });
  await page.route('**/api/data/erases/**', route => {
    const url = new URL(route.request().url()), id = url.pathname.split('/')[4], undo = route.request().method() === 'POST';
    service.calls.push(undo ? `undo ${id}` : `delete ${id} ${url.searchParams.get('confirm')}`);
    return act(route, () => {
      const {part} = service.erases.find(e => e.id === id), had = service.aside[id];
      service.erases = service.erases.filter(e => e.id !== id);
      if (!undo || !had) return;
      if (covers(part, 'meals')) service.days = had.days;
      if (covers(part, 'targets')) service.profile ||= had.profile;
      if (covers(part, 'care')) service.plans = [...had.plans, ...service.plans];
      if (service.sync && covers(part, 'sleep')) service.sync = {...service.sync, hasRecords: true};
    }, () => ({}));
  });
  return service;
}

const go = (page, name) => page.getByRole('button', {name, exact: true}).filter({visible: true}).first().click();
async function openSettings(page) {
  await go(page, 'More');
  await page.getByRole('button', {name: /^Settings/}).click();
  await expect(page.locator('#pd-h')).toBeVisible();
}
async function open(page, options) {
  const service = await setup(page, options);
  await page.goto('/');
  await openSettings(page);
  if (service.erases.length) await expect(waiting(page)).toBeVisible();
  return service;
}
const sheet = page => page.getByRole('dialog');
const press = (page, name) => sheet(page).getByRole('button', {name, exact: true}).click();
const message = page => page.locator('.te-toast--done');
const waiting = page => page.getByRole('region', {name: 'Erased, can be undone'});
const row = (page, name) => waiting(page).locator('article').filter({has: page.getByRole('heading', {name, exact: true})});
async function eraseIt(page, part, name) {
  await page.getByRole('button', {name: 'Erase my data'}).click();
  await sheet(page).getByRole('radio', {name: part}).check();
  await press(page, name);
  await press(page, name);
}
const eraseCare = page => eraseIt(page, 'Medication and care', 'Erase medication and care');
const undoIt = (page, name) => row(page, name).getByRole('button', {name: /^Undo/}).click();
const deleteIt = (page, name) => row(page, name).getByRole('button', {name: /^Delete now/}).click();

// ---------- each drawn state, with the accessibility check ----------
const DRAWN = {
  data: {act: async page => {
    await expect(page.locator('#se-part')).toContainText('your plans and plan rules too, or erase one part or everything. You can undo an erase for seven days. Then the records are deleted for good, from the backups too. Copies already sent to the AI providers are outside TopEnd’s reach.');
    await expect(waiting(page)).toHaveCount(0);
  }},
  erase: {act: async page => {
    await page.getByRole('button', {name: 'Erase my data'}).click();
    const UNSENT = 'What is not sent yet stays on this device until you send or discard it.', DISCARDED = 'Entries of this kind that are not sent yet are discarded on this device.', MARKS = 'Marks not sent yet are deleted from this device at once, and an undo does not bring them back. A meal not sent yet stays on this device until you send or discard it.';
    const says = {
      Meals: ['every meal with its earlier versions, every AI proposal and every meal photo', 'Your targets, medication, care, sleep, training and plans stay.', UNSENT, 'Erase meals'],
      Targets: ['your body data, every weigh-in and every settings version', 'Your meals, medication, care, sleep, training, goals, habits, dependency tracking and plans stay. TopEnd asks for your body data and your weight again before it opens, and syncs with Garmin only after that.', DISCARDED, 'Erase targets'],
      'Medication and care': ['every plan and routine with its earlier versions, and every mark and logged use', 'Your meals, targets, sleep, training, and week and day plans stay.', MARKS, 'Erase medication and care'],
      'Sleep and training': [WATCH, SLEEP_STAYS, UNSENT, 'Erase sleep and training'],
      'Goals and habits': [OWN, 'Your meals, targets, medication, care, sleep and training stay. Your weigh-ins belong to your targets and stay too. Your plans stay, and say that the goal or habit is no longer there.', DISCARDED, 'Erase goals and habits'],
      'Dependency tracking': [TRACKED, TRACK_STAYS, DISCARDED, 'Erase dependency tracking'],
      'Plans and rules': [PLANS_GO, PLANS_STAY, UNSENT, 'Erase plans and rules'],
      Everything: ['every meal, AI proposal and meal photo, your body data, weigh-ins and settings, every plan, routine and mark, every night and activity, every goal and habit, every week and day plan with your plan rules, and everything under Dependency tracking', ALL_STAYS, `${DISCARDED} An undo does not bring them back. A meal not sent yet stays on this device until you send or discard it.`, 'Erase everything'],
    };
    await expect(sheet(page).getByRole('radio')).toHaveCount(8);
    for (const [part, [what, stay, unsent, name]] of Object.entries(says)) {
      await sheet(page).getByRole('radio', {name: part}).check();
      await expect(page.locator('#er-what')).toHaveText(`This erases ${what}.`);
      await expect(page.locator('#er-stay')).toHaveText(stay);
      await expect(page.locator('#er-unsent')).toHaveText(unsent);
      await expect(sheet(page).getByRole('button').nth(1)).toHaveText('Export my data');
      await expect(sheet(page).getByRole('button').nth(2)).toHaveText(name);
    }
  }},
  'erase-all': {act: async page => {
    await page.getByRole('button', {name: 'Erase my data'}).click();
    await sheet(page).getByRole('radio', {name: 'Everything'}).check();
    await press(page, 'Erase everything');
    await expect(sheet(page).getByRole('heading', {name: 'Erase all your data?'})).toBeVisible();
    await expect(sheet(page)).toContainText(ALL_STAYS);
    await expect(sheet(page)).toContainText(AI_COPIES);
  }},
  'erase-goals': {act: async page => {
    await page.getByRole('button', {name: 'Erase my data'}).click();
    await sheet(page).getByRole('radio', {name: 'Goals and habits'}).check();
    await press(page, 'Erase goals and habits');
    await expect(sheet(page).getByRole('heading', {name: 'Erase your goals and habits?'})).toBeVisible();
    await expect(sheet(page)).toContainText(`This erases ${OWN}.`);
    await expect(sheet(page)).toContainText('Your weigh-ins belong to your targets and stay too.');
    await expect(sheet(page)).not.toContainText('ependency');
  }},
  'erase-sure': {act: async page => {
    await page.getByRole('button', {name: 'Erase my data'}).click();
    await sheet(page).getByRole('radio', {name: 'Plans and rules'}).check();
    await press(page, 'Erase plans and rules');
    await expect(sheet(page).getByRole('heading', {name: 'Erase your plans and rules?'})).toBeVisible();
    await expect(sheet(page)).toContainText(`This erases ${PLANS_GO}.`);
    await expect(sheet(page)).toContainText(PLANS_STAY);
    await expect(sheet(page)).toContainText('You can undo it until Wed 30 Dec at 13:20. Then the records are deleted for good, from the backups too.');
  }},
  'erase-track': {act: async page => {
    await page.getByRole('button', {name: 'Erase my data'}).click();
    await sheet(page).getByRole('radio', {name: 'Dependency tracking'}).check();
    await press(page, 'Erase dependency tracking');
    await expect(sheet(page).getByRole('heading', {name: 'Erase dependency tracking?'})).toBeVisible();
    await expect(sheet(page)).toContainText(`This erases ${TRACKED}.`);
    await expect(sheet(page)).toContainText(TRACK_STAYS);
    await expect(sheet(page)).not.toContainText('AI providers');
  }},
  'erase-targets': {act: async page => {
    await page.getByRole('button', {name: 'Erase my data'}).click();
    await sheet(page).getByRole('radio', {name: 'Targets'}).check();
    await press(page, 'Erase targets');
    await expect(sheet(page).getByRole('heading', {name: 'Erase your targets?'})).toBeVisible();
    await expect(sheet(page)).toContainText('This erases your body data, every weigh-in and every settings version.');
  }},
  'erase-ask': {act: async page => {
    await page.getByRole('button', {name: 'Erase my data'}).click();
    await sheet(page).getByRole('radio', {name: 'Sleep and training'}).check();
    await press(page, 'Erase sleep and training');
    await expect(sheet(page).getByRole('heading', {name: 'Erase sleep and training?'})).toBeVisible();
    await expect(sheet(page)).toContainText(`This erases ${WATCH}.`);
    await expect(sheet(page)).toContainText(SLEEP_STAYS);
    await expect(sheet(page)).toContainText('You can undo it until Wed 30 Dec at 13:20. Then the records are deleted for good, from the backups too.');
    await expect(sheet(page)).not.toContainText('AI providers');
  }},
  erased: {act: async page => {
    await eraseCare(page);
    await expect(message(page)).toContainText('Medication and care erased');
    await expect(message(page)).toContainText('Erased: 2 plans and routines, 3 versions, 8 marks and 1 logged use. You can undo it until Wed 30 Dec at 13:20, in Settings under Your data.');
    await expect(row(page, 'Medication and care')).toContainText('You can undo it until Wed 30 Dec at 13:20.');
  }},
  waiting: {erases: [CARE, MEALS, GOALS, TRACKS, PLANNED], act: async page => {
    await expect(row(page, 'Plans and rules')).toContainText('Erased Wed 23 Dec. You can undo it until Wed 30 Dec at 11:15.');
    await expect(row(page, 'Dependency tracking')).toContainText('Erased Wed 23 Dec. You can undo it until Wed 30 Dec at 10:15.');
    await expect(row(page, 'Goals and habits')).toContainText('Erased Wed 23 Dec. You can undo it until Wed 30 Dec at 09:15.');
    await expect(row(page, 'Medication and care')).toContainText('Erased Mon 21 Dec. You can undo it until Mon 28 Dec at 18:40. Then it is deleted for good, from the backups too.');
    await expect(row(page, 'Meals')).toContainText('Erased Wed 23 Dec. You can undo it until Wed 30 Dec at 09:15.');
  }},
  'erase-now': {erases: [CARE, MEALS], act: async page => {
    await deleteIt(page, 'Medication and care');
    await expect(sheet(page)).toContainText('This deletes every plan and routine with its earlier versions, and every mark and logged use, as erased on Mon 21 Dec.');
    await expect(sheet(page)).toContainText('This cannot be undone. The backups are replaced too.');
  }},
  'undo-ask': {erases: [{...SLEEP, added: {...NOTHING, days: 3}}, MEALS], act: async page => {
    await undoIt(page, 'Sleep and training');
    await expect(sheet(page).getByRole('heading', {name: 'Undo erasing sleep and training?'})).toBeVisible();
    await expect(sheet(page)).toContainText('Your nights and activities come back.');
    await expect(sheet(page)).toContainText('Since the erase TopEnd has fetched 3 days from Garmin again. For those days the newer record stays.');
  }},
  'undo-ask-plans': {erases: [{...CARE, added: {...NOTHING, plans: ['Magnesium']}}, MEALS], act: async page => {
    await undoIt(page, 'Medication and care');
    await expect(sheet(page)).toContainText('You added something since you erased Mon 21 Dec. It stays.');
    await expect(sheet(page)).toContainText('The erased plans come back beside Magnesium.');
  }},
  'undo-ask-goals': {erases: [GOALS, MEALS], act: async page => {
    await undoIt(page, 'Goals and habits');
    await expect(sheet(page).getByRole('heading', {name: 'Undo the erase?'})).toBeVisible();
    await expect(sheet(page)).toContainText('The erased goals and habits come back beside Body weight and Yoga. If one of them is the same, Goals lists it twice: end or remove one.');
  }},
  'undo-ask-track': {erases: [TRACKS, MEALS], act: async page => {
    await undoIt(page, 'Dependency tracking');
    await expect(sheet(page).getByRole('heading', {name: 'Undo the erase?'})).toBeVisible();
    await expect(sheet(page)).toContainText('3 private entries were added since, and they stay.');
  }},
  undone: {erases: [CARE, MEALS], act: async page => {
    await undoIt(page, 'Medication and care');
    await expect(message(page)).toContainText('Medication and care are back. Still erased: meals.');
    await expect(waiting(page).locator('article')).toHaveCount(1);
  }},
  'erase-stuck': {erases: [{...CARE, state: 'undoing'}, MEALS], act: async page => {
    await expect(row(page, 'Medication and care')).toContainText('The undo is not finished yet. TopEnd goes on with it by itself; nothing is lost.');
    await expect(row(page, 'Medication and care').getByRole('button')).toHaveCount(0);
    await expect(row(page, 'Meals').getByRole('button')).toHaveCount(2);
  }},
};

async function clean(page, width) {
  const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
  expect(result.violations.map(v => `${v.id}: ${v.nodes.map(x => x.target.join(' ')).join(', ')}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

for (const width of [375, 1440]) {
  for (const colorScheme of ['dark', 'light']) {
    for (const [state, {erases, act}] of Object.entries(DRAWN)) {
      test(`${state} at ${width}, ${colorScheme}: as drawn, WCAG 2.2 AA (R105, R106)`, async ({page}) => {
        await page.setViewportSize({width, height: 900});
        await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
        const violations = await withPolicy(page);
        await open(page, {erases});
        await act(page);
        const small = () => page.locator('dialog button, dialog .ca-seg label, #se-part [aria-labelledby="w-h"] button').evaluateAll(all => all.map(el => el.getBoundingClientRect()).filter(r => Math.min(r.width, r.height) < 44).length);
        await expect.poll(small).toBe(0);
        await clean(page, width);
        expect(await violations()).toEqual([]);
      });
    }

    test(`again at ${width}, ${colorScheme}: the message stands above the set-up, and Undo opens Today (R106)`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
      const service = await open(page);
      await eraseIt(page, 'Targets', 'Erase targets');
      await expect(page.getByRole('heading', {name: 'No body data or targets.'})).toBeVisible();
      await go(page, 'Set up');
      const form = page.getByRole('form', {name: 'Set up TopEnd'}), note = form.getByRole('region', {name: 'You erased your targets on Wed 23 Dec'});
      await expect(note).toContainText('You can undo it until Wed 30 Dec at 12:20. Then they are deleted for good, from the backups too.');
      await expect(page.locator('#live')).toContainText('You erased your targets on Wed 23 Dec.');
      expect((await note.boundingBox()).y).toBeLessThan((await page.locator('#s1-h').boundingBox()).y);
      await clean(page, width);
      await form.getByRole('button', {name: 'Set up'}).click();
      await expect(note).toBeVisible();
      await note.getByRole('button', {name: 'Undo'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Today'})).toBeFocused();
      await expect(message(page)).toContainText('Targets are back.');
      expect(service.calls).toEqual(['erase targets targets', 'undo n1']);
    });
  }
}

// ---------- the set-up after an erase ----------
test('the set-up says nothing about meals or care erased, and keeps what is typed when the message arrives', async ({page}) => {
  const service = await setup(page, {profile: null, erases: [CARE, MEALS, erase('w3', 'all', '2026-12-23T09:00:00Z')]});
  let answer = null;
  service.list = async route => { await new Promise(ok => { answer = ok; }); return json(route, 200, service.erases); };
  await page.goto('/');
  await page.getByRole('button', {name: 'Set up'}).click();
  await page.getByRole('button', {name: 'Next'}).click();
  await page.getByLabel('Height').fill('182');
  answer();
  await expect(page.locator('.ob .s1-note')).toHaveCount(1);
  await expect(page.locator('.ob .s1-note')).toContainText('You erased everything on Wed 23 Dec');
  await expect(page.getByLabel('Height')).toBeFocused();
  await expect(page.getByLabel('Height')).toHaveValue('182');
});

for (const [end, undoes] of [['Undo the erase', true], ['Leave it erased', false]]) {
  test(`an undo above the set-up asks first when something was added: ${end}`, async ({page}) => {
    const service = await setup(page, {profile: null, erases: [erase('w3', 'all', '2026-12-23T09:00:00Z', {added: {...NOTHING, meals: 1}})]});
    service.aside.w3 = {profile: PROFILE, days: service.days, plans: []};
    await page.goto('/');
    await page.locator('.ob .s1-note').getByRole('button', {name: 'Undo'}).click();
    await expect(sheet(page)).toContainText('1 meal was logged since, and it stays.');
    await press(page, end);
    await expect(sheet(page)).toHaveCount(0);
    if (undoes) await expect(page.getByRole('heading', {level: 1, name: 'Today'})).toBeFocused();
    else await expect(page.locator('.ob .s1-note').getByRole('button', {name: 'Undo'})).toBeFocused();
    expect(service.calls).toEqual(undoes ? ['undo w3'] : []);
  });
}

test('an undo above the set-up that goes on by itself says so there and offers nothing', async ({page}) => {
  const service = await setup(page, {profile: null, erases: [erase('w3', 'targets', '2026-12-23T09:00:00Z')]});
  service.answer = route => { service.erases[0].state = 'undoing'; return json(route, 202, {}); };
  await page.goto('/');
  const note = page.locator('.ob .s1-note');
  await note.getByRole('button', {name: 'Undo'}).click();
  await expect(note).toContainText('The undo is not finished yet. TopEnd goes on with it by itself; nothing is lost.');
  await expect(note.getByRole('button')).toHaveCount(0);
  await expect(page.locator('#s1-h')).toBeFocused();
});

// ---------- undo ----------
const PLANS_TEXT = 'If one of them is the same medication or supplement, Today lists it twice: stop or remove one.';
for (const [what, part, added, texts] of [
  ['plans', 'care', {...NOTHING, plans: ['Magnesium', '<b>Zinc</b>']}, [`The erased plans come back beside Magnesium and <b>Zinc</b>. ${PLANS_TEXT}`]],
  ['body data', 'targets', {...NOTHING, bodyData: true}, ['Your newer body data keeps counting for your targets. The earlier values come back in the history.']],
  ['two meals', 'meals', {...NOTHING, meals: 2}, ['2 meals were logged since, and they stay.']],
  ['a goal', 'goals', {...NOTHING, goals: ['<b>Weight</b>']}, ['The erased goals come back beside <b>Weight</b>. If one of them is the same, Goals lists it twice: end or remove one.']],
  ['one private entry', 'dependency', {...NOTHING, privateEntries: 1}, ['1 private entry was added since, and it stays.']],
  ['two rules or plans', 'plans', {...NOTHING, rulesAndPlans: 2}, ['2 rules or plans were added since, and they stay.']],
  ['one rule or plan', 'plans', {...NOTHING, rulesAndPlans: 1}, ['1 rule or plan was added since, and it stays.']],
  ['two habits', 'goals', {...NOTHING, habits: ['Yoga', 'Read']}, ['The erased habits come back beside Yoga and Read.']],
  ['days and all the others', 'all', {plans: ['Magnesium'], bodyData: true, meals: 1, days: 2, goals: ['Weight'], habits: ['Yoga'], privateEntries: 2}, ['2 private entries were added since, and they stay.', 'The erased goals and habits come back beside Weight and Yoga.', 'Since the erase TopEnd has fetched 2 days from Garmin again. For those days the newer record stays.', 'Your newer body data keeps counting for your targets.', 'The erased plans come back beside Magnesium.', '1 meal was logged since, and it stays.']],
]) {
  test(`an undo with ${what} added since names it and asks first (R106, AE4, AE6)`, async ({page}) => {
    const service = await open(page, {erases: [erase('w1', part, '2026-12-21T17:40:00Z', {added})]});
    await waiting(page).getByRole('button', {name: /^Undo/}).click();
    await expect(sheet(page).getByRole('heading', {name: 'Undo the erase?'})).toBeVisible();
    for (const text of texts) await expect(sheet(page)).toContainText(text);
    await expect(sheet(page).locator('.te-sheet > p')).toHaveCount(1 + texts.length);
    await press(page, 'Leave it erased');
    await expect(sheet(page)).toHaveCount(0);
    expect(service.calls).toEqual([]);
    await waiting(page).getByRole('button', {name: /^Undo/}).click();
    await press(page, 'Undo the erase');
    await expect(message(page)).toContainText('Undone');
    await expect(waiting(page)).toHaveCount(0);
    expect(service.calls).toEqual(['undo w1']);
  });
}

for (const [days, text] of [[1, 'Since the erase TopEnd has fetched 1 day from Garmin again. For that day the newer record stays.'], [41, 'Since the erase TopEnd has fetched 41 days from Garmin again. For those days the newer record stays.']]) {
  test(`an undo of sleep and training after ${days} fetched again says so first (R122)`, async ({page}) => {
    const service = await open(page, {erases: [{...SLEEP, added: {...NOTHING, days}}]});
    await undoIt(page, 'Sleep and training');
    await expect(sheet(page)).toContainText(text);
    await press(page, 'Not now');
    await expect(sheet(page)).toHaveCount(0);
    expect(service.calls).toEqual([]);
    await undoIt(page, 'Sleep and training');
    await press(page, 'Undo the erase');
    await expect(message(page)).toContainText('Your nights and activities are back.');
    expect(service.calls).toEqual(['undo w4']);
  });
}

test('an undo of sleep and training with nothing fetched since asks nothing (R122)', async ({page}) => {
  const service = await open(page, {erases: [SLEEP]});
  await undoIt(page, 'Sleep and training');
  await expect(message(page)).toContainText('Your nights and activities are back.');
  await expect(sheet(page)).toHaveCount(0);
  expect(service.calls).toEqual(['undo w4']);
});

test('an erase of sleep and training counts days and activities, and keeps waiting marks and the meals (R121)', async ({page}) => {
  const service = await open(page);
  await keepOnDevice(page);
  await eraseIt(page, 'Sleep and training', 'Erase sleep and training');
  await expect(message(page)).toContainText('Sleep and training erased');
  await expect(message(page)).toContainText('Erased: 12 days and 1 activity. You can undo it until Wed 30 Dec at 13:20, in Settings under Your data.');
  await expect(message(page)).not.toContainText('AI providers');
  await expect(row(page, 'Sleep and training')).toContainText('You can undo it until Wed 30 Dec at 13:20.');
  await expect(page.locator('.se-grid')).toBeVisible();
  expect(service.calls).toEqual(['erase sleep sleep']);
  expect(await onDevice(page)).toEqual([['mark', 'private', 'tick', 'typed', 'use', 'weigh'], true, true, true]);
});

test('what was added after the list was drawn is still asked about (AE6)', async ({page}) => {
  const service = await open(page, {erases: [MEALS]});
  service.erases[0].added = {...NOTHING, meals: 2};
  await undoIt(page, 'Meals');
  await expect(sheet(page)).toContainText('2 meals were logged since, and they stay.');
  expect(service.calls).toEqual([]);
});

test('Magnesium planned again after an erase: the undo names it, and afterwards both plans are listed (AE4)', async ({page}) => {
  const service = await open(page);
  await eraseCare(page);
  await expect(row(page, 'Medication and care')).toBeVisible();
  service.plans = [plan('mag2', 'Magnesium')];
  service.erases[0].added = {...NOTHING, plans: ['Magnesium']};
  await undoIt(page, 'Medication and care');
  await expect(sheet(page)).toContainText('beside Magnesium.');
  await press(page, 'Undo the erase');
  await expect(message(page)).toContainText('Medication and care are back.');
  await go(page, 'More');
  await page.getByRole('button', {name: /^Plans and care/}).click();
  await expect(page.getByRole('heading', {name: 'Magnesium'})).toHaveCount(2);
});

test('after an undo Nutrition, Plans and care and Settings show the records without a reload', async ({page}) => {
  await open(page);
  await eraseIt(page, 'Everything', 'Erase everything');
  await expect(page.getByRole('heading', {name: 'No body data or targets.'})).toBeVisible();
  await go(page, 'Nutrition');
  await expect(page.getByRole('heading', {level: 3, name: 'Oats'})).toHaveCount(0);
  await openSettings(page);
  await undoIt(page, 'Everything');
  await expect(message(page)).toContainText('Everything is back.');
  await expect(page.locator('.se-grid')).toBeVisible();
  await expect(page.locator('#s1-h')).toBeFocused();
  await go(page, 'Nutrition');
  await expect(page.getByRole('heading', {level: 3, name: 'Oats'})).toBeVisible();
  await go(page, 'More');
  await expect(page.getByText('2 plans and 0 routines')).toBeVisible();
});

for (const [what, answer, title, text] of [
  ['goes on by itself', service => route => { service.erases[0].state = 'undoing'; return json(route, 202, {}); }, 'The undo is not finished yet', 'TopEnd goes on with it by itself; nothing is lost.'],
  ['fails', () => route => json(route, 503, {}), 'Not undone', 'The records are still erased. Try again.'],
  ['comes after the deletion', service => route => { service.erases = []; return json(route, 410, {}); }, 'Not undone', 'These records were deleted for good meanwhile.'],
  ['gets 202 but is over when the list is read', () => (route, work) => { work(); return json(route, 202, {}); }, 'Undone', 'Medication and care are back.'],
]) {
  test(`an undo that ${what} says so (R106)`, async ({page}) => {
    const service = await open(page, {erases: [CARE]});
    service.answer = answer(service);
    await undoIt(page, 'Medication and care');
    await expect(message(page)).toContainText(title);
    await expect(message(page)).toContainText(text);
    await expect(waiting(page).locator('article')).toHaveCount(service.erases.length);
  });
}

test('an undo whose answer is lost is asked once more, and says what the service then answers', async ({page}) => {
  const service = await open(page, {erases: [CARE]});
  service.answer = (route, work) => { work(); service.answer = r => json(r, 200, {}); return route.abort('connectionreset'); };
  await undoIt(page, 'Medication and care');
  await expect(message(page)).toContainText('Undone');
  expect(service.calls).toEqual(['undo w1', 'undo w1']);
});

test('without the list nothing is undone', async ({page}) => {
  const service = await open(page, {erases: [CARE]});
  service.list = route => json(route, 503, {});
  await undoIt(page, 'Medication and care');
  await expect(message(page)).toContainText('TopEnd can’t reach its server. Try again.');
  await expect(row(page, 'Medication and care')).toBeVisible();
  expect(service.calls).toEqual([]);
});

// ---------- Delete now ----------
test('Delete now asks once more, then the erase is gone from the list and the others stay (R106)', async ({page}) => {
  const service = await open(page, {erases: [CARE, MEALS]});
  await deleteIt(page, 'Medication and care');
  await press(page, 'Keep the seven days');
  await expect(sheet(page)).toHaveCount(0);
  await expect(row(page, 'Medication and care').getByRole('button', {name: /^Delete now/})).toBeFocused();
  expect(service.calls).toEqual([]);
  await deleteIt(page, 'Medication and care');
  await press(page, 'Delete for good');
  await expect(message(page)).toContainText('Deleted for good');
  await expect(message(page)).toContainText('A fresh backup without these records is replacing the older ones.');
  await expect(waiting(page).locator('article')).toHaveCount(1);
  await expect(row(page, 'Meals')).toBeVisible();
  await expect(page.locator('#s1-h')).toBeFocused();
  expect(service.calls).toEqual(['delete w1 w1']);
});

for (const [what, answer, title, text, left] of [
  ['of an erase undone on another device deletes nothing and', service => route => { service.erases = []; return json(route, 409, {}); }, 'Not deleted', 'This erase was undone meanwhile. Its records are back.', 0],
  ['that goes on by itself', service => route => { service.erases[0].state = 'deleting'; return json(route, 202, {}); }, 'The deletion is not finished yet', 'TopEnd goes on with it by itself.', 1],
  ['that is refused', () => route => json(route, 503, {}), 'Not deleted', 'The records can still be undone. Try again.', 1],
]) {
  test(`Delete now ${what} says so (R106)`, async ({page}) => {
    const service = await open(page, {erases: [CARE]});
    service.answer = answer(service);
    await deleteIt(page, 'Medication and care');
    await press(page, 'Delete for good');
    await expect(message(page)).toContainText(title);
    await expect(message(page)).toContainText(text);
    await expect(waiting(page).locator('article')).toHaveCount(left);
  });
}

// ---------- the erase ----------
const device = (page, name, ...args) => page.evaluate(([fn, given]) => import('/js/pending.js').then(p => p[fn](...given)), [name, args]);
async function keepOnDevice(page) {
  await device(page, 'keep', {kind: 'typed', text: 'porridge', takenAt: NOW});
  await device(page, 'keep', {kind: 'mark', about: 'mag 2026-12-23', state: {s: 'done'}, takenAt: NOW});
  await device(page, 'keep', {kind: 'use', about: 'use-1', state: {amount: 1}, takenAt: NOW});
  await device(page, 'keep', {kind: 'weigh', about: 'weigh 2026-12-23', state: {kg: 79.6, movedFrom: null}, takenAt: NOW, detail: {date: '2026-12-23', zone: ZONE}});
  await device(page, 'keep', {kind: 'tick', about: 'tick phone 2026-12-23', state: {done: true}, takenAt: NOW, detail: {of: 'phone', name: 'Phone out of the bedroom', day: '2026-12-23', zone: ZONE}});
  await device(page, 'keep', {kind: 'private', about: 'private u1', state: {at: NOW, amount: 2}, takenAt: NOW, detail: {of: 't2', place: 2, use: null, zone: ZONE}});
  expect(await device(page, 'keepList', {date: '2026-12-23', zone: ZONE, list: {items: []}})).toBe(true);
  expect(await device(page, 'keepList', {date: '2026-12-23', zone: ZONE, list: []}, 'habits')).toBe(true);
  expect(await device(page, 'keepList', {date: '2026-12-23', zone: ZONE, list: [{id: 't2', place: 1, takesAmount: true}]}, 'places')).toBe(true);
}
// The kinds that wait, and the lists that are kept: the plans, the habits, then the places of the private tracks.
const onDevice = async page => [(await device(page, 'list')).map(x => x.kind).sort(), !!(await device(page, 'readList')), !!(await device(page, 'readList', 'habits')), !!(await device(page, 'readList', 'places'))];

for (const [part, name, title, left] of [
  ['Medication and care', 'Erase medication and care', 'Medication and care erased', [['private', 'tick', 'typed', 'weigh'], false, true, true]],
  ['Everything', 'Erase everything', 'Everything is erased', [['typed'], false, false, false]],
  ['Meals', 'Erase meals', 'Meals erased', [['mark', 'private', 'tick', 'typed', 'use', 'weigh'], true, true, true]],
  ['Targets', 'Erase targets', 'Targets erased', [['mark', 'private', 'tick', 'typed', 'use'], true, true, true]],
  ['Goals and habits', 'Erase goals and habits', 'Goals and habits erased', [['mark', 'private', 'typed', 'use', 'weigh'], true, false, true]],
  ['Plans and rules', 'Erase plans and rules', 'Plans and rules erased', [['mark', 'private', 'tick', 'typed', 'use', 'weigh'], true, true, true]],
  ['Dependency tracking', 'Erase dependency tracking', 'Dependency tracking erased', [['mark', 'tick', 'typed', 'use', 'weigh'], true, true, false]],
]) {
  test(`${title}: ${left[0].join(', ')} still wait, the plans’ list ${left[1] ? 'stays' : 'is gone'}, the habits’ list ${left[2] ? 'stays' : 'is gone'}, the places ${left[3] ? 'stay' : 'are gone'} (R95, R151, R159)`, async ({page}) => {
    await open(page);
    await keepOnDevice(page);
    await eraseIt(page, part, name);
    await expect(message(page)).toContainText(title);
    expect(await onDevice(page)).toEqual(left);
  });
}

test('an erase of goals and habits counts what went, and its undo brings it back by name (R151)', async ({page}) => {
  const service = await open(page);
  await eraseIt(page, 'Goals and habits', 'Erase goals and habits');
  await expect(message(page)).toContainText('Erased: 2 goal versions, 1 typed number, 1 saved order, 3 habit versions, 5 ticks and 1 added session. You can undo it until Wed 30 Dec at 13:20, in Settings under Your data.');
  await expect(message(page)).not.toContainText('AI providers');
  await undoIt(page, 'Goals and habits');
  await expect(message(page)).toContainText('Goals and habits are back.');
  expect(service.calls).toEqual(['erase goals goals', 'undo n1']);
});

test('an erase of dependency tracking counts private entries and names none, and its undo brings it back (R149, R151)', async ({page}) => {
  const service = await open(page);
  await eraseIt(page, 'Dependency tracking', 'Erase dependency tracking');
  await expect(message(page)).toContainText('Erased: 2 track versions and 19 private entries. You can undo it until Wed 30 Dec at 13:20, in Settings under Your data.');
  await undoIt(page, 'Dependency tracking');
  await expect(message(page)).toContainText('Dependency tracking is back.');
  expect(service.calls).toEqual(['erase dependency dependency', 'undo n1']);
});

test('an erase of plans and rules counts what went; the erase and its undo each read the food targets again, in Settings and in Nutrition (R181, R185)', async ({page}) => {
  const service = await setup(page), asked = [], planned = () => !service.erases.some(e => e.part === 'plans');
  await page.route('**/api/nutrition/targets?*', route => {
    const q = new URL(route.request().url()).searchParams, days = [];
    asked.push(planned() ? 'plan' : 'settings');
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += DAY) days.push({date: new Date(at).toISOString().slice(0, 10), dayType: planned() ? 'hard' : 'rest', dayTypeSource: planned() ? 'plan' : 'settings', fast: false, kcal: planned() ? 2700 : 2100, proteinG: 150, fatG: 80, carbsG: 200, weightKg: 80, weightDate: '2026-12-20'});
    return json(route, 200, days);
  });
  await page.goto('/');
  const first = page.locator('.se-target').first(), tag = page.locator('.nu-sub .te-tag'), PLAN = 'Hard day, from your plan', SETTINGS = 'Rest day, from Settings';
  await go(page, 'Nutrition');
  await expect(tag).toHaveText(PLAN);
  await openSettings(page);
  await expect(first).toContainText(PLAN);
  asked.length = 0;
  await eraseIt(page, 'Plans and rules', 'Erase plans and rules');
  await expect(message(page)).toContainText('Plans and rules erased');
  await expect(message(page)).toContainText('Erased: 4 rule versions, 1 saved order, 2 plan requests and 5 week and day plan versions. You can undo it until Wed 30 Dec at 13:20, in Settings under Your data.');
  await expect(first).toContainText(SETTINGS);
  expect(asked).toContain('settings');
  await go(page, 'Nutrition');
  await expect(tag).toHaveText(SETTINGS);
  await page.locator('.te-week .te-day').first().click();
  await expect(tag).toHaveText(SETTINGS);
  await openSettings(page);
  asked.length = 0;
  await undoIt(page, 'Plans and rules');
  await expect(message(page)).toContainText('Plans and rules are back.');
  await expect(first).toContainText(PLAN);
  expect(asked).toContain('plan');
  await go(page, 'Nutrition');
  await expect(tag).toHaveText(PLAN);
  expect(service.calls).toEqual(['erase plans plans', 'undo n1']);
});

test('an erase that fails says so, leaves the list as the service reports it and keeps the waiting marks', async ({page}) => {
  const service = await open(page, {erases: [MEALS]});
  await keepOnDevice(page);
  service.answer = route => json(route, 503, {});
  await eraseCare(page);
  await expect(message(page)).toContainText('The erase did not finish');
  await expect(message(page)).toContainText('Nothing is erased. Erase again.');
  await expect(waiting(page).locator('article')).toHaveCount(1);
  expect(await onDevice(page)).toEqual([['mark', 'private', 'tick', 'typed', 'use', 'weigh'], true, true, true]);
});

test('an erase that goes on by itself says that, in the message and in the list', async ({page}) => {
  const service = await open(page);
  await keepOnDevice(page);
  service.answer = (route, work) => { const made = work(); made.state = 'erasing'; return json(route, 202, {id: made.id, part: made.part, erasedAt: made.erasedAt, deleteAt: made.deleteAt, erased: {}}); };
  await eraseCare(page);
  await expect(message(page)).toContainText('The erase is not finished yet');
  await expect(row(page, 'Medication and care')).toContainText('Erased Wed 23 Dec. The erase is not finished yet. TopEnd goes on with it by itself.');
  await expect(row(page, 'Medication and care').getByRole('button')).toHaveCount(0);
  expect(await onDevice(page)).toEqual([['private', 'tick', 'typed', 'weigh'], false, true, true]);
});

test('an erase whose answer is lost says what the list shows, not what an earlier erase of the same part shows', async ({page}) => {
  const service = await open(page, {erases: [MEALS]});
  service.answer = route => route.abort('connectionreset');
  await eraseIt(page, 'Meals', 'Erase meals');
  await expect(message(page)).toContainText('Nothing is erased. Erase again.');
  service.answer = (route, work) => { work(); return route.abort('connectionreset'); };
  await eraseIt(page, 'Meals', 'Erase meals');
  await expect(message(page)).toContainText('Meals erased');
  await expect(message(page)).toContainText('You can undo it until Wed 30 Dec at 13:20, in Settings under Your data.');
  await expect(waiting(page).locator('article')).toHaveCount(2);
});

test('without an answer to the erase and to the list the message claims neither', async ({page}) => {
  const service = await open(page);
  await keepOnDevice(page);
  service.answer = route => { service.list = r => r.abort('connectionrefused'); return route.abort('connectionrefused'); };
  await eraseCare(page);
  await expect(message(page)).toContainText('TopEnd can’t tell yet what is erased.');
  expect(await onDevice(page)).toEqual([['mark', 'private', 'tick', 'typed', 'use', 'weigh'], false, true, true]);
});

test('a sign-in that ends during an undo leaves no message and no list behind', async ({page}) => {
  const service = await open(page, {erases: [CARE]});
  service.answer = route => json(route, 401, {});
  await undoIt(page, 'Medication and care');
  await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible();
  await expect(page.locator('.te-toast')).toHaveCount(0);
  await expect(waiting(page)).toHaveCount(0);
});

test('the list is read again each time Settings opens', async ({page}) => {
  const service = await open(page, {erases: [CARE, MEALS]});
  service.erases = [service.erases[1]];
  await go(page, 'More');
  await page.getByRole('button', {name: /^Settings/}).click();
  await expect(waiting(page).locator('article')).toHaveCount(1);
});

// ---------- Body after an erase and an undo ----------
const night = page => page.locator('#night');
const sleepPart = page => page.locator('#sl-part');
for (const [part, name, erased, undone] of [
  ['Sleep and training', 'Erase sleep and training', 'The sync is stopped, so nothing comes back by itself. You can undo the erase until Wed 30 Dec, or start again from a day you pick.', 'It stopped with the erase, and an undo does not start it.'],
  ['Everything', 'Erase everything', 'The sync is stopped and the Garmin key is deleted, so nothing comes back by itself. You can undo the erase until Wed 30 Dec, or connect Garmin again.', 'Garmin is not connected'],
]) {
  test(`${part} erased: no night is left on Body; undone: the nights are back and the sync is not (R111, R122)`, async ({page}) => {
    await setup(page, {sync: SYNC});
    await page.goto('/');
    await go(page, 'Body');
    await expect(night(page)).toBeVisible();
    await openSettings(page);
    await eraseIt(page, part, name);
    await expect(message(page)).toContainText('You can undo it until');
    await go(page, 'Body');
    await expect(sleepPart(page)).toContainText(erased);
    await expect(sleepPart(page).locator('#night, .te-day, .te-meal')).toHaveCount(0);
    await sleepPart(page).getByRole('button', {name: 'Open Settings'}).click();
    await undoIt(page, part);
    await expect(message(page)).toContainText('Undone');
    await go(page, 'Body');
    await expect(night(page)).toBeVisible();
    await expect(sleepPart(page)).toContainText(undone);
  });
}

test('targets erased: Body offers the set-up and names no undo of its own', async ({page}) => {
  await setup(page, {sync: SYNC});
  await page.goto('/');
  await openSettings(page);
  await eraseIt(page, 'Targets', 'Erase targets');
  await expect(message(page)).toContainText('Targets erased');
  await go(page, 'Body');
  await expect(sleepPart(page).getByRole('region', {name: 'No body data or targets.'}).getByRole('button', {name: 'Set up'})).toBeVisible();
  await expect(sleepPart(page)).not.toContainText('erased');
});

// ---------- Goals after an erase and an undo ----------
test('meals erased: no goal or habit read before is left on Goals, waiting ticks stay, and an undo reads them again (KTD13)', async ({page}) => {
  await setup(page);
  const {goals, habitPhone, nowWeight} = JSON.parse(fs.readFileSync(new URL('./fixtures/goals.json', import.meta.url), 'utf8')), part = page.locator('#go-part');
  let answer = goals;
  await page.route('**/api/goals', route => answer ? json(route, 200, answer) : new Promise(() => {}));
  await page.route('**/api/goals/now?*', route => json(route, 200, nowWeight));
  await page.route('**/api/nutrition/weigh-ins', route => json(route, 200, []));
  await page.route('**/api/habits/phone', route => json(route, 200, habitPhone));
  await page.goto('/');
  await go(page, 'Goals');
  await part.locator('.go-band', {hasText: 'Phone out of the bedroom'}).click();
  await page.route('**/api/habits/phone/ticks', route => route.abort());
  await part.getByRole('button', {name: 'Fri 25 Dec'}).click();
  await expect(part.getByRole('region', {name: 'Not sent yet'})).toBeVisible();
  await openSettings(page);
  await eraseIt(page, 'Meals', 'Erase meals');
  await expect(message(page)).toContainText('You can undo it until');
  answer = null;
  await go(page, 'Goals');
  await expect(part.locator('[aria-busy="true"]')).toBeVisible();
  await expect(part).not.toContainText('Body weight');
  expect(await page.evaluate(() => import('/js/pending.js').then(p => p.list(['tick'])).then(l => l.length))).toBe(1);
  answer = goals;
  await openSettings(page);
  await undoIt(page, 'Meals');
  await expect(message(page)).toContainText('Undone');
  answer = null;
  await go(page, 'Goals');
  await expect(part.locator('[aria-busy="true"]')).toBeVisible();
  await expect(part).not.toContainText('Body weight');
});

for (const [part, left] of [['goals', ['weigh']], ['targets', ['number', 'session', 'tick']], ['all', []]]) {
  test(`an erase of ${part} takes only its own waiting entries from the device (R151)`, async ({page}) => {
    await setup(page);
    await page.goto('/');
    expect(await page.evaluate(async part => {
      const pending = await import('/js/pending.js');
      for (const kind of ['weigh', 'tick', 'number', 'session']) await pending.keep({kind, about: `${kind} x`, state: {kg: 80}, takenAt: new Date().toISOString(), detail: {}});
      await pending.dropPart(part);
      return (await pending.list(pending.ENTRIES)).map(l => l.kind).sort();
    }, part)).toEqual(left);
  });
}
