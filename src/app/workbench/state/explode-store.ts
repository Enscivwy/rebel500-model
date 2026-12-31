import { Service, signal } from '@angular/core';

/** How far the shown models are pulled apart: 0 installed, 1 the models' own offsets. */
@Service()
export class ExplodeStore {
  readonly factor = signal(0);

  /** Sets the factor, clamped to 0..1. */
  set(value: number): void {
    this.factor.set(Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0)));
  }

  /** Full explode, or back to installed. */
  toggle(): void {
    this.factor.set(this.factor() > 0 ? 0 : 1);
  }
}
