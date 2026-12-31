/**
 * Parts lists for export: one row per feature as CSV, and the features grouped by
 * Honda part number with a count. Counts are of modelled features, not purchased
 * parts: one part can be several features, and several features can share a number.
 */
import type { Part } from './catalog';

/** Column headings of the parts CSV, in order. */
export const PARTS_CSV_COLUMNS = [
  'id',
  'part_number',
  'name',
  'assembly',
  'fiche',
  'catalog_label',
  'finish',
  'triangles',
  'size_x_mm',
  'size_y_mm',
  'size_z_mm',
] as const;

/** Size of a part's box in millimetres, one decimal. */
export function sizeMm(bbox: readonly number[]): [number, number, number] {
  const mm = (i: number): number => Math.round((bbox[i + 3] - bbox[i]) * 10000) / 10;
  return [mm(0), mm(1), mm(2)];
}

/**
 * One CSV field: quoted when it holds a comma, quote or line break (RFC 4180),
 * and prefixed with an apostrophe when a spreadsheet would read it as a formula.
 * @param value The value.
 */
export function csvField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows joined with CRLF, as RFC 4180 asks. */
function csv(rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  return rows.map((row) => row.map(csvField).join(',')).join('\r\n') + '\r\n';
}

/**
 * The parts as CSV, one row each.
 * @param parts The parts, in the order to list them.
 */
export function partsCsv(parts: readonly Part[]): string {
  return csv([
    PARTS_CSV_COLUMNS,
    ...parts.map((part) => {
      const [x, y, z] = sizeMm(part.bbox);
      return [part.id, part.partNo, part.name, part.assembly, part.fiche, part.catalogLabel, part.finish, part.triangles, x, y, z];
    }),
  ]);
}

/** Features that share a part number. */
export interface PartNumberLine {
  /** The Honda part number, or `null` for features without one. */
  readonly partNo: string | null;
  /** How many modelled features carry it. */
  readonly features: number;
  /** The catalogue label, or the first feature's name. */
  readonly name: string;
  readonly assemblies: readonly string[];
}

/**
 * Groups features by part number, most features first; those without a number last.
 * @param parts The parts.
 */
export function linesByPartNumber(parts: readonly Part[]): PartNumberLine[] {
  const lines = new Map<string | null, { features: number; name: string; assemblies: Set<string> }>();
  for (const part of parts) {
    const key = part.partNo ?? null;
    const line = lines.get(key) ?? { features: 0, name: part.catalogLabel ?? part.name, assemblies: new Set<string>() };
    line.features += 1;
    line.assemblies.add(part.assembly);
    lines.set(key, line);
  }
  return [...lines]
    .map(([partNo, line]) => ({ partNo, features: line.features, name: line.name, assemblies: [...line.assemblies].sort() }))
    .sort((a, b) =>
      a.partNo === null ? 1 : b.partNo === null ? -1 : b.features - a.features || a.partNo.localeCompare(b.partNo),
    );
}

/**
 * The part-number lines as CSV.
 * @param lines From {@link linesByPartNumber}.
 */
export function linesCsv(lines: readonly PartNumberLine[]): string {
  return csv([
    ['part_number', 'modelled_features', 'name', 'assemblies'],
    ...lines.map((line) => [line.partNo, line.features, line.name, line.assemblies.join('; ')]),
  ]);
}
