/**
 * The front-end rig (`rig.json`, written by `tools/blender/export_rebel.py`): how
 * parts move with the scene's `Steering deg` and `Fork stroke mm` properties.
 *
 * Rigid parts follow a *track*: a table of delta matrices sampled along each
 * parameter, combined as `delta(steer, fork) = steerTable(steer) × forkTable(fork)`.
 * The exporter checks that rule against Blender's own evaluation at combined poses
 * and records the largest error. Flexible parts (hoses, leads) do not follow a
 * matrix; their shapes are sampled on a coarse grid in `rig-deform.glb` and blended
 * here with bilinear morph weights.
 *
 * Matrices are 16 numbers, column-major (three.js `Matrix4.fromArray` order), in the
 * glTF frame (metres); `posed = delta × installed`.
 */
import { ContractError, isRecord } from './catalog';

/** A 4×4 matrix, column-major. */
export type Mat4 = readonly number[];

/** The identity matrix. */
export const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** One rig parameter. */
export interface RigParameter {
  /** The Blender scene property, such as `Steering deg`. */
  readonly property: string;
  readonly label: string;
  readonly unit: string;
  readonly min: number;
  readonly max: number;
  /** Neutral value (0). */
  readonly neutral: number;
}

/** Delta tables of one track, sampled at the rig's sample values. */
export interface RigTrack {
  readonly steer: readonly Mat4[];
  readonly fork: readonly Mat4[];
}

/** The sampled grid of the flexible parts' morph targets. */
export interface DeformGrid {
  readonly file: string;
  readonly steer: readonly number[];
  readonly fork: readonly number[];
  /** Part ids drawn from the deform file while the rig is away from neutral. */
  readonly parts: readonly string[];
}

/** The whole rig. */
export interface RigData {
  readonly steer: RigParameter;
  readonly fork: RigParameter;
  /** Sample values of the steer and fork tables. */
  readonly steerSamples: readonly number[];
  readonly forkSamples: readonly number[];
  readonly tracks: readonly RigTrack[];
  /** Part id -> track index. */
  readonly partTrack: ReadonlyMap<string, number>;
  readonly deform: DeformGrid | null;
  /** Largest disagreement with Blender found by the exporter's check, mm. */
  readonly checkedErrorMm: number | null;
  readonly note: string;
}

function numbers(value: unknown, file: string, where: string): number[] {
  if (!Array.isArray(value) || value.length === 0 || !value.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    throw new ContractError(file, `${where} must be a non-empty list of numbers`);
  }
  return value as number[];
}

function ascending(values: readonly number[], file: string, where: string): void {
  for (let i = 1; i < values.length; i++) {
    if (!(values[i] > values[i - 1])) throw new ContractError(file, `${where} must be strictly ascending`);
  }
}

function parameter(value: unknown, file: string, where: string): RigParameter {
  if (!isRecord(value)) throw new ContractError(file, `${where} must be an object`);
  const min = Number(value['min']);
  const max = Number(value['max']);
  if (!Number.isFinite(min) || !Number.isFinite(max) || !(max > min)) throw new ContractError(file, `${where} needs min < max`);
  return {
    property: typeof value['property'] === 'string' ? value['property'] : where,
    label: typeof value['label'] === 'string' ? value['label'] : where,
    unit: typeof value['unit'] === 'string' ? value['unit'] : '',
    min,
    max,
    neutral: Number.isFinite(Number(value['neutral'])) ? Number(value['neutral']) : 0,
  };
}

function matrices(value: unknown, count: number, file: string, where: string): Mat4[] {
  if (!Array.isArray(value) || value.length !== count) throw new ContractError(file, `${where} must hold ${count} matrices`);
  return value.map((m, i) => {
    const list = numbers(m, file, `${where}[${i}]`);
    if (list.length !== 16) throw new ContractError(file, `${where}[${i}] must be 16 numbers`);
    return list;
  });
}

/**
 * Validates `rig.json`.
 * @param data The parsed JSON.
 * @param file Its path, for error messages.
 * @throws ContractError when the rig is malformed.
 */
export function parseRig(data: unknown, file = 'rig.json'): RigData {
  if (!isRecord(data) || data['schema'] !== 1) throw new ContractError(file, 'expected a schema 1 rig document');
  const steerSamples = numbers(data['steerSamples'], file, 'steerSamples');
  const forkSamples = numbers(data['forkSamples'], file, 'forkSamples');
  ascending(steerSamples, file, 'steerSamples');
  ascending(forkSamples, file, 'forkSamples');
  const rawTracks = data['tracks'];
  if (!Array.isArray(rawTracks)) throw new ContractError(file, 'tracks must be a list');
  const tracks = rawTracks.map((t, i) => {
    if (!isRecord(t)) throw new ContractError(file, `tracks[${i}] must be an object`);
    return {
      steer: matrices(t['steer'], steerSamples.length, file, `tracks[${i}].steer`),
      fork: matrices(t['fork'], forkSamples.length, file, `tracks[${i}].fork`),
    };
  });
  const partTrack = new Map<string, number>();
  const rawParts = isRecord(data['parts']) ? data['parts'] : {};
  for (const [id, index] of Object.entries(rawParts)) {
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= tracks.length) {
      throw new ContractError(file, `parts.${id} must be a track index`);
    }
    partTrack.set(id, index);
  }
  let deform: DeformGrid | null = null;
  if (isRecord(data['deform'])) {
    const d = data['deform'];
    const steer = numbers(d['steer'], file, 'deform.steer');
    const fork = numbers(d['fork'], file, 'deform.fork');
    ascending(steer, file, 'deform.steer');
    ascending(fork, file, 'deform.fork');
    const parts = Array.isArray(d['parts']) ? d['parts'].filter((p): p is string => typeof p === 'string') : [];
    if (typeof d['file'] !== 'string') throw new ContractError(file, 'deform.file must be a path');
    deform = { file: d['file'], steer, fork, parts };
  }
  const params = isRecord(data['parameters']) ? data['parameters'] : {};
  return {
    steer: parameter(params['steer'], file, 'parameters.steer'),
    fork: parameter(params['fork'], file, 'parameters.fork'),
    steerSamples,
    forkSamples,
    tracks,
    partTrack,
    deform,
    checkedErrorMm: typeof data['checkedErrorMm'] === 'number' ? data['checkedErrorMm'] : null,
    note: typeof data['note'] === 'string' ? data['note'] : '',
  };
}

/**
 * Where a value falls between samples: the lower index and the blend toward the next.
 * Values outside the samples clamp to the ends.
 * @param samples Ascending sample values.
 * @param value The value.
 */
export function bracket(samples: readonly number[], value: number): { readonly index: number; readonly t: number } {
  const last = samples.length - 1;
  if (last <= 0 || value <= samples[0]) return { index: 0, t: 0 };
  if (value >= samples[last]) return { index: Math.max(0, last - 1), t: last === 0 ? 0 : 1 };
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid] <= value) lo = mid;
    else hi = mid;
  }
  return { index: lo, t: (value - samples[lo]) / (samples[lo + 1] - samples[lo]) };
}

/** Element-wise blend of two matrices. Samples are 1° / 1 mm apart, so the blend stays near-rigid. */
export function lerpMat(a: Mat4, b: Mat4, t: number): number[] {
  return a.map((v, i) => v + (b[i] - v) * t);
}

/** Column-major product `a × b`. */
export function mulMat(a: Mat4, b: Mat4): number[] {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

/** A table's matrix at a value, blended between the two nearest samples. */
export function sampleTable(table: readonly Mat4[], samples: readonly number[], value: number): number[] {
  const { index, t } = bracket(samples, value);
  return lerpMat(table[index], table[Math.min(index + 1, table.length - 1)], t);
}

/**
 * Every rigid part's delta at a pose, skipping parts whose delta is the identity.
 * @param rig The rig.
 * @param steer Steering angle (degrees).
 * @param fork Fork stroke (mm).
 * @returns Part id -> column-major delta matrix.
 */
export function rigPose(rig: RigData, steer: number, fork: number): Map<string, number[]> {
  const deltas = rig.tracks.map((track) =>
    mulMat(sampleTable(track.steer, rig.steerSamples, steer), sampleTable(track.fork, rig.forkSamples, fork)),
  );
  const out = new Map<string, number[]>();
  const isIdentity = deltas.map((m) => m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-9));
  for (const [id, index] of rig.partTrack) if (!isIdentity[index]) out.set(id, deltas[index]);
  return out;
}

/** One morph target's weight. */
export interface MorphWeight {
  /** Target index: `steerIndex * fork.length + forkIndex`. */
  readonly target: number;
  readonly weight: number;
}

/**
 * Bilinear weights of the four grid targets around a pose (weights sum to 1; zero
 * weights are dropped). Target 0 must be the neutral shape only if the grid's first
 * samples are neutral; the exporter writes absolute shapes, so any grid works.
 * @param grid The deform grid.
 * @param steer Steering angle (degrees).
 * @param fork Fork stroke (mm).
 */
export function morphWeights(grid: Pick<DeformGrid, 'steer' | 'fork'>, steer: number, fork: number): MorphWeight[] {
  const a = bracket(grid.steer, steer);
  const b = bracket(grid.fork, fork);
  const cols = grid.fork.length;
  const s1 = Math.min(a.index + 1, grid.steer.length - 1);
  const f1 = Math.min(b.index + 1, cols - 1);
  const raw: MorphWeight[] = [
    { target: a.index * cols + b.index, weight: (1 - a.t) * (1 - b.t) },
    { target: s1 * cols + b.index, weight: a.t * (1 - b.t) },
    { target: a.index * cols + f1, weight: (1 - a.t) * b.t },
    { target: s1 * cols + f1, weight: a.t * b.t },
  ];
  const merged = new Map<number, number>();
  for (const w of raw) if (w.weight > 1e-9) merged.set(w.target, (merged.get(w.target) ?? 0) + w.weight);
  return [...merged].map(([target, weight]) => ({ target, weight }));
}

/** Clamps a parameter value into its range (NaN goes to neutral). */
export function clampParameter(p: RigParameter, value: number): number {
  if (!Number.isFinite(value)) return p.neutral;
  return Math.min(p.max, Math.max(p.min, value));
}
