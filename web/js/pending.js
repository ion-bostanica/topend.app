const DB = 'topend';
const STORE = 'unsent';

function open() {
  return new Promise((ok, no) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, {keyPath: 'id'}); };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });
}

async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction(STORE, mode);
      const out = fn(tx.objectStore(STORE));
      tx.oncomplete = () => ok(out && 'result' in out ? out.result : undefined);
      tx.onerror = () => no(tx.error);
      tx.onabort = () => no(tx.error);
    });
  } finally {
    db.close();
  }
}

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

export async function keep(capture) {
  const record = {
    id: capture.pendingId || newId(),
    kind: capture.kind,
    photo: capture.kind === 'photo' ? capture.photo : null,
    text: capture.kind === 'typed' ? capture.text : '',
    takenAt: capture.takenAt,
    keptAt: new Date().toISOString(),
  };
  await run('readwrite', s => s.put(record));
  return record;
}

export async function list() {
  try {
    const all = await run('readonly', s => s.getAll());
    return (all || []).sort((a, b) => a.keptAt.localeCompare(b.keptAt));
  } catch {
    return [];
  }
}

export async function get(id) {
  return run('readonly', s => s.get(id));
}

export async function discard(id) {
  await run('readwrite', s => s.delete(id));
}

export async function resend(id, send) {
  const record = await get(id);
  if (!record) return false;
  const sent = await send(record);
  if (sent) await discard(id);
  return sent;
}
