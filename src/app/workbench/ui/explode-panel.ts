import { Component, computed, inject } from '@angular/core';
import { ExplodeStore } from '../state/explode-store';

/** Explode by assembly: every assembly moves out from the bike's centre. */
@Component({
  selector: 'wb-explode-panel',
  template: `
    <section class="panel-block" aria-labelledby="explode-title">
      <h3 id="explode-title">Explode</h3>
      <label class="grid gap-1">
        <span class="flex justify-between text-small"><span>Separation of assemblies</span><span class="text-dim">{{ percent() }}</span></span>
        <input type="range" aria-label="Separation of assemblies" min="0" max="1" step="0.01" aria-keyshortcuts="E" [value]="explode.factor()" (input)="set($event)" />
      </label>
      <p class="m-0 text-small text-dim">Each assembly moves along the line from the bike's centre to its own centre. Parts inside an assembly stay together.</p>
    </section>
  `,
})
export class ExplodePanel {
  protected readonly explode = inject(ExplodeStore);
  protected readonly percent = computed(() => `${Math.round(this.explode.factor() * 100)} %`);

  protected set(event: Event): void {
    this.explode.set(Number((event.target as HTMLInputElement).value));
  }
}
