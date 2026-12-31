const DB = 'topend';
const STORE = 'unsent';
const LISTS = 'lists';
// The lists kept for an opening without a connection: what is due by plan, the habits ticked by hand, and the places of the private tracks, without a name or a unit. Each goes with the erase of its part.
const LAST = 'last';
export const HABITS = 'habits', PLACES = 'places';
const LISTS_OF = {care: [LAST], goals: [HABITS], dependency: [PLACES], all: [LAST, HABITS, PLACES]};
export const MEALS = ['photo', 'typed'];
// Entries: one line per thing, sent again under the same id. Each kind belongs to a part of the owner's data and goes with its erase.
const PART_OF = {mark: 'care', use: 'care', weigh: 'targets', tick: 'goals', number: 'goals', session: 'goals', private: 'dependency'};
export const ENTRIES = Object.keys(PART_OF);
// With device storage off a capture is kept here, until the app closes.
const unstored = new Map();

function open() {
  return new Promise((ok, no) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => { for (const name of [STORE, LISTS]) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, {keyPath: 'id'}); };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });
}

async function run(mode, fn, store = STORE) {
  const db = await open();
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction(store, mode);
      const out = fn(tx.objectStore(store));
      tx.oncomplete = () => ok(out && 'result' in out ? out.result : undefined);
      tx.onerror = () => no(tx.error);
      tx.onabort = () => no(tx.error);
    });
  } finally {
    db.close();
  }
}

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

// Entries and the list are read and written one after another, so two quick taps never work from the same line.
let turn = Promise.resolve();
function inTurn(fn) {
  const out = turn.then(fn);
  turn = out.catch(() => {});
  return out;
}

// A meal: {kind, photo or text, takenAt, pendingId}. An entry: see keepEntry; the answer is then the line, or null when none is left.
export async function keep(capture) {
  if (ENTRIES.includes(capture.kind)) return keepEntry(capture);
  const record = {
    id: capture.pendingId || newId(),
    kind: capture.kind,
    photo: capture.kind === 'photo' ? capture.photo : null,
    text: capture.kind === 'typed' ? capture.text : '',
    takenAt: capture.takenAt,
    keptAt: new Date().toISOString(),
  };
  try {
    await run('readwrite', s => s.put(record));
    unstored.delete(record.id);
  } catch {
    unstored.set(record.id, {...record, unstored: true});
  }
  return record;
}

// kinds: which captures to list, MEALS or ENTRIES; all of them without it.
export async function list(kinds) {
  const stored = await run('readonly', s => s.getAll()).catch(() => []), held = [...unstored.values()];
  const newer = r => held.some(u => u.id === r.id || (u.about && u.about === r.about));
  return [...(stored || []).filter(r => !newer(r)), ...held].filter(r => !kinds || kinds.includes(r.kind)).sort((a, b) => a.keptAt.localeCompare(b.keptAt));
}

export async function get(id) {
  return unstored.get(id) || run('readonly', s => s.get(id));
}

export async function discard(id) {
  const had = unstored.delete(id);
  try {
    await run('readwrite', s => s.delete(id));
  } catch (e) {
    if (!had) throw e;
  }
}

export async function resend(id, send) {
  const record = await get(id);
  if (!record) return false;
  const sent = await send(record);
  if (sent) await discard(id);
  return sent;
}

// ---------- entries: one line per thing ----------
const plain = x => JSON.stringify(x ?? null, (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
const back = line => !line.doubt && !line.sent && plain(line.state) === plain(line.before);

// Changes the line that `match` finds into next(line); null takes it away. next(null) when there is none.
function amend(match, next) {
  return inTurn(async () => {
    const held = [...unstored.values()].find(match) || null;
    let line = null;
    const turnInto = was => {
      line = next(was);
      if (line) delete line.unstored;
      return line;
    };
    try {
      await run('readwrite', s => {
        const all = s.getAll();
        all.onsuccess = () => {
          const found = all.result.filter(match);
          turnInto(held || found[0] || null);
          for (const r of found) if (!line || r.id !== line.id) s.delete(r.id);
          if (line) s.put(line);
        };
      });
      if (held) unstored.delete(held.id);
    } catch {
      const stored = held ? null : await run('readonly', s => s.getAll()).then(all => all.find(match), () => null);
      turnInto(held || stored || null);
      if (held) unstored.delete(held.id);
      if (line) {
        line = {...line, unstored: true};
        unstored.set(line.id, line);
      }
    }
    return line;
  });
}

// about: the item on its day, the use, the date weighed, the habit's day, the number, the session or the private use. state: what the owner set; before: what the service holds; null for nothing.
// after: the id of this device's last record the service took for it. detail: what else the send and the list need.
// A line that was sent without an answer may be held by the service, so the next state gets an id of its own and names it.
function keepEntry({kind, about, state = null, before = null, after = null, takenAt, detail = null}) {
  return amend(r => r.kind === kind && r.about === about, was => {
    const line = {id: newId(), kind, about, state, before, after, detail, takenAt, keptAt: new Date().toISOString(), sent: false, doubt: false, prev: null, refused: ''};
    if (was?.refused) Object.assign(line, {doubt: was.doubt, prev: was.prev});
    else if (was) {
      line.before = was.before;
      if (was.sent) Object.assign(line, {after: was.id, doubt: true, prev: {id: was.id, state: was.state, after: was.after, doubt: was.doubt}});
      else Object.assign(line, {id: was.id, after: was.after, doubt: was.doubt, prev: was.prev});
    }
    return back(line) ? null : line;
  });
}

const entryLine = id => r => ENTRIES.includes(r.kind) && (r.id === id || (!!r.prev && r.prev.id === id));

// Called right before a line is sent. The answer is the line to send, or null when it is gone or refused.
export async function sending(id) {
  const line = await amend(r => ENTRIES.includes(r.kind) && r.id === id, was => was && (was.refused ? was : {...was, sent: true}));
  return line && !line.refused ? line : null;
}

// The service took the record. A state set meanwhile stays as its line, unless it is the one the service took.
export function taken(id) {
  return amend(entryLine(id), was => {
    if (!was || was.id === id) return null;
    const line = {...was, before: was.prev.state, doubt: false, prev: null};
    return back(line) ? null : line;
  });
}

// The service refused the record, so it does not hold it. The line stays with the reason until it is discarded.
export function refused(id, reason) {
  return amend(entryLine(id), was => {
    if (!was) return null;
    if (was.id === id) return {...was, refused: reason};
    const line = {...was, after: was.sent ? was.after : was.prev.after, doubt: was.prev.doubt, prev: null};
    return back(line) ? null : line;
  });
}

// The part was erased: its own entries go, what belongs to another part stays, and so do meals.
export function dropPart(part) {
  const goes = r => ENTRIES.includes(r.kind) && (part === 'all' || PART_OF[r.kind] === part);
  return inTurn(async () => {
    for (const r of [...unstored.values()]) if (goes(r)) unstored.delete(r.id);
    await run('readwrite', s => {
      const all = s.getAll();
      all.onsuccess = () => { for (const r of all.result) if (goes(r)) s.delete(r.id); };
    });
  }).catch(() => {});
}

// ---------- sending ----------
// How the entries of a kind are sent: request(line) gives the address and the body, took(line, answer, ctx) hears of a record the service took.
const senders = {};
export function sendsWith(kinds, how) { for (const kind of kinds) senders[kind] = how; }

// The things whose records are being sent, one after another.
const flights = new Map();
export const isSending = about => flights.has(about);

// An answer means that the service holds the record, or refused it. Anything else leaves the line waiting.
async function deliver(id, ctx) {
  const l = await sending(id);
  if (!l) return;
  const {request, took} = senders[l.kind], [path, body] = request(l);
  let res = null;
  try {
    res = await ctx.api(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  } catch (e) {
    if (e instanceof ctx.SignedOut) throw e;
  }
  if (!res?.ok && res?.status !== 422) return;
  const answer = await res.json().catch(() => null);
  if (res.ok) { await taken(l.id); took(l, answer, ctx); } else await refused(l.id, answer?.code || 'refused');
}

// Sends the records of one thing one after another, until none is left or one gets no answer.
export function send(about, ctx) {
  const going = flights.get(about);
  if (going) { going.again = true; return going.done; }
  const flight = {again: true};
  flights.set(about, flight);
  flight.done = (async () => {
    let tried = '';
    try {
      while (flight.again) {
        flight.again = false;
        const l = (await list(ENTRIES)).find(x => x.about === about && !x.refused);
        if (!l || l.id === tried) continue;
        tried = l.id;
        await deliver(l.id, ctx);
        flight.again = true;
      }
    } catch (e) {
      if (!(e instanceof ctx.SignedOut)) throw e;
    } finally {
      flights.delete(about);
    }
  })();
  return flight.done;
}

// ---------- the last list read, for its own day and the one after ----------
const QUARTER = 900000;
let ended = false;
let onKept = () => {};

// The first moment of the second day after `date` in the zone; zones change their clocks on a quarter of an hour. 0 when it can't be told.
function dueAt({date, zone}) {
  try {
    const day = new Intl.DateTimeFormat('en-CA', {timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'});
    const start = Date.parse(date + 'T00:00:00Z'), next = new Date(start + 86400000).toISOString().slice(0, 10);
    let at = start + 86400000;
    while (day.format(at) <= next) at += QUARTER;
    return at;
  } catch {
    return 0;
  }
}

const dropStored = names => run('readwrite', s => { for (const name of names) s.delete(name); }, LISTS);

// Takes away what is over. held: the lists that stay.
async function current() {
  const all = await run('readonly', s => s.getAll(), LISTS), now = Date.now(), over = all.filter(l => now >= dueAt(l));
  if (over.length) await dropStored(over.map(l => l.id));
  return {held: all.filter(l => !over.includes(l)), dropped: over.length > 0};
}
const nextDue = lists => lists.length ? Math.min(...lists.map(dueAt)) : null;

// The app hears when the next list has to go, each time one is kept, to take it away in time.
export function whenKept(fn) { onKept = fn; }

// One list of a name, with its day and the owner's time zone. Without device storage none is kept.
export function keepList({date, zone, list}, name = LAST) {
  return inTurn(async () => {
    if (ended || Date.now() >= dueAt({date, zone})) return false;
    await run('readwrite', s => s.put({id: name, date, zone, list}), LISTS);
    onKept(nextDue(await run('readonly', s => s.getAll(), LISTS)));
    return true;
  }).catch(() => false);
}

export function readList(name = LAST) {
  return inTurn(async () => {
    const held = (await current()).held.find(l => l.id === name);
    return held ? {date: held.date, zone: held.zone, list: held.list} : null;
  }).catch(() => null);
}

// Takes away each list whose time is over. due: when the next of those that stay has to go.
export function dropDueList() {
  return inTurn(async () => {
    const {held, dropped} = await current();
    return {dropped, due: nextDue(held)};
  }).catch(() => ({dropped: false, due: null}));
}

// The lists of one part, or all of them.
export function dropList(part = 'all') {
  return inTurn(() => dropStored(LISTS_OF[part] || [])).catch(() => {});
}

// The sign-in is over: an answer that was still on its way is not kept either, until the page is opened again.
export function endList() {
  ended = true;
  return dropList();
}
