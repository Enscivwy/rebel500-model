import { Component, DestroyRef, computed, inject } from '@angular/core';
import { formatCount } from '../../data/format';
import { ModelData } from '../state/model-data';
import { DebugStats } from '../state/debug-stats';
import { VisibilityStore } from '../state/visibility-store';

/** The collapsible stats panel over the 3D view. */
@Component({
  selector: 'wb-stats-panel',
  template: `
    <section aria-labelledby="stats-title" class="rounded-md border border-rule bg-sheet px-3 py-2 text-small">
      <h2 id="stats-title" class="m-0 mb-1 text-small font-semibold">Stats</h2>
      <dl class="m-0 grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5">
        <dt class="text-dim">Frame rate</dt>
        <dd class="m-0 text-right" data-testid="stat-fps">{{ fps() }}</dd>
        <dt class="text-dim">Draw calls</dt>
        <dd class="m-0 text-right">{{ calls() }}</dd>
        <dt class="text-dim">Triangles drawn</dt>
        <dd class="m-0 text-right">{{ triangles() }}</dd>
        <dt class="text-dim">Parts shown</dt>
        <dd class="m-0 text-right" data-testid="stat-parts">{{ visible() }}</dd>
      </dl>
      <p class="m-0 mt-1 max-w-52 text-dim">The view draws only when something changes; the rate is measured while drawing.</p>
    </section>
  `,
})
export class StatsPanel {
  private readonly stats = inject(DebugStats);
  private readonly visibility = inject(VisibilityStore);
  private readonly data = inject(ModelData);
  protected readonly fps = computed(() => `${Math.round(this.stats.snapshot()?.frame.fps ?? 0)} fps`);
  protected readonly calls = computed(() => formatCount(this.stats.snapshot()?.renderer?.drawCalls ?? 0));
  protected readonly triangles = computed(() => formatCount(this.stats.snapshot()?.renderer?.triangles ?? 0));

  constructor() {
    this.stats.start();
    inject(DestroyRef).onDestroy(() => this.stats.stop());
  }
  protected readonly visible = computed(
    () => `${formatCount(this.visibility.shownCount())} of ${formatCount(this.data.catalog()?.parts.length ?? 0)}`,
  );
}
