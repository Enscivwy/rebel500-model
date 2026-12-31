import { Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { statGroups } from '../../../data/debug-format';
import { DebugStats } from '../../state/debug-stats';
import { WorkbenchCommands } from '../../state/workbench-commands';
import { FrameSparkline } from './frame-sparkline';
import { StatGroupView } from './stat-group';

/** Arrow-key step when moving the window, px (with Shift: {@link BIG_STEP_PX}). */
const STEP_PX = 10;
const BIG_STEP_PX = 50;
/** How long the copy result stays on screen. */
const MESSAGE_MS = 4000;

/** A position inside the stage, px from its top left. */
interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * The floating debug stats window over the 3D view: frame timing with a sparkline,
 * renderer, memory, scene, picking, rig and camera figures, updated four times a
 * second. Drag it by its title (or focus the grip and use the arrow keys), collapse
 * it, put it back, or copy the whole snapshot as JSON. It is a labelled region, not
 * a modal: focus moves freely in and out. Measuring runs only while it is open.
 */
@Component({
  selector: 'wb-debug-window',
  imports: [FrameSparkline, StatGroupView],
  template: `
    <section
      #panel
      aria-labelledby="debug-title"
      class="pointer-events-auto absolute top-3 left-[21rem] flex max-h-[calc(100%-1.5rem)] w-[22rem] max-w-[calc(100%-1.5rem)] flex-col rounded-md border border-rule bg-sheet text-small"
      [style.left.px]="position()?.x"
      [style.top.px]="position()?.y"
    >
      <div class="flex items-center gap-1 border-b border-rule bg-raised py-1 pr-1 pl-1">
        <div
          class="flex min-w-0 flex-1 cursor-move touch-none items-center gap-1.5 select-none"
          (pointerdown)="dragStart($event)"
          (pointermove)="dragMove($event)"
          (pointerup)="dragEnd($event)"
          (pointercancel)="dragEnd($event)"
        >
          <button
            type="button"
            class="tool !px-1.5 font-mono"
            aria-label="Move the stats window"
            aria-describedby="debug-move-hint"
            (keydown)="moveByKey($event)"
          >
            <span aria-hidden="true">⠿</span>
          </button>
          <h2 id="debug-title" class="m-0 truncate text-ui font-semibold">Debug stats</h2>
        </div>
        <button type="button" class="tool" (click)="copy()">Copy JSON</button>
        <button type="button" class="tool" aria-label="Reset window position" (click)="resetPosition()" [disabled]="position() === null">Reset</button>
        <button
          type="button"
          class="tool !px-2"
          [attr.aria-expanded]="!collapsed()"
          aria-controls="debug-body"
          [attr.aria-label]="collapsed() ? 'Expand the stats window' : 'Collapse the stats window'"
          (click)="collapsed.update(flip)"
        >
          <span aria-hidden="true">{{ collapsed() ? '▸' : '▾' }}</span>
        </button>
        <button type="button" class="tool !px-2" aria-label="Close the stats window" aria-keyshortcuts="\` S" (click)="close()">
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      <p id="debug-move-hint" class="sr-only">Drag the title, or press the arrow keys here, to move the window. Hold Shift for bigger steps.</p>
      <p role="status" class="m-0 px-3 text-dim" [class.py-1]="message()">{{ message() }}</p>
      <div id="debug-body" class="min-h-0 overflow-y-auto" tabindex="0" role="group" aria-label="Figures" [hidden]="collapsed()">
        @if (stats.snapshot(); as snapshot) {
          <div class="px-3 pt-2 pb-1">
            <wb-frame-sparkline [series]="snapshot.frame.series" />
            <p class="m-0 mt-1 text-dim">Updates 4 times a second. The view draws only when something changes, so figures are of the frames drawn.</p>
          </div>
          @for (group of groups(); track group.id) {
            <wb-stat-group [group]="group" />
          }
        }
      </div>
    </section>
  `,
  host: { class: 'pointer-events-none absolute inset-0' },
})
export class DebugWindow {
  protected readonly stats = inject(DebugStats);
  private readonly commands = inject(WorkbenchCommands);
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private drag: { pointer: number; from: Point; origin: Point } | null = null;
  private messageTimer: ReturnType<typeof setTimeout> | undefined;

  /** Where the user moved the window; `null` keeps its place by the parts panel. */
  protected readonly position = signal<Point | null>(null);
  protected readonly collapsed = signal(false);
  /** The copy result, announced politely. */
  protected readonly message = signal('');
  protected readonly groups = computed(() => {
    const snapshot = this.stats.snapshot();
    return snapshot ? statGroups(snapshot) : [];
  });
  protected readonly flip = (v: boolean): boolean => !v;

  constructor() {
    this.stats.start();
    inject(DestroyRef).onDestroy(() => {
      this.stats.stop();
      clearTimeout(this.messageTimer);
    });
  }

  /** Copies the latest snapshot to the clipboard as indented JSON. */
  protected async copy(): Promise<void> {
    this.stats.sample();
    const snapshot = this.stats.snapshot();
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
      this.say('Copied the snapshot as JSON.');
    } catch {
      this.say('The browser did not allow copying. Allow clipboard access for this page and try again.');
    }
  }

  protected close(): void {
    this.commands.run('toggle-stats');
  }

  protected resetPosition(): void {
    this.position.set(null);
  }

  protected dragStart(event: PointerEvent): void {
    if (event.button !== 0) return;
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    this.drag = { pointer: event.pointerId, from: { x: event.clientX, y: event.clientY }, origin: this.current() };
  }

  protected dragMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointer !== event.pointerId) return;
    this.moveTo(drag.origin.x + event.clientX - drag.from.x, drag.origin.y + event.clientY - drag.from.y);
  }

  protected dragEnd(event: PointerEvent): void {
    if (this.drag?.pointer !== event.pointerId) return;
    this.drag = null;
  }

  /** Arrow keys move the window; Home puts it back. */
  protected moveByKey(event: KeyboardEvent): void {
    const step = event.shiftKey ? BIG_STEP_PX : STEP_PX;
    const deltas: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    if (event.key === 'Home') {
      event.preventDefault();
      this.resetPosition();
      return;
    }
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    const from = this.current();
    this.moveTo(from.x + delta.x, from.y + delta.y);
  }

  /** The window's position now, px inside the stage. */
  private current(): Point {
    const element = this.panel().nativeElement;
    return { x: element.offsetLeft, y: element.offsetTop };
  }

  /** Moves the window, keeping it inside the stage. */
  private moveTo(x: number, y: number): void {
    const element = this.panel().nativeElement;
    const stage = element.offsetParent as HTMLElement | null;
    const maxX = Math.max(0, (stage?.clientWidth ?? 0) - element.offsetWidth);
    const maxY = Math.max(0, (stage?.clientHeight ?? 0) - element.offsetHeight);
    this.position.set({ x: Math.round(Math.min(maxX, Math.max(0, x))), y: Math.round(Math.min(maxY, Math.max(0, y))) });
  }

  private say(text: string): void {
    clearTimeout(this.messageTimer);
    this.message.set(text);
    this.messageTimer = setTimeout(() => this.message.set(''), MESSAGE_MS);
  }
}
