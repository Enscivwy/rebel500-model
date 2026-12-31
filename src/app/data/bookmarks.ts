/**
 * Saved views: a title, a note and the view's shareable state as a query
 * string, so a bookmark reopens exactly what a link would. Pure helpers for
 * validating, exporting and importing them.
 */

/** One saved view. */
export interface Bookmark {
  readonly id: string;
  readonly title: string;
  readonly note: string;
  /** The view as query parameters, without the leading `?` (see `url-codec`). */
  readonly query: string;
  /** When it was saved, ISO 8601. */
  readonly created: string;
}

/** Marks an exported file as ours. */
export const BOOKMARK_FORMAT = 'rebel500-workbench-bookmarks';
/** Longest title and note kept. */
export const TITLE_MAX = 120;
export const NOTE_MAX = 2000;

/** Thrown when an imported file is not a bookmark export. */
export class BookmarkImportError extends Error {
  override readonly name = 'BookmarkImportError';
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * Reads one bookmark, or `null` when it lacks an id, a title or a query.
 * @param value A parsed bookmark.
 */
export function parseBookmark(value: unknown): Bookmark | null {
  if (!isObject(value)) return null;
  const id = text(value['id'], 64);
  const title = text(value['title'], TITLE_MAX);
  const query = typeof value['query'] === 'string' ? value['query'].replace(/^\?/, '') : null;
  if (!id || !title || query === null) return null;
  const created = typeof value['created'] === 'string' && !Number.isNaN(Date.parse(value['created']))
    ? value['created']
    : new Date(0).toISOString();
  return { id, title, note: text(value['note'], NOTE_MAX), query, created };
}

/**
 * Reads a list of bookmarks, as stored or as exported.
 * @param json A list, or an export `{format, version, bookmarks}`.
 * @returns The valid bookmarks; invalid entries are dropped.
 * @throws BookmarkImportError when the value is neither.
 */
export function parseBookmarks(json: unknown): Bookmark[] {
  const list = Array.isArray(json)
    ? json
    : isObject(json) && json['format'] === BOOKMARK_FORMAT && Array.isArray(json['bookmarks'])
      ? (json['bookmarks'] as unknown[])
      : null;
  if (!list) throw new BookmarkImportError('This file is not a Rebel 500 workbench bookmark export.');
  return list.map(parseBookmark).filter((bookmark): bookmark is Bookmark => bookmark !== null);
}

/**
 * The export file's contents.
 * @param bookmarks The bookmarks to export.
 */
export function exportBookmarks(bookmarks: readonly Bookmark[]): string {
  return JSON.stringify({ format: BOOKMARK_FORMAT, version: 1, bookmarks }, null, 2);
}

/**
 * Adds imported bookmarks to a list. A bookmark whose id is already there is
 * skipped, so importing the same file twice adds nothing.
 * @param existing The current list.
 * @param imported The bookmarks read from a file.
 * @returns The new list and how many were added.
 */
export function mergeBookmarks(
  existing: readonly Bookmark[],
  imported: readonly Bookmark[],
): { readonly list: Bookmark[]; readonly added: number } {
  const ids = new Set(existing.map((bookmark) => bookmark.id));
  const fresh = imported.filter((bookmark) => {
    if (ids.has(bookmark.id)) return false;
    ids.add(bookmark.id);
    return true;
  });
  return { list: [...existing, ...fresh], added: fresh.length };
}

/**
 * A title for a new bookmark that does not repeat one in the list.
 * @param existing The current list.
 */
export function nextTitle(existing: readonly Bookmark[]): string {
  const titles = new Set(existing.map((bookmark) => bookmark.title));
  let n = existing.length + 1;
  while (titles.has(`View ${n}`)) n++;
  return `View ${n}`;
}
