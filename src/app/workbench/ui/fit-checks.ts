import { Component, computed, inject } from '@angular/core';
import type { FitRow } from '../../data/checks';
import { DisplayStore } from '../state/display-store';
import { ModelData } from '../state/model-data';
import { VisibilityStore } from '../state/visibility-store';
import { WorkbenchCommands } from '../state/workbench-commands';

/** Engine running fits: nominal gap, target range and the smallest bound in motion. */
@Component({
  selector: 'wb-fit-checks',
  template: `
    @if (fits(); as f) {
      <section class="panel-block" aria-labelledby="fits-title">
        <h3 id="fits-title">Engine running fits</h3>
        <p class="m-0 text-small text-dim">{{ f.scope }}</p>
        <table class="rows" data-testid="fit-table">
          <caption class="sr-only">Running fits</caption>
          <thead>
            <tr><th scope="col">Fit</th><th scope="col" class="num">Gap mm</th><th scope="col" class="num">Target mm</th><th scope="col" class="num">Bound mm</th><th scope="col"><span class="sr-only">Show</span></th></tr>
          </thead>
          <tbody>
            @for (row of f.fits; track $index) {
              <tr>
                <td>{{ row.group }}</td>
                <td class="num">{{ row.diametralGapMm ?? '–' }}</td>
                <td class="num">{{ row.gapMinMm ?? '–' }} to {{ row.gapMaxMm ?? '–' }}</td>
                <td class="num">{{ row.minMotionBoundMm ?? '–' }}</td>
                <td><button type="button" class="tool" [attr.aria-label]="'Show ' + row.group + ' ' + ($index + 1)" (click)="show(row)">Show</button></td>
              </tr>
            }
          </tbody>
        </table>
        <p class="m-0 text-small text-dim">Gap is the nominal diametral gap; bound is the smallest centred radial bound across the sampled crank positions. Source: {{ f.source }}</p>
      </section>
    }
  `,
})
export class FitChecks {
  private readonly data = inject(ModelData);
  private readonly visibility = inject(VisibilityStore);
  private readonly display = inject(DisplayStore);
  private readonly commands = inject(WorkbenchCommands);
  protected readonly fits = computed(() => this.data.checks()?.fits ?? null);

  protected show(row: FitRow): void {
    const ids = [row.bore, row.shaft].filter((id): id is string => id !== null);
    this.visibility.isolate(ids);
    this.display.context.set(true);
    this.commands.frameParts(ids);
  }
}
