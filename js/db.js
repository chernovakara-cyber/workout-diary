// Хранилище на телефоне: IndexedDB.
import { STORES, emptyState } from './model.js';

const NAME = 'workout-diary';
let db;

const done = (tx) => new Promise((ok, fail) => {
  tx.oncomplete = () => ok();
  tx.onerror = tx.onabort = () => fail(tx.error);
});
const result = (req) => new Promise((ok, fail) => { req.onsuccess = () => ok(req.result); req.onerror = () => fail(req.error); });

function write(stores) {
  // strict: запись дойдёт до памяти телефона, даже если он сразу выключится
  try { return db.transaction(stores, 'readwrite', { durability: 'strict' }); } catch (e) {
    if (e.name !== 'TypeError') throw e;
    return db.transaction(stores, 'readwrite');
  }
}

export async function open() {
  const req = indexedDB.open(NAME, 1);
  req.onupgradeneeded = () => {
    for (const st of STORES) req.result.createObjectStore(st, { keyPath: 'id' });
    req.result.createObjectStore('safety', { keyPath: 'id' });
  };
  db = await result(req);
  db.onversionchange = () => db.close();
}

export async function load() {
  const tx = db.transaction(STORES);
  const s = emptyState();
  const all = await Promise.all(STORES.map((st) => result(tx.objectStore(st).getAll())));
  STORES.forEach((st, i) => { for (const rec of all[i]) s[st][rec.id] = rec; });
  return s;
}

/** Записывает накопленные изменения одной транзакцией. */
export async function flush(s) {
  if (!s.ops.size) return;
  const ops = [...s.ops.values()];
  s.ops = new Map();
  try {
    const tx = write([...new Set(ops.map((o) => o.store))]);
    for (const { store, id } of ops) {
      const rec = s[store][id];
      if (rec) tx.objectStore(store).put(rec); else tx.objectStore(store).delete(id);
    }
    await done(tx);
  } catch (e) {
    // Не записалось — вернём в очередь, чтобы повторить при следующем изменении.
    for (const o of ops) s.ops.set(`${o.store}/${o.id}`, o);
    throw e;
  }
}

/** Заменяет все данные. Прежние кладёт в страховочную копию в той же транзакции. */
export async function replaceAll(next, previous) {
  const tx = write([...STORES, 'safety']);
  tx.objectStore('safety').put({ id: 'beforeRestore', data: previous });
  for (const st of STORES) {
    tx.objectStore(st).clear();
    for (const rec of Object.values(next[st])) tx.objectStore(st).put(rec);
  }
  await done(tx);
}

export const safetyCopy = () => result(db.transaction('safety').objectStore('safety').get('beforeRestore'));
