const DB = 'topend';
const STORE = 'unsent';
const LISTS = 'lists';
const LAST = 'last';
export const MEALS = ['photo', 'typed'];
export const CARE = ['mark', 'use'];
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

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

// Marks, uses and the list are read and written one after another, so two quick taps never work from the same line.
let turn = Promise.resolve();
function inTurn(fn) {
  const out = turn.then(fn);
  turn = out.catch(() => {});
  return out;
}

// A meal: {kind, photo or text, takenAt, pendingId}. A mark or a use: see keepCare; the answer is then the line, or null when none is left.
export async function keep(capture) {
  if (CARE.includes(capture.kind)) return keepCare(capture);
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

// kinds: which captures to list, MEALS or CARE; all of them without it.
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

// ---------- marks and uses: one line per item or use ----------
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

// about: the item on its day, or the use. state: what the owner set; before: what the service holds; null for nothing.
// after: the id of this device's last record the service took for it. detail: what else the send and the list need.
// A line that was sent without an answer may be held by the service, so the next state gets an id of its own and names it.
function keepCare({kind, about, state = null, before = null, after = null, takenAt, detail = null}) {
  return amend(r => r.kind === kind && r.about === about, was => {
    const line = {id: newId(), kind, about, state, before, after, detail, takenAt, keptAt: new Date().toISOString(), sent: false, doubt: false, prev: null, refused: ''};
    if (was) {
      line.before = was.before;
      if (was.sent && !was.refused) Object.assign(line, {after: was.id, doubt: true, prev: {id: was.id, state: was.state, after: was.after, doubt: was.doubt}});
      else Object.assign(line, {id: was.refused ? line.id : was.id, after: was.after, doubt: was.doubt, prev: was.prev});
    }
    return back(line) ? null : line;
  });
}

const careLine = id => r => CARE.includes(r.kind) && (r.id === id || (!!r.prev && r.prev.id === id));

// Called right before a line is sent. The answer is the line to send, or null when it is gone or refused.
export async function sending(id) {
  const line = await amend(r => CARE.includes(r.kind) && r.id === id, was => was && (was.refused ? was : {...was, sent: true}));
  return line && !line.refused ? line : null;
}

// The service took the record. A state set meanwhile stays as its line, unless it is the one the service took.
export function taken(id) {
  return amend(careLine(id), was => {
    if (!was || was.id === id) return null;
    const line = {...was, before: was.prev.state, doubt: false, prev: null};
    return back(line) ? null : line;
  });
}

// The service refused the record, so it does not hold it. The line stays with the reason until it is discarded.
export function refused(id, reason) {
  return amend(careLine(id), was => {
    if (!was) return null;
    if (was.id === id) return {...was, refused: reason};
    const line = {...was, after: was.sent ? was.after : was.prev.after, doubt: was.prev.doubt, prev: null};
    return back(line) ? null : line;
  });
}

export function dropCare() {
  return inTurn(async () => {
    for (const r of [...unstored.values()]) if (CARE.includes(r.kind)) unstored.delete(r.id);
    await run('readwrite', s => {
      const all = s.getAll();
      all.onsuccess = () => { for (const r of all.result) if (CARE.includes(r.kind)) s.delete(r.id); };
    });
  }).catch(() => {});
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

const dropStored = () => run('readwrite', s => s.delete(LAST), LISTS);

async function current() {
  const held = await run('readonly', s => s.get(LAST), LISTS);
  if (!held) return {held: null, dropped: false};
  if (Date.now() < dueAt(held)) return {held, dropped: false};
  await dropStored();
  return {held: null, dropped: true};
}

// The app hears of each list kept, to take it away in time.
export function whenKept(fn) { onKept = fn; }

// One list, with its day and the owner's time zone. Without device storage none is kept.
export function keepList({date, zone, list}) {
  return inTurn(async () => {
    const due = dueAt({date, zone});
    if (ended || Date.now() >= due) return false;
    await run('readwrite', s => s.put({id: LAST, date, zone, list}), LISTS);
    onKept(due);
    return true;
  }).catch(() => false);
}

export function readList() {
  return inTurn(async () => {
    const {held} = await current();
    return held && {date: held.date, zone: held.zone, list: held.list};
  }).catch(() => null);
}

// Takes the list away when its time is over. due: when the one that stays has to go.
export function dropDueList() {
  return inTurn(async () => {
    const {held, dropped} = await current();
    return {dropped, due: held ? dueAt(held) : null};
  }).catch(() => ({dropped: false, due: null}));
}

export function dropList() {
  return inTurn(dropStored).catch(() => {});
}

// The sign-in is over: an answer that was still on its way is not kept either, until the page is opened again.
export function endList() {
  ended = true;
  return dropList();
}
