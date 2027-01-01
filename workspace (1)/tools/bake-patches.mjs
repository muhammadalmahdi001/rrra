// Step 0, run once: writes patch.mjs's fixes into the sources, then leaves only the model download.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const script = fs.readFileSync('patch.mjs', 'utf8');
const download = "await import('./fetch-car.mjs');";

if (!script.includes('const fix =')) {
  console.log('Already baked.');
} else {
  const temp = path.resolve('.bake.tmp.mjs');
  fs.writeFileSync(temp, script.replace(download, ''));
  try {
    await import(pathToFileURL(temp).href);
  } finally {
    fs.rmSync(temp);
  }
  fs.writeFileSync('patch.mjs', `// Source fixes are committed. This only downloads the car models.\n${download}\n`);
  console.log('Baked. Now commit and push.');
}
