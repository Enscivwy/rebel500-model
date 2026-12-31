import { Service, computed, inject, signal } from '@angular/core';
import type { Part } from '../../data/catalog';
import { createHistory, record, redo, undo, type History } from '../../data/history';
import { ALL_VISIBLE, type VisibilityState } from '../../data/types';
import {
  groupVisibility,
  hideParts,
  isolateParts,
  sameVisibility,
  setGroupShown,
  setPartShown,
  shownTest,
  type GroupVisibility,
  type PartRef,
} from '../../data/visibility-model';
import { ModelData } from './model-data';

function ref(part: Part): PartRef {
  return { id: part.id, groupSlug: part.assemblySlug };
}

/** Hide, isolate and show-all, with undo and redo. Groups are assemblies (by slug). */
@Service()
export class VisibilityStore {
  private readonly data = inject(ModelData);
  private readonly history = signal<History<VisibilityState>>(createHistory(ALL_VISIBLE));
  private readonly parts = computed(() => this.data.catalog()?.parts ?? []);

  /** The current state. */
  readonly state = computed(() => this.history().present);
  readonly canUndo = computed(() => this.history().past.length > 0);
  readonly canRedo = computed(() => this.history().future.length > 0);

  /** Whether a part id is shown. */
  readonly isShown = computed(() => {
    const test = shownTest(this.state());
    const byId = this.data.catalog()?.byId;
    return (id: string): boolean => {
      const part = byId?.get(id);
      return part ? test(ref(part)) : false;
    };
  });

  /** Number of parts shown. */
  readonly shownCount = computed(() => {
    const test = shownTest(this.state());
    return this.parts().reduce((n, p) => n + (test(ref(p)) ? 1 : 0), 0);
  });

  /** Eye state of each assembly, by assembly key. */
  readonly assemblyStates = computed(() => {
    const byAssembly = new Map<string, PartRef[]>();
    for (const part of this.parts()) {
      const list = byAssembly.get(part.assembly) ?? [];
      list.push(ref(part));
      byAssembly.set(part.assembly, list);
    }
    const out = new Map<string, GroupVisibility>();
    for (const [key, refs] of byAssembly) out.set(key, groupVisibility(this.state(), refs));
    return out;
  });

  /** Shows or hides one part. */
  setPartShown(id: string, shown: boolean): void {
    const part = this.data.catalog()?.byId.get(id);
    if (!part) return;
    const group = this.parts().filter((p) => p.assembly === part.assembly).map((p) => p.id);
    this.apply(setPartShown(this.state(), ref(part), group, shown));
  }

  /** Shows or hides a whole assembly, by its key. */
  setAssemblyShown(assembly: string, shown: boolean): void {
    const members = this.parts().filter((p) => p.assembly === assembly);
    if (members.length === 0) return;
    this.apply(setGroupShown(this.state(), members[0].assemblySlug, members.map((p) => p.id), shown));
  }

  /** Hides parts. */
  hide(ids: readonly string[]): void {
    this.apply(hideParts(this.state(), ids));
  }

  /** Shows only these parts (all when empty). */
  isolate(ids: readonly string[]): void {
    this.apply(isolateParts(ids));
  }

  /** Shows everything. */
  showAll(): void {
    this.apply(ALL_VISIBLE);
  }

  /** Replaces the state without recording it (a link being opened). */
  restore(state: VisibilityState): void {
    this.history.set(createHistory(state));
  }

  undo(): void {
    this.history.update(undo);
  }

  redo(): void {
    this.history.update(redo);
  }

  private apply(next: VisibilityState): void {
    if (!sameVisibility(next, this.state())) this.history.update((h) => record(h, next));
  }
}
