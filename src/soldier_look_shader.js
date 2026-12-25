// GLSL of the soldier's kit colours, skin tones and glass (soldier_team_shader.js places the pieces). The kind
// and face numbers come per vertex (`look`, src/soldier_look.js); the masks for skin and glass are the red and
// blue channels of the roughness atlas on the head sheet (src/soldier_face.js). One program for every soldier.
import { GLASS, HEADS, KIT, OUTFIT } from './soldier_look_config.js';
import { FACE_SHADES, HEAD_COUNT, LOOK_GOGGLES } from './soldier_look.js';
import { ATLAS, ATLAS_H, ATLAS_W } from './soldier_atlas.js';
import { KIND_BITS, PIECE_STEP } from './soldier_kit.js';

const f = (v) => v.toFixed(3);
const vec = (a) => `vec${a.length}(${a.map(f).join(',')})`;
const table = (type, name, rows) => `const ${type} ${name}[${rows.length}] = ${type}[${rows.length}](${rows.join(',')});`;
const looks = KIT.kinds.map((k) => KIT.looks[k]);
const HEADS_N = HEAD_COUNT + '.';
const KINDS = (1 << KIND_BITS) + '.';

export const LOOK_PARS = [
  table('vec4', 'KIT_CLOTH', looks.map((l) => vec(l.cloth))),
  table('vec4', 'KIT_VEST', looks.map((l) => vec(l.vest))),
  table('vec4', 'KIT_HELMET', looks.map((l) => vec(l.helmet))),
  table('float', 'KIT_DYE', looks.map((l) => f(l.dye))),
].join('\n');

// After `jacket` is known and before the uniform's colour is read as `ink`.
export const LOOK_PAINT = `
  int lookKind = int(clamp(mod(floor(vLook.x*255.+.5), ${KINDS}), 0., ${f(looks.length - 1)}));
  float lookFace = floor(vLook.y*255.+.5);
  vec4 lookTex = texture2D(roughnessMap, vRoughnessMapUv);
  float vest = step(.5, vLook.z)*jacket;
  vec3 kitThread = vec3(${f(KIT.shade[0])} + ${f(KIT.shade[1])}*dot(diffuseColor.rgb, vec3(.213,.715,.072)));
  vec4 kitCloth = KIT_CLOTH[lookKind], kitVest = KIT_VEST[lookKind], kitHelmet = KIT_HELMET[lookKind];
  float lookOutfit = floor(lookFace/${HEADS_N}), lookShade = mod(lookOutfit, ${FACE_SHADES}.);
  float plainMan = 1. - step(.5, float(lookKind));
  kitHelmet = mix(kitHelmet, ${vec(OUTFIT.helmet)}, plainMan*step(16., lookOutfit));
  diffuseColor.rgb = mix(diffuseColor.rgb, kitCloth.rgb*kitThread, kitCloth.a*jacket*(1.-vest)*(1.-clamp(vPart.y,0.,1.)));
  diffuseColor.rgb = mix(diffuseColor.rgb, kitVest.rgb*kitThread, kitVest.a*max(vest, vKit.x*.8));
  diffuseColor.rgb = mix(diffuseColor.rgb, kitHelmet.rgb*kitThread, kitHelmet.a*vKit.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${vec(OUTFIT.vest.slice(0, 3))}*kitThread, ${f(OUTFIT.vest[3])}*plainMan*step(.5, mod(floor(lookOutfit/8.), 2.))*max(vest, vKit.x*.8));
  diffuseColor.rgb *= 1. + jacket*${f(KIT.spread)}*(lookShade/${f(FACE_SHADES - 1)}-.5);
  diffuseColor.rgb *= 1. - ${f(1 - OUTFIT.gloves)}*plainMan*mod(lookShade, 2.)*clamp(vPart.y, 0., 1.)*jacket;
  float skinMask = vKit.z*lookTex.b, glass = vKit.z*lookTex.r;
`;

// Vertex stage. The head island reads its man's slot of the atlas; a man without goggles has theirs folded away.
const head = ATLAS.sm002_head.rect;
const slotUV = [[0, 0], ...HEADS.slots.map((s) => [(s[0] - head[0]) / ATLAS_W, (s[1] - head[1]) / ATLAS_H])];
export const LOOK_VERTEX_PARS = `const vec2 HEAD_UV[${HEAD_COUNT}] = vec2[${HEAD_COUNT}](${slotUV.map((v) => `vec2(${v[0].toFixed(6)},${v[1].toFixed(6)})`).join(',')});`;
export const LOOK_VERTEX_UV = `
  float lookFaceV = floor(look.y*255.+.5);
  if (look.w > .75) {
    vec2 headUv = HEAD_UV[int(mod(lookFaceV, ${HEADS_N}))];
    #ifdef USE_MAP
      vMapUv += headUv;
    #endif
    #ifdef USE_NORMALMAP
      vNormalMapUv += headUv;
    #endif
    #ifdef USE_ROUGHNESSMAP
      vRoughnessMapUv += headUv;
    #endif
  }
`;
// The same for a carried piece he does not have: its number is look.w / PIECE_STEP, his kit bits sit above the kind.
export const LOOK_VERTEX_HIDE = `
  float lookX = floor(look.x*255.+.5), lookPiece = floor(look.w*${f(255 / PIECE_STEP)}+.5);
  if (abs(look.w - ${f(LOOK_GOGGLES / 255)}) < .2 && mod(floor(lookFaceV/${HEADS_N}/4.), 2.) > .5 && mod(lookX, ${KINDS}) < .5) gl_Position = vec4(2., 2., 2., 1.);
  if (look.w > .02 && look.w < .29 && mod(floor(lookX/${KINDS}/exp2(lookPiece-1.)), 2.) < .5) gl_Position = vec4(2., 2., 2., 1.);
`;
// For a depth-only material (the sun shadow): the attribute and the same folding away.
export const LOOK_DEPTH_PARS = 'attribute vec4 look;';
export const LOOK_DEPTH_HIDE = '  float lookFaceV = floor(look.y*255.+.5);' + LOOK_VERTEX_HIDE;

// With the lit colour: glass returns more of the map and of the sun than cloth does.
export const LOOK_LIGHT = `
  outgoingLight += (reflectedLight.indirectSpecular*${f(GLASS.env)} + reflectedLight.directSpecular*${f(GLASS.sun)})*glass;
`;
