/**
 * The workbench's keyboard shortcuts as data, and the pure matching logic.
 * The `?` overlay renders {@link SHORTCUTS}; the page matches key events against it.
 */

/** Everything a shortcut can trigger. */
export type CommandId =
  | 'help'
  | 'toggle-parts'
  | 'toggle-inspector'
  | 'search'
  | 'escape'
  | 'focus'
  | 'frame-view'
  | 'hide'
  | 'isolate'
  | 'show-all'
  | 'undo'
  | 'redo'
  | 'mode-shaded'
  | 'mode-xray'
  | 'mode-wireframe'
  | 'toggle-context'
  | 'toggle-section'
  | 'toggle-explode'
  | 'toggle-measure'
  | 'save-bookmark'
  | 'toggle-stats';

/** A key with its modifiers. `mod` is Ctrl, or Command on a Mac. */
export interface KeyChord {
  /** `KeyboardEvent.key`, compared case-insensitively. */
  readonly key: string;
  readonly mod?: boolean;
  readonly shift?: boolean;
}

/** One shortcut as the overlay lists it. */
export interface Shortcut {
  readonly command: CommandId;
  /** Chords that trigger it; the first is the one shown. */
  readonly chords: readonly KeyChord[];
  /** What it does, in a few plain words. */
  readonly description: string;
  /** Overlay section. */
  readonly section: 'General' | 'Selection and visibility' | 'Display' | 'Tools';
}

/** The parts of a keyboard event matching needs, so tests need no DOM. */
export interface KeyEventLike {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

/** Every shortcut, in overlay order. */
export const SHORTCUTS: readonly Shortcut[] = [
  { command: 'help', chords: [{ key: '?' }], description: 'Show keyboard shortcuts', section: 'General' },
  { command: 'search', chords: [{ key: '/' }], description: 'Search parts', section: 'General' },
  { command: 'toggle-parts', chords: [{ key: '[' }], description: 'Show or hide the parts panel', section: 'General' },
  { command: 'toggle-inspector', chords: [{ key: ']' }], description: 'Show or hide the inspector', section: 'General' },
  {
    command: 'toggle-stats',
    chords: [{ key: '`' }, { key: 's' }],
    description: 'Show or hide the debug stats window',
    section: 'General',
  },
  { command: 'escape', chords: [{ key: 'Escape' }], description: 'Close, cancel or clear the selection', section: 'General' },
  { command: 'focus', chords: [{ key: 'f' }], description: 'Frame the selection', section: 'Selection and visibility' },
  { command: 'frame-view', chords: [{ key: 'v' }], description: 'Frame the whole bike', section: 'Selection and visibility' },
  { command: 'hide', chords: [{ key: 'h' }], description: 'Hide the selection', section: 'Selection and visibility' },
  { command: 'isolate', chords: [{ key: 'i' }], description: 'Show only the selection', section: 'Selection and visibility' },
  { command: 'show-all', chords: [{ key: 'r' }], description: 'Show all parts', section: 'Selection and visibility' },
  { command: 'undo', chords: [{ key: 'z', mod: true }], description: 'Undo a visibility change', section: 'Selection and visibility' },
  {
    command: 'redo',
    chords: [
      { key: 'z', mod: true, shift: true },
      { key: 'y', mod: true },
    ],
    description: 'Redo a visibility change',
    section: 'Selection and visibility',
  },
  { command: 'mode-shaded', chords: [{ key: '1' }], description: 'Shaded', section: 'Display' },
  { command: 'mode-xray', chords: [{ key: '2' }], description: 'X-ray: the selection solid, the rest see-through', section: 'Display' },
  { command: 'mode-wireframe', chords: [{ key: '3' }], description: 'Wireframe', section: 'Display' },
  { command: 'toggle-context', chords: [{ key: 'g' }], description: 'Keep hidden parts as faint context', section: 'Display' },
  { command: 'toggle-section', chords: [{ key: 'x' }], description: 'Section plane on or off', section: 'Tools' },
  { command: 'toggle-explode', chords: [{ key: 'e' }], description: 'Explode assemblies fully or put back', section: 'Tools' },
  { command: 'toggle-measure', chords: [{ key: 'm' }], description: 'Measure on or off', section: 'Tools' },
  { command: 'save-bookmark', chords: [{ key: 'b' }], description: 'Bookmark this view', section: 'Tools' },
];

/**
 * Tells whether a chord matches a key event. Shift is ignored for keys that are
 * themselves shifted characters (such as `?`), whose `key` already says so.
 * @param chord The chord to test.
 * @param event The key event.
 */
export function chordMatches(chord: KeyChord, event: KeyEventLike): boolean {
  if (event.altKey) return false;
  if (event.key.toLowerCase() !== chord.key.toLowerCase()) return false;
  const mod = event.ctrlKey || event.metaKey;
  if (mod !== (chord.mod ?? false)) return false;
  const isLetter = /^[a-z]$/i.test(chord.key);
  const shiftMatters = isLetter || chord.key === 'Escape';
  return !shiftMatters || event.shiftKey === (chord.shift ?? false);
}

/**
 * Finds the shortcut a key event triggers.
 * @param event The key event.
 * @param shortcuts The shortcuts to search, {@link SHORTCUTS} by default.
 * @returns The command, or `null` when no shortcut matches.
 */
export function matchShortcut(
  event: KeyEventLike,
  shortcuts: readonly Shortcut[] = SHORTCUTS,
): CommandId | null {
  for (const shortcut of shortcuts) {
    if (shortcut.chords.some((chord) => chordMatches(chord, event))) return shortcut.command;
  }
  return null;
}

/**
 * Tells whether key events from an element are typing, so single-key shortcuts
 * must leave them alone.
 * @param target The event's target.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.tagName !== 'string') return false;
  if (element.isContentEditable) return true;
  if (element.tagName === 'TEXTAREA' || element.tagName === 'SELECT') return true;
  if (element.tagName !== 'INPUT') return false;
  const type = (element as HTMLInputElement).type;
  return !['checkbox', 'radio', 'range', 'button', 'submit'].includes(type);
}

/**
 * The label a chord is shown with, such as `Ctrl Shift Z`.
 * @param chord The chord.
 * @returns Its keys, in the order they are pressed.
 */
export function chordKeys(chord: KeyChord): string[] {
  const keys: string[] = [];
  if (chord.mod) keys.push('Ctrl');
  if (chord.shift) keys.push('Shift');
  keys.push(chord.key === 'Escape' ? 'Esc' : chord.key === ' ' ? 'Space' : chord.key.length === 1 ? chord.key.toUpperCase() : chord.key);
  return keys;
}
