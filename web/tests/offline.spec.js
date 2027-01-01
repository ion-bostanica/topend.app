import fs from 'node:fs';
import {test, expect} from '@playwright/test';

test.use({serviceWorkers: 'allow'});

const OWNER = 'owner@example.com';
const OFFLINE = 'No connection. Nothing is sent until you’re back online.';
const NETWORK_ONLY = ['/api/me', '/oauth2/authorization/google', '/login/oauth2/code/google', '/logout'];

async function mockMe(context, status = 200) {
  await context.route('**/api/me', route => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(status === 200 ? {email: OWNER} : {})}));
}

async function visitOnce(page, context) {
  await mockMe(context);
  await page.goto('/');
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).some(k => k.startsWith('topend-')))).toBe(true);
}

test('no connection (AE14): after one online visit, the installed app opens offline with its shell and says so', async ({page, context}) => {
  await visitOnce(page, context);
  await context.setOffline(true);
  await page.reload();
  const app = page.locator('.s1-app');
  await expect(app).toHaveAttribute('data-state', 'offline');
  await expect(page.locator('.s1-off')).toHaveText(OFFLINE);
  await expect(page.locator('#live')).toHaveText(OFFLINE);
  await expect(page.getByRole('heading', {level: 1, name: 'Today'})).toBeVisible();
  await expect(page.locator('.s1-skel')).toHaveCount(0);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(page.locator('.s1-in')).toHaveCount(0);
  await expect(page.locator('.s1-who').filter({visible: true})).toHaveAccessibleName(`Account, signed in as ${OWNER}`);

  await context.setOffline(false);
  await expect(app).toHaveAttribute('data-state', 'home');
  await expect(page.locator('.s1-off')).toHaveCount(0);
});

test('opened without a connection a weight is kept and listed on Today, and sent once from there when the connection is back (R150, R159)', async ({page, context}) => {
  await visitOnce(page, context);
  const sent = [];
  await context.route('**/api/nutrition/profile', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({zone: 'Europe/Berlin'})}));
  await context.route('**/api/nutrition/weigh-ins', route => {
    if (route.request().method() === 'GET') return route.fulfill({status: 200, contentType: 'application/json', body: '[]'});
    sent.push(route.request().postDataJSON());
    return route.fulfill({status: 201, contentType: 'application/json', body: JSON.stringify({id: sent.at(-1).id, changed: []})});
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
  for (const kg of ['80', '79,6']) {
    await page.getByRole('button', {name: 'Log weight', exact: true}).click();
    await page.getByLabel('Weight in kg').fill(kg);
    await page.getByRole('button', {name: 'Save', exact: true}).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await page.reload();
  const rows = page.getByRole('region', {name: 'Not sent yet'}).locator('.s1-row');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Weight, 79.6 kg, today');
  await expect(rows).toContainText(/Made at \d\d:\d\d/);
  await expect(rows.getByRole('button', {name: /^Send/})).toBeDisabled();
  await context.setOffline(false);
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
  await page.getByRole('button', {name: 'Send Weight, 79.6 kg, today'}).click();
  await expect(rows).toHaveCount(0);
  expect(sent.map(s => s.kg)).toEqual([79.6]);
});

test('opened without a connection the habits ticked by hand come from the list kept on this device, and a tick is kept (R150, R159)', async ({page, context}) => {
  const now = new Date(), today = now.toISOString().slice(0, 10), monday = new Date(Date.parse(today) - (now.getUTCDay() + 6) % 7 * 86400000).toISOString().slice(0, 10);
  await context.route('**/api/nutrition/profile', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({zone: 'UTC'})}));
  await context.route('**/api/habits/today', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({today, zone: 'UTC', habits: [
    {id: 'phone', text: 'Phone out of the bedroom', measure: 'tick', kind: null, how: null, plan: null, planName: null, way: 'days', op: null, amount: null, days: 7, reason: null, week: {from: monday, state: 'run', count: 0, want: 7, left: 7, unknown: 0, days: Array(7).fill('open')}, tick: null},
  ]})}));
  await visitOnce(page, context);
  await expect.poll(() => page.evaluate(() => import('/js/pending.js').then(p => p.readList('habits')).then(l => l?.date))).toBe(today);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
  const done = page.getByRole('button', {name: 'Done today: Phone out of the bedroom'});
  await expect(done).toHaveAttribute('aria-pressed', 'false');
  await done.click();
  await expect(done).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', {name: 'Not sent yet'})).toContainText('Phone out of the bedroom, today: done');
});

test('opened without a connection a private entry is kept from the places on this device, and named by nothing (R149, R150, R159, AE18)', async ({page, context}) => {
  await context.route('**/api/nutrition/profile', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({zone: 'UTC'})}));
  await context.route('**/api/dependency/places', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify([{id: 't1', place: 1, takesAmount: false}])}));
  await visitOnce(page, context);
  await expect.poll(() => page.evaluate(() => import('/js/pending.js').then(p => p.readList('places')).then(l => l?.list))).toEqual([{id: 't1', place: 1, takesAmount: false}]);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
  await page.getByRole('button', {name: 'Private entry', exact: true}).click();
  await page.getByRole('button', {name: 'Save', exact: true}).click();
  const rows = page.getByRole('region', {name: 'Not sent yet'}).locator('.s1-row');
  await expect(rows).toHaveCount(1);
  await expect(rows.locator('strong')).toHaveText('Private entry');
  await expect(rows.getByRole('button', {name: /^Send/})).toBeDisabled();
});

test('the service worker serves the shell files and navigations to / from its cache', async ({page, context}) => {
  await visitOnce(page, context);
  const fromWorker = {};
  page.on('response', r => { fromWorker[new URL(r.url()).pathname] = r.fromServiceWorker(); });
  await page.reload();
  await expect(page.locator('.s1-app')).toBeVisible();
  for (const path of ['/', '/css/kit.css', '/js/app.js', '/js/shell.js', '/js/today.js', '/js/weigh.js', '/js/sleep.js', '/js/week.js', '/js/plans.js', '/js/plan-form.js', '/js/day-plan.js', '/js/care.js', '/js/track-form.js', '/js/settings.js', '/js/garmin.js']) expect(fromWorker[path], path).toBe(true);
  expect(fromWorker['/api/me']).not.toBe(true);
});

test('the service worker never answers /api, /oauth2, /login or /logout from its cache', async ({page, context}) => {
  await visitOnce(page, context);
  await context.route(/\/(oauth2|login|logout)(\/|$)/, route => route.fulfill({status: 204}));
  await page.reload();
  await expect(page.locator('.s1-app')).toBeVisible();
  const seen = await page.evaluate(async paths => {
    const out = {};
    for (const p of paths) {
      const r = await fetch(p, {method: p === '/logout' ? 'POST' : 'GET', credentials: 'same-origin'});
      out[p] = r.status;
    }
    const cached = [];
    for (const k of await caches.keys()) for (const req of await (await caches.open(k)).keys()) cached.push(new URL(req.url).pathname);
    return {out, cached};
  }, NETWORK_ONLY);
  for (const p of NETWORK_ONLY) expect(seen.cached).not.toContain(p);
  expect(seen.cached.some(p => /^\/(api|oauth2|login|logout)/.test(p))).toBe(false);
  await context.unrouteAll();
  await context.setOffline(true);
  const offline = await page.evaluate(async paths => {
    const out = {};
    for (const p of paths) {
      try { await fetch(p, {method: p === '/logout' ? 'POST' : 'GET'}); out[p] = 'answered'; } catch { out[p] = 'network error'; }
    }
    return out;
  }, NETWORK_ONLY);
  for (const p of NETWORK_ONLY) expect(offline[p], p).toBe('network error');
});

test('nothing of a plan is kept by the service worker, and without a connection Today and Body say that plans need one (R187)', async ({page, context}) => {
  const answer = body => route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)});
  await context.route('**/api/nutrition/profile', answer({zone: 'Europe/Berlin'}));
  await context.route('**/api/planning', answer(JSON.parse(fs.readFileSync(new URL('./fixtures/plans.json', import.meta.url), 'utf8')).week));
  await context.route('**/api/planning/rules', answer({rules: []}));
  await visitOnce(page, context);
  const body = page.getByRole('button', {name: 'Body', exact: true}).filter({visible: true}), week = page.locator('#sl-part .pl-sec');
  await body.click();
  await expect(week).toContainText('Intervals');
  const kept = await page.evaluate(async () => {
    const all = [];
    for (const key of await caches.keys()) { const cache = await caches.open(key); for (const r of await cache.keys()) all.push(r.url, /\.(js|css|webmanifest)$|\/$/.test(r.url) ? await (await cache.match(r)).text() : ''); }
    return all.join('\n');
  });
  expect(kept).not.toMatch(/\/api\/planning$/m);
  expect(kept).not.toContain('Short fast parts bring the 10 km time down.');
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
  await expect(page.locator('#td-part .pl-today')).toHaveText('Today’s trainingPlans need a connection. Nothing of a plan is kept on this device.');
  await body.click();
  await expect(week).toHaveText('Week planPlans need a connection. Nothing of a plan is kept on this device.');
});

test('the service worker cache is named for the build', async ({page, context}) => {
  await visitOnce(page, context);
  const keys = await page.evaluate(() => caches.keys());
  expect(keys).toHaveLength(1);
  expect(keys[0]).toMatch(/^topend-\S+$/);
});

test('opened without a connection Goals comes from the kept app, says when it shows, and lists and takes a weight (R150, R156)', async ({page, context}) => {
  await visitOnce(page, context);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'offline');
  await page.getByRole('button', {name: 'Goals', exact: true}).filter({visible: true}).click();
  const part = page.locator('#go-part');
  await expect(part).toContainText('Your goals and habits show when you’re back online. You can still log your weight.');
  await part.getByRole('button', {name: 'Log weight'}).click();
  await page.getByLabel('Weight in kg').fill('79,6');
  await page.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(part.getByRole('region', {name: 'Not sent yet'})).toContainText('Weight, 79.6 kg, today');
  await expect(part.getByRole('button', {name: /^Send/})).toBeDisabled();
});
