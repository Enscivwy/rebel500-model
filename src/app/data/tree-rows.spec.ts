import { assemblyRowKey, buildTreeRows, visibleRange } from './tree-rows';
import { testPart } from '../testing/fixtures';

const PARTS = [
  testPart('a1', 'Rim', { assembly: '01  Front wheel' }),
  testPart('a2', 'Spoke', { assembly: '01  Front wheel' }),
  testPart('b1', 'Crank', { assembly: 'E16  Crank' }),
];
const ASSEMBLIES = [
  { key: '01  Front wheel', title: '01 Front wheel' },
  { key: 'E16  Crank', title: 'E16 Crank' },
  { key: '35  Brake hardware', title: '35 Brake hardware' },
];

describe('tree rows', () => {
  it('lists assemblies with parts, collapsed by default', () => {
    const rows = buildTreeRows(PARTS, ASSEMBLIES, new Set(), null);
    expect(rows.map((r) => r.key)).toEqual([assemblyRowKey('01  Front wheel'), assemblyRowKey('E16  Crank')]);
    expect(rows[0]).toMatchObject({ title: '01 Front wheel', count: 2, position: 1, siblings: 2, expanded: false });
  });

  it('expands an assembly to its parts', () => {
    const rows = buildTreeRows(PARTS, ASSEMBLIES, new Set(['01  Front wheel']), null);
    expect(rows.map((r) => r.key)).toEqual(['a-01-front-wheel', 'p-a1', 'p-a2', 'a-e16-crank']);
  });

  it('shows only matches while searching, expanded', () => {
    const rows = buildTreeRows(PARTS, ASSEMBLIES, new Set(), ['b1']);
    expect(rows.map((r) => r.key)).toEqual(['a-e16-crank', 'p-b1']);
  });

  it('computes the visible window', () => {
    expect(visibleRange(0, 100, 20, 1000, 2)).toEqual({ start: 0, end: 8 });
    expect(visibleRange(400, 100, 20, 30, 2)).toEqual({ start: 18, end: 28 });
  });
});
