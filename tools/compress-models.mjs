// Quantises and meshopt-compresses the exported GLBs in place, checking the error.
//
//   npm run compress                       (public/models)
//   node tools/compress-models.mjs <dir>   (any folder of model folders)
//
// The Blender export writes plain float32 GLBs (Blender has no meshopt), about 258 MB
// for the whole bike. Lossless meshopt alone leaves about 105 MB, so positions are
// quantised to 16 bits per part (KHR_mesh_quantization, a uniform scale and offset per
// mesh on its node) and normals to 8 bits, then EXT_meshopt_compression packs the
// quantised values losslessly. Morph targets (rig-deform.glb) are quantised in the
// same mesh volume. Materials and their names are kept: the app batches by finish.
//
// Each file is checked after writing: same node names, same triangle count, and every
// vertex (and morph delta) read back in world space within MAX_ERROR_MM of the export.
// Files already compressed are skipped. When anything was compressed and the folder's
// parts.json comes from the Blender export, its model.precision is rewritten to say how
// the geometry is now stored (the rest of the file is left byte for byte).
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const ROOT = process.argv[2] ?? join(import.meta.dirname, '..', 'public', 'models');
/** GitHub refuses files over 100 MB and warns over 50 MB; keep well under. */
const LIMIT = 45e6;
/** Quantisation bits: 16-bit positions per part, 8-bit normals. */
const POSITION_BITS = 16;
const NORMAL_BITS = 8;
/**
 * Largest allowed position error after the round trip, mm. Half a 16-bit step over the
 * longest part (the main harness, about 1.4 m) is about 0.011 mm.
 */
const MAX_ERROR_MM = 0.02;
/**
 * Morph files quantise base and targets in one volume that spans the whole sweep, so
 * the step is coarser; allow the exporter's own rigid-versus-flexible tolerance.
 */
const MAX_MORPH_ERROR_MM = 0.05;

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

/** Applies a column-major 4×4 matrix to a point (w = 1) or a direction (w = 0). */
function apply(m, v, w) {
  return [0, 1, 2].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r] * w);
}

/**
 * World-space positions and morph deltas of every mesh node, keyed by node name, plus
 * the triangle count. Vertex order is compared as is, so take it after `reorder`.
 */
function snapshot(doc) {
  let triangles = 0;
  const nodes = new Map();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const world = node.getWorldMatrix();
    const prims = mesh.listPrimitives().map((prim) => {
      const pos = prim.getAttribute('POSITION');
      const idx = prim.getIndices();
      triangles += (idx ? idx.getCount() : pos.getCount()) / 3;
      const el = [];
      const points = new Float64Array(pos.getCount() * 3);
      for (let i = 0; i < pos.getCount(); i++)
        points.set(apply(world, pos.getElement(i, el), 1), i * 3);
      const targets = prim.listTargets().map((target) => {
        const d = target.getAttribute('POSITION');
        const out = new Float64Array(d ? d.getCount() * 3 : 0);
        for (let i = 0; d && i < d.getCount(); i++)
          out.set(apply(world, d.getElement(i, el), 0), i * 3);
        return out;
      });
      return { points, targets };
    });
    nodes.set(node.getName(), prims);
  }
  return { triangles, nodes };
}

/** Largest world-space difference (mm) between two snapshots; throws when they do not match up. */
function maxErrorMm(path, before, after) {
  if (after.triangles !== before.triangles)
    throw new Error(`${path}: ${after.triangles} triangles after, ${before.triangles} before`);
  const names = (s) => JSON.stringify([...s.nodes.keys()].sort());
  if (names(after) !== names(before)) throw new Error(`${path}: node names changed`);
  let worst = 0;
  const compare = (a, b, where) => {
    if (a.length !== b.length) throw new Error(`${path}: ${where} vertex count changed`);
    for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
  };
  for (const [name, prims] of before.nodes) {
    const other = after.nodes.get(name);
    if (other.length !== prims.length) throw new Error(`${path}: ${name} primitive count changed`);
    prims.forEach((p, i) => {
      compare(p.points, other[i].points, name);
      if (p.targets.length !== other[i].targets.length)
        throw new Error(`${path}: ${name} lost morph targets`);
      p.targets.forEach((t, k) => compare(t, other[i].targets[k], `${name} target ${k}`));
    });
  }
  return worst * 1000;
}

let total = 0;
const worst = { geometry: 0, morph: 0 };
for (const path of glbs(ROOT)) {
  const doc = await io.read(path);
  if (
    doc
      .getRoot()
      .listExtensionsUsed()
      .some((e) => e.extensionName === 'EXT_meshopt_compression')
  ) {
    console.log(`skip (already compressed) ${path}`);
    continue;
  }
  const bytesBefore = statSync(path).size;
  await doc.transform(reorder({ encoder: MeshoptEncoder }));
  const before = snapshot(doc);
  await doc.transform(quantize({ quantizePosition: POSITION_BITS, quantizeNormal: NORMAL_BITS }));
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(path, doc);
  const errorMm = maxErrorMm(path, before, snapshot(await io.read(path)));
  const hasMorphs = [...before.nodes.values()].some((prims) =>
    prims.some((p) => p.targets.length > 0),
  );
  const allowed = hasMorphs ? MAX_MORPH_ERROR_MM : MAX_ERROR_MM;
  if (errorMm > allowed)
    throw new Error(`${path}: position error ${errorMm.toFixed(4)} mm is over ${allowed} mm`);
  const kind = hasMorphs ? 'morph' : 'geometry';
  worst[kind] = Math.max(worst[kind], errorMm);
  const bytes = statSync(path).size;
  total += bytes;
  console.log(
    `${(bytesBefore / 1e6).toFixed(1)} MB -> ${(bytes / 1e6).toFixed(2)} MB, max error ${errorMm.toFixed(4)} mm  ${path}`,
  );
  if (bytes > LIMIT)
    throw new Error(`${path} is over 45 MB after compression; split the assembly in the export`);
}
console.log(
  `done: ${(total / 1e6).toFixed(1)} MB written; largest position error ${worst.geometry.toFixed(4)} mm (geometry), ${worst.morph.toFixed(4)} mm (morph files)`,
);

/** Rewrites parts.json's model.precision in place (a string swap, so nothing else changes). */
function updatePrecision(dir, geometryErrorMm) {
  const path = join(dir, 'parts.json');
  if (!existsSync(path)) return;
  const text = readFileSync(path, 'utf8');
  const model = JSON.parse(text).model;
  if (model?.source !== 'blender' || typeof model.precision !== 'string') return;
  const precision =
    `Evaluated Blender vertices at frame 1, neutral rig, stored as ${POSITION_BITS}-bit positions per part ` +
    `(largest error ${geometryErrorMm.toFixed(3)} mm) and ${NORMAL_BITS}-bit normals; one material per finish.`;
  const old = `"precision":${JSON.stringify(model.precision)}`;
  if (!text.includes(old)) throw new Error(`${path}: could not find model.precision to update`);
  writeFileSync(path, text.replace(old, `"precision":${JSON.stringify(precision)}`));
  console.log(`updated model.precision in ${path}`);
}

if (total > 0 && worst.geometry > 0) updatePrecision(ROOT, worst.geometry);
