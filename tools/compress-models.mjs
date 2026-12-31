// Meshopt-compresses the exported GLBs in place, keeping vertex values exactly.
//
//   npm run compress                       (public/models)
//   node tools/compress-models.mjs <dir>   (any folder of model folders)
//
// The export writes plain GLBs (Blender has no meshopt). This applies
// EXT_meshopt_compression without quantising: positions, normals and UVs stay
// float32 and the meshopt attribute codec is lossless; `reorder` only changes the
// order of vertices and triangles for better compression. Animation tracks are
// compressed the same way. Files already compressed are skipped. Each file is
// checked after writing: same node names, same triangle count, same position bounds.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const ROOT = process.argv[2] ?? join(import.meta.dirname, '..', 'public', 'models');
const LIMIT = 45e6;

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

function* glbs(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* glbs(path);
    else if (name.endsWith('.glb')) yield path;
  }
}

/** Node names, triangles and the position bounds of a document, for the round-trip check. */
function summary(doc) {
  let triangles = 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      triangles += (idx ? idx.getCount() : pos.getCount()) / 3;
      const lo = pos.getMin([]);
      const hi = pos.getMax([]);
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], lo[i]);
        max[i] = Math.max(max[i], hi[i]);
      }
    }
  }
  const nodes = doc.getRoot().listNodes().map((n) => n.getName()).sort();
  return { triangles, min, max, nodes };
}

let total = 0;
for (const path of glbs(ROOT)) {
  const doc = await io.read(path);
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression')) {
    console.log(`skip (already compressed) ${path}`);
    continue;
  }
  const before = summary(doc);
  const bytesBefore = statSync(path).size;
  await doc.transform(reorder({ encoder: MeshoptEncoder }));
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(path, doc);
  const after = summary(await io.read(path));
  const same =
    after.triangles === before.triangles &&
    JSON.stringify(after.nodes) === JSON.stringify(before.nodes) &&
    after.min.every((v, i) => v === before.min[i]) &&
    after.max.every((v, i) => v === before.max[i]);
  if (!same) throw new Error(`${path}: round-trip check failed (${JSON.stringify({ before, after }).slice(0, 400)})`);
  const bytes = statSync(path).size;
  total += bytes;
  console.log(`${(bytesBefore / 1e6).toFixed(1)} MB -> ${(bytes / 1e6).toFixed(1)} MB ${path}`);
  if (bytes > LIMIT) console.warn(`WARNING ${path} is over 45 MB after compression`);
}
console.log(`done: ${(total / 1e6).toFixed(1)} MB written`);
