import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

test.use({serviceWorkers: 'block'});

const OWNER = 'owner@example.com';
const WEEK_PLANS = JSON.parse(fs.readFileSync(new URL('./fixtures/plans.json', import.meta.url), 'utf8'));
const LONGEST = 'alexandra.konstantinopoulou.training@example-mail.co.uk';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const OFFLINE = 'No connection. Nothing is sent until you’re back online.';
const UNREACHABLE = 'TopEnd can’t reach its server.';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const STEPS = [
  ['Foundation', 'Live'], ['Meals and targets', 'Live'], ['Medication, supplements and care', 'Live'], ['Sleep and training', 'Live'],
  ['Goals, habits and dependencies', 'Live'], ['Training and day plans', 'Live'], ['Dashboards', 'Next'],
];

const pause = ms => new Promise(r => setTimeout(r, ms));
const shell = page => page.locator('.s1-app');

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
  await page.route('**/api/habits/today', route => json(route, 200, {today: '2026-12-22', zone: 'Europe/Berlin', habits: []}));
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, []));
  await page.route('**/api/nutrition/ai-error', route => json(route, 200, {photo: {count: 0, meanKcal: 0, meanAbsKcal: 0}, typed: {count: 0, meanKcal: 0, meanAbsKcal: 0}}));
});

async function openApp(page, opts = {}) {
  await mockMe(page, {status: 200, email: opts.email});
  await page.goto('/');
  await expect(shell(page)).toBeVisible();
  await expect(page.locator('#s1-h')).toBeVisible();
}

const tab = (page, name) => page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name, exact: true});
const PLANS = {today: '2026-12-23', zone: 'Europe/Berlin', plans: [
  ...['Cetirizine', 'Prednisolone', 'Ibuprofen'].map(name => ({id: name, kind: 'medication', name, ended: false})),
  ...['Vitamin D', 'Creatine', 'Omega-3', 'Vitamin B12', 'Magnesium'].map(name => ({id: name, kind: 'supplement', name, ended: false})),
  ...['Skin care', 'Teeth', 'Foot care'].map(name => ({id: name, kind: 'routine', name, ended: false})),
  {id: 'Amoxicillin', kind: 'medication', name: 'Amoxicillin', ended: true},
]};
const plansAnswer = (page, status, body) => page.route('**/api/care/plans', route => json(route, status, body));

async function openMore(page) {
  await openApp(page);
  await tab(page, 'More').click();
  await expect(page.locator('#s1-h')).toHaveText('More');
}

const dispatchInstall = page => page.evaluate(() => {
  const e = new Event('beforeinstallprompt', {cancelable: true});
  e.prompt = async () => { window.__prompted = true; };
  e.userChoice = Promise.resolve({outcome: 'accepted', platform: 'web'});
  window.dispatchEvent(e);
});

for (const width of [375, 1440]) {
  test(`More at ${width}: Plans and care with its count, Dependency tracking, Settings, and the release step by step (R104)`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await plansAnswer(page, 200, PLANS);
    await openMore(page);
    const screens = page.getByRole('navigation', {name: 'More screens'}).locator('.te-band');
    await expect(screens.locator('b')).toHaveText(['Plans and care', 'Dependency tracking', 'Settings']);
    await expect(screens.locator('small')).toHaveText(['8 plans and 3 routines', 'Private: its names show in there only', 'Targets, body weight, fasting windows, Garmin, your data']);
    const release = page.getByRole('region', {name: 'The first release'});
    await expect(release.getByText('6 of 7 steps are live. Dashboards come next.')).toBeVisible();
    const steps = release.getByRole('listitem');
    await expect(steps.locator('b')).toHaveText(STEPS.map(([name]) => name));
    await expect(steps.locator('span:first-child small')).toHaveText(STEPS.map(([, sub]) => sub));
    await expect(steps.locator('span:last-child small')).toHaveText(STEPS.map((_, i) => `Step ${i + 1}`));
    expect(await steps.evaluateAll(els => els.map(el => el.style.getPropertyValue('--lv')))).toEqual(['1', '1', '1', '1', '1', '1', '0.12']);
    const [nav, list] = await Promise.all([page.locator('.mo-grid > nav').boundingBox(), release.boundingBox()]);
    if (width >= 1200) expect(list.x).toBeGreaterThan(nav.x + nav.width);
    else expect(list.y).toBeGreaterThan(nav.y + nav.height);
  });
}

test('More counts one plan and no routine in words, and has no count without an answer', async ({page}) => {
  await plansAnswer(page, 200, {...PLANS, plans: PLANS.plans.slice(0, 1)});
  await openMore(page);
  const band = page.getByRole('button', {name: /^Plans and care/});
  await expect(band.locator('small')).toHaveText('1 plan and 0 routines');
  await page.unroute('**/api/care/plans');
  await plansAnswer(page, 503, {});
  await tab(page, 'Today').click();
  const answered = page.waitForResponse('**/api/care/plans');
  await tab(page, 'More').click();
  await answered;
  await expect(band.locator('small')).toHaveCount(0);
  await expect(band.locator('b')).toHaveText('Plans and care');
});

test('Plans and care opens from More, stands under it, and leads back', async ({page}) => {
  await openMore(page);
  await page.getByRole('button', {name: /^Plans and care/}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Plans and care'})).toBeFocused();
  await expect(page.locator('#live')).toHaveText('Plans and care');
  await expect(tab(page, 'More')).toHaveAttribute('aria-current', 'page');
  await page.locator('#ca-part').getByRole('button', {name: 'More'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'More'})).toBeFocused();
});

test('Plan rules opens from Body, stands under it, and leads back (R49)', async ({page}) => {
  await page.route('**/api/planning', route => json(route, 200, WEEK_PLANS.week));
  await page.route('**/api/planning/rules', route => json(route, 200, {rules: []}));
  await page.route('**/api/wearable/garmin', route => json(route, 500, {}));
  await openApp(page);
  await tab(page, 'Body').click();
  await page.locator('#sl-part').getByRole('button', {name: 'Plan rules'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Plan rules'})).toBeFocused();
  await expect(page.locator('#live')).toHaveText('Plan rules');
  await expect(tab(page, 'Body')).toHaveAttribute('aria-current', 'page');
  await page.locator('#ru-part').getByRole('button', {name: 'Body'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Body'})).toBeFocused();
});

test('one week plan opens from Body, stands under it, is read out by its heading, and leads back (R184)', async ({page}) => {
  await page.route('**/api/planning', route => json(route, 200, WEEK_PLANS['week-next']));
  await page.route('**/api/planning/rules', route => json(route, 200, {rules: []}));
  await page.route('**/api/wearable/garmin', route => json(route, 500, {}));
  await openApp(page);
  await tab(page, 'Body').click();
  await page.locator('#sl-part').getByRole('button', {name: /^Next week/}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Next week'})).toBeFocused();
  await expect(page.locator('#live')).toHaveText('Next week');
  await expect(tab(page, 'Body')).toHaveAttribute('aria-current', 'page');
  await page.locator('#wk-part').getByRole('button', {name: 'Body'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Body'})).toBeFocused();
});

test('the day plan opens from Today, stands under it, is read out by its name, and leads back (R184)', async ({page}) => {
  await page.route('**/api/planning', route => json(route, 200, WEEK_PLANS.day));
  await page.route('**/api/planning/rules', route => json(route, 200, {rules: []}));
  await openApp(page);
  await page.locator('#td-part').getByRole('button', {name: 'Open the day plan'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'My day'})).toBeFocused();
  await expect(page.locator('#live')).toHaveText('My day');
  await expect(tab(page, 'Today')).toHaveAttribute('aria-current', 'page');
  await page.locator('#dy-part').getByRole('button', {name: 'Today', exact: true}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Today'})).toBeFocused();
});

test('a change of the week plan opens from Body, stands under it, is read out by its heading, and leads back (R174)', async ({page}) => {
  await page.route('**/api/planning', route => json(route, 200, WEEK_PLANS.week));
  await page.route('**/api/planning/rules', route => json(route, 200, {rules: []}));
  await page.route('**/api/wearable/garmin', route => json(route, 500, {}));
  await openApp(page);
  await tab(page, 'Body').click();
  await page.locator('#sl-part').getByRole('button', {name: 'Change the plan'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Change the week plan'})).toBeFocused();
  await expect(page.locator('#live')).toHaveText('Change the week plan');
  await expect(tab(page, 'Body')).toHaveAttribute('aria-current', 'page');
  await page.locator('#wk-part').getByRole('button', {name: 'Body', exact: true}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Body'})).toBeFocused();
});

test('Dependency tracking opens from More, which names and counts nothing of it, stands under it, and leads back (R156)', async ({page}) => {
  await page.route('**/api/dependency/tracks', route => json(route, 200, {today: '2026-12-22', zone: 'Europe/Berlin', tracks: []}));
  await page.route('**/api/data/erases', route => json(route, 200, []));
  await openMore(page);
  const band = page.getByRole('navigation', {name: 'More screens'}).getByRole('button', {name: /^Dependency tracking/});
  await expect(band.locator('small')).toHaveText('Private: its names show in there only');
  await band.click();
  await expect(page.getByRole('heading', {level: 1, name: 'Dependency tracking'})).toBeFocused();
  await expect(page.locator('#live')).toHaveText('Dependency tracking');
  await expect(tab(page, 'More')).toHaveAttribute('aria-current', 'page');
  await page.locator('#dp-part').getByRole('button', {name: 'More'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'More'})).toBeFocused();
});

const outline = locator => locator.evaluate(el => getComputedStyle(el).outlineStyle);

test('a heading focused from code shows no outline; a control reached by Tab does', async ({page}) => {
  await openApp(page);
  await tab(page, 'Nutrition').press('Enter');
  await expect(page.locator('.te-week')).toBeVisible();
  const heading = page.getByRole('heading', {level: 1, name: 'Nutrition'});
  await expect(heading).toBeFocused();
  expect(await heading.evaluate(el => el.matches(':focus-visible'))).toBe(true);
  expect(await outline(heading)).toBe('none');
  await page.keyboard.press('Tab');
  const control = page.locator('button:focus');
  await expect(control).toHaveCount(1);
  expect(await outline(control)).toBe('solid');
});

test('Today, Nutrition, More and Settings each start at the top when the view changes', async ({page}) => {
  await page.setViewportSize({width: 375, height: 400});
  await openApp(page);
  const main = page.locator('.s1-main');
  const pad = () => main.evaluate(el => { el.insertAdjacentHTML('beforeend', '<div style="height:2000px"></div>'); el.scrollTop = 300; return el.scrollTop; });
  const steps = [
    ['Nutrition', () => tab(page, 'Nutrition').click()], ['More', () => tab(page, 'More').click()],
    ['Settings', () => page.getByRole('button', {name: /^Settings/}).click()], ['Today', () => tab(page, 'Today').click()],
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
  await expect(page.locator('#s1-h')).toHaveText('Today');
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
  await openApp(page);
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

test('a reconnect keeps the control in focus and the scroll position, on More', async ({page, context}) => {
  await page.setViewportSize({width: 375, height: 400});
  await openMore(page);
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
  const settings = page.getByRole('button', {name: /^Settings/});
  await settings.focus();
  await reconnect();
  await expect(settings).toBeFocused();
});

test('a reconnect reads the week again and keeps the control in focus and the scroll position on Nutrition', async ({page, context}) => {
  await page.setViewportSize({width: 375, height: 400});
  await openApp(page);
  await tab(page, 'Nutrition').click();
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
  await openApp(page);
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
  await openApp(page);
  await dispatchInstall(page);
  await page.getByRole('button', {name: 'Install', exact: true}).click();
  await expect(page.locator('.s1-note--glow')).toHaveCount(0);
  expect(await page.evaluate(() => window.__prompted)).toBe(true);
  await expect(page.locator('#live')).toHaveText('Installed. Open TopEnd from your home screen.');
});

test.describe('on iPhone Safari', () => {
  test.use({userAgent: IPHONE, viewport: {width: 390, height: 844}});

  test('install hint: the "Install TopEnd" card with Share → Add to Home Screen and "Not now"', async ({page}) => {
    await openApp(page);
    const card = page.locator('.s1-note--glow');
    await expect(card.getByRole('heading', {name: 'Install TopEnd'})).toBeVisible();
    await expect(card.getByText('Share → Add to Home Screen')).toBeVisible();
    await expect(card.getByRole('button', {name: 'Install'})).toHaveCount(0);
    await expect(card.getByRole('button', {name: 'Not now'})).toBeVisible();
  });

  test('running standalone: no install card', async ({page}) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', {value: true}));
    await openApp(page);
    await expect(page.getByRole('heading', {name: 'Install TopEnd'})).toHaveCount(0);
  });
});

for (const width of [375, 1440]) {
  test(`account open at ${width}: the email, a long email wraps, "Sign out" posts /logout with the CSRF header`, async ({page, context, baseURL}) => {
    await page.setViewportSize({width, height: 900});
    await context.addCookies([{name: 'XSRF-TOKEN', value: 'tok-123', url: baseURL}]);
    await openApp(page, {email: LONGEST});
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
  await openApp(page);
  const who = page.locator('.s1-who').filter({visible: true});
  await who.click();
  await expect(page.getByRole('dialog', {name: 'Signed in'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(who).toBeFocused();
});

test('account: when /logout cannot be reached, the shell stays and says so', async ({page}) => {
  await openApp(page);
  await page.route('**/logout', route => route.abort('connectionrefused'));
  await page.locator('.s1-who').filter({visible: true}).click();
  await page.getByRole('button', {name: 'Sign out'}).click();
  await expect(shell(page)).toHaveAttribute('data-state', 'unreachable');
  await expect(page.locator('.s1-in')).toHaveCount(0);
});

for (const width of [375, 1440]) {
  test(`menu at ${width}: Today, Nutrition, Body, Goals and More show, a fresh open lands on Today with focus on its heading (R77, R156)`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await openApp(page);
    await expect(page.getByRole('heading', {level: 1, name: 'Today'})).toBeFocused();
    await expect(page.locator('#live')).toHaveText('Today');
    const nav = page.getByRole('navigation', {name: 'Main'}).filter({visible: true});
    await expect(nav).toHaveCount(1);
    const items = nav.locator('button[data-act="part"]');
    await expect(items).toHaveText(['Today', 'Nutrition', 'Body', 'Goals', 'More']);
    await expect(items.nth(0)).toHaveAttribute('aria-current', 'page');
    await expect(items.nth(1)).not.toHaveAttribute('aria-current', 'page');
    await expect(nav.locator('.tab-log')).toBeVisible();
    if (width >= 900) {
      await expect(nav).toHaveClass(/s1-side/);
      await expect(nav.locator('.s1-who')).toBeVisible();
    } else {
      await expect(nav).toHaveClass(/s1-tabs/);
      await expect(page.locator('.s1-bar .s1-who')).toBeVisible();
      const [bar, today, nutrition, plus, sleep, goals, more] = await Promise.all([nav, items.nth(0), items.nth(1), nav.locator('.tab-log'), items.nth(2), items.nth(3), items.nth(4)].map(el => el.boundingBox()));
      expect(today.x).toBeLessThan(nutrition.x);
      expect(nutrition.x).toBeLessThan(plus.x);
      expect(plus.x).toBeLessThan(sleep.x);
      expect(sleep.x).toBeLessThan(goals.x);
      expect(goals.x).toBeLessThan(more.x);
      expect(today.x >= bar.x && more.x + more.width <= bar.x + bar.width).toBe(true);
      expect(await nav.locator('button').evaluateAll(all => all.filter(el => el.scrollWidth > el.clientWidth).map(el => el.textContent))).toEqual([]);
    }
    await items.nth(1).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Nutrition'})).toBeFocused();
    await expect(items.nth(1)).toHaveAttribute('aria-current', 'page');
    await items.nth(0).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Today'})).toBeFocused();
    await items.nth(2).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Body'})).toBeFocused();
    await expect(page.locator('#live')).toHaveText('Body');
    await expect(items.nth(2)).toHaveAttribute('aria-current', 'page');
    await items.nth(3).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Goals'})).toBeFocused();
    await expect(page.locator('#live')).toHaveText('Goals');
    await expect(items.nth(3)).toHaveAttribute('aria-current', 'page');
    await items.nth(4).click();
    await expect(page.getByRole('heading', {level: 1, name: 'More'})).toBeFocused();
    await expect(page.locator('#live')).toHaveText('More');
    await page.getByRole('navigation', {name: 'More screens'}).getByRole('button', {name: /^Settings/}).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Settings'})).toBeFocused();
    await expect(items.nth(4)).toHaveAttribute('aria-current', 'page');
    for (const later of ['Home', 'Meals', 'Sleep & training', 'Body & care', 'Goals & habits', 'Plans', 'Dashboards']) {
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
  await expect(page.getByRole('heading', {level: 1, name: 'Today'})).toBeVisible();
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
  if (state === 'home') { await openApp(page); return; }
  if (state === 'nutrition') { await openApp(page); await tab(page, 'Nutrition').click(); await expect(page.locator('#nu-part [aria-busy="true"]')).toHaveCount(0); return; }
  if (state === 'care') { await openMore(page); await page.getByRole('button', {name: /^Plans and care/}).click(); await expect(page.locator('#s1-h')).toHaveText('Plans and care'); return; }
  if (state === 'more') { await plansAnswer(page, 200, PLANS); await openMore(page); await expect(page.getByText('8 plans and 3 routines')).toBeVisible(); return; }
  if (state === 'offline') { await openApp(page); await page.context().setOffline(true); await expect(shell(page)).toHaveAttribute('data-state', 'offline'); return; }
  await page.addInitScript(() => localStorage.setItem('topend.signedIn', '1'));
  if (state === 'unreachable') { await mockMe(page, {abort: true}); await page.goto('/'); }
  if (state === 'install') { await openApp(page); await dispatchInstall(page); await expect(page.locator('.s1-note--glow')).toBeVisible(); return; }
  if (state === 'loading') { await mockMe(page, [{abort: true}, {status: 200, delay: 20000}]); await page.goto('/'); await expect(shell(page)).toHaveAttribute('data-state', 'unreachable'); await page.getByRole('button', {name: 'Try again'}).click(); }
  if (state === 'account') { await openApp(page); await page.locator('.s1-who').filter({visible: true}).click(); await expect(page.getByRole('dialog')).toBeVisible(); return; }
  await expect(shell(page)).toHaveAttribute('data-state', state);
}

const STATES = ['home', 'nutrition', 'more', 'care', 'loading', 'offline', 'unreachable', 'install', 'account'];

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

test('reduced motion stills More and its release steps', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await openMore(page);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('safe-area insets pad the shell', async ({page}) => {
  await openApp(page);
  const css = await page.evaluate(() => [...document.styleSheets].flatMap(s => [...s.cssRules]).map(r => r.cssText).join('\n'));
  expect(css).toMatch(/\.s1-bar \{[^}]*safe-area-inset-top/);
  expect(css).toMatch(/\.s1-main \{[^}]*safe-area-inset-bottom/);
  expect(css).toMatch(/\.s1-app \{[^}]*safe-area-inset-left/);
});

test('the page carries the manifest and a theme colour per colour scheme', async ({page, request}) => {
  await openApp(page);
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

for (const width of [375, 1440]) {
  for (const colorScheme of ['dark', 'light']) {
    test(`WCAG 2.2 AA, ${colorScheme} palette at ${width}: More (R104)`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
      await openState(page, 'more');
      const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
      expect(result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    });
  }
}

const DAY_TYPE = {plannedActivityKcal: 300, proteinGPerKg: 1.8, fatGPerKg: 0.9};
const CURRENT = {id: 's0', effectiveFrom: '2026-12-20', dailyLivingFactor: 1.2, hard: DAY_TYPE, easy: DAY_TYPE, rest: DAY_TYPE, week: Array(7).fill('easy'), goalPhase: 'staySteady', phaseShares: {loseFat: -0.15, getStronger: 0.1, staySteady: 0}, fastingWindows: [], edited: [], savedAt: '2026-12-20T08:00:00Z'};
const OATS = {id: 'm1', source: 'typed', version: 1, items: [{name: 'Oats', quantity: 100, unit: 'g', kcal: 1200, macros: {proteinG: 40, carbs: {totalG: 200}, fat: {totalG: 20}}, micros: []}], totals: {kcal: 1200, proteinG: 40, carbsG: 200, fatG: 20}, aiError: {kcal: 0}, changedAt: null};

// One meal of 1,200 kcal today against 2,400, and saved settings.
async function withRecords(page) {
  const calls = {days: 0, settings: 0};
  const span = route => {
    const q = new URL(route.request().url()).searchParams, out = [];
    for (let at = Date.parse(q.get('from')); at <= Date.parse(q.get('to')); at += 86400000) out.push(new Date(at).toISOString().slice(0, 10));
    return out;
  };
  await page.unroute('**/api/nutrition/days?*');
  await page.unroute('**/api/nutrition/targets?*');
  await page.route('**/api/nutrition/days?*', route => { calls.days++; const dates = span(route); return json(route, 200, dates.map(date => ({date, meals: date === dates.at(-1) ? [{...OATS, eatenAt: `${date}T08:00:00Z`}] : []}))); });
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, span(route).map(date => ({date, dayType: 'easy', fast: false, kcal: 2400, proteinG: 144, carbsG: 276, fatG: 80, activityKcal: 300, activitySource: 'planned', plannedActivityKcal: 300, recordedActivityKcal: 0, dayComplete: false, weightKg: 80, weightDate: '2026-12-20'}))));
  await page.route('**/api/nutrition/settings', route => { calls.settings++; return json(route, 200, {current: CURRENT, defaults: []}); });
  await page.route('**/api/nutrition/settings/history', route => json(route, 200, [CURRENT]));
  await page.route('**/api/data/backup-copy', route => json(route, 200, {late: false}));
  await plansAnswer(page, 200, PLANS);
  return calls;
}

async function visitAll(page) {
  await tab(page, 'Nutrition').click();
  await expect(page.getByRole('heading', {level: 3, name: 'Oats'})).toBeVisible();
  await tab(page, 'More').click();
  await expect(page.getByText('8 plans and 3 routines')).toBeVisible();
  await page.getByRole('button', {name: /^Settings/}).click();
  await expect(page.locator('.se-grid')).toBeVisible();
}

for (const how of ['Sign out', 'a 401 in the middle']) {
  test(`${how}: no screen still holds what it read`, async ({page}) => {
    await withRecords(page);
    await openApp(page);
    await visitAll(page);
    if (how === 'Sign out') {
      await tab(page, 'Today').click();
      await page.route('**/logout', route => route.fulfill({status: 204}));
      await page.locator('.s1-who').filter({visible: true}).click();
      await page.getByRole('button', {name: 'Sign out'}).click();
    } else {
      await page.unroute('**/api/nutrition/days?*');
      await page.route('**/api/nutrition/days?*', route => json(route, 401, {}));
      await tab(page, 'Nutrition').click();
    }
    await expect(page.locator('.s1-in')).toBeVisible();
    const held = await page.evaluate(async () => {
      const out = {}, ctx = {say() {}, api: () => new Promise(() => {})};
      for (const name of ['nutrition', 'settings', 'today', 'care']) {
        const screen = await import(`/js/${name}.js`), el = document.createElement('div');
        document.body.append(el);
        screen.mount(el, ctx, {state: 'offline'});
        await new Promise(ok => setTimeout(ok, 100));
        out[name] = el.textContent;
        el.remove();
      }
      return out;
    });
    expect(held.nutrition).not.toContain('Oats');
    expect(held.settings).toContain('Your settings show when you’re back online.');
  });
}

test('Sign out ends the kept lists of habits and of places as it ends the list of the plans; a waiting tick stays (R159)', async ({page}) => {
  await withRecords(page);
  await openApp(page);
  const device = (name, ...args) => page.evaluate(([fn, given]) => import('/js/pending.js').then(p => p[fn](...given)), [name, args]);
  const kept = {date: new Date().toISOString().slice(0, 10), zone: 'UTC', list: []};
  for (const list of ['last', 'habits', 'places']) expect(await device('keepList', kept, list)).toBe(true);
  await device('keep', {kind: 'tick', about: `tick phone ${kept.date}`, state: {done: true}, takenAt: new Date().toISOString(), detail: {of: 'phone', name: 'Phone', day: kept.date, zone: 'UTC'}});
  await page.route('**/logout', route => route.fulfill({status: 204}));
  await page.locator('.s1-who').filter({visible: true}).click();
  await page.getByRole('button', {name: 'Sign out'}).click();
  await expect(page.locator('.s1-in')).toBeVisible();
  for (const list of ['last', 'habits', 'places']) {
    expect(await device('readList', list)).toBeNull();
    expect(await device('keepList', kept, list)).toBe(false);
  }
  expect((await device('list', ['tick'])).map(t => t.about)).toEqual([`tick phone ${kept.date}`]);
});

test('after an erase and after an undo every screen reads again', async ({page}) => {
  const calls = await withRecords(page);
  await openApp(page);
  await visitAll(page);
  // The shell hands `erased` and `undone` to its screens; this takes them from what Today is given.
  await page.route('**/js/today.js', async route => {
    const answer = await route.fetch();
    await route.fulfill({response: answer, body: (await answer.text()).replace('  root = el;', '  root = el; window.__ctx = shellCtx;')});
  });
  await page.reload();
  await expect(page.locator('#s1-h')).toHaveText('Today');
  await visitAll(page);
  for (const what of ['erased', 'undone']) {
    const before = {...calls};
    await page.evaluate(name => window.__ctx[name]('meals'), what);
    await expect.poll(() => calls.settings).toBe(before.settings + 1);
    await expect(page.locator('.se-grid')).toBeVisible();
    await tab(page, 'Nutrition').click();
    await expect.poll(() => calls.days).toBeGreaterThan(before.days);
    await expect(page.getByRole('heading', {level: 3, name: 'Oats'})).toBeVisible();
    await tab(page, 'More').click();
    await expect(page.getByText('8 plans and 3 routines')).toBeVisible();
    await page.getByRole('button', {name: /^Settings/}).click();
    await expect(page.locator('.se-grid')).toBeVisible();
  }
});

test('a meal logged from Today stands under Nutrition after Done', async ({page}) => {
  await page.clock.install({time: new Date('2026-12-22T23:30:00Z')});
  await withRecords(page);
  await page.unroute('**/api/nutrition/days?*');
  const local = new Intl.DateTimeFormat('sv-SE', {timeZone: PROFILE.zone}), stored = [], day = date => ({date, meals: stored.filter(m => local.format(new Date(m.eatenAt)) === date)});
  await page.route('**/api/nutrition/days?*', route => { const q = new URL(route.request().url()).searchParams; return json(route, 200, [...new Set([q.get('from'), q.get('to')])].map(day)); });
  await page.route('**/api/nutrition/proposals', route => json(route, 201, {...OATS, id: 'p1', provider: 'anthropic', durationMs: 3000, tokens: 8000, status: 'unconfirmed', createdAt: new Date().toISOString()}));
  await page.route('**/api/nutrition/meals', route => { stored.push({...OATS, ...route.request().postDataJSON()}); return json(route, 201, stored[0]); });
  await openApp(page);
  await page.locator('.tab-log').filter({visible: true}).click();
  await page.getByLabel('What you ate').fill('oats');
  await page.getByRole('button', {name: 'Send typed meal'}).click();
  await page.getByRole('button', {name: 'Add to today'}).click();
  await page.getByRole('button', {name: 'Done'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Nutrition'})).toBeFocused();
  await expect(page.getByRole('heading', {level: 3, name: 'Oats'})).toBeVisible();
  await expect(tab(page, 'Nutrition')).toHaveAttribute('aria-current', 'page');
});

test('served with the production header every view draws without a violation, its bars and levels filled', async ({page}) => {
  const violations = await withPolicy(page);
  await withRecords(page);
  await openApp(page);
  const width = locator => locator.evaluate(el => parseFloat(getComputedStyle(el, '::before').width) / el.getBoundingClientRect().width);
  await tab(page, 'Nutrition').click();
  await expect(page.getByRole('heading', {level: 3, name: 'Oats'})).toBeVisible();
  await expect.poll(() => page.locator('.te-day').last().evaluate(el => +getComputedStyle(el).getPropertyValue('--lv'))).toBeCloseTo(0.5, 2);
  await expect.poll(() => page.locator('.nu-macros .te-band').first().evaluate(el => +getComputedStyle(el).getPropertyValue('--lv'))).toBeGreaterThan(0.2);
  await page.locator('.tab-log').filter({visible: true}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Log a meal'})).toBeFocused();
  await tab(page, 'More').click();
  const steps = page.getByRole('region', {name: 'The first release'}).getByRole('listitem');
  await expect.poll(() => width(steps.first())).toBeCloseTo(1, 2);
  await expect.poll(() => width(steps.nth(6))).toBeCloseTo(0.12, 2);
  await page.getByRole('button', {name: /^Plans and care/}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Plans and care'})).toBeFocused();
  await tab(page, 'More').click();
  await page.getByRole('button', {name: /^Settings/}).click();
  await expect(page.locator('.se-grid')).toBeVisible();
  await page.locator('.s1-who').filter({visible: true}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.unroute('**/api/nutrition/profile');
  await page.route('**/api/nutrition/profile', route => json(route, 404, {}));
  await page.reload();
  await expect(page.locator('.s1-app--ob')).toBeVisible();
  expect(await violations()).toEqual([]);
});

test('the check for the header sees a style attribute', async ({page}) => {
  const violations = await withPolicy(page);
  await openApp(page);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<p style="color:red"></p>'));
  await expect.poll(async () => (await violations()).length).toBe(1);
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

test('a link stored under the name the tab had before still opens Body (R156)', async ({page}) => {
  await openApp(page);
  await tab(page, 'More').click();
  await page.locator('[data-act="part"][data-id="care"]').evaluate(b => { b.dataset.id = 'sleep'; });
  await page.locator('.mo-grid [data-id="sleep"]').click();
  await expect(page.getByRole('heading', {level: 1, name: 'Body'})).toBeFocused();
  await expect(tab(page, 'Body')).toHaveAttribute('aria-current', 'page');
});

test('every module of the app is kept for a start without a connection', () => {
  const root = new URL('../', import.meta.url), kept = fs.readFileSync(new URL('sw.js', root), 'utf8');
  for (const name of fs.readdirSync(new URL('js/', root))) expect(kept).toContain(`'/js/${name}'`);
});

test('the form for a track stands under More, starts at the top and is read out by its heading, which leaves with it (R149)', async ({page}) => {
  await page.setViewportSize({width: 375, height: 500});
  await page.route('**/api/data/erases', route => json(route, 200, []));
  await page.route('**/api/dependency/tracks', route => json(route, 200, {today: '2026-12-30', zone: 'Europe/Berlin', tracks: []}));
  await openApp(page);
  await openMore(page);
  await page.getByRole('button', {name: /^Dependency tracking/}).click();
  await page.getByRole('button', {name: 'Start tracking', exact: true}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Track something'})).toBeFocused();
  await expect(page.locator('#live')).toHaveText('Track something');
  await expect(tab(page, 'More')).toHaveAttribute('aria-current', 'page');
  expect(await page.locator('.s1-main').evaluate(el => el.scrollTop)).toBe(0);
  await page.locator('#dp-part').getByRole('button', {name: 'Dependency tracking', exact: true}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Dependency tracking'})).toBeFocused();
});

for (const kind of ['goal', 'habit']) {
  test(`the form for a new ${kind} stands under Goals, starts at the top and is read out by its heading`, async ({page}) => {
    await page.setViewportSize({width: 375, height: 500});
    await page.route('**/api/nutrition/weigh-ins', route => json(route, 200, []));
    await page.route('**/api/data/erases', route => json(route, 200, []));
    await page.route('**/api/goals', route => json(route, 200, {today: '2026-12-30', zone: 'Europe/Berlin', goals: [], habits: [], ended: {goals: [], habits: []}}));
    await page.route('**/api/goals/now?*', route => json(route, 200, {now: null, reason: null, days: [], used: []}));
    await page.route('**/api/goals/choices', route => json(route, 200, {kinds: [], plans: []}));
    await openApp(page);
    await tab(page, 'Goals').click();
    await page.getByRole('button', {name: `New ${kind}`, exact: true}).click();
    const heading = page.getByRole('heading', {level: 1, name: `New ${kind}`});
    await expect(heading).toBeFocused();
    await expect(page.locator('#live')).toHaveText(`New ${kind}`);
    await expect(tab(page, 'Goals')).toHaveAttribute('aria-current', 'page');
    expect(await page.locator('.s1-main').evaluate(el => el.scrollTop)).toBe(0);
    await page.locator('#go-part').getByRole('button', {name: 'Goals', exact: true}).click();
    await expect(page.getByRole('heading', {level: 1, name: 'Goals'})).toBeFocused();
  });
}
