import { parseCatalog, type BikeCatalog, type Part } from '../data/catalog';

/** A small parts.json document for unit tests. */
export const PARTS_JSON = {
  schema: 1,
  model: { label: 'Bike', code: 'X', revision: 'R1', source: 'fixture', precision: 'boxes', frame: 'y-up' },
  assemblies: [
    { key: '01  Front wheel', code: '01', label: 'Front wheel', slug: '01-front-wheel', kind: 'chassis', files: ['groups/01-front-wheel.glb'], parts: 2, triangles: 24 },
    { key: 'E15  Crankcase and sump', code: 'E15', label: 'Crankcase and sump', slug: 'e15-crankcase-and-sump', kind: 'engine', files: ['groups/e15.glb'], parts: 1, triangles: 12 },
  ],
  diagrams: { 'F-14': 'https://example.com/front-wheel', 'E-15': 'javascript:alert(1)' },
  parts: [
    { id: 'pa', name: 'Axle distance collar', assembly: '01  Front wheel', kind: 'MESH', finish: 'steel', triangles: 12, bbox: [1, 0, 0, 1.02, 0.1, 0.05], file: 'groups/01-front-wheel.glb', partNo: '44620-K87-A00', fiche: 'F-14 / 5', catalogLabel: 'Front wheel distance collar', refits: { R19: 'Axle', R21: 'Front return' }, unknown: 1 },
    { id: 'pb', name: 'Axle dust seal', assembly: '01  Front wheel', kind: 'MESH', finish: 'rubber', triangles: 12, bbox: [1.1, 0, -0.06, 1.14, 0.04, -0.05], file: 'groups/01-front-wheel.glb', partNo: '91252-K35-V01', fiche: 'F-14 / 14' },
    { id: 'pc', name: 'Sump plug', assembly: 'E15  Crankcase and sump', kind: 'MESH', finish: 'iron', triangles: 12, bbox: [0.5, 0.2, 0, 0.52, 0.22, 0.02], file: 'groups/e15.glb', fiche: 'E-15 / 3', electrical: { group: 'Sensors', role: 'Plug', port: '' } },
  ],
};

/** The parsed catalogue of {@link PARTS_JSON}. */
export function testCatalog(): BikeCatalog {
  return parseCatalog(structuredClone(PARTS_JSON), 'models/');
}

/** A part with defaults, for pure-function tests. */
export function testPart(id: string, name: string, extra: Partial<Part> = {}): Part {
  return {
    id,
    name,
    assembly: '01  Front wheel',
    assemblySlug: '01-front-wheel',
    kind: 'MESH',
    finish: 'steel',
    triangles: 0,
    bbox: [0, 0, 0, 0.01, 0.02, 0.03],
    file: 'groups/a.glb',
    ...extra,
  };
}
