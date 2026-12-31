import { Component, computed, effect, model, viewChild, type ElementRef } from '@angular/core';
import { SHORTCUTS, chordKeys, type Shortcut } from '../../data/shortcuts';

interface ShortcutSection {
  readonly title: Shortcut['section'];
  readonly shortcuts: readonly { readonly description: string; readonly keys: readonly string[][] }[];
}

/**
 * The list of keyboard shortcuts, opened with `?`. A modal `<dialog>`, so focus
 * stays inside it and Escape closes it natively.
 */
@Component({
  selector: 'wb-shortcut-overlay',
  template: `
    <dialog
      #dialog
      aria-labelledby="shortcut-title"
      class="m-auto w-[34rem] max-w-[calc(100vw-2rem)] rounded-md border border-rule bg-sheet p-0 text-paper shadow-[0_12px_40px_rgb(0_0_0/0.45)] backdrop:bg-black/50"
      (close)="open.set(false)"
    >
      <div class="flex items-center justify-between border-b border-rule px-5 py-3">
        <h2 id="shortcut-title" class="text-title font-semibold">Keyboard shortcuts</h2>
        <button type="button" class="tool" (click)="open.set(false)">Close</button>
      </div>
      <!-- Focusable so keyboard users can scroll the list when it is taller than the dialog. -->
      <div
        class="grid max-h-[70vh] gap-5 overflow-y-auto px-5 py-4"
        role="region"
        aria-label="Shortcut list"
        tabindex="0"
      >
        @for (section of sections(); track section.title) {
          <section>
            <h3 class="mb-2 font-semibold text-dim">{{ section.title }}</h3>
            <dl class="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5">
              @for (shortcut of section.shortcuts; track shortcut.description) {
                <dt>{{ shortcut.description }}</dt>
                <dd class="m-0 flex justify-end gap-2">
                  @for (chord of shortcut.keys; track $index) {
                    @if ($index > 0) {
                      <span class="text-dim">or</span>
                    }
                    <span class="flex gap-1">
                      @for (key of chord; track $index) {
                        <kbd class="kbd">{{ key }}</kbd>
                      }
                    </span>
                  }
                </dd>
              }
            </dl>
          </section>
        }
      </div>
    </dialog>
  `,
})
export class ShortcutOverlay {
  /** Whether the overlay is open. */
  readonly open = model(false);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly sections = computed<ShortcutSection[]>(() => {
    const bySection = new Map<Shortcut['section'], ShortcutSection['shortcuts'][number][]>();
    for (const shortcut of SHORTCUTS) {
      const list = bySection.get(shortcut.section) ?? [];
      list.push({ description: shortcut.description, keys: shortcut.chords.map(chordKeys) });
      bySection.set(shortcut.section, list);
    }
    return [...bySection].map(([title, shortcuts]) => ({ title, shortcuts }));
  });

  constructor() {
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.open() && !dialog.open) dialog.showModal();
      else if (!this.open() && dialog.open) dialog.close();
    });
  }
}
