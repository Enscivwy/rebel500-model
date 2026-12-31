import { Service, computed, signal } from '@angular/core';

/** The selected parts and the part under the pointer. */
@Service()
export class SelectionStore {
  private readonly selectedState = signal<readonly string[]>([]);
  private readonly hoveredState = signal<string | null>(null);

  /** Selected part ids, in the order they were picked. */
  readonly selected = this.selectedState.asReadonly();
  /** The same as a set. */
  readonly selectedSet = computed(() => new Set(this.selected()));
  /** The part under the pointer, if any. */
  readonly hovered = this.hoveredState.asReadonly();
  /** The last picked part: the one the inspector shows. */
  readonly primary = computed(() => this.selected().at(-1) ?? null);

  /**
   * Selects a part. With `additive`, toggles it in the selection instead.
   * @param id The part.
   * @param additive Shift held.
   */
  select(id: string, additive = false): void {
    const current = this.selectedState();
    if (!additive) this.selectedState.set([id]);
    else if (current.includes(id)) this.selectedState.set(current.filter((x) => x !== id));
    else this.selectedState.set([...current, id]);
  }

  /** Replaces (or extends) the selection with several parts. */
  selectMany(ids: readonly string[], additive = false): void {
    this.selectedState.set(additive ? [...new Set([...this.selectedState(), ...ids])] : [...ids]);
  }

  /** Clears the selection. */
  clear(): void {
    if (this.selectedState().length) this.selectedState.set([]);
  }

  /** Keeps only the selected parts that pass a test (e.g. still in the view). */
  retain(keep: (id: string) => boolean): void {
    const current = this.selectedState();
    const next = current.filter(keep);
    if (next.length !== current.length) this.selectedState.set(next);
  }

  /** Sets the hovered part. */
  hover(id: string | null): void {
    if (this.hoveredState() !== id) this.hoveredState.set(id);
  }
}
