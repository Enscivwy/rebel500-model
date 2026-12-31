import { CUSTOM_ELEMENTS_SCHEMA, Component, DestroyRef, effect, inject } from '@angular/core';
import { NgtArgs } from 'angular-three';
import {
  BufferGeometry,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Vec3 } from '../data/types';
import { MeasureStore } from '../workbench/state/measure-store';
import { SceneRegistry } from '../workbench/state/scene-registry';
import { PICK_EXCLUDED } from './part-picking';

const POINT = new SphereGeometry(1, 12, 8);
const POINT_MATERIAL = new MeshBasicMaterial({ color: 0x1c5fbf, depthTest: false });
const PENDING_MATERIAL = new MeshBasicMaterial({ color: 0xe07a00, depthTest: false });
const LINE_MATERIAL = new LineBasicMaterial({ color: 0x1c5fbf, depthTest: false });

/**
 * The measure tool's points and lines, drawn over the model (no depth test) and left
 * out of the pick passes. Rebuilt whenever the measurements change; a handful of
 * objects, so rebuilding is cheaper than diffing.
 */
@Component({
  selector: 'app-measure-markers',
  imports: [NgtArgs],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<ngt-primitive *args="[group]" />`,
})
export class MeasureMarkers {
  private readonly measure = inject(MeasureStore);
  private readonly registry = inject(SceneRegistry);
  protected readonly group = new Group();

  constructor() {
    this.group.renderOrder = 10;
    PICK_EXCLUDED.push(this.group);
    inject(DestroyRef).onDestroy(() => PICK_EXCLUDED.splice(PICK_EXCLUDED.indexOf(this.group), 1));
    effect(() => {
      const done = this.measure.measurements();
      const pending = this.measure.pending();
      for (const child of [...this.group.children]) {
        this.group.remove(child);
        if (child instanceof Line) child.geometry.dispose();
      }
      const radius = this.markerRadius();
      for (const m of done) {
        m.points.forEach((p) => this.addPoint(p, radius, POINT_MATERIAL));
        const geometry = new BufferGeometry().setFromPoints(m.points.map((p) => new Vector3(...p)));
        const line = new Line(geometry, LINE_MATERIAL);
        line.renderOrder = 10;
        this.group.add(line);
      }
      for (const p of pending) this.addPoint(p.point, radius, PENDING_MATERIAL);
      this.registry.invalidate();
    });
  }

  /** Marker size from the camera distance, so markers stay readable at any zoom. */
  private markerRadius(): number {
    const cam = this.registry.cameraState();
    if (!cam) return 0.002;
    const d = Math.hypot(cam.position[0] - cam.target[0], cam.position[1] - cam.target[1], cam.position[2] - cam.target[2]);
    return Math.max(0.0008, d * 0.004);
  }

  private addPoint(p: Vec3, radius: number, material: MeshBasicMaterial): void {
    const mesh = new Mesh(POINT, material);
    mesh.position.set(...(p as [number, number, number]));
    mesh.scale.setScalar(radius);
    mesh.renderOrder = 10;
    this.group.add(mesh);
  }
}
