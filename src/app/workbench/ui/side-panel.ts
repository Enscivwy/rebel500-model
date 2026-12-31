import { Component, inject } from '@angular/core';
import { DisplayStore, type SideTab } from '../state/display-store';
import { BookmarksPanel } from './bookmarks-panel';
import { ChecksPanel } from './checks-panel';
import { ExplodePanel } from './explode-panel';
import { MeasurePanel } from './measure-panel';
import { PartInspector } from './part-inspector';
import { PartsListPanel } from './parts-list-panel';
import { RigPanel } from './rig-panel';
import { ScreenshotPanel } from './screenshot-panel';
import { SectionPanel } from './section-panel';
import { ViewsPanel } from './views-panel';

const TABS: readonly { readonly id: SideTab; readonly label: string }[] = [
  { id: 'inspect', label: 'Inspect' },
  { id: 'tools', label: 'Tools' },
  { id: 'checks', label: 'Checks' },
  { id: 'review', label: 'Review' },
];

/** The right-hand panel: Inspect, Tools, Checks and Review tabs. */
@Component({
  selector: 'wb-side-panel',
  imports: [PartInspector, SectionPanel, MeasurePanel, ExplodePanel, RigPanel, ViewsPanel, ScreenshotPanel, ChecksPanel, BookmarksPanel, PartsListPanel],
  template: `
    <div role="tablist" aria-label="Panel" class="flex gap-0.5 border-b border-rule px-2 py-1.5" (keydown)="onKey($event)">
      @for (t of tabs; track t.id) {
        <button
          type="button"
          role="tab"
          class="tool"
          [id]="'tab-' + t.id"
          [attr.aria-selected]="display.tab() === t.id"
          [attr.aria-controls]="'tabpanel-' + t.id"
          [attr.tabindex]="display.tab() === t.id ? 0 : -1"
          (click)="display.tab.set(t.id)"
        >
          {{ t.label }}
        </button>
      }
    </div>
    <div role="tabpanel" class="min-h-0 flex-1 overflow-y-auto" tabindex="0" [id]="'tabpanel-' + display.tab()" [attr.aria-labelledby]="'tab-' + display.tab()">
      @switch (display.tab()) {
        @case ('inspect') {
          <wb-part-inspector />
        }
        @case ('tools') {
          <wb-views-panel />
          <wb-section-panel />
          <wb-measure-panel />
          <wb-explode-panel />
          <wb-rig-panel />
          <wb-screenshot-panel />
        }
        @case ('checks') {
          <wb-checks-panel />
        }
        @case ('review') {
          <wb-bookmarks-panel />
          <wb-parts-list-panel />
        }
      }
    </div>
  `,
  host: { class: 'flex min-h-0 flex-1 flex-col' },
})
export class SidePanel {
  protected readonly display = inject(DisplayStore);
  protected readonly tabs = TABS;

  /** Arrow keys move between tabs, as the ARIA tabs pattern asks. */
  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const index = TABS.findIndex((t) => t.id === this.display.tab());
    const next = TABS[(index + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
    this.display.tab.set(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
    event.preventDefault();
  }
}
