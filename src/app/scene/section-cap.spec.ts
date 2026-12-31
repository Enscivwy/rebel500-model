import { MeshStandardMaterial, Vector3 } from 'three';
import { SECTION_CAP_UNIFORMS, sectionPlane, withSectionCap } from './section-cap';

describe('section plane', () => {
  it('cuts away the side the normal points to', () => {
    const plane = sectionPlane({ axis: 'x', normal: [1, 0, 0], offset: 0.2, flipped: false });
    // three.js clips points with a negative distance.
    expect(plane.distanceToPoint(new Vector3(0.5, 0, 0))).toBeLessThan(0);
    expect(plane.distanceToPoint(new Vector3(0.1, 0, 0))).toBeGreaterThan(0);
  });

  it('keeps the other side when flipped', () => {
    const plane = sectionPlane({ axis: 'x', normal: [1, 0, 0], offset: 0.2, flipped: true });
    expect(plane.distanceToPoint(new Vector3(0.5, 0, 0))).toBeGreaterThan(0);
    expect(plane.distanceToPoint(new Vector3(0.1, 0, 0))).toBeLessThan(0);
  });
});

describe('withSectionCap', () => {
  it('injects the cap into the fragment shader once and keys the program', () => {
    const material = withSectionCap(new MeshStandardMaterial());
    expect(withSectionCap(material)).toBe(material);
    const shader = {
      uniforms: {},
      vertexShader: '',
      fragmentShader: 'void main() {\n#include <dithering_fragment>\n}',
    };
    material.onBeforeCompile(shader as never, null as never);
    expect(shader.fragmentShader).toContain('uniform bool sectionCapEnabled;');
    expect(shader.fragmentShader).toContain('! gl_FrontFacing');
    expect(shader.uniforms).toMatchObject(SECTION_CAP_UNIFORMS);
    expect(material.customProgramCacheKey()).toContain('section-cap');
  });
});
