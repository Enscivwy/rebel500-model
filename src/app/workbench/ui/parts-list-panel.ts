import { Component, computed, inject } from '@angular/core';
import { linesByPartNumber, linesCsv, partsCsv } from '../../data/parts-export';
import { ModelData } from '../state/model-data';
import { SelectionStore } from '../state/selection-store';
import { VisibilityStore } from '../state/visibility-store';
import { downloadText } from './download';

const TOP = 12;

/** Parts lists: features by Honda part number, and CSV downloads. */
@Component({
  selector: 'wb-parts-list-panel',
  template: `
    <section class="panel-block" aria-labelledby="parts-list-title">
      <h2 id="parts-list-title">Parts list</h2>
      <p class="m-0 text-small text-dim">
        Counts are modelled features, not purchased parts: one part can be several features, and features share numbers.
      </p>
      <div class="flex flex-wrap gap-1">
        <button type="button" class="tool is-boxed" (click)="downloadShown()">CSV of shown parts ({{ shown().length }})</button>
        <button type="button" class="tool is-boxed" [disabled]="!selected().length" (click)="downloadSelected()">CSV of selection ({{ selected().length }})</button>
        <button type="button" class="tool is-boxed" (click)="downloadNumbers()">CSV by part number</button>
      </div>
      <table class="rows" data-testid="part-numbers">
        <caption class="sr-only">Most used part numbers among the shown parts</caption>
        <thead>
          <tr><th scope="col">Part no.</th><th scope="col">Name</th><th scope="col" class="num">Features</th></tr>
        </thead>
        <tbody>
          @for (line of top(); track line.partNo) {
            <tr><td class="whitespace-nowrap">{{ line.partNo }}</td><td>{{ line.name }}</td><td class="num">{{ line.features }}</td></tr>
          }
        </tbody>
      </table>
      <p class="m-0 text-small text-dim">{{ numbered() }}</p>
    </section>
  `,
})
export class PartsListPanel {
  private readonly data = inject(ModelData);
  private readonly visibility = inject(VisibilityStore);
  private readonly selection = inject(SelectionStore);

  protected readonly shown = computed(() => {
    const isShown = this.visibility.isShown();
    return (this.data.catalog()?.parts ?? []).filter((p) => isShown(p.id));
  });
  protected readonly selected = computed(() => {
    const byId = this.data.catalog()?.byId;
    return this.selection.selected().flatMap((id) => (byId?.get(id) ? [byId.get(id)!] : []));
  });
  private readonly lines = computed(() => linesByPartNumber(this.shown()));
  protected readonly top = computed(() => this.lines().filter((l) => l.partNo !== null).slice(0, TOP));
  protected readonly numbered = computed(() => {
    const lines = this.lines();
    const withNo = lines.filter((l) => l.partNo !== null);
    const without = lines.find((l) => l.partNo === null)?.features ?? 0;
    return `${withNo.length} distinct part numbers among the shown parts; ${without} shown features have no number recorded.`;
  });

  protected downloadShown(): void {
    downloadText(partsCsv(this.shown()), 'rebel500-parts-shown.csv', 'text/csv');
  }

  protected downloadSelected(): void {
    downloadText(partsCsv(this.selected()), 'rebel500-parts-selected.csv', 'text/csv');
  }

  protected downloadNumbers(): void {
    downloadText(linesCsv(this.lines()), 'rebel500-part-numbers.csv', 'text/csv');
  }
}
