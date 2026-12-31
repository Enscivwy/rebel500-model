import { Service, signal } from '@angular/core';
import { ContractError, parseCatalog, type BikeCatalog } from '../../data/catalog';
import { parseChecks, type ChecksData } from '../../data/checks';
import { parseRig, type RigData } from '../../data/rig';

/** Where the real export lives, and the generated development fixture. */
export const MODEL_ROOTS = ['models/', 'models-fixture/'] as const;

/** Fetches JSON, or null for a missing file (404). Other failures throw. */
async function fetchJson(url: string): Promise<unknown | null> {
  const response = await fetch(url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const type = response.headers.get('content-type') ?? '';
  // A dev server answers a missing file with index.html; treat that as missing too.
  if (type.includes('text/html')) return null;
  return response.json();
}

/**
 * The bike's catalogue (`parts.json`) and its optional companions: the engineering
 * checks (`checks.json`) and the front-end rig (`rig.json`).
 *
 * Reads from `models/`, falling back to the development fixture in `models-fixture/`.
 * The companions are read from the same folder as `parts.json`; a missing companion
 * leaves its feature switched off with a note, never an error.
 */
@Service()
export class ModelData {
  private readonly catalogState = signal<BikeCatalog | null>(null);
  private readonly checksState = signal<ChecksData | null>(null);
  private readonly rigState = signal<RigData | null>(null);
  private readonly errorState = signal<string | null>(null);
  private readonly notesState = signal<readonly string[]>([]);

  /** The catalogue, once read. */
  readonly catalog = this.catalogState.asReadonly();
  /** The engineering checks, when the folder has them. */
  readonly checks = this.checksState.asReadonly();
  /** The rig, when the folder has one. */
  readonly rig = this.rigState.asReadonly();
  /** What went wrong while reading, in words. */
  readonly error = this.errorState.asReadonly();
  /** Problems with optional files, for the status strip. */
  readonly notes = this.notesState.asReadonly();

  /**
   * Reads the catalogue and its companions.
   * @returns Resolves when done; failures land in {@link error}.
   */
  async load(): Promise<void> {
    try {
      for (const root of MODEL_ROOTS) {
        const data = await fetchJson(`${root}parts.json`);
        if (data === null) continue;
        const catalog = parseCatalog(data, root);
        this.catalogState.set(catalog);
        await Promise.all([this.loadOptional(root, 'checks.json', parseChecks, this.checksState), this.loadOptional(root, 'rig.json', parseRig, this.rigState)]);
        return;
      }
      throw new Error('No parts.json in models/ or models-fixture/. Run `npm run fixture` for the development fixture.');
    } catch (error: unknown) {
      this.errorState.set(error instanceof ContractError || error instanceof Error ? error.message : String(error));
    }
  }

  private async loadOptional<T>(
    root: string,
    name: string,
    parse: (data: unknown, file: string) => T,
    target: { set(value: T): void },
  ): Promise<void> {
    try {
      const data = await fetchJson(`${root}${name}`);
      if (data !== null) target.set(parse(data, `${root}${name}`));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.notesState.update((notes) => [...notes, `${name} could not be read: ${message}`]);
    }
  }
}
