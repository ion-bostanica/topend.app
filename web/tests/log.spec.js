import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {fileURLToPath} from 'node:url';

test.use({serviceWorkers: 'block'});

const PHOTO = fileURLToPath(new URL('./fixtures/meal.jpg', import.meta.url));
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const ZONE = 'Europe/Berlin';
const NO_CONNECTION = 'No connection. Your meal is kept on this device until you send or discard it.';

const EGGS = {name: 'Eggs, whole, cooked', fdcId: 173424, quantity: 100, unit: 'g', liquid: false, kcal: 155,
  macros: {fat: {totalG: 10.6, saturatedG: 3.3, monoG: 4.1, polyG: 1.4}, carbs: {totalG: 1.1, sugarsG: 1.1, fiberG: 0, starchG: 0}, proteinG: 12.6},
  micros: [{nutrientKey: 'iron', amount: 1.2, unit: 'MG'}], confidence: 0.9};
const TOAST = {name: 'Bread, whole-wheat, toasted', fdcId: 172688, quantity: 40, unit: 'g', liquid: false, kcal: 110,
  macros: {fat: {totalG: 1.5, saturatedG: 0.3, monoG: 0.3, polyG: 0.7}, carbs: {totalG: 19, sugarsG: 2, fiberG: 3, starchG: 14}, proteinG: 5},
  micros: [], confidence: 0.6};
const MILK = {name: 'Milk, whole', fdcId: 746782, quantity: 250, unit: 'ml', liquid: true, kcal: 150,
  macros: {fat: {totalG: 8, saturatedG: 4.6, monoG: 2, polyG: 0.5}, carbs: {totalG: 12, sugarsG: 12, fiberG: 0, starchG: 0}, proteinG: 8},
  micros: [], confidence: 0.8};

const proposal = (o = {}) => ({id: 'p1', source: 'photo', provider: 'Claude', model: 'claude-sonnet', durationMs: 3200, tokens: 9000, items: [EGGS, TOAST],
  totals: {kcal: 265, proteinG: 17.6, carbsG: 20.1, fatG: 12.1}, confidence: 0.8, photo: '/api/nutrition/photos/p1', status: 'unconfirmed', createdAt: '2026-12-21T11:41:05Z', ...o});

const pause = ms => new Promise(r => setTimeout(r, ms));
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});

// answers: one per proposals call, in order; the last repeats. Each {status, body, delay, abort}.
async function setup(page, {answers = [{status: 201, body: proposal()}], day = true, now = '2026-12-21T12:00:00Z', meals = null, answer = null} = {}) {
  await page.clock.install({time: new Date(now)});
  const calls = {ai: 0, proposals: [], rejects: [], meals: [], days: [], holdDay: null};
  const eaten = meals || [{id: 'm0', source: 'typed', eatenAt: '2026-12-21T07:30:00Z', items: [{...TOAST, name: 'Porridge'}], totals: {kcal: 600}}];
  const zoned = m => new Date(Date.parse(m.eatenAt) + 3600000).toISOString().slice(0, 10);
  const queue = [...answers];
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: ZONE}));
  await page.route('**/api/nutrition/days?*', async route => {
    const q = new URL(route.request().url()).searchParams, dates = [];
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += 86400000) dates.push(new Date(at).toISOString().slice(0, 10));
    if (dates.length === 1) { calls.days.push(dates[0]); await calls.holdDay; }
    return json(route, 200, dates.map(date => ({date, meals: eaten.filter(m => zoned(m) === date)})));
  });
  await page.route('**/api/nutrition/targets?*', route => day ? json(route, 200, [{date: '2026-12-21', dayType: 'easy', goalPhase: 'staySteady', fast: false, kcal: 2400, proteinG: 144, fatG: 72, carbsG: 290, restingKcal: 1750, activityKcal: 300, activitySource: 'planned', weightKg: 80, weightDate: '2026-12-20', settingsId: null}]) : json(route, 404, {}));
  await page.route('**/api/nutrition/ai-error', route => { calls.ai++; return json(route, 200, {photo: {count: 4, meanKcal: -95, meanAbsKcal: 95}, typed: {count: 2, meanKcal: 30, meanAbsKcal: 30}}); });
  await page.route('**/api/nutrition/proposals', async route => {
    const req = route.request();
    calls.proposals.push({type: req.headers()['content-type'] || '', body: req.postDataBuffer()});
    const a = queue.length > 1 ? queue.shift() : queue[0];
    if (a.delay) await pause(a.delay);
    if (a.abort) { await route.abort('connectionrefused').catch(() => {}); return; }
    await json(route, a.status, a.body).catch(() => {});
  });
  await page.route('**/api/nutrition/proposals/*/reject', route => { calls.rejects.push(route.request().url()); return route.fulfill({status: answer ? answer(calls.rejects.length, null, eaten) : 204}); });
  await page.route('**/api/nutrition/meals', route => {
    const body = route.request().postDataJSON();
    calls.meals.push(body);
    const status = answer ? answer(calls.meals.length, body, eaten) : 201;
    if (status !== 201) return json(route, status, {});
    return json(route, 201, {id: 'm1', proposalId: body.proposalId, source: 'photo', author: 'owner@example.com', eatenAt: body.eatenAt, version: 1, items: body.items, totals: {kcal: 265}, aiError: {kcal: 0, proteinG: 0, carbsG: 0, fatG: 0}, changedAt: null});
  });
  return calls;
}

async function openLog(page) {
  await page.goto('/');
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
  await page.locator('.tab-log').filter({visible: true}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeFocused();
}

async function pickPhoto(page) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', {name: 'Take or choose a photo'}).click();
  await (await chooser).setFiles(PHOTO);
}

async function typeMeal(page, text) {
  await page.getByLabel('What you ate').fill(text);
  await page.getByRole('button', {name: 'Send typed meal'}).click();
}

async function axe(page) {
  for (const colorScheme of ['dark', 'light']) {
    await page.emulateMedia({colorScheme});
    const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
    expect(result.violations, `${colorScheme}: ${result.violations.map(v => v.id).join(', ')}`).toEqual([]);
  }
  await page.emulateMedia({colorScheme: null});
}

const multipartField = (buf, name) => {
  const m = new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`).exec(buf.toString('latin1'));
  return m ? m[1] : null;
};

for (const width of [375, 1440]) {
  test(`each stage starts at the top at ${width}: after Add to today from a scrolled proposal the heading is clear of the bar`, async ({page}) => {
    await page.setViewportSize({width, height: 800});
    const items = [EGGS, TOAST, MILK, {...TOAST, name: 'Butter, salted'}];
    await setup(page, {answers: [{status: 201, body: proposal({source: 'typed', items})}]});
    const main = page.locator('.s1-main');
    const atTop = async name => {
      const heading = page.getByRole('heading', {level: 1, name});
      await expect(heading).toBeFocused();
      expect(await main.evaluate(el => el.scrollTop)).toBe(0);
      const ends = await page.locator('.s1-bar').evaluate(el => el.getBoundingClientRect().bottom);
      expect((await heading.boundingBox()).y).toBeGreaterThanOrEqual(ends);
    };
    const toEnd = async () => expect(await main.evaluate(el => { el.scrollTop = el.scrollHeight; return el.scrollTop; })).toBeGreaterThan(0);
    await openLog(page);
    await typeMeal(page, 'eggs, toast, milk and butter');
    await expect(page.locator('.te-item')).toHaveCount(4);
    await atTop('Check the proposal');
    await toEnd();
    await page.getByRole('button', {name: 'Remove Butter, salted'}).click();
    await expect(page.locator('.te-item')).toHaveCount(3);
    expect(await main.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await toEnd();
    await page.getByRole('button', {name: 'Add to today'}).click();
    await atTop('Added to today');
    await page.getByRole('button', {name: 'Log another'}).click();
    await atTop('Log a meal');
  });

  test.describe(`at ${width}`, () => {
    test.beforeEach(async ({page}) => { await page.setViewportSize({width, height: 900}); });

    test('a saved meal does not come back: leaving by a tab, + opens Log a meal, and Send on Nutrition sends the kept capture (R78)', async ({page}) => {
      const calls = await setup(page, {answers: [{abort: true}, {status: 201, body: proposal({source: 'typed'})}]});
      const tab = name => page.getByRole('button', {name, exact: true}).filter({visible: true});
      const addToast = async () => {
        await typeMeal(page, 'toast');
        await page.getByRole('button', {name: 'Add to today'}).click();
        await expect(page.getByRole('heading', {level: 1, name: 'Added to today'})).toBeFocused();
      };
      await openLog(page);
      await typeMeal(page, 'banana');
      await expect(page.getByRole('region', {name: 'Not sent yet'})).toContainText('banana');
      await addToast();
      await tab('Today').click();
      await page.locator('.tab-log').filter({visible: true}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeFocused();
      await addToast();
      await tab('Nutrition').click();
      await page.getByRole('button', {name: /^Send banana/}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeVisible();
      expect(calls.proposals).toHaveLength(4);
      expect(JSON.parse(calls.proposals.at(-1).body.toString())).toEqual({text: 'banana'});
    });

    test('photo: the + opens Log a meal, the wait shows the elapsed time, the check lists items, then Added to today (R23, R25)', async ({page}) => {
      const calls = await setup(page, {answers: [{status: 201, body: proposal(), delay: 1600}]});
      await openLog(page);
      await expect(page.getByText('The AI names the foods, you check the portions, TopEnd does the sums.')).toBeVisible();
      await axe(page);
      await pickPhoto(page);
      await expect(page.getByRole('heading', {level: 1, name: 'Reading your photo'})).toBeVisible();
      await expect(page.locator('#lg-elapsed')).toHaveText('1 s');
      await axe(page);
      await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeFocused();
      expect(calls.proposals).toHaveLength(1);
      expect(calls.proposals[0].type).toContain('multipart/form-data');
      expect(calls.proposals[0].body.toString('latin1')).toContain('name="photo"; filename="meal.jpg"');
      expect(multipartField(calls.proposals[0].body, 'takenAt')).toBe('2026-12-21T11:41:00.000Z');
      const sheet = page.getByRole('region', {name: 'AI proposal'});
      await expect(sheet.getByText('Claude found 2 foods. Nothing is counted until you add it.')).toBeVisible();
      await expect(sheet.locator('.te-item')).toHaveCount(2);
      await expect(sheet.getByLabel('Portion of Eggs, whole, cooked in grams')).toHaveValue('100');
      await expect(sheet.getByLabel('Portion of Bread, whole-wheat, toasted in grams')).toHaveValue('40');
      await expect(sheet.locator('#st-0')).toHaveText('AI guess. Sure of this');
      await expect(sheet.locator('#st-1')).toHaveText('AI guess. Fairly sure');
      const totals = sheet.locator('#p-totals');
      await expect(totals.locator('.is-sum dd')).toHaveText('265 kcal');
      await expect(totals).toContainText('Protein18 g');
      await expect(totals).toContainText('Carbohydrate20 g');
      await expect(totals).toContainText('Fat12 g');
      await expect(page.locator('#p-level')).toHaveAttribute('aria-label', 'Energy: 600 of 2,400 kilocalories counted, 265 more proposed and not counted yet');
      await expect(sheet.getByRole('button', {name: 'Working and cost', exact: true})).toBeVisible();
      await axe(page);
      await sheet.getByRole('button', {name: 'Add to today'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Added to today'})).toBeFocused();
      await expect(page.getByText('265 kcal now counts toward today.')).toBeVisible();
      expect(calls.meals).toHaveLength(1);
      expect(calls.meals[0].proposalId).toBe('p1');
      expect(calls.meals[0].items.map(i => [i.name, i.quantity, i.kcal])).toEqual([['Eggs, whole, cooked', 100, 155], ['Bread, whole-wheat, toasted', 40, 110]]);
      await expect(page.locator('.te-meal h3')).toHaveText('Eggs, whole, cooked, Bread, whole-wheat, toasted');
      await expect(page.locator('.te-meal')).toContainText('12:41, from a photo, checked by you.');
      await expect(page.locator('#s-day')).toBeVisible();
      await axe(page);
      await page.getByRole('button', {name: 'Done'}).click();
      await expect(page.locator('#s1-h')).toBeFocused();
    });

    test('typed: plain words go to the same check (R24); the meal time defaults to now', async ({page}) => {
      const calls = await setup(page, {now: '2026-12-22T09:30:00Z', answers: [{status: 201, body: proposal({source: 'typed', photo: null})}]});
      await openLog(page);
      await typeMeal(page, 'two eggs and toast');
      await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeFocused();
      expect(calls.proposals[0].type).toContain('application/json');
      expect(JSON.parse(calls.proposals[0].body.toString())).toEqual({text: 'two eggs and toast'});
      await expect(page.getByLabel('Meal time')).toHaveValue('2026-12-22T10:30');
      await expect(page.locator('.te-item')).toHaveCount(2);
      await axe(page);
    });

    test('check: edit a portion, add a food, remove a food; the meal time changed before confirming is sent (R25, R71)', async ({page}) => {
      const calls = await setup(page, {answers: [{status: 201, body: proposal()}, {status: 201, body: proposal({id: 'p2', source: 'typed', items: [MILK]})}]});
      await openLog(page);
      await pickPhoto(page);
      const sheet = page.getByRole('region', {name: 'AI proposal'});
      await expect(page.getByLabel('Meal time')).toHaveValue('2026-12-21T12:41');
      const eggs = sheet.getByLabel('Portion of Eggs, whole, cooked in grams');
      await eggs.fill('150');
      await expect(sheet.locator('#st-0')).toHaveText('Changed by you. The AI guessed 100 g');
      await expect(eggs).not.toHaveClass(/is-ai/);
      await expect(sheet.locator('#p-totals .is-sum dd')).toHaveText('343 kcal');
      await sheet.getByLabel('Add a food the AI missed').fill('a glass of milk');
      await sheet.getByRole('button', {name: 'Add', exact: true}).click();
      await expect(sheet.locator('.te-item')).toHaveCount(3);
      expect(JSON.parse(calls.proposals[1].body.toString())).toEqual({text: 'a glass of milk'});
      await expect(sheet.getByLabel('Portion of Milk, whole in millilitres')).toHaveValue('250');
      await expect(sheet.locator('#st-2')).toHaveText('Added by you');
      await sheet.getByRole('button', {name: 'Remove Bread, whole-wheat, toasted'}).click();
      await expect(sheet.locator('.te-item')).toHaveCount(2);
      await expect(sheet.locator('#p-totals .is-sum dd')).toHaveText('383 kcal');
      await page.getByLabel('Meal time').fill('2026-12-21T13:15');
      await axe(page);
      await sheet.getByRole('button', {name: 'Add to today'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Added to today'})).toBeVisible();
      const sent = calls.meals[0];
      expect(sent.proposalId).toBe('p1');
      expect(sent.eatenAt).toBe('2026-12-21T12:15:00.000Z');
      expect(sent.items.map(i => i.name)).toEqual(['Eggs, whole, cooked', 'Milk, whole']);
      expect(sent.items[0].quantity).toBe(150);
      expect(sent.items[0].kcal).toBe(232.5);
      expect(sent.items[0].macros.proteinG).toBe(18.9);
      expect(sent.items[0].micros[0].amount).toBe(1.8);
    });

    test('check: removing every food disables Add to today; Discard rejects the proposal (R25)', async ({page}) => {
      const calls = await setup(page);
      await openLog(page);
      await pickPhoto(page);
      const sheet = page.getByRole('region', {name: 'AI proposal'});
      await sheet.getByRole('button', {name: 'Remove Eggs, whole, cooked'}).click();
      await sheet.getByRole('button', {name: 'Remove Bread, whole-wheat, toasted'}).click();
      await expect(sheet.getByRole('button', {name: 'Add one food first'})).toBeDisabled();
      await sheet.getByRole('button', {name: 'Discard'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeFocused();
      expect(calls.rejects).toHaveLength(1);
      expect(calls.rejects[0]).toMatch(/\/api\/nutrition\/proposals\/p1\/reject$/);
      expect(calls.meals).toHaveLength(0);
      await expect(page.locator('#live')).toHaveText('Discarded. Nothing was counted.');
    });

    test('a proposal past both top ends shows as over, not failed, and can still be confirmed (R17, AE15)', async ({page}) => {
      const calls = await setup(page, {answers: [{status: 201, body: proposal({durationMs: 8000, tokens: 16000}), delay: 1200}]});
      await openLog(page);
      await pickPhoto(page);
      const sheet = page.getByRole('region', {name: 'AI proposal'});
      const cost = sheet.getByRole('button', {name: 'Working and cost: over its top end'});
      await expect(cost).toBeVisible();
      await cost.click();
      const dialog = page.getByRole('dialog', {name: 'Working and cost'});
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText('Time is over its top end by 3.0 s, and tokens are over their top end by 1,000.')).toBeVisible();
      await expect(dialog.locator('.te-band', {hasText: 'Tokens'})).toHaveClass(/te-band--over/);
      await expect(dialog.locator('.te-band', {hasText: 'Time'})).toHaveClass(/te-band--over/);
      await expect(dialog.getByText('1,000 over the top end')).toBeVisible();
      await expect(dialog.getByText('3.0 s over the top end')).toBeVisible();
      await axe(page);
      await dialog.getByRole('button', {name: 'Close'}).click();
      await expect(cost).toBeFocused();
      await sheet.getByRole('button', {name: 'Add to today'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Added to today'})).toBeVisible();
      expect(calls.meals).toHaveLength(1);
    });

    test('inside both top ends the cost says so', async ({page}) => {
      await setup(page);
      await openLog(page);
      await pickPhoto(page);
      await page.getByRole('button', {name: 'Working and cost', exact: true}).click();
      const dialog = page.getByRole('dialog', {name: 'Working and cost'});
      await expect(dialog.getByText('Inside both top ends.')).toBeVisible();
      await expect(dialog.getByText('6,000 of headroom')).toBeVisible();
      await expect(dialog.locator('.te-lines')).toContainText('ProviderClaude');
      await expect(dialog.locator('.te-band', {hasText: 'Time'})).toContainText('3.2 s');
    });

    test('a proposal past 60 seconds (504) says so, keeps the photo and tries again (R70)', async ({page}) => {
      const calls = await setup(page, {answers: [{status: 504, body: {}}, {status: 201, body: proposal()}]});
      await openLog(page);
      await pickPhoto(page);
      await expect(page.getByRole('heading', {level: 1, name: 'The AI took too long'})).toBeFocused();
      await expect(page.getByText('No answer within 60 seconds. Your photo is kept here. Try again, or type the meal instead.')).toBeVisible();
      await axe(page);
      await page.getByRole('button', {name: 'Try again'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeVisible();
      expect(calls.proposals).toHaveLength(2);
      expect(calls.proposals[1].body.toString('latin1')).toContain('name="photo"; filename="meal.jpg"');
      expect(multipartField(calls.proposals[1].body, 'takenAt')).toBe('2026-12-21T11:41:00.000Z');
    });

    test('a failed proposal says so and offers Type it instead (R70)', async ({page}) => {
      await setup(page, {answers: [{status: 500, body: {}}]});
      await openLog(page);
      await pickPhoto(page);
      await expect(page.getByRole('heading', {level: 1, name: 'The AI could not read it'})).toBeVisible();
      await page.getByRole('button', {name: 'Type it instead'}).click();
      await expect(page.getByLabel('What you ate')).toBeFocused();
      await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeVisible();
    });

    test('no food found says so and keeps the typed words for Type it instead (R70)', async ({page}) => {
      await setup(page, {answers: [{status: 201, body: proposal({source: 'typed', items: []})}]});
      await openLog(page);
      await typeMeal(page, 'a walk in the park');
      await expect(page.getByRole('heading', {level: 1, name: 'No food found'})).toBeVisible();
      await expect(page.getByText('The AI found no food in what you typed. What you typed is kept here.', {exact: false})).toBeVisible();
      await page.getByRole('button', {name: 'Type it instead'}).click();
      await expect(page.getByLabel('What you ate')).toHaveValue('a walk in the park');
    });

    test('no connection: the capture is kept with its time, listed after a reload, and resent (R78)', async ({page, context}) => {
      const calls = await setup(page, {now: '2026-12-22T09:30:00Z'});
      await openLog(page);
      await context.setOffline(true);
      await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
      await pickPhoto(page);
      await expect(page.getByRole('heading', {level: 2, name: 'No connection.'})).toBeVisible();
      await expect(page.locator('.s1-main').getByText(NO_CONNECTION)).toBeVisible();
      await expect(page.locator('#live')).toHaveText(NO_CONNECTION);
      const list = page.getByRole('region', {name: 'Not sent yet'});
      await expect(list.getByText('Meal photo')).toBeVisible();
      expect(calls.proposals).toHaveLength(0);
      await axe(page);
      await context.setOffline(false);
      await page.reload();
      await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
      await page.locator('.tab-log').filter({visible: true}).click();
      await expect(list.locator('.s1-row')).toHaveCount(1);
      await expect(list).toContainText('Made at 21 Dec, 12:41');
      await list.getByRole('button', {name: 'Send meal photo, made at 21 Dec, 12:41'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeVisible();
      expect(multipartField(calls.proposals[0].body, 'takenAt')).toBe('2026-12-21T11:41:00.000Z');
      await expect(page.getByLabel('Meal time')).toHaveValue('2026-12-21T12:41');
      await page.getByRole('button', {name: 'Discard'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeVisible();
      await expect(page.getByRole('region', {name: 'Not sent yet'})).toHaveCount(0);
    });

    test('service unreachable: the typed meal is kept; Discard removes it (R78)', async ({page}) => {
      await setup(page, {answers: [{abort: true}]});
      await openLog(page);
      await typeMeal(page, 'porridge with berries');
      await expect(page.locator('.s1-main').getByText(NO_CONNECTION)).toBeVisible();
      const list = page.getByRole('region', {name: 'Not sent yet'});
      await expect(list.getByText('“porridge with berries”')).toBeVisible();
      await page.reload();
      await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
      await page.locator('.tab-log').filter({visible: true}).click();
      await expect(list.locator('.s1-row')).toHaveCount(1);
      await list.getByRole('button', {name: /^Discard porridge with berries, made at/}).click();
      await expect(page.getByRole('region', {name: 'Not sent yet'})).toHaveCount(0);
      await expect(page.locator('#live')).toHaveText('Discarded.');
      expect(await page.evaluate(() => new Promise(ok => { const r = indexedDB.open('topend', 1); r.onsuccess = () => { const q = r.result.transaction('unsent').objectStore('unsent').count(); q.onsuccess = () => ok(q.result); }; }))).toBe(0);
    });

    test('without a day target the check still works, with no level', async ({page}) => {
      await setup(page, {day: false});
      await openLog(page);
      await pickPhoto(page);
      await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeVisible();
      await expect(page.locator('#p-level')).toHaveCount(0);
      await expect(page.getByRole('region', {name: 'AI proposal'})).not.toHaveClass(/te-sheet--dock/);
      await axe(page);
    });
  });
}

const box = locator => locator.evaluate(el => { const r = el.getBoundingClientRect(); return {top: r.top, bottom: r.bottom, height: r.height}; });
const food = (name, kcal, quantity = 100) => ({...EGGS, name, kcal, quantity});
const plus = page => page.locator('.tab-log').filter({visible: true}).click();
const tab = (page, name) => page.getByRole('button', {name, exact: true}).filter({visible: true}).click();

async function typedProposal(page, o = {}, items = [EGGS, TOAST], more = {}) {
  const calls = await setup(page, {answers: [{status: 201, body: proposal({source: 'typed', items, ...more})}], ...o});
  await openLog(page);
  await typeMeal(page, 'lunch');
  await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeFocused();
  return calls;
}

for (const width of [375, 1440]) {
  for (const [share, eaten] of [[0.05, 0], [0.25, 0], [0.6, 0], [0.02, 0.6], [0.05, 0.25]]) {
    test(`the level is as tall as its content at ${width}: ${share * 100} % proposed on ${eaten * 100} % eaten`, async ({page}) => {
      await page.setViewportSize({width, height: 800});
      const meals = eaten ? [{id: 'm0', source: 'typed', eatenAt: '2026-12-21T07:30:00Z', items: [food('Porridge', 2400 * eaten)], totals: {kcal: 2400 * eaten}}] : [];
      await typedProposal(page, {meals}, [food('Lunch', 2400 * share)]);
      const level = page.locator('#p-level'), line = await box(level.locator('.te-top')), figure = await box(level.locator('.te-fig'));
      const caption = await box(level.locator('.te-hero > span')), dock = await box(page.locator('.te-sheet--dock'));
      const sheet = width < 1200 ? dock : {top: Infinity};
      expect(figure.top - line.bottom).toBeGreaterThanOrEqual(8);
      expect(figure.top - line.bottom).toBeLessThanOrEqual(32);
      expect(caption.bottom).toBeLessThanOrEqual(sheet.top);
      const mist = await box(level.locator('.te-mist')), label = await box(level.locator('.te-mist em'));
      await expect(level.locator('.te-mist em')).toBeVisible();
      expect(label.bottom).toBeLessThanOrEqual(Math.min(mist.bottom, sheet.top));
      expect(label.top).toBeGreaterThanOrEqual(mist.top);
      expect((await box(level)).height).toBeLessThanOrEqual(480);
      if (eaten && width >= 1200) await expect(level.locator('.te-layer')).toHaveText(/^1 meal todayAlready counted/);
      if (eaten && width >= 1200) await expect(level.locator('.te-layer b')).toBeVisible();
      if (eaten && width < 1200) await expect(level.locator('.te-hero')).toContainText('kcal already counted today');
      await page.getByRole('button', {name: 'Add to today'}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Added to today'})).toBeFocused();
      const saved = page.locator('#s-day');
      expect((await box(saved.locator('.te-fig'))).top - (await box(saved.locator('.te-top'))).bottom).toBeLessThanOrEqual(32);
      expect((await box(saved)).height).toBeLessThanOrEqual(420);
    });
  }

  test(`nearly full and over the top end keep their height at ${width}`, async ({page}) => {
    await page.setViewportSize({width, height: 800});
    await typedProposal(page, {meals: []}, [food('Feast', 2280)]);
    const level = page.locator('#p-level');
    await expect(level).toHaveClass(/te-level--high/);
    expect((await box(level)).height).toBe(480);
    await page.getByLabel('Portion of Feast in grams').fill('120');
    await expect(level).toHaveClass(/te-level--over/);
    expect((await box(level)).height).toBe(480);
  });
}

test('a confirm whose answer was lost: the retry says the meal is already added, and + starts a new one', async ({page}) => {
  const answer = (nth, body, eaten) => {
    if (nth > 1) return 409;
    eaten.push({id: 'p1', proposalId: 'p1', source: 'typed', eatenAt: body.eatenAt, items: body.items, totals: {kcal: 265}});
    return 503;
  };
  await typedProposal(page, {answer});
  const add = page.getByRole('button', {name: 'Add to today'});
  await add.click();
  await expect(page.locator('#live')).toHaveText('Not added. TopEnd can’t reach its server. Try again.');
  await add.click();
  await expect(page.getByRole('heading', {level: 1, name: 'Added to today'})).toBeFocused();
  await expect(page.locator('#live')).toHaveText('This meal was already added to today. It counts once.');
  await expect(page.locator('#s-day')).toHaveAttribute('aria-label', 'Energy: 865 of 2,400 kilocalories counted');
  await tab(page, 'Today');
  await plus(page);
  await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeFocused();
});

for (const [status, title] of [[409, 'Already settled.'], [404, 'This proposal is gone.']]) {
  for (const button of ['Add to today', 'Discard']) {
    test(`${button} answered ${status} leaves the proposal and says "${title}"`, async ({page}) => {
      await typedProposal(page, {answer: () => status});
      await page.getByRole('button', {name: button}).click();
      await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeFocused();
      await expect(page.getByRole('heading', {level: 2, name: title})).toBeVisible();
      await expect(page.locator('#live')).toContainText(title);
      await expect(page.locator('#live')).not.toContainText('server');
      await axe(page);
      await tab(page, 'Today');
      await plus(page);
      await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeFocused();
      await expect(page.getByRole('heading', {level: 2, name: title})).toHaveCount(0);
    });
  }
}

test('a photo taken yesterday is checked against yesterday and the screens name that day', async ({page}) => {
  const calls = await setup(page, {now: '2026-12-22T09:30:00Z'});
  await openLog(page);
  await pickPhoto(page);
  await expect(page.getByLabel('Meal time')).toHaveValue('2026-12-21T12:41');
  await expect(page.locator('#p-level')).toHaveAttribute('aria-label', /^Energy: 600 of/);
  expect(calls.days).toEqual(['2026-12-22', '2026-12-21']);
  await page.getByLabel('Meal time').fill('2026-12-22T08:00');
  await expect(page.getByRole('button', {name: 'Add to today'})).toBeVisible();
  await expect(page.locator('#p-level')).toHaveAttribute('aria-label', /^Energy: 0 of/);
  await page.getByLabel('Meal time').fill('2026-12-21T12:41');
  await expect(page.locator('#p-level')).toHaveAttribute('aria-label', /^Energy: 600 of/);
  await page.getByRole('button', {name: 'Add to Mon 21 Dec'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Added to Mon 21 Dec'})).toBeFocused();
  await expect(page.getByText('265 kcal now counts toward Mon 21 Dec.')).toBeVisible();
  await expect(page.locator('#live')).toHaveText('Added to Mon 21 Dec.');
});

test('a portion of 0 or an empty one is not added, and says why', async ({page}) => {
  const calls = await typedProposal(page);
  const eggs = page.getByLabel('Portion of Eggs, whole, cooked in grams');
  for (const value of ['', '0']) {
    await eggs.fill(value);
    await expect(page.locator('#st-0')).toHaveText('Enter a portion above 0, or remove it.');
    await page.getByRole('button', {name: 'Add to today'}).click();
    await expect(eggs).toBeFocused();
    await expect(page.locator('#live')).toHaveText('Not saved. Eggs, whole, cooked: Enter a portion above 0, or remove it.');
  }
  expect(calls.meals).toHaveLength(0);
  await eggs.fill('200');
  await expect(page.locator('#p-totals .is-sum dd')).toHaveText('420 kcal');
  await page.getByRole('button', {name: 'Add to today'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Added to today'})).toBeVisible();
  expect(calls.meals[0].items[0].kcal).toBe(310);
});

for (const typeInstead of [false, true]) {
  test(`a photo that could not be read is never lost: ${typeInstead ? 'after Type it instead' : 'after leaving and +'} it is under "Not sent yet", after a reload too`, async ({page}) => {
    const calls = await setup(page, {answers: [{status: 500, body: {}}, {status: 201, body: proposal()}]});
    await openLog(page);
    await pickPhoto(page);
    await expect(page.getByRole('heading', {level: 1, name: 'The AI could not read it'})).toBeVisible();
    if (typeInstead) await page.getByRole('button', {name: 'Type it instead'}).click();
    else { await tab(page, 'Today'); await plus(page); }
    await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeVisible();
    const list = page.getByRole('region', {name: 'Not sent yet'});
    await expect(list.getByText('Meal photo')).toBeVisible();
    await page.reload();
    await plus(page);
    await list.getByRole('button', {name: /^Send meal photo/}).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeVisible();
    expect(calls.proposals[1].body.toString('latin1')).toContain('name="photo"; filename="meal.jpg"');
    await page.getByRole('button', {name: 'Discard'}).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeVisible();
    await expect(list).toHaveCount(0);
  });
}

test('a reconnect keeps an open proposal with its changes and the food being typed', async ({page, context}) => {
  await typedProposal(page);
  await page.getByLabel('Portion of Eggs, whole, cooked in grams').fill('150');
  await page.getByLabel('Add a food the AI missed').fill('a glass of');
  await context.setOffline(true);
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
  await context.setOffline(false);
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
  await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeVisible();
  await expect(page.getByLabel('Portion of Eggs, whole, cooked in grams')).toHaveValue('150');
  await expect(page.getByLabel('Add a food the AI missed')).toHaveValue('a glass of');
});

test('words typed and not sent stay in the field when the connection drops and returns and when the browser offers the install', async ({page, context}) => {
  await setup(page);
  await openLog(page);
  const field = page.getByLabel('What you ate');
  await field.fill('two eggs');
  await context.setOffline(true);
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
  await expect(field).toHaveValue('two eggs');
  await expect(field).toBeFocused();
  await field.fill('two eggs and toast');
  await context.setOffline(false);
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
  await expect(field).toHaveValue('two eggs and toast');
  await field.fill('two eggs, toast and milk');
  await page.locator('.s1-app').evaluate(el => { el.dataset.before = ''; window.dispatchEvent(new Event('beforeinstallprompt', {cancelable: true})); });
  await expect(page.locator('.s1-app[data-before]')).toHaveCount(0);
  await expect(field).toHaveValue('two eggs, toast and milk');
  await expect(field).toBeFocused();
});

test('a lost connection and a reconnect keep the focus on a button without an id: Send typed meal and Add (R89)', async ({page, context}) => {
  await setup(page);
  await openLog(page);
  const lose = async held => {
    await held.focus();
    for (const [offline, state] of [[true, 'offline'], [false, 'home']]) {
      await context.setOffline(offline);
      await expect(page.locator('.s1-app')).toHaveAttribute('data-state', state);
      await expect(held).toBeFocused();
    }
  };
  await lose(page.getByRole('button', {name: 'Send typed meal'}));
  await typeMeal(page, 'two eggs');
  await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeFocused();
  await lose(page.getByRole('button', {name: 'Add', exact: true}));
});

test('a capture kept without a connection clears the field only when it is the words in it', async ({page, context}) => {
  await setup(page);
  await openLog(page);
  const field = page.getByLabel('What you ate'), rows = page.getByRole('region', {name: 'Not sent yet'}).locator('.s1-row');
  await context.setOffline(true);
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
  await field.fill('two eggs');
  await pickPhoto(page);
  await expect(rows).toHaveCount(1);
  await expect(field).toHaveValue('two eggs');
  await page.getByRole('button', {name: 'Send typed meal'}).click();
  await expect(rows).toHaveCount(2);
  await expect(field).toHaveValue('');
});

test('meals erased while the day of a new proposal is still being read: Log a meal stays usable', async ({page}) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const calls = await setup(page, {answers: [{status: 201, body: proposal({source: 'typed'})}]});
  let release;
  calls.holdDay = new Promise(ok => { release = ok; });
  await openLog(page);
  await typeMeal(page, 'lunch');
  await expect.poll(() => calls.days.length).toBe(2);
  await page.evaluate(() => import('/js/log.js').then(log => log.forget()));
  const answered = page.waitForResponse(/nutrition\/days/);
  release();
  await answered;
  await tab(page, 'Today');
  await plus(page);
  await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeFocused();
  await expect(page.getByRole('button', {name: 'Take or choose a photo'})).toBeVisible();
  expect(errors).toEqual([]);
});

for (const [how, answer] of [['could not be read', {status: 500, body: {}}], ['had no connection', {abort: true}]]) {
  test(`with device storage off, a photo that ${how} waits under "Not sent yet" until it is sent or discarded`, async ({page}) => {
    await page.addInitScript(() => { indexedDB.open = () => { throw new Error('storage off'); }; });
    const calls = await setup(page, {answers: [answer, {status: 201, body: proposal()}]});
    await openLog(page);
    await pickPhoto(page);
    if (answer.status) await page.getByRole('button', {name: 'Type it instead'}).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeVisible();
    const list = page.getByRole('region', {name: 'Not sent yet'});
    await expect(list.getByText('Meal photo')).toBeVisible();
    await expect(list).toContainText('This device does not store it: send it before you close TopEnd.');
    await tab(page, 'Nutrition');
    await expect(list).toContainText('This device does not store it: send it before you close TopEnd.');
    await plus(page);
    await list.getByRole('button', {name: /^Send meal photo/}).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeVisible();
    expect(calls.proposals[1].body.toString('latin1')).toContain('name="photo"; filename="meal.jpg"');
    await page.getByRole('button', {name: 'Discard'}).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeVisible();
    await expect(list).toHaveCount(0);
  });
}

const FOODS = [EGGS, TOAST, {...MILK, name: 'Potatoes, boiled, cooked in skin, flesh, without salt'}];
const at = locator => locator.evaluate(el => { const r = el.getBoundingClientRect(); return {x: Math.round(r.x), y: Math.round(r.y), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width)}; });

test('no sideways overflow at any width; the columns of Log a meal and of the check stand side by side from 1200 px', async ({page}) => {
  await setup(page, {answers: [{status: 201, body: proposal({source: 'typed', items: FOODS})}]});
  await openLog(page);
  await expect(page.getByRole('region', {name: 'Today so far'})).toContainText('1,800 kcal of headroom');
  const walk = async (left, right) => {
    for (const width of [375, 900, 1199, 1200, 1440, 2046, 2550]) {
      await page.setViewportSize({width, height: 900});
      expect(await page.evaluate(() => { const m = document.querySelector('.s1-main'); return [document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth]; }), `at ${width}`).toEqual([0, 0]);
      const [a, b] = [await at(page.locator(left)), await at(page.locator(right))];
      if (width >= 1200) { expect(b.y).toBe(a.y); expect(b.x).toBeGreaterThan(a.right); } else { expect(b.y).toBeGreaterThan(a.y); expect(b.x).toBeLessThan(a.right); }
    }
  };
  await walk('.lg-grid > .te-stack', '.lg-side');
  await typeMeal(page, 'lunch');
  await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeFocused();
  await walk('.lg-energy', '.lg-sheet');
  await page.setViewportSize({width: 1440, height: 934});
  expect((await at(page.getByRole('button', {name: 'Add to today'}))).bottom).toBeLessThanOrEqual(934);
  expect(await page.locator('.s1-main').evaluate(el => el.scrollTop)).toBe(0);
});

for (const width of [375, 1440]) {
  test(`Working and cost at ${width}: the page behind is inert, the averages show, Escape and Close give the link its focus back (R17, R81)`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    const calls = await typedProposal(page);
    const link = page.locator('[data-act="lg-cost"]'), panel = page.getByRole('dialog', {name: 'Working and cost'}), app = page.locator('#app');
    for (const close of [() => page.keyboard.press('Escape'), () => panel.getByRole('button', {name: 'Close'}).click()]) {
      await link.click();
      await expect(app).toHaveJSProperty('inert', true);
      const off = panel.getByRole('region', {name: 'How far the AI was off'});
      await expect(off.locator('.te-off').first()).toHaveText('Photo meals95 kcal a meal4 meals, mostly too low');
      await expect(off.locator('.te-off').last()).toHaveText('Typed meals2 meals. Too few meals for an average');
      if (width >= 1200) {
        const column = (await at(page.locator('.lg-energy'))).x;
        await expect.poll(async () => { const p = await at(panel); return [p.x, p.width]; }).toEqual([column, 460]);
        await expect(page.locator('.lg-energy')).toHaveCSS('visibility', 'hidden');
        await expect(page.locator('[data-act="lg-save"]')).toHaveCSS('opacity', '0.5');
      } else {
        await expect.poll(async () => { const p = await at(panel); return [p.x, p.right, p.bottom]; }).toEqual([10, width - 10, 890]);
      }
      await axe(page);
      await close();
      await expect(panel).toHaveCount(0);
      await expect(app).toHaveJSProperty('inert', false);
      await expect(link).toBeFocused();
      await expect(page.locator('[data-act="lg-save"]')).toHaveCSS('opacity', '1');
    }
    expect(calls.ai).toBe(2);
  });
}

for (const [late, over, total] of [[1, '0.1', '5.1'], [30, '0.1', '5.1'], [70, '0.1', '5.1'], [150, '0.2', '5.2'], [340, '0.3', '5.3']]) {
  test(`a time ${late} ms over its top end reads ${over} s over and ${total} s in all, never 0.0`, async ({page}) => {
    await typedProposal(page, {}, [EGGS], {durationMs: 5000 + late});
    await page.getByRole('button', {name: 'Working and cost: over its top end'}).click();
    const panel = page.getByRole('dialog');
    await expect(panel).toContainText(`Time is over its top end by ${over} s.`);
    await expect(panel.locator('.te-band', {hasText: 'Time'})).toContainText(`${over} s over the top end`);
    await expect(panel.locator('.te-band', {hasText: 'Time'})).toContainText(`${total} s`);
  });
}

for (const [provider, shown] of [['anthropic', 'Anthropic'], ['openai', 'OpenAI']]) {
  test(`the provider ${provider} reads ${shown}, on the proposal and in Working and cost`, async ({page}) => {
    await typedProposal(page, {}, [EGGS], {provider});
    await expect(page.getByRole('region', {name: 'AI proposal'})).toContainText(`${shown} found 1 food.`);
    await page.locator('[data-act="lg-cost"]').click();
    await expect(page.getByRole('dialog').locator('.te-lines')).toContainText(`Provider${shown}`);
  });
}

test('averages that cannot load say so, and the cost still shows', async ({page}) => {
  await typedProposal(page);
  await page.route('**/api/nutrition/ai-error', route => route.abort('connectionrefused'));
  await page.locator('[data-act="lg-cost"]').click();
  await expect(page.getByRole('dialog')).toContainText('The averages could not load.');
  await expect(page.getByRole('dialog')).toContainText('Inside both top ends.');
});
