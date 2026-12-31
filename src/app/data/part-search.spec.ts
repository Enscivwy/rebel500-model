import { PartSearch, compactNumber } from './part-search';
import { testPart } from '../testing/fixtures';

const PARTS = [
  testPart('p1aa', 'Axle dust seal', { partNo: '91252-K35-V01', fiche: 'F-14 / 14' }),
  testPart('p2bb', 'Main journal', { partNo: '13300-MGZ-D01', assembly: 'E16  Crank and connecting rods' }),
  testPart('p3cc', 'Front return • hose D', { catalogLabel: 'Brake hose' }),
];

describe('PartSearch', () => {
  const search = new PartSearch(PARTS);

  it('returns null for a blank query', () => {
    expect(search.find('   ')).toBeNull();
  });

  it('finds by words of the name, label or assembly, in any order', () => {
    expect(search.find('seal axle')).toEqual(['p1aa']);
    expect(search.find('brake hose')).toEqual(['p3cc']);
    expect(search.find('crank journal')).toEqual(['p2bb']);
  });

  it('finds a part number with or without its dashes, and a fiche callout', () => {
    expect(search.find('91252K35V01')).toEqual(['p1aa']);
    expect(search.find('13300-mgz')).toEqual(['p2bb']);
    expect(search.find('F-14')).toEqual(['p1aa']);
  });

  it('finds by id prefix only', () => {
    expect(search.find('p3cc')).toEqual(['p3cc']);
    expect(new PartSearch([testPart('pab1a', 'x')]).find('b1a')).toEqual([]);
  });

  it('compacts numbers', () => {
    expect(compactNumber('44620-K87 A00')).toBe('44620k87a00');
  });
});
