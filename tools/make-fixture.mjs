// Writes the development and test fixture to public/models-fixture/:
//
//   npm run fixture
//
// Every part of public/models/parts.json is drawn as its bounding box (one unit cube
// per finish, scaled per part), so the fixture has the real ids, names, assemblies
// and part numbers at a size headless browsers draw quickly. checks.json is copied.
// rig.json is SYNTHETIC (schema 2, the app's compact rig): a made-up steering axis and
// fork axis from the assemblies' boxes, so the rig panel and its maths are tested
// without the real rig. rig-deform.glb is SYNTHETIC too: the real rig's flexible parts
// (or none when the real rig has no deform grid), each drawn as its box with one morph
// target per grid pose that shifts the box by DEFORM_SHIFT, so posed flexible lines can
// be picked and sectioned in tests. The fixture is generated, so it is not committed.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';

const ROOT = join(import.meta.dirname, '..');
const SOURCE = join(ROOT, 'public', 'models');
const OUT = join(ROOT, 'public', 'models-fixture');
const io = new NodeIO();

/** Assemblies that turn with the steering, and those that also move with fork stroke (synthetic). */
const STEERED = ['01', '03', '08', '09', '10', '16', '18', '19', '20'];
const STROKED = ['01', '03', '08', '16'];
const RAKE_DEG = 28;
const STEER_SAMPLES = Array.from({ length: 15 }, (_, i) => -35 + i * 5);
const FORK_SAMPLES = Array.from({ length: 12 }, (_, i) => Math.min(121, i * 11));
/** Grid of the synthetic flexible-line morphs when the real rig gives none (steer deg, fork mm). */
const DEFORM_GRID = { steer: [-35, -28, -21, -14, -7, 0, 7, 14, 21, 28, 35], fork: [0, 40, 80, 121] };
/**
 * Synthetic morph shift of a flexible part's box at a pose, in metres: 4 mm per
 * steering degree along +z and 1 mm per fork millimetre along +y. Linear, so the
 * app's bilinear blend reproduces it exactly between grid poses (e2e/parts.spec.ts).
 */
const DEFORM_SHIFT = (steer, fork) => [0, fork / 1000, (steer * 4) / 1000];

/** Linear base colour from a finish's hex, matching tools/data/model_common.py roughly. */
function colourOf(name) {
  let h = 2166136261;
  for (const ch of String(name)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const v = 0.25 + (((h >>> 0) % 1000) / 1000) * 0.5;
  return [v * 0.95, v, v * 1.05, 1];
}

/** A unit cube (side 1, centred) as accessors of `doc`. */
function cube(doc, buffer) {
  const p = [];
  const n = [];
  const idx = [];
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    const base = p.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const c = [0, 0, 0];
      c[axis] = 0.5 * sign;
      c[u] = 0.5 * a * sign;
      c[v] = 0.5 * b;
      p.push(...c);
      const nn = [0, 0, 0];
      nn[axis] = sign;
      n.push(...nn);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return {
    position: doc.createAccessor().setType('VEC3').setArray(new Float32Array(p)).setBuffer(buffer),
    normal: doc.createAccessor().setType('VEC3').setArray(new Float32Array(n)).setBuffer(buffer),
    indices: doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(idx)).setBuffer(buffer),
  };
}

async function writeAssembly(path, parts) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('fixture');
  const geometry = cube(doc, buffer);
  const meshes = new Map();
  for (const part of parts) {
    const key = part.finish || 'Unnamed';
    if (!meshes.has(key)) {
      const material = doc.createMaterial(key).setBaseColorFactor(colourOf(key)).setRoughnessFactor(0.6).setMetallicFactor(0.1).setDoubleSided(true);
      const prim = doc.createPrimitive().setAttribute('POSITION', geometry.position).setAttribute('NORMAL', geometry.normal).setIndices(geometry.indices).setMaterial(material);
      meshes.set(key, doc.createMesh(key).addPrimitive(prim));
    }
    const b = part.bbox;
    const centre = [0, 1, 2].map((i) => (b[i] + b[i + 3]) / 2);
    const size = [0, 1, 2].map((i) => Math.max(b[i + 3] - b[i], 1e-4));
    scene.addChild(doc.createNode(part.id).setTranslation(centre).setScale(size).setMesh(meshes.get(key)).setExtras({ id: part.id, name: part.name }));
  }
  await io.write(path, doc);
}

/** Column-major rotation by `deg` about the unit axis `d` through point `p`. */
function rotationAbout(p, d, deg) {
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const [x, y, z] = d;
  const r = [
    [c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
    [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
    [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)],
  ];
  const tr = [0, 1, 2].map((i) => p[i] - (r[i][0] * p[0] + r[i][1] * p[1] + r[i][2] * p[2]));
  return [r[0][0], r[1][0], r[2][0], 0, r[0][1], r[1][1], r[2][1], 0, r[0][2], r[1][2], r[2][2], 0, tr[0], tr[1], tr[2], 1];
}

function translation(v) {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, v[0], v[1], v[2], 1];
}

/**
 * Writes the synthetic rig-deform.glb: each flexible part as its box, positions in
 * the model frame (identity node), with one relative morph target per grid pose,
 * ordered steer-major as `morphWeights` in src/app/data/rig.ts reads them.
 */
async function writeDeform(path, parts, grid) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('fixture-deform');
  const material = doc.createMaterial('rubber').setBaseColorFactor(colourOf('rubber')).setRoughnessFactor(0.8).setMetallicFactor(0).setDoubleSided(true);
  for (const part of parts) {
    const unit = cube(doc, buffer);
    const unitPositions = unit.position.getArray();
    const b = part.bbox;
    const centre = [0, 1, 2].map((i) => (b[i] + b[i + 3]) / 2);
    const size = [0, 1, 2].map((i) => Math.max(b[i + 3] - b[i], 1e-4));
    const positions = unitPositions.map((v, i) => centre[i % 3] + v * size[i % 3]);
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(positions)).setBuffer(buffer))
      .setAttribute('NORMAL', unit.normal)
      .setIndices(unit.indices)
      .setMaterial(material);
    const count = positions.length / 3;
    for (const steer of grid.steer) {
      for (const fork of grid.fork) {
        const shift = DEFORM_SHIFT(steer, fork);
        const delta = new Float32Array(count * 3).map((_, i) => shift[i % 3]);
        prim.addTarget(doc.createPrimitiveTarget().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(delta).setBuffer(buffer)));
      }
    }
    const mesh = doc.createMesh(part.id).addPrimitive(prim);
    scene.addChild(doc.createNode(part.id).setMesh(mesh).setExtras({ id: part.id, name: part.name }));
  }
  await io.write(path, doc);
}

/** The real rig's flexible parts and grid, or none when it has no deform grid. */
function deformSource(doc) {
  const rigPath = join(SOURCE, 'rig.json');
  const real = existsSync(rigPath) ? JSON.parse(readFileSync(rigPath, 'utf8')).deform : null;
  if (!real || !Array.isArray(real.parts)) return null;
  const byId = new Map(doc.parts.map((p) => [p.id, p]));
  const parts = real.parts.map((id) => byId.get(id)).filter((p) => p !== undefined);
  return parts.length ? { parts, grid: { steer: real.steer ?? DEFORM_GRID.steer, fork: real.fork ?? DEFORM_GRID.fork } } : null;
}

function syntheticRig(doc, deform) {
  const steering = doc.parts.filter((p) => p.assembly.startsWith('10 '));
  const box = steering.reduce((a, p) => [0, 1, 2, 3, 4, 5].map((i) => (i < 3 ? Math.min(a[i], p.bbox[i]) : Math.max(a[i], p.bbox[i]))), [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
  const pivot = [(box[0] + box[3]) / 2, (box[1] + box[4]) / 2, 0];
  const rake = (RAKE_DEG * Math.PI) / 180;
  const axis = [-Math.sin(rake), Math.cos(rake), 0];
  const identity = translation([0, 0, 0]);
  const steer = { at: STEER_SAMPLES, m: STEER_SAMPLES.map((deg) => rotationAbout(pivot, axis, deg)) };
  const tracks = [
    { steer, fork: { at: [0], m: [identity] } },
    { steer, fork: { at: FORK_SAMPLES, m: FORK_SAMPLES.map((mm) => translation(axis.map((c) => (c * mm) / 1000))) } },
  ];
  const parts = {};
  const flexible = new Set((deform?.parts ?? []).map((p) => p.id));
  for (const p of doc.parts) {
    if (flexible.has(p.id)) continue;
    const code = p.assembly.split(' ')[0];
    if (STROKED.includes(code)) parts[p.id] = 1;
    else if (STEERED.includes(code)) parts[p.id] = 0;
  }
  return {
    schema: 2,
    note: 'SYNTHETIC fixture rig for tests: made-up steering and fork axes. Not the model.',
    parameters: {
      steer: { property: 'Steering deg', label: 'Steering', unit: 'deg', min: -35, max: 35, neutral: 0 },
      fork: { property: 'Fork stroke mm', label: 'Fork stroke', unit: 'mm', min: 0, max: 121, neutral: 0 },
    },
    tracks,
    parts,
    deform: deform ? { file: 'rig-deform.glb', steer: deform.grid.steer, fork: deform.grid.fork, parts: deform.parts.map((p) => p.id) } : null,
    checkedErrorMm: null,
  };
}

const partsPath = join(SOURCE, 'parts.json');
if (!existsSync(partsPath)) throw new Error(`${partsPath} is missing; the fixture is built from the real parts list.`);
const doc = JSON.parse(readFileSync(partsPath, 'utf8'));
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'groups'), { recursive: true });
for (const assembly of doc.assemblies) {
  const parts = doc.parts.filter((p) => p.assembly === assembly.key);
  await writeAssembly(join(OUT, assembly.files[0]), parts);
}
const fixture = {
  ...doc,
  model: { ...doc.model, source: 'fixture', precision: 'Fixture: every part drawn as its bounding box.' },
};
writeFileSync(join(OUT, 'parts.json'), JSON.stringify(fixture));
if (existsSync(join(SOURCE, 'checks.json'))) copyFileSync(join(SOURCE, 'checks.json'), join(OUT, 'checks.json'));
const deform = deformSource(doc);
if (deform) await writeDeform(join(OUT, 'rig-deform.glb'), deform.parts, deform.grid);
writeFileSync(join(OUT, 'rig.json'), JSON.stringify(syntheticRig(doc, deform)));
console.log(`fixture: ${doc.parts.length} parts in ${doc.assemblies.length} assemblies -> ${OUT}`);
