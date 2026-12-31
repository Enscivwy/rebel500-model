import { Component, computed, inject } from '@angular/core';
import { assemblyTitle, diagramUrl } from '../../data/catalog';
import { checksForPart, type VolumePair } from '../../data/checks';
import { bboxSizeMm, formatCount } from '../../data/format';
import { ModelData } from '../state/model-data';
import { SelectionStore } from '../state/selection-store';
import { WorkbenchCommands } from '../state/workbench-commands';

/** Most shared-volume pairs listed for one part before "and N more". */
const PAIR_LIMIT = 6;
const MM3 = new Intl.NumberFormat('en', { maximumSignificantDigits: 3 });

/**
 * The inspector: what the model's own files say about the selected feature, never
 * more. Part numbers are shown exactly as recorded; engineering rows come from the
 * checks tables and are labelled as model-study estimates.
 */
@Component({
  selector: 'wb-part-inspector',
  template: `
    @let p = part();
    @if (selectedCount() > 1) {
      <p class="m-0 px-3.5 pt-3 text-small text-dim">{{ selectedCount() }} parts selected; showing the last one picked.</p>
    }
    @if (p) {
      <section class="panel-block border-t-0" aria-labelledby="inspector-title">
        <div>
          <p class="m-0 text-small text-dim">{{ assembly() }}</p>
          <h2 id="inspector-title" class="m-0 text-title font-semibold break-words">{{ p.name }}</h2>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button type="button" class="tool is-boxed" aria-keyshortcuts="F" (click)="commands.run('focus')">Frame</button>
          <button type="button" class="tool is-boxed" aria-keyshortcuts="H" (click)="commands.run('hide')">Hide</button>
          <button type="button" class="tool is-boxed" aria-keyshortcuts="I" (click)="commands.run('isolate')">Show only</button>
        </div>
        <dl class="facts">
          <dt>Honda part no.</dt>
          <dd data-testid="part-number">
            @if (p.partNo) {
              {{ p.partNo }}
            } @else {
              <span class="text-dim">None recorded for this feature</span>
            }
          </dd>
          @if (p.catalogLabel) {
            <dt>Catalogue label</dt>
            <dd>{{ p.catalogLabel }}</dd>
          }
          @if (p.fiche) {
            <dt>Fiche callout</dt>
            <dd>
              {{ p.fiche }}
              @if (diagram(); as url) {
                <a class="ml-1" [href]="url" target="_blank" rel="noopener noreferrer">Parts diagram<span class="sr-only"> (opens in a new tab)</span></a>
              }
            </dd>
          }
          <dt>Finish</dt>
          <dd>{{ p.finish || 'Not recorded' }}</dd>
          <dt>Size</dt>
          <dd>{{ size() }}</dd>
          <dt>Triangles</dt>
          <dd>{{ triangles() }}</dd>
          @if (p.kit) {
            <dt>Gasket kit</dt>
            <dd>Kit {{ p.kit }}</dd>
          }
          @if (p.sealZone) {
            <dt>Seal zone</dt>
            <dd>{{ p.sealZone }}</dd>
          }
          @if (p.electrical; as e) {
            <dt>Electrical</dt>
            <dd>{{ electricalText() }}</dd>
          }
          <dt>Feature id</dt>
          <dd>{{ p.id }}</dd>
        </dl>
        @if (refits().length) {
          <div>
            <h3 class="m-0 mb-1 text-small font-semibold">Refit history</h3>
            <dl class="facts" data-testid="refits">
              @for (r of refits(); track r[0]) {
                <dt>{{ r[0] === 'R21' ? 'Refit R21' : r[0] }}</dt>
                <dd>{{ r[1] }}</dd>
              }
            </dl>
          </div>
        }
      </section>
      @if (checks(); as c) {
        <section class="panel-block" aria-labelledby="part-checks-title" data-testid="part-checks">
          <h3 id="part-checks-title">Engineering data</h3>
          <p class="estimate">Model-study estimates from the R21 audit tables, not measurements. Not for repairs.</p>
          <dl class="facts">
            <dt>Contact flags</dt>
            <dd>{{ c.contactFlags }} neutral surface {{ c.contactFlags === 1 ? 'flag' : 'flags' }}</dd>
            @if (c.brakeRole) {
              <dt>Brake hose sweep</dt>
              <dd>Checked as a {{ c.brakeRole }}; no flagged poses in R21</dd>
            }
          </dl>
          @if (c.volumePairs.length) {
            <div>
              <h4 class="m-0 mb-1 text-small font-semibold">Shared volume with other assemblies</h4>
              <ul class="m-0 grid list-none grid-cols-1 gap-1 p-0">
                @for (pair of c.volumePairs.slice(0, pairLimit); track pair.a + pair.b) {
                  <li class="flex items-center gap-2">
                    <span class="min-w-0 flex-1 truncate" [title]="otherName(pair)">{{ otherName(pair) }}</span>
                    <span class="shrink-0 text-small text-dim">{{ volume(pair) }}</span>
                    <button type="button" class="tool is-boxed" [attr.aria-label]="'Show pair with ' + otherName(pair)" (click)="showPair(pair)">Pair</button>
                  </li>
                }
              </ul>
              @if (c.volumePairs.length > pairLimit) {
                <p class="m-0 mt-1 text-small text-dim">and {{ c.volumePairs.length - pairLimit }} more in the Checks tab</p>
              }
            </div>
          }
          @for (s of c.seals; track s.group + s.callout + s.partNo) {
            <dl class="facts">
              <dt>Seal review</dt>
              <dd>{{ s.label }}{{ s.partNo ? ', ' + s.partNo : '' }} ({{ s.group }} / {{ s.callout }}): {{ s.status }}</dd>
            </dl>
          }
          @for (k of c.kits; track k.kit + k.partNo + k.item) {
            <dl class="facts">
              <dt>Kit {{ k.kit }}</dt>
              <dd>{{ k.item }}{{ k.partNo ? ', ' + k.partNo : '' }}: {{ k.status }}</dd>
            </dl>
          }
          @for (f of c.fits; track f.boreName + f.shaftName) {
            <dl class="facts">
              <dt>Running fit</dt>
              <dd>
                {{ f.group }}: diametral gap {{ f.diametralGapMm }} mm (target {{ f.gapMinMm }} to {{ f.gapMaxMm }} mm,
                {{ f.inRange ? 'within' : 'outside' }}); smallest radial bound in motion {{ f.minMotionBoundMm }} mm
              </dd>
            </dl>
          }
        </section>
      }
      <p class="m-0 px-3.5 pb-3 text-small text-dim">{{ precision() }}</p>
    } @else {
      <section class="panel-block border-t-0" aria-labelledby="inspector-empty-title">
        <h2 id="inspector-empty-title">Nothing selected</h2>
        <p class="m-0 text-dim">Click a part in the view, or pick one in the parts list, to see its part number, assembly and engineering data.</p>
      </section>
    }
  `,
})
export class PartInspector {
  private readonly data = inject(ModelData);
  private readonly selection = inject(SelectionStore);
  protected readonly commands = inject(WorkbenchCommands);
  protected readonly pairLimit = PAIR_LIMIT;

  protected readonly selectedCount = computed(() => this.selection.selected().length);
  protected readonly part = computed(() => {
    const id = this.selection.primary();
    return id ? (this.data.catalog()?.byId.get(id) ?? null) : null;
  });
  protected readonly assembly = computed(() => {
    const p = this.part();
    const a = p ? this.data.catalog()?.assemblyByKey.get(p.assembly) : undefined;
    return a ? assemblyTitle(a) : (p?.assembly ?? '');
  });
  protected readonly diagram = computed(() => {
    const p = this.part();
    const catalog = this.data.catalog();
    return p && catalog ? diagramUrl(catalog, p) : null;
  });
  protected readonly size = computed(() => bboxSizeMm(this.part()?.bbox ?? null));
  protected readonly triangles = computed(() => formatCount(this.part()?.triangles ?? 0));
  protected readonly refits = computed(() => {
    const refits = this.part()?.refits ?? {};
    return Object.entries(refits).sort((a, b) => Number(b[0].slice(1)) - Number(a[0].slice(1)));
  });
  protected readonly electricalText = computed(() => {
    const e = this.part()?.electrical;
    return e ? [e.group, e.role, e.port].filter(Boolean).join(', ') : '';
  });
  protected readonly checks = computed(() => {
    const p = this.part();
    const checks = this.data.checks();
    return p && checks ? checksForPart(checks, p.id) : null;
  });
  protected readonly precision = computed(() => this.data.catalog()?.model.precision ?? '');

  protected otherName(pair: VolumePair): string {
    const other = pair.a === this.part()?.id ? pair.b : pair.a;
    return this.data.catalog()?.byId.get(other)?.name ?? other;
  }

  protected volume(pair: VolumePair): string {
    return pair.kind === 'nested' ? `${MM3.format(pair.mm3)} mm³ nested` : `${MM3.format(pair.mm3)} mm³`;
  }

  /** Paints the pair teal and orange, isolates it with the bike as context and frames it. */
  protected showPair(pair: VolumePair): void {
    this.commands.showPair(pair.a, pair.b);
  }
}
