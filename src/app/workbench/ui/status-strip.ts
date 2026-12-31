import { Component, computed, inject } from '@angular/core';
import { formatCount, formatMb } from '../../data/format';
import { ModelData } from '../state/model-data';
import { ModelLoader } from '../state/model-loader';
import { SelectionStore } from '../state/selection-store';
import { VisibilityStore } from '../state/visibility-store';

/** The status strip: load progress, what is shown and the part under the pointer. */
@Component({
  selector: 'wb-status-strip',
  template: `
    @if (data.error(); as error) {
      <span role="alert" class="font-semibold text-caution">Could not open the model: {{ error }}</span>
    } @else {
      <span aria-live="polite">{{ loadText() }}</span>
      @if (progress().busy) {
        <span class="block h-1.5 w-40 overflow-hidden rounded-full bg-raised" role="progressbar" aria-label="Loading model files" [attr.aria-valuenow]="percent()" aria-valuemin="0" aria-valuemax="100">
          <span class="block h-full bg-signal" [style.width.%]="percent()"></span>
        </span>
      }
      <span class="text-dim">{{ summary() }}</span>
      @for (note of data.notes(); track note) {
        <span class="text-caution">{{ note }}</span>
      }
      <span class="ml-auto truncate">{{ hoverText() }}</span>
    }
  `,
  host: { role: 'contentinfo', class: 'flex min-h-7 items-center gap-3 border-t border-rule bg-sheet px-3 text-small' },
})
export class StatusStrip {
  protected readonly data = inject(ModelData);
  private readonly loader = inject(ModelLoader);
  private readonly selection = inject(SelectionStore);
  private readonly visibility = inject(VisibilityStore);

  protected readonly progress = this.loader.progress;
  protected readonly percent = computed(() => {
    const p = this.progress();
    if (p.bytesTotal > 0) return Math.round((p.bytesDone / p.bytesTotal) * 100);
    return p.filesTotal ? Math.round((p.filesDone / p.filesTotal) * 100) : 0;
  });
  protected readonly loadText = computed(() => {
    const p = this.progress();
    if (!this.data.catalog()) return 'Opening the model…';
    if (p.filesTotal === 0) return 'Preparing…';
    if (p.busy) return `Loading ${p.filesDone} of ${p.filesTotal} assemblies, ${formatMb(p.bytesDone)}`;
    if (p.failed.length) return `${p.failed.length} assembly files failed to load`;
    return 'Loaded';
  });
  protected readonly summary = computed(() => {
    const catalog = this.data.catalog();
    if (!catalog) return '';
    return `${formatCount(this.visibility.shownCount())} of ${formatCount(catalog.parts.length)} parts shown in ${catalog.assemblies.length} assemblies`;
  });
  protected readonly hoverText = computed(() => {
    const id = this.selection.hovered();
    const part = id ? this.data.catalog()?.byId.get(id) : null;
    return part ? `${part.name}${part.partNo ? `, ${part.partNo}` : ''}` : '';
  });
}
