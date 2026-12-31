import { CUSTOM_ELEMENTS_SCHEMA, Component, DestroyRef, effect, inject, untracked } from '@angular/core';
import { injectStore } from 'angular-three';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import { PerspectiveCamera, Sphere, Box3, Vector3 } from 'three';
import type { Vec3 } from '../data/types';
import { SceneRegistry, type CameraRequest } from '../workbench/state/scene-registry';

/** Orbit target and camera, as the controls report them. */
interface OrbitLike {
  target: Vector3;
  update(): void;
  addEventListener(type: 'change' | 'end', listener: () => void): void;
  removeEventListener(type: 'change' | 'end', listener: () => void): void;
}

/**
 * Orbit controls (soba) and the camera moves the stores ask for: a pose (a link or
 * bookmark), or a fit to a box from the current or a preset direction. Never auto-rotates. The
 * camera's resting pose is written back to the registry for the URL.
 */
@Component({
  selector: 'app-camera-rig',
  imports: [NgtsOrbitControls],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<ngts-orbit-controls [options]="{ makeDefault: true, enableDamping: false, autoRotate: false, zoomSpeed: 0.8 }" />`,
})
export class CameraRig {
  private readonly store = injectStore();
  private readonly registry = inject(SceneRegistry);

  constructor() {
    effect(() => {
      const request = this.registry.cameraRequest();
      const controls = this.store.controls() as unknown as OrbitLike | null;
      if (!request || !controls) return;
      untracked(() => this.apply(request.request, controls));
    });
    // Keep the resting camera for the URL.
    effect((onCleanup) => {
      const controls = this.store.controls() as unknown as OrbitLike | null;
      if (!controls) return;
      const save = (): void => this.save(controls);
      controls.addEventListener('end', save);
      onCleanup(() => controls.removeEventListener('end', save));
    });
    inject(DestroyRef).onDestroy(() => this.registry.cameraState.set(null));
  }

  private apply(request: CameraRequest, controls: OrbitLike): void {
    const camera = this.store.snapshot.camera as PerspectiveCamera;
    if (request.kind === 'pose') {
      camera.position.set(...(request.position as [number, number, number]));
      camera.up.set(...((request.up ?? [0, 1, 0]) as [number, number, number]));
      if (request.fov) camera.fov = request.fov;
      controls.target.set(...(request.target as [number, number, number]));
    } else {
      const b = request.box;
      const sphere = new Box3(new Vector3(b[0], b[1], b[2]), new Vector3(b[3], b[4], b[5])).getBoundingSphere(new Sphere());
      const radius = Math.max(sphere.radius, 0.01);
      const dir = request.direction ? new Vector3(...request.direction) : camera.position.clone().sub(controls.target);
      if (dir.lengthSq() < 1e-9) dir.set(0.75, 0.42, -0.9);
      dir.normalize();
      const vfov = (camera.fov * Math.PI) / 180;
      const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
      const distance = radius / Math.sin(Math.min(vfov, hfov) / 2);
      controls.target.copy(sphere.center);
      camera.position.copy(sphere.center).addScaledVector(dir, distance * 1.05);
      camera.up.set(0, 1, 0);
    }
    // The bike mount refits near and far before every frame.
    camera.updateProjectionMatrix();
    controls.update();
    this.save(controls);
    this.registry.invalidate();
  }

  private save(controls: OrbitLike): void {
    const camera = this.store.snapshot.camera as PerspectiveCamera;
    this.registry.cameraState.set({
      position: camera.position.toArray() as unknown as Vec3,
      target: controls.target.toArray() as unknown as Vec3,
      fov: camera.fov,
    });
  }
}
