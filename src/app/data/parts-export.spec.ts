import { csvField, linesByPartNumber, linesCsv, partsCsv, sizeMm } from './parts-export';
import { testPart } from '../testing/fixtures';

describe('parts export', () => {
  const parts = [
    testPart('p1', 'Cam plug', { partNo: '12331-MGZ-J00' }),
    testPart('p2', 'Cam plug.001', { partNo: '12331-MGZ-J00', assembly: 'E01  Head cover' }),
    testPart('p3', '=SUM(A1)', {}),
  ];

  it('escapes fields for spreadsheets and RFC 4180', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('=1+1')).toBe("'=1+1");
    expect(csvField(undefined)).toBe('');
  });

  it('writes one row per part with sizes in mm', () => {
    const lines = partsCsv(parts).trim().split('\r\n');
    expect(lines[0].startsWith('id,part_number,name,assembly')).toBe(true);
    expect(lines).toHaveLength(4);
    expect(lines[3]).toContain("'=SUM(A1)");
    expect(sizeMm([0, 0, 0, 0.0105, 0.02, 0.03])).toEqual([10.5, 20, 30]);
  });

  it('groups features by part number, unnumbered last', () => {
    const grouped = linesByPartNumber(parts);
    expect(grouped[0]).toMatchObject({ partNo: '12331-MGZ-J00', features: 2 });
    expect(grouped[0].assemblies).toHaveLength(2);
    expect(grouped.at(-1)?.partNo).toBeNull();
    expect(linesCsv(grouped).split('\r\n')[0]).toBe('part_number,modelled_features,name,assemblies');
  });
});
