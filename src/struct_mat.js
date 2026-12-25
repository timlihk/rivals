// The material of every broken face (src/struct_view.js): one program for the static dressing (hole linings,
// ruins, lying rubble: vertex colours and a kind per vertex) and one for the flying chunks (instanced, a colour
// each). The surface is made in the shader from the position, so it costs no texture: brick courses with their
// mortar, concrete with its stones, wood fibres, a paint or plaster coat, fine rubble, plain broken stone (src/struct_geo.js
// KIND). Compiled with the other destruction materials in match preparation (src/fx.js warm).
import * as THREE from 'three';
import { withAO } from './materials.js';
import { litByMap } from './struct_light.js';

const HASH = [
  'float sH(vec3 p){return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.55);}',
  // smooth value noise (no hard cells: they crawl at a distance)
  'float sN(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);',
  'return mix(mix(mix(sH(i),sH(i+vec3(1,0,0)),f.x),mix(sH(i+vec3(0,1,0)),sH(i+vec3(1,1,0)),f.x),f.y),',
  'mix(mix(sH(i+vec3(0,0,1)),sH(i+vec3(1,0,1)),f.x),mix(sH(i+vec3(0,1,1)),sH(i+vec3(1,1,1)),f.x),f.y),f.z);}',
].join('\n');
// base colour from the kind (kk) and a position (wp, metres)
const SURFACE = [
  'float s1 = sN(wp * 6.0), s2 = sN(wp * 21.0 + 3.1), s3 = sN(wp * 60.0 + 7.7);',
  'vec3 sb = diffuseColor.rgb;',
  'if (kk < 1.0) sb *= 0.74 + 0.26 * s1 + 0.2 * s2 + 0.12 * s3;',
  'else if (kk < 2.0) {', // brick: courses 75 mm high, stretchers 225 mm long, every other course shifted
  '  float row = floor(wp.y / 0.075), al = (wp.x + wp.z) / 0.225 + 0.5 * mod(row, 2.0);',
  '  float joint = max(step(fract(wp.y / 0.075), 0.15), step(fract(al), 0.055));',
  '  float tone = sH(vec3(row, floor(al), 1.7));',
  // (the mortar is as light or dark as the brick it lies in: a white grid on dark brick reads as a drawing)
  '  float lum = dot(sb, vec3(0.333));',
  '  sb = mix(sb * (0.66 + 0.5 * tone) * (0.78 + 0.34 * s3) * (0.9 + 0.2 * s1), vec3(1.5, 1.44, 1.3) * lum * (0.75 + 0.4 * s2), joint * (0.55 + 0.45 * s1));',
  '} else if (kk < 3.0) {', // concrete: cement with stones showing
  '  vec3 stone = mix(vec3(0.44, 0.41, 0.37), vec3(0.2, 0.2, 0.21), s2);',
  '  sb = mix(sb * (0.78 + 0.3 * s1 + 0.14 * s2), stone, smoothstep(0.56, 0.62, s3) * 0.7);',
  '} else if (kk < 4.0) {', // wood: fibres along the height
  '  float fib = sN(vec3(wp.x * 90.0, wp.y * 2.5, wp.z * 90.0));',
  '  sb *= 0.74 + 0.3 * fib + 0.1 * s1;',
  '} else if (kk < 5.0) sb *= 0.8 + 0.4 * s3;', // steel
  'else if (kk < 6.0) sb *= 0.92 + 0.06 * s1 + 0.06 * s3;', // a coat
  // fine rubble: grit and dust, greyer than what it came from, with paler and darker grains
  'else { float g1 = sN(wp * 95.0), g2 = sN(wp * 31.0 + 5.0); sb = mix(sb, vec3(dot(sb, vec3(0.333))), 0.4) * (0.8 + 0.22 * g2 + 0.16 * smoothstep(0.6, 0.7, g1) - 0.14 * smoothstep(0.34, 0.26, g1)); }',
  'diffuseColor.rgb = sb;',
].join('\n');

// a broken face is rough: the shading normal is turned by the same noise (least on a coat, on steel not at all)
const ROUGH = (wp, kk) => `{ vec3 rp = ${wp} * 34.0; float rk = ${kk};
normal = normalize(normal + (vec3(sN(rp), sN(rp + 11.3), sN(rp + 23.9)) - 0.5) * (rk > 4.0 ? (rk > 6.0 ? 0.8 : rk > 5.0 ? 0.2 : 0.0) : 0.55)
  + (vec3(sN(rp * 0.27), sN(rp * 0.27 + 4.1), sN(rp * 0.27 + 8.7)) - 0.5) * (rk > 4.0 && rk < 6.0 ? 0.0 : 0.4)); }`;

function base(name) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  mat.name = name;
  // (the image-based sky light stays on: with it off a broken face in shade or indoors is black; at this
  // roughness it mirrors nothing, and the baked light volume shades it like the wall it came from)
  return mat;
}

// static dressing: attributes color and aKind
export function breakMaterial() {
  const mat = base('struct break');
  mat.vertexColors = true;
  mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -2; // the spalled coat lies on the wall's face
  // The baked light volume (src/gi_shader.js) is read at vWPosAO. A wall's section lies inside what was solid
  // when the volume was baked: read there it is black (no sky, full occlusion) or takes the bounce colour of
  // whatever touches the wall. So the light is read out in the room on the viewer's side instead (aOut: the
  // wall's thin axis, as long as the wall is thick and a little more; a ruin: out of the block it was, per vertex), and the surface pattern
  // keeps the true position (vBreakP).
  withAO(mat, 'structbreak10', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKind;\nattribute vec4 aOut;\nvarying float vKind;\nvarying vec3 vBreakP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind;')
      .replace('#include <project_vertex>', 'vBreakP = vWPosAO;\nvWPosAO += aOut.xyz * (aOut.w < 0.5 || dot(cameraPosition - vWPosAO, aOut.xyz) >= 0.0 ? 1.0 : -1.0);\n#include <project_vertex>');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vKind;\nvarying vec3 vBreakP;\n' + HASH)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ vec3 wp = vBreakP; float kk = vKind + 0.5;\n' + SURFACE + '\n}')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + ROUGH('vBreakP', 'vKind + 0.5'));
  });
  return litByMap(mat);
}

// flying and fallen chunks: instanced, the surface from the chunk's own shape (it must not swim as it tumbles);
// the world position the baked light is read at follows the instance
export function chunkMaterial() {
  const mat = base('struct chunk');
  mat.vertexColors = true;
  withAO(mat, 'structchunk7', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vChunkP;')
      .replace('vWPosAO = (modelMatrix * vec4(transformed, 1.0)).xyz;', [
        '#ifdef USE_INSTANCING',
        'vWPosAO = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;',
        '#else',
        'vWPosAO = (modelMatrix * vec4(transformed, 1.0)).xyz;',
        '#endif',
        'vChunkP = position * 0.11;',
        'vWPosAO.y += 0.3; // (the light is read clear of the floor and the foot of the wall it lies by)',
        '#ifdef USE_INSTANCING_COLOR',
        'vChunkP += instanceColor * 31.0;',
        '#endif',
      ].join('\n'));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vChunkP;\n' + HASH)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ vec3 wp = vChunkP; float kk = 0.5;\n' + SURFACE + '\n}')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + ROUGH('vChunkP', '0.5'));
  });
  return litByMap(mat);
}
