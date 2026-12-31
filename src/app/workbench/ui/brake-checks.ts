import { Component, computed, inject } from '@angular/core';
import { ModelData } from '../state/model-data';
import { VisibilityStore } from '../state/visibility-store';
import { DisplayStore } from '../state/display-store';
import { WorkbenchCommands } from '../state/workbench-commands';

const N3 = new Intl.NumberFormat('en', { maximumFractionDigits: 3 });

/** The front brake hose sweep: the R21 summaries and the features it checked. */
@Component({
  selector: 'wb-brake-checks',
  template: `
    @if (brake(); as b) {
      <section class="panel-block" aria-labelledby="brake-title">
        <h3 id="brake-title">Front brake hose sweep</h3>
        <p class="m-0 text-small text-dim">{{ b.scope }}</p>
        <table class="rows" data-testid="brake-table">
          <caption class="sr-only">Brake hose sweep summaries</caption>
          <thead>
            <tr><th scope="col">Sweep</th><th scope="col" class="num">Poses</th><th scope="col" class="num">Flags</th><th scope="col" class="num">Min bend radius</th></tr>
          </thead>
          <tbody>
            @for (s of b.summaries; track s.label) {
              <tr>
                <td>{{ s.label }}</td>
                <td class="num">{{ s.poses }}</td>
                <td class="num">{{ s.mountFlags + s.hoseFlags + s.extraFlags + s.selfFlags }}</td>
                <td class="num">{{ n3(s.minBendRadiusMm) }} mm</td>
              </tr>
            }
          </tbody>
        </table>
        <dl class="facts">
          <dt>Fitted length</dt>
          <dd>{{ lengthRange() }}</dd>
          <dt>Fork travel screen</dt>
          <dd>{{ b.forkTravel.poses }} poses at straight steering; smallest sampled centre distance {{ n3(b.forkTravel.minCentreDistanceMm) }} mm</dd>
          <dt>Sampled poses</dt>
          <dd>{{ b.poses.length }} in the grid, {{ flagged() }} flagged</dd>
        </dl>
        <div class="flex flex-wrap gap-1">
          <button type="button" class="tool is-boxed" (click)="show(b.targets)">Show moving neighbours ({{ b.targets.length }})</button>
          <button type="button" class="tool is-boxed" (click)="show(b.stationary)">Show fixed neighbours ({{ b.stationary.length }})</button>
        </div>
        <p class="m-0 text-small text-dim">Source: {{ b.source }}</p>
      </section>
    }
  `,
})
export class BrakeChecks {
  private readonly data = inject(ModelData);
  private readonly visibility = inject(VisibilityStore);
  private readonly display = inject(DisplayStore);
  private readonly commands = inject(WorkbenchCommands);
  protected readonly brake = computed(() => this.data.checks()?.brake ?? null);
  protected readonly flagged = computed(() => (this.brake()?.poses ?? []).filter((p) => p.flags > 0).length);
  protected readonly lengthRange = computed(() => {
    const s = this.brake()?.summaries ?? [];
    if (!s.length) return 'Not recorded';
    const lo = Math.min(...s.map((x) => x.minLengthMm));
    const hi = Math.max(...s.map((x) => x.maxLengthMm));
    return `${N3.format(lo)} to ${N3.format(hi)} mm across the sampled poses`;
  });

  protected n3(v: number): string {
    return N3.format(v);
  }

  /** Shows only these features with the rest as context, and frames them. */
  protected show(ids: readonly string[]): void {
    this.visibility.isolate(ids);
    this.display.context.set(true);
    this.commands.frameParts(ids);
  }
}
