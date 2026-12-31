import { CUSTOM_ELEMENTS_SCHEMA, Component, effect, inject, signal, untracked } from '@angular/core';
import { NgtArgs } from 'angular-three';
import { Group, type Mesh } from 'three';
import { morphWeights } from '../data/rig';
import { BikeLayout } from '../workbench/state/bike-layout';
import { ModelData } from '../workbench/state/model-data';
import { createGltfLoader } from '../workbench/state/model-loader';
import { RigStore } from '../workbench/state/rig-store';
import { SceneRegistry } from '../workbench/state/scene-registry';
import { partIdOf } from './batched-parts';

/**
 * The rig's flexible parts (hoses and leads whose shape changes with steering and
 * fork stroke). Away from neutral they are drawn from `rig-deform.glb`, each mesh
 * blending the four sampled shapes around the pose; their batched copies are
 * switched off meanwhile (see `BikeLayout`). Loaded on first use.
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
  private readonly meshes = signal<readonly Mesh[]>([]);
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
      const meshes = this.meshes();
      const posed = this.rig.posed();
      this.group.visible = posed && meshes.length > 0;
      if (!deform || !posed) {
        this.registry.invalidate();
        return;
      }
      const weights = morphWeights(deform, this.rig.steer(), this.rig.fork());
      const offsets = this.layout.explodeOffsets();
      const catalog = this.data.catalog();
      for (const mesh of meshes) {
        const influences = mesh.morphTargetInfluences;
        if (influences) {
          influences.fill(0);
          for (const { target, weight } of weights) if (target < influences.length) influences[target] = weight;
        }
        const part = catalog?.byId.get(partIdOf(mesh));
        const offset = part ? offsets.get(part.assemblySlug) : undefined;
        mesh.parent?.position.set(offset?.[0] ?? 0, offset?.[1] ?? 0, offset?.[2] ?? 0);
      }
      this.registry.invalidate();
    });
  }

  private async load(url: string): Promise<void> {
    try {
      const gltf = await createGltfLoader().loadAsync(url);
      const meshes: Mesh[] = [];
      gltf.scene.traverse((object) => {
        const mesh = object as Mesh;
        if (mesh.isMesh) meshes.push(mesh);
      });
      for (const mesh of meshes) {
        const holder = new Group();
        mesh.removeFromParent();
        holder.add(mesh);
        this.group.add(holder);
      }
      this.meshes.set(meshes);
      this.rig.deformReady.set(true);
    } catch (error: unknown) {
      console.error(`Could not load ${url}; flexible lines stay at rest.`, error);
    }
  }
}
