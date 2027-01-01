import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

// The device stands in another zone than the profile, so a day or a time read in the device's zone shows.
test.use({serviceWorkers: 'block', timezoneId: 'Pacific/Auckland'});

const read = name => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const PLANS = read('plans'), RULES = read('plan-rules').rules.rules, GARMIN = read('garmin').connected, GOALS = read('goals').goals;
const NOW = '2027-01-07T06:20:00Z';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const OFFLINE = 'Plans need a connection. Nothing of a plan is kept on this device.';
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
const shift = (date, k) => new Date(Date.parse(date + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
const never = () => new Promise(() => {});

// A fake service over the answers of the real one (OverviewFixtureTest). `state` is what it answers now; `get` takes the reads over;
// `next` answers the next write: [status, body, state after it], or a function of the route.
async function setup(page, state, {rules = RULES, now = NOW, flow = false} = {}) {
  const service = {state: structuredClone(PLANS[state]), rules, get: null, next: null, sent: [], reads: 0};
  if (flow) await page.clock.install({time: new Date(now)}); else await page.clock.setFixedTime(new Date(now));
  service.is = name => { service.state = structuredClone(PLANS[name]); };
  await page.route('**/api/**', route => json(route, 404, {}));
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: 'Europe/Berlin'}));
  await page.route('**/api/data/erases', route => json(route, 200, []));
  await page.route('**/api/wearable/garmin', route => json(route, 200, GARMIN));
  await page.route('**/api/wearable/days?*', route => {
    const q = new URL(route.request().url()).searchParams, days = [];
    for (let d = q.get('from'); d <= q.get('to'); d = shift(d, 1)) days.push({date: d, savedAt: null, complete: false, night: null, napMin: null, hrv: null, bodyBattery: null, restingHeartRate: null, activities: []});
    return json(route, 200, days);
  });
  await page.route('**/api/planning', route => { service.reads++; return service.get ? service.get(route) : json(route, 200, service.state); });
  await page.route('**/api/planning/rules', route => json(route, 200, {rules: service.rules}));
  const write = route => {
    const {next} = service;
    service.next = null;
    service.sent.push({call: new URL(route.request().url()).pathname.replace('/api/planning/', ''), body: route.request().postDataJSON()});
    if (typeof next === 'function') return next(route);
    if (next?.[2]) service.is(next[2]);
    return next ? json(route, next[0], next[1]) : json(route, 500, {});
  };
  await page.route('**/api/planning/requests', write);
  await page.route('**/api/planning/plans/*/versions', write);
  return service;
}

const block = page => page.locator('#sl-part .pl-sec');
const one = page => page.locator('#wk-part');
const title = page => page.locator('#s1-h');
const live = page => page.locator('#live');
const toast = page => page.locator('.te-toast');
const sheet = page => page.getByRole('dialog');
const button = (at, name) => at.getByRole('button', {name, exact: true});
const day = (at, name) => at.locator('.pl-day').filter({has: at.page().getByRole('heading', {name})});
const tab = (page, name) => page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name, exact: true});
const show = (page, to) => page.evaluate(state => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => state}); document.dispatchEvent(new Event('visibilitychange', {bubbles: true})); }, to);

async function open(page) {
  await page.goto('/');
  await tab(page, 'Body').click();
  await expect(title(page)).toHaveText('Body');
  await expect(block(page).locator('[aria-busy]')).toHaveCount(0);
}
async function openProposal(page) {
  await open(page);
  await button(block(page), 'Open the plan').click();
  await expect(title(page)).toHaveText('Week plan');
}
async function openAsk(page) {
  await open(page);
  await button(block(page), 'Ask for a week plan').click();
  await expect(sheet(page)).toHaveAccessibleName('Ask for a week plan');
}
async function openRemove(page) {
  await open(page);
  await button(block(page), 'Remove the plan').click();
  await expect(sheet(page)).toHaveAccessibleName('Remove the plan?');
}
const unfold = (at, name) => at.locator('summary', {hasText: name}).click();
const SENT = /Sent to Claude, from Anthropic: your goals, habits, weight, sleep, training, food totals, food targets, day types, fasting windows, rules and confirmed plan\.Never sent: medication, care and dependency tracking, and goals or habits measured by them\./;

// ---------- every drawn state ----------
const noPlan = (why, more) => async page => {
  await open(page);
  const note = block(page).locator('.s1-note');
  await expect(note.getByRole('heading')).toHaveText('No week plan was written');
  await expect(note).toContainText(why);
  await expect(note).toContainText(`${more} Your confirmed plan stays as it is.`);
  await expect(button(note, 'Try again')).toBeVisible();
  await expect(button(note, 'Open plan rules')).toHaveCount(why.includes('your rule') ? 1 : 0);
  await expect(block(page).locator('.pl-day').first()).toContainText('Intervals');
};
const FOUR = 'It was written once and written again three times.';
const STATES = {
  week: {act: async page => {
    await open(page);
    await expect(block(page).locator('.pl-main > .pl-days > .pl-day h3')).toHaveText(['Thursday 7 January Today', 'Friday 8 January', 'Saturday 9 January', 'Sunday 10 January']);
    await expect(day(block(page), /^Thursday/)).toHaveAttribute('aria-current', 'date');
    await expect(day(block(page), /^Thursday/)).toContainText('Hard18:00Intervals60 min · Hard · for Run 10 km in 50 minutesTwo days after Tuesday’s strength session. Short fast parts bring the 10 km time down.');
    await expect(day(block(page), /^Friday/)).toHaveText('Friday 8 JanuaryRest');
    await expect(block(page)).toContainText('Confirmed on Sun 3 Jan at 19:05. The food targets of these days follow the plan.');
    await expect(block(page).locator('.pl-day').first().locator('.pl-rec')).toHaveCount(0);
    await expect(button(block(page), 'Plan rules')).toBeVisible();
  }},
  'week-none': {act: async page => {
    await open(page);
    await expect(block(page)).toContainText('No plan yet. Ask for one, and the AI writes it from your records. Nothing counts until you confirm it.');
    await expect(block(page)).not.toContainText('the app checks none');
  }},
  'week-norules': {state: 'week-none', rules: RULES.filter(r => !r.checked), act: async page => {
    await open(page);
    await expect(block(page)).toContainText('You have no plan rules yet, so the app checks none.');
    await button(block(page), 'Set plan rules').click();
    await expect(title(page)).toHaveText('Plan rules');
  }},
  'week-noaim': {act: async page => {
    await open(page);
    await expect(block(page).locator('.s1-note')).toHaveText('A week plan needs a goal or habitEach session says what it is for. Make one first, then ask for a plan.New goalNew habit');
    await expect(button(block(page), 'Ask for a week plan')).toHaveCount(0);
  }},
  'week-careonly': {prepare: page => page.route('**/api/goals', route => json(route, 200, GOALS)), act: async page => {
    await open(page);
    await expect(block(page).locator('.s1-note')).toContainText('A week plan needs another goal or habit');
    await expect(block(page)).toContainText('Your goals and habits are measured by a medication, a supplement or a routine: Creatine. Those are never sent to the AI, so a plan cannot be made for them.');
  }},
  'week-earlier': {state: 'week', act: async page => {
    await open(page);
    await unfold(block(page), 'Earlier this week');
    await expect(block(page).locator('summary').first()).toHaveText('Earlier this weekMonday to Wednesday, with what was recorded');
    await expect(day(block(page), /^Monday/).locator('.pl-rec')).toHaveText('Recorded: Run, 42 min, 7.1 km, 18:12');
    await expect(day(block(page), /^Tuesday/).locator('.pl-rec')).toHaveText('Recorded: Strength, 58 min, 18:36');
    await expect(day(block(page), /^Wednesday/).locator('.pl-rec')).toHaveText('Nothing recorded');
    await expect(block(page)).not.toContainText(/\b(done|missed)\b/i);
  }},
  'week-nowatch': {act: async page => {
    await open(page);
    await unfold(block(page), 'Earlier this week');
    await expect(day(block(page), /^Wednesday/).locator('.pl-rec')).toHaveText('Nothing from your watch yet');
  }},
  'week-notoday': {act: async page => {
    await open(page);
    await expect(block(page).locator('.pl-day').first()).toHaveText('Thursday 7 January TodayNo planToday’s food target follows Settings.');
    await expect(block(page)).toContainText(/Changed by you on Thu 7 Jan at \d\d:\d\d\. The earlier version stays saved\./);
  }},
  'week-next': {act: async page => { await open(page); await expect(block(page).getByRole('button', {name: /^Next week/})).toHaveText('Next week, 11 to 17 JanConfirmed. 5 sessions, 3 rest days'); }},
  next: {state: 'week-next', act: async page => {
    await open(page);
    await block(page).getByRole('button', {name: /^Next week/}).click();
    await expect(title(page)).toHaveText('Next week');
    await expect(one(page).locator('.top')).toContainText('Monday 11 January to Sunday 17 January');
    await expect(one(page).locator('.pl-day')).toHaveCount(7);
    await expect(button(one(page), 'Ask for a week plan')).toHaveCount(0);
  }},
  'week-over': {act: async page => {
    await open(page);
    const over = block(page).getByRole('region', {name: 'Rules'}).locator('.is-no');
    await expect(over).toHaveText(['!At most 5 sessions a weekOverridden by you on Wed 6 Jan at 19:40', '!No session between 21:00 and 07:00, on Monday to FridayOverridden by you on Wed 6 Jan at 19:40']);
    await expect(day(block(page), /^Thursday/)).toContainText('Changed by you on Wed 6 Jan at 19:40');
    await expect(day(block(page), /^Saturday/)).toContainText('Added by you on Wed 6 Jan at 19:40');
  }},
  'week-gone': {act: async page => {
    await open(page);
    await unfold(block(page), 'Earlier this week');
    await expect(day(block(page), /^Tuesday/)).toContainText('60 min · Hard · for a goal that is no longer there');
    await unfold(block(page), 'Built from');
    await expect(block(page)).toContainText('one that is no longer there');
    await expect(block(page)).not.toContainText('Bench press');
  }},
  removed: {act: async page => {
    await open(page);
    await expect(block(page)).toContainText('No plan from today on. Ask for one');
    await expect(block(page).locator('summary')).toHaveText('Earlier this weekMonday to Wednesday, as planned');
  }},
  ask: {state: 'week', act: async page => {
    await openAsk(page);
    await expect(sheet(page).getByRole('radio', {checked: true})).toHaveAccessibleName('This week from today Thu 7 to Sun 10 Jan');
    await expect(sheet(page).locator('.pl-sent')).toHaveText(SENT);
    await expect(sheet(page)).toContainText('Your confirmed plan stays until you confirm the new one.');
    await sheet(page).getByRole('radio', {name: /^Next week/}).check();
    await expect(sheet(page)).toContainText('Nothing counts until you confirm it.');
    await expect(sheet(page)).toContainText('Mon 11 to Sun 17 Jan');
  }},
  'ask-first': {state: 'week-none', act: async page => { await openAsk(page); await expect(sheet(page)).toContainText('Nothing counts until you confirm it.'); await expect(sheet(page).locator('.pl-sent')).toHaveText(SENT); }},
  'ask-waits': {state: 'proposal', act: async page => { await openAsk(page); await expect(sheet(page)).toContainText('A plan waits for your answer. When you ask again, that plan is dropped.'); }},
  writing: {act: async page => {
    await open(page);
    await expect(block(page).locator('.pl-writing')).toHaveText(/^Your week plan is being writtenAsked today at \d\d:\d\d\. It takes five minutes at most\. You can leave this screen: it goes on, and the plan waits for you here\.$/);
    await expect(button(block(page), 'Ask for a week plan')).toHaveCount(0);
  }},
  'writing-again': {state: 'writing', act: async page => { await open(page); await expect(block(page).getByRole('heading', {name: 'Your week plan is being written'})).toBeVisible(); await expect(block(page)).not.toContainText(/again|refused/); }},
  'writing-back': {act: async page => {
    await open(page);
    await expect(block(page).locator('.pl-writing')).toContainText('Asked today at 07:17.');
    await expect(block(page).locator('.pl-day').first()).toContainText('Intervals');
    await expect(button(block(page), 'Ask for a week plan')).toHaveCount(0);
  }},
  'proposal-waits': {state: 'proposal', act: async page => {
    await open(page);
    await expect(block(page).locator('.s1-note')).toHaveText('A plan waits for your answerMonday 11 January to Sunday 17 January. Not confirmed yet.Open the plan');
  }},
  proposal: {act: async page => {
    await openProposal(page);
    await expect(title(page)).toBeFocused();
    await expect(one(page).locator('.top')).toHaveText('BodyWeek planMonday 11 January to Sunday 17 JanuaryNot confirmed yet');
    await expect(one(page).locator('.pl-day')).toHaveCount(7);
    const rules = one(page).getByRole('region', {name: 'Rules'}), made = one(page).getByRole('region', {name: 'How it was made'});
    await expect(rules.locator('.pl-rules').first().locator('li')).toHaveText(['No two hard days in a row', 'Rest days: at least 2 a week, and always Sunday', 'At most 5 sessions a week', 'No session between 21:00 and 07:00, on Monday to Friday']);
    await expect(rules.locator('.pl-rules--soft li')).toHaveText(['Long runs on Saturday when the weather allows', 'Keep Wednesday short. I work late']);
    await expect(made.locator('.te-lines > div')).toHaveText(['Nights with recovery14 days, 13 nights', 'Activities28 days, 11 activities', 'Weigh-ins28 days, 9 weigh-ins', 'Food totals and targets14 days, 13 with meals', 'Day types and fasting windowsAs they are in Settings', 'Plan rules4 checked, 2 as guidance']);
    await expect(made).toContainText('Goals: Bench press 80 kg, Run 10 km in 50 minutes, Body weight 78 kgHabits: Train on 4 days of the week');
    await expect(made).toContainText('Written by claude-sonnet-5-6 in 1 min 52 s. It was written twice.');
  }},
  'proposal-replaces': {act: async page => { await openProposal(page); await expect(one(page).locator('.top')).toContainText('Replaces Thursday to Sunday; Monday to Wednesday stay.'); }},
  'proposal-first': {act: async page => { await openProposal(page); await expect(one(page).locator('.top')).not.toContainText('Replaces'); await expect(one(page)).toContainText('in 38 s. It was written once.'); }},
  'proposal-planned': {act: async page => { await openProposal(page); await expect(day(one(page), /^Thursday/)).toContainText('Already planned. It started before you asked, so it stays.'); }},
  'no-rule': {act: noPlan('The plan kept breaking your rule “Rest days: at least 2 a week, and always Sunday”.', `${FOUR} Each one broke the rule, so none is shown.`)},
  'no-part': {act: noPlan('The plan was not complete.', `${FOUR} A day was missing, a goal or habit was not active, or a session had a time that is not possible.`)},
  'no-answer': {act: noPlan('The AI did not answer.', 'Nothing was written.')},
  'no-slow': {act: noPlan('The AI took too long.', 'TopEnd waits 60 seconds for one answer and five minutes for the whole plan.')},
  'no-restart': {act: noPlan('The service restarted while the plan was being written.', 'What was written until then is gone.')},
  clash: {state: 'proposal-replaces', act: async (page, service) => {
    await openProposal(page);
    service.next = [409, {code: 'changed', at: '2027-01-07T06:12:00Z'}, 'clash'];
    await button(one(page), 'Confirm').click();
    await expect(block(page).locator('.s1-note')).toHaveText('Your week plan was changed on another deviceThat was today at 07:12. Your plan was not confirmed, and the present one is shown here.');
    await expect(live(page)).toContainText('Your plan was not confirmed');
    await expect(block(page)).toContainText('Changed by you on Thu 7 Jan at 07:12');
    await expect(toast(page)).toHaveCount(0);
  }},
  'week-loading': {state: 'week', prepare: (page, service) => { service.get = never; }, act: async page => {
    await page.goto('/');
    await tab(page, 'Body').click();
    await expect(block(page).locator('[aria-busy="true"]')).toHaveText('Loading the week plan');
    await expect(button(block(page), 'Plan rules')).toHaveCount(0);
  }},
  'week-failed': {state: 'week', prepare: (page, service) => { service.get = route => json(route, 500, {}); }, act: async (page, service) => {
    await open(page);
    await expect(block(page).locator('.s1-note')).toHaveText('The week plan could not load.Load again');
    await button(block(page), 'Load again').click();
    await expect(block(page).locator('.s1-note')).toBeVisible();
    service.get = null;
    await button(block(page), 'Load again').click();
    await expect(block(page).locator('.pl-day').first()).toBeVisible();
  }},
  'week-offline': {state: 'week', act: async page => {
    await open(page);
    await page.context().setOffline(true);
    await expect(block(page)).toHaveText(`Week plan${OFFLINE}`);
  }},
  remove: {state: 'week', act: async page => {
    await openRemove(page);
    await expect(sheet(page)).toContainText('This removes the plan from Thursday 7 January on.Earlier days keep their plan and their food targets. From then on the food targets follow the day types in Settings.');
  }},
};

for (const width of [375, 1440]) {
  for (const [name, {state = name, rules, prepare, act}] of Object.entries(STATES)) {
    test(`${name} at ${width}: as drawn, WCAG 2.2 AA in both palettes, under the production header`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await page.emulateMedia({reducedMotion: 'reduce'});
      const broken = await withPolicy(page), service = await setup(page, state, {rules});
      await prepare?.(page, service);
      await act(page, service);
      for (const colorScheme of ['dark', 'light']) {
        await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
        const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
        expect(result.violations.map(v => `${colorScheme} ${v.id}: ${v.nodes.map(x => x.target.join(' ')).join(', ')}`)).toEqual([]);
      }
      expect(await page.locator('.s1-main').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
      for (const box of await page.locator('.nu-part button, .nu-part summary, dialog button, dialog label').evaluateAll(all => all.filter(el => el.getClientRects().length).map(el => el.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44);
      expect(await broken()).toEqual([]);
    });
  }
}

// ---------- asking and writing ----------
const REQUEST = {id: 'r1', first: '2027-01-11', last: '2027-01-17', askedAt: NOW};

test('asking sends the week chosen once, and Body says that the plan is being written (R48, R160)', async ({page}) => {
  const service = await setup(page, 'week');
  await openAsk(page);
  await sheet(page).getByRole('radio', {name: /^Next week/}).check();
  let answer;
  service.next = route => new Promise(ok => { answer = () => { service.is('writing-back'); ok(json(route, 201, REQUEST)); }; });
  await button(sheet(page), 'Write my plan').click();
  await expect(button(sheet(page), 'Write my plan')).toHaveAttribute('aria-disabled', 'true');
  await button(sheet(page), 'Write my plan').click({force: true});
  answer();
  await expect(sheet(page)).toHaveCount(0);
  await expect(block(page).locator('.pl-writing')).toBeVisible();
  await expect(title(page)).toBeFocused();
  await expect(live(page)).toHaveText('Your week plan is being written.');
  expect(service.sent).toEqual([{call: 'requests', body: {id: expect.any(String), kind: 'week', week: 'next'}}]);
});

test('asked while another device already did: the running request shows (R166)', async ({page}) => {
  const service = await setup(page, 'week');
  await openAsk(page);
  service.next = [200, {...REQUEST, askedAt: '2027-01-07T06:17:00Z'}, 'writing-back'];
  await button(sheet(page), 'Write my plan').click();
  await expect(block(page).locator('.pl-writing')).toContainText('Asked today at 07:17.');
});

test('without an answer the sheet stays and says why; sent again it is the same request (R187)', async ({page}) => {
  const service = await setup(page, 'week-none');
  await openAsk(page);
  service.next = route => route.abort();
  await button(sheet(page), 'Write my plan').click();
  await expect(sheet(page).getByRole('alert')).toHaveText('Your plan was not asked forTopEnd can’t reach its server, and plans need a connection. Try again.');
  service.next = [201, REQUEST, 'writing'];
  await button(sheet(page), 'Write my plan').click();
  await expect(block(page).locator('.pl-writing')).toBeVisible();
  expect(service.sent[1]).toEqual(service.sent[0]);
});

test('the last goal ended meanwhile: the request says what a plan needs (R162)', async ({page}) => {
  const service = await setup(page, 'week-none');
  await openAsk(page);
  service.next = [409, {code: 'noAim', hidden: false}, 'week-noaim'];
  await button(sheet(page), 'Write my plan').click();
  await expect(sheet(page)).toContainText('A week plan needs a goal or habit');
  await button(sheet(page), 'New goal').click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(title(page)).toHaveText('New goal');
});

test('New habit leads to its form (R162)', async ({page}) => {
  await setup(page, 'week-noaim');
  await open(page);
  await button(block(page), 'New habit').click();
  await expect(title(page)).toHaveText('New habit');
});

test('on a Sunday the sheet starts on next week and names this one by its one day (R160)', async ({page}) => {
  const service = await setup(page, 'week-none', {now: '2027-01-10T09:00:00Z'});
  service.state.today = '2027-01-10';
  await openAsk(page);
  await expect(sheet(page).getByRole('radio', {checked: true})).toHaveAccessibleName('Next week Mon 11 to Sun 17 Jan');
  await expect(sheet(page).getByRole('radio', {checked: false})).toHaveAccessibleName('This week from today Sun 10 Jan');
});

test('while it is written the state is asked for every three seconds; written, it is said once and waits (R166)', async ({page}) => {
  const service = await setup(page, 'writing-back', {flow: true});
  await open(page);
  const {reads} = service;
  await page.clock.fastForward(3100);
  await expect.poll(() => service.reads).toBe(reads + 1);
  service.is('proposal');
  await page.clock.fastForward(3100);
  await expect(block(page)).toContainText('A plan waits for your answer');
  await expect(toast(page)).toContainText('Your week plan is writtenIt waits for your answer in Body.');
  await expect(live(page)).toHaveText('Your week plan is written. It waits for your answer in Body.');
  const after = service.reads;
  await page.clock.fastForward(20000);
  await page.waitForTimeout(200);
  expect(service.reads).toBe(after);
});

test('a request that ends without a plan is said once, and the control in focus keeps it (R167)', async ({page}) => {
  const service = await setup(page, 'writing-back', {flow: true});
  await open(page);
  await button(block(page), 'Change the plan').focus();
  service.is('no-slow');
  await page.clock.fastForward(3100);
  await expect(live(page)).toHaveText('No week plan was written. The AI took too long.');
  await expect(button(block(page), 'Change the plan')).toBeFocused();
});

for (const [how, leave] of [
  ['the screen is hidden', page => show(page, 'hidden')],
  ['the owner leaves', page => tab(page, 'Goals').click()],
  ['the owner signs out', async page => {
    await page.route('**/logout', route => route.fulfill({status: 204}));
    await page.locator('.s1-who').filter({visible: true}).click();
    await page.getByRole('button', {name: 'Sign out'}).click();
    await expect(page.locator('.s1-in')).toBeVisible();
  }],
]) {
  test(`the asking stops when ${how} (R166)`, async ({page}) => {
    const service = await setup(page, 'writing', {flow: true});
    await open(page);
    await leave(page);
    await page.waitForTimeout(100);
    const {reads} = service;
    for (let i = 0; i < 4; i++) await page.clock.fastForward(3100);
    await page.waitForTimeout(200);
    expect(service.reads).toBe(reads);
  });
}

test('leaving and coming back shows the same request, then the plan that came of it (R166)', async ({page}) => {
  const service = await setup(page, 'writing-back', {flow: true});
  await open(page);
  await tab(page, 'Goals').click();
  await tab(page, 'Body').click();
  await expect(block(page).locator('.pl-writing')).toContainText('Asked today at 07:17.');
  await show(page, 'hidden');
  service.is('proposal');
  await show(page, 'visible');
  await expect(block(page)).toContainText('A plan waits for your answer');
});

test('Try again asks for the same days once more (R167)', async ({page}) => {
  const service = await setup(page, 'no-rule');
  await open(page);
  service.next = route => route.abort();
  await button(block(page), 'Try again').click();
  await expect(toast(page)).toContainText('Not asked');
  service.next = [201, REQUEST, 'writing-back'];
  await button(block(page), 'Try again').click();
  await expect(block(page).locator('.pl-writing')).toBeVisible();
  await expect(live(page)).toHaveText('Your week plan is being written.');
  expect(service.sent.at(-1).body).toEqual({id: expect.any(String), kind: 'week', week: 'next'});
});

test('a read asked for before the request does not take its place (KTD12)', async ({page}) => {
  const service = await setup(page, 'week-none');
  await openAsk(page);
  let late;
  service.get = route => new Promise(ok => { late = () => ok(json(route, 200, PLANS['week-none'])); });
  await show(page, 'visible');
  await expect.poll(() => !!late).toBe(true);
  service.get = null;
  service.next = [201, REQUEST, 'writing'];
  await button(sheet(page), 'Write my plan').click();
  await expect(block(page).locator('.pl-writing')).toBeVisible();
  late();
  await page.waitForTimeout(200);
  await expect(block(page).locator('.pl-writing')).toBeVisible();
});

// ---------- the owner's answer ----------
const ANSWER = {id: expect.any(String), after: 'proposal-1', seen: 'week-2', days: null, broken: []};

test('Confirm saves the plan as it was seen, and Body shows it (R52)', async ({page}) => {
  const service = await setup(page, 'proposal-replaces');
  await openProposal(page);
  service.next = [201, {id: 'proposal', versionId: 'v'}, 'week'];
  await button(one(page), 'Confirm').click();
  await expect(title(page)).toHaveText('Body');
  await expect(toast(page)).toContainText('ConfirmedThe food targets of these days follow the plan.');
  await expect(block(page).locator('.s1-note')).toHaveCount(0);
  expect(service.sent).toEqual([{call: 'plans/proposal/versions', body: {...ANSWER, seen: PLANS['proposal-replaces'].waiting.week.about.seen, action: 'confirm'}}]);
});

test('Reject drops the plan and leaves the confirmed one (R52)', async ({page}) => {
  const service = await setup(page, 'proposal');
  await openProposal(page);
  service.next = [201, {}, 'week'];
  await button(one(page), 'Reject').click();
  await expect(toast(page)).toContainText('RejectedYour confirmed plan stays as it is.');
  expect(service.sent[0].body.action).toBe('reject');
});

test('a confirm without an answer keeps the plan, and sent again it is the same one (R187)', async ({page}) => {
  const service = await setup(page, 'proposal');
  await openProposal(page);
  service.next = route => route.abort();
  await button(one(page), 'Confirm').click();
  await expect(toast(page)).toContainText('Not confirmedTopEnd can’t reach its server, and plans need a connection. The plan still waits for your answer.');
  await expect(button(one(page), 'Confirm')).toBeFocused();
  service.next = [200, {}, 'week-next'];
  await button(one(page), 'Confirm').click();
  await expect(title(page)).toHaveText('Body');
  expect(service.sent[1]).toEqual(service.sent[0]);
});

test('a rule changed since the plan was written: it is named, and Confirm anyway names it back (R83)', async ({page}) => {
  const service = await setup(page, 'proposal');
  await openProposal(page);
  service.next = [422, {code: 'broken', broken: [{id: 'r3', words: 'At most 3 sessions a week', why: '5 sessions from Monday to Sunday. The rule allows at most 3.'}]}];
  await button(one(page), 'Confirm').click();
  await expect(one(page).locator('.pl-act')).toContainText('A rule is brokenThis breaks your rule “At most 3 sessions a week”. 5 sessions from Monday to Sunday. The rule allows at most 3.');
  service.next = [201, {}, 'week-next'];
  await button(one(page), 'Confirm anyway').click();
  await expect(toast(page)).toContainText('The plan keeps that you overrode a rule.');
  expect(service.sent.map(s => s.body.broken)).toEqual([[], ['r3']]);
});

test('Remove the plan is asked once and removes it from today on (R177)', async ({page}) => {
  const service = await setup(page, 'week');
  await openRemove(page);
  await button(sheet(page), 'Keep the plan').click();
  await expect(button(block(page), 'Remove the plan')).toBeFocused();
  await button(block(page), 'Remove the plan').click();
  service.next = [500, {}];
  await button(sheet(page), 'Remove the plan').click();
  await expect(sheet(page).getByRole('alert')).toContainText('The plan was not removed');
  service.next = [201, {}, 'removed'];
  await button(sheet(page), 'Remove the plan').click();
  await expect(toast(page)).toContainText('RemovedThe food targets follow Settings from now on.');
  await expect(block(page)).toContainText('No plan from today on.');
  expect(service.sent[1]).toEqual(service.sent[0]);
  expect(service.sent[1]).toEqual({call: 'plans/week/versions', body: {id: expect.any(String), after: 'week-2', seen: 'week-2', action: 'remove', days: null, broken: []}});
});

test('a removal of a plan that is gone removes nothing and shows the present one (R178)', async ({page}) => {
  const service = await setup(page, 'week');
  await openRemove(page);
  service.next = [404, {code: 'gone'}, 'removed'];
  await button(sheet(page), 'Remove the plan').click();
  await expect(block(page).locator('.s1-note')).toHaveText('Your week plan was changed on another deviceYour plan was not removed, and the present one is shown here.');
  await tab(page, 'Goals').click();
  await tab(page, 'Body').click();
  await expect(block(page).locator('.s1-note')).toHaveCount(0);
});

test('today’s day plan goes with the week, and the question says so (R180)', async ({page}) => {
  await setup(page, 'day-confirmed');
  await openRemove(page);
  await expect(sheet(page)).toContainText('Today’s confirmed day plan goes too.');
});

test('a plan answered on another device is no longer there when the app comes back into view (R178)', async ({page}) => {
  const service = await setup(page, 'proposal');
  await openProposal(page);
  service.is('week');
  await show(page, 'visible');
  await expect(one(page).locator('.s1-note')).toHaveText('This plan is no longer thereOpen Body');
});

// ---------- what is data, and what stays where ----------
test('markup in a name, a kind, a reason or a rule is shown as text', async ({page}) => {
  const service = await setup(page, 'week-over'), mark = '<img src=x onerror="window.__ran = 1">';
  const [s] = service.state.days[3].sessions;
  Object.assign(s, {kind: `Kind ${mark}`, reason: `Reason ${mark}`});
  for (const a of service.state.aims) Object.assign(a, a.aim.kind === 'goal' ? {name: `Goal ${mark}`} : {text: `Habit ${mark}`});
  Object.assign(service.state.confirmed[0].about, {model: `Model ${mark}`});
  service.state.confirmed[0].about.rules[0].words = `Rule ${mark}`;
  await open(page);
  await unfold(block(page), 'Built from');
  for (const what of ['Kind', 'Reason', 'Goal', 'Habit', 'Model', 'Rule']) await expect(block(page)).toContainText(`${what} ${mark}`);
  await expect(page.locator('#sl-part img')).toHaveCount(0);
  expect(await page.evaluate(() => window.__ran)).toBeUndefined();
});

test('a fold stays open over a redraw, and the today that has training shows it (R182)', async ({page}) => {
  const service = await setup(page, 'week');
  await open(page);
  await unfold(block(page), 'Earlier this week');
  service.is('today-recorded');
  await show(page, 'visible');
  await expect(day(block(page), /^Thursday/).locator('.pl-rec')).toHaveText('Recorded: Walk, 24 min, 1.9 km, 06:45');
  await expect(day(block(page), /^Monday/)).toBeVisible();
  await expect(block(page).locator('#pl-fold-earlier')).toBeFocused();
});

test('nothing of a plan is in the storage of the device (R187)', async ({page}) => {
  await setup(page, 'week-next');
  await open(page);
  const kept = await page.evaluate(async () => {
    const out = [JSON.stringify({...localStorage}), JSON.stringify({...sessionStorage})];
    for (const {name} of await indexedDB.databases()) {
      const db = await new Promise((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = no; });
      for (const store of db.objectStoreNames) out.push(JSON.stringify(await new Promise(ok => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => ok(r.result); })));
      db.close();
    }
    for (const key of await caches.keys()) for (const r of await (await caches.open(key)).keys()) out.push(r.url);
    return out.join('\n');
  });
  expect(kept).not.toMatch(/Intervals|Long run|Mobility|planning|claude-sonnet/);
});

for (const how of ['reset', 'forget']) {
  test(`after ${how === 'reset' ? 'a sign-out' : 'an erase or an undo'} no plan is held (R187)`, async ({page}) => {
    const service = await setup(page, 'proposal');
    await openProposal(page);
    service.get = never;
    const held = await page.evaluate(async name => {
      const week = await import('/js/week.js'), plans = await import('/js/plans.js');
      week[name]();
      return {all: plans.known().all, text: document.querySelector('#wk-part').textContent};
    }, how);
    expect(held.all).toBeNull();
    if (how === 'forget') expect(held.text).not.toContain('Mobility');
  });
}

test('without a profile Body says so and shows no week plan', async ({page}) => {
  const service = await setup(page, 'week');
  service.get = route => json(route, 409, {code: 'noZone'});
  await open(page);
  await expect(block(page)).toHaveCount(0);
});
