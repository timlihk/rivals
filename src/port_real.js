// Container Port scan layers (src/scan_layer.js) and the port's own copy of the material library.
//   box    containers, cargo blocks and the shed cladding: the scanned container side pressed onto the sheet's
//          own flutes (dents, creases, paint wear) and scanned rust where each box's paint has let go, in place
//          of the library photo's streaks, which repeat on every 2 m of every box
//   plate  painted steel (cranes, hulls, frames, rails): scuffed welded plate and the same rust
//   yard / lane / wall   the scan takes the place of the library photo under the material's own joints, wheel
//          tracks, patches, grime and tide band
import { scanCopy, scanLayer, layerable } from './scan_layer.js';
import { PORT_BOX, PHOTO_MEAN, PORT_PAINT, PORT_WATER } from './port_real_config.js';
import { waterMaterial } from './water_layer.js';
import { laneMaterial, liteTier } from './props_port.js';
import { yardWear, hullWear, withWear } from './port_wear.js';

const f = (v) => { const t = String(+(+v).toFixed(5)); return /[.e]/.test(t) ? t : t + '.0'; }; // always a GLSL float
const v3 = (a) => `vec3(${a.map(f).join(',')})`;
const RUST_LINE = 'diffuseColor.rgb = mix(diffuseColor.rgb, sampledDiffuseColor.rgb, rustK);';

// Rust where paint has let go: the scan decides the shape of every bloom (its paint is pale, its rust is not),
// `gather` where they collect. m: the face's coordinates in metres.
export const rustGlsl = (key, gate = [0.3, 0.75]) => `
float slRustOn(vec2 m,float gather,float k,inout vec3 col){
  if(k<=0.||gather<=.01) return 0.;
  float T=pk${key}T; vec3 rc=sl${key}C(m*T+floor(m.y*T*.5)*.43,dFdx(m)*T,dFdy(m)*T);
  float bare=(1.-smoothstep(.55,1.9,rc.b/max(pk${key}_m.b,1e-4)))*smoothstep(${f(gate[0])},${f(gate[1])},gather);
  bare=clamp(bare+.5*smoothstep(.8,1.,gather),0.,1.)*k;
  col=mix(col,rc,bare);
  return bare; }
`;
// The library photo carries its chips and drips as near-black texels (blocky on the small tablet textures); a
// ratio cannot undo black, so there the paint's own colour (material colour x vertex tint) is used instead.
const PAINT_GLSL = `
vec3 slPaint(){ vec3 c=diffuse;
#ifdef USE_COLOR
  c*=vColor.rgb;
#endif
  return c; }
float slDark(vec3 t){ return 1.-smoothstep(.04,.16,dot(t,vec3(.3333))); }
`;
// Where rust gathers on a face: in patches a metre or two across, along the foot of each tier, under edges.
const GATHER = (share, tier) => `clamp(${share}*(.2+1.5*slNoise(m*.37+3.1)*slNoise(m*1.9+7.7))+.45*(1.-smoothstep(.03,.4,${tier}))*slNoise(m*vec2(2.3,.4)+1.3),0.,1.)`;
// plate rusts in fewer, larger blooms than thin box sheet
const PLATE_GATE = [0.5, 0.9];
// The library photo's bare-metal chips draw black where there is little to reflect (tablet has no local
// reflections): under a scan the sheet is paint and rust, so the chips go (slOn: the scan's fade-in).
const ROUGH_RUST = 'roughnessFactor=mix(roughnessFactor,.92,slBare); metalnessFactor*=(1.-slBare)*(1.-.92*slOn);';

export function boxLayer({ rust = 'ptrust', box = 'ptbox', share = 'vRust', tag = 'box', lite = false } = {}) {
  const span = PORT_BOX.flutes * PORT_BOX.pitch;
  return {
    tag: tag + (lite ? '-lite' : ''), lite: lite ? [] : [box], tone: lite ? [box, rust] : [rust],
    swap: [[RUST_LINE, RUST_LINE.replace('rustK)', `rustK*(1.-pk${box}_on))`)]],
    decl: 'float slBare=0.,slOn=0.;' + PAINT_GLSL + rustGlsl(rust),
    colour: `{ float k=pk${box}_on; if(k>0.){
  vec2 q=slUV, s=vec2(${f(1 / span)},pk${box}T); float strip=floor(q.x*s.x);
  vec2 uv=vec2(q.x*s.x-${f(PORT_BOX.phase / PORT_BOX.flutes)},q.y*s.y+strip*.37), gx=dFdx(q)*s, gy=dFdy(q)*s;
  vec3 sc=sl${box}C(uv,gx,gy);
  // the paint, its drift and its grime without the photo, then the scanned sheet
  vec3 base=diffuseColor.rgb/max(sampledDiffuseColor.rgb,vec3(.05))*${v3(PHOTO_MEAN.corr)};
  base=mix(base,slPaint()*${v3(PHOTO_MEAN.corr)},slDark(sampledDiffuseColor.rgb));
  diffuseColor.rgb=mix(diffuseColor.rgb,base*clamp(sc,.45,1.6),k);
  // the sheet is modelled and the photo shades its flutes: only the scan's dents and creases reach the light
  slOn=k;
  ${lite ? '' : `vec3 tn=sl${box}N(uv,gx,gy); slRelief(vec3(tn.x*.35,tn.y,tn.z),q,dFdx(q),dFdy(q),k);`}
  vec2 m=vec2(q.x,vWPosAO.y); float tier=mod(vWPosAO.y+.02,${f(PORT_BOX.tier)});
  slBare=slRustOn(m,${GATHER(share, 'tier')},k,diffuseColor.rgb); } }`,
    rough: ROUGH_RUST,
  };
}

// flat: how far the library photo gives way to the plain paint colour (a ship's side)
export function plateLayer({ rust = 'ptrust', plate = 'ptplate', share = 'vRust', tag = 'plate', wear = 0.55, flat = 0, lite = false } = {}) {
  return {
    tag: tag + (lite ? '-lite' : ''), lite: lite ? [] : [plate], tone: lite ? [plate, rust] : [rust],
    swap: [[RUST_LINE, RUST_LINE.replace('rustK)', `rustK*(1.-pk${plate}_on))`)]],
    decl: 'float slBare=0.,slGloss=0.,slOn=0.;' + PAINT_GLSL + rustGlsl(rust, PLATE_GATE),
    colour: `{ float k=pk${plate}_on; if(k>0.){ float T=pk${plate}T; vec2 m=slM;
  vec3 sc=sl${plate}C(m*T,slMx*T,slMy*T);
  diffuseColor.rgb=mix(diffuseColor.rgb,slPaint()*${v3(PHOTO_MEAN.paint)},k*max(slDark(sampledDiffuseColor.rgb),${f(flat)}));
  diffuseColor.rgb*=mix(vec3(1.),clamp(sc,.4,1.7),k*${f(wear)});
  slGloss=k*(dot(sc,vec3(.3333))-1.);
  slOn=k;
  ${lite ? '' : `slRelief(sl${plate}N(m*T,slMx*T,slMy*T),m,slMx,slMy,k);`}
  slBare=slRustOn(m,${GATHER(share, 'vWPosAO.y')},k,diffuseColor.rgb); } }`,
    rough: 'roughnessFactor=clamp(roughnessFactor-.25*slGloss,.08,1.);' + ROUGH_RUST,
  };
}

// A ground or wall scan in place of the library photo. hex: hex-tiled (floors); gain: brightness over the photo's.
export function photoLayer(key, { tag = key, hex = false, gain = 1, relief = 0.8, rough = 0.8, lite = false } = {}) {
  const base = 'vec3 base=diffuseColor.rgb/max(sampledDiffuseColor.rgb,vec3(.02));';
  // tablet and low: the scan's colour alone, read once a pixel (the library's own relief and roughness stay)
  if (lite) {
    return {
      tag: tag + '-lite', tone: [key],
      colour: `{ float k=pk${key}_on; if(k>0.){ float T=pk${key}T; vec2 m=slM;
  ${base}
  diffuseColor.rgb=mix(diffuseColor.rgb,base*sl${key}C(m*T+floor(m.y*T)*.31,slMx*T,slMy*T)*${f(gain * LITE_GAIN)},k); } }`,
    };
  }
  const at = hex ? `pk${key}Hex(m*T,slMx*T,slMy*T)` : `pk${key}At(m*T+floor(m.y*T)*.31,slMx*T,slMy*T)`;
  return {
    tag, keys: [key],
    decl: 'float slPK=0.,slPR=.8;',
    colour: `{ float k=pk${key}_on; if(k>0.){ float T=pk${key}T; vec2 m=slM;
  pkRS r=${at};
  ${base}
  diffuseColor.rgb=mix(diffuseColor.rgb,base*r.col*(.62+.38*r.ao)*${f(gain * 1.12)},k);
  slPK=k; slPR=r.rough; slRelief(r.nrm,m,slMx,slMy,k*${f(relief)}); } }`,
    rough: `roughnessFactor=mix(roughnessFactor,clamp(roughnessFactor+(slPR-.8)*${f(rough)},.03,1.),slPK);`,
  };
}
const LITE_GAIN = 1.0; // the lite read has no occlusion term to make up for

// The port's library: the shared one with its ground, concrete and bare steel as scan-layered copies. The tablet
// and low tiers keep the plain asphalt lane (src/props_port.js liteTier), so they get their own copy of it.
const libraries = new WeakMap();
export function portMaterials(base) {
  if (!layerable(base)) return Object.assign(Object.create(base), { lane: liteTier() ? base.asphalt : laneMaterial(base) });
  const lite = liteTier(), key = lite ? 'lite' : 'full', made = libraries.get(base) || {};
  if (made[key]) return made[key];
  const steel = (m) => scanLayer(scanCopy(m), plateLayer({ share: '.6', tag: 'plate-solid', lite }));
  // a ship's side: scanned plate in place of the library photo's repeating streaks, with the marks of src/port_wear.js
  const hulls = new Map();
  const hullPaint = (r, g, b) => {
    const k = [r, g, b].join(',');
    if (!hulls.has(k)) hulls.set(k, scanLayer(scanCopy(base.paint(r, g, b)), withWear(plateLayer({ share: '.5', tag: 'plate-hull', wear: 0.7, flat: 0.85 }), hullWear())));
    return hulls.get(k);
  };
  const M = Object.assign(Object.create(base), {
    // the marks of use are desktop work: on tablet and low the yard and the ships keep the cost they had
    floor: scanLayer(scanCopy(base.floor), lite ? photoLayer('ptyard', { hex: true, lite }) : withWear(photoLayer('ptyard', { hex: true }), yardWear())),
    wall: scanLayer(scanCopy(base.wall), photoLayer('ptwall', { lite })),
    steel: steel(base.steel), rail: steel(base.rail), ...(lite ? {} : { hullPaint }),
    water: waterMaterial(base, PORT_WATER, { lite, tag: 'ptwater' }),
    lane: scanLayer(lite ? scanCopy(base.asphalt) : laneMaterial(base), photoLayer('ptlane', { hex: true, relief: 0.45, lite })),
  });
  libraries.set(base, { ...made, [key]: M });
  return M;
}

// Paint of a box or a steel part as the port shows it: leaned toward a dull slate (src/port_real_config.js).
export function weathered(rgb) {
  const { slate, share, gain } = PORT_PAINT;
  return rgb.map((c, i) => (c + (slate[i] - c) * share) * gain);
}
