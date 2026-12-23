import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.use({serviceWorkers: 'block'});

const OWNER = 'owner@example.com';
const LONGEST = 'alexandra.konstantinopoulou.training@example-mail.co.uk';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const OFFLINE = 'No connection. Nothing is sent until you’re back online.';
const UNREACHABLE = 'TopEnd can’t reach its server.';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const STEPS = [
  ['Foundation', 'Live'], ['Meals and targets', 'Live'], ['Medication, supplements and care', 'Next'], ['Sleep and training', 'Ahead'],
  ['Goals, habits and dependencies', 'Ahead'], ['Training and day plans', 'Ahead'], ['Dashboards', 'Ahead'],
];

const pause = ms => new Promise(r => setTimeout(r, ms));
const shell = page => page.locator('.s1-app');
const greetingNow = () => { const h = new Date().getHours(); return h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 18 ? 'Good afternoon' : 'Good evening'; };

async function mockMe(page, answers) {
  const queue = Array.isArray(answers) ? [...answers] : [answers];
  await page.route('**/api/me', async route => {
    const a = queue.length > 1 ? queue.shift() : queue[0];
    if (a.delay) await pause(a.delay);
    if (a.abort) { await route.abort('connectionrefused').catch(() => {}); return; }
    await route.fulfill({status: a.status, contentType: 'application/json', body: JSON.stringify(a.status === 200 ? {email: a.email || OWNER} : {})}).catch(() => {});
  });
}

const PROFILE = {heightCm: 180, birthDate: '1990-01-01', sex: 'male', weightKg: 80, weightDate: '2026-12-20', zone: 'Europe/Berlin'};
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});

test.beforeEach(async ({page}) => {
  await page.route('**/api/nutrition/profile', route => json(route, 200, PROFILE));
  await page.route('**/api/nutrition/days?*', route => json(route, 200, []));
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, []));
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, {photo: {count: 0, meanKcal: 0, meanAbsKcal: 0}, typed: {count: 0, meanKcal: 0, meanAbsKcal: 0}}));
});

async function openApp(page, opts = {}) {
  await mockMe(page, {status: 200, email: opts.email});
  await page.goto('/');
  await expect(shell(page)).toBeVisible();
  await expect(page.locator('#s1-h')).toBeVisible();
}

async function openHome(page, opts = {}) {
  await openApp(page, opts);
  await page.getByRole('button', {name: 'Home', exact: true}).filter({visible: true}).click();
  await expect(page.locator('#s1-h')).toHaveText(greetingNow());
}

const dispatchInstall = page => page.evaluate(() => {
  const e = new Event('beforeinstallprompt', {cancelable: true});
  e.prompt = async () => { window.__prompted = true; };
  e.userChoice = Promise.resolve({outcome: 'accepted', platform: 'web'});
  window.dispatchEvent(e);
});

test('opening screen: greeting, the sentence, the day ring and caption, the release strip', async ({page}) => {
  await openHome(page);
  const s = shell(page);
  await expect(s.getByRole('heading', {level: 1, name: greetingNow()})).toBeVisible();
  await expect(s.getByText('Meals and targets are live. Medication, supplements and care come next.')).toBeVisible();
  await expect(s.locator('.s1-ringbox .s1-ring')).toBeVisible();
  await expect(s.getByText('Your day on one ring. Meals, care, sleep and training land on it, step by step.')).toBeVisible();
  await expect(s.getByRole('heading', {level: 2, name: 'The first release'})).toBeVisible();
  const bands = s.locator('.te-band');
  await expect(bands).toHaveCount(7);
  for (const [i, [name, sub]] of STEPS.entries()) {
    await expect(bands.nth(i).locator('b')).toHaveText(name);
    await expect(bands.nth(i).locator('span:first-child small')).toHaveText(sub);
    await expect(bands.nth(i).locator('span:last-child small')).toHaveText(`Step ${i + 1}`);
  }
  expect(await bands.evaluateAll(els => els.map(el => el.style.getPropertyValue('--lv')))).toEqual(['1', '1', '0.12', '0', '0', '0', '0']);
});

const outline = locator => locator.evaluate(el => getComputedStyle(el).outlineStyle);

test('a heading focused from code shows no outline; a control reached by Tab does', async ({page}) => {
  await openState(page, 'home');
  const heading = page.locator('#s1-h');
  await expect(heading).toBeFocused();
  expect(await heading.evaluate(el => el.matches(':focus-visible'))).toBe(true);
  expect(await outline(heading)).toBe('none');
  await page.keyboard.press('Tab');
  const control = page.locator('button:focus');
  await expect(control).toHaveCount(1);
  expect(await outline(control)).toBe('solid');
});

test('Home, Nutrition, More and Settings each start at the top when the view changes', async ({page}) => {
  await page.setViewportSize({width: 375, height: 400});
  await openHome(page);
  const main = page.locator('.s1-main');
  const tab = name => page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name, exact: true});
  const pad = () => main.evaluate(el => { el.insertAdjacentHTML('beforeend', '<div style="height:2000px"></div>'); el.scrollTop = 300; return el.scrollTop; });
  const steps = [
    ['Nutrition', () => tab('Nutrition').click()], ['More', () => tab('More').click()],
    ['Settings', () => page.getByRole('button', {name: /^Settings/}).click()], [greetingNow(), () => tab('Home').click()],
  ];
  for (const [name, open] of steps) {
    expect(await pad()).toBe(300);
    await open();
    await expect(page.getByRole('heading', {level: 1, name})).toBeFocused();
    expect(await main.evaluate(el => el.scrollTop)).toBe(0);
  }
});

test('loading: the skeleton never shows before /api/me answers 200, then the opening screen', async ({page}) => {
  await mockMe(page, {status: 200, delay: 1500});
  await page.goto('/');
  await expect(page.locator('.s1-in[data-state="signing"]')).toBeVisible();
  await expect(page.locator('.s1-skel')).toHaveCount(0);
  await expect(shell(page)).toHaveAttribute('data-state', 'home', {timeout: 5000});
  await expect(page.locator('#s1-h')).toHaveText('Nutrition');
});

test('service unreachable: online, /api/me aborted, after a sign-in on this device', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('topend.signedIn', '1'));
  await mockMe(page, [{abort: true}, {status: 200, delay: 600}]);
  await page.goto('/');
  const s = shell(page);
  await expect(s).toHaveAttribute('data-state', 'unreachable');
  await expect(s.getByRole('heading', {level: 2, name: UNREACHABLE})).toBeVisible();
  await expect(s.getByText('What you capture waits on this device.')).toBeVisible();
  await expect(page.locator('#live')).toHaveText(UNREACHABLE);
  await s.getByRole('button', {name: 'Try again'}).click();
  await expect(shell(page)).toHaveAttribute('data-state', 'loading');
  await expect(page.locator('.s1-skel').first()).toBeVisible();
  await expect(page.locator('#live')).toHaveText('Loading');
  await expect(shell(page)).toHaveAttribute('data-state', 'home');
  await expect(page.getByText(UNREACHABLE)).toHaveCount(0);
  await expect(page.locator('#s1-h')).toBeFocused();
});

test('service unreachable: "Try again" asks again and shows the same notice when it still fails', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('topend.signedIn', '1'));
  let calls = 0;
  await page.route('**/api/me', route => { calls++; return route.abort('connectionrefused'); });
  await page.goto('/');
  await expect(shell(page)).toHaveAttribute('data-state', 'unreachable');
  await page.getByRole('button', {name: 'Try again'}).click();
  await expect.poll(() => calls).toBe(2);
  await expect(shell(page)).toHaveAttribute('data-state', 'unreachable');
});

test('service unreachable on a device never signed in: the sign-in screen says sign-in is unavailable', async ({page}) => {
  await mockMe(page, {abort: true});
  await page.goto('/');
  await expect(page.locator('.s1-in[data-state="unavailable"]')).toBeVisible();
  await expect(shell(page)).toHaveCount(0);
});

test('going offline while the shell is open shows the no-connection notice; coming back asks /api/me and clears it', async ({page, context}) => {
  await openHome(page);
  await context.setOffline(true);
  await expect(page.locator('.s1-off')).toHaveText(OFFLINE);
  await expect(page.locator('#live')).toHaveText(OFFLINE);
  await expect(page.locator('.s1-skel')).toHaveCount(0);
  let asked = 0;
  await page.unroute('**/api/me');
  await page.route('**/api/me', route => { asked++; return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({email: OWNER})}); });
  await context.setOffline(false);
  await expect(shell(page)).toHaveAttribute('data-state', 'home');
  await expect(page.locator('.s1-off')).toHaveCount(0);
  expect(asked).toBe(1);
});

test('a reconnect keeps the control in focus and the scroll position, on Home and on More', async ({page, context}) => {
  await page.setViewportSize({width: 375, height: 400});
  await openHome(page);
  const main = page.locator('.s1-main'), reconnect = async () => {
    await context.setOffline(true);
    await expect(shell(page)).toHaveAttribute('data-state', 'offline');
    await context.setOffline(false);
    await expect(shell(page)).toHaveAttribute('data-state', 'home');
  };
  await main.focus();
  await main.evaluate(el => { el.scrollTop = 300; });
  await reconnect();
  await expect(main).toBeFocused();
  expect(await main.evaluate(el => el.scrollTop)).toBe(300);
  await page.getByRole('button', {name: 'More', exact: true}).filter({visible: true}).click();
  const settings = page.getByRole('button', {name: /^Settings/});
  await settings.focus();
  await reconnect();
  await expect(settings).toBeFocused();
});

test('a reconnect reads the week again and keeps the control in focus and the scroll position on Nutrition', async ({page, context}) => {
  await page.setViewportSize({width: 375, height: 400});
  await openApp(page);
  const main = page.locator('.s1-main'), day = page.locator('.te-day').nth(2);
  await day.focus();
  await main.evaluate(el => { el.scrollTop = 120; });
  await context.setOffline(true);
  await expect(shell(page)).toHaveAttribute('data-state', 'offline');
  const read = page.waitForResponse(/nutrition\/days/);
  await context.setOffline(false);
  await read;
  await expect(shell(page)).toHaveAttribute('data-state', 'home');
  await expect(day).toBeFocused();
  expect(await main.evaluate(el => el.scrollTop)).toBe(120);
});

test('a 502 from the service counts as the service not answering', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('topend.signedIn', '1'));
  await mockMe(page, {status: 502});
  await page.goto('/');
  await expect(shell(page)).toHaveAttribute('data-state', 'unreachable');
});

test('a service that gives no reply counts as not answering after 10 seconds', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('topend.signedIn', '1'));
  await page.route('**/api/me', () => {});
  await page.goto('/');
  await expect(page.locator('.s1-in[data-state="signing"]')).toBeVisible();
  await expect(shell(page)).toHaveAttribute('data-state', 'unreachable', {timeout: 14000});
  await expect(shell(page).getByRole('heading', {level: 2, name: UNREACHABLE})).toBeVisible();
  await expect(page.locator('#live')).toHaveText(UNREACHABLE);
});

test('install offered: the card shows; "Not now" hides it and it stays hidden after a reload', async ({page}) => {
  await openHome(page);
  await expect(page.getByRole('heading', {name: 'Install TopEnd'})).toHaveCount(0);
  await dispatchInstall(page);
  const card = page.locator('.s1-note--glow');
  await expect(card.getByRole('heading', {level: 2, name: 'Install TopEnd'})).toBeVisible();
  await expect(card.getByText('Open it from your home screen or dock, like any other app.')).toBeVisible();
  await expect(card.getByRole('button', {name: 'Install'})).toBeVisible();
  await card.getByRole('button', {name: 'Not now'}).click();
  await expect(card).toHaveCount(0);
  await expect(page.locator('#s1-h')).toBeFocused();
  await page.reload();
  await expect(shell(page)).toBeVisible();
  await dispatchInstall(page);
  await expect(page.getByRole('heading', {name: 'Install TopEnd'})).toHaveCount(0);
});

test('install offered: "Install" opens the browser prompt and the card goes', async ({page}) => {
  await openHome(page);
  await dispatchInstall(page);
  await page.getByRole('button', {name: 'Install', exact: true}).click();
  await expect(page.locator('.s1-note--glow')).toHaveCount(0);
  expect(await page.evaluate(() => window.__prompted)).toBe(true);
  await expect(page.locator('#live')).toHaveText('Installed. Open TopEnd from your home screen.');
});

test.describe('on iPhone Safari', () => {
  test.use({userAgent: IPHONE, viewport: {width: 390, height: 844}});

  test('install hint: the "Install TopEnd" card with Share → Add to Home Screen and "Not now"', async ({page}) => {
    await openHome(page);
    const card = page.locator('.s1-note--glow');
    await expect(card.getByRole('heading', {name: 'Install TopEnd'})).toBeVisible();
    await expect(card.getByText('Share → Add to Home Screen')).toBeVisible();
    await expect(card.getByRole('button', {name: 'Install'})).toHaveCount(0);
    await expect(card.getByRole('button', {name: 'Not now'})).toBeVisible();
  });

  test('running standalone: no install card', async ({page}) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', {value: true}));
    await openHome(page);
    await expect(page.getByRole('heading', {name: 'Install TopEnd'})).toHaveCount(0);
  });
});

for (const width of [375, 1440]) {
  test(`account open at ${width}: the email, a long email wraps, "Sign out" posts /logout with the CSRF header`, async ({page, context, baseURL}) => {
    await page.setViewportSize({width, height: 900});
    await context.addCookies([{name: 'XSRF-TOKEN', value: 'tok-123', url: baseURL}]);
    await openHome(page, {email: LONGEST});
    const who = page.locator('.s1-who').filter({visible: true});
    await expect(who).toHaveAccessibleName(`Account, signed in as ${LONGEST}`);
    if (width >= 900) {
      const box = await who.boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual(264);
    }
    await who.click();
    const dialog = page.getByRole('dialog', {name: 'Signed in'});
    await expect(dialog).toBeVisible();
    await expect(page.getByRole('button', {name: 'Close'})).toBeFocused();
    await expect(dialog.locator('.s1-mail')).toHaveText(LONGEST);
    const mail = await dialog.locator('.s1-mail').boundingBox();
    expect(mail.x + mail.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    let posted = null;
    await page.route('**/logout', route => { posted = {method: route.request().method(), token: route.request().headers()['x-xsrf-token']}; return route.fulfill({status: 204}); });
    await page.unroute('**/api/me');
    await mockMe(page, {status: 401});
    await dialog.getByRole('button', {name: 'Sign out'}).click();
    await expect(page.locator('.s1-in[data-state="out"]')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(posted).toEqual({method: 'POST', token: 'tok-123'});
    await page.reload();
    await expect(page.locator('.s1-in[data-state="out"]')).toBeVisible();
    await expect(page.getByText('Your sign-in has ended')).toHaveCount(0);
  });
}

test('account: Escape closes the sheet and focus returns to the account button', async ({page}) => {
  await openHome(page);
  const who = page.locator('.s1-who').filter({visible: true});
  await who.click();
  await expect(page.getByRole('dialog', {name: 'Signed in'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(who).toBeFocused();
});

test('account: when /logout cannot be reached, the shell stays and says so', async ({page}) => {
  await openHome(page);
  await page.route('**/logout', route => route.abort('connectionrefused'));
  await page.locator('.s1-who').filter({visible: true}).click();
  await page.getByRole('button', {name: 'Sign out'}).click();
  await expect(shell(page)).toHaveAttribute('data-state', 'unreachable');
  await expect(page.locator('.s1-in')).toHaveCount(0);
});

for (const width of [375, 1440]) {
  test(`menu at ${width}: only Home, Nutrition and More show, a fresh open lands on Nutrition with focus on its heading (R77)`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await openApp(page);
    await expect(page.getByRole('heading', {level: 1, name: 'Nutrition'})).toBeFocused();
    await expect(page.locator('#live')).toHaveText('Nutrition');
    const nav = page.getByRole('navigation', {name: 'Main'}).filter({visible: true});
    await expect(nav).toHaveCount(1);
    const items = nav.locator('button[data-act="part"]');
    await expect(items).toHaveText(['Home', 'Nutrition', 'More']);
    await expect(items.nth(1)).toHaveAttribute('aria-current', 'page');
    await expect(items.nth(0)).not.toHaveAttribute('aria-current', 'page');
    await expect(nav.locator('.tab-log')).toBeVisible();
    if (width >= 900) {
      await expect(nav).toHaveClass(/s1-side/);
      await expect(nav.locator('.s1-who')).toBeVisible();
    } else {
      await expect(nav).toHaveClass(/s1-tabs/);
      await expect(page.locator('.s1-bar .s1-who')).toBeVisible();
      const [home, nutrition, plus, more] = await Promise.all([items.nth(0).boundingBox(), items.nth(1).boundingBox(), nav.locator('.tab-log').boundingBox(), items.nth(2).boundingBox()]);
      expect(home.x).toBeLessThan(nutrition.x);
      expect(nutrition.x).toBeLessThan(plus.x);
      expect(plus.x).toBeLessThan(more.x);
    }
    await items.nth(0).click();
    await expect(page.getByRole('heading', {level: 1, name: greetingNow()})).toBeFocused();
    await expect(items.nth(0)).toHaveAttribute('aria-current', 'page');
    await items.nth(1).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Nutrition'})).toBeFocused();
    await items.nth(2).click();
    await expect(page.getByRole('heading', {level: 1, name: 'More'})).toBeFocused();
    await expect(page.locator('#live')).toHaveText('More');
    await page.getByRole('navigation', {name: 'More screens'}).getByRole('button', {name: /^Settings/}).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Settings'})).toBeFocused();
    await expect(items.nth(2)).toHaveAttribute('aria-current', 'page');
    for (const later of ['Today', 'Meals', 'Body & care', 'Sleep & training', 'Goals & habits', 'Plans', 'Dashboards']) {
      await expect(page.getByRole('button', {name: later, exact: true})).toHaveCount(0);
    }
    await expect(page.getByText('Not sent yet')).toHaveCount(0);
  });
}

test('no profile yet (404): onboarding comes before the first screen, with no menu (R84)', async ({page}) => {
  await page.unroute('**/api/nutrition/profile');
  await page.route('**/api/nutrition/profile', route => json(route, 404, {}));
  await mockMe(page, {status: 200});
  await page.goto('/');
  await expect(shell(page)).toHaveAttribute('data-state', 'home');
  await expect(page.locator('.s1-app--ob')).toBeVisible();
  await expect(page.getByRole('navigation', {name: 'Main'})).toHaveCount(0);
  await expect(page.locator('#s1-h')).toBeFocused();
});

test('a profile read that fails does not hold the shell back', async ({page}) => {
  await page.unroute('**/api/nutrition/profile');
  await page.route('**/api/nutrition/profile', route => route.abort('connectionrefused'));
  await openApp(page);
  await expect(page.getByRole('heading', {level: 1, name: 'Nutrition'})).toBeVisible();
  await expect(page.locator('.s1-app--ob')).toHaveCount(0);
});

test('going offline during onboarding keeps the form and shows the no-connection notice', async ({page, context}) => {
  await page.unroute('**/api/nutrition/profile');
  await page.route('**/api/nutrition/profile', route => json(route, 404, {}));
  await mockMe(page, {status: 200});
  await page.goto('/');
  await expect(page.locator('.s1-app--ob')).toBeVisible();
  await context.setOffline(true);
  await expect(page.locator('.s1-off')).toHaveText(OFFLINE);
  await expect(page.locator('.s1-app--ob')).toBeVisible();
});

async function openState(page, state) {
  if (state === 'home') { await openApp(page); await expect(page.locator('#nu-part [aria-busy="true"]')).toHaveCount(0); return; }
  if (state === 'part-home') { await openHome(page); return; }
  if (state === 'more') { await openApp(page); await page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name: 'More'}).click(); await expect(page.locator('#s1-h')).toHaveText('More'); return; }
  if (state === 'offline') { await openApp(page); await page.context().setOffline(true); await expect(shell(page)).toHaveAttribute('data-state', 'offline'); return; }
  await page.addInitScript(() => localStorage.setItem('topend.signedIn', '1'));
  if (state === 'unreachable') { await mockMe(page, {abort: true}); await page.goto('/'); }
  if (state === 'install') { await openApp(page); await dispatchInstall(page); await expect(page.locator('.s1-note--glow')).toBeVisible(); return; }
  if (state === 'loading') { await mockMe(page, [{abort: true}, {status: 200, delay: 20000}]); await page.goto('/'); await expect(shell(page)).toHaveAttribute('data-state', 'unreachable'); await page.getByRole('button', {name: 'Try again'}).click(); }
  if (state === 'account') { await openApp(page); await page.locator('.s1-who').filter({visible: true}).click(); await expect(page.getByRole('dialog')).toBeVisible(); return; }
  await expect(shell(page)).toHaveAttribute('data-state', state);
}

const STATES = ['home', 'part-home', 'more', 'loading', 'offline', 'unreachable', 'install', 'account'];

for (const width of [375, 1440]) {
  for (const state of STATES) {
    test(`${state} at ${width}: every visible control has a name and a 44 px target`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await openState(page, state);
      const controls = page.locator('button:visible');
      const n = await controls.count();
      for (let i = 0; i < n; i++) {
        const c = controls.nth(i);
        const name = await c.evaluate(el => el.getAttribute('aria-label') || el.textContent.trim());
        expect(name.length).toBeGreaterThan(0);
        const box = await c.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
      }
    });
  }
}

test('reduced motion stills the day ring and the release strip', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await openHome(page);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('with motion allowed, the day ring draws once when the shell opens', async ({page}) => {
  await openHome(page);
  await expect(page.locator('.s1-ringbox .s1-ring__day.is-draw')).toHaveCount(1);
});

test('safe-area insets pad the shell', async ({page}) => {
  await openHome(page);
  const css = await page.evaluate(() => [...document.styleSheets].flatMap(s => [...s.cssRules]).map(r => r.cssText).join('\n'));
  expect(css).toMatch(/\.s1-bar \{[^}]*safe-area-inset-top/);
  expect(css).toMatch(/\.s1-main \{[^}]*safe-area-inset-bottom/);
  expect(css).toMatch(/\.s1-app \{[^}]*safe-area-inset-left/);
});

test('the page carries the manifest and a theme colour per colour scheme', async ({page, request}) => {
  await openHome(page);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', 'manifest.webmanifest');
  await expect(page.locator('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]')).toHaveAttribute('content', '#000000');
  await expect(page.locator('meta[name="theme-color"][media="(prefers-color-scheme: light)"]')).toHaveAttribute('content', '#f6f3ff');
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({name: 'TopEnd', start_url: '/', scope: '/', display: 'standalone'});
  const icons = manifest.icons.map(i => `${i.sizes} ${i.purpose}`);
  expect(icons).toEqual(expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']));
  for (const icon of manifest.icons) {
    const res = await request.get(icon.src);
    expect(res.ok()).toBe(true);
    const buf = await res.body();
    expect(buf.subarray(1, 4).toString()).toBe('PNG');
    expect(`${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`).toBe(icon.sizes);
  }
});

for (const colorScheme of ['dark', 'light']) {
  for (const state of STATES) {
    test(`WCAG 2.2 AA, ${colorScheme} palette: ${state}`, async ({page}) => {
      await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
      await openState(page, state);
      const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
      expect(result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    });
  }
}
