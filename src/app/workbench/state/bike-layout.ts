import { Service, computed, inject } from '@angular/core';
import { assemblyBounds, unionBounds } from '../../data/catalog';
import { groupExplodeOffsets } from '../../data/explode-math';
import { rigPose } from '../../data/rig';
import type { Bounds, Vec3 } from '../../data/types';
import type { DrawState, Highlight } from '../../scene/batched-parts';
import { ChecksStore } from './checks-store';
import { DisplayStore } from './display-store';
import { ExplodeStore } from './explode-store';
import { ModelData } from './model-data';
import { RigStore } from './rig-store';
import { SelectionStore } from './selection-store';
import { VisibilityStore } from './visibility-store';

/**
 * Where and how every part is drawn, derived from the stores: the explode offset of
 * its assembly, its rig delta, its draw state (display mode, visibility, context,
 * check paints) and its highlight. The scene applies these; the commands use the
 * same offsets to frame what is on screen.
 */
@Service()
export class BikeLayout {
  private readonly data = inject(ModelData);
  private readonly display = inject(DisplayStore);
  private readonly visibility = inject(VisibilityStore);
  private readonly selection = inject(SelectionStore);
  private readonly explode = inject(ExplodeStore);
  private readonly rig = inject(RigStore);
  private readonly checks = inject(ChecksStore);

  /** Each assembly's box, by slug. */
  readonly assemblyBoxes = computed(() => {
    const catalog = this.data.catalog();
    return catalog ? assemblyBounds(catalog) : new Map<string, Bounds>();
  });

  /** The whole bike's box. */
  readonly bikeBox = computed<Bounds | null>(() => unionBounds(this.data.catalog()?.parts ?? []));

  /** Explode offset of each assembly (metres), by slug; empty at 0. */
  readonly explodeOffsets = computed(() => {
    const box = this.bikeBox();
    if (!box) return new Map<string, Vec3>();
    const groups = [...this.assemblyBoxes()].map(([key, bounds]) => ({ key, bounds }));
    return groupExplodeOffsets(groups, box, this.explode.factor());
  });

  /** Rig delta (column-major) of each moving part; empty at neutral or without a rig. */
  readonly rigDeltas = computed(() => {
    const rig = this.data.rig();
    if (!rig || !this.rig.posed()) return new Map<string, number[]>();
    return rigPose(rig, this.rig.steer(), this.rig.fork());
  });

  /**
   * How a part would be drawn from visibility, display mode, context and paints,
   * wherever it is drawn: the batches, or the rig's posed flexible lines.
   */
  readonly partState = computed(() => {
    const shown = this.visibility.isShown();
    const mode = this.display.mode();
    const context = this.display.context();
    const selected = this.selection.selectedSet();
    const paints = this.checks.paints();
    return (id: string): DrawState => {
      if (!shown(id)) return context ? 'ghost' : 'off';
      if (paints.has(id)) return 'paint';
      if (mode === 'xray' && !selected.has(id)) return 'ghost';
      return 'solid';
    };
  });

  /**
   * How a part's batched copy is drawn now: as {@link partState}, but off for the
   * flexible lines while the rig draws them posed from `rig-deform.glb`.
   */
  readonly drawState = computed(() => {
    const state = this.partState();
    const deform = this.data.rig()?.deform;
    const swapped = deform && this.rig.posed() && this.rig.deformReady() ? new Set(deform.parts) : null;
    return (id: string): DrawState => (swapped?.has(id) ? 'off' : state(id));
  });

  /** Instance highlights: check paints, then selection, then hover. */
  readonly highlights = computed(() => {
    const out = new Map<string, Highlight>();
    const hovered = this.selection.hovered();
    if (hovered) out.set(hovered, 'hovered');
    for (const id of this.selection.selected()) out.set(id, 'selected');
    for (const [id, paint] of this.checks.paints()) out.set(id, paint);
    return out;
  });

  /**
   * A part's box as drawn: installed box shifted by its assembly's explode offset.
   * (The rig moves only the front end a little; framing ignores it.)
   * @param id The part.
   */
  drawnBox(id: string): Bounds | null {
    const part = this.data.catalog()?.byId.get(id);
    if (!part) return null;
    const [x, y, z] = this.explodeOffsets().get(part.assemblySlug) ?? [0, 0, 0];
    const b = part.bbox;
    return [b[0] + x, b[1] + y, b[2] + z, b[3] + x, b[4] + y, b[5] + z];
  }
}
