import { Component, computed, inject } from '@angular/core';
import type { DisplayMode } from '../../data/types';
import { DisplayStore } from '../state/display-store';
import { ExplodeStore } from '../state/explode-store';
import { MeasureStore } from '../state/measure-store';
import { ModelData } from '../state/model-data';
import { SectionStore } from '../state/section-store';
import { WorkbenchCommands } from '../state/workbench-commands';

const MODES: readonly { readonly id: DisplayMode; readonly label: string; readonly key: string }[] = [
  { id: 'shaded', label: 'Shaded', key: '1' },
  { id: 'xray', label: 'X-ray', key: '2' },
  { id: 'wireframe', label: 'Wireframe', key: '3' },
];

/** The top bar: the model's name, display modes, the main tools and the panel toggles. */
@Component({
  selector: 'wb-toolbar',
  template: `
    <div class="flex items-baseline gap-2.5 pr-2">
      <span class="wordmark">Rebel 500</span>
      <span class="hidden text-small text-dim lg:inline">{{ detail() }}</span>
    </div>
    <div role="group" aria-label="Display mode" class="flex items-center gap-0.5 border-l border-rule pl-2">
      @for (m of modes; track m.id) {
        <button type="button" class="tool" [attr.aria-pressed]="display.mode() === m.id" [attr.aria-keyshortcuts]="m.key" (click)="display.mode.set(m.id)">
          {{ m.label }}
        </button>
      }
      <button
        type="button"
        class="tool"
        aria-keyshortcuts="G"
        [attr.aria-pressed]="display.context()"
        title="Hidden parts stay as faint outlines for context"
        (click)="display.context.update(toggle)"
      >
        Context
      </button>
    </div>
    <div role="group" aria-label="Tools" class="flex items-center gap-0.5 border-l border-rule pl-2">
      <button type="button" class="tool" aria-keyshortcuts="X" [attr.aria-pressed]="section.state() !== null" (click)="commands.run('toggle-section')">Section</button>
      <button type="button" class="tool" aria-keyshortcuts="M" [attr.aria-pressed]="measure.active()" (click)="commands.run('toggle-measure')">Measure</button>
      <button type="button" class="tool" aria-keyshortcuts="E" [attr.aria-pressed]="explode.factor() > 0" (click)="commands.run('toggle-explode')">Explode</button>
    </div>
    <div class="ml-auto flex items-center gap-0.5">
      @if (sourceNote(); as note) {
        <span class="mr-2 rounded border border-rule px-2 py-0.5 text-small" [attr.title]="note.detail">{{ note.label }}</span>
      }
      <button type="button" class="tool" aria-keyshortcuts="S" [attr.aria-pressed]="display.statsOpen()" (click)="commands.run('toggle-stats')">Stats</button>
      <button type="button" class="tool" aria-keyshortcuts="[" [attr.aria-pressed]="display.partsOpen()" (click)="commands.run('toggle-parts')">Parts</button>
      <button type="button" class="tool" aria-keyshortcuts="]" [attr.aria-pressed]="display.inspectorOpen()" (click)="commands.run('toggle-inspector')">Panel</button>
      <button type="button" class="tool" aria-keyshortcuts="?" aria-label="Keyboard shortcuts" (click)="commands.run('help')">?</button>
    </div>
  `,
  host: { class: 'flex min-h-12 flex-wrap items-center gap-2 border-b border-rule bg-sheet px-3 py-1' },
})
export class WorkbenchToolbar {
  protected readonly data = inject(ModelData);
  protected readonly display = inject(DisplayStore);
  protected readonly explode = inject(ExplodeStore);
  protected readonly measure = inject(MeasureStore);
  protected readonly section = inject(SectionStore);
  protected readonly commands = inject(WorkbenchCommands);
  protected readonly modes = MODES;
  protected readonly toggle = (v: boolean): boolean => !v;

  protected readonly detail = computed(() => {
    const model = this.data.catalog()?.model;
    return model ? `${model.label} (${model.code}), model study ${model.revision}` : '';
  });

  /** What geometry is on screen, when it is not the Blender export. */
  protected readonly sourceNote = computed(() => {
    const model = this.data.catalog()?.model;
    if (!model) return null;
    if (model.source === 'fixture') return { label: 'Fixture boxes', detail: 'Every part drawn as its bounding box; real geometry is in models/.' };
    if (model.source === 'viewer') return { label: 'Viewer geometry, 1/16 mm', detail: model.precision };
    return null;
  });
}
