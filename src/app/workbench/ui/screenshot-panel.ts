import { Component, inject, signal } from '@angular/core';
import { SCREENSHOT_SCALES, screenshotFileName } from '../../data/screenshot';
import { SceneRegistry } from '../state/scene-registry';
import { downloadBlob } from './download';

/** PNG screenshots of the view at 1× or 2×, rendered on demand. */
@Component({
  selector: 'wb-screenshot-panel',
  template: `
    <section class="panel-block" aria-labelledby="shot-title">
      <h3 id="shot-title">Screenshot</h3>
      <div class="flex gap-1">
        @for (s of scales; track s) {
          <button type="button" class="tool is-boxed" [disabled]="busy() || !registry.canvasReady()" (click)="take(s)">Save PNG at {{ s }}×</button>
        }
      </div>
      @if (message(); as m) {
        <p class="m-0 text-small" aria-live="polite">{{ m }}</p>
      }
    </section>
  `,
})
export class ScreenshotPanel {
  protected readonly registry = inject(SceneRegistry);
  protected readonly scales = SCREENSHOT_SCALES;
  protected readonly busy = signal(false);
  protected readonly message = signal('');

  protected async take(scale: number): Promise<void> {
    this.busy.set(true);
    try {
      const blob = await this.registry.screenshot(scale);
      const name = screenshotFileName(new Date(), scale);
      downloadBlob(blob, name);
      this.message.set(`Saved ${name}.`);
    } catch (error: unknown) {
      this.message.set(`The screenshot failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.busy.set(false);
    }
  }
}
