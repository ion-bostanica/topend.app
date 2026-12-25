// Writes kit-due.json: the invented plans of docs/design/kit/step3/data.js and what its rules list
// for 60 days around the drawing's day. Run from api/: node src/test/java/app/topend/api/care/domain/kit-due.mjs
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';

process.env.TZ = 'UTC';
const Real = Date, now = Real.UTC(2026, 11, 23, 13, 20);
globalThis.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } };
const kit = new URL('../../../../../../../../../docs/design/kit/step3/data.js', import.meta.url);
const {PLANS, TODAY, shift, itemsOn, doseOn} = await import(kit);
const days = Array.from({length: 60}, (_, i) => shift(TODAY, i - 35)).map(date => ({date,
  items: itemsOn(PLANS, date).map(it => [it.plan.id, it.part, it.at, doseOn(it.v, date) ?? null])}));
const sha256 = createHash('sha256').update(readFileSync(kit)).digest('hex');
writeFileSync(new URL('kit-due.json', import.meta.url), JSON.stringify({sha256, today: TODAY, plans: PLANS, days}, null, 1) + '\n');
