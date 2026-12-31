/**
 * Pure operations on {@link VisibilityState}. Each returns a new state and never
 * changes its input, so the visibility store can keep them in its undo history.
 */
import { ALL_VISIBLE, type VisibilityState } from './types';

/** A part as visibility needs it: its id and its group's slug. */
export interface PartRef {
  readonly id: string;
  readonly groupSlug: string;
}

/** A group's eye: all of its parts shown, none, or some. */
export type GroupVisibility = 'shown' | 'hidden' | 'mixed';

function without(list: readonly string[], remove: ReadonlySet<string>): string[] {
  return list.filter((item) => !remove.has(item));
}

function unique(list: readonly string[]): string[] {
  return [...new Set(list)];
}

/**
 * A fast test for one state, for checking thousands of parts.
 * @param state The visibility state.
 * @returns A function telling whether a part is shown.
 */
export function shownTest(state: VisibilityState): (part: PartRef) => boolean {
  const isolated = state.isolated ? new Set(state.isolated) : null;
  const hiddenGroups = new Set(state.hiddenGroups);
  const hiddenParts = new Set(state.hiddenParts);
  return (part) =>
    (isolated === null || isolated.has(part.id)) && !hiddenGroups.has(part.groupSlug) && !hiddenParts.has(part.id);
}

/**
 * Shows or hides one part, keeping everything else as it is. Showing a part of
 * a hidden group shows the group with its other parts hidden; showing a part
 * outside an isolation adds it to the isolation.
 * @param state Current state.
 * @param part The part.
 * @param groupPartIds Every part of the part's group.
 * @param shown Whether the part should be shown.
 */
export function setPartShown(
  state: VisibilityState,
  part: PartRef,
  groupPartIds: readonly string[],
  shown: boolean,
): VisibilityState {
  if (!shown) {
    return shownTest(state)(part) ? { ...state, hiddenParts: unique([...state.hiddenParts, part.id]) } : state;
  }
  let { isolated, hiddenGroups, hiddenParts } = state;
  hiddenParts = without(hiddenParts, new Set([part.id]));
  if (hiddenGroups.includes(part.groupSlug)) {
    hiddenGroups = without(hiddenGroups, new Set([part.groupSlug]));
    hiddenParts = unique([...hiddenParts, ...groupPartIds.filter((id) => id !== part.id)]);
  }
  if (isolated && !isolated.includes(part.id)) isolated = [...isolated, part.id];
  return { isolated, hiddenGroups, hiddenParts };
}

/**
 * Shows or hides a whole group.
 * @param state Current state.
 * @param slug The group's slug.
 * @param groupPartIds Every part of the group.
 * @param shown Whether the group should be shown.
 */
export function setGroupShown(
  state: VisibilityState,
  slug: string,
  groupPartIds: readonly string[],
  shown: boolean,
): VisibilityState {
  const members = new Set(groupPartIds);
  const hiddenParts = without(state.hiddenParts, members);
  if (!shown) return { ...state, hiddenParts, hiddenGroups: unique([...state.hiddenGroups, slug]) };
  const isolated = state.isolated ? unique([...state.isolated, ...groupPartIds]) : null;
  return { isolated, hiddenParts, hiddenGroups: without(state.hiddenGroups, new Set([slug])) };
}

/**
 * Hides several parts.
 * @param state Current state.
 * @param ids Parts to hide.
 */
export function hideParts(state: VisibilityState, ids: readonly string[]): VisibilityState {
  if (ids.length === 0) return state;
  return { ...state, hiddenParts: unique([...state.hiddenParts, ...ids]) };
}

/**
 * Shows only the given parts.
 * @param ids Parts to keep; an empty list shows everything.
 */
export function isolateParts(ids: readonly string[]): VisibilityState {
  return ids.length === 0 ? ALL_VISIBLE : { isolated: unique(ids), hiddenGroups: [], hiddenParts: [] };
}

/**
 * A group's eye state.
 * @param state Current state.
 * @param parts The group's parts.
 */
export function groupVisibility(state: VisibilityState, parts: readonly PartRef[]): GroupVisibility {
  const test = shownTest(state);
  let shown = 0;
  for (const part of parts) if (test(part)) shown += 1;
  if (shown === 0) return 'hidden';
  return shown === parts.length ? 'shown' : 'mixed';
}

/**
 * Tells whether two states show the same thing, so a no-op is not recorded.
 * @param a One state.
 * @param b The other.
 */
export function sameVisibility(a: VisibilityState, b: VisibilityState): boolean {
  const same = (x: readonly string[] | null, y: readonly string[] | null): boolean =>
    x === y || (x !== null && y !== null && x.length === y.length && x.every((item, i) => item === y[i]));
  return same(a.isolated, b.isolated) && same(a.hiddenGroups, b.hiddenGroups) && same(a.hiddenParts, b.hiddenParts);
}
