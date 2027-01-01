import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {withPolicy} from './csp.js';

// The device stands in another zone than the profile, so a day or a time read in the device's zone shows.
test.use({serviceWorkers: 'block', timezoneId: 'Pacific/Auckland'});

const read = name => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const PLANS = read('plans'), RULES = read('plan-rules').rules.rules, GARMIN = read('garmin').connected, GOALS = read('goals').goals;
const TODAY = '2027-01-07', NOW = '2027-01-07T06:20:00Z';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const OFFLINE = 'Plans need a connection. Nothing of a plan is kept on this device.';
const json = (route, status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
const shift = (date, k) => new Date(Date.parse(date + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
const never = () => new Promise(() => {});
const SENT = /Sent to Claude, from Anthropic: your goals, habits, weight, sleep, training, food totals, food targets, day types, fasting windows, rules and confirmed plan\.Never sent: medication, care and dependency tracking, and goals or habits measured by them\. TopEnd puts your medication, supplements and routines into the day plan itself\./;
const LATE = {id: 'r4', words: 'No session between 21:00 and 07:00, on Monday to Friday', why: 'Run on Thursday 7 January is at 21:30, for 40 minutes.'};

const item = (name, part, {time = null, amount = null, unit = null, note = null, steps = 0} = {}) => ({plan: name, versionId: `${name}-1`, kind: steps ? 'routine' : 'medication', name, amount, unit, part, parts: 1, time, note, steps: Array.from({length: steps}, (_, i) => ({id: `s${i}`, text: `Step ${i}`})), mark: null});
const ITEMS = [item('Cetirizine', 'morning', {time: '07:30', amount: 10, unit: 'mg'}), item('Vitamin D', 'morning', {amount: 1, unit: 'tablet', note: 'with breakfast'}), item('Morning skin care', 'morning', {steps: 3}), item('Creatine', 'midday', {amount: 5, unit: 'g'}), item('Evening skin care', 'evening', {steps: 4}), item('Magnesium', 'bedtime', {amount: 300, unit: 'mg'}), item('Teeth', 'bedtime', {time: '22:15', steps: 3})];
const NEEDED = [{plan: 'ibu', versionId: 'ibu-1', kind: 'medication', name: 'Ibuprofen', amount: 400, unit: 'mg', steps: [], offered: true, notOffered: null, lastUse: null, uses: []}];

// A fake service over the answers of the real one (OverviewFixtureTest). `state` is what it answers now; `get` takes the reads of the plans over and
// `care` those of one day; `next` answers the next write: [status, body, state after it], or a function of the route. A day's food target follows its plan.
async function setup(page, state, {rules = RULES, now = NOW, flow = false, items = ITEMS} = {}) {
  const service = {state: structuredClone(PLANS[state]), rules, items, get: null, care: null, next: null, settings: null, broken: [], sent: [], checked: [], reads: 0};
  if (flow) await page.clock.install({time: new Date(now)}); else await page.clock.setFixedTime(new Date(now));
  service.is = name => { service.state = structuredClone(PLANS[name]); };
  const span = route => { const q = new URL(route.request().url()).searchParams, out = []; for (let d = q.get('from'); d <= q.get('to'); d = shift(d, 1)) out.push(d); return out; };
  await page.route('**/api/**', route => json(route, 404, {}));
  await page.route('**/api/me', route => json(route, 200, {email: 'owner@example.com'}));
  await page.route('**/api/nutrition/profile', route => json(route, 200, {zone: 'Europe/Berlin'}));
  await page.route('**/api/nutrition/settings', route => service.settings ? service.settings(route) : json(route, 200, {current: {week: ['easy', 'hard', 'rest', 'easy', 'rest', 'hard', 'rest']}, defaults: []}));
  await page.route('**/api/nutrition/days?*', route => json(route, 200, span(route).map(date => ({date, meals: []}))));
  await page.route('**/api/nutrition/targets?*', route => json(route, 200, span(route).map(date => {
    const type = service.state.days.find(d => d.date === date)?.type;
    return {date, dayType: type || 'rest', dayTypeSource: type ? 'plan' : 'settings', fast: false, kcal: {hard: 3150, easy: 2750}[type] || 2450, proteinG: 160, carbsG: 300, fatG: 80, activityKcal: 300, activitySource: 'planned', plannedActivityKcal: 300, recordedActivityKcal: 0, dayComplete: false, weightKg: 80, weightDate: '2027-01-02'};
  })));
  await page.route('**/api/data/erases', route => json(route, 200, []));
  await page.route('**/api/wearable/garmin', route => json(route, 200, GARMIN));
  await page.route('**/api/wearable/days?*', route => json(route, 200, span(route).map(date => ({date, savedAt: null, complete: false, night: null, napMin: null, hrv: null, bodyBattery: null, restingHeartRate: null, activities: []}))));
  await page.route('**/api/care/days?*', route => {
    const days = span(route);
    if (days.length === 1 && service.care) return service.care(route);
    return json(route, 200, {today: service.state.today, zone: 'Europe/Berlin', firstDay: '2026-12-01', next: null, days: days.map(date => ({date, items: service.items, asNeeded: NEEDED}))});
  });
  await page.route('**/api/planning', route => { service.reads++; return service.get ? service.get(route) : json(route, 200, service.state); });
  await page.route('**/api/planning/rules', route => json(route, 200, {rules: service.rules}));
  await page.route('**/api/planning/check', route => {
    const {days} = route.request().postDataJSON();
    service.checked.push(days);
    return json(route, 200, {broken: service.broken.length ? service.broken : days.some(d => d.sessions.some(s => s.start === '21:30')) ? [LATE] : []});
  });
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

const block = page => page.locator('#td-part .pl-today');
const view = page => page.locator('#dy-part');
const title = page => page.locator('#s1-h');
const live = page => page.locator('#live');
const toast = page => page.locator('.te-toast');
const sheet = page => page.getByRole('dialog');
const note = at => at.locator('.s1-note');
const act = page => view(page).locator('.pl-act');
const button = (at, name) => at.getByRole('button', {name, exact: true});
const partOf = (page, name) => view(page).locator('.pl-part').filter({has: page.getByRole('heading', {name, exact: true})});
const tab = (page, name) => page.getByRole('navigation', {name: 'Main'}).filter({visible: true}).getByRole('button', {name, exact: true});
const show = (page, to) => page.evaluate(state => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => state}); document.dispatchEvent(new Event('visibilitychange', {bubbles: true})); }, to);

async function open(page) {
  await page.goto('/');
  await expect(page.locator('#td-part .td-days')).toBeVisible();
  await expect(block(page).locator('[aria-busy]')).toHaveCount(0);
}
async function openDay(page) {
  await open(page);
  await block(page).getByRole('button', {name: /^Open (the|my) day plan$/}).click();
  await expect(title(page)).toHaveText('My day');
  await expect(view(page).locator('[aria-busy]')).toHaveCount(0);
}
async function openAsk(page) {
  await open(page);
  await block(page).getByRole('button', {name: /^Plan my day/}).click();
  await expect(sheet(page)).toHaveAccessibleName('Plan my day');
}
const press = (page, name) => button(view(page), name).click();

// ---------- every drawn state ----------
const noPlan = why => async (page, service) => {
  const end = service.state.outcomes;
  service.state.outcomes = {};
  await openAsk(page);
  service.next = route => { service.state.outcomes = end; return json(route, 201, {id: 'r', first: TODAY, last: TODAY, askedAt: NOW}); };
  await button(sheet(page), 'Plan my day').click();
  const said = view(page).locator('.s1-note[role="status"]');
  await expect(said.getByRole('heading')).toHaveText('No day plan was written');
  await expect(said).toContainText(why);
  await expect(said).toContainText('Your week plan stays as it is.');
  await expect(button(said, 'Try again')).toBeVisible();
  await expect(button(said, 'Open plan rules')).toHaveCount(why.includes('your rule') ? 1 : 0);
};
const STATES = {
  today: {state: 'week', act: async page => {
    await open(page);
    await expect(block(page)).toHaveText('Today’s trainingHard day18:00Intervals60 min · Hard · for Run 10 km in 50 minutesTwo days after Tuesday’s strength session. Short fast parts bring the 10 km time down.Plan my dayWeek plan');
    await button(block(page), 'Open the week plan in Body').click();
    await expect(title(page)).toHaveText('Body');
    await tab(page, 'Today').click();
    await expect(block(page)).toContainText('Intervals');
  }},
  'today-rest': {act: async page => { await open(page); await expect(block(page)).toHaveText('Today’s trainingRest dayNo session today, from your week plan.Plan my dayWeek plan'); }},
  'today-none': {state: 'week-none', act: async page => { await open(page); await expect(block(page)).toHaveText('Today’s trainingNo plan for today.Plan my day'); }},
  'today-noaim': {state: 'week-noaim', act: async page => { await open(page); await expect(block(page)).toHaveText('Today’s trainingA plan needs a goal or habitEach session says what it is for. Make one first, then ask for a plan.New goalNew habit'); }},
  'today-careonly': {state: 'week-careonly', prepare: page => page.route('**/api/goals', route => json(route, 200, GOALS)), act: async page => {
    await open(page);
    await expect(block(page)).toContainText('A plan needs another goal or habit');
    await expect(block(page)).toContainText('measured by a medication, a supplement or a routine: Creatine. Those are never sent to the AI');
    await expect(button(block(page), 'Plan my day')).toHaveCount(0);
  }},
  'today-recorded': {act: async page => {
    await open(page);
    await expect(block(page).locator('.pl-rec')).toHaveText('Recorded: Walk, 24 min, 1.9 km, 06:45');
    await expect(block(page)).toContainText('Intervals');
    await expect(block(page)).not.toContainText(/\b(done|missed)\b/i);
  }},
  'today-writing': {state: 'day-writing', act: async page => {
    await open(page);
    await expect(block(page).locator('.pl-writing')).toHaveText('Your day plan is being writtenAsked today at 07:20. It takes five minutes at most. You can leave this screen: it goes on, and the plan waits for you here.');
    await expect(block(page)).toContainText('Intervals');
    await expect(block(page).getByRole('button')).toHaveText(['Week plan']);
  }},
  'today-waits': {state: 'day', act: async page => {
    await open(page);
    await expect(note(block(page))).toHaveText('Your day plan waits for your answerNot confirmed yet.Open the day planAsk again');
    await expect(block(page).locator('.te-tag')).toHaveText('Hard day');
  }},
  'today-confirmed': {state: 'day-confirmed', act: async page => {
    await open(page);
    await expect(block(page).getByRole('button')).toHaveText(['Open my day plan', 'Plan my day again', 'Week plan']);
    await expect(block(page)).toContainText('Easy day18:00Run40 min · Easy');
  }},
  'today-loading': {state: 'week', prepare: (page, service) => { service.get = never; }, act: async page => {
    await page.goto('/');
    await expect(block(page).locator('[aria-busy="true"]')).toHaveText('Loading today’s training');
    await expect(page.locator('#td-part')).toContainText('Cetirizine');
  }},
  'today-failed': {state: 'week', prepare: (page, service) => { service.get = route => json(route, 500, {}); }, act: async (page, service) => {
    await open(page);
    await expect(note(block(page))).toHaveText('Today’s training could not load.Load again');
    await expect(page.locator('#td-part')).toContainText('Cetirizine');
    await button(block(page), 'Load again').click();
    await expect(note(block(page))).toBeVisible();
    service.get = null;
    await button(block(page), 'Load again').click();
    await expect(block(page)).toContainText('Intervals');
  }},
  'today-offline': {state: 'week', act: async page => {
    await open(page);
    await page.context().setOffline(true);
    await expect(block(page)).toHaveText(`Today’s training${OFFLINE}`);
  }},
  'day-ask': {state: 'week', act: async page => {
    await openAsk(page);
    await expect(sheet(page)).toContainText('The AI writes a plan for the rest of today. It may make today easier or harder than your week plan, and says why.');
    await expect(sheet(page).locator('.pl-sent')).toHaveText(SENT);
    await expect(sheet(page)).toContainText('Nothing counts until you confirm it.');
    await expect(sheet(page)).not.toContainText('the app checks none');
  }},
  'day-writing': {state: 'week', act: async (page, service) => {
    await openAsk(page);
    service.next = [201, {id: 'r', first: TODAY, last: TODAY, askedAt: NOW}, 'day-writing'];
    await button(sheet(page), 'Plan my day').click();
    await expect(title(page)).toHaveText('My day');
    await expect(title(page)).toBeFocused();
    await expect(view(page).locator('.pl-writing')).toContainText('Asked today at 07:20.');
    await expect(live(page)).toHaveText('Your day plan is being written.');
    expect(service.sent).toEqual([{call: 'requests', body: {id: expect.any(String), kind: 'day'}}]);
  }},
  day: {act: async page => {
    await openDay(page);
    await expect(title(page)).toBeFocused();
    await expect(view(page).locator('.top')).toHaveText('TodayMy dayThursday 7 JanuaryEasy dayNot confirmed yet');
    await expect(note(view(page)).first()).toHaveText('Changed from your weekRun, easy, 40 min instead of Intervals, hard, 60 min.Why: You slept 5:10 h and your recovery is below your usual range.');
    await expect(act(page)).toHaveText('Is this your day?Today’s food target changes from Hard to Easy. Today changes in your week plan too.ConfirmEditReject');
    await expect(view(page).locator('.pl-part > h3')).toHaveText(['Morning', 'Midday', 'Evening', 'Bedtime']);
    await expect(partOf(page, 'Morning').locator('li')).toHaveText(['07:30Cetirizine10 mg · from your plans', 'Any timeVitamin D1 tablet, with breakfast · from your plans', 'Any timeMorning skin care3 steps · from your plans']);
    await expect(partOf(page, 'Evening').locator('li')).toHaveText(['18:00Run40 min · Easy · for Run 10 km in 50 minutesEasy, and at the same time of day as planned.', 'Any timeEvening skin care4 steps · from your plans']);
    await expect(partOf(page, 'Bedtime').locator('li')).toHaveText(['22:15Teeth3 steps · from your plans', 'Any timeMagnesium300 mg · from your plans']);
    await expect(view(page).getByRole('region', {name: 'Rules'}).locator('.pl-rules').first().locator('li')).toHaveCount(4);
    await expect(view(page).getByRole('region', {name: 'How it was made'})).toContainText('Your week planConfirmed');
  }},
  'day-keeps': {act: async page => {
    await openDay(page);
    await expect(view(page).locator('.pl-main')).toContainText('Today stays as it is in your week plan.');
    await expect(act(page)).toContainText('Today’s food target stays that of a Hard day.Confirm');
  }},
  'day-noweek': {act: async page => {
    await openDay(page);
    await expect(view(page).locator('.pl-main')).toContainText('You have no week plan, so this plan is for today only.');
    await expect(act(page)).toContainText('Today’s food target changes from Easy to Hard.Confirm');
  }},
  'day-rest': {act: async page => {
    await openDay(page);
    await expect(view(page).locator('.pl-none')).toHaveText('No session today.');
    await expect(partOf(page, 'Evening').locator('li')).toHaveCount(1);
  }},
  'day-bare': {state: 'day', items: [], act: async page => {
    await openDay(page);
    await expect(view(page)).toContainText('You have no medication, supplement or routine for today.');
    await expect(view(page).locator('.pl-part > h3')).toHaveText(['Evening']);
  }},
  'day-planned': {act: async page => {
    await openDay(page);
    await expect(view(page).locator('.top')).toContainText('Hard day');
    await expect(note(view(page)).first()).toHaveText('Changed from your weekAdded: Mobility, easy, 20 min.Why: You slept 5:10 h and the hard session is already planned, so only a short, easy session is added.');
    await expect(partOf(page, 'Morning').locator('li').first()).toContainText('07:00Intervals60 min · Hard');
    await expect(partOf(page, 'Morning').locator('li').first()).toContainText('Already planned. It started before you asked, so it stays.');
  }},
  'day-confirmed': {act: async page => {
    await openDay(page);
    await expect(view(page).getByText('Confirmed on Thu 7 Jan at 07:20. Today’s food target is that of an Easy day.')).toBeVisible();
    await expect(note(view(page)).first()).toContainText('Run, easy, 40 min instead of Intervals, hard, 60 min.');
    await expect(view(page).locator('.pl-side').first()).toContainText('Marks for medication and routines are made on Today.');
  }},
  'day-change': {state: 'day-confirmed', act: async page => {
    await openDay(page);
    await press(page, 'Change the plan');
    await expect(button(view(page), 'Change Run, Thursday 7 January at 18:00')).toBeFocused();
    await expect(view(page).locator('.top')).toContainText('Your change is not confirmed yet');
    await expect(act(page)).toContainText('Change your day?Today’s food target stays that of an Easy day.Confirm the changeDiscard the change');
  }},
  'day-remove': {state: 'day-confirmed', act: async page => {
    await openDay(page);
    await press(page, 'Remove the plan');
    await expect(sheet(page)).toHaveAccessibleName('Remove today’s plan?');
    await expect(sheet(page)).toContainText('Your week plan has no plan for today then. The other days stay.Today’s food target then follows the day type in Settings: Easy.');
  }},
  'day-clash': {state: 'day', act: async (page, service) => {
    await openDay(page);
    service.next = [409, {code: 'changed', at: '2027-01-07T06:12:00Z'}, 'day-clash'];
    await press(page, 'Confirm');
    await expect(note(view(page)).first()).toHaveText('Your plan for today was changed on another deviceThat was today at 07:12. Your plan was not confirmed, and the present one is shown here.');
    await expect(partOf(page, 'Evening').locator('li').first()).toContainText('17:00Run');
    await expect(view(page)).toContainText('You changed this plan yourself.');
    await expect(live(page)).toContainText('Your plan was not confirmed');
    await expect(toast(page)).toHaveCount(0);
  }},
  'day-edit': {state: 'day', act: async page => {
    await openDay(page);
    await press(page, 'Edit');
    await expect(button(view(page), 'Done editing')).toBeFocused();
    await expect(view(page).locator('.pl-ses').getByRole('button')).toHaveText(['Change', 'Remove']);
    await expect(view(page).locator('.pl-item button')).toHaveCount(0);
    await expect(button(view(page), 'Add a session')).toBeVisible();
  }},
  'day-breaks': {act: async page => {
    await openDay(page);
    await expect(act(page)).toContainText(`A rule is brokenThis breaks your rule “${LATE.words}”. ${LATE.why}You can confirm anyway.`);
    await expect(partOf(page, 'Bedtime').locator('li').first()).toContainText('21:30Run40 min · Easy · for Run 10 km in 50 minutesChanged by you today at 07:20');
    await expect(view(page)).toContainText('You changed this plan yourself.');
    await expect(button(view(page), 'Confirm anyway')).toBeVisible();
  }},
  'day-norule': {act: noPlan('The plan kept breaking your rule “No two hard days in a row”.')},
  'day-noanswer': {act: noPlan('The AI did not answer.')},
  'day-nocare': {state: 'day', prepare: (page, service) => { service.care = route => json(route, 500, {}); }, act: async (page, service) => {
    await openDay(page);
    await expect(view(page)).toContainText('Medication and care could not loadYour sessions are here. The medication, supplements and routines of today are missing.');
    await expect(partOf(page, 'Evening').locator('li')).toHaveCount(1);
    await expect(button(view(page), 'Confirm')).toBeVisible();
    service.care = null;
    await press(page, 'Load again');
    await expect(partOf(page, 'Morning').locator('li')).toHaveCount(3);
    service.care = route => json(route, 500, {});
    await show(page, 'visible');
    await expect(view(page)).toContainText('Medication and care could not load');
  }},
};

for (const width of [375, 1440]) {
  for (const [name, {state = name, items, prepare, act: steps}] of Object.entries(STATES)) {
    test(`${name} at ${width}: as drawn, WCAG 2.2 AA in both palettes, under the production header`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await page.emulateMedia({reducedMotion: 'reduce'});
      const broken = await withPolicy(page), service = await setup(page, state, {items});
      await prepare?.(page, service);
      await steps(page, service);
      for (const colorScheme of ['dark', 'light']) {
        await page.emulateMedia({colorScheme, reducedMotion: 'reduce'});
        const result = await new AxeBuilder({page}).withTags(WCAG).analyze();
        expect(result.violations.map(v => `${colorScheme} ${v.id}: ${v.nodes.map(x => x.target.join(' ')).join(', ')}`)).toEqual([]);
      }
      expect(await page.locator('.s1-main').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
      for (const box of await page.locator('.nu-part button, .nu-part summary, dialog button').evaluateAll(all => all.filter(el => el.getClientRects().length).map(el => el.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44);
      expect(await broken()).toEqual([]);
    });
  }
}

// ---------- what stands in the day ----------
test('saved items have no control in the plan and an as-needed plan is not listed (R75, R179)', async ({page}) => {
  await setup(page, 'day-confirmed');
  await openDay(page);
  await press(page, 'Change the plan');
  await expect(view(page).locator('.pl-item')).toHaveCount(7);
  await expect(view(page).locator('.pl-item').locator('button, input, a')).toHaveCount(0);
  await expect(view(page)).not.toContainText('Ibuprofen');
});

test('a dose changed after the plan was confirmed is shown changed, when it is opened and when the app comes back (R179)', async ({page}) => {
  const service = await setup(page, 'day-confirmed');
  await openDay(page);
  await expect(partOf(page, 'Morning')).toContainText('1 tablet, with breakfast');
  await press(page, 'Today');
  service.items = ITEMS.map(x => x.name === 'Vitamin D' ? {...x, amount: 2} : x);
  await button(block(page), 'Open my day plan').click();
  await expect(partOf(page, 'Morning')).toContainText('2 tablets, with breakfast');
  service.items = ITEMS.map(x => x.name === 'Vitamin D' ? {...x, amount: 3, part: 'evening', time: '19:00'} : x);
  await show(page, 'visible');
  await expect(partOf(page, 'Evening').locator('li')).toContainText(['Run', '3 tablets, with breakfast', 'Evening skin care']);
  await expect(partOf(page, 'Morning')).not.toContainText('Vitamin D');
});

test('markup in an item, a kind or a reason is shown as text', async ({page}) => {
  const mark = '<img src=x onerror="window.__ran = 1">', service = await setup(page, 'day', {items: [item(`Item ${mark}`, 'morning', {amount: 1, unit: 'mg', note: `Note ${mark}`})]});
  service.state.waiting.day.about.reason = `Why ${mark}`;
  service.state.waiting.day.days[0].sessions[0].kind = `Kind ${mark}`;
  await openDay(page);
  for (const what of ['Item', 'Note', 'Why', 'Kind']) await expect(view(page)).toContainText(`${what} ${mark}`);
  await expect(view(page).locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => window.__ran)).toBeUndefined();
});

for (const [what, sessions, words] of [
  ['one left out', [{kind: 'Intervals', minutes: 60, effort: 'hard'}], 'Left out: Swim, easy, 30 min.'],
  ['all left out', [], 'No session instead of Intervals, hard, 60 min and Swim, easy, 30 min.'],
  ['another time', [{kind: 'Intervals', minutes: 60, effort: 'hard', start: '17:00'}, {kind: 'Swim', minutes: 30, effort: 'easy'}], /week\s*Intervals, hard, 60 min, at another time\./],
  ['another time and one added', [{kind: 'Intervals', minutes: 60, effort: 'hard', start: '12:00'}, {kind: 'Swim', minutes: 30, effort: 'easy'}, {kind: 'Mobility', minutes: 20, effort: 'easy'}], 'Added: Mobility, easy, 20 min. Intervals, hard, 60 min, at another time.'],
  ['another time and one left out', [{kind: 'Intervals', minutes: 60, effort: 'hard', start: '12:00'}], 'Left out: Swim, easy, 30 min. Intervals, hard, 60 min, at another time.'],
  ['one more that is alike', [{kind: 'Intervals', minutes: 60, effort: 'hard'}, {kind: 'Swim', minutes: 30, effort: 'easy'}, {kind: 'Swim', minutes: 30, effort: 'easy', start: '20:00'}], 'Added: Swim, easy, 30 min.'],
]) {
  test(`the change from the week names what differs: ${what} (R180)`, async ({page}) => {
    const service = await setup(page, 'day'), now = service.state.days.find(d => d.date === TODAY), [one] = now.sessions, full = s => ({...one, start: '18:00', ...s});
    now.sessions = [full({}), full({kind: 'Swim', minutes: 30, effort: 'easy'})];
    Object.assign(service.state.waiting.day.days[0], {sessions: sessions.map(full)});
    await openDay(page);
    await expect(note(view(page)).first()).toContainText(words);
  });
}

// ---------- asking and writing ----------
test('a day plan that waits can be opened and answered when no goal or habit is left and today has no plan (R176)', async ({page}) => {
  const service = await setup(page, 'week-noaim');
  service.state.waiting = structuredClone(PLANS.day.waiting);
  await open(page);
  await expect(note(block(page))).toContainText(['Your day plan waits for your answer', 'A plan needs a goal or habit']);
  await button(block(page), 'Open the day plan').click();
  await expect(title(page)).toHaveText('My day');
  service.next = [201, {}, 'week-noaim'];
  await press(page, 'Reject');
  await expect(title(page)).toHaveText('Today');
  await expect(block(page)).not.toContainText('waits for your answer');
  expect(service.sent[0].body.action).toBe('reject');
});

test('a proposal that waits is named before it is dropped, and a confirmed plan stays until the new one is confirmed (R176)', async ({page}) => {
  const service = await setup(page, 'day');
  service.state.confirmed = structuredClone(PLANS['day-confirmed'].confirmed);
  await open(page);
  await button(block(page), 'Ask again').click();
  await expect(sheet(page)).toContainText('A day plan waits for your answer. When you ask again, that plan is dropped.');
  await expect(sheet(page)).toContainText('Your confirmed day plan stays until you confirm the new one.');
});

test('asked while another device already did: the running request shows (R166)', async ({page}) => {
  const service = await setup(page, 'week');
  await openAsk(page);
  service.next = [200, PLANS['day-writing'].running.day, 'day-writing'];
  await button(sheet(page), 'Plan my day').click();
  await expect(view(page).locator('.pl-writing')).toBeVisible();
});

test('without an answer the sheet stays and says why; sent again it is the same request (R187)', async ({page}) => {
  const service = await setup(page, 'week');
  await openAsk(page);
  service.next = route => route.abort();
  await button(sheet(page), 'Plan my day').click();
  await expect(sheet(page).getByRole('alert')).toHaveText('Your plan was not asked forTopEnd can’t reach its server, and plans need a connection. Try again.');
  service.next = [201, PLANS['day-writing'].running.day, 'day-writing'];
  await button(sheet(page), 'Plan my day').click();
  await expect(view(page).locator('.pl-writing')).toBeVisible();
  expect(service.sent[1]).toEqual(service.sent[0]);
});

test('written while the owner is on Today: it is said once and waits there (R166)', async ({page}) => {
  const service = await setup(page, 'day-writing', {flow: true});
  await open(page);
  const {reads} = service;
  await page.clock.fastForward(3100);
  await expect.poll(() => service.reads).toBe(reads + 1);
  service.is('day');
  await page.clock.fastForward(3100);
  await expect(block(page)).toContainText('Your day plan waits for your answer');
  await expect(toast(page)).toContainText('Your day plan is writtenIt waits for your answer on Today.');
  await expect(live(page)).toHaveText('Your day plan is written. It waits for your answer on Today.');
  const after = service.reads;
  await page.clock.fastForward(20000);
  await page.waitForTimeout(200);
  expect(service.reads).toBe(after);
});

test('a request that ends without a plan is said once on both screens, and Try again asks once more (R167)', async ({page}) => {
  const service = await setup(page, 'day-writing', {flow: true});
  await open(page);
  await button(block(page), 'Open the week plan in Body').focus();
  service.is('day-noanswer');
  await page.clock.fastForward(3100);
  await expect(live(page)).toHaveText('No day plan was written. The AI did not answer.');
  await expect(button(block(page), 'Open the week plan in Body')).toBeFocused();
  service.next = route => route.abort();
  await button(block(page), 'Try again').click();
  await expect(toast(page)).toContainText('Not asked');
  service.next = [201, PLANS['day-writing'].running.day, 'day-writing'];
  await button(block(page), 'Try again').click();
  await expect(title(page)).toHaveText('My day');
  await expect(view(page).locator('.pl-writing')).toBeVisible();
});

test('a confirmed day plan stays in view and can be removed while another one is written or when none was (R177)', async ({page}) => {
  const service = await setup(page, 'day-confirmed');
  service.state.outcomes = PLANS['day-noanswer'].outcomes;
  await openDay(page);
  await expect(view(page)).toContainText('No day plan was written');
  await expect(button(view(page), 'Remove the plan')).toBeVisible();
  service.state.outcomes = {};
  service.state.running = PLANS['day-writing'].running;
  await show(page, 'visible');
  await expect(view(page).locator('.pl-writing')).toBeVisible();
  await expect(button(view(page), 'Remove the plan')).toBeVisible();
  await expect(button(view(page), 'Plan my day again')).toHaveCount(0);
});

// ---------- the owner's answer ----------
test('AE22: a day plan that makes today easy changes today in the week and the food target of today, not of yesterday (R180, R181)', async ({page}) => {
  const service = await setup(page, 'day');
  await page.goto('/');
  await tab(page, 'Nutrition').click();
  await expect(page.locator('#nu-part .nu-sub')).toContainText('Hard day, from your plan');
  await tab(page, 'Today').click();
  await button(block(page), 'Open the day plan').click();
  service.next = [201, {id: 'day', versionId: 'v'}, 'day-confirmed'];
  await press(page, 'Confirm');
  await expect(toast(page)).toContainText('ConfirmedToday in your week plan is the same.');
  await expect(title(page)).toBeFocused();
  await expect(view(page)).toContainText('Confirmed on Thu 7 Jan at 07:20.');
  expect(service.sent).toEqual([{call: 'plans/day/versions', body: {id: expect.any(String), after: 'day-1', seen: 'week-2', action: 'confirm', days: null, broken: []}}]);
  await tab(page, 'Body').click();
  await expect(page.locator('#sl-part .pl-day').first()).toContainText('Thursday 7 January TodayEasy18:00Run40 min');
  await tab(page, 'Nutrition').click();
  await expect(page.locator('#nu-part .nu-sub')).toContainText('Easy day, from your plan');
  await page.locator('#nu-part .te-day').nth(4).click();
  await expect(page.locator('#nu-part .nu-sub')).toContainText('Hard day, from your plan');
});

test('AE27: a hard run that started before the plan was asked for stays, without a control, and today stays a Hard day (R175)', async ({page}) => {
  await setup(page, 'day-planned', {now: '2027-01-07T18:00:00Z'});
  await openDay(page);
  await press(page, 'Edit');
  await expect(view(page).locator('.te-tag').first()).toHaveText('Hard day');
  const stays = view(page).locator('.pl-ses').first();
  await expect(stays).toContainText('07:00Intervals');
  await expect(stays.getByRole('button')).toHaveCount(0);
  await expect(act(page)).toContainText('Today’s food target stays that of a Hard day.');
});

test('Reject drops the plan, leads to Today and says what stays (R52)', async ({page}) => {
  const service = await setup(page, 'day');
  await openDay(page);
  service.next = [201, {}, 'week'];
  await press(page, 'Reject');
  await expect(title(page)).toHaveText('Today');
  await expect(toast(page)).toContainText('RejectedYour week plan stays as it is.');
  await expect(block(page)).toContainText('Intervals');
  expect(service.sent[0].body.action).toBe('reject');
});

test('a confirm without an answer keeps the plan, and sent again it is the same one (R187)', async ({page}) => {
  const service = await setup(page, 'day');
  await openDay(page);
  service.next = route => route.abort();
  await press(page, 'Confirm');
  await expect(toast(page)).toContainText('Not confirmedTopEnd can’t reach its server, and plans need a connection. The plan still waits for your answer.');
  await expect(button(view(page), 'Confirm')).toBeFocused();
  service.next = [200, {}, 'day-confirmed'];
  await press(page, 'Confirm');
  await expect(toast(page)).toContainText('Confirmed');
  expect(service.sent[1]).toEqual(service.sent[0]);
});

test('a rule changed since the plan was written: it is named, and Confirm anyway names it back (R83)', async ({page}) => {
  const service = await setup(page, 'day');
  await openDay(page);
  service.next = [422, {code: 'broken', broken: [LATE]}];
  await press(page, 'Confirm');
  await expect(act(page)).toContainText(`This breaks your rule “${LATE.words}”.`);
  service.next = [201, {}, 'day-confirmed'];
  await press(page, 'Confirm anyway');
  await expect(toast(page)).toContainText('Confirmed');
  expect(service.sent.map(s => s.body.broken)).toEqual([[], ['r4']]);
});

test('Remove the plan is asked once, leads to Today and leaves the other days (R177)', async ({page}) => {
  const service = await setup(page, 'day-confirmed');
  await openDay(page);
  await press(page, 'Remove the plan');
  await button(sheet(page), 'Keep the plan').click();
  await expect(button(view(page), 'Remove the plan')).toBeFocused();
  await press(page, 'Remove the plan');
  service.next = [500, {}];
  await button(sheet(page), 'Remove the plan').click();
  await expect(sheet(page).getByRole('alert')).toContainText('The plan was not removed');
  service.next = [201, {}, 'week-notoday'];
  await button(sheet(page), 'Remove the plan').click();
  await expect(title(page)).toHaveText('Today');
  await expect(toast(page)).toContainText('RemovedToday’s food target follows Settings now.');
  await expect(block(page)).toContainText('No plan for today.');
  expect(service.sent[1]).toEqual(service.sent[0]);
  expect(service.sent[0]).toEqual({call: 'plans/day/versions', body: {id: expect.any(String), after: 'day-2', seen: 'day-2', action: 'remove', days: null, broken: []}});
});

test('without the day types of Settings the sentences go without them', async ({page}) => {
  const service = await setup(page, 'day-noweek');
  service.settings = route => json(route, 500, {});
  await openDay(page);
  await expect(act(page)).toContainText('Today’s food target is then that of a Hard day.');
});

// ---------- changing the sessions ----------
const change = async (page, start) => {
  await view(page).getByRole('button', {name: /^Change Run/}).click();
  await page.locator('#ses-time').fill(start);
  await page.locator('#ses-save').click();
};

test('an edit of a plan that waits is saved with it, and a rule it breaks is named above the answer (R174, R83)', async ({page}) => {
  const service = await setup(page, 'day');
  await openDay(page);
  await press(page, 'Edit');
  service.next = [201, {}, 'day-breaks'];
  await change(page, '21:30');
  await expect(sheet(page)).toHaveCount(0);
  await expect(act(page)).toContainText('A rule is broken');
  await expect(live(page)).toContainText('Changed. This breaks your rule');
  expect(service.sent[0].body).toMatchObject({action: 'edit', after: 'day-1', days: [{date: TODAY, sessions: [{start: '21:30', kind: 'Run', reason: null}]}]});
  service.next = [201, {}, 'day-confirmed'];
  await press(page, 'Confirm anyway');
  await expect(toast(page)).toContainText('Confirmed');
  expect(service.sent[1].body).toMatchObject({action: 'confirm', after: 'day-2', broken: ['r4']});
});

test('a change of a confirmed plan waits here until it is confirmed, is named on Today, and is saved as a new version (R174)', async ({page}) => {
  const service = await setup(page, 'day-confirmed');
  await openDay(page);
  await press(page, 'Change the plan');
  await change(page, '17:00');
  await expect(view(page)).toContainText('You changed this plan yourself.');
  await expect(view(page)).toContainText('Changed by you today at 07:20');
  expect(service.sent).toEqual([]);
  await press(page, 'Today');
  await expect(note(block(page))).toHaveText('Your change to today is not confirmed yetYour confirmed plan counts until you confirm the change.Open the change');
  await expect(block(page)).toContainText('18:00Run');
  await button(block(page), 'Open the change').click();
  service.next = [201, {}, 'day-clash'];
  await press(page, 'Confirm the change');
  await expect(toast(page)).toContainText('ConfirmedToday in your week plan is the same.');
  await expect(view(page).locator('.te-tag').nth(1)).toHaveText('Confirmed');
  expect(service.sent[0].body).toMatchObject({action: 'change', after: 'day-2', seen: 'day-2', days: [{date: TODAY, sessions: [{start: '17:00'}]}]});
});

test('a session is removed and one added; Discard leaves the plan as it was, and a confirm without a change saves nothing', async ({page}) => {
  const service = await setup(page, 'day-confirmed');
  await openDay(page);
  await press(page, 'Change the plan');
  await view(page).getByRole('button', {name: /^Remove Run/}).click();
  await expect(view(page).locator('.pl-none').first()).toHaveText('No session today.');
  await expect(button(view(page), 'Add a session')).toBeFocused();
  await expect(act(page)).toContainText('Today’s food target changes from Easy to Rest. Today changes in your week plan too.');
  await press(page, 'Discard the change');
  await expect(toast(page)).toContainText('DiscardedYour day plan stays as it was.');
  await expect(view(page).locator('.pl-ses')).toContainText('Run');
  await press(page, 'Change the plan');
  await press(page, 'Confirm the change');
  await expect(toast(page)).toContainText('Nothing changed');
  expect(service.sent).toEqual([]);
});

test('a change that was saved while its answer was lost is not taken for another device (R178)', async ({page}) => {
  const service = await setup(page, 'day-confirmed');
  await openDay(page);
  await press(page, 'Change the plan');
  await change(page, '17:00');
  service.next = route => {
    const {id} = route.request().postDataJSON(), {sessions} = PLANS['day-clash'].days.find(d => d.date === TODAY);
    service.is('day-clash');
    service.state.confirmed.find(p => p.about.kind === 'day').about.versionId = id;
    service.state.days.find(d => d.date === TODAY).sessions = sessions.map(s => ({...s, start: '17:00'}));
    return route.abort();
  };
  await press(page, 'Confirm the change');
  await expect(toast(page)).toContainText('Your change is still here.');
  await press(page, 'Confirm the change');
  await expect(toast(page)).toContainText('ConfirmedToday in your week plan is the same.');
  await expect(view(page)).not.toContainText('another device');
  expect(service.sent).toHaveLength(1);
});

test('a change is dropped and said so when today was set by something else meanwhile (R178, R180)', async ({page}) => {
  const service = await setup(page, 'day-confirmed');
  await openDay(page);
  await press(page, 'Change the plan');
  await change(page, '17:00');
  service.is('clash');
  await show(page, 'visible');
  await expect(note(view(page)).first()).toHaveText('Your plan for today was changedYour change was not confirmed, and the present one is shown here.');
  await expect(view(page)).toContainText('No day plan yet.');
  await press(page, 'Today');
  await expect(note(block(page))).toHaveCount(0);
});

test('a change left open goes when a newer day plan is confirmed (R180)', async ({page}) => {
  const service = await setup(page, 'day-confirmed');
  await openDay(page);
  await press(page, 'Change the plan');
  await change(page, '17:00');
  service.state.waiting = structuredClone(PLANS.day.waiting);
  await show(page, 'visible');
  await expect(view(page).locator('.te-tag').nth(1)).toHaveText('Not confirmed yet');
  service.next = [201, {}, 'day-clash'];
  await press(page, 'Confirm');
  await expect(toast(page)).toContainText('Confirmed');
  await expect(view(page).locator('.te-tag').nth(1)).toHaveText('Confirmed');
});

// ---------- midnight ----------
for (const [state, what] of [['day', 'an unconfirmed plan is gone'], ['day-confirmed', 'a confirmed one no longer stands as today’s']]) {
  test(`when midnight passes on the day plan ${what}, and a new one is offered (R176)`, async ({page}) => {
    const service = await setup(page, state, {flow: true, now: '2027-01-07T22:59:00Z'});
    await openDay(page);
    service.state = {...structuredClone(PLANS.week), today: '2027-01-08', confirmed: structuredClone(PLANS[state].confirmed)};
    await page.clock.fastForward(61000);
    await expect(view(page).locator('.top')).toHaveText('TodayMy dayFriday 8 January');
    await expect(view(page)).toContainText('No day plan yet.');
    await expect(view(page)).not.toContainText('Run, easy');
    await press(page, 'Plan my day');
    await expect(sheet(page)).toHaveAccessibleName('Plan my day');
  });
}

test('when midnight passes and the plans cannot be read, yesterday’s do not stay (R176)', async ({page}) => {
  const service = await setup(page, 'day', {flow: true, now: '2027-01-07T22:59:00Z'});
  await openDay(page);
  service.get = route => json(route, 500, {});
  await page.clock.fastForward(61000);
  await expect(view(page)).not.toContainText('Run, easy');
  await expect(note(view(page))).toHaveText('Your day plan could not load.Load again');
});

// ---------- what stays where ----------
test('an answer that holds no plans counts as a failed read, and the rest of Today still shows', async ({page}) => {
  const service = await setup(page, 'week');
  service.get = route => json(route, 200, []);
  await page.goto('/');
  await expect(note(block(page))).toHaveText('Today’s training could not load.Load again');
  await expect(page.locator('#td-part')).toContainText('Cetirizine');
  await expect(page.locator('#td-part')).toContainText('Log weight');
  service.get = null;
  await button(block(page), 'Load again').click();
  await expect(block(page)).toContainText('Intervals');
});

test('without a connection the day plan says that plans need one and shows nothing of it (R187)', async ({page}) => {
  await setup(page, 'day-confirmed');
  await openDay(page);
  await page.context().setOffline(true);
  await expect(view(page)).toHaveText(`TodayMy dayThursday 7 January${OFFLINE}`);
});

test('nothing of a day plan is in the storage of the device (R187)', async ({page}) => {
  await setup(page, 'day');
  await openDay(page);
  const kept = await page.evaluate(async () => {
    const out = [JSON.stringify({...localStorage}), JSON.stringify({...sessionStorage})];
    for (const {name} of await indexedDB.databases()) {
      const db = await new Promise((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = no; });
      for (const store of db.objectStoreNames) out.push(JSON.stringify(await new Promise(ok => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => ok(r.result); })));
      db.close();
    }
    return out.join('\n');
  });
  expect(kept).toContain('Cetirizine');
  expect(kept).not.toMatch(/Intervals|same time of day|planning|claude-sonnet/);
});

test('after an erase of any part the plan and the items are dropped and read again', async ({page}) => {
  const service = await setup(page, 'day');
  await openDay(page);
  service.get = never;
  const text = await page.evaluate(async () => {
    const [week, day] = await Promise.all([import('/js/week.js'), import('/js/day-plan.js')]);
    week.forget('care');
    day.forget('care');
    return document.querySelector('#dy-part').textContent;
  });
  expect(text).not.toMatch(/Run|Cetirizine/);
  await expect(view(page).locator('[aria-busy]')).toBeVisible();
});

test('without a profile Today says so and shows no training', async ({page}) => {
  const service = await setup(page, 'week');
  service.get = route => json(route, 409, {code: 'noZone'});
  await page.goto('/');
  await expect(page.locator('#td-part .td-days')).toBeVisible();
  await expect(block(page)).toHaveCount(0);
});
