import { screenshotFileName, screenshotSize } from './screenshot';

describe('screenshot', () => {
  it('scales the stage size', () => {
    expect(screenshotSize(800, 600, 1, 8192)).toEqual({ width: 800, height: 600, pixelRatio: 1, reduced: false });
    expect(screenshotSize(800, 600, 2, 8192)).toEqual({ width: 1600, height: 1200, pixelRatio: 2, reduced: false });
  });

  it('shrinks to the GPU limit', () => {
    const size = screenshotSize(3000, 1000, 2, 4096);
    expect(size.width).toBe(4096);
    expect(size.height).toBe(1365);
    expect(size.reduced).toBe(true);
  });

  it('rejects an empty stage', () => {
    expect(() => screenshotSize(0, 600, 1, 4096)).toThrow(RangeError);
  });

  it('names the file by local time and scale', () => {
    expect(screenshotFileName(new Date(2026, 11, 29, 9, 5), 2)).toBe('rebel500-view-20261229-0905-2x.png');
  });
});
