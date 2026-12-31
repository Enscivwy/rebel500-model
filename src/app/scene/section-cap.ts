import { Color, Plane, Vector3, type Material } from 'three';
import type { SectionState } from '../data/types';

/**
 * Uniforms shared by every material that draws the section's cut face, so
 * changing the cap needs no shader recompile.
 */
export const SECTION_CAP_UNIFORMS = {
  sectionCapEnabled: { value: false },
  sectionCapColor: { value: new Color(0xd9a441) },
};

/**
 * Materials already prepared, so a material is injected once. A set rather than
 * a flag in `userData`, which `clone()` would copy without the shader hook.
 */
const prepared = new WeakSet<Material>();

/**
 * Lets a material paint the section's cut face.
 *
 * Every model material is double-sided, so where the section plane cuts a
 * closed part the inside of the part — its back faces — shows through the cut.
 * While the cap is on, the injected code paints back faces in the cap colour,
 * which reads as a solid cut face without a stencil pass. Parts that are open
 * shells show their inner side in the cap colour too.
 * @param material A built-in lit or basic material, before its first compile.
 * @returns The same material.
 * @see https://threejs.org/docs/#api/en/materials/Material.onBeforeCompile
 */
export function withSectionCap<T extends Material>(material: T): T {
  if (prepared.has(material)) return material;
  prepared.add(material);
  const previous = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    Object.assign(shader.uniforms, SECTION_CAP_UNIFORMS);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform bool sectionCapEnabled;\nuniform vec3 sectionCapColor;\nvoid main() {')
      .replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\n' +
          // The colour is linear; convert it to the output colour space as the material's own colour was.
          'if ( sectionCapEnabled && ! gl_FrontFacing ) ' +
          'gl_FragColor = vec4( linearToOutputTexel( vec4( sectionCapColor, 1.0 ) ).rgb, gl_FragColor.a );',
      );
  };
  // Prepared and unprepared materials of one type must not share a program.
  const previousKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${previousKey()}|section-cap`;
  return material;
}

/**
 * The clipping plane for a section, in three.js's convention: points where
 * `plane.distanceToPoint(p) < 0` are clipped. The section cuts away the side
 * its normal points to, or the other side when flipped.
 * @param section The section.
 * @param target Plane to write into.
 * @returns `target`.
 * @see https://threejs.org/docs/#api/en/renderers/WebGLRenderer.clippingPlanes
 */
export function sectionPlane(section: SectionState, target = new Plane()): Plane {
  const normal = new Vector3(...section.normal);
  // Kept side n·p ≤ offset  ⇔  (−n)·p + offset ≥ 0.
  if (section.flipped) return target.set(normal, -section.offset);
  return target.set(normal.negate(), section.offset);
}
