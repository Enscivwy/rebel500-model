import { Component, computed, inject } from '@angular/core';
import { offsetRange } from '../../data/section-math';
import type { SectionAxis } from '../../data/types';
import { BikeLayout } from '../state/bike-layout';
import { SectionStore } from '../state/section-store';
import { WorkbenchCommands } from '../state/workbench-commands';

const AXES: readonly { readonly id: SectionAxis; readonly label: string; readonly hint: string }[] = [
  { id: 'x', label: 'Across', hint: 'Plane across the bike, front to back position' },
  { id: 'y', label: 'Level', hint: 'Horizontal plane, height' },
  { id: 'z', label: 'Lengthwise', hint: 'Plane along the centre line, left to right position' },
];
const MM = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });

/** The section plane: axis, position and kept side. The cut face is painted. */
@Component({
  selector: 'wb-section-panel',
  template: `
    <section class="panel-block" aria-labelledby="section-title">
      <div class="flex items-center justify-between">
        <h3 id="section-title">Section</h3>
        <button type="button" class="tool is-boxed" aria-keyshortcuts="X" [attr.aria-pressed]="section.state() !== null" (click)="commands.toggleSection()">
          {{ section.state() ? 'Turn off' : 'Turn on' }}
        </button>
      </div>
      @if (section.state(); as s) {
        <div role="radiogroup" aria-label="Plane" class="flex gap-1">
          @for (a of axes; track a.id) {
            <button type="button" role="radio" class="tool is-boxed" [attr.aria-checked]="s.axis === a.id" [attr.title]="a.hint" (click)="setAxis(a.id)">{{ a.label }}</button>
          }
        </div>
        <label class="grid gap-1">
          <span class="flex justify-between text-small"><span>Position</span><span class="text-dim">{{ position() }}</span></span>
          <input type="range" aria-label="Section position" [min]="range().min" [max]="range().max" [step]="0.0005" [value]="s.offset" (input)="setOffset($event)" />
        </label>
        <button type="button" class="tool is-boxed justify-self-start" (click)="section.flip()">Keep the other side</button>
        <p class="m-0 text-small text-dim">The cut face of closed parts is painted; open shells show their inside in the same colour.</p>
      }
    </section>
  `,
})
export class SectionPanel {
  protected readonly section = inject(SectionStore);
  protected readonly commands = inject(WorkbenchCommands);
  private readonly layout = inject(BikeLayout);
  protected readonly axes = AXES;

  protected readonly range = computed(() => {
    const s = this.section.state();
    const box = this.layout.bikeBox();
    return s && box ? offsetRange(box, s.normal) : { min: -1, max: 1 };
  });
  protected readonly position = computed(() => `${MM.format((this.section.state()?.offset ?? 0) * 1000)} mm`);

  protected setAxis(axis: SectionAxis): void {
    this.section.setAxis(axis, this.commands.centre());
  }

  protected setOffset(event: Event): void {
    this.section.setOffset(Number((event.target as HTMLInputElement).value));
  }
}
