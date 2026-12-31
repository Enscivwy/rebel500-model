import { ContractError, assemblyBounds, assemblyTitle, diagramUrl, parseCatalog, unionBounds } from './catalog';
import { PARTS_JSON, testCatalog } from '../testing/fixtures';

describe('catalog', () => {
  const catalog = testCatalog();

  it('reads assemblies and parts, keeping optional fields and dropping unknown ones', () => {
    expect(catalog.assemblies.map((a) => a.slug)).toEqual(['01-front-wheel', 'e15-crankcase-and-sump']);
    const pa = catalog.byId.get('pa');
    expect(pa?.assemblySlug).toBe('01-front-wheel');
    expect(pa?.partNo).toBe('44620-K87-A00');
    expect(pa?.refits).toEqual({ R19: 'Axle', R21: 'Front return' });
    expect(pa && 'unknown' in pa).toBe(false);
    expect(catalog.byId.get('pb')?.catalogLabel).toBeUndefined();
    expect(catalog.byId.get('pc')?.electrical).toEqual({ group: 'Sensors', role: 'Plug' });
    expect(catalog.fixture).toBe(true);
    expect(catalog.model.revision).toBe('R1');
  });

  it('rejects malformed files with the field named', () => {
    expect(() => parseCatalog({ ...PARTS_JSON, schema: 2 }, 'm/')).toThrow(ContractError);
    const badBox = structuredClone(PARTS_JSON);
    badBox.parts[0].bbox = [1, 2, 3];
    expect(() => parseCatalog(badBox, 'm/')).toThrow(/parts\[0\]\.bbox/);
    const badAssembly = structuredClone(PARTS_JSON);
    badAssembly.parts[1].assembly = 'nope';
    expect(() => parseCatalog(badAssembly, 'm/')).toThrow(/not in assemblies/);
    const dup = structuredClone(PARTS_JSON);
    dup.parts[1].id = 'pa';
    expect(() => parseCatalog(dup, 'm/')).toThrow(/appears twice/);
  });

  it('titles assemblies, links only https diagrams and unions boxes', () => {
    expect(assemblyTitle(catalog.assemblies[1])).toBe('E15 Crankcase and sump');
    expect(diagramUrl(catalog, catalog.byId.get('pa')!)).toBe('https://example.com/front-wheel');
    expect(diagramUrl(catalog, catalog.byId.get('pc')!)).toBeNull();
    expect(unionBounds([])).toBeNull();
    expect(assemblyBounds(catalog).get('01-front-wheel')).toEqual([1, 0, -0.06, 1.14, 0.1, 0.05]);
  });
});
