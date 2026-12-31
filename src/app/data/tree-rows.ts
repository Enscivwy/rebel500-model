import type { Part } from './catalog';

/** An assembly row of the part tree. */
export interface AssemblyRow {
  readonly kind: 'assembly';
  /** Stable DOM id for the row. */
  readonly key: string;
  /** The assembly key (collection name). */
  readonly assembly: string;
  /** What the row shows, such as `01 Front wheel`. */
  readonly title: string;
  readonly expanded: boolean;
  /** Parts under it: all of the view's, or the matches while searching. */
  readonly count: number;
  /** 1-based position among the assemblies shown, for `aria-posinset`. */
  readonly position: number;
  readonly siblings: number;
}

/** A part row of the part tree. */
export interface PartRow {
  readonly kind: 'part';
  readonly key: string;
  readonly part: Part;
  readonly assembly: string;
  readonly position: number;
  readonly siblings: number;
}

/** One row of the flattened, virtualised tree. */
export type TreeRow = AssemblyRow | PartRow;

/** A DOM-safe key for an assembly name. */
export function assemblyRowKey(assembly: string): string {
  return `a-${assembly.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

/**
 * Flattens parts into tree rows: each assembly, followed by its parts when expanded.
 * While searching, only assemblies with matches are listed, each expanded to its matches.
 * @param parts The parts, in display order.
 * @param assemblies Assembly keys and titles in display order.
 * @param expanded Expanded assembly keys (ignored while searching).
 * @param matches Matching part ids, or `null` when not searching.
 */
export function buildTreeRows(
  parts: readonly Part[],
  assemblies: readonly { readonly key: string; readonly title: string }[],
  expanded: ReadonlySet<string>,
  matches: readonly string[] | null,
): TreeRow[] {
  const matchSet = matches ? new Set(matches) : null;
  const byAssembly = new Map<string, Part[]>();
  for (const part of parts) {
    if (matchSet && !matchSet.has(part.id)) continue;
    const list = byAssembly.get(part.assembly) ?? [];
    list.push(part);
    byAssembly.set(part.assembly, list);
  }
  const shown = assemblies.filter((a) => (byAssembly.get(a.key)?.length ?? 0) > 0);
  const rows: TreeRow[] = [];
  shown.forEach(({ key, title }, index) => {
    const members = byAssembly.get(key) ?? [];
    const isExpanded = matchSet !== null || expanded.has(key);
    rows.push({ kind: 'assembly', key: assemblyRowKey(key), assembly: key, title, expanded: isExpanded, count: members.length, position: index + 1, siblings: shown.length });
    if (!isExpanded) return;
    members.forEach((part, i) => rows.push({ kind: 'part', key: `p-${part.id}`, part, assembly: key, position: i + 1, siblings: members.length }));
  });
  return rows;
}

/**
 * Which rows a scrolled viewport shows, with a few extra above and below.
 * @param scrollTop Scroll offset in pixels.
 * @param viewportHeight Visible height in pixels.
 * @param rowHeight Height of every row in pixels.
 * @param rowCount Number of rows.
 * @param overscan Extra rows on each side.
 * @returns The first row and one past the last row to render.
 */
export function visibleRange(
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  rowCount: number,
  overscan = 8,
): { readonly start: number; readonly end: number } {
  const first = Math.floor(Math.max(0, scrollTop) / rowHeight);
  const visible = Math.ceil(Math.max(0, viewportHeight) / rowHeight) + 1;
  return { start: Math.max(0, first - overscan), end: Math.min(rowCount, first + visible + overscan) };
}
