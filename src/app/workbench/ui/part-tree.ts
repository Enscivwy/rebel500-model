import {
  Component,
  DestroyRef,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
  type ElementRef,
} from '@angular/core';
import { PartSearch } from '../../data/part-search';
import { buildTreeRows, visibleRange, type TreeRow } from '../../data/tree-rows';
import type { GroupVisibility } from '../../data/visibility-model';
import { DisplayStore } from '../state/display-store';
import { SelectionStore } from '../state/selection-store';
import { assemblyTitle } from '../../data/catalog';
import { ModelData } from '../state/model-data';
import { VisibilityStore } from '../state/visibility-store';
import { WorkbenchCommands } from '../state/workbench-commands';
import { TREE_ROW_HEIGHT, TreeRowView } from './tree-row';

const COUNT = new Intl.NumberFormat('en');

/**
 * The parts panel: a search field and the virtualised tree of assemblies and parts.
 *
 * The tree keeps focus on itself and points at the active row with
 * `aria-activedescendant`, so only the rows in view need to exist in the DOM. Arrow
 * keys move and expand, Enter selects and frames (Shift adds), Space shows or hides.
 * @see https://www.w3.org/WAI/ARIA/apg/patterns/treeview/
 */
@Component({
  selector: 'wb-part-tree',
  imports: [TreeRowView],
  template: `
    <div class="grid gap-1 px-3 pt-3 pb-2">
      <label for="part-search" class="text-small font-semibold text-dim">Search parts</label>
      <input
        #search
        id="part-search"
        type="search"
        class="field w-full"
        placeholder="Name, part number, fiche or id"
        autocomplete="off"
        aria-describedby="part-search-count"
        aria-keyshortcuts="/"
        [value]="query()"
        (input)="onQuery($event)"
        (keydown.arrowdown)="focusTree($event)"
      />
      <p id="part-search-count" class="m-0 text-small text-dim" aria-live="polite">{{ resultText() }}</p>
    </div>
    <div
      #viewport
      role="tree"
      aria-label="Parts"
      aria-multiselectable="true"
      tabindex="0"
      class="relative min-h-0 flex-1 overflow-y-auto border-t border-rule"
      [attr.aria-activedescendant]="activeRowInView() ? activeKey() : null"
      (scroll)="onScroll()"
      (keydown)="onKey($event)"
    >
      <div class="relative" [style.height.px]="rows().length * rowHeight">
        <div class="absolute inset-x-0 top-0" [style.transform]="offset()">
          @for (row of windowRows(); track row.key) {
            <wb-tree-row
              [row]="row"
              [active]="row.key === activeKey()"
              [selected]="isSelected(row)"
              [visibility]="visibilityOf(row)"
              (activated)="activate(row, $event)"
              (expandToggled)="toggleExpanded(row)"
              (eyeToggled)="toggleVisibility(row)"
            />
          }
        </div>
      </div>
    </div>
  `,
  host: { class: 'flex min-h-0 flex-1 flex-col' },
})
export class PartTree {
  private readonly data = inject(ModelData);
  private readonly selection = inject(SelectionStore);
  private readonly visibility = inject(VisibilityStore);
  private readonly commands = inject(WorkbenchCommands);
  private readonly display = inject(DisplayStore);
  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>('viewport');
  private readonly searchField = viewChild.required<ElementRef<HTMLInputElement>>('search');

  protected readonly rowHeight = TREE_ROW_HEIGHT;
  protected readonly query = signal('');
  private readonly expanded = signal<ReadonlySet<string>>(new Set());
  private readonly scrollTop = signal(0);
  private readonly viewportHeight = signal(600);
  /** Key of the active row. */
  protected readonly activeKey = signal<string | null>(null);

  private readonly treeParts = computed(() => this.data.catalog()?.parts ?? []);
  private readonly assemblies = computed(() =>
    (this.data.catalog()?.assemblies ?? []).map((a) => ({ key: a.key, title: assemblyTitle(a) })),
  );
  private readonly search = computed(() => new PartSearch(this.treeParts()));
  private readonly matches = computed(() => this.search().find(this.query()));
  protected readonly rows = computed<TreeRow[]>(() =>
    buildTreeRows(this.treeParts(), this.assemblies(), this.expanded(), this.matches()),
  );
  private readonly range = computed(() => visibleRange(this.scrollTop(), this.viewportHeight(), TREE_ROW_HEIGHT, this.rows().length));
  protected readonly windowRows = computed(() => this.rows().slice(this.range().start, this.range().end));
  protected readonly offset = computed(() => `translateY(${this.range().start * TREE_ROW_HEIGHT}px)`);
  private readonly activeIndex = computed(() => {
    const key = this.activeKey();
    const index = key ? this.rows().findIndex((row) => row.key === key) : -1;
    return index >= 0 ? index : 0;
  });
  protected readonly activeRowInView = computed(() => {
    const index = this.activeIndex();
    const { start, end } = this.range();
    return this.rows().length > 0 && index >= start && index < end;
  });

  protected readonly resultText = computed(() => {
    const matches = this.matches();
    const parts = this.treeParts().length;
    if (matches === null) return `${COUNT.format(parts)} parts in ${this.assemblies().length} assemblies`;
    if (matches.length === 0) return 'No parts match. Try fewer words or a part number.';
    return `${COUNT.format(matches.length)} ${matches.length === 1 ? 'part matches' : 'parts match'}`;
  });

  constructor() {
    effect(() => {
      const rows = this.rows();
      const key = untracked(this.activeKey);
      if (rows.length > 0 && (key === null || !rows.some((row) => row.key === key))) this.activeKey.set(rows[0].key);
    });
    // A part picked in the 3D view is revealed in the tree.
    effect(() => {
      const id = this.selection.primary();
      if (!id) return;
      untracked(() => {
        const part = this.treeParts().find((p) => p.id === id);
        if (!part) return;
        if (this.matches() === null && !this.expanded().has(part.assembly)) this.expanded.set(new Set([...this.expanded(), part.assembly]));
        const key = `p-${id}`;
        this.activeKey.set(key);
        queueMicrotask(() => this.scrollToKey(key));
      });
    });
    effect(() => {
      if (this.display.searchRequests() > 0) untracked(() => this.searchField().nativeElement.focus());
    });
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const element = this.viewport().nativeElement;
      const observer = new ResizeObserver(() => this.viewportHeight.set(element.clientHeight));
      observer.observe(element);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected isSelected(row: TreeRow): boolean {
    return row.kind === 'part' && this.selection.selectedSet().has(row.part.id);
  }

  protected visibilityOf(row: TreeRow): GroupVisibility {
    if (row.kind === 'assembly') return this.visibility.assemblyStates().get(row.assembly) ?? 'shown';
    return this.visibility.isShown()(row.part.id) ? 'shown' : 'hidden';
  }

  protected onQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.viewport().nativeElement.scrollTop = 0;
    this.scrollTop.set(0);
  }

  protected onScroll(): void {
    this.scrollTop.set(this.viewport().nativeElement.scrollTop);
  }

  protected focusTree(event: Event): void {
    event.preventDefault();
    this.viewport().nativeElement.focus();
  }

  /** Selects a row's part (or a system's parts) and frames them. */
  protected activate(row: TreeRow, additive: boolean): void {
    this.activeKey.set(row.key);
    if (row.kind === 'part') {
      this.selection.select(row.part.id, additive);
      this.commands.frameParts([row.part.id]);
    } else {
      const ids = this.rowsOfAssembly(row.assembly);
      this.selection.selectMany(ids, additive);
      this.commands.frameParts(ids);
    }
  }

  protected toggleExpanded(row: TreeRow): void {
    if (row.kind !== 'assembly' || this.matches() !== null) return;
    const next = new Set(this.expanded());
    if (next.has(row.assembly)) next.delete(row.assembly);
    else next.add(row.assembly);
    this.expanded.set(next);
  }

  protected toggleVisibility(row: TreeRow): void {
    const shown = this.visibilityOf(row) === 'shown';
    if (row.kind === 'assembly') this.visibility.setAssemblyShown(row.assembly, !shown);
    else this.visibility.setPartShown(row.part.id, !shown);
  }

  protected onKey(event: KeyboardEvent): void {
    const rows = this.rows();
    if (rows.length === 0) return;
    const index = this.activeIndex();
    const row = rows[index];
    const move = (to: number): void => {
      const next = rows[Math.max(0, Math.min(rows.length - 1, to))];
      this.activeKey.set(next.key);
      this.scrollToKey(next.key);
    };
    const page = Math.max(1, Math.floor(this.viewportHeight() / TREE_ROW_HEIGHT) - 1);
    switch (event.key) {
      case 'ArrowDown':
        move(index + 1);
        break;
      case 'ArrowUp':
        move(index - 1);
        break;
      case 'PageDown':
        move(index + page);
        break;
      case 'PageUp':
        move(index - page);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(rows.length - 1);
        break;
      case 'ArrowRight':
        if (row.kind === 'assembly' && !row.expanded) this.toggleExpanded(row);
        else if (row.kind === 'assembly') move(index + 1);
        break;
      case 'ArrowLeft':
        if (row.kind === 'assembly' && row.expanded) this.toggleExpanded(row);
        else if (row.kind === 'part') move(rows.findIndex((r) => r.kind === 'assembly' && r.assembly === row.assembly));
        break;
      case 'Enter':
        this.activate(row, event.shiftKey);
        break;
      case ' ':
        this.toggleVisibility(row);
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  /** An assembly's part ids as the tree shows them (the matches while searching). */
  private rowsOfAssembly(assembly: string): string[] {
    const matches = this.matches();
    const matchSet = matches ? new Set(matches) : null;
    return this.treeParts().filter((p) => p.assembly === assembly && (!matchSet || matchSet.has(p.id))).map((p) => p.id);
  }

  private scrollToKey(key: string): void {
    const index = this.rows().findIndex((row) => row.key === key);
    if (index < 0) return;
    const element = this.viewport().nativeElement;
    const top = index * TREE_ROW_HEIGHT;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (top + TREE_ROW_HEIGHT > element.scrollTop + element.clientHeight) element.scrollTop = top + TREE_ROW_HEIGHT - element.clientHeight;
    this.scrollTop.set(element.scrollTop);
  }
}
