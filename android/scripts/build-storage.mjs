// Bundles the offline API (with the game's own server rules) into overlay/02-storage.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const androidDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.dirname(androidDir);
const src = path.join(androidDir, 'storage-src');
const out = path.join(androidDir, 'overlay/02-storage');

export const game = fs.readdirSync(repo)
  .map((name) => path.join(repo, name))
  .find((dir) => fs.existsSync(path.join(dir, 'server/store.js')));
if (!game) throw new Error('Game rules not found (no */server/store.js)');

export const plugin = {
  name: 'offline-server',
  setup(build) {
    build.onResolve({ filter: /^game\// }, (args) => ({ path: path.join(game, args.path.slice('game/'.length)) }));
    build.onResolve({ filter: /^better-sqlite3$/ }, () => ({ path: path.join(src, 'sqlite-adapter.js') }));
    build.onResolve({ filter: /^node:(fs|path|url)$/ }, () => ({ path: path.join(src, 'stubs/node.js') }));
  },
};

fs.mkdirSync(out, { recursive: true });
await esbuild.build({
  entryPoints: [path.join(src, 'index.js')],
  outfile: path.join(out, 'index.js'),
  bundle: true, format: 'esm', platform: 'browser', target: 'chrome100',
  define: { 'process.env.DB_PATH': 'undefined' },
  plugins: [plugin],
  logLevel: 'warning',
});
const require = createRequire(import.meta.url);
fs.copyFileSync(require.resolve('sql.js/dist/sql-wasm.wasm'), path.join(out, 'sql-wasm.wasm'));
console.log('Offline storage bundled.');
