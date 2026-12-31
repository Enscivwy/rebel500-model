import { Component, computed, input } from '@angular/core';

/** The sparkline's drawing box, in SVG units. */
const WIDTH = 200;
const HEIGHT = 36;
/** The y scale shows at least this much, so a steady 60 Hz line sits low and a slow frame stands out. */
const MIN_SCALE_MS = 33.4;
/** A 60 Hz frame, drawn as the reference line. */
const BUDGET_MS = 1000 / 60;

/** Frame intervals of the last 2 s as a small line chart, with the 60 Hz budget as a dashed line. */
@Component({
  selector: 'wb-frame-sparkline',
  template: `
    <svg
      role="img"
      class="block h-9 w-full"
      [attr.viewBox]="'0 0 ' + width + ' ' + height"
      preserveAspectRatio="none"
      [attr.aria-label]="label()"
    >
      <line x1="0" [attr.x2]="width" [attr.y1]="budgetY()" [attr.y2]="budgetY()" class="stroke-dim" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" />
      @if (points()) {
        <polyline [attr.points]="points()" fill="none" class="stroke-signal" stroke-width="1.5" vector-effect="non-scaling-stroke" />
      }
    </svg>
  `,
  host: { class: 'block' },
})
export class FrameSparkline {
  /** Frame intervals in ms, oldest first. */
  readonly series = input.required<readonly number[]>();

  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
  private readonly scale = computed(() => Math.max(MIN_SCALE_MS, ...this.series()));
  protected readonly budgetY = computed(() => this.y(BUDGET_MS));
  protected readonly points = computed(() => {
    const series = this.series();
    if (series.length < 2) return '';
    const step = WIDTH / (series.length - 1);
    return series.map((ms, i) => `${(i * step).toFixed(1)},${this.y(ms).toFixed(1)}`).join(' ');
  });
  protected readonly label = computed(() => {
    const series = this.series();
    if (series.length === 0) return 'Frame time chart: no frames in the last 2 seconds';
    return `Frame time chart, last 2 seconds: ${series.length} frames, longest ${Math.max(...series).toFixed(1)} ms; dashed line at 16.7 ms`;
  });

  private y(ms: number): number {
    return HEIGHT - 1 - (Math.min(ms, this.scale()) / this.scale()) * (HEIGHT - 2);
  }
}
