import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

test.use({serviceWorkers: 'block', timezoneId: 'UTC'});

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AI_COPIES = 'Copies already sent to the AI providers, Anthropic or OpenAI, are outside TopEnd’s reach.';
const COPIES = 'Copies already sent to the AI providers are outside TopEnd’s reach.';
const PROFILE = {id: 'p1', heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: 'UTC', author: 'sub-1', savedAt: '2026-12-20T08:00:00Z'};
const CURRENT = {id: 's0', effectiveFrom: '2026-12-20', dailyLivingFactor: 1.2, hard: {plannedActivityKcal: 600, proteinGPerKg: 2, fatGPerKg: 1}, easy: {plannedActivityKcal: 300, proteinGPerKg: 1.8, fatGPerKg: 0.9},
  rest: {plannedActivityKcal: 0, proteinGPerKg: 1.6, fatGPerKg: 0.8}, week: ['hard', 'easy', 'hard', 'easy', 'rest', 'hard', 'rest'], goalPhase: 'staySteady', phaseShares: {loseFat: -0.15, getStronger: 0.1, staySteady: 0}, fastingWindows: [], edited: [], author: 'sub-1', savedAt: '2026-12-20T08:00:00Z'};
const MEAL = {id: 'm1', proposalId: 'p1', source: 'typed', author: 'sub-1', eatenAt: '2026-12-22T08:00:00Z', version: 1, items: [{name: 'Oats', quantity: 100, unit: 'g', kcal: 380, macros: {proteinG: 13, carbs: {totalG: 60}, fat: {totalG: 7}}, micros: []}],
  totals: {kcal: 380, proteinG: 13, carbsG: 60, fatG: 7}, aiError: null, changedAt: null, deleted: false};
const DAYS = [{date: '2026-12-22', totals: MEAL.totals, meals: [MEAL]}];
const TARGETS = [{date: '2026-12-22', dayType: 'easy', fast: false, kcal: 2400, proteinG: 144, fatG: 80, carbsG: 276, weightKg: 80, weightDate: '2026-12-20'}];
const UNTIL = 'You can undo it until Tue 29 Dec at 12:30';
const ERASED = {meals: {meals: 1, mealVersions: 3, proposals: 2, photos: 1}, targets: {profile: 1, settings: 2}};
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});

async function openPrivacy(page, {days = []} = {}) {
  await page.clock.setFixedTime(new Date('2026-12-22T12:30:00Z'));
  const state = {profile: PROFILE, erases: [], waiting: [], exports: 0, eraseStatus: 200, exportStatus: 200, days, daysStatus: 200, holdDays: null, holdErase: null};
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => state.profile ? json(route, 200, state.profile) : json(route, 404, {}));
  await page.route('**/api/nutrition/settings', route => json(route, 200, {current: CURRENT, defaults: []}));
  await page.route('**/api/nutrition/settings/history', route => json(route, 200, [CURRENT]));
  await page.route('**/api/nutrition/targets?*', route => state.profile ? json(route, 200, TARGETS) : json(route, 404, {}));
  await page.route('**/api/nutrition/days?*', async route => {
    const {days, daysStatus} = state;
    await state.holdDays;
    return json(route, daysStatus, days);
  });
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, {photo: {count: 0}, typed: {count: 0}}));
  await page.route('**/api/nutrition/export', route => {
    state.exports++;
    return route.fulfill({status: state.exportStatus, contentType: 'application/zip', body: Buffer.from('PK-export')});
  });
  await page.route('**/api/nutrition/data/**', async route => {
    const url = new URL(route.request().url()), part = url.pathname.split('/').pop();
    state.erases.push(`${route.request().method()} ${part} ${url.searchParams.get('confirm')}`);
    await state.holdErase;
    if (part !== 'targets') state.days = [];
    if (state.eraseStatus !== 200) return json(route, state.eraseStatus, {});
    if (part !== 'meals') state.profile = null;
    state.waiting.push({id: `e${state.waiting.length + 1}`, part, erasedAt: '2026-12-22T12:30:00Z', deleteAt: '2026-12-29T12:30:00Z', state: 'waiting', added: {plans: [], bodyData: false, meals: 0}});
    const {id, erasedAt, deleteAt} = state.waiting.at(-1);
    return json(route, 200, {id, part, erasedAt, deleteAt, erased: part === 'all' ? {...ERASED.meals, ...ERASED.targets} : ERASED[part]});
  });
  await page.route('**/api/data/erases', route => json(route, 200, state.waiting));
  await page.goto('/');
  await page.getByRole('button', {name: 'More', exact: true}).filter({visible: true}).click();
  await page.getByRole('button', {name: /^Settings/}).click();
  await expect(page.getByRole('heading', {level: 2, name: 'Your data', exact: true})).toBeVisible();
  return state;
}

const sheet = page => page.getByRole('dialog');
const toast = (page, title) => page.locator('.te-toast', {hasText: title});

test('Export downloads one zip and says it is ready (R8)', async ({page}) => {
  await openPrivacy(page);
  const arrives = page.waitForEvent('download');
  await page.getByRole('button', {name: 'Export my data'}).click();
  const file = await arrives;
  expect(file.suggestedFilename()).toBe('topend-export-2026-12-22.zip');
  expect(fs.readFileSync(await file.path(), 'utf8')).toBe('PK-export');
  await expect(page.locator('#live')).toHaveText('Export ready. One zip with every record and photo, medication and care included.');
  await toast(page, 'Export ready').getByRole('button', {name: 'Close'}).click();
  await expect(page.locator('.te-toast')).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Export my data'})).toBeFocused();
});

test('an export that fails says so and downloads nothing', async ({page}) => {
  const state = await openPrivacy(page);
  state.exportStatus = 500;
  await page.getByRole('button', {name: 'Export my data'}).click();
  await expect(toast(page, 'No export')).toContainText('TopEnd could not build the file. Try again.');
});

test('Erase meals: names what goes, offers Export, needs two confirms, then shows what was erased, until when it can be undone and the AI providers sentence (R66, R9, R105)', async ({page}) => {
  const state = await openPrivacy(page);
  await expect(page.locator('#se-part')).toContainText(`You can undo an erase for seven days. Then the records are deleted for good, from the backups too. ${COPIES}`);
  await page.getByRole('button', {name: 'Erase my data'}).click();
  await expect(sheet(page)).toContainText('every meal with its earlier versions, every AI proposal and every meal photo.');
  await expect(sheet(page)).toContainText('Your targets, medication, care, sleep, training and plans stay.');
  const arrives = page.waitForEvent('download');
  await sheet(page).getByRole('button', {name: 'Export my data'}).click();
  await arrives;
  await expect(sheet(page).getByRole('status')).toContainText('Export ready.');
  await sheet(page).getByRole('button', {name: 'Erase meals'}).click();
  await expect(sheet(page).getByRole('heading', {name: 'Erase your meals?'})).toBeVisible();
  await expect(sheet(page)).toContainText(`${UNTIL}. Then the records are deleted for good, from the backups too.`);
  await expect(sheet(page)).toContainText(AI_COPIES);
  expect(state.erases).toEqual([]);
  await sheet(page).getByRole('button', {name: 'Erase meals'}).click();
  const done = toast(page, 'Meals erased');
  await expect(done).toContainText('Erased: 1 meal, 3 meal versions, 2 AI proposals and 1 photo.');
  await expect(done).toContainText(`${UNTIL}, in Settings under Your data.`);
  await expect(done).toContainText(AI_COPIES);
  await expect(page.locator('#live')).toContainText('Meals erased.');
  expect(state.erases).toEqual(['DELETE meals meals']);
  await expect(page.getByRole('heading', {level: 2, name: /^Your next 7 days/})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Erase my data'})).toBeFocused();
});

test('the part chosen changes what is named; Everything erases both, and Settings offers the set-up again', async ({page}) => {
  const state = await openPrivacy(page);
  await page.getByRole('button', {name: 'Erase my data'}).click();
  await sheet(page).getByRole('radio', {name: 'Targets'}).check();
  await expect(page.locator('#er-what')).toContainText('This erases your body data, every weigh-in and every settings version.');
  await expect(page.locator('#er-stay')).toContainText('Your meals, medication, care, sleep, training, goals, habits, dependency tracking and plans stay. TopEnd asks for your body data and your weight again before it opens, and syncs with Garmin only after that.');
  await sheet(page).getByRole('radio', {name: 'Everything'}).check();
  await expect(page.locator('#er-what')).toContainText('every meal, AI proposal and meal photo, your body data, weigh-ins and settings, every plan, routine and mark, every night and activity, every goal and habit, every week and day plan with your plan rules, and everything under Dependency tracking.');
  await sheet(page).getByRole('button', {name: 'Erase everything'}).click();
  await expect(sheet(page).getByRole('heading', {name: 'Erase all your data?'})).toBeVisible();
  await sheet(page).getByRole('button', {name: 'Erase everything'}).click();
  await expect(toast(page, 'Everything is erased')).toContainText('1 body data version and 2 settings versions');
  expect(state.erases).toEqual(['DELETE all all']);
  await expect(page.getByRole('heading', {name: 'No body data or targets.'})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Export my data'})).toBeVisible();
  await page.getByRole('button', {name: 'Set up'}).click();
  await expect(page.getByRole('form', {name: 'Set up TopEnd'})).toBeVisible();
});

test('Keep my data, Close and Escape erase nothing, at either confirm', async ({page}) => {
  const state = await openPrivacy(page);
  const erase = page.getByRole('button', {name: 'Erase my data'});
  await erase.click();
  await sheet(page).getByRole('button', {name: 'Keep my data'}).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(erase).toBeFocused();
  await erase.click();
  await sheet(page).getByRole('button', {name: 'Erase meals'}).click();
  await sheet(page).getByRole('button', {name: 'Close'}).click();
  await expect(sheet(page)).toHaveCount(0);
  await erase.click();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  expect(state.erases).toEqual([]);
});

for (const colorScheme of ['dark', 'light']) {
  for (const width of [375, 1440]) {
    test(`the privacy page at ${width}, ${colorScheme}: Garmin as a source, the key, what an AI provider gets for a meal and for a plan, only when asked, what it never gets, and no older sentence that says otherwise (R123, R101, R153, R164)`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
      await page.goto('/privacy.html');
      const main = page.getByRole('main');
      for (const text of [
        'Sleep and training come from Garmin, read with a key the owner makes in Garmin Connect.',
        'TopEnd keeps every night with its recovery measures, and every activity with its time, distance, energy, heart rate and training load.',
        'The key is in the encrypted database, and so in its encrypted backups.',
        'An AI provider writes it, TopEnd checks it against the rules on its own server, and it counts only once the owner confirms it.',
        'TopEnd uses Anthropic or OpenAI, whichever the owner has set.',
        'For a meal, the provider gets the photo and the text the owner enters.',
        'For a plan, and only when the owner asks for one, it gets the goals and habits with their results, weigh-ins, nights with their recovery measures, recorded activities, food totals and targets per day, day types, fasting windows, the plan rules and the confirmed plan. It gets no meal and no food name.',
        'Never sent are medication, supplements, care routines and their marks, dependency tracking, and any goal or habit that is measured by a medication, a supplement or a routine.',
        'The names, units and uses show on one screen of the app only.',
        'TopEnd is a single-owner service',
        'No data is sold. None is shared with third parties, apart from what an AI provider gets, as named below.',
        "in an encrypted database that is backed up daily. Encrypted copies of the backups lie in the owner's own Oracle storage.",
      ]) await expect(main).toContainText(text);
      for (const old of ['not sent to', 'is sent to an AI provider', 'sold or shared']) await expect(main).not.toContainText(old);
      const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
      expect(result.violations.map(v => v.id)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }
}

test('an erase that does not finish says so', async ({page}) => {
  const state = await openPrivacy(page);
  state.eraseStatus = 503;
  await page.getByRole('button', {name: 'Erase my data'}).click();
  await sheet(page).getByRole('button', {name: 'Erase meals'}).click();
  await sheet(page).getByRole('button', {name: 'Erase meals'}).click();
  await expect(toast(page, 'The erase did not finish')).toContainText('Nothing is erased. Erase again.');
});

const goTo = (page, name) => page.getByRole('button', {name, exact: true}).filter({visible: true}).press('Enter');
const oats = page => page.getByRole('heading', {level: 3, name: 'Oats'});
const held = () => { let release; const until = new Promise(ok => { release = ok; }); return {until, release}; };

async function openSettings(page) {
  await goTo(page, 'More');
  await page.getByRole('button', {name: /^Settings/}).click();
  await expect(page.getByRole('heading', {level: 2, name: 'Your data', exact: true})).toBeVisible();
}

// Nutrition holds a loaded week with one meal and a target, and Settings is open.
async function openWithLoadedWeek(page) {
  const state = await openPrivacy(page, {days: DAYS});
  await goTo(page, 'Nutrition');
  await expect(oats(page)).toBeVisible();
  await expect(page.locator('#n-day')).toBeVisible();
  await openSettings(page);
  return state;
}

async function erase(page, part, go) {
  await page.getByRole('button', {name: 'Erase my data'}).click();
  await sheet(page).getByRole('radio', {name: part}).check();
  await sheet(page).getByRole('button', {name: go}).click();
  await sheet(page).getByRole('button', {name: go}).click();
}

for (const [part, go, title, eraseStatus] of [['Meals', 'Erase meals', 'Meals erased', 200], ['Everything', 'Erase everything', 'Everything is erased', 200], ['Meals', 'Erase meals', 'The erase did not finish', 503]]) {
  test(`"${title}": Nutrition never shows an erased meal again, not on first paint and not when the reload fails`, async ({page}) => {
    const state = await openWithLoadedWeek(page);
    state.eraseStatus = eraseStatus;
    await erase(page, part, go);
    await toast(page, title).getByRole('button', {name: 'Close'}).click();
    const wait = held();
    state.holdDays = wait.until;
    state.daysStatus = 503;
    await goTo(page, 'Nutrition');
    await expect(page.getByText('Loading meals')).toBeAttached();
    await expect(oats(page)).toHaveCount(0);
    wait.release();
    await expect(page.getByRole('heading', {name: 'Meals could not load.'})).toBeVisible();
    await expect(oats(page)).toHaveCount(0);
  });
}

test('after the targets are erased Nutrition drops the target it showed and keeps the meals', async ({page}) => {
  const state = await openWithLoadedWeek(page);
  await erase(page, 'Targets', 'Erase targets');
  await toast(page, 'Targets erased').getByRole('button', {name: 'Close'}).click();
  const wait = held();
  state.holdDays = wait.until;
  await goTo(page, 'Nutrition');
  await expect(page.getByText('Loading meals')).toBeAttached();
  await expect(page.locator('#n-day')).toHaveCount(0);
  wait.release();
  await expect(page.getByText('No target for this day yet.')).toBeVisible();
  await expect(oats(page)).toBeVisible();
});

test('an erase that finishes while Nutrition is on screen takes the meal off it', async ({page}) => {
  const state = await openWithLoadedWeek(page);
  const wait = held();
  state.holdErase = wait.until;
  await erase(page, 'Meals', 'Erase meals');
  await goTo(page, 'Nutrition');
  await expect(oats(page)).toBeVisible();
  wait.release();
  await expect(toast(page, 'Meals erased')).toBeVisible();
  await expect(oats(page)).toHaveCount(0);
  await expect(page.getByText('No meals yet. Tap + to log one.')).toBeVisible();
});

test('a week read before the erase and answered after it is not shown', async ({page}) => {
  const state = await openWithLoadedWeek(page);
  const wait = held();
  state.holdDays = wait.until;
  const asked = page.waitForRequest('**/api/nutrition/days?*');
  await goTo(page, 'Nutrition');
  await asked;
  await openSettings(page);
  await erase(page, 'Meals', 'Erase meals');
  await toast(page, 'Meals erased').getByRole('button', {name: 'Close'}).click();
  await goTo(page, 'Nutrition');
  wait.release();
  await expect(page.getByText('No meals yet. Tap + to log one.')).toBeVisible();
  await expect(oats(page)).toHaveCount(0);
});

for (const [part, go, title] of [['Meals', 'Erase meals', 'Meals erased'], ['Targets', 'Erase targets', 'Targets erased']]) {
  test(`"${title}": an open proposal ${part === 'Meals' ? 'goes with the meals' : 'stays'}`, async ({page}) => {
    await openPrivacy(page);
    await page.route('**/api/nutrition/proposals', route => json(route, 201, {id: 'p1', source: 'typed', provider: 'Claude', durationMs: 3000, tokens: 8000, items: MEAL.items, status: 'unconfirmed', createdAt: MEAL.eatenAt}));
    const plus = page.locator('.tab-log').filter({visible: true});
    await plus.click();
    await page.getByLabel('What you ate').fill('oats');
    await page.getByRole('button', {name: 'Send typed meal'}).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Check the proposal'})).toBeVisible();
    await openSettings(page);
    await erase(page, part, go);
    await toast(page, title).getByRole('button', {name: 'Close'}).click();
    await plus.click();
    await expect(page.getByRole('heading', {level: 1, name: part === 'Meals' ? 'Log a meal' : 'Check the proposal'})).toBeVisible();
  });
}

test('the job toast has the kit’s frost and rim (D8)', async ({page}) => {
  const state = await openPrivacy(page);
  state.exportStatus = 500;
  await page.getByRole('button', {name: 'Export my data'}).click();
  const el = toast(page, 'No export');
  await expect(el).toHaveCSS('backdrop-filter', 'blur(18px) saturate(1.5)');
  await expect(el).toHaveCSS('box-shadow', /^rgba\(255, 255, 255, 0\.\d+\) 0px 0px 0px 1px inset$/);
});

for (const colorScheme of ['dark', 'light']) {
  for (const width of [375, 1440]) {
    test(`WCAG 2.2 AA, ${colorScheme} palette at ${width}: Privacy, both confirms and the result; 44 px targets (R63)`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
      await openPrivacy(page);
      const clean = async () => {
        const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
        expect(result.violations.map(v => `${v.id}: ${v.nodes.map(x => x.target.join(' ')).join(', ')}`)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      };
      await page.locator('#pd-h').scrollIntoViewIfNeeded();
      await clean();
      await page.getByRole('button', {name: 'Erase my data'}).click();
      for (const control of await sheet(page).locator('button, .ca-seg label').all()) {
        const box = await control.boundingBox();
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      }
      await clean();
      await sheet(page).getByRole('button', {name: 'Erase meals'}).click();
      await clean();
      await sheet(page).getByRole('button', {name: 'Erase meals'}).click();
      await expect(toast(page, 'Meals erased')).toBeVisible();
      await clean();
    });
  }
}

test.describe('deployment/topend-erase.sh', () => {
  const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../deployment/topend-erase.sh');
  const OLD = ['topend-20261220T033000Z.archive.gz', 'topend-20261221T033000Z.archive.gz', 'topend-20261222T033000Z.archive.gz.part'];
  const PART = 'echo half';
  const IMAGE = 'docker.io/percona/percona-server-mongodb:8.0.40-17';
  const which = name => spawnSync('sh', ['-c', `command -v ${name}`], {encoding: 'utf8'}).stdout.trim();
  test.describe.configure({timeout: 90_000});
  let dir;

  // The host's gpg where there is one, else the one in the image production runs.
  const gpg = () => which('gpg') ? `exec ${which('gpg')} "$@"`
    : `exec ${which('docker') || 'docker'} run --rm -i --user 0:0 -v "${dir}:${dir}" --entrypoint gpg ${IMAGE} "$@"`;

  // A fake mongodump on PATH writes the archive to its output, and a marker that arrives meanwhile.
  function prepare(dump) {
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'topend-erase-')));
    for (const sub of ['bin', 'backups', 'erase', 'keys', 'status']) fs.mkdirSync(path.join(dir, sub));
    for (const name of OLD) fs.writeFileSync(path.join(dir, 'backups', name), 'old');
    fs.writeFileSync(path.join(dir, 'erase/first.marker'), '');
    fs.writeFileSync(path.join(dir, 'bin/mongodump'), `#!/bin/sh\n: > "$MARKERS_DIR/../dumped"\n${dump}\n`, {mode: 0o755});
    fs.writeFileSync(path.join(dir, 'bin/gpg'), `#!/bin/sh\n${gpg()}\n`, {mode: 0o755});
    fs.writeFileSync(path.join(dir, 'keys/data-key'), 'invented-key\n', {mode: 0o600});
    return {...process.env, PATH: `${dir}/bin:${process.env.PATH}`, TMPDIR: dir, BACKUPS_DIR: `${dir}/backups`, MARKERS_DIR: `${dir}/erase`, KEYS_DIR: `${dir}/keys`, STATUS_DIR: `${dir}/status`,
      BACKUPS_READABLE_DIR: `${dir}/backups-readable`, MONGO_READABLE_DIR: `${dir}/mongo-readable`, MONGO_ENCRYPTED_DIR: `${dir}/mongo-encrypted`, TOPEND_DB_PASSWORD: 'invented'};
  }
  const run = dump => spawnSync('sh', [script], {encoding: 'utf8', env: prepare(dump)});
  const list = sub => fs.readdirSync(path.join(dir, sub)).filter(name => name !== 'backup.log').sort();
  test.afterEach(() => fs.rmSync(dir, {recursive: true, force: true}));

  test('keeps only the new, encrypted dump and names only the markers it answered, for the copy to clear', () => {
    const done = run('echo a fresh dump; : > "$MARKERS_DIR/second.marker"');
    expect(done.status, done.stderr).toBe(0);
    expect(list('backups')).toHaveLength(1);
    expect(OLD).not.toContain(list('backups')[0]);
    expect(list('backups')[0]).toMatch(/^topend-\d{8}T\d{6}Z\.archive\.gz\.gpg$/);
    const archive = path.join(dir, 'backups', list('backups')[0]);
    expect(fs.readFileSync(archive, 'latin1')).not.toContain('a fresh dump');
    const opened = spawnSync(path.join(dir, 'bin/gpg'), ['--batch', '--quiet', '--homedir', dir, '--pinentry-mode', 'loopback', '--passphrase-file', `${dir}/keys/data-key`, '--decrypt', archive], {encoding: 'utf8'});
    expect(opened.stdout, opened.stderr).toBe('a fresh dump\n');
    expect(list('erase')).toEqual(['first.marker', 'second.marker']);
    expect(fs.readFileSync(path.join(dir, 'status/erase-answered'), 'utf8')).toBe('first.marker\n');
    expect(done.stdout + done.stderr).not.toContain('invented');
  });

  for (const [what, dump] of [['fails', 'exit 1'], ['fails half-way', `${PART}; exit 1`], ['is killed half-way', `${PART}; kill -9 $$`], ['writes nothing', 'exit 0']]) {
    test(`a dump that ${what} deletes no archive, leaves no file of its own and keeps the marker`, () => {
      expect(run(dump).status).not.toBe(0);
      expect(fs.existsSync(path.join(dir, 'dumped'))).toBe(true);
      expect(list('backups')).toEqual(OLD);
      expect(list('erase')).toEqual(['first.marker']);
      expect(list('status')).toEqual([]);
    });
  }

  test('a stopped run stops its dump and removes the half-written file at once', async () => {
    const child = spawn('sh', [script], {env: prepare(`${PART}; echo $$ > "$MARKERS_DIR/../pid"; exec sleep 30`), stdio: 'ignore'});
    const ended = new Promise(ok => child.on('exit', ok));
    await expect.poll(() => fs.existsSync(path.join(dir, 'pid')) ? fs.readFileSync(path.join(dir, 'pid'), 'utf8') : '').toMatch(/\d+\n/);
    await expect.poll(() => list('backups')).toHaveLength(OLD.length + 1);
    child.kill('SIGTERM');
    expect(await ended).toBe(143);
    expect(list('backups')).toEqual(OLD);
    expect(list('erase')).toEqual(['first.marker']);
    const dump = Number(fs.readFileSync(path.join(dir, 'pid'), 'utf8'));
    await expect.poll(() => { try { process.kill(dump, 0); return 'running'; } catch { return 'gone'; } }).toBe('gone');
  });

  test('the service holds a minute after a failed try, whichever unit starts the next one', () => {
    const unit = fs.readFileSync(path.join(path.dirname(script), 'topend-erase.service'), 'utf8');
    const [, command] = /^ExecStopPost=\/bin\/sh -c '([^']+)'$/m.exec(unit);
    prepare('exit 1');
    fs.writeFileSync(path.join(dir, 'bin/sleep'), '#!/bin/sh\necho "$1"\n', {mode: 0o755});
    const waits = result => spawnSync('sh', ['-c', command.replaceAll('$$', '$')], {encoding: 'utf8', env: {PATH: `${dir}/bin:${process.env.PATH}`, SERVICE_RESULT: result}}).stdout.trim();
    for (const result of ['exit-code', 'signal', 'timeout', 'oom-kill']) expect(waits(result), result).toBe('60');
    expect(waits('success')).toBe('');
    expect(Number(/^TimeoutStopSec=(\d+)$/m.exec(unit)[1])).toBeGreaterThan(60);
  });
});
