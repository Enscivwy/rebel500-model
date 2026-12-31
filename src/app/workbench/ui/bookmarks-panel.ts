import { Component, inject, signal } from '@angular/core';
import { FormField, form, maxLength } from '@angular/forms/signals';
import { NOTE_MAX, TITLE_MAX, type Bookmark } from '../../data/bookmarks';
import { BookmarkStore } from '../state/bookmark-store';
import { UrlStateService } from '../state/url-state';
import { downloadText } from './download';

/** The new-bookmark form's model. */
interface BookmarkDraft {
  title: string;
  note: string;
}

/**
 * Saved views: a title, a note and the view's shareable state. Restore, copy a link,
 * delete, export and import. Kept in this browser.
 */
@Component({
  selector: 'wb-bookmarks-panel',
  imports: [FormField],
  template: `
    <section class="panel-block border-t-0" aria-labelledby="bookmarks-title">
      <h2 id="bookmarks-title">Bookmarks</h2>
      <form class="grid gap-2" (submit)="save($event)">
        <label class="grid gap-1">
          <span class="text-small">Title</span>
          <input class="field" type="text" placeholder="Optional; numbered when blank" [formField]="draftForm.title" />
        </label>
        <label class="grid gap-1">
          <span class="text-small">Note</span>
          <textarea class="field" rows="2" [formField]="draftForm.note"></textarea>
        </label>
        <button type="submit" class="tool is-boxed justify-self-start" aria-keyshortcuts="B" [disabled]="draftForm().invalid()">Bookmark this view</button>
      </form>
      @if (store.list().length) {
        <ul class="m-0 grid list-none gap-2 p-0" aria-label="Saved views" data-testid="bookmarks">
          @for (b of store.list(); track b.id) {
            <li class="grid gap-1 rounded border border-rule p-2">
              <span class="font-medium break-words">{{ b.title }}</span>
              @if (b.note) {
                <span class="text-small text-dim break-words">{{ b.note }}</span>
              }
              <span class="flex flex-wrap gap-1">
                <button type="button" class="tool is-boxed" [attr.aria-label]="'Open ' + b.title" (click)="open(b)">Open</button>
                <button type="button" class="tool is-boxed" [attr.aria-label]="'Copy link to ' + b.title" (click)="copy(b)">Copy link</button>
                <button type="button" class="tool is-boxed" [attr.aria-label]="'Delete ' + b.title" (click)="store.remove(b.id)">Delete</button>
              </span>
            </li>
          }
        </ul>
      } @else {
        <p class="m-0 text-small text-dim">No bookmarks yet. Save the view you are looking at, with its camera, visibility and tools.</p>
      }
      <div class="flex flex-wrap gap-1">
        <button type="button" class="tool is-boxed" [disabled]="!store.list().length" (click)="exportFile()">Export</button>
        <label class="tool is-boxed">
          Import
          <input type="file" accept="application/json,.json" class="sr-only" (change)="importFile($event)" />
        </label>
      </div>
      @if (message(); as m) {
        <p class="m-0 text-small" aria-live="polite">{{ m }}</p>
      }
    </section>
  `,
})
export class BookmarksPanel {
  protected readonly store = inject(BookmarkStore);
  private readonly url = inject(UrlStateService);
  private readonly draft = signal<BookmarkDraft>({ title: '', note: '' });
  protected readonly draftForm = form(this.draft, (path) => {
    maxLength(path.title, TITLE_MAX);
    maxLength(path.note, NOTE_MAX);
  });
  protected readonly message = signal('');

  protected save(event: Event): void {
    event.preventDefault();
    const { title, note } = this.draft();
    const saved = this.store.add(this.url.query(), title, note, new Date());
    this.draft.set({ title: '', note: '' });
    this.message.set(`Saved ${saved.title}.`);
  }

  protected open(bookmark: Bookmark): void {
    this.url.apply(bookmark.query);
    this.message.set(`Opened ${bookmark.title}.`);
  }

  protected async copy(bookmark: Bookmark): Promise<void> {
    const link = `${location.origin}${location.pathname}${bookmark.query ? `?${bookmark.query}` : ''}`;
    try {
      await navigator.clipboard.writeText(link);
      this.message.set('Link copied.');
    } catch {
      this.message.set(`Copy this link: ${link}`);
    }
  }

  protected exportFile(): void {
    downloadText(this.store.exportText(), 'rebel500-bookmarks.json', 'application/json');
  }

  protected async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const added = this.store.importText(await file.text());
      this.message.set(`Imported ${added} ${added === 1 ? 'bookmark' : 'bookmarks'}.`);
    } catch (error: unknown) {
      this.message.set(error instanceof Error ? `That file could not be imported: ${error.message}` : 'That file could not be imported.');
    }
  }
}
