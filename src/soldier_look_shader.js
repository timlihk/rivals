// GLSL of the soldier's kit colours, skin tones and glass (soldier_team_shader.js places the pieces). The kind
// and face numbers come per vertex (`look`, src/soldier_look.js); the masks for skin and glass are the red and
// blue channels of the roughness atlas on the head sheet (src/soldier_face.js). One program for every soldier.
import { GLASS, KIT, SKIN } from './soldier_look_config.js';
import { FACE_SHADES } from './soldier_look.js';

const f = (v) => v.toFixed(3);
const vec = (a) => `vec${a.length}(${a.map(f).join(',')})`;
const table = (type, name, rows) => `const ${type} ${name}[${rows.length}] = ${type}[${rows.length}](${rows.join(',')});`;
const looks = KIT.kinds.map((k) => KIT.looks[k]);
const TONES = SKIN.tones.length;

export const LOOK_PARS = [
  table('vec4', 'KIT_CLOTH', looks.map((l) => vec(l.cloth))),
  table('vec4', 'KIT_VEST', looks.map((l) => vec(l.vest))),
  table('vec4', 'KIT_HELMET', looks.map((l) => vec(l.helmet))),
  table('float', 'KIT_DYE', looks.map((l) => f(l.dye))),
  table('vec3', 'SKIN_TONE', SKIN.tones.map(vec)),
].join('\n');

// After `jacket` is known and before the uniform's colour is read as `ink`.
export const LOOK_PAINT = `
  int lookKind = int(clamp(vLook.x*255.+.5, 0., ${f(looks.length - 1)}));
  float lookFace = floor(vLook.y*255.+.5);
  vec4 lookTex = texture2D(roughnessMap, vRoughnessMapUv);
  float vest = step(.5, vLook.z)*jacket;
  vec3 kitThread = vec3(${f(KIT.shade[0])} + ${f(KIT.shade[1])}*dot(diffuseColor.rgb, vec3(.213,.715,.072)));
  vec4 kitCloth = KIT_CLOTH[lookKind], kitVest = KIT_VEST[lookKind], kitHelmet = KIT_HELMET[lookKind];
  diffuseColor.rgb = mix(diffuseColor.rgb, kitCloth.rgb*kitThread, kitCloth.a*jacket*(1.-vest)*(1.-clamp(vPart.y,0.,1.)));
  diffuseColor.rgb = mix(diffuseColor.rgb, kitVest.rgb*kitThread, kitVest.a*max(vest, vKit.x*.8));
  diffuseColor.rgb = mix(diffuseColor.rgb, kitHelmet.rgb*kitThread, kitHelmet.a*vKit.y);
  diffuseColor.rgb *= 1. + jacket*${f(KIT.spread)}*(floor(lookFace/${TONES}.)/${f(FACE_SHADES - 1)}-.5);
  float skinMask = vKit.z*lookTex.b, glass = vKit.z*lookTex.r;
  diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb*SKIN_TONE[int(mod(lookFace, ${TONES}.))], vec3(.92)), skinMask);
`;

// With the lit colour: glass returns more of the map and of the sun than cloth does.
export const LOOK_LIGHT = `
  outgoingLight += (reflectedLight.indirectSpecular*${f(GLASS.env)} + reflectedLight.directSpecular*${f(GLASS.sun)})*glass;
`;
