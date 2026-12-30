// Keeps the whole SQLite file as one IndexedDB record. A write is atomic: old or new, never half.
const NAME = 'apex-velocity-save';
const STORE = 'files';
const KEY = 'database';

export function createIdbStorage(indexedDB = globalThis.indexedDB) {
  let connection = null;

  function connect() {
    connection ||= new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => { connection = null; };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    }).catch((err) => { connection = null; throw err; });
    return connection;
  }

  async function transact(mode, work) {
    const db = await connect();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode, { durability: 'strict' });
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
    });
  }

  return {
    async load() {
      const value = await transact('readonly', (s) => s.get(KEY));
      if (value === undefined) return null; // first run
      if (!(value instanceof Uint8Array) || value.length === 0) throw new Error('Saved data is not a database');
      return value;
    },
    async save(bytes) { await transact('readwrite', (s) => s.put(bytes, KEY)); },
  };
}
