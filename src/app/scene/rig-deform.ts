import { CUSTOM_ELEMENTS_SCHEMA, Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { NgtArgs } from 'angular-three';
import { Color, DoubleSide, Group, type Material, type Mesh } from 'three';
import { morphWeights } from '../data/rig';
import { BikeLayout } from '../workbench/state/bike-layout';
import { ModelData } from '../workbench/state/model-data';
import { createGltfLoader } from '../workbench/state/model-loader';
import { RigStore } from '../workbench/state/rig-store';
import { SceneRegistry } from '../workbench/state/scene-registry';
import { DRAWN, highlightColour, partIdOf } from './batched-parts';
import { withSectionCap } from './section-cap';

/** A material colour the highlight can tint, and the colour it had as loaded. */
interface Tintable {
  readonly material: Material & { color: Color };
  readonly base: Color;
}

/** One flexible line as drawn: the mesh, its part id and its own tintable materials. */
interface FlexibleLine {
  readonly mesh: Mesh;
  readonly partId: string;
  readonly tints: readonly Tintable[];
}

/**
 * The rig's flexible parts (hoses and leads whose shape changes with steering and
 * fork stroke). Away from neutral they are drawn from `rig-deform.glb`, each mesh
 * blending the four sampled shapes around the pose; their batched copies are
 * switched off meanwhile (see `BikeLayout`). Loaded on first use.
 *
 * While posed they behave like the batched parts: shown or hidden with their part,
 * tinted when selected, hovered or painted, picked in their blended shape (they are
 * handed to picking through `SceneRegistry.pickMeshes`), and their materials paint
 * the section's cut face like the batches' (see `withSectionCap`).
 */
@Component({
  selector: 'app-rig-deform',
  imports: [NgtArgs],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<ngt-primitive *args="[group]" />`,
})
export class RigDeform {
  private readonly data = inject(ModelData);
  private readonly rig = inject(RigStore);
  private readonly layout = inject(BikeLayout);
  private readonly registry = inject(SceneRegistry);
  private readonly lines = signal<readonly FlexibleLine[]>([]);
  private requested = false;
  protected readonly group = new Group();

  constructor() {
    effect(() => {
      const deform = this.data.rig()?.deform;
      if (!deform || !this.rig.posed() || this.requested) return;
      this.requested = true;
      untracked(() => void this.load(`${this.data.catalog()?.base ?? ''}${deform.file}`));
    });
    effect(() => {
      const deform = this.data.rig()?.deform;
      const lines = this.lines();
      const posed = this.rig.posed();
      this.group.visible = posed && lines.length > 0;
      if (!deform || !posed) {
        this.registry.invalidate();
        return;
      }
      const weights = morphWeights(deform, this.rig.steer(), this.rig.fork());
      const offsets = this.layout.explodeOffsets();
      const catalog = this.data.catalog();
      for (const { mesh, partId } of lines) {
        const influences = mesh.morphTargetInfluences;
        if (influences) {
          influences.fill(0);
          for (const { target, weight } of weights) if (target < influences.length) influences[target] = weight;
        }
        const part = catalog?.byId.get(partId);
        const offset = part ? offsets.get(part.assemblySlug) : undefined;
        mesh.parent?.position.set(offset?.[0] ?? 0, offset?.[1] ?? 0, offset?.[2] ?? 0);
      }
      this.registry.invalidate();
    });
    // Shown with their part. Ghosted parts are left out rather than drawn faint.
    effect(() => {
      const state = this.layout.partState();
      for (const { mesh, partId } of this.lines()) mesh.visible = DRAWN.includes(state(partId));
      this.registry.invalidate();
    });
    effect(() => {
      const highlights = this.layout.highlights();
      for (const { partId, tints } of this.lines()) {
        const highlight = highlights.get(partId);
        for (const { material, base } of tints) {
          if (!highlight) material.color.copy(base);
          else if (highlight === 'paintA' || highlight === 'paintB') material.color.copy(highlightColour(highlight));
          else material.color.copy(base).multiply(highlightColour(highlight));
        }
      }
      this.registry.invalidate();
    });
    inject(DestroyRef).onDestroy(() => (this.registry.pickMeshes = []));
  }

  private async load(url: string): Promise<void> {
    try {
      const gltf = await createGltfLoader().loadAsync(url);
      const meshes: Mesh[] = [];
      gltf.scene.traverse((object) => {
        const mesh = object as Mesh;
        if (mesh.isMesh) meshes.push(mesh);
      });
      const lines = meshes.map((mesh) => {
        // Read the id before the mesh leaves its node: the id can sit on an ancestor.
        const partId = partIdOf(mesh);
        const tints = ownMaterials(mesh);
        const holder = new Group();
        mesh.removeFromParent();
        holder.add(mesh);
        this.group.add(holder);
        return { mesh, partId, tints };
      });
      this.lines.set(lines);
      this.registry.pickMeshes = meshes;
      this.rig.deformReady.set(true);
    } catch (error: unknown) {
      console.error(`Could not load ${url}; flexible lines stay at rest.`, error);
    }
  }
}

/**
 * Gives a flexible line its own copies of its materials, so a highlight tints only
 * this line, and lets them cap the section like the batches do: both sides drawn,
 * back faces painted in the cap colour while the section is on.
 * @returns The materials whose colour a highlight can tint.
 */
function ownMaterials(mesh: Mesh): Tintable[] {
  const own = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((source) => {
    const material = withSectionCap(source.clone());
    material.side = DoubleSide;
    material.needsUpdate = true;
    return material;
  });
  mesh.material = Array.isArray(mesh.material) ? own : own[0];
  const tints: Tintable[] = [];
  for (const material of own) {
    const color: unknown = (material as Material & { color?: unknown }).color;
    if (color instanceof Color) tints.push({ material: material as Material & { color: Color }, base: color.clone() });
  }
  return tints;
}
