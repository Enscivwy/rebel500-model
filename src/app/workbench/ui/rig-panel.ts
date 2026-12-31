import { Component, computed, inject } from '@angular/core';
import { ModelData } from '../state/model-data';
import { RigStore } from '../state/rig-store';

const ONE = new Intl.NumberFormat('en', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * The front-end rig: the scene's Steering deg and Fork stroke mm, as sliders that pose
 * every rigid moving part and blend the flexible lines. Needs `rig.json` (the slimmed
 * Blender rig); without it the panel says so.
 */
@Component({
  selector: 'wb-rig-panel',
  template: `
    <section class="panel-block" aria-labelledby="rig-title">
      <div class="flex items-center justify-between">
        <h3 id="rig-title">Front end</h3>
        @if (data.rig() && rig.posed()) {
          <button type="button" class="tool is-boxed" (click)="rig.reset()">Back to neutral</button>
        }
      </div>
      @if (data.rig(); as r) {
        <label class="grid gap-1">
          <span class="flex justify-between text-small"><span>Steering</span><span class="text-dim" data-testid="rig-steer">{{ steerText() }}</span></span>
          <input type="range" aria-label="Steering angle" [min]="r.steer.min" [max]="r.steer.max" step="0.5" [value]="rig.steer()" (input)="rig.setSteer(value($event))" />
        </label>
        <label class="grid gap-1">
          <span class="flex justify-between text-small"><span>Fork stroke</span><span class="text-dim" data-testid="rig-fork">{{ forkText() }}</span></span>
          <input type="range" aria-label="Fork stroke" [min]="r.fork.min" [max]="r.fork.max" step="0.5" [value]="rig.fork()" (input)="rig.setFork(value($event))" />
        </label>
        <p class="m-0 text-small text-dim">
          Driven by the model's own steering and fork properties. {{ checkText() }}
          @if (r.deform) {
            Flexible lines blend sampled shapes between poses.
          }
        </p>
      } @else {
        <p class="m-0 text-small text-dim">This model folder has no rig.json, so steering and fork stroke are unavailable.</p>
      }
    </section>
  `,
})
export class RigPanel {
  protected readonly data = inject(ModelData);
  protected readonly rig = inject(RigStore);
  protected readonly steerText = computed(() => `${ONE.format(this.rig.steer())}°`);
  protected readonly forkText = computed(() => `${ONE.format(this.rig.fork())} mm`);
  protected readonly checkText = computed(() => {
    const rig = this.data.rig();
    const checked = rig?.checkedErrorMm;
    const slim = rig?.slimming;
    return [
      checked === null || checked === undefined ? '' : `Largest difference from Blender at the checked poses: ${checked.toFixed(3)} mm.`,
      slim ? `The compact tables stay within ${slim.maxErrorMm.toFixed(4)} mm of the full export.` : '',
    ]
      .filter(Boolean)
      .join(' ');
  });

  protected value(event: Event): number {
    return Number((event.target as HTMLInputElement).value);
  }
}
