import { Component, computed, inject } from '@angular/core';
import { DisplayStore } from '../state/display-store';
import { ModelData } from '../state/model-data';
import { VisibilityStore } from '../state/visibility-store';
import { WorkbenchCommands } from '../state/workbench-commands';

/** The gasket kits and the seal review, each row with its modelled features. */
@Component({
  selector: 'wb-seal-checks',
  template: `
    @if (seals(); as s) {
      <section class="panel-block" aria-labelledby="seals-title">
        <h3 id="seals-title">Seals and gasket kits</h3>
        <p class="m-0 text-small text-dim">{{ s.scope }}</p>
        <table class="rows" data-testid="kit-table">
          <caption class="sr-only">Gasket kit items</caption>
          <thead>
            <tr><th scope="col">Kit</th><th scope="col">Item</th><th scope="col">Part no.</th><th scope="col" class="num">Features</th><th scope="col"><span class="sr-only">Show</span></th></tr>
          </thead>
          <tbody>
            @for (k of s.kits; track $index) {
              <tr>
                <td>{{ k.kit }}</td>
                <td>{{ k.item }}<span class="block text-dim">{{ k.status }}</span></td>
                <td class="whitespace-nowrap">{{ k.partNo }}</td>
                <td class="num">{{ k.parts.length + k.shared.length }}</td>
                <td>
                  @if (k.parts.length + k.shared.length) {
                    <button type="button" class="tool" [attr.aria-label]="'Show ' + k.item" (click)="show([...k.parts, ...k.shared])">Show</button>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
        <details>
          <summary class="cursor-pointer">Seal review, {{ s.seals.length }} catalogue rows</summary>
          <table class="rows mt-2">
            <caption class="sr-only">Seal review</caption>
            <thead>
              <tr><th scope="col">Callout</th><th scope="col">Label</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Show</span></th></tr>
            </thead>
            <tbody>
              @for (r of s.seals; track $index) {
                <tr>
                  <td>{{ r.group }} / {{ r.callout }}</td>
                  <td>{{ r.label }}<span class="block whitespace-nowrap text-dim">{{ r.partNo }}</span></td>
                  <td>{{ r.status }}</td>
                  <td>
                    @if (r.parts.length) {
                      <button type="button" class="tool" [attr.aria-label]="'Show ' + r.label" (click)="show(r.parts)">Show</button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </details>
        <p class="m-0 text-small text-dim">Source: {{ s.source }}</p>
      </section>
    }
  `,
})
export class SealChecks {
  private readonly data = inject(ModelData);
  private readonly visibility = inject(VisibilityStore);
  private readonly display = inject(DisplayStore);
  private readonly commands = inject(WorkbenchCommands);
  protected readonly seals = computed(() => this.data.checks()?.seals ?? null);

  protected show(ids: readonly string[]): void {
    this.visibility.isolate(ids);
    this.display.context.set(true);
    this.commands.frameParts(ids);
  }
}
