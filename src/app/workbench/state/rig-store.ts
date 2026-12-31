import { Service, computed, inject, signal } from '@angular/core';
import { clampParameter } from '../../data/rig';
import { ModelData } from './model-data';

/** Steering angle and fork stroke, as the rig panel and the URL set them. */
@Service()
export class RigStore {
  private readonly data = inject(ModelData);
  private readonly steerState = signal(0);
  private readonly forkState = signal(0);

  /** Steering angle in degrees, clamped to the rig's range (0 without a rig). */
  readonly steer = computed(() => {
    const rig = this.data.rig();
    return rig ? clampParameter(rig.steer, this.steerState()) : 0;
  });
  /** Fork stroke in mm, clamped to the rig's range (0 without a rig). */
  readonly fork = computed(() => {
    const rig = this.data.rig();
    return rig ? clampParameter(rig.fork, this.forkState()) : 0;
  });
  /** Whether the flexible-line shapes (`rig-deform.glb`) have loaded. */
  readonly deformReady = signal(false);
  /** Whether the rig is away from neutral. */
  readonly posed = computed(() => this.steer() !== 0 || this.fork() !== 0);

  setSteer(value: number): void {
    this.steerState.set(Number.isFinite(value) ? value : 0);
  }

  setFork(value: number): void {
    this.forkState.set(Number.isFinite(value) ? value : 0);
  }

  /** Back to neutral. */
  reset(): void {
    this.steerState.set(0);
    this.forkState.set(0);
  }
}
