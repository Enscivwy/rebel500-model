import { Service, signal } from '@angular/core';

/** Renderer figures, sampled a few times a second by the scene's stats probe. */
export interface RenderStats {
  /** Frames drawn per second while drawing (the canvas renders on demand). */
  readonly fps: number;
  readonly drawCalls: number;
  readonly triangles: number;
}

/** The latest renderer figures. */
@Service()
export class StatsStore {
  readonly render = signal<RenderStats>({ fps: 0, drawCalls: 0, triangles: 0 });
}
