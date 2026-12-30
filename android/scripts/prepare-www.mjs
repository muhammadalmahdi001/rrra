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
fs.cpSync(path.join(game, 'public'), path.join(stage, 'public'), { recursive: true });

// Developer 2's optional bundling step (writes into android/overlay/02-storage).
const storageBuild = path.join(androidDir, 'scripts/build-storage.mjs');
if (fs.existsSync(storageBuild)) execFileSync(process.execPath, [storageBuild], { stdio: 'inherit' });

// The game's own build-time fixes, applied to the staged copy only.
const patch = path.join(game, 'patch.mjs');
if (fs.existsSync(patch)) {
  fs.copyFileSync(patch, path.join(stage, 'patch.mjs'));
  execFileSync(process.execPath, ['patch.mjs'], { cwd: stage, stdio: 'inherit' });
}

fs.cpSync(path.join(stage, 'public'), www, { recursive: true });
fs.cpSync(path.join(game, 'shared'), path.join(www, 'shared'), { recursive: true });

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

// Offline check: the page and stylesheets must not load anything from the internet.
const css = fs.readdirSync(path.join(www, 'css')).map((f) => path.join(www, 'css', f));
for (const file of [indexFile, ...css]) {
  if (/(src|href)\s*=\s*["']https?:|url\(\s*["']?https?:|@import\s+["']https?:/i.test(fs.readFileSync(file, 'utf8'))) {
    throw new Error(`Internet reference found in ${path.relative(www, file)}`);
  }
}
console.log(`www ready from "${path.basename(game)}" (overlays: ${overlays.join(', ') || 'none'})`);
