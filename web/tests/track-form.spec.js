import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

test.use({serviceWorkers: 'block', timezoneId: 'Pacific/Auckland'});

const FIXTURE = JSON.parse(fs.readFileSync(new URL('./fixtures/dependency.json', import.meta.url), 'utf8'));
const NOW = '2026-12-30T12:20:00Z', ZONE = 'Europe/Berlin';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const HELP = 'TopEnd only measures. It gives no treatment and can’t help in an emergency.';
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});

// A fake service over the contract's answers. `next` answers the next write: [status, body], or a function of the route.
async function setup(page, change = () => {}) {
  await page.clock.setFixedTime(new Date(NOW));
  const service = {all: structuredClone(FIXTURE.tracks), places: structuredClone(FIXTURE.places), next: null, sent: []};
  change(service);
  await page.route('**/api/**', route => json(route, 404, {}));
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: ZONE}));
  await page.route('**/api/data/erases', route => json(route, 200, []));
  await page.route('**/api/dependency/places', route => json(route, 200, service.places));
  await page.route(/\/api\/dependency\/tracks(\/|$|\?)/, route => {
    const {pathname} = new URL(route.request().url()), method = route.request().method(), {next} = service;
    if (method === 'GET') return json(route, 200, pathname.endsWith('/uses') ? FIXTURE.uses[pathname.split('/').at(-2)] || [] : service.all);
    service.next = null;
    service.sent.push([`${method} ${pathname}`, route.request().postDataJSON()]);
    if (!next) return method === 'DELETE' ? route.fulfill({status: 204}) : json(route, 201, {id: 'x', versionId: 'y'});
    return typeof next === 'function' ? next(route) : json(route, ...next);
  });
  return service;
}

const part = page => page.locator('#dp-part');
const button = (page, name) => part(page).getByRole('button', {name, exact: true});
const field = (page, name) => part(page).getByLabel(name);
const live = page => page.locator('#live');
const toast = page => page.locator('.te-toast');
const title = page => page.locator('#s1-h');
const sheet = page => page.getByRole('dialog');
const tab = (page, name) => page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name, exact: true});

async function toScreen(page) {
  await tab(page, 'More').click();
  await page.getByRole('button', {name: /^Dependency tracking/}).click();
  await expect(title(page)).toHaveText(/Dependency tracking|Track something|Change/);
}
async function open(page) {
  await page.goto('/');
  await toScreen(page);
  await expect(part(page).locator('[aria-busy]')).toHaveCount(0);
}
const newTrack = async page => { await open(page); await button(page, 'Track something else').click(); await expect(title(page)).toHaveText('Track something'); };
const toCut = page => part(page).getByRole('radio', {name: 'Cut it down'}).check();

const STATES = {
  'track-new': async page => {
    await newTrack(page);
    await expect(title(page)).toBeFocused();
    await expect(part(page).locator('.s1-note').first()).toContainText(HELP);
    await expect(field(page, 'Name')).toHaveAccessibleDescription('It shows on the dependency screen only. Today and messages say “private entry”.');
    await expect(part(page).getByRole('radio', {name: 'Stop it'})).toBeChecked();
    await expect(field(page, 'Free since')).toHaveValue('2026-12-30');
    await expect(field(page, 'Time')).toHaveValue('13:20');
    await expect(field(page, /^Milestones of your own/)).toHaveAccessibleDescription('In days, with a comma between them. 1 day, 1 week, 30, 90 and 365 days are there already.');
    await expect(field(page, 'Your maximum')).toHaveCount(0);
  },
  'track-new-cut': async page => {
    await newTrack(page);
    await field(page, 'Name').fill('Coffee');
    await toCut(page);
    await expect(part(page).getByRole('radio', {name: 'Cut it down'})).toBeFocused();
    await expect(field(page, 'Name')).toHaveValue('Coffee');
    await expect(field(page, 'Free since')).toHaveCount(0);
    await expect(field(page, /^Milestones/)).toHaveCount(0);
    await expect(field(page, 'Your maximum')).toHaveValue('');
    await expect(part(page).getByRole('radio', {name: 'Week'})).toBeChecked();
    await expect(part(page)).toContainText('TopEnd does not suggest a maximum. A week runs from Monday to Sunday.');
  },
  'track-errors': async page => {
    await newTrack(page);
    await toCut(page);
    await field(page, 'Your maximum').fill('0');
    await button(page, 'Start tracking').click();
    await expect(field(page, 'Name')).toBeFocused();
    await expect(field(page, 'Name')).toHaveAccessibleDescription(/Give it a name\.$/);
    await expect(field(page, 'Your maximum')).toHaveAccessibleDescription(/Enter more than 0\. To count towards none, choose Stop it\.$/);
    await expect(live(page)).toHaveText('Some fields need your attention.');
  },
  'track-change': async page => {
    await open(page);
    await button(page, 'Change Alcohol').click();
    await expect(title(page)).toHaveText('Change: Alcohol');
    await expect(part(page).getByRole('radio', {name: 'Stop it'})).toHaveCount(0);
    await expect(field(page, 'Name')).toHaveValue('Alcohol');
    await expect(field(page, /^Unit/)).toHaveValue('drinks');
    await expect(field(page, 'Your maximum')).toHaveValue('6');
    await expect(part(page)).toContainText('A new maximum counts from this period on. Earlier periods keep theirs.');
  },
  'track-end': async page => {
    await open(page);
    await button(page, 'Finish or stop Cigarettes').click();
    await expect(sheet(page)).toContainText('It moves under Ended, at the end of this screen, and is not counted any further.');
    await expect(sheet(page)).toContainText('Everything saved for it stays, in your export too. You can start it again from there.');
  },
  'track-remove': async page => {
    await open(page);
    await button(page, 'Remove Cigarettes').click();
    await expect(sheet(page)).toContainText('It goes from every screen.');
    await expect(sheet(page)).toContainText('TopEnd keeps it saved, and in your export, until you erase dependency tracking in Settings.');
  },
};
for (const [state, act] of Object.entries(STATES)) for (const width of [375, 1440]) for (const colorScheme of ['dark', 'light']) {
  test(`${state} at ${width}, ${colorScheme}: as drawn, WCAG 2.2 AA, 44 px targets (R46, R147, R158)`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
    const violations = await withPolicy(page);
    await setup(page);
    await act(page);
    expect(await page.locator('#dp-part button:visible, #dp-part input:not([type="radio"]):visible, dialog button').evaluateAll(all => all.filter(el => el.getBoundingClientRect().height < 44).map(el => el.id || el.textContent))).toEqual([]);
    expect(await page.evaluate(() => { const main = document.querySelector('.s1-main'); return main.scrollWidth <= main.clientWidth; })).toBe(true);
    expect((await new AxeBuilder({page}).withTags(WCAG).analyze()).violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
    expect(await violations()).toEqual([]);
  });
}

test('a track to stop goes out with its start as a moment in the owner’s zone and its own milestones (R46, R146)', async ({page}) => {
  const service = await setup(page);
  await newTrack(page);
  await field(page, 'Name').fill(' Coffee ');
  await field(page, 'Free since').fill('2026-12-28');
  await field(page, 'Time').fill('09:15');
  await field(page, /^Milestones/).fill('14, 60');
  await button(page, 'Start tracking').click();
  await expect(title(page)).toHaveText('Dependency tracking');
  await expect(toast(page)).toContainText('Tracking startedLog a use here, or from Today as a private entry.');
  expect(service.sent).toEqual([['POST /api/dependency/tracks', {id: expect.any(String), versionId: expect.any(String), version: {kind: 'stop', from: '2026-12-28T08:15:00.000Z', name: 'Coffee', unit: null, own: [14, 60]}}]]);
});

test('a track to cut down goes out with the maximum and its period, and a double press sends once (R147)', async ({page}) => {
  const service = await setup(page);
  await newTrack(page);
  await toCut(page);
  await field(page, 'Name').fill('Coffee');
  await field(page, /^Unit/).fill('cups');
  await field(page, 'Your maximum').fill('2,5');
  await part(page).getByRole('radio', {name: 'Day'}).check();
  await button(page, 'Start tracking').dblclick();
  await expect(toast(page)).toContainText('Tracking started');
  expect(service.sent.map(([, body]) => body.version)).toEqual([{kind: 'cut', from: null, name: 'Coffee', unit: 'cups', max: 2.5, per: 'day'}]);
});

test('each wrong field of a track to stop is named (R46, R146)', async ({page}) => {
  const service = await setup(page);
  await newTrack(page);
  await field(page, 'Name').fill('Coffee');
  for (const [name, value, text] of [['Free since', '', 'Pick a day and a time.'], ['Free since', '2026-12-31', 'That time is still ahead.']]) {
    await field(page, name).fill(value);
    await button(page, 'Start tracking').click();
    await expect(field(page, name)).toHaveAccessibleDescription(new RegExp(`${text}$`));
    await expect(field(page, 'Time')).toHaveAccessibleDescription(new RegExp(`${text}$`));
  }
  await field(page, 'Free since').fill('2026-12-29');
  for (const [value, text] of [['0', 'Enter whole days, such as 14, 60.'], ['1.5', 'Enter whole days, such as 14, 60.'], ['7', '1 week is there already.'], ['14, 14', '14 days is there already.']]) {
    await field(page, /^Milestones/).fill(value);
    await button(page, 'Start tracking').click();
    await expect(field(page, /^Milestones/)).toHaveAccessibleDescription(new RegExp(`${text}$`));
    await expect(field(page, /^Milestones/)).toBeFocused();
  }
  expect(service.sent).toEqual([]);
});

test('a change names neither the kind nor the start, and nothing goes out when nothing changed (R46, R147)', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await button(page, 'Change Alcohol').click();
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Nothing changed');
  expect(service.sent).toEqual([]);
  await button(page, 'Change Alcohol').click();
  await field(page, 'Your maximum').fill('4');
  service.all.tracks[1].max = 4;
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('SavedThe change is in place.');
  await expect(part(page)).toContainText('of 4 drinks this week');
  expect(service.sent).toEqual([['POST /api/dependency/tracks/t2/versions', {versionId: expect.any(String), version: {name: 'Alcohol', unit: 'drinks', max: 4, per: 'week'}}]]);
});

test('without an answer the entries stay, a repeat goes out under the same ids, and a changed one takes the first back', async ({page}) => {
  const service = await setup(page);
  await newTrack(page);
  await field(page, 'Name').fill('Coffee');
  for (let i = 0; i < 2; i++) {
    service.next = route => route.abort('connectionrefused');
    await button(page, 'Start tracking').click();
    await expect(part(page).getByRole('alert')).toContainText('Could not saveTopEnd can’t reach its server. Your entries stay here.');
    await expect(field(page, 'Name')).toHaveValue('Coffee');
  }
  expect(service.sent[0]).toEqual(service.sent[1]);
  await field(page, 'Name').fill('Tea');
  await button(page, 'Start tracking').click();
  await expect(toast(page)).toContainText('Tracking started');
  expect(service.sent.slice(2).map(([path]) => path)).toEqual([`DELETE /api/dependency/tracks/${service.sent[0][1].id}`, 'POST /api/dependency/tracks']);
  expect(service.sent[3][1].id).not.toBe(service.sent[0][1].id);
});

test('a field the service refuses is named, and a track that is gone says so', async ({page}) => {
  const service = await setup(page);
  await open(page);
  await button(page, 'Change Alcohol').click();
  for (const [code, text] of [['max', 'Enter more than 0. To count towards none, choose Stop it.'], ['gone', 'This was removed on another device.'], ['other', 'TopEnd did not accept it. Your entries stay here.']]) {
    await field(page, 'Name').fill(`Wine ${code}`);
    service.next = [422, {code}];
    await button(page, 'Save the change').click();
    await expect(part(page).getByRole('alert')).toContainText(text);
  }
});

test('a lost connection keeps what is typed and the focus; Cancel and another screen drop it (R149)', async ({page}) => {
  await setup(page);
  await newTrack(page);
  await field(page, 'Name').fill('Coffee');
  await page.context().setOffline(true);
  await expect(page.locator('.s1-off')).toBeVisible();
  await expect(field(page, 'Name')).toHaveValue('Coffee');
  await expect(field(page, 'Name')).toBeFocused();
  await page.context().setOffline(false);
  await expect(page.locator('.s1-off')).toHaveCount(0);
  await button(page, 'Cancel').click();
  await expect(title(page)).toHaveText('Dependency tracking');
  await button(page, 'Track something else').click();
  await expect(field(page, 'Name')).toHaveValue('');
  await field(page, 'Name').fill('Coffee');
  await tab(page, 'Today').click();
  await expect(title(page)).toHaveText('Today');
  expect(await page.content()).not.toContain('Coffee');
  await toScreen(page);
  await expect(title(page)).toHaveText('Dependency tracking');
});

test('a save that fails after the owner left names nothing there, and the form waits under Dependency tracking (R149)', async ({page}) => {
  const service = await setup(page);
  let go;
  const held = new Promise(ok => { go = ok; });
  await newTrack(page);
  await field(page, 'Name').fill('Coffee');
  service.next = async route => { await held; return json(route, 503, {}); };
  await button(page, 'Start tracking').click();
  await expect(button(page, 'Saving')).toBeVisible();
  await tab(page, 'Today').click();
  go();
  await expect(toast(page)).toContainText('Not savedWhat you typed is still there under Dependency tracking.');
  expect(await page.content()).not.toContain('Coffee');
  await toScreen(page);
  await expect(field(page, 'Name')).toHaveValue('Coffee');
});

for (const how of ['a sign-out', 'an answer 401']) {
  test(`${how} with the form open closes it and leaves nothing typed behind`, async ({page}) => {
    const service = await setup(page);
    await page.route('**/logout', route => route.fulfill({status: 204}));
    await newTrack(page);
    await field(page, 'Name').fill('Coffee');
    if (how === 'a sign-out') {
      await page.locator('.s1-who').filter({visible: true}).click();
      await page.getByRole('button', {name: 'Sign out'}).click();
    } else {
      service.next = [401, {}];
      await button(page, 'Start tracking').click();
    }
    await expect(page.locator('.s1-in')).toBeVisible();
    expect(await page.content()).not.toContain('Coffee');
    expect(await page.evaluate(() => import('/js/track-form.js').then(f => f.isOpen()))).toBe(false);
  });
}

// ---------- nothing of it anywhere else ----------
test('Today, More, Settings, every message and the live region find neither the name, the unit nor the amount of a track (R149)', async ({page}) => {
  const service = await setup(page, s => { Object.assign(s.all.tracks[1], {name: 'Quibble', unit: 'florps'}); s.all.tracks[0].name = 'Zanzibar'; });
  const seen = [], look = async where => { const html = await page.content(); seen.push(...(html.match(/Quibble|florps|Zanzibar|7[.,]25/g) || []).map(hit => `${where}: ${hit}`)); expect(await page.title() + page.url()).not.toMatch(/Quibble|florps|Zanzibar/); };
  await open(page);
  await button(page, 'Change Quibble').click();
  await field(page, 'Your maximum').fill('7.25');
  await button(page, 'Save the change').click();
  await expect(toast(page)).toContainText('Saved');
  await button(page, 'Log a use: Quibble').click();
  await sheet(page).getByLabel('How much, in florps').fill('7.25');
  await sheet(page).getByRole('button', {name: 'Save'}).click();
  await expect(live(page)).toContainText('Quibble');
  await tab(page, 'Today').click();
  await look('Today');
  for (const next of [null, [503, {}], [422, {code: 'before'}]]) {
    await page.getByRole('button', {name: 'Private entry', exact: true}).click();
    await sheet(page).getByRole('radio', {name: 'Second'}).check();
    await look('the sheet');
    await sheet(page).getByLabel('How much').fill('7.25');
    service.next = next;
    await sheet(page).getByRole('button', {name: 'Save'}).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(toast(page)).toContainText(!next ? 'SavedOne private entry.' : next[0] === 503 ? 'Kept on this device' : 'Not savedOne private entry was not accepted.');
    await look(`Today after ${next?.[0] || 201}`);
  }
  await expect(page.getByRole('region', {name: 'Not sent yet'}).locator('.s1-row')).toHaveCount(2);
  await page.getByRole('button', {name: 'Send Private entry'}).first().click();
  await expect(live(page)).toHaveText('Sent: Private entry.');
  await look('Today after Send');
  await page.getByRole('button', {name: 'Discard Private entry'}).click();
  await expect(live(page)).toHaveText('Discarded: Private entry.');
  await look('Today after Discard');
  await tab(page, 'More').click();
  await look('More');
  await page.getByRole('button', {name: /^Settings/}).click();
  await expect(title(page)).toHaveText('Settings');
  await look('Settings');
  await page.reload();
  await look('after a reload');
  expect(seen).toEqual([]);
});
