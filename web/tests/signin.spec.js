import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const OWNER = 'owner@example.com';
const STRANGER = 'sam.reader@example.com';
const LONGEST = 'alexandra.konstantinopoulou.training@example-mail.co.uk';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const STATES = ['out', 'signing', 'refused', 'unavailable', 'ended'];

const pause = ms => new Promise(r => setTimeout(r, ms));

async function mockMe(page, status, delay = 0) {
  await page.route('**/api/me', async route => {
    if (delay < 0) return;
    if (delay) await pause(delay);
    await route.fulfill({status, contentType: 'application/json', body: JSON.stringify(status === 200 ? {email: OWNER} : {})}).catch(() => {});
  });
}

async function mockGoogle(page, delay = 0) {
  await page.route('https://accounts.google.com/**', async route => {
    if (delay) await pause(delay);
    await route.fulfill({status: 200, body: ''}).catch(() => {});
  });
  await page.route('**/oauth2/authorization/google**', route => route.fulfill({status: 200, contentType: 'text/html', body: '<!doctype html><title>Google</title>'}));
}

const setFlag = page => page.addInitScript(() => localStorage.setItem('topend.signedIn', '1'));

async function refusedCookie(context, baseURL, email) {
  await context.addCookies([{name: 'te_refused', value: encodeURIComponent(email), url: baseURL}]);
}

const screen = (page, state) => page.locator(`.s1-in[data-state="${state}"]`);

async function openState(page, context, baseURL, state, email = STRANGER) {
  if (state === 'signing') { await mockMe(page, 401, -1); await page.goto('/'); }
  if (state === 'out') { await mockMe(page, 401); await page.goto('/'); }
  if (state === 'ended') { await setFlag(page); await mockMe(page, 401); await page.goto('/'); }
  if (state === 'unavailable') { await mockMe(page, 401); await page.goto('/?signin=unavailable'); }
  if (state === 'refused') { await mockMe(page, 401); await refusedCookie(context, baseURL, email); await page.goto('/?signin=refused'); }
  await expect(screen(page, state)).toBeVisible();
}

test('start-up: while /api/me has not answered, the live region says "Signing you in…" and no shell skeleton shows', async ({page}) => {
  await mockMe(page, 200, 3000);
  await page.goto('/');
  await expect(page.locator('#live')).toHaveText('Signing you in…');
  await expect(screen(page, 'signing')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Signing you in…'})).toBeDisabled();
  await expect(page.locator('.s1-skel')).toHaveCount(0);
});

test('signed out: wordmark, day ring, purpose line, Google button and small print', async ({page}) => {
  await mockMe(page, 401);
  await page.goto('/');
  const s = screen(page, 'out');
  await expect(s).toBeVisible();
  await expect(s.getByRole('heading', {level: 1, name: 'TopEnd'})).toBeVisible();
  await expect(s.locator('.s1-ring')).toBeVisible();
  await expect(s.getByText('Your routine, on one timeline.')).toBeVisible();
  await expect(s.getByRole('button', {name: 'Continue with Google'})).toBeEnabled();
  await expect(s.getByText('Private app. Only the owner’s Google account can sign in.')).toBeVisible();
  await expect(page.locator('#live')).toHaveText('Signed out.');
});

test('signing in: the button shows busy, then the browser heads to Google sign-in', async ({page}) => {
  await mockMe(page, 401);
  await mockGoogle(page, 800);
  await page.goto('/');
  await page.getByRole('button', {name: 'Continue with Google'}).click();
  const busy = page.getByRole('button', {name: 'Signing you in…'});
  await expect(busy).toBeDisabled();
  await expect(busy).toHaveAttribute('aria-busy', 'true');
  await page.waitForURL(url => url.pathname === '/oauth2/authorization/google' && !url.search);
});

test('refused: heading, the email, both buttons; the cookie is gone afterwards', async ({page, context, baseURL}) => {
  await openState(page, context, baseURL, 'refused');
  const s = screen(page, 'refused');
  await expect(s.getByRole('heading', {level: 1, name: 'This TopEnd belongs to someone else'})).toBeVisible();
  await expect(s.locator('.s1-mail')).toHaveText(STRANGER);
  await expect(s.getByText('Nothing was saved for this account.', {exact: false})).toBeVisible();
  await expect(s.getByRole('button', {name: 'Use another account'})).toBeVisible();
  await expect(s.getByRole('button', {name: 'Sign out'})).toBeVisible();
  expect((await context.cookies()).find(c => c.name === 'te_refused')).toBeUndefined();
});

test('refused: the email is written as text, never as markup', async ({page, context, baseURL}) => {
  await openState(page, context, baseURL, 'refused', '<img src=x onerror=alert(1)>@example.com');
  await expect(page.locator('.s1-mail img')).toHaveCount(0);
  await expect(page.locator('.s1-mail')).toHaveText('<img src=x onerror=alert(1)>@example.com');
});

test('refused: the longest sample email wraps inside the screen at 375', async ({page, context, baseURL}) => {
  await page.setViewportSize({width: 375, height: 812});
  await openState(page, context, baseURL, 'refused', LONGEST);
  const box = await page.locator('.s1-mail').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375 - 20 + 0.5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('refused, "Use another account": goes to Google with the account chooser', async ({page, context, baseURL}) => {
  await mockGoogle(page);
  await openState(page, context, baseURL, 'refused');
  await page.getByRole('button', {name: 'Use another account'}).click();
  await page.waitForURL(url => url.pathname === '/oauth2/authorization/google' && url.searchParams.get('prompt') === 'select_account');
});

test('refused, "Sign out": no server call, cookie gone, address cleaned, signed-out state', async ({page, context, baseURL}) => {
  await openState(page, context, baseURL, 'refused');
  const calls = [];
  page.on('request', r => { if (!r.url().endsWith('/favicon.ico')) calls.push(r.url()); });
  await page.getByRole('button', {name: 'Sign out'}).click();
  await expect(screen(page, 'out')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeVisible();
  expect(new URL(page.url()).searchParams.has('signin')).toBe(false);
  expect((await context.cookies()).find(c => c.name === 'te_refused')).toBeUndefined();
  expect(calls).toEqual([]);
});

test('sign-in unavailable: from the address', async ({page, context, baseURL}) => {
  await openState(page, context, baseURL, 'unavailable');
  const s = screen(page, 'unavailable');
  await expect(s.getByRole('heading', {level: 1, name: 'Sign-in is unavailable right now'})).toBeVisible();
  await expect(s.getByText('TopEnd can’t reach Google sign-in. Check your connection and try again.')).toBeVisible();
  await expect(s.getByRole('button', {name: 'Try again'})).toBeVisible();
});

test('sign-in unavailable: offline when "Continue with Google" is tapped; "Try again" retries', async ({page, context}) => {
  await mockMe(page, 401);
  await mockGoogle(page);
  await page.goto('/');
  await expect(screen(page, 'out')).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('button', {name: 'Continue with Google'}).click();
  await expect(screen(page, 'unavailable')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Try again'})).toBeVisible();
  await context.setOffline(false);
  await page.getByRole('button', {name: 'Try again'}).click();
  await page.waitForURL(url => url.pathname === '/oauth2/authorization/google');
});

test('sign-in unavailable: Google cannot be reached', async ({page}) => {
  await mockMe(page, 401);
  await page.route('https://accounts.google.com/**', route => route.abort('internetdisconnected'));
  await page.goto('/');
  await page.getByRole('button', {name: 'Continue with Google'}).click();
  await expect(screen(page, 'unavailable')).toBeVisible();
});

test('sign-in ended: after a successful sign-in, a 401 says the sign-in has ended', async ({page, context, baseURL}) => {
  await openState(page, context, baseURL, 'ended');
  const s = screen(page, 'ended');
  await expect(s.getByRole('heading', {level: 1, name: 'Your sign-in has ended'})).toBeVisible();
  await expect(s.getByText('Sign in again to continue.')).toBeVisible();
  await expect(s.getByRole('button', {name: 'Continue with Google'})).toBeVisible();
});

test('a successful /api/me sets the flag that tells "signed out" from "sign-in ended"', async ({page}) => {
  await mockMe(page, 200);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('topend.signedIn'))).toBe('1');
});

for (const how of ['Sign out', 'a 401']) {
  test(`${how}: the list kept on this device is gone, also one that arrives late; waiting marks stay (R96)`, async ({page}) => {
    await mockMe(page, 200);
    await page.route('**/api/nutrition/**', route => route.fulfill({status: 200, contentType: 'application/json', body: '[]'}));
    await page.route('**/api/nutrition/days?*', route => route.fulfill({status: 401, body: ''}));
    await page.route('**/logout', route => route.fulfill({status: 204}));
    await page.goto('/');
    await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
    const device = (name, ...args) => page.evaluate(([fn, given]) => import('/js/pending.js').then(p => p[fn](...given)), [name, args]);
    const kept = {date: new Date().toISOString().slice(0, 10), zone: 'UTC', list: {items: ['magnesium']}};
    expect(await device('keepList', kept)).toBe(true);
    await device('keep', {kind: 'mark', about: 'magnesium today', state: 'done', takenAt: new Date().toISOString()});
    if (how === 'Sign out') {
      await page.locator('.s1-who').filter({visible: true}).click();
      await page.getByRole('button', {name: 'Sign out'}).click();
      await expect(screen(page, 'out')).toBeVisible();
    } else {
      await page.getByRole('button', {name: 'Nutrition', exact: true}).filter({visible: true}).click();
      await expect(screen(page, 'ended')).toBeVisible();
    }
    expect(await device('readList')).toBeNull();
    expect(await device('keepList', kept)).toBe(false);
    await page.reload();
    await expect(page.locator('.s1-app')).toBeVisible();
    expect(await device('readList')).toBeNull();
    expect((await device('list', ['mark'])).map(m => m.about)).toEqual(['magnesium today']);
  });
}

test('a start that answers 401 takes the list kept on this device away (R96)', async ({page}) => {
  let status = 200;
  await page.route('**/api/me', route => route.fulfill({status, contentType: 'application/json', body: JSON.stringify({email: OWNER})}));
  await page.goto('/');
  await expect(page.locator('.s1-app')).toHaveAttribute('data-state', 'home');
  await page.evaluate(date => import('/js/pending.js').then(p => p.keepList({date, zone: 'UTC', list: {}})), new Date().toISOString().slice(0, 10));
  status = 401;
  await page.reload();
  await expect(screen(page, 'ended')).toBeVisible();
  await expect.poll(() => page.evaluate(() => new Promise(ok => { const r = indexedDB.open('topend'); r.onsuccess = () => { const q = r.result.transaction('lists').objectStore('lists').count(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; }))).toBe(0);
});

test('keyboard: focus order is wordmark, then the button, then the small print', async ({page}) => {
  await mockMe(page, 401);
  await page.goto('/');
  await expect(screen(page, 'out')).toBeVisible();
  await expect(page.locator('#s1-h')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', {name: 'Continue with Google'})).toBeFocused();
  const order = await page.evaluate(() => {
    const body = document.querySelector('.s1-in__body');
    return [...body.children].map(el => el.tagName.toLowerCase() + (el.className ? '.' + el.className.split(' ')[0] : ''));
  });
  expect(order).toEqual(['h1.s1-mark', 'p.display', 'button.te-btn', 'p.te-small']);
});

for (const state of STATES) {
  test(`${state}: every control has a name and is at least 44 px`, async ({page, context, baseURL}) => {
    await openState(page, context, baseURL, state);
    const buttons = page.locator('.s1-in button');
    const n = await buttons.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const b = buttons.nth(i);
      expect((await b.textContent()).trim().length).toBeGreaterThan(0);
      const box = await b.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
  });
}

test('reduced motion: nothing animates', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await mockMe(page, 401);
  await mockGoogle(page, 1500);
  await page.goto('/');
  await expect(screen(page, 'out')).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await page.getByRole('button', {name: 'Continue with Google'}).click();
  await expect(screen(page, 'signing')).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('with motion allowed, the day ring draws when the screen opens', async ({page}) => {
  await mockMe(page, 401);
  await page.goto('/');
  await expect(page.locator('.s1-ring__day.is-draw')).toHaveCount(1);
});

for (const colorScheme of ['dark', 'light']) {
  for (const state of STATES) {
    test(`WCAG 2.2 AA, ${colorScheme} palette: ${state}`, async ({page, context, baseURL}) => {
      await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
      await openState(page, context, baseURL, state);
      const ground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(ground).toBe(colorScheme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(246, 243, 255)');
      const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
      expect(result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    });
  }
}

test('the Geist font loads from the app itself', async ({page}) => {
  await mockMe(page, 401);
  await page.goto('/');
  await expect(screen(page, 'out')).toBeVisible();
  await expect.poll(() => page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('300 40px Geist'); })).toBe(true);
});
