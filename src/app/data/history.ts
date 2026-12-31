/**
 * An undo history of immutable values: what came before, the present, and what
 * an undo can bring back with redo.
 */
export interface History<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
}

/** Steps kept before the oldest is dropped. */
export const HISTORY_LIMIT = 100;

/**
 * Starts a history.
 * @param present The first value.
 */
export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

/**
 * Records a new present. Anything that could have been redone is dropped.
 * @param history The history.
 * @param next The new value.
 * @param limit Most past values kept.
 */
export function record<T>(history: History<T>, next: T, limit = HISTORY_LIMIT): History<T> {
  const past = [...history.past, history.present];
  return { past: past.slice(Math.max(0, past.length - limit)), present: next, future: [] };
}

/**
 * Steps back one value.
 * @param history The history.
 * @returns The history after the undo; the same history when there is nothing to undo.
 */
export function undo<T>(history: History<T>): History<T> {
  if (history.past.length === 0) return history;
  return {
    past: history.past.slice(0, -1),
    present: history.past[history.past.length - 1],
    future: [history.present, ...history.future],
  };
}

/**
 * Steps forward one undone value.
 * @param history The history.
 * @returns The history after the redo; the same history when there is nothing to redo.
 */
export function redo<T>(history: History<T>): History<T> {
  if (history.future.length === 0) return history;
  return {
    past: [...history.past, history.present],
    present: history.future[0],
    future: history.future.slice(1),
  };
}
