// A fragment that is not a sane radiance must not reach the frame. One such texel in the world target is a dot on
// its own, but the bloom pyramid, the lens layer and the reflection capture average it into every texel they
// build from it: a black square or a dark-centred halo over a large part of the picture for a frame. It happens
// on triangles seen edge on (a wall or a kerb face from straight above, as the drone sees them): with
// multisampling the varyings of such a fragment are extrapolated far outside the triangle, and a height or a
// distance that is tens of metres off turns a gradient into minus thousands or an exp() into infinity. The guard
// keeps the colour between zero and the largest value the half-float frame holds; a fragment inside that range
// is not changed. It is a bare min(max()) on purpose: the same guard written with isnan() cost 25.6 -> 44.4 ms a
// frame on Central at High (Apple GPU, measured), and max(x, 0.) already turned the not-a-number case to zero
// there. A known source of not-a-number is fixed where it arises (see hk_cladding.js), not left to this.
export const FINITE_MAX = 60000;
export const FINITE_FS = 'gl_FragColor.rgb=min(max(gl_FragColor.rgb,0.),' + FINITE_MAX.toFixed(1) + ');';

// Adds the guard as the last statement of a three.js material fragment shader (before the dithering chunk).
export function finiteGuard(fragmentShader) {
  const at = '#include <dithering_fragment>';
  if (fragmentShader.includes(FINITE_FS) || !fragmentShader.includes(at)) return fragmentShader;
  return fragmentShader.replace(at, FINITE_FS + '\n' + at);
}
