import { ALL_VISIBLE } from './types';
import {
  groupVisibility,
  hideParts,
  isolateParts,
  sameVisibility,
  setGroupShown,
  setPartShown,
  shownTest,
  type PartRef,
} from './visibility-model';

const A1: PartRef = { id: 'a1', groupSlug: 'a' };
const A2: PartRef = { id: 'a2', groupSlug: 'a' };
const B1: PartRef = { id: 'b1', groupSlug: 'b' };
const GROUP_A = ['a1', 'a2'];

describe('visibility model', () => {
  it('shows everything by default', () => {
    const test = shownTest(ALL_VISIBLE);
    expect([A1, A2, B1].every(test)).toBe(true);
  });

  it('hides and shows one part', () => {
    const hidden = setPartShown(ALL_VISIBLE, A1, GROUP_A, false);
    expect(shownTest(hidden)(A1)).toBe(false);
    expect(shownTest(hidden)(A2)).toBe(true);
    expect(setPartShown(hidden, A1, GROUP_A, true)).toEqual(ALL_VISIBLE);
  });

  it('shows one part of a hidden group by hiding its siblings', () => {
    const groupHidden = setGroupShown(ALL_VISIBLE, 'a', GROUP_A, false);
    expect(groupVisibility(groupHidden, [A1, A2])).toBe('hidden');
    const one = setPartShown(groupHidden, A1, GROUP_A, true);
    const test = shownTest(one);
    expect(test(A1)).toBe(true);
    expect(test(A2)).toBe(false);
    expect(groupVisibility(one, [A1, A2])).toBe('mixed');
  });

  it('adds a shown part or group to an isolation', () => {
    const isolated = isolateParts(['b1']);
    expect(shownTest(isolated)(A1)).toBe(false);
    expect(shownTest(setPartShown(isolated, A1, GROUP_A, true))(A1)).toBe(true);
    const group = setGroupShown(isolated, 'a', GROUP_A, true);
    expect([A1, A2, B1].every(shownTest(group))).toBe(true);
  });

  it('showing a group clears its hidden parts', () => {
    const state = hideParts(ALL_VISIBLE, ['a1', 'b1']);
    const shown = setGroupShown(state, 'a', GROUP_A, true);
    expect(shown.hiddenParts).toEqual(['b1']);
  });

  it('isolating nothing shows everything', () => {
    expect(isolateParts([])).toBe(ALL_VISIBLE);
  });

  it('hiding a hidden part changes nothing', () => {
    const state = hideParts(ALL_VISIBLE, ['a1']);
    expect(setPartShown(state, A1, GROUP_A, false)).toBe(state);
    expect(hideParts(state, [])).toBe(state);
  });

  it('compares states by content', () => {
    expect(sameVisibility(hideParts(ALL_VISIBLE, ['a1']), hideParts(ALL_VISIBLE, ['a1']))).toBe(true);
    expect(sameVisibility(isolateParts(['a1']), ALL_VISIBLE)).toBe(false);
  });
});
