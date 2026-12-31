import { Component, computed, input, output } from '@angular/core';
import type { GroupVisibility } from '../../data/visibility-model';

/**
 * The show/hide button of a tree row. Taken out of the tab order: the tree
 * toggles the active row's visibility with Space.
 */
@Component({
  selector: 'wb-eye-toggle',
  template: `
    <button
      type="button"
      tabindex="-1"
      class="grid size-6 place-items-center rounded text-dim hover:bg-raised hover:text-paper"
      [attr.aria-label]="label()"
      [attr.title]="label()"
      (click)="toggled.emit(); $event.stopPropagation()"
    >
      <svg viewBox="0 0 20 20" class="size-4" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6">
        @if (state() === 'hidden') {
          <path d="M3 10c1.8-3.2 4.2-4.8 7-4.8s5.2 1.6 7 4.8c-1.8 3.2-4.2 4.8-7 4.8S4.8 13.2 3 10Z" opacity="0.45" />
          <path d="M4 16 16 4" />
        } @else {
          <path
            d="M3 10c1.8-3.2 4.2-4.8 7-4.8s5.2 1.6 7 4.8c-1.8 3.2-4.2 4.8-7 4.8S4.8 13.2 3 10Z"
            [attr.stroke-dasharray]="state() === 'mixed' ? '2 2' : null"
          />
          <circle cx="10" cy="10" r="2.2" [attr.fill]="state() === 'shown' ? 'currentColor' : 'none'" />
        }
      </svg>
    </button>
  `,
  host: { class: 'contents' },
})
export class EyeToggle {
  /** Whether the row's parts are shown, hidden or some of each. */
  readonly state = input.required<GroupVisibility>();
  /** What the row is, for the button's name, such as "ABS". */
  readonly subject = input.required<string>();
  /** Emitted when pressed. */
  readonly toggled = output<void>();

  protected readonly label = computed(() =>
    this.state() === 'shown' ? `Hide ${this.subject()}` : `Show ${this.subject()}`,
  );
}
