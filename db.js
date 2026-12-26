// Archivio sul telefono (IndexedDB). Ogni scrittura è confermata solo a transazione chiusa.
let db;
const P = (r) => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });

export async function apri() {
  if (db) return db;
  db = await new Promise((ok, ko) => {
    const r = indexedDB.open('taccuino-fiera', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('stand', { keyPath: 'id' });
      d.createObjectStore('voci', { keyPath: 'id' }).createIndex('stand', 'stand');
      d.createObjectStore('file', { keyPath: 'id' });
      d.createObjectStore('pezzi', { keyPath: ['rec', 'n'] });
      d.createObjectStore('meta', { keyPath: 'k' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
  db.onversionchange = () => { db.close(); db = null; };
  db.onclose = () => { db = null; };
  return db;
}

// ops: [['put','stand',obj], ['del','file',id], ...] tutte insieme o nessuna
export async function scrivi(ops) {
  const d = await apri();
  await new Promise((ok, ko) => {
    const t = d.transaction([...new Set(ops.map((o) => o[1]))], 'readwrite', { durability: 'strict' });
    t.oncomplete = () => ok();
    t.onabort = () => ko(t.error || new Error('Scrittura annullata'));
    try {
      for (const [op, dove, x] of ops) op === 'put' ? t.objectStore(dove).put(x) : t.objectStore(dove).delete(x);
    } catch (e) { t.abort(); ko(e); }
  });
}
export const leggi = async (dove, id) => P((await apri()).transaction(dove).objectStore(dove).get(id));
export const tutti = async (dove, range) => P((await apri()).transaction(dove).objectStore(dove).getAll(range));
export const chiavi = async (dove) => P((await apri()).transaction(dove).objectStore(dove).getAllKeys());
export const meta = async (k) => (await leggi('meta', k))?.v;
export const setMeta = (k, v) => scrivi([['put', 'meta', { k, v }]]);
