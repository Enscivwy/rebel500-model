import { Component, computed, input, output } from '@angular/core';
import type { TreeRow } from '../../data/tree-rows';
import type { GroupVisibility } from '../../data/visibility-model';
import { EyeToggle } from './eye-toggle';

/** Height of every tree row in CSS pixels; the virtual list depends on it. */
export const TREE_ROW_HEIGHT = 28;

/** One row of the part tree: an assembly (chevron, part count) or a part (Honda part number). */
@Component({
  selector: 'wb-tree-row',
  imports: [EyeToggle],
  template: `
    @let item = row();
    @if (item.kind === 'assembly') {
      <span class="grid size-5 place-items-center text-dim" aria-hidden="true" (click)="expandToggled.emit(); $event.stopPropagation()">
        <svg viewBox="0 0 12 12" class="size-3 transition-transform" [class.rotate-90]="item.expanded">
          <path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" stroke-width="1.6" />
        </svg>
      </span>
      <span class="min-w-0 flex-1 truncate font-medium" [title]="item.title">{{ item.title }}</span>
      <span class="shrink-0 text-small text-dim">{{ item.count }}</span>
      <wb-eye-toggle [state]="visibility()" [subject]="item.title" (toggled)="eyeToggled.emit()" />
    } @else {
      <span class="min-w-0 flex-1 truncate" [title]="item.part.name">{{ item.part.name }}</span>
      @if (item.part.partNo; as partNo) {
        <span class="shrink-0 text-small text-dim">{{ partNo }}</span>
      }
      <wb-eye-toggle [state]="visibility()" [subject]="item.part.name" (toggled)="eyeToggled.emit()" />
    }
  `,
  host: {
    role: 'treeitem',
    '[id]': 'row().key',
    '[attr.aria-level]': 'row().kind === "assembly" ? 1 : 2',
    '[attr.aria-expanded]': 'row().kind === "assembly" ? assemblyExpanded() : null',
    '[attr.aria-selected]': 'selected()',
    '[attr.aria-setsize]': 'row().siblings',
    '[attr.aria-posinset]': 'row().position',
    '[class.is-active]': 'active()',
    '[class.text-dim]': 'visibility() === "hidden"',
    '[style.height.px]': 'height',
    '[style.padding-left.px]': 'row().kind === "assembly" ? 6 : 30',
    class: 'tree-row flex cursor-default items-center gap-1.5 pr-2 select-none',
    '(click)': 'activated.emit($event.shiftKey)',
  },
})
export class TreeRowView {
  /** The row to draw. */
  readonly row = input.required<TreeRow>();
  /** Whether the row is selected. */
  readonly selected = input(false);
  /** Whether the row is the tree's active (keyboard) row. */
  readonly active = input(false);
  /** Eye state of the row's parts. */
  readonly visibility = input.required<GroupVisibility>();
  /** The row was clicked; `true` when Shift was held. */
  readonly activated = output<boolean>();
  /** The chevron was clicked. */
  readonly expandToggled = output<void>();
  /** The eye was clicked. */
  readonly eyeToggled = output<void>();

  protected readonly height = TREE_ROW_HEIGHT;
  protected readonly assemblyExpanded = computed(() => {
    const row = this.row();
    return row.kind === 'assembly' ? row.expanded : false;
  });
}
