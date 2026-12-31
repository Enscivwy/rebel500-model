import { Service, computed, signal } from '@angular/core';
import { POINTS_NEEDED, type MeasureKind, type Measurement } from '../../data/measure-math';
import type { Vec3 } from '../../data/types';

/**
 * The measure tool: picks surface points (car frame, metres) into distances or
 * angles. Points come from the depth pick, so they lie on the drawn surface.
 */
@Service()
export class MeasureStore {
  readonly active = signal(false);
  readonly kind = signal<MeasureKind>('distance');
  private readonly pendingState = signal<readonly { point: Vec3; partId: string | null }[]>([]);
  private readonly listState = signal<readonly Measurement[]>([]);
  private nextId = 1;

  /** Points picked for the measurement in progress. */
  readonly pending = this.pendingState.asReadonly();
  /** Finished measurements, oldest first. */
  readonly measurements = this.listState.asReadonly();
  /** What the next click does, for the panel's hint. */
  readonly hint = computed(() => {
    const n = this.pending().length;
    if (this.kind() === 'distance') return n === 0 ? 'Click the first point.' : 'Click the second point.';
    return ['Click the first end.', 'Click the vertex.', 'Click the second end.'][n] ?? '';
  });

  /** Turns the tool on or off; turning off drops an unfinished measurement. */
  toggle(on = !this.active()): void {
    this.active.set(on);
    if (!on) this.pendingState.set([]);
  }

  /** Changes what is measured, dropping unfinished points. */
  setKind(kind: MeasureKind): void {
    this.kind.set(kind);
    this.pendingState.set([]);
  }

  /** Adds a picked point; completes a measurement when enough points are in. */
  addPoint(point: Vec3, partId: string | null): void {
    const pending = [...this.pendingState(), { point, partId }];
    if (pending.length < POINTS_NEEDED[this.kind()]) {
      this.pendingState.set(pending);
      return;
    }
    this.pendingState.set([]);
    this.listState.update((list) => [
      ...list,
      { id: this.nextId++, kind: this.kind(), points: pending.map((p) => p.point), partIds: pending.map((p) => p.partId) },
    ]);
  }

  remove(id: number): void {
    this.listState.update((list) => list.filter((m) => m.id !== id));
  }

  clear(): void {
    this.listState.set([]);
    this.pendingState.set([]);
  }
}
