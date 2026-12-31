import { countActiveTracks, describeSection, slowest } from './debug-snapshot';

describe('debug snapshot helpers', () => {
  it('keeps the slowest loads, slowest first', () => {
    const files = [10, 50, 20, 40].map((ms, i) => ({ file: `f${i}.glb`, ms, bytes: 1 }));
    expect(slowest(files).map((f) => f.ms)).toEqual([50, 40, 20]);
    expect(slowest([])).toEqual([]);
  });

  it('describes the section plane', () => {
    expect(describeSection(null)).toBe('off');
    expect(describeSection({ axis: 'z', offset: 0.0125, flipped: true })).toBe('z 12.5 mm flipped');
  });

  it('counts the tracks a pose moves', () => {
    const partTrack = new Map([
      ['a', 0],
      ['b', 0],
      ['c', 2],
    ]);
    expect(countActiveTracks(['a', 'b', 'c', 'unknown'], partTrack)).toBe(2);
    expect(countActiveTracks([], partTrack)).toBe(0);
  });
});
