// Scan layer for the maps that draw with the shared photo library (Container Port, Iron Bridge): lays a map's own
// scanned surfaces (src/real_maps.js) over a copy of a library material, after every other shader hook has run.
// The copy keeps the library material's whole hook chain (weather, surface detail, tint), so until its pack
// arrives (and always under ?real=0, on low and in the single-file page) it draws exactly what the library
// material draws; the library material itself is never touched, so no other map changes.
//
// A layer is { tag, keys, lite, decl, colour, rough, normal }:
//   keys    scans whose three maps the layer reads (pk<key>At / Hex of src/peak_real_glsl.js)
//   lite    scans it reads through sl<key>C / sl<key>N only, and `tone` scans through sl<key>C only (fewer texture
//           units: a program has 16)
//   swap    [from, to] text replacements in the fragment shader (each must match)
//   decl    GLSL at file scope; colour: after the base colour is final; rough: after roughness and metalness;
//           normal: after the normal map (view-space `normal`); light: after the material is set up for
//           lighting (`material`, totalEmissiveRadiance).
// In scope for the snippets: vWPosAO (world position), slUV (the mesh's own uv, metres on the library's boxes),
// slFace (world-space face normal), slUp (1 on floors), slM (the face's own plane in metres: xz on floors, the
// horizontal run and height on walls) with its gradients slMx / slMy.
import { realDecl, realSample } from './peak_real_glsl.js';
import { bindSurfaces } from './peak_real_state.js';

const A_COLOUR = '#include <alphamap_fragment>';
const A_ROUGH = '#include <normal_fragment_begin>';
const A_NORMAL = '#include <clearcoat_normal_fragment_begin>';
const A_UV = '#include <uv_vertex>';
const A_LIGHT = '#include <lights_physical_fragment>';
const MAIN_RE = /void\s+main\s*\(\s*\)\s*\{/;

export const SL_COMMON = `
varying vec2 slUV;
vec3 slFace=vec3(0.,1.,0.); float slUp=1.; vec2 slM=vec2(0.),slMx=vec2(0.),slMy=vec2(0.);
vec3 slTN=vec3(0.,0.,1.); vec2 slTM=vec2(0.),slTMx=vec2(1.,0.),slTMy=vec2(0.,1.); float slNK=0.;
void slFrame(){
  slFace=normalize(cross(dFdx(vWPosAO),dFdy(vWPosAO)));
  slUp=step(.7,abs(slFace.y));
  slM=slUp>.5 ? vWPosAO.xz : vec2(abs(slFace.x)>abs(slFace.z) ? vWPosAO.z : vWPosAO.x, vWPosAO.y);
  slMx=dFdx(slM); slMy=dFdy(slM);
}
float slHash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float slNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(slHash(i),slHash(i+vec2(1.,0.)),f.x),mix(slHash(i+vec2(0.,1.)),slHash(i+1.),f.x),f.y); }
// hands a tangent-space normal (in the frame of the coordinates m) to the normal stage with weight k
void slRelief(vec3 tn,vec2 m,vec2 mx,vec2 my,float k){ slTN=tn; slTM=m; slTMx=mx; slTMy=my; slNK=k; }
// the view-space normal n turned by a tangent-space normal given in the frame of coordinates with gradients mx / my
vec3 slBump(vec3 n,vec3 tn,vec2 mx,vec2 my,float k){
  vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition);
  vec3 q1p=cross(q1,n), q0p=cross(n,q0);
  vec3 T=q1p*mx.x+q0p*my.x, B=q1p*mx.y+q0p*my.y;
  float det=max(dot(T,T),dot(B,B)), sc=det==0. ? 0. : inversesqrt(det);
  return normalize(T*(tn.x*sc*k)+B*(tn.y*sc*k)+n*max(tn.z,.2));
}
`;

// One-map reads of a scan (colour brought to its calibration, tangent normal), for layers short of texture units.
export const toneSample = (k) => `
vec3 sl${k}C(vec2 uv,vec2 gx,vec2 gy){ return pk${k}Col(textureGrad(pk${k}_c,uv,gx,gy).rgb); }
`;
export const liteSample = (k) => toneSample(k) + `
vec3 sl${k}N(vec2 uv,vec2 gx,vec2 gy){ vec3 n=pkDecN(textureGrad(pk${k}_n,uv,gx,gy)); n.xy*=pk${k}N; return n; }
`;

export const layerKeys = (layer) => [...(layer.keys || []), ...(layer.lite || []), ...(layer.tone || [])];

function head(layer) {
  const keys = layer.keys || [], lite = layer.lite || [], tone = layer.tone || [], all = layerKeys(layer);
  return all.map((k) => '#define PK_REAL_' + k + '\n').join('') + realDecl(all) + keys.map(realSample).join('') + lite.map(liteSample).join('') + tone.map(toneSample).join('') + SL_COMMON + (layer.decl || '');
}

// The shader text of a layer (exported for the tests). Throws when the library's shader changed shape.
export function patchLayer(shader, layer) {
  const fs = shader.fragmentShader, vs = shader.vertexShader;
  for (const a of [A_COLOUR, A_ROUGH, A_NORMAL]) if (!fs.includes(a) || !MAIN_RE.test(fs)) throw new Error('scan_layer: no ' + a + ' in the fragment shader of ' + layer.tag);
  if (!vs.includes(A_UV)) throw new Error('scan_layer: no ' + A_UV + ' in the vertex shader of ' + layer.tag);
  if (layer.light && !fs.includes(A_LIGHT)) throw new Error('scan_layer: no ' + A_LIGHT + ' in the fragment shader of ' + layer.tag);
  let body = layer.light ? fs.replace(A_LIGHT, A_LIGHT + '\n' + layer.light) : fs;
  for (const [from, to] of layer.swap || []) {
    if (!body.includes(from)) throw new Error('scan_layer: ' + layer.tag + ' cannot find its swap text');
    body = body.replace(from, to);
  }
  shader.vertexShader = vs.replace('#include <common>', '#include <common>\nvarying vec2 slUV;').replace(A_UV, A_UV + '\nslUV=uv;');
  // the layer's declarations go last before main(): every varying and uniform of the other hooks is declared by then
  shader.fragmentShader = body.replace(MAIN_RE, (m) => head(layer) + '\n' + m)
    .replace(A_COLOUR, 'slFrame();\n' + (layer.colour || '') + '\n' + A_COLOUR)
    .replace(A_ROUGH, (layer.rough || '') + '\n' + A_ROUGH)
    .replace(A_NORMAL, 'if(slNK>0.) normal=slBump(normal,slTN,slTMx,slTMy,slNK);\n' + (layer.normal || '') + '\n' + A_NORMAL);
}

// An independent copy of a library material that shares its hook chain (a tinted copy stays tinted).
export function scanCopy(template) {
  const m = template.clone();
  m.onBeforeCompile = template.onBeforeCompile;
  m.customProgramCacheKey = template.customProgramCacheKey;
  m.userData = { ...template.userData };
  return m;
}

// Lays `layer` over `mat` in place (pass a scanCopy of anything shared). Once per material.
export function scanLayer(mat, layer) {
  if (mat.userData?.scanLayer) return mat;
  const base = mat.onBeforeCompile, baseKey = mat.customProgramCacheKey;
  if (typeof base !== 'function') return mat; // no hook chain to follow (a bare or stand-in material): it keeps its look
  mat.userData.scanLayer = layer.tag;
  mat.onBeforeCompile = function (shader, renderer) {
    base.call(this, shader, renderer);
    bindSurfaces(shader, layerKeys(layer));
    patchLayer(shader, layer);
  };
  mat.customProgramCacheKey = function () { return (baseKey ? baseKey.call(this) : '') + '|scan-' + layer.tag; };
  return mat;
}

// Whether a library can be layered at all: a stand-in library (tests build maps with one) has no shader hooks,
// and the map then builds with the library exactly as it was handed in.
export const layerable = (library) => typeof library?.wall?.onBeforeCompile === 'function';
