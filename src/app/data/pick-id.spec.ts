import {
  MAX_BATCH_INDEX,
  MAX_INSTANCE_ID,
  MESH_SLOT,
  decodePickId,
  meshPickId,
  pickBatchBits,
  type PickId,
} from './pick-id';

/** What the pick shader writes: the bytes of pickBatch | instanceId, red first. */
function shaderPixel({ batchIndex, instanceId }: PickId): Uint8Array {
  const packed = pickBatchBits(batchIndex) + instanceId;
  return new Uint8Array([
    packed >>> 24,
    (packed >>> 16) & 0xff,
    (packed >>> 8) & 0xff,
    packed & 0xff,
  ]);
}

describe('pick ids', () => {
  it.each<PickId>([
    { batchIndex: 0, instanceId: 0 },
    { batchIndex: 0, instanceId: 1 },
    { batchIndex: 255, instanceId: 12_765 },
    { batchIndex: 41, instanceId: 300 },
    { batchIndex: MAX_BATCH_INDEX, instanceId: MAX_INSTANCE_ID },
  ])('round-trips batch $batchIndex, instance $instanceId', (id) => {
    expect(decodePickId(shaderPixel(id))).toEqual(id);
  });

  it('reads the cleared background as nothing', () => {
    expect(decodePickId([0, 0, 0, 0])).toBeNull();
  });

  it('keeps batch 0 distinct from the background', () => {
    expect(Array.from(shaderPixel({ batchIndex: 0, instanceId: 0 }))).toEqual([0, 0x10, 0, 0]);
  });

  it('fits the batch bits in an unsigned 32-bit value', () => {
    expect(pickBatchBits(MAX_BATCH_INDEX)).toBe(0xfff00000);
    expect(pickBatchBits(MAX_BATCH_INDEX) + MAX_INSTANCE_ID).toBe(0xffffffff);
  });

  it('rejects batch indices that do not fit, and short pixels', () => {
    expect(() => pickBatchBits(-1)).toThrow(RangeError);
    expect(() => pickBatchBits(MAX_BATCH_INDEX + 1)).toThrow(RangeError);
    expect(() => pickBatchBits(1.5)).toThrow(RangeError);
    expect(() => decodePickId([1, 2, 3])).toThrow(RangeError);
  });

  it('gives loose meshes their own slot, the mesh index as instance id', () => {
    const packed = meshPickId(14);
    const pixel = [packed >>> 24, (packed >>> 16) & 0xff, (packed >>> 8) & 0xff, packed & 0xff];
    expect(decodePickId(pixel)).toEqual({ batchIndex: MESH_SLOT, instanceId: 14 });
    expect(() => meshPickId(-1)).toThrow(RangeError);
    expect(() => meshPickId(MAX_INSTANCE_ID + 1)).toThrow(RangeError);
  });
});
