import { Service, signal } from '@angular/core';
import { exportBookmarks, mergeBookmarks, nextTitle, parseBookmarks, type Bookmark } from '../../data/bookmarks';

/** Where bookmarks are kept in the browser. */
export const BOOKMARK_STORAGE_KEY = 'rebel500-workbench.bookmarks';

/** Saved views, kept in this browser's local storage. */
@Service()
export class BookmarkStore {
  private readonly listState = signal<readonly Bookmark[]>(this.read());

  /** The bookmarks, oldest first. */
  readonly list = this.listState.asReadonly();

  /**
   * Saves a view.
   * @param query The view's query string.
   * @param title Its title; a numbered default when blank.
   * @param note An optional note.
   * @param when When it is saved.
   */
  add(query: string, title: string, note: string, when: Date): Bookmark {
    const bookmark: Bookmark = {
      id: `b${when.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim() || nextTitle(this.listState()),
      note: note.trim(),
      query,
      created: when.toISOString(),
    };
    this.save([...this.listState(), bookmark]);
    return bookmark;
  }

  remove(id: string): void {
    this.save(this.listState().filter((b) => b.id !== id));
  }

  /** The export file's text. */
  exportText(): string {
    return exportBookmarks(this.listState());
  }

  /**
   * Imports an export file's text.
   * @returns How many bookmarks were added.
   * @throws BookmarkImportError or SyntaxError for a file that is not an export.
   */
  importText(text: string): number {
    const { list, added } = mergeBookmarks(this.listState(), parseBookmarks(JSON.parse(text)));
    this.save(list);
    return added;
  }

  private read(): Bookmark[] {
    try {
      const text = globalThis.localStorage?.getItem(BOOKMARK_STORAGE_KEY);
      return text ? parseBookmarks(JSON.parse(text)) : [];
    } catch {
      // A damaged entry is dropped rather than blocking the workbench.
      return [];
    }
  }

  private save(list: Bookmark[]): void {
    this.listState.set(list);
    try {
      globalThis.localStorage?.setItem(BOOKMARK_STORAGE_KEY, JSON.stringify(list));
    } catch (error: unknown) {
      console.warn('Bookmarks could not be saved in this browser.', error);
    }
  }
}
