import { ContractError } from './catalog';
import { IDENTITY, bracket, clampParameter, morphWeights, mulMat, parseRig, rigPose, sampleTable } from './rig';

/** Column-major translation. */
function translate(x: number, y: number, z: number): number[] {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
}

const RIG = {
  schema: 1,
  parameters: {
    steer: { property: 'Steering deg', label: 'Steering', unit: 'deg', min: -35, max: 35 },
    fork: { property: 'Fork stroke mm', label: 'Fork stroke', unit: 'mm', min: 0, max: 121 },
  },
  steerSamples: [-10, 0, 10],
  forkSamples: [0, 100],
  tracks: [
    { steer: [translate(-1, 0, 0), IDENTITY, translate(1, 0, 0)], fork: [IDENTITY, IDENTITY] },
    { steer: [translate(-1, 0, 0), IDENTITY, translate(1, 0, 0)], fork: [IDENTITY, translate(0, 0.1, 0)] },
  ],
  parts: { yoke: 0, slider: 1 },
  deform: { file: 'rig-deform.glb', steer: [-10, 0, 10], fork: [0, 100], parts: ['hose'] },
  checkedErrorMm: 0.002,
};

describe('rig', () => {
  const rig = parseRig(RIG);

  it('reads the tables and the deform grid', () => {
    expect(rig.partTrack.get('slider')).toBe(1);
    expect(rig.deform?.parts).toEqual(['hose']);
    expect(rig.steer.property).toBe('Steering deg');
    expect(rig.checkedErrorMm).toBe(0.002);
  });

  it('brackets values between samples and clamps at the ends', () => {
    expect(bracket([0, 10, 20], 15)).toEqual({ index: 1, t: 0.5 });
    expect(bracket([0, 10, 20], -5)).toEqual({ index: 0, t: 0 });
    expect(bracket([0, 10, 20], 25)).toEqual({ index: 1, t: 1 });
    expect(bracket([5], 9)).toEqual({ index: 0, t: 0 });
  });

  it('blends table matrices and composes steer × fork', () => {
    expect(sampleTable(RIG.tracks[0].steer, RIG.steerSamples, 5)[12]).toBeCloseTo(0.5);
    expect(mulMat(translate(1, 0, 0), translate(0, 2, 0)).slice(12, 15)).toEqual([1, 2, 0]);
    const pose = rigPose(rig, 10, 50);
    expect(pose.get('yoke')?.slice(12, 15)).toEqual([1, 0, 0]);
    expect(pose.get('slider')?.[13]).toBeCloseTo(0.05);
    expect(rigPose(rig, 0, 0).size).toBe(0);
  });

  it('gives bilinear morph weights that sum to one', () => {
    const w = morphWeights(rig.deform!, 5, 25);
    expect(w.reduce((s, x) => s + x.weight, 0)).toBeCloseTo(1);
    expect(w.find((x) => x.target === 2)?.weight).toBeCloseTo(0.375);
    expect(morphWeights(rig.deform!, 0, 0)).toEqual([{ target: 2, weight: 1 }]);
  });

  it('clamps parameters and rejects malformed rigs', () => {
    expect(clampParameter(rig.steer, 99)).toBe(35);
    expect(clampParameter(rig.fork, Number.NaN)).toBe(0);
    expect(() => parseRig({ ...RIG, steerSamples: [0, 0] })).toThrow(ContractError);
    expect(() => parseRig({ ...RIG, parts: { x: 5 } })).toThrow(/track index/);
    expect(() => parseRig({ ...RIG, tracks: [{ steer: [IDENTITY], fork: [] }] })).toThrow(ContractError);
  });
});
