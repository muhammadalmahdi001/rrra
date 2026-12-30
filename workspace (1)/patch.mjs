// Fixes to the uploaded sources, applied at build time. Safe to run more than once.
import fs from 'node:fs';

const fix = (file, from, to) => {
  const text = fs.readFileSync(file, 'utf8');
  if (text.includes(from)) fs.writeFileSync(file, text.replace(from, () => to));
  else if (!text.includes(to)) throw new Error(`patch failed: ${file}: ${from}`);
};
const dom = 'public/src/ui/dom.js';
const hud = 'public/src/ui/Hud.js';
const track = 'public/src/engine/TrackBuilder.js';

// Minimap was mirrored compared with the 3D view.
fix(dom, 'const px = (x) => ox + (x - minX) * sc;', 'const px = (x) => W - (ox + (x - minX) * sc);');
fix(hud, 'ctx.rotate(Math.atan2(dx, -dz) * 0 + Math.atan2(dx, dz) + Math.PI / 2);', "ctx.rotate(-f.mapCars.find((c) => c.isPlayer).yaw);");
// Escape stopped pausing after a dialog had been closed.
fix(dom, "if (dismissable) document.removeEventListener('keydown', escHandler);", "if (dismissable) document.removeEventListener('keydown', escHandler, true);");
// Camera tilted the horizon.
fix('public/src/engine/CameraController.js', 'cam.rotation.z += (roll - cam.rotation.z) * 0.15;', 'cam.rotateZ(roll);');
// Scenery merge mixed indexed and non-indexed geometry, which crashed rendering.
fix(track, "import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';",
  "import { mergeGeometries as mergeRaw } from 'three/addons/utils/BufferGeometryUtils.js';\nconst mergeGeometries = (parts, groups) => mergeRaw(parts.map((g) => (g.index ? g.toNonIndexed() : g)), groups);");
