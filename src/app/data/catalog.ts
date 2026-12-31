/**
 * The bike's catalogue: `parts.json`, validated at the boundary. Unknown fields are
 * ignored and optional fields may be missing. The schema is documented in
 * `tools/blender/OUTPUTS.md`; both producers (the interim viewer converter and the
 * Blender exporter) write it.
 */

/** Thrown when a model file does not match the data contract. */
export class ContractError extends Error {
  /**
   * @param file The file that failed.
   * @param detail What was wrong.
   */
  constructor(
    readonly file: string,
    detail: string,
  ) {
    super(`${file}: ${detail}`);
    this.name = 'ContractError';
  }
}

/** True for a plain object. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** One assembly (a Blender collection such as `01  Front wheel`). */
export interface Assembly {
  /** The collection name exactly; parts refer to it. */
  readonly key: string;
  /** Leading code, such as `01` or `E02i`. */
  readonly code: string;
  /** The name after the code. */
  readonly label: string;
  /** File-safe slug; also the visibility key. */
  readonly slug: string;
  readonly kind: 'chassis' | 'engine';
  readonly files: readonly string[];
  readonly parts: number;
  readonly triangles: number;
}

/** Electrical register data of a feature. */
export interface ElectricalData {
  readonly group?: string;
  readonly role?: string;
  readonly port?: string;
}

/** One feature of the model. Bounds are metres in the glTF frame. */
export interface Part {
  readonly id: string;
  /** Blender object name. */
  readonly name: string;
  /** Assembly key. */
  readonly assembly: string;
  /** Assembly slug (visibility and file key). */
  readonly assemblySlug: string;
  /** Blender object type: MESH, CURVE or FONT. */
  readonly kind: string;
  /** Finish (material) name. */
  readonly finish: string;
  readonly triangles: number;
  /** [minX, minY, minZ, maxX, maxY, maxZ]. */
  readonly bbox: readonly number[];
  readonly file: string;
  /** Honda part number as the source records it; never inferred. */
  readonly partNo?: string;
  /** Parts-fiche callout, such as `F-14 / 5`. */
  readonly fiche?: string;
  /** The catalogue's label for the callout. */
  readonly catalogLabel?: string;
  /** Gasket kit letter. */
  readonly kit?: string;
  readonly sealZone?: string;
  /** Revision notes: `R21` -> the refit group that touched the feature. */
  readonly refits?: Readonly<Record<string, string>>;
  readonly electrical?: ElectricalData;
}

/** About the model files. */
export interface ModelInfo {
  readonly label: string;
  readonly code: string;
  readonly revision: string;
  /** `viewer` (interim converter), `blender` (desktop export) or `fixture`. */
  readonly source: string;
  readonly precision: string;
  readonly frame: string;
}

/** Everything the app knows about the bike's parts. */
export interface BikeCatalog {
  readonly model: ModelInfo;
  /** Folder URL the files are read from (ends with `/`). */
  readonly base: string;
  readonly assemblies: readonly Assembly[];
  readonly assemblyByKey: ReadonlyMap<string, Assembly>;
  readonly parts: readonly Part[];
  readonly byId: ReadonlyMap<string, Part>;
  /** Fiche group (`F-14`) -> diagram URL. */
  readonly diagrams: Readonly<Record<string, string>>;
  readonly fixture: boolean;
}

function str(value: unknown, file: string, where: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new ContractError(file, `${where} must be a non-empty string`);
  return value;
}

function opt(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function stringMap(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) if (typeof v === 'string' && v.length > 0) out[k] = v;
  return Object.keys(out).length ? out : undefined;
}

function parseAssembly(raw: unknown, i: number, file: string): Assembly {
  if (!isRecord(raw)) throw new ContractError(file, `assemblies[${i}] must be an object`);
  const files = raw['files'];
  if (!Array.isArray(files) || !files.every((f) => typeof f === 'string')) {
    throw new ContractError(file, `assemblies[${i}].files must be a list of paths`);
  }
  return {
    key: str(raw['key'], file, `assemblies[${i}].key`),
    code: typeof raw['code'] === 'string' ? raw['code'] : '',
    label: str(raw['label'], file, `assemblies[${i}].label`),
    slug: str(raw['slug'], file, `assemblies[${i}].slug`),
    kind: raw['kind'] === 'engine' ? 'engine' : 'chassis',
    files,
    parts: typeof raw['parts'] === 'number' ? raw['parts'] : 0,
    triangles: typeof raw['triangles'] === 'number' ? raw['triangles'] : 0,
  };
}

function parsePart(raw: unknown, i: number, file: string, slugs: ReadonlyMap<string, string>): Part {
  if (!isRecord(raw)) throw new ContractError(file, `parts[${i}] must be an object`);
  const assembly = str(raw['assembly'], file, `parts[${i}].assembly`);
  const slug = slugs.get(assembly);
  if (!slug) throw new ContractError(file, `parts[${i}].assembly ${assembly} is not in assemblies`);
  const bbox = raw['bbox'];
  if (!(Array.isArray(bbox) && bbox.length === 6 && bbox.every((v) => typeof v === 'number' && Number.isFinite(v)))) {
    throw new ContractError(file, `parts[${i}].bbox must be six numbers`);
  }
  const electrical = stringMap(raw['electrical']);
  const part: Part = {
    id: str(raw['id'], file, `parts[${i}].id`),
    name: str(raw['name'], file, `parts[${i}].name`),
    assembly,
    assemblySlug: slug,
    kind: typeof raw['kind'] === 'string' ? raw['kind'] : 'MESH',
    finish: typeof raw['finish'] === 'string' ? raw['finish'] : '',
    triangles: typeof raw['triangles'] === 'number' ? raw['triangles'] : 0,
    bbox: bbox as number[],
    file: str(raw['file'], file, `parts[${i}].file`),
  };
  const extras: Partial<Record<keyof Part, unknown>> = {
    partNo: opt(raw['partNo']),
    fiche: opt(raw['fiche']),
    catalogLabel: opt(raw['catalogLabel']),
    kit: opt(raw['kit']),
    sealZone: opt(raw['sealZone']),
    refits: stringMap(raw['refits']),
    electrical,
  };
  const defined = Object.fromEntries(Object.entries(extras).filter(([, v]) => v !== undefined));
  return { ...part, ...defined };
}

/**
 * Validates `parts.json`.
 * @param data The parsed JSON.
 * @param base The folder URL it came from (ends with `/`).
 * @param file Its path, for error messages.
 * @returns The catalogue.
 * @throws ContractError when a required field is missing or malformed.
 */
export function parseCatalog(data: unknown, base: string, file = `${base}parts.json`): BikeCatalog {
  if (!isRecord(data)) throw new ContractError(file, 'expected an object');
  if (data['schema'] !== 1) throw new ContractError(file, `schema must be 1 (got ${String(data['schema'])})`);
  const rawAssemblies = data['assemblies'];
  const rawParts = data['parts'];
  if (!Array.isArray(rawAssemblies) || rawAssemblies.length === 0) throw new ContractError(file, 'assemblies must be a non-empty list');
  if (!Array.isArray(rawParts) || rawParts.length === 0) throw new ContractError(file, 'parts must be a non-empty list');
  const assemblies = rawAssemblies.map((a, i) => parseAssembly(a, i, file));
  const slugs = new Map(assemblies.map((a) => [a.key, a.slug]));
  const parts = rawParts.map((p, i) => parsePart(p, i, file, slugs));
  const byId = new Map<string, Part>();
  for (const part of parts) {
    if (byId.has(part.id)) throw new ContractError(file, `part id ${part.id} appears twice`);
    byId.set(part.id, part);
  }
  const model = isRecord(data['model']) ? data['model'] : {};
  const text = (key: string, fallback: string): string => (typeof model[key] === 'string' ? (model[key] as string) : fallback);
  const source = text('source', 'unknown');
  return {
    model: {
      label: text('label', 'Model'),
      code: text('code', ''),
      revision: text('revision', ''),
      source,
      precision: text('precision', ''),
      frame: text('frame', ''),
    },
    base,
    assemblies,
    assemblyByKey: new Map(assemblies.map((a) => [a.key, a])),
    parts,
    byId,
    diagrams: stringMap(data['diagrams']) ?? {},
    fixture: source === 'fixture',
  };
}

/** The tree label of an assembly: `01 Front wheel`. */
export function assemblyTitle(assembly: Assembly): string {
  return assembly.code ? `${assembly.code} ${assembly.label}` : assembly.label;
}

/**
 * The diagram link of a part's fiche callout, when the catalogue has one.
 * @param catalog The catalogue.
 * @param part The part.
 */
export function diagramUrl(catalog: BikeCatalog, part: Part): string | null {
  if (!part.fiche) return null;
  const group = part.fiche.split('/')[0].trim();
  const url = catalog.diagrams[group];
  return url && /^https:\/\//.test(url) ? url : null;
}

/**
 * The union of parts' boxes.
 * @param parts The parts.
 * @returns [minX, minY, minZ, maxX, maxY, maxZ], or null for no parts.
 */
export function unionBounds(parts: readonly Pick<Part, 'bbox'>[]): [number, number, number, number, number, number] | null {
  if (parts.length === 0) return null;
  const out: [number, number, number, number, number, number] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const { bbox } of parts) {
    for (let i = 0; i < 3; i++) {
      out[i] = Math.min(out[i], bbox[i]);
      out[i + 3] = Math.max(out[i + 3], bbox[i + 3]);
    }
  }
  return out;
}

/**
 * Each assembly's box, by slug.
 * @param catalog The catalogue.
 */
export function assemblyBounds(catalog: BikeCatalog): Map<string, [number, number, number, number, number, number]> {
  const groups = new Map<string, Part[]>();
  for (const part of catalog.parts) {
    const list = groups.get(part.assemblySlug) ?? [];
    list.push(part);
    groups.set(part.assemblySlug, list);
  }
  const out = new Map<string, [number, number, number, number, number, number]>();
  for (const [slug, parts] of groups) {
    const box = unionBounds(parts);
    if (box) out.set(slug, box);
  }
  return out;
}
