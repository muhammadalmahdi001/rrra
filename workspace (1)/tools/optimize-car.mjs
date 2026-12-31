// Post-install: merges parts and compresses the downloaded car models.
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, join, weld, simplify, prune, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptDecoder,
});

for (const [name, size, ratio, error] of [['car', 1024, 1, 0], ['car-lod', 256, 0.25, 0.02]]) {
  const file = `public/models/${name}.glb`;
  if (!fs.existsSync(file)) continue;
  const doc = await io.read(file);
  const unseen = name === 'car-lod' ? /license|emblem|wipers|hoodinterior|^(interior|engine|axles)/i : /license|emblem/i;
  for (const node of doc.getRoot().listNodes()) if (unseen.test(node.getName())) node.dispose();
  const steps = [prune(), dedup(), join({ keepNamed: false }), weld()];
  if (ratio < 1) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error }));
  steps.push(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size] }), meshopt({ encoder: MeshoptEncoder }));
  await doc.transform(...steps);
  await io.write(file, doc);
  const parts = doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().length, 0);
  console.log(name, (fs.statSync(file).size / 1e6).toFixed(1), 'MB', parts, 'parts');
}
