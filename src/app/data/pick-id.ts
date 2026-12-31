/**
 * The id the GPU picking pass writes for a drawn instance: which batch it is in
 * and its instance id there, packed into one 32-bit RGBA8 pixel.
 *
 * Layout, high bit to low: 12 bits of batch slot + 1 (0 means "nothing drawn"),
 * then 20 bits of instance id. The pick shader in `gpu-picker.ts` packs the same
 * way; keep the two in step.
 */
export interface PickId {
  /** Index of the batch in the model's batch list. */
  readonly batchIndex: number;
  /** Instance id inside that batch, as `BatchedMesh.addInstance` returned it. */
  readonly instanceId: number;
}

/** Bits that hold the instance id. */
export const INSTANCE_BITS = 20;
/** Largest instance id a pixel can carry. */
export const MAX_INSTANCE_ID = 2 ** INSTANCE_BITS - 1;
/** Largest batch index a pixel can carry: the top 12 bits hold index + 1. */
export const MAX_BATCH_INDEX = 2 ** (32 - INSTANCE_BITS) - 2;

/**
 * The batch slot reserved for meshes drawn outside the batches, such as the rig's
 * posed flexible lines: their pick id carries this slot and the mesh's index in the
 * list handed to the picker as its instance id. Real batches stay below it.
 */
export const MESH_SLOT = MAX_BATCH_INDEX;

/**
 * The whole pick id of a loose mesh, as the pick shader's `pickBatch` uniform for a
 * draw without batching (see {@link MESH_SLOT}).
 * @param meshIndex The mesh's index in the picker's mesh list.
 * @returns An unsigned 32-bit value.
 * @throws RangeError when the index does not fit in the instance bits.
 */
export function meshPickId(meshIndex: number): number {
  if (!Number.isInteger(meshIndex) || meshIndex < 0 || meshIndex > MAX_INSTANCE_ID) {
    throw new RangeError(`Mesh index ${meshIndex} is outside 0 to ${MAX_INSTANCE_ID}.`);
  }
  return pickBatchBits(MESH_SLOT) + meshIndex;
}

/**
 * The high bits of every pick id in one batch, as the pick shader's `pickBatch`
 * uniform: (batch index + 1) shifted above the instance id. The shader adds the
 * instance id and writes the four bytes of the sum, most significant in red.
 * @param batchIndex Index of the batch in the model's batch list.
 * @returns An unsigned 32-bit value.
 * @throws RangeError when the index does not fit in 12 bits.
 */
export function pickBatchBits(batchIndex: number): number {
  if (!Number.isInteger(batchIndex) || batchIndex < 0 || batchIndex > MAX_BATCH_INDEX) {
    throw new RangeError(`Batch index ${batchIndex} is outside 0 to ${MAX_BATCH_INDEX}.`);
  }
  // Multiply rather than shift: (index + 1) << 20 overflows a signed 32-bit int.
  return (batchIndex + 1) * 2 ** INSTANCE_BITS;
}

/**
 * Reads the pick id from one RGBA8 pixel of the pick target.
 * @param pixel At least four bytes: R, G, B, A.
 * @returns The id, or `null` for the cleared background.
 * @throws RangeError when fewer than four bytes are given.
 */
export function decodePickId(pixel: ArrayLike<number>): PickId | null {
  if (pixel.length < 4) throw new RangeError(`A pick pixel has 4 bytes, got ${pixel.length}.`);
  const packed = ((pixel[0] << 24) | (pixel[1] << 16) | (pixel[2] << 8) | pixel[3]) >>> 0;
  const slot = Math.floor(packed / 2 ** INSTANCE_BITS);
  if (slot === 0) return null;
  return { batchIndex: slot - 1, instanceId: packed % 2 ** INSTANCE_BITS };
}
