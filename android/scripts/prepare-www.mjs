// Builds android/www from a COPY of the browser game. Never writes to the game folder.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const androidDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.dirname(androidDir);

// The game folder is whichever top-level folder holds public/src/main.js.
const game = fs.readdirSync(repo)
  .map((name) => path.join(repo, name))
  .find((dir) => fs.existsSync(path.join(dir, 'public/src/main.js')));
if (!game) throw new Error('Browser game not found (no */public/src/main.js)');

const stage = path.join(androidDir, 'build/stage');
const www = path.join(androidDir, 'www');
fs.rmSync(stage, { recursive: true, force: true });
fs.rmSync(www, { recursive: true, force: true });
// Stage the whole game folder, so build steps that patch.mjs imports are there too.
fs.cpSync(game, stage, {
  recursive: true,
  filter: (src) => !['node_modules', 'data'].includes(path.relative(game, src).split(path.sep)[0]),
});

// Developer 2's optional bundling step (writes into android/overlay/02-storage).
const storageBuild = path.join(androidDir, 'scripts/build-storage.mjs');
if (fs.existsSync(storageBuild)) execFileSync(process.execPath, [storageBuild], { stdio: 'inherit' });

// The game's own build step, run on the staged copy only. It may download assets.
if (fs.existsSync(path.join(stage, 'patch.mjs'))) {
  execFileSync(process.execPath, ['patch.mjs'], { cwd: stage, stdio: 'inherit' });
}

fs.cpSync(path.join(stage, 'public'), www, { recursive: true });
fs.cpSync(path.join(stage, 'shared'), path.join(www, 'shared'), { recursive: true });

// The game silently falls back to simpler cars if a model is missing, so fail the build instead.
if (fs.existsSync(path.join(stage, 'fetch-car.mjs'))) {
  for (const name of ['models/car.glb', 'models/car-lod.glb']) {
    const file = path.join(www, name);
    if (!fs.existsSync(file) || fs.readFileSync(file).subarray(0, 4).toString() !== 'glTF') {
      throw new Error(`Car model missing or invalid: ${name}`);
    }
  }
}

// The server serves the debris physics from node_modules; the app needs its own copy.
const rapier = path.join(www, 'vendor/rapier');
fs.mkdirSync(rapier, { recursive: true });
fs.copyFileSync(path.join(androidDir, 'node_modules/@dimforge/rapier3d-compat/rapier.es.js'), path.join(rapier, 'rapier.es.js'));

// Overlays: android/overlay/<name>/ is copied to www/android/<name>/.
// Its index.css loads after the game's CSS; its index.js runs before src/main.js.
const overlayRoot = path.join(androidDir, 'overlay');
const overlays = fs.existsSync(overlayRoot)
  ? fs.readdirSync(overlayRoot, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
  : [];
const styles = [];
const scripts = [];
for (const name of overlays) {
  const out = path.join(www, 'android', name);
  fs.cpSync(path.join(overlayRoot, name), out, { recursive: true });
  if (fs.existsSync(path.join(out, 'index.css'))) styles.push(`<link rel="stylesheet" href="/android/${name}/index.css">`);
  if (fs.existsSync(path.join(out, 'index.js'))) scripts.push(`<script type="module" src="/android/${name}/index.js"></script>`);
}

const indexFile = path.join(www, 'index.html');
let html = fs.readFileSync(indexFile, 'utf8');
const entry = '<script type="module" src="/src/main.js"></script>';
if (!html.includes(entry) || !html.includes('</head>')) throw new Error('index.html changed: update prepare-www.mjs');
html = html.replace('</head>', () => `${styles.join('\n')}\n</head>`);
html = html.replace(entry, () => [...scripts, entry].join('\n'));
fs.writeFileSync(indexFile, html);

// Every import must resolve inside the app; unused three.js add-ons are then removed.
const specifier = /^\s*(?:import|export)\b[^'";]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|^[^\n*/]*?\bimport\(\s*['"]([^'"]+)['"]\s*\)/gm;
const resolve = (spec, from) => {
  if (spec === 'three') return 'vendor/three/three.module.js';
  if (spec.startsWith('three/addons/')) return spec.replace('three/addons/', 'vendor/three/addons/');
  if (!/^[./]/.test(spec)) throw new Error(`Unknown import "${spec}" in ${from}`);
  return decodeURIComponent(new URL(spec, `http://app/${from}`).pathname.slice(1));
};
const used = new Set();
const queue = ['src/main.js', ...overlays.map((n) => `android/${n}/index.js`).filter((f) => fs.existsSync(path.join(www, f)))];
while (queue.length) {
  const file = queue.pop();
  if (used.has(file)) continue;
  if (!fs.existsSync(path.join(www, file))) throw new Error(`Imported file is missing: ${file}`);
  used.add(file);
  for (const m of fs.readFileSync(path.join(www, file), 'utf8').matchAll(specifier)) {
    queue.push(resolve(m[1] || m[2] || m[3], file));
  }
}
const addons = path.join(www, 'vendor/three/addons');
for (const entry of fs.readdirSync(addons, { recursive: true, withFileTypes: true })) {
  const file = path.join(entry.parentPath, entry.name);
  if (entry.isFile() && !used.has(path.relative(www, file).split(path.sep).join('/'))) fs.rmSync(file);
}

// Offline check: the page and stylesheets must not load anything from the internet.
const css = fs.readdirSync(path.join(www, 'css')).map((f) => path.join(www, 'css', f));
for (const file of [indexFile, ...css]) {
  if (/(src|href)\s*=\s*["']https?:|url\(\s*["']?https?:|@import\s+["']https?:/i.test(fs.readFileSync(file, 'utf8'))) {
    throw new Error(`Internet reference found in ${path.relative(www, file)}`);
  }
}
console.log(`www ready from "${path.basename(game)}" (overlays: ${overlays.join(', ') || 'none'})`);
