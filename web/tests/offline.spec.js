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

test('the service worker serves the shell files and navigations to / from its cache', async ({page, context}) => {
  await visitOnce(page, context);
  const fromWorker = {};
  page.on('response', r => { fromWorker[new URL(r.url()).pathname] = r.fromServiceWorker(); });
  await page.reload();
  await expect(page.locator('.s1-app')).toBeVisible();
  for (const path of ['/', '/css/kit.css', '/js/app.js', '/js/shell.js', '/js/today.js', '/js/sleep.js', '/js/care.js', '/js/settings.js', '/js/garmin.js']) expect(fromWorker[path], path).toBe(true);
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

test('the service worker cache is named for the build', async ({page, context}) => {
  await visitOnce(page, context);
  const keys = await page.evaluate(() => caches.keys());
  expect(keys).toHaveLength(1);
  expect(keys[0]).toMatch(/^topend-\S+$/);
});
