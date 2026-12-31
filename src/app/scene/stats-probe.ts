import { Component, inject } from '@angular/core';
import { beforeRender } from 'angular-three';
import { StatsStore } from '../workbench/state/stats-store';

/** Samples renderer figures (frame rate while drawing, draw calls, triangles) twice a second. */
@Component({ selector: 'app-stats-probe', template: '' })
export class StatsProbe {
  private readonly stats = inject(StatsStore);
  private frames = 0;
  private since = performance.now();

  constructor() {
    beforeRender(({ gl }) => {
      this.frames += 1;
      const now = performance.now();
      if (now - this.since < 500) return;
      // gl.info resets at the start of each render, so this reads the previous frame.
      this.stats.render.set({
        fps: (this.frames * 1000) / (now - this.since),
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
      });
      this.frames = 0;
      this.since = now;
    });
  }
}
