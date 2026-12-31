import { Component, effect, inject, untracked } from '@angular/core';
import { isTypingTarget, matchShortcut } from '../data/shortcuts';
import { WorkbenchCanvas } from '../scene/workbench-canvas';
import { DisplayStore } from './state/display-store';
import { ModelData } from './state/model-data';
import { ModelLoader } from './state/model-loader';
import { SelectionStore } from './state/selection-store';
import { UrlStateService } from './state/url-state';
import { WorkbenchCommands } from './state/workbench-commands';
import { PartTree } from './ui/part-tree';
import { ShortcutOverlay } from './ui/shortcut-overlay';
import { SidePanel } from './ui/side-panel';
import { StatsPanel } from './ui/stats-panel';
import { StatusStrip } from './ui/status-strip';
import { WorkbenchToolbar } from './ui/workbench-toolbar';

/**
 * The workbench page: top bar, parts panel, the full-size 3D view, the side panel
 * and the status strip. Starts loading, restores the URL state and handles the
 * keyboard shortcuts.
 */
@Component({
  selector: 'app-workbench-page',
  imports: [WorkbenchCanvas, WorkbenchToolbar, PartTree, SidePanel, StatsPanel, StatusStrip, ShortcutOverlay],
  template: `
    <div class="grid h-screen grid-rows-[auto_minmax(0,1fr)_auto]">
      <header><h1 class="sr-only">Rebel 500 workbench</h1><wb-toolbar /></header>
      <div class="relative min-h-0">
        <main class="stage absolute inset-0" aria-label="3D view">
          <div class="absolute inset-0" aria-hidden="true"><app-workbench-canvas /></div>
          <p class="sr-only">Drag to turn, right-drag or Shift-drag to pan, scroll to zoom, click to select. Press ? for shortcuts.</p>
          @if (display.statsOpen()) {
            <div class="absolute bottom-3 left-1/2 -translate-x-1/2"><wb-stats-panel /></div>
          }
        </main>
        @if (display.partsOpen()) {
          <aside aria-label="Parts" class="absolute inset-y-0 left-0 flex w-80 flex-col border-r border-rule bg-sheet">
            <wb-part-tree />
          </aside>
        }
        @if (display.inspectorOpen()) {
          <aside aria-label="Panel" class="absolute inset-y-0 right-0 flex w-[23rem] flex-col border-l border-rule bg-sheet">
            <wb-side-panel />
          </aside>
        }
      </div>
      <wb-status-strip />
    </div>
    <wb-shortcut-overlay [(open)]="helpOpen" />
  `,
  host: { '(document:keydown)': 'onKey($event)' },
})
export class WorkbenchPage {
  protected readonly display = inject(DisplayStore);
  protected readonly helpOpen = this.display.helpOpen;
  private readonly data = inject(ModelData);
  private readonly loader = inject(ModelLoader);
  private readonly commands = inject(WorkbenchCommands);
  private readonly selection = inject(SelectionStore);
  private readonly url = inject(UrlStateService);
  private started = false;

  constructor() {
    void this.data.load();
    effect(() => {
      const catalog = this.data.catalog();
      if (!catalog || this.started) return;
      this.started = true;
      untracked(() => {
        const hasCamera = this.url.restore();
        this.url.startWriting();
        if (!hasCamera) queueMicrotask(() => this.commands.frameBike([0.75, 0.42, -0.9]));
        void this.loader.ensure(catalog);
      });
    });
    // Picking a part brings the inspector forward.
    effect(() => {
      if (this.selection.primary()) untracked(() => this.display.tab() === 'inspect' || this.display.tab.set('inspect'));
    });
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || isTypingTarget(event.target)) return;
    const command = matchShortcut(event);
    if (!command) return;
    if (command === 'help' && this.display.helpOpen()) return;
    event.preventDefault();
    this.commands.run(command);
  }
}
