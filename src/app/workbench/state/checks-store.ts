import { Service, computed, signal } from '@angular/core';

/** A shared-volume pair being inspected: first part teal, second orange. */
export interface ActivePair {
  readonly a: string;
  readonly b: string;
}

/** What the Checks panel is showing in the 3D view. */
@Service()
export class ChecksStore {
  /** The pair painted teal and orange, or null. */
  readonly pair = signal<ActivePair | null>(null);
  /** Painted part ids: id -> which colour. */
  readonly paints = computed(() => {
    const pair = this.pair();
    const out = new Map<string, 'paintA' | 'paintB'>();
    if (pair) {
      out.set(pair.a, 'paintA');
      out.set(pair.b, 'paintB');
    }
    return out;
  });

  /** Stops painting. */
  clear(): void {
    this.pair.set(null);
  }
}
