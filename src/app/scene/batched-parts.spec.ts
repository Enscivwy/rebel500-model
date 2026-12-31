import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, type WebGLRenderer } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { BatchedParts, type DrawState } from './batched-parts';

/** A fake loaded file: one node per part, a mesh child as GLTFLoader builds it. */
function file(parts: [id: string, material: MeshStandardMaterial, x: number][]): GLTF {
  const scene = new Group();
  for (const [id, material, x] of parts) {
    const node = new Group();
    node.userData['id'] = id;
    node.position.set(x, 0, 0);
    node.add(new Mesh(new BoxGeometry(1, 1, 1), material));
    scene.add(node);
  }
  return { scene } as unknown as GLTF;
}

describe('BatchedParts', () => {
  const steel = new MeshStandardMaterial({ name: 'steel' });
  const alu = new MeshStandardMaterial({ name: 'alu' });

  it('batches by finish and maps instances back to parts', () => {
    const parts = new BatchedParts();
    const added = parts.add(file([['a', steel, 0], ['b', steel, 1], ['c', alu, 3]]));
    expect(added.sort()).toEqual(['a', 'b', 'c']);
    expect(parts.batches.map((b) => b.name)).toEqual(['steel', 'alu']);
    expect(parts.partAt({ batchIndex: 0, instanceId: 1 })).toBe('b');
    expect(parts.partAt({ batchIndex: 9, instanceId: 0 })).toBeNull();
    expect(parts.partCount).toBe(3);
  });

  it('applies draw states to loaded and later files', () => {
    const parts = new BatchedParts();
    const states: Record<string, DrawState> = { late: 'off', ghost: 'ghost', paint: 'paint' };
    parts.setDrawStates((id) => states[id] ?? 'solid');
    parts.add(file([['a', steel, 0]]));
    parts.add(file([['late', steel, 1], ['b', steel, 2], ['ghost', steel, 3], ['paint', steel, 4]]));
    const batch = parts.batches[0];
    expect(batch.instanceCount).toBe(5);
    expect([0, 1, 2, 3, 4].map((i) => batch.getVisibleAt(i))).toEqual([true, false, true, false, true]);
    expect(parts.countStates()).toEqual({ solid: 2, paint: 1, ghost: 1, off: 1 });
    expect(parts.isDrawn('paint')).toBe(true);
    expect(parts.isDrawn('ghost')).toBe(false);
  });

  it('renders solid, paint and ghost passes and restores the pickable set', () => {
    const parts = new BatchedParts();
    parts.add(file([['a', steel, 0], ['g', steel, 1], ['p', steel, 2]]));
    parts.setDrawStates((id) => (id === 'g' ? 'ghost' : id === 'p' ? 'paint' : 'solid'));
    const scene = new Scene();
    scene.add(parts.root);
    const seen: { visible: boolean[]; override: string | null }[] = [];
    const renderer = {
      autoClear: true,
      render: (s: Scene) => seen.push({ visible: [0, 1, 2].map((i) => parts.batches[0].getVisibleAt(i)), override: s.overrideMaterial?.name ?? null }),
    } as unknown as WebGLRenderer;
    parts.render(renderer, scene, new PerspectiveCamera());
    expect(seen).toEqual([
      { visible: [true, false, false], override: null },
      { visible: [false, false, true], override: 'paint' },
      { visible: [false, true, false], override: 'ghost' },
    ]);
    expect([0, 1, 2].map((i) => parts.batches[0].getVisibleAt(i))).toEqual([true, false, true]);
    expect(renderer.autoClear).toBe(true);
  });

  it('poses parts relative to their installed matrix and puts them back', () => {
    const parts = new BatchedParts();
    parts.add(file([['a', steel, 5]]));
    const m = new Matrix4();
    parts.setPose(new Map([['a', new Matrix4().makeTranslation(0, 0.25, 0)]]));
    parts.batches[0].getMatrixAt(0, m);
    expect([m.elements[12], m.elements[13]]).toEqual([5, 0.25]);
    parts.setPose(new Map());
    parts.batches[0].getMatrixAt(0, m);
    expect(m.elements[13]).toBe(0);
  });

  it('switches every material to wireframe and back', () => {
    const parts = new BatchedParts();
    parts.add(file([['a', alu, 0]]));
    parts.setWireframe(true);
    expect((parts.batches[0].material as MeshStandardMaterial).wireframe).toBe(true);
    expect(parts.ghostMaterial.wireframe).toBe(true);
    parts.setWireframe(false);
    expect((parts.batches[0].material as MeshStandardMaterial).wireframe).toBe(false);
  });
});
