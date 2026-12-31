import { Service, signal } from '@angular/core';
import { axisSection } from '../../data/url-codec';
import type { SectionAxis, SectionState } from '../../data/types';

/** The section plane: off (`null`) or one axis plane at an offset. */
@Service()
export class SectionStore {
  readonly state = signal<SectionState | null>(null);

  /**
   * Turns the section on (through a point's coordinate on the axis) or off.
   * @param on Whether it should be on; toggles when left out.
   * @param centre Where a new plane starts, metres.
   */
  toggle(on = this.state() === null, centre: readonly [number, number, number] = [0, 0, 0]): void {
    if (!on) this.state.set(null);
    else if (this.state() === null) this.state.set(axisSection('z', centre[2]));
  }

  /** Moves the plane to another axis through the same centre. */
  setAxis(axis: SectionAxis, centre: readonly [number, number, number]): void {
    const index = { x: 0, y: 1, z: 2 }[axis];
    this.state.set(axisSection(axis, centre[index], this.state()?.flipped ?? false));
  }

  /** Sets the plane's offset along its axis, metres. */
  setOffset(offset: number): void {
    const s = this.state();
    if (s && Number.isFinite(offset)) this.state.set({ ...s, offset });
  }

  /** Swaps the kept side. */
  flip(): void {
    const s = this.state();
    if (s) this.state.set({ ...s, flipped: !s.flipped });
  }

  /** Replaces the state (a link being opened). */
  restore(state: SectionState | null): void {
    this.state.set(state);
  }
}
