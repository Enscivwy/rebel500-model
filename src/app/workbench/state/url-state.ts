import { Injector, Service, computed, effect, inject, untracked } from '@angular/core';
import { decodeUrlState, encodeUrlState, type UrlState } from '../../data/url-codec';
import { DisplayStore } from './display-store';
import { ExplodeStore } from './explode-store';
import { ModelData } from './model-data';
import { RigStore } from './rig-store';
import { SceneRegistry } from './scene-registry';
import { SectionStore } from './section-store';
import { SelectionStore } from './selection-store';
import { VisibilityStore } from './visibility-store';

/** Delay before a change is written to the address bar. */
const WRITE_DELAY_MS = 300;

/**
 * Keeps the shareable state in the URL: read once when the catalogue is in, written
 * (with `replaceState`, so history is not flooded) a moment after each change.
 * Bookmarks save and reopen the same query string.
 */
@Service()
export class UrlStateService {
  private readonly data = inject(ModelData);
  private readonly selection = inject(SelectionStore);
  private readonly visibility = inject(VisibilityStore);
  private readonly explode = inject(ExplodeStore);
  private readonly display = inject(DisplayStore);
  private readonly section = inject(SectionStore);
  private readonly rig = inject(RigStore);
  private readonly registry = inject(SceneRegistry);
  private readonly injector = inject(Injector);
  private writing = false;

  /** The shareable state now. */
  readonly current = computed<UrlState>(() => ({
    selection: this.selection.selected(),
    camera: this.registry.cameraState(),
    visibility: this.visibility.state(),
    mode: this.display.mode(),
    context: this.display.context(),
    section: this.section.state(),
    explode: this.explode.factor(),
    steer: this.rig.steer(),
    fork: this.rig.fork(),
    debug: this.display.statsOpen(),
  }));

  /** The shareable state as a query string (no `?`). */
  readonly query = computed(() => encodeUrlState(this.current()));

  /**
   * Applies the URL's state. Call once the catalogue has loaded.
   * @returns Whether the URL carried a camera (so the page should not re-frame).
   */
  restore(): boolean {
    return this.apply(location.search);
  }

  /**
   * Applies a query string's state (a link or a bookmark).
   * @param query The query string, with or without `?`.
   * @returns Whether it carried a camera.
   */
  apply(query: string): boolean {
    const state = decodeUrlState(query);
    const byId = this.data.catalog()?.byId;
    const known = (ids: readonly string[]): string[] => ids.filter((id) => byId?.has(id));
    this.selection.selectMany(known(state.selection));
    this.visibility.restore({
      isolated: state.visibility.isolated ? known(state.visibility.isolated) : null,
      hiddenGroups: state.visibility.hiddenGroups,
      hiddenParts: known(state.visibility.hiddenParts),
    });
    this.display.mode.set(state.mode);
    this.display.context.set(state.context);
    this.section.restore(state.section);
    this.explode.set(state.explode);
    this.rig.setSteer(state.steer);
    this.rig.setFork(state.fork);
    this.display.statsOpen.set(state.debug);
    if (state.camera) {
      const cam = state.camera;
      queueMicrotask(() => this.registry.requestCamera({ kind: 'pose', position: cam.position, target: cam.target, fov: cam.fov }));
    }
    return state.camera !== null;
  }

  /** Starts writing changes to the URL. */
  startWriting(): void {
    if (this.writing) return;
    this.writing = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(
      () => {
        const query = this.query();
        untracked(() => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            const url = `${location.pathname}${query ? `?${query}` : ''}${location.hash}`;
            if (url !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(history.state, '', url);
          }, WRITE_DELAY_MS);
        });
      },
      { injector: this.injector },
    );
  }
}
