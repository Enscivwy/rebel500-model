import { Component, input } from '@angular/core';
import type { StatGroup } from '../../../data/debug-format';

/** One titled group of the debug stats window: labels on the left, figures in monospace on the right. */
@Component({
  selector: 'wb-stat-group',
  template: `
    <h3 class="m-0 mb-1 text-small font-semibold" [id]="'stat-group-' + group().id">{{ group().title }}</h3>
    <dl class="m-0 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-0.5">
      @for (row of group().rows; track row.id) {
        @if (row.wide) {
          <dt class="col-span-2 text-dim">{{ row.label }}</dt>
          <dd class="col-span-2 m-0 mb-1 font-mono text-[0.75rem] leading-[1.35] [overflow-wrap:anywhere]" [attr.data-testid]="'stat-' + row.id">{{ row.value }}</dd>
        } @else {
          <dt class="text-dim">{{ row.label }}</dt>
          <dd class="m-0 text-right font-mono text-[0.75rem] leading-[1.35rem] [overflow-wrap:anywhere]" [attr.data-testid]="'stat-' + row.id">{{ row.value }}</dd>
        }
      }
    </dl>
  `,
  host: { class: 'block border-t border-rule px-3 py-2' },
})
export class StatGroupView {
  /** The group to show. */
  readonly group = input.required<StatGroup>();
}
