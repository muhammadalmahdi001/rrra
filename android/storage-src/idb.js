// Keeps the whole SQLite file in IndexedDB, with the copy before the last change beside it.
// Every write is one transaction: all of it happens or none of it.
const NAME = 'apex-velocity-save';
const STORE = 'files';
const KEY = 'database';
const PREVIOUS = 'previous';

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

  const read = async (key) => (await transact('readonly', (s) => s.get(key))) ?? null;

  return {
    load: () => read(KEY),
    loadPrevious: () => read(PREVIOUS),
    async save(bytes) {
      await transact('readwrite', (s) => {
        const current = s.get(KEY);
        current.onsuccess = () => {
          if (current.result !== undefined) s.put(current.result, PREVIOUS);
          s.put(bytes, KEY);
        };
        return current;
      });
    },
    // The damaged file is kept under its own name, so nothing is ever thrown away.
    async restorePrevious() {
      await transact('readwrite', (s) => {
        const current = s.get(KEY);
        current.onsuccess = () => {
          const previous = s.get(PREVIOUS);
          previous.onsuccess = () => {
            s.put(current.result, `damaged-${Date.now()}`);
            s.put(previous.result, KEY);
          };
        };
        return current;
      });
    },
  };
}
