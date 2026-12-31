import { Component, computed, inject } from '@angular/core';
import { formatMeasurement, type MeasureKind, type Measurement } from '../../data/measure-math';
import { ModelData } from '../state/model-data';
import { MeasureStore } from '../state/measure-store';

/**
 * The measure tool: distance between two surface points or the angle at a vertex,
 * each point snapped to the surface under the pointer, in millimetres.
 */
@Component({
  selector: 'wb-measure-panel',
  template: `
    <section class="panel-block" aria-labelledby="measure-title">
      <div class="flex items-center justify-between">
        <h3 id="measure-title">Measure</h3>
        <button type="button" class="tool is-boxed" aria-keyshortcuts="M" [attr.aria-pressed]="measure.active()" (click)="measure.toggle()">
          {{ measure.active() ? 'Stop' : 'Start' }}
        </button>
      </div>
      <div role="radiogroup" aria-label="What to measure" class="flex gap-1">
        @for (k of kinds; track k.id) {
          <button type="button" role="radio" class="tool is-boxed" [attr.aria-checked]="measure.kind() === k.id" (click)="setKind(k.id)">{{ k.label }}</button>
        }
      </div>
      @if (measure.active()) {
        <p class="m-0 text-small" aria-live="polite">{{ measure.hint() }} Points snap to the surface under the pointer.</p>
        <p class="m-0 text-small text-dim">{{ precision() }}</p>
      }
      @if (measure.measurements().length) {
        <ol class="m-0 grid list-none gap-1 p-0" aria-label="Measurements">
          @for (m of measure.measurements(); track m.id) {
            <li class="flex items-center gap-2">
              <span class="w-6 text-small text-dim">{{ $index + 1 }}</span>
              <span class="flex-1" data-testid="measurement">{{ value(m) }}</span>
              <span class="text-small text-dim">{{ ends(m) }}</span>
              <button type="button" class="tool" [attr.aria-label]="'Delete measurement ' + ($index + 1)" (click)="measure.remove(m.id)">×</button>
            </li>
          }
        </ol>
        <button type="button" class="tool is-boxed justify-self-start" (click)="measure.clear()">Clear all</button>
      }
    </section>
  `,
})
export class MeasurePanel {
  protected readonly measure = inject(MeasureStore);
  private readonly data = inject(ModelData);
  protected readonly kinds: readonly { id: MeasureKind; label: string }[] = [
    { id: 'distance', label: 'Distance' },
    { id: 'angle', label: 'Angle' },
  ];

  /** How exactly the geometry under the points is stored (from parts.json); nothing for the fixture boxes. */
  protected readonly precision = computed(() => {
    const model = this.data.catalog()?.model;
    return model && model.source !== 'fixture' ? model.precision : '';
  });

  protected setKind(kind: MeasureKind): void {
    this.measure.setKind(kind);
    this.measure.toggle(true);
  }

  protected value(m: Measurement): string {
    return formatMeasurement(m);
  }

  /** The parts under the end points, as short labels. */
  protected ends(m: Measurement): string {
    const parts = this.data.catalog()?.byId;
    const names = m.partIds.map((id) => (id ? (parts?.get(id)?.name ?? '') : '').split(' ').slice(0, 3).join(' '));
    return names.filter(Boolean).join(' → ');
  }
}
