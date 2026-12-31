import { Component, DestroyRef, effect, inject, untracked } from '@angular/core';
import { injectStore } from 'angular-three';
import type { Object3D, PerspectiveCamera } from 'three';
import { MESH_SLOT } from '../data/pick-id';
import type { Vec3 } from '../data/types';
import { DebugStats } from '../workbench/state/debug-stats';
import { MeasureStore } from '../workbench/state/measure-store';
import { SceneRegistry } from '../workbench/state/scene-registry';
import { SelectionStore } from '../workbench/state/selection-store';
import { partIdOf } from './batched-parts';
import { DepthPicker } from './depth-picker';
import { GpuPicker } from './gpu-picker';

/** A pointer that moved more than this between down and up was a drag, not a click. */
const CLICK_TOLERANCE_PX = 4;

/** Objects the pick passes leave out (markers); set by the measure markers component. */
export const PICK_EXCLUDED: Object3D[] = [];

/**
 * GPU picking for the batched parts and the rig's posed flexible lines: hover names the part under the pointer, a click
 * selects it (Shift adds or removes), and in measure mode a click also reads the
 * surface point from a one-pixel depth pass. Picks are serialised: a click made while
 * one is in flight waits its turn and is never dropped.
 */
@Component({ selector: 'app-part-picking', template: '' })
export class PartPicking {
  private readonly store = injectStore();
  private readonly registry = inject(SceneRegistry);
  private readonly selection = inject(SelectionStore);
  private readonly measure = inject(MeasureStore);
  private readonly stats = inject(DebugStats);
  private idPicker: GpuPicker | null = null;
  private depthPicker: DepthPicker | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private hoverQueued = false;
  private lastMove: PointerEvent | null = null;
  private down: { x: number; y: number } | null = null;

  constructor() {
    effect((onCleanup) => {
      const gl = this.store.gl();
      const scene = this.store.scene();
      if (!gl || !scene) return;
      untracked(() => {
        this.idPicker = new GpuPicker(gl, scene);
        this.depthPicker = new DepthPicker(gl, scene);
        this.idPicker.excluded = PICK_EXCLUDED;
        this.depthPicker.excluded = PICK_EXCLUDED;
      });
      const element = gl.domElement;
      const onMove = (e: PointerEvent): void => this.onMove(e);
      const onDown = (e: PointerEvent): void => {
        this.down = { x: e.clientX, y: e.clientY };
      };
      const onUp = (e: PointerEvent): void => this.onUp(e);
      const onLeave = (): void => this.selection.hover(null);
      element.addEventListener('pointermove', onMove);
      element.addEventListener('pointerdown', onDown);
      element.addEventListener('pointerup', onUp);
      element.addEventListener('pointerleave', onLeave);
      onCleanup(() => {
        element.removeEventListener('pointermove', onMove);
        element.removeEventListener('pointerdown', onDown);
        element.removeEventListener('pointerup', onUp);
        element.removeEventListener('pointerleave', onLeave);
        this.idPicker?.dispose();
        this.depthPicker?.dispose();
      });
    });
    inject(DestroyRef).onDestroy(() => this.selection.hover(null));
  }

  /**
   * Picks the part at a CSS pixel of the canvas.
   * @returns The part id, or null over the background.
   */
  pickPart(x: number, y: number): Promise<string | null> {
    return this.enqueue(async () => {
      const picker = this.idPicker;
      const camera = this.store.snapshot.camera as PerspectiveCamera;
      const { width, height } = this.store.snapshot.size;
      if (!picker) return null;
      const parts = this.registry.parts;
      const meshes = this.registry.pickMeshes;
      const start = performance.now();
      const id = await picker.pick(camera, parts.batches, x, y, width, height, meshes);
      this.store.snapshot.invalidate();
      let partId: string | null = null;
      if (id && id.batchIndex === MESH_SLOT) {
        const mesh = meshes[id.instanceId];
        partId = mesh ? partIdOf(mesh) : null;
      } else if (id) partId = parts.partAt(id);
      this.stats.recordPick(picker.lastPassMs, performance.now() - start, partId);
      return partId;
    });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(task, task);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private local(e: PointerEvent): { x: number; y: number } {
    const rect = (e.target as HTMLElement).getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private onMove(e: PointerEvent): void {
    if (e.buttons !== 0) return;
    this.lastMove = e;
    if (this.hoverQueued) return;
    this.hoverQueued = true;
    requestAnimationFrame(() => {
      this.hoverQueued = false;
      const move = this.lastMove;
      if (!move) return;
      const { x, y } = this.local(move);
      void this.pickPart(x, y).then((id) => this.selection.hover(id));
    });
  }

  private onUp(e: PointerEvent): void {
    const start = this.down;
    this.down = null;
    if (!start || e.button !== 0) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > CLICK_TOLERANCE_PX) return;
    const { x, y } = this.local(e);
    const additive = e.shiftKey;
    if (this.measure.active()) {
      void this.measurePoint(x, y);
      return;
    }
    void this.pickPart(x, y).then((id) => {
      if (id) this.selection.select(id, additive);
      else if (!additive) this.selection.clear();
    });
  }

  private async measurePoint(x: number, y: number): Promise<void> {
    const partId = await this.pickPart(x, y);
    const point = await this.enqueue(async () => {
      const picker = this.depthPicker;
      const camera = this.store.snapshot.camera as PerspectiveCamera;
      const { width, height } = this.store.snapshot.size;
      if (!picker) return null;
      return picker.pick(camera, this.registry.parts.batches, x, y, width, height);
    });
    this.store.snapshot.invalidate();
    if (point) this.measure.addPoint(point.toArray() as unknown as Vec3, partId);
  }
}
