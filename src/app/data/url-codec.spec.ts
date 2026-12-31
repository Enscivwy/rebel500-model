import { EMPTY_URL_STATE, MAX_VISIBILITY_CHARS, axisSection, decodeUrlState, encodeUrlState, type UrlState } from './url-codec';

describe('url codec', () => {
  it('leaves defaults out', () => {
    expect(encodeUrlState(EMPTY_URL_STATE)).toBe('');
    expect(decodeUrlState('')).toEqual(EMPTY_URL_STATE);
  });

  it('round-trips a full state', () => {
    const state: UrlState = {
      selection: ['pabc123def4', 'p0001112223'],
      camera: { position: [1.2, 0.5, -0.75], target: [0, 0.1, 0], fov: 30 },
      visibility: { isolated: ['pabc123def4'], hiddenGroups: ['01-front-wheel', 'e15-crankcase-and-sump'], hiddenParts: ['p999'] },
      mode: 'xray',
      context: true,
      section: axisSection('y', 0.0125, true),
      explode: 0.5,
      steer: -12.5,
      fork: 40,
      debug: true,
    };
    expect(decodeUrlState(encodeUrlState(state))).toEqual(state);
  });

  it('ignores malformed values', () => {
    const s = decodeUrlState('?cam=1,2,3&sel=ok.bad!id&mode=neon&sec=w,1&exp=7&steer=abc&debug=yes&hideasm=Bad Slug.good-one');
    expect(s.camera).toBeNull();
    expect(s.selection).toEqual(['ok']);
    expect(s.mode).toBe('shaded');
    expect(s.section).toBeNull();
    expect(s.explode).toBe(1);
    expect(s.steer).toBe(0);
    expect(s.debug).toBe(false);
    expect(s.visibility.hiddenGroups).toEqual(['good-one']);
  });

  it('drops visibility lists that would make the URL too long', () => {
    const many = Array.from({ length: 400 }, (_, i) => `p${String(i).padStart(10, '0')}`);
    const query = encodeUrlState({ ...EMPTY_URL_STATE, visibility: { isolated: null, hiddenGroups: [], hiddenParts: many } });
    expect(query).toBe('');
    expect(many.join('.').length).toBeGreaterThan(MAX_VISIBILITY_CHARS);
  });
});
