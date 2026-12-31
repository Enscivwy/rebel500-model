import { Component, DestroyRef, inject } from '@angular/core';
import type { NgtState } from 'angular-three';
import { NgtCanvas } from 'angular-three/dom';
import { Vector2 } from 'three';
import { screenshotSize } from '../data/screenshot';
import { SceneRegistry } from '../workbench/state/scene-registry';
import { BikeScene } from './bike-scene';

/**
 * The WebGL canvas (angular-three). Renders on demand: the scene asks for frames when
 * something changes, so an idle workbench costs nothing. No shadows. Registers the
 * screenshot hook, which draws one frame at the requested scale and reads it back.
 */
@Component({
  selector: 'app-workbench-canvas',
  imports: [NgtCanvas, BikeScene],
  template: `
    <ngt-canvas
      frameloop="demand"
      [shadows]="false"
      [dpr]="[1, 2]"
      [camera]="{ position: [2.2, 1.3, -2.6], fov: 30, near: 0.01, far: 40 }"
      [gl]="{ antialias: true, alpha: true }"
      (created)="onCreated($event)"
    >
      <ng-template canvasContent>
        <app-bike-scene />
      </ng-template>
    </ngt-canvas>
  `,
  host: { class: 'block size-full' },
})
export class WorkbenchCanvas {
  private readonly registry = inject(SceneRegistry);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.registry.setScreenshotHandler(null));
  }

  protected onCreated(state: NgtState): void {
    this.registry.setInvalidate(() => state.invalidate());
    state.gl.setClearColor(0x000000, 0);
    this.registry.setScreenshotHandler((scale) => this.capture(state, scale));
  }

  /** Draws one frame at `scale` times the canvas size and returns it as a PNG. */
  private capture(state: NgtState, scale: number): Promise<Blob> {
    const { gl, scene, camera } = state;
    const size = gl.getSize(new Vector2());
    const previousRatio = gl.getPixelRatio();
    const maxSide = gl.capabilities.maxTextureSize;
    const shot = screenshotSize(size.x, size.y, scale, maxSide);
    gl.setPixelRatio(shot.pixelRatio);
    gl.setSize(size.x, size.y, false);
    const clearAlpha = gl.getClearAlpha();
    gl.setClearColor(0x2b3036, 1);
    try {
      this.registry.parts.render(gl, scene, camera);
      return new Promise((resolve, reject) =>
        gl.domElement.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The browser could not encode the image.'))), 'image/png'),
      );
    } finally {
      gl.setClearColor(0x000000, clearAlpha);
      gl.setPixelRatio(previousRatio);
      gl.setSize(size.x, size.y, false);
      state.invalidate();
    }
  }
}
