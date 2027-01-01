// Runs after npm install. The Android storage test installs a copy of the server without tools/.
import fs from 'node:fs';

const optimize = new URL('../tools/optimize-car.mjs', import.meta.url);
if (fs.existsSync(optimize)) await import(optimize);
