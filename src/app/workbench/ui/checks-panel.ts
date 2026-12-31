import { Component, inject } from '@angular/core';
import { ModelData } from '../state/model-data';
import { BrakeChecks } from './brake-checks';
import { FitChecks } from './fit-checks';
import { SealChecks } from './seal-checks';
import { VolumeChecks } from './volume-checks';

/** The Checks tab: the model study's engineering tables, labelled as estimates. */
@Component({
  selector: 'wb-checks-panel',
  imports: [BrakeChecks, VolumeChecks, SealChecks, FitChecks],
  template: `
    @if (data.checks(); as c) {
      <div class="px-3.5 pt-3 pb-1">
        <h2 class="m-0 mb-2 text-title font-semibold">Checks</h2>
        <p class="estimate">{{ c.note }}</p>
      </div>
      <wb-volume-checks />
      <wb-brake-checks />
      <wb-seal-checks />
      <wb-fit-checks />
    } @else {
      <section class="panel-block border-t-0" aria-labelledby="checks-empty">
        <h2 id="checks-empty">Checks</h2>
        <p class="m-0 text-dim">No engineering tables in this build (checks.json is missing).</p>
      </section>
    }
  `,
})
export class ChecksPanel {
  protected readonly data = inject(ModelData);
}
