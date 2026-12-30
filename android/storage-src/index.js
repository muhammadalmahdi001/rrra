// Installs the local API before the game boots. Built into overlay/02-storage/index.js.
import initSqlJs from 'sql.js';
import { setSqlJs } from './sqlite-adapter.js';
import { createLocalApi } from './local-api.js';
import { createIdbStorage } from './idb.js';

const networkFetch = window.fetch.bind(window);
const idb = createIdbStorage();

// The wasm engine loads on the first request, so the fetch handler below is in place at once.
let engine = null;
function loadEngine() {
  engine ||= (async () => {
    const res = await networkFetch(new URL('sql-wasm.wasm', import.meta.url));
    if (!res.ok) throw new Error(`Database engine missing (${res.status})`);
    setSqlJs(await initSqlJs({ wasmBinary: await res.arrayBuffer() }));
  })().catch((err) => { engine = null; throw err; });
  return engine;
}

const api = createLocalApi({
  async load() { await loadEngine(); return idb.load(); },
  save: (bytes) => idb.save(bytes),
});

window.fetch = async function localFetch(input, init) {
  const request = input instanceof Request ? input : null;
  const url = new URL(request ? request.url : input, location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return networkFetch(input, init);
  const signal = init?.signal || request?.signal;
  signal?.throwIfAborted();
  const method = (init?.method || request?.method || 'GET').toUpperCase();
  const headers = Object.fromEntries(new Headers(init?.headers || request?.headers));
  const body = init?.body ?? (request && method !== 'GET' ? await request.clone().text() : undefined);
  const { status, data } = await api.request({ method, url: url.href, headers, body });
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
};

// Ask the system not to evict the save when space runs low.
navigator.storage?.persist?.().catch(() => {});
