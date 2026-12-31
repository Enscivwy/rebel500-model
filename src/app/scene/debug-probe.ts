import { Component, effect, inject } from '@angular/core';
import { beforeRender, injectStore } from 'angular-three';
import type { Vector3 } from 'three';
import { DebugStats } from '../workbench/state/debug-stats';

/** The orbit controls' target, as soba's orbit controls expose it. */
interface HasTarget {
  readonly target?: Vector3;
}

/**
 * Connects the 3D view to the debug stats window: hands over the renderer, scene,
 * camera and size, and brackets each frame. The begin hook runs before the bike
 * mount draws its passes (render priority 1), the end hook after them, so one frame's
 * time and draw counters cover all of its passes. Both return at once while the
 * window is closed.
 */
@Component({ selector: 'app-debug-probe', template: '' })
export class DebugProbe {
  private readonly store = injectStore();
  private readonly stats = inject(DebugStats);

  constructor() {
    effect((onCleanup) => {
      const gl = this.store.gl();
      const scene = this.store.scene();
      if (!gl || !scene) return;
      const detach = this.stats.attach({
        gl,
        scene,
        camera: () => this.store.snapshot.camera,
        target: () => (this.store.snapshot.controls as HasTarget | null)?.target ?? null,
        cssSize: () => [this.store.snapshot.size.width, this.store.snapshot.size.height],
      });
      onCleanup(detach);
    });
    beforeRender(({ gl }) => this.stats.frameBegin(gl.info, performance.now()), { priority: 0 });
    beforeRender(({ gl }) => this.stats.frameEnd(gl.info, performance.now()), { priority: 2 });
  }
}
