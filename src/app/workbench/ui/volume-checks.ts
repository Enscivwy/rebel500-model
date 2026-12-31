import { Component, computed, inject, signal } from '@angular/core';
import type { VolumePair } from '../../data/checks';
import { compactNumber } from '../../data/part-search';
import { ChecksStore } from '../state/checks-store';
import { ModelData } from '../state/model-data';
import { WorkbenchCommands } from '../state/workbench-commands';

const PAGE = 40;
const MM3 = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 });

/**
 * Shared volumes between assemblies (CommonVolume21 and Nested21), largest first. A
 * pair is shown with its first part teal and its second orange, the rest of the bike
 * as faint context. Filter by a name or part number; step with Previous and Next.
 */
@Component({
  selector: 'wb-volume-checks',
  template: `
    @if (section(); as v) {
      <section class="panel-block" aria-labelledby="volume-title">
        <h3 id="volume-title">Shared volume between assemblies</h3>
        <p class="m-0 text-small text-dim">{{ v.scope }}</p>
        <label class="grid gap-1">
          <span class="text-small">Filter pairs</span>
          <input type="search" class="field" placeholder="Name or part number" autocomplete="off" [value]="query()" (input)="onQuery($event)" />
        </label>
        <div class="flex flex-wrap items-center gap-1">
          <button type="button" class="tool is-boxed" [disabled]="!rows().length" (click)="step(-1)">Previous</button>
          <button type="button" class="tool is-boxed" [disabled]="!rows().length" (click)="step(1)">Next</button>
          @if (checks.pair()) {
            <button type="button" class="tool is-boxed" (click)="commands.endPair()">Full bike</button>
          }
          <span class="ml-auto text-small text-dim" aria-live="polite">{{ countText() }}</span>
        </div>
        @if (activeText(); as active) {
          <p class="m-0 text-small wrap-anywhere" data-testid="active-pair">
            <span class="inline-block size-2.5 rounded-full bg-pair-a" aria-hidden="true"></span> {{ active.a }}
            <span class="ml-1 inline-block size-2.5 rounded-full bg-pair-b" aria-hidden="true"></span> {{ active.b }}
          </p>
        }
        <ol class="m-0 grid list-none grid-cols-1 gap-0.5 p-0" aria-label="Pairs, largest shared volume first">
          @for (pair of shown(); track pair.a + pair.b + pair.kind) {
            <li class="min-w-0">
              <button
                type="button"
                class="tool w-full justify-between text-left"
                [title]="pairLabel(pair)"
                [attr.aria-pressed]="isActive(pair)"
                (click)="open(pair)"
              >
                <span class="min-w-0 flex-1 truncate">{{ pairLabel(pair) }}</span>
                <span class="shrink-0 text-small text-dim">{{ volume(pair) }}</span>
              </button>
            </li>
          }
        </ol>
        @if (rows().length > limit()) {
          <button type="button" class="tool is-boxed justify-self-start" (click)="limit.set(limit() + page)">Show {{ page }} more</button>
        }
        <p class="m-0 text-small text-dim">Source: {{ v.source }}</p>
      </section>
    }
  `,
})
export class VolumeChecks {
  private readonly data = inject(ModelData);
  protected readonly checks = inject(ChecksStore);
  protected readonly commands = inject(WorkbenchCommands);
  protected readonly page = PAGE;
  protected readonly query = signal('');
  protected readonly limit = signal(PAGE);

  protected readonly section = computed(() => this.data.checks()?.sharedVolumes ?? null);
  /** Pairs matching the filter. */
  protected readonly rows = computed(() => {
    const pairs = this.section()?.pairs ?? [];
    const q = this.query().trim().toLowerCase();
    if (!q) return pairs;
    const qn = compactNumber(q);
    const byId = this.data.catalog()?.byId;
    const hit = (id: string): boolean => {
      const p = byId?.get(id);
      if (!p) return false;
      return p.name.toLowerCase().includes(q) || p.assembly.toLowerCase().includes(q) || (qn.length >= 3 && compactNumber(p.partNo ?? '').includes(qn));
    };
    return pairs.filter((pair) => hit(pair.a) || hit(pair.b));
  });
  protected readonly shown = computed(() => this.rows().slice(0, this.limit()));
  protected readonly activeIndex = computed(() => {
    const pair = this.checks.pair();
    return pair ? this.rows().findIndex((r) => r.a === pair.a && r.b === pair.b) : -1;
  });
  protected readonly countText = computed(() => {
    const i = this.activeIndex();
    const n = this.rows().length;
    return i >= 0 ? `Pair ${i + 1} of ${n}` : `${n} pairs`;
  });
  protected readonly activeText = computed(() => {
    const pair = this.checks.pair();
    return pair ? { a: this.name(pair.a), b: this.name(pair.b) } : null;
  });

  protected name(id: string): string {
    return this.data.catalog()?.byId.get(id)?.name ?? id;
  }

  /** The pair as one line, "first and second"; the row's visible text and tooltip. */
  protected pairLabel(pair: VolumePair): string {
    return `${this.name(pair.a)} and ${this.name(pair.b)}`;
  }

  protected volume(pair: VolumePair): string {
    return `${MM3.format(pair.mm3)} mm³${pair.kind === 'nested' ? ' nested' : ''}`;
  }

  protected isActive(pair: VolumePair): boolean {
    const active = this.checks.pair();
    return active !== null && active.a === pair.a && active.b === pair.b;
  }

  protected onQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.limit.set(PAGE);
  }

  protected open(pair: VolumePair): void {
    this.commands.showPair(pair.a, pair.b);
  }

  /** Moves to the previous or next pair in the filtered list. */
  protected step(delta: number): void {
    const rows = this.rows();
    if (!rows.length) return;
    const i = this.activeIndex();
    const next = i < 0 ? (delta > 0 ? 0 : rows.length - 1) : (i + delta + rows.length) % rows.length;
    if (next >= this.limit()) this.limit.set(next + 1);
    this.open(rows[next]);
  }
}
