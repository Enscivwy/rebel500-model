/**
 * The shareable state of the workbench as URL query parameters, and back. Pure, so
 * the round trip is unit-tested; `UrlStateService` reads it once at start and writes
 * it after changes. Bookmarks store the same query string.
 *
 * | Param | Meaning |
 * | --- | --- |
 * | `sel` | selected part ids, `.`-separated |
 * | `cam` | camera: position x,y,z, target x,y,z, fov (metres, degrees) |
 * | `hide` / `hideasm` / `iso` | hidden parts, hidden assemblies (slugs, `.`-separated), isolated parts |
 * | `mode` | `xray` or `wireframe` (shaded is the default) |
 * | `ctx` | `1`: hidden parts stay as faint context |
 * | `sec` | section: axis, offset (m), `f` when flipped, such as `y,0.012,f` |
 * | `exp` | explode, 0 to 1 |
 * | `steer` / `fork` | rig: steering degrees, fork stroke mm |
 * | `debug` | `1`: the debug stats window is open |
 */
import type { CameraState, DisplayMode, SectionAxis, SectionState, Vec3, VisibilityState } from './types';

/** Everything a link restores. */
export interface UrlState {
  readonly selection: readonly string[];
  readonly camera: CameraState | null;
  readonly visibility: VisibilityState;
  readonly mode: DisplayMode;
  readonly context: boolean;
  readonly section: SectionState | null;
  readonly explode: number;
  readonly steer: number;
  readonly fork: number;
  /** Whether the debug stats window is open. */
  readonly debug: boolean;
}

/** The state of a fresh workbench. */
export const EMPTY_URL_STATE: UrlState = {
  selection: [],
  camera: null,
  visibility: { isolated: null, hiddenGroups: [], hiddenParts: [] },
  mode: 'shaded',
  context: false,
  section: null,
  explode: 0,
  steer: 0,
  fork: 0,
  debug: false,
};

/** Beyond this many characters, visibility lists are left out of the URL. */
export const MAX_VISIBILITY_CHARS = 1800;

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const AXES: Record<SectionAxis, Vec3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

function round(value: number, digits: number): string {
  const f = 10 ** digits;
  return String(Math.round(value * f) / f);
}

function ids(text: string | null): string[] {
  return text ? text.split('.').filter((id) => ID.test(id)) : [];
}

function finite(text: string | null, min: number, max: number): number | null {
  if (text === null) return null;
  const v = Number(text);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null;
}

/** A section through an axis, at an offset. */
export function axisSection(axis: SectionAxis, offset: number, flipped = false): SectionState {
  return { axis, normal: AXES[axis], offset, flipped };
}

/**
 * Encodes the state as a query string (without `?`). Defaults are left out.
 * @param state The state.
 */
export function encodeUrlState(state: UrlState): string {
  const params = new URLSearchParams();
  if (state.selection.length) params.set('sel', state.selection.join('.'));
  if (state.camera) {
    const { position: p, target: t, fov } = state.camera;
    params.set('cam', [...p.map((v) => round(v, 4)), ...t.map((v) => round(v, 4)), round(fov, 2)].join(','));
  }
  const vis = state.visibility;
  const visParams: [string, string][] = [];
  if (vis.hiddenParts.length) visParams.push(['hide', vis.hiddenParts.join('.')]);
  if (vis.hiddenGroups.length) visParams.push(['hideasm', vis.hiddenGroups.join('.')]);
  if (vis.isolated) visParams.push(['iso', vis.isolated.join('.')]);
  if (visParams.reduce((n, [, v]) => n + v.length, 0) <= MAX_VISIBILITY_CHARS) {
    for (const [k, v] of visParams) params.set(k, v);
  }
  if (state.mode !== 'shaded') params.set('mode', state.mode);
  if (state.context) params.set('ctx', '1');
  if (state.section) {
    const s = state.section;
    params.set('sec', [s.axis, round(s.offset, 5), ...(s.flipped ? ['f'] : [])].join(','));
  }
  if (state.explode > 0) params.set('exp', round(state.explode, 3));
  if (state.steer !== 0) params.set('steer', round(state.steer, 2));
  if (state.fork !== 0) params.set('fork', round(state.fork, 2));
  if (state.debug) params.set('debug', '1');
  return params.toString();
}

/**
 * Decodes a query string. Malformed values are ignored, never thrown.
 * @param query The query string, with or without `?`.
 */
export function decodeUrlState(query: string): UrlState {
  const params = new URLSearchParams(query);
  let camera: CameraState | null = null;
  const cam = params.get('cam')?.split(',').map(Number);
  if (cam && cam.length === 7 && cam.every(Number.isFinite) && cam[6] > 1 && cam[6] < 120) {
    camera = { position: [cam[0], cam[1], cam[2]], target: [cam[3], cam[4], cam[5]], fov: cam[6] };
  }
  const iso = params.get('iso');
  const mode = params.get('mode');
  const sec = /^([xyz]),(-?\d+(?:\.\d+)?)(,f)?$/.exec(params.get('sec') ?? '');
  return {
    selection: ids(params.get('sel')),
    camera,
    visibility: {
      isolated: iso !== null ? ids(iso) : null,
      hiddenGroups: (params.get('hideasm') ?? '').split('.').filter((s) => /^[a-z0-9-]{1,80}$/.test(s)),
      hiddenParts: ids(params.get('hide')),
    },
    mode: mode === 'xray' || mode === 'wireframe' ? mode : 'shaded',
    context: params.get('ctx') === '1',
    section: sec ? axisSection(sec[1] as SectionAxis, Number(sec[2]), sec[3] !== undefined) : null,
    explode: finite(params.get('exp'), 0, 1) ?? 0,
    steer: finite(params.get('steer'), -90, 90) ?? 0,
    fork: finite(params.get('fork'), 0, 500) ?? 0,
    debug: params.get('debug') === '1',
  };
}
