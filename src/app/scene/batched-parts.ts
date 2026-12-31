import {
  BatchedMesh,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Camera,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { withSectionCap } from './section-cap';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { PickId } from '../data/pick-id';

/** Where one drawn copy of a part lives. A part with several materials has several. */
export interface PartInstance {
  /** Index of the batch in {@link BatchedParts.batches}. */
  readonly batchIndex: number;
  /** Instance id inside that batch. */
  readonly instanceId: number;
}

/**
 * How a part is drawn: `solid` with its finish, `paint` in a flat check colour (the
 * teal and orange of a shared-volume pair), `ghost` as faint see-through context,
 * or `off`.
 */
export type DrawState = 'solid' | 'paint' | 'ghost' | 'off';

/** Instance colour of a highlight. Selection and hover multiply the finish; paints replace it. */
export type Highlight = 'selected' | 'hovered' | 'paintA' | 'paintB';

const HIGHLIGHT_COLOURS: Record<Highlight, Color> = {
  selected: new Color(0.45, 0.72, 1.9),
  hovered: new Color(1.35, 1.3, 1.1),
  paintA: new Color(0x12a39a),
  paintB: new Color(0xf08a24),
};

/**
 * The colour a highlight gives a part: selection and hover multiply its finish's
 * colour by it; check paints replace the colour with it.
 * @param highlight The highlight.
 * @returns A shared colour; copy it before changing it.
 */
export function highlightColour(highlight: Highlight): Color {
  return HIGHLIGHT_COLOURS[highlight];
}

/** Opacity of ghosted parts. */
export const GHOST_OPACITY = 0.1;
const WHITE = new Color(1, 1, 1);
/** Draw states that put a part on screen, where it can be picked. */
export const DRAWN: readonly DrawState[] = ['solid', 'paint'];
const GROWTH = 1.5;
const INITIAL_CAPACITY = { instances: 1, vertices: 3, indices: 3 } as const;
const TEXTURE_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap'] as const;

interface Usage {
  instances: number;
  vertices: number;
  indices: number;
  vertexCapacity: number;
  indexCapacity: number;
}

/**
 * The part id a mesh draws: the nearest node with an `id` in its extras (the export
 * writes one on every part node), else the nearest node's name. The loader splits a
 * node with several primitives into child meshes, so the id can sit on an ancestor.
 */
export function partIdOf(object: Object3D): string {
  for (let node: Object3D | null = object; node; node = node.parent) {
    const id: unknown = node.userData['id'];
    if (typeof id === 'string' && id.length > 0) return id;
  }
  return object.parent?.name || object.name;
}

function needsUv(material: Material): boolean {
  const textured = material as unknown as Partial<Record<(typeof TEXTURE_SLOTS)[number], unknown>>;
  return TEXTURE_SLOTS.some((slot) => textured[slot] != null);
}

function dropTextures(material: Material): void {
  const textured = material as unknown as Record<string, unknown>;
  for (const slot of TEXTURE_SLOTS) if (textured[slot] != null) textured[slot] = null;
  material.needsUpdate = true;
}

/** A float copy of an attribute, de-normalising quantised values (meshopt files may quantise). */
function toFloatAttribute(attribute: BufferAttribute): BufferAttribute {
  if (attribute.array instanceof Float32Array && !attribute.normalized) return attribute;
  const floats = new Float32Array(attribute.count * attribute.itemSize);
  for (let i = 0; i < attribute.count; i++) {
    for (let c = 0; c < attribute.itemSize; c++) floats[i * attribute.itemSize + c] = attribute.getComponent(i, c);
  }
  return new BufferAttribute(floats, attribute.itemSize);
}

/** A batch-compatible copy: float position and normal, UVs only when textured, an index. */
function prepare(source: BufferGeometry, keepUv: boolean): BufferGeometry {
  const geometry = new BufferGeometry();
  const position = toFloatAttribute(source.getAttribute('position') as BufferAttribute);
  geometry.setAttribute('position', position);
  const index = source.getIndex();
  geometry.setIndex(index ?? Array.from({ length: position.count }, (_, i) => i));
  const normal = source.getAttribute('normal') as BufferAttribute | undefined;
  if (normal) geometry.setAttribute('normal', toFloatAttribute(normal));
  else geometry.computeVertexNormals();
  if (keepUv) {
    const uv = source.getAttribute('uv') as BufferAttribute | undefined;
    geometry.setAttribute('uv', uv ? toFloatAttribute(uv) : new BufferAttribute(new Float32Array(position.count * 2), 2));
  }
  return geometry;
}

/**
 * Every part drawn as instances of one {@link BatchedMesh} per finish, so nine
 * thousand parts cost a few dozen draw calls.
 *
 * Group files arrive one at a time; {@link add} appends their meshes to the batch of
 * their finish, growing its buffers when needed. Batches are created in
 * arrival order and never removed, so a batch's index (part of its GPU pick id) is
 * stable. Adapted from the Z900 and 530i workbenches.
 */
export class BatchedParts {
  /** Parent of every batch. */
  readonly root = new Group();
  /** Batches in creation order. */
  readonly batches: BatchedMesh[] = [];
  /** Bumped whenever instances are added, for views that depend on them. */
  version = 0;

  private readonly byKey = new Map<string, number>();
  private readonly usage: Usage[] = [];
  private readonly owners: string[][] = [];
  private readonly installed: Matrix4[][] = [];
  private readonly instancesByPart = new Map<string, PartInstance[]>();
  private stateOf: (partId: string) => DrawState = () => 'solid';
  private readonly states = new Map<string, DrawState>();
  private pose: ReadonlyMap<string, Matrix4> = new Map();
  private highlights: ReadonlyMap<string, Highlight> = new Map();
  private wireframe = false;
  private readonly scratch = new Matrix4();
  /** Flat material of the paint pass; instance colours give each part its colour. */
  readonly paintMaterial = withSectionCap(new MeshLambertMaterial({ color: 0xffffff, side: DoubleSide, name: 'paint' }));
  /** Faint see-through material of the ghost pass. */
  readonly ghostMaterial = new MeshBasicMaterial({
    color: 0x9fb4c4,
    transparent: true,
    opacity: GHOST_OPACITY,
    depthWrite: false,
    side: DoubleSide,
    name: 'ghost',
  });

  constructor() {
    this.root.name = 'BatchedParts';
  }

  /** Number of distinct parts added so far. */
  get partCount(): number {
    return this.instancesByPart.size;
  }

  /**
   * Adds every mesh of a loaded group file.
   * @param gltf The loaded file.
   * @returns The ids of the parts it held.
   */
  add(gltf: GLTF): string[] {
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const byKey = new Map<string, { name: string; meshes: Mesh[] }>();
    root.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const name = mesh.material.name || 'Unnamed';
      const entry = byKey.get(name) ?? { name, meshes: [] };
      entry.meshes.push(mesh);
      byKey.set(name, entry);
    });
    const added = new Set<string>();
    const sources = new Set<BufferGeometry>();
    for (const [key, { name, meshes }] of byKey) {
      const batchIndex = this.batchFor(key, name, meshes[0].material as Material);
      const batch = this.batches[batchIndex];
      const unique = [...new Set(meshes.map((mesh) => mesh.geometry))];
      const material = batch.material as Material;
      if (needsUv(material) && unique.some((g) => !g.getAttribute('uv'))) dropTextures(material);
      const prepared = unique.map((g) => prepare(g, needsUv(material)));
      this.reserve(batchIndex, meshes.length, prepared);
      const geometryIds = new Map(unique.map((g, i) => [g, batch.addGeometry(prepared[i])]));
      const usage = this.usage[batchIndex];
      for (const g of prepared) {
        usage.vertices += g.getAttribute('position').count;
        usage.indices += g.getIndex()?.count ?? 0;
        g.dispose();
      }
      for (const mesh of meshes) {
        const partId = partIdOf(mesh);
        const instanceId = batch.addInstance(geometryIds.get(mesh.geometry) ?? 0);
        this.installed[batchIndex][instanceId] = mesh.matrixWorld.clone();
        const delta = this.pose.get(partId);
        batch.setMatrixAt(instanceId, delta ? this.scratch.multiplyMatrices(delta, mesh.matrixWorld) : mesh.matrixWorld);
        const state = this.stateFor(partId);
        if (!DRAWN.includes(state)) batch.setVisibleAt(instanceId, false);
        const highlight = this.highlights.get(partId);
        if (highlight) batch.setColorAt(instanceId, HIGHLIGHT_COLOURS[highlight]);
        usage.instances += 1;
        this.owners[batchIndex][instanceId] = partId;
        const list = this.instancesByPart.get(partId) ?? [];
        list.push({ batchIndex, instanceId });
        this.instancesByPart.set(partId, list);
        added.add(partId);
      }
      for (const g of unique) sources.add(g);
    }
    for (const g of sources) g.dispose();
    this.version += 1;
    return [...added];
  }

  /** The part a pick id points to, or null. */
  partAt(id: PickId): string | null {
    return this.owners[id.batchIndex]?.[id.instanceId] ?? null;
  }

  /** Whether a part's file has loaded. */
  has(partId: string): boolean {
    return this.instancesByPart.has(partId);
  }

  /**
   * Sets how every part is drawn, now and in files still to come.
   * @param stateOf The draw state of a part id.
   */
  setDrawStates(stateOf: (partId: string) => DrawState): void {
    this.stateOf = stateOf;
    this.states.clear();
    for (const partId of this.instancesByPart.keys()) this.states.set(partId, stateOf(partId));
    this.showStates(DRAWN);
  }

  /** How many loaded parts are in each draw state. */
  countStates(): Record<DrawState, number> {
    const counts: Record<DrawState, number> = { solid: 0, paint: 0, ghost: 0, off: 0 };
    for (const partId of this.instancesByPart.keys()) counts[this.stateFor(partId)] += 1;
    return counts;
  }

  /** Whether a loaded part is drawn solid or painted (pickable). */
  isDrawn(partId: string): boolean {
    return DRAWN.includes(this.stateFor(partId));
  }

  /**
   * Draws the parts in up to three passes: solid parts with their finishes, painted
   * parts in their flat check colours, then ghosts over both without writing depth.
   * Other scene objects draw in the first pass only. Leaves the solid and painted
   * instances visible afterwards, which is what the pick passes see.
   * @param renderer The renderer.
   * @param scene The scene holding {@link root}.
   * @param camera The camera.
   */
  render(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
    const counts = this.countStates();
    if (counts.paint === 0 && counts.ghost === 0) {
      renderer.render(scene, camera);
      return;
    }
    this.showStates(['solid']);
    renderer.render(scene, camera);
    const autoClear = renderer.autoClear;
    const others = scene.children.filter((child) => child !== this.root && child.visible && !(child as { isLight?: boolean }).isLight);
    const override = scene.overrideMaterial;
    renderer.autoClear = false;
    for (const child of others) child.visible = false;
    try {
      if (counts.paint > 0) {
        this.showStates(['paint']);
        scene.overrideMaterial = this.paintMaterial;
        renderer.render(scene, camera);
      }
      if (counts.ghost > 0) {
        this.showStates(['ghost']);
        scene.overrideMaterial = this.ghostMaterial;
        renderer.render(scene, camera);
      }
    } finally {
      scene.overrideMaterial = override;
      renderer.autoClear = autoClear;
      for (const child of others) child.visible = true;
      this.showStates(DRAWN);
    }
  }

  /** Draws every batch's material as a wireframe, or back to solid faces. */
  setWireframe(on: boolean): void {
    this.wireframe = on;
    for (const batch of this.batches) {
      const material = batch.material as MeshStandardMaterial;
      material.wireframe = on;
    }
    this.paintMaterial.wireframe = on;
    this.ghostMaterial.wireframe = on;
  }

  /**
   * Moves parts away from their installed placement, now and in files still to come.
   * @param pose Model-frame delta by part id (`posed = delta × installed`).
   */
  setPose(pose: ReadonlyMap<string, Matrix4>): void {
    const previous = this.pose;
    this.pose = pose;
    const place = (partId: string): void => {
      const delta = pose.get(partId);
      for (const { batchIndex, instanceId } of this.instancesByPart.get(partId) ?? []) {
        const installed = this.installed[batchIndex][instanceId];
        this.batches[batchIndex].setMatrixAt(instanceId, delta ? this.scratch.multiplyMatrices(delta, installed) : installed);
      }
    };
    for (const partId of previous.keys()) if (!pose.has(partId)) place(partId);
    for (const partId of pose.keys()) place(partId);
  }

  /** Tints selected and hovered parts; others return to their material colour. */
  setHighlights(highlights: ReadonlyMap<string, Highlight>): void {
    const previous = this.highlights;
    this.highlights = highlights;
    const paint = (partId: string): void => {
      const h = highlights.get(partId);
      for (const { batchIndex, instanceId } of this.instancesByPart.get(partId) ?? []) {
        this.batches[batchIndex].setColorAt(instanceId, h ? HIGHLIGHT_COLOURS[h] : WHITE);
      }
    };
    for (const partId of previous.keys()) if (highlights.get(partId) !== previous.get(partId)) paint(partId);
    for (const partId of highlights.keys()) if (highlights.get(partId) !== previous.get(partId)) paint(partId);
  }

  /** World-space bounds of the shown instances' installed boxes are kept by the catalogue; this releases GPU memory. */
  dispose(): void {
    for (const batch of this.batches) {
      batch.dispose();
      (batch.material as Material).dispose();
    }
    this.paintMaterial.dispose();
    this.ghostMaterial.dispose();
  }

  private stateFor(partId: string): DrawState {
    let state = this.states.get(partId);
    if (state === undefined) {
      state = this.stateOf(partId);
      this.states.set(partId, state);
    }
    return state;
  }

  /** Makes exactly the instances in the given states visible. */
  private showStates(shown: readonly DrawState[]): void {
    for (const [partId, instances] of this.instancesByPart) {
      const visible = shown.includes(this.stateFor(partId));
      for (const { batchIndex, instanceId } of instances) {
        const batch = this.batches[batchIndex];
        if (batch.getVisibleAt(instanceId) !== visible) batch.setVisibleAt(instanceId, visible);
      }
    }
  }

  private batchFor(key: string, name: string, source: Material): number {
    const existing = this.byKey.get(key);
    if (existing !== undefined) return existing;
    const material = withSectionCap(source);
    // Cut meshes and thin shells are open; both sides are drawn so nothing vanishes.
    material.side = DoubleSide;
    (material as MeshStandardMaterial).wireframe = this.wireframe;
    material.needsUpdate = true;
    const batch = new BatchedMesh(INITIAL_CAPACITY.instances, INITIAL_CAPACITY.vertices, INITIAL_CAPACITY.indices, material);
    batch.name = name;
    batch.frustumCulled = false;
    batch.sortObjects = false;
    const index = this.batches.length;
    this.batches.push(batch);
    this.usage.push({ instances: 0, vertices: 0, indices: 0, vertexCapacity: INITIAL_CAPACITY.vertices, indexCapacity: INITIAL_CAPACITY.indices });
    this.owners.push([]);
    this.installed.push([]);
    this.byKey.set(key, index);
    this.root.add(batch);
    return index;
  }

  private reserve(batchIndex: number, instances: number, geometries: readonly BufferGeometry[]): void {
    const batch = this.batches[batchIndex];
    const usage = this.usage[batchIndex];
    const vertices = geometries.reduce((sum, g) => sum + g.getAttribute('position').count, 0);
    const indices = geometries.reduce((sum, g) => sum + (g.getIndex()?.count ?? 0), 0);
    const grow = (capacity: number, needed: number): number => Math.max(needed, Math.ceil(capacity * GROWTH));
    if (usage.instances + instances > batch.maxInstanceCount) {
      batch.setInstanceCount(usage.instances === 0 ? instances : grow(batch.maxInstanceCount, usage.instances + instances));
    }
    if (usage.vertices + vertices > usage.vertexCapacity || usage.indices + indices > usage.indexCapacity) {
      const first = usage.vertices === 0;
      usage.vertexCapacity = first ? vertices : grow(usage.vertexCapacity, usage.vertices + vertices);
      usage.indexCapacity = first ? indices : grow(usage.indexCapacity, usage.indices + indices);
      batch.setGeometrySize(usage.vertexCapacity, usage.indexCapacity);
    }
  }
}
