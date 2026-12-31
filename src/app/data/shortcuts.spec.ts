import {
  chordKeys,
  chordMatches,
  isTypingTarget,
  matchShortcut,
  type KeyEventLike,
  type Shortcut,
} from './shortcuts';

function key(value: string, modifiers: Partial<KeyEventLike> = {}): KeyEventLike {
  return { key: value, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...modifiers };
}

const SAMPLE: readonly Shortcut[] = [
  { command: 'help', chords: [{ key: '?' }], description: '', section: 'General' },
  { command: 'undo', chords: [{ key: 'z', mod: true }], description: '', section: 'General' },
  {
    command: 'redo',
    chords: [{ key: 'z', mod: true, shift: true }, { key: 'y', mod: true }],
    description: '',
    section: 'General',
  },
  { command: 'hide', chords: [{ key: 'h' }], description: '', section: 'General' },
];

describe('shortcuts', () => {
  it('toggles the debug stats window with the backtick or S', () => {
    expect(matchShortcut(key('`'))).toBe('toggle-stats');
    expect(matchShortcut(key('s'))).toBe('toggle-stats');
    expect(chordKeys({ key: '`' })).toEqual(['`']);
  });

  it('matches a shifted character without asking for Shift', () => {
    expect(matchShortcut(key('?', { shiftKey: true }), SAMPLE)).toBe('help');
  });

  it('tells undo from redo by Shift and accepts Command for Ctrl', () => {
    expect(matchShortcut(key('z', { ctrlKey: true }), SAMPLE)).toBe('undo');
    expect(matchShortcut(key('Z', { ctrlKey: true, shiftKey: true }), SAMPLE)).toBe('redo');
    expect(matchShortcut(key('z', { metaKey: true }), SAMPLE)).toBe('undo');
    expect(matchShortcut(key('y', { ctrlKey: true }), SAMPLE)).toBe('redo');
  });

  it('does not fire a single-key shortcut with a modifier held', () => {
    expect(matchShortcut(key('h', { ctrlKey: true }), SAMPLE)).toBeNull();
    expect(matchShortcut(key('H', { shiftKey: true }), SAMPLE)).toBeNull();
    expect(chordMatches({ key: 'h' }, key('h', { altKey: true }))).toBe(false);
  });

  it('knows which targets are typing', () => {
    const text = document.createElement('input');
    const range = document.createElement('input');
    range.type = 'range';
    expect(isTypingTarget(text)).toBe(true);
    expect(isTypingTarget(range)).toBe(false);
    expect(isTypingTarget(document.createElement('button'))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });

  it('labels chords in the order they are pressed', () => {
    expect(chordKeys({ key: 'z', mod: true, shift: true })).toEqual(['Ctrl', 'Shift', 'Z']);
    expect(chordKeys({ key: 'Escape' })).toEqual(['Esc']);
  });
});
