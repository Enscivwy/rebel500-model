/**
 * Sizing and naming of view screenshots. The image is the stage's size in CSS
 * pixels times a scale (1× or 2×), shrunk when the GPU cannot draw that large.
 */

/** The scales offered for a screenshot. */
export const SCREENSHOT_SCALES = [1, 2] as const;
export type ScreenshotScale = (typeof SCREENSHOT_SCALES)[number];

/** Pixel size of a screenshot and the pixel ratio to draw it at. */
export interface ScreenshotSize {
  readonly width: number;
  readonly height: number;
  /** Device pixels per CSS pixel to render with. */
  readonly pixelRatio: number;
  /** Whether the size was reduced to fit the GPU's limit. */
  readonly reduced: boolean;
}

/**
 * The size of a screenshot of a stage.
 * @param width Stage width in CSS pixels.
 * @param height Stage height in CSS pixels.
 * @param scale Requested scale.
 * @param maxSide Largest drawing buffer side the GPU allows (`MAX_RENDERBUFFER_SIZE`).
 * @returns The size; the pixel ratio is lowered so neither side exceeds `maxSide`.
 * @throws RangeError when the stage or the limit is not a positive size.
 */
export function screenshotSize(width: number, height: number, scale: number, maxSide: number): ScreenshotSize {
  if (!(width > 0 && height > 0 && scale > 0 && maxSide > 0)) {
    throw new RangeError(`Cannot size a screenshot of ${width}×${height} at ${scale}× (limit ${maxSide}).`);
  }
  const fit = Math.min(scale, maxSide / Math.max(width, height));
  return {
    width: Math.round(width * fit),
    height: Math.round(height * fit),
    pixelRatio: fit,
    reduced: fit < scale,
  };
}

/**
 * The file name of a screenshot, such as `rebel500-view-20261229-0942-2x.png`.
 * @param when When it was taken (local time).
 * @param scale Its scale.
 */
export function screenshotFileName(when: Date, scale: number): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  const date = `${when.getFullYear()}${two(when.getMonth() + 1)}${two(when.getDate())}`;
  return `rebel500-view-${date}-${two(when.getHours())}${two(when.getMinutes())}-${scale}x.png`;
}
