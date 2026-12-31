import {
  BOOKMARK_FORMAT,
  BookmarkImportError,
  exportBookmarks,
  mergeBookmarks,
  nextTitle,
  parseBookmark,
  parseBookmarks,
  type Bookmark,
} from './bookmarks';

const one: Bookmark = { id: 'a', title: 'Front brake', note: 'Caliper bolts', query: 'sel=O1&exp=0.5', created: '2026-12-01T10:00:00.000Z' };
const two: Bookmark = { id: 'b', title: 'View 2', note: '', query: '', created: '2026-12-02T10:00:00.000Z' };

describe('bookmarks', () => {
  it('round-trips through an export', () => {
    const text = exportBookmarks([one, two]);
    expect(JSON.parse(text).format).toBe(BOOKMARK_FORMAT);
    expect(parseBookmarks(JSON.parse(text))).toEqual([one, two]);
  });

  it('reads the stored list form and drops invalid entries', () => {
    expect(parseBookmarks([one, { id: 'x' }, 'junk', { ...two, query: '?mode=clay' }])).toEqual([
      one,
      { ...two, query: 'mode=clay' },
    ]);
    expect(parseBookmark({ id: 'c', title: '  Trimmed  ', query: '', created: 'not a date' })).toEqual({
      id: 'c',
      title: 'Trimmed',
      note: '',
      query: '',
      created: new Date(0).toISOString(),
    });
  });

  it('rejects files that are not exports', () => {
    expect(() => parseBookmarks({ bookmarks: [] })).toThrow(BookmarkImportError);
    expect(() => parseBookmarks('text')).toThrow(BookmarkImportError);
  });

  it('skips bookmarks already in the list when importing', () => {
    const { list, added } = mergeBookmarks([one], [one, two, two]);
    expect(list).toEqual([one, two]);
    expect(added).toBe(1);
  });

  it('suggests a title not in use', () => {
    expect(nextTitle([])).toBe('View 1');
    expect(nextTitle([one, two])).toBe('View 3');
    expect(nextTitle([{ ...one, title: 'View 2' }])).toBe('View 3');
  });
});
