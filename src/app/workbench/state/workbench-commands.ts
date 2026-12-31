import { Service, inject } from '@angular/core';
import type { CommandId } from '../../data/shortcuts';
import type { Bounds, Vec3 } from '../../data/types';
import { BikeLayout } from './bike-layout';
import { BookmarkStore } from './bookmark-store';
import { ChecksStore } from './checks-store';
import { DisplayStore } from './display-store';
import { ExplodeStore } from './explode-store';
import { MeasureStore } from './measure-store';
import { ModelData } from './model-data';
import { SceneRegistry } from './scene-registry';
import { SectionStore } from './section-store';
import { SelectionStore } from './selection-store';
import { UrlStateService } from './url-state';
import { VisibilityStore } from './visibility-store';

/** Camera directions of the preset views (from the target toward the camera, glTF frame). */
export const PRESET_VIEWS: readonly { readonly id: string; readonly label: string; readonly direction: Vec3 }[] = [
  { id: 'three-quarter', label: 'Three-quarter', direction: [0.75, 0.42, -0.9] },
  { id: 'right', label: 'Right side', direction: [0, 0.05, 1] },
  { id: 'left', label: 'Left side', direction: [0, 0.05, -1] },
  { id: 'front', label: 'Front', direction: [1, 0.08, 0] },
  { id: 'rear', label: 'Rear', direction: [-1, 0.08, 0] },
  { id: 'top', label: 'Top', direction: [0.0001, 1, 0] },
];

/**
 * The actions behind buttons and keyboard shortcuts, in one place so both stay the
 * same: framing, hide, isolate, show all, undo, display modes and tool toggles.
 */
@Service()
export class WorkbenchCommands {
  private readonly data = inject(ModelData);
  private readonly selection = inject(SelectionStore);
  private readonly visibility = inject(VisibilityStore);
  private readonly registry = inject(SceneRegistry);
  private readonly display = inject(DisplayStore);
  private readonly explode = inject(ExplodeStore);
  private readonly measure = inject(MeasureStore);
  private readonly section = inject(SectionStore);
  private readonly layout = inject(BikeLayout);
  private readonly bookmarks = inject(BookmarkStore);
  private readonly url = inject(UrlStateService);
  private readonly checks = inject(ChecksStore);

  /** Runs a shortcut's command. */
  run(command: CommandId): void {
    switch (command) {
      case 'help':
        this.display.helpOpen.set(true);
        break;
      case 'search':
        this.display.partsOpen.set(true);
        this.display.searchRequests.update((n) => n + 1);
        break;
      case 'toggle-parts':
        this.display.partsOpen.update((v) => !v);
        break;
      case 'toggle-inspector':
        this.display.inspectorOpen.update((v) => !v);
        break;
      case 'toggle-stats':
        this.display.statsOpen.update((v) => !v);
        break;
      case 'escape':
        this.escape();
        break;
      case 'focus':
        this.frameParts(this.selection.selected());
        break;
      case 'frame-view':
        this.frameBike();
        break;
      case 'hide':
        this.hideSelection();
        break;
      case 'isolate':
        this.isolateSelection();
        break;
      case 'show-all':
        this.visibility.showAll();
        break;
      case 'undo':
        this.visibility.undo();
        break;
      case 'redo':
        this.visibility.redo();
        break;
      case 'mode-shaded':
        this.display.mode.set('shaded');
        break;
      case 'mode-xray':
        this.display.mode.set('xray');
        break;
      case 'mode-wireframe':
        this.display.mode.set('wireframe');
        break;
      case 'toggle-context':
        this.display.context.update((v) => !v);
        break;
      case 'toggle-section':
        this.toggleSection();
        break;
      case 'toggle-explode':
        this.explode.toggle();
        break;
      case 'toggle-measure':
        this.toggleMeasure();
        break;
      case 'save-bookmark':
        this.bookmarks.add(this.url.query(), '', '', new Date());
        this.display.inspectorOpen.set(true);
        this.display.tab.set('review');
        break;
    }
  }

  /** Escape: close the help, leave measuring, else clear the selection. */
  escape(): void {
    if (this.display.helpOpen()) this.display.helpOpen.set(false);
    else if (this.measure.active()) this.measure.toggle(false);
    else this.selection.clear();
  }

  hideSelection(): void {
    const ids = this.selection.selected();
    if (ids.length === 0) return;
    this.visibility.hide(ids);
    this.selection.clear();
  }

  isolateSelection(): void {
    const ids = this.selection.selected();
    if (ids.length) this.visibility.isolate(ids);
  }

  /** Turns the measure tool on (showing its list in the Tools tab) or off. */
  toggleMeasure(): void {
    this.measure.toggle();
    if (this.measure.active()) {
      this.display.inspectorOpen.set(true);
      this.display.tab.set('tools');
    }
  }

  /** Turns the section on through the middle of what is shown, or off. */
  toggleSection(): void {
    this.section.toggle(undefined, this.centre());
    if (this.section.state()) {
      this.display.inspectorOpen.set(true);
      this.display.tab.set('tools');
    }
  }

  /** Centre of the bike's box (or the origin before it loads). */
  centre(): [number, number, number] {
    const b = this.layout.bikeBox();
    return b ? [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2] : [0, 0, 0];
  }

  /**
   * Frames parts: the camera keeps its direction and moves to fit their drawn boxes.
   * @param ids Part ids; nothing happens when none is known.
   */
  frameParts(ids: readonly string[]): void {
    const box = this.boxOf(ids);
    if (box) this.registry.requestCamera({ kind: 'box', box });
  }

  /**
   * Frames the whole bike, optionally from a preset direction.
   * @param direction From the target toward the camera; keeps the current one when left out.
   */
  frameBike(direction?: Vec3): void {
    const catalog = this.data.catalog();
    if (!catalog) return;
    const box = this.boxOf(catalog.parts.map((p) => p.id));
    if (box) this.registry.requestCamera(direction ? { kind: 'box', box, direction } : { kind: 'box', box });
  }

  /**
   * Selects and frames a part, showing it first when it is hidden.
   * @param id The part.
   */
  reveal(id: string): void {
    if (!this.data.catalog()?.byId.has(id)) return;
    if (!this.visibility.isShown()(id)) this.visibility.setPartShown(id, true);
    this.selection.select(id);
    this.frameParts([id]);
  }

  /**
   * Shows a shared-volume pair: the first part teal, the second orange, only the two
   * shown with the rest of the bike as faint context, framed.
   */
  showPair(a: string, b: string): void {
    this.checks.pair.set({ a, b });
    this.visibility.isolate([a, b]);
    this.display.context.set(true);
    this.selection.clear();
    this.frameParts([a, b]);
  }

  /** Ends the pair view and shows the whole bike again. */
  endPair(): void {
    this.checks.clear();
    this.visibility.showAll();
  }

  /** Union of the parts' drawn boxes. */
  private boxOf(ids: readonly string[]): Bounds | null {
    let out: [number, number, number, number, number, number] | null = null;
    for (const id of ids) {
      const b = this.layout.drawnBox(id);
      if (!b) continue;
      if (!out) out = [...b];
      else for (let i = 0; i < 3; i++) {
        out[i] = Math.min(out[i], b[i]);
        out[i + 3] = Math.max(out[i + 3], b[i + 3]);
      }
    }
    return out;
  }
}
