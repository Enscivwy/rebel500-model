import { CUSTOM_ELEMENTS_SCHEMA, Component, effect, inject } from '@angular/core';
import { NgtArgs, beforeRender, injectStore } from 'angular-three';
import { Matrix4, Sphere, Vector3, type PerspectiveCamera } from 'three';
import { BikeLayout } from '../workbench/state/bike-layout';
import { DebugStats } from '../workbench/state/debug-stats';
import { DisplayStore } from '../workbench/state/display-store';
import { ModelData } from '../workbench/state/model-data';
import { SceneRegistry } from '../workbench/state/scene-registry';
import { SectionStore } from '../workbench/state/section-store';
import { fitClipPlanes } from './clip-planes';
import { SECTION_CAP_UNIFORMS, sectionPlane } from './section-cap';

/**
 * The bike's batched parts in the scene, kept in step with the stores: draw states
 * (visibility, display mode, context ghosts, check paints), poses (explode by
 * assembly and the rig), highlights, wireframe and the section plane. Takes over the
 * frame (render priority 1) to draw the solid, paint and ghost passes, and fits the
 * near and far planes to the bike before each frame.
 */
@Component({
  selector: 'app-bike-mount',
  imports: [NgtArgs],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<ngt-primitive *args="[root]" />`,
})
export class BikeMount {
  private readonly store = injectStore();
  private readonly registry = inject(SceneRegistry);
  private readonly layout = inject(BikeLayout);
  private readonly data = inject(ModelData);
  private readonly display = inject(DisplayStore);
  private readonly section = inject(SectionStore);
  private readonly stats = inject(DebugStats);
  private readonly sphere = new Sphere();
  private readonly toTarget = new Vector3();

  /** The batches' parent, the primitive the template renders. */
  protected readonly root = this.registry.parts.root;

  constructor() {
    effect(() => {
      this.registry.geometryVersion();
      this.registry.parts.setDrawStates(this.layout.drawState());
      this.registry.invalidate();
    });
    effect(() => {
      this.registry.geometryVersion();
      this.registry.parts.setHighlights(this.layout.highlights());
      this.registry.invalidate();
    });
    effect(() => {
      this.registry.geometryVersion();
      const start = performance.now();
      const poses = this.poses();
      this.registry.parts.setPose(poses);
      this.stats.recordPose(performance.now() - start, poses.size);
      this.registry.invalidate();
    });
    effect(() => {
      this.registry.geometryVersion();
      this.registry.parts.setWireframe(this.display.mode() === 'wireframe');
      this.registry.invalidate();
    });
    effect(() => {
      const gl = this.store.gl();
      const state = this.section.state();
      if (!gl) return;
      gl.clippingPlanes = state ? [sectionPlane(state)] : [];
      SECTION_CAP_UNIFORMS.sectionCapEnabled.value = state !== null;
      this.registry.invalidate();
    });
    effect(() => {
      const box = this.layout.bikeBox();
      if (!box) return;
      this.sphere.center.set((box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2);
      // Explode doubles each assembly's distance from the centre, so allow twice the radius.
      this.sphere.radius = Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2]);
    });
    beforeRender(
      ({ gl, scene, camera }) => {
        this.fitClip(camera as PerspectiveCamera);
        this.registry.parts.render(gl, scene, camera);
      },
      { priority: 1 },
    );
  }

  /** Explode offset times rig delta, per part. */
  private poses(): Map<string, Matrix4> {
    const catalog = this.data.catalog();
    const offsets = this.layout.explodeOffsets();
    const rig = this.layout.rigDeltas();
    const out = new Map<string, Matrix4>();
    if (!catalog || (offsets.size === 0 && rig.size === 0)) return out;
    for (const part of catalog.parts) {
      const offset = offsets.get(part.assemblySlug);
      const delta = rig.get(part.id);
      if (!offset && !delta) continue;
      const m = delta ? new Matrix4().fromArray(delta) : new Matrix4();
      if (offset) m.premultiply(new Matrix4().makeTranslation(offset[0], offset[1], offset[2]));
      out.set(part.id, m);
    }
    return out;
  }

  private fitClip(camera: PerspectiveCamera): void {
    if (this.sphere.radius <= 0) return;
    const distance = this.toTarget.copy(camera.position).distanceTo(this.sphere.center);
    const { near, far } = fitClipPlanes(distance, this.sphere.radius);
    if (Math.abs(camera.near - near) > 1e-6 || Math.abs(camera.far - far) > 1e-6) {
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
    }
  }
}
