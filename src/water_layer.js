// Open water of Container Port and Iron Bridge: a layer (src/scan_layer.js) over a copy of the library's water.
// The library gives ripples, the shoreline collar and the sky's reflection; this adds what makes it read as a
// body of water and not a plane:
//   swell     a few travelling wave trains with metre-scale lengths, bent by a slow drift so no crest runs straight;
//             each fades once it is finer than the pixel, so the far water does not shimmer
//   body      depth colour: silty and pale over the shallows by the banks and quays, dark in the channel, with
//             wind lanes (slicks that stay smooth beside ruffled water)
//   mirror    the structures over the water (deck, trusses, piers, hulls, quay walls: boxes from the map's config)
//             found by reflecting the eye ray off the rippled surface: where one is hit the sky's reflection is
//             replaced by the structure's own colour, so the reflection breaks up with the waves
// No texture is read. `lite` (tablet, low) keeps two wave trains and three boxes.
// cfg: { waves: [[dirX, dirZ, length m, height m, speed m/s]], drift, deep, shallow, shoal (GLSL float expression of
//        the distance to land in metres, from `p` = world xz), shoalFade, lanes: [scale, strength], scatter,
//        boxes: [{ min, max, col, k, lattice }], mirror }
import { scanCopy, scanLayer } from './scan_layer.js';

const f = (v) => { const t = String(+(+v).toFixed(5)); return /[.e]/.test(t) ? t : t + '.0'; }; // always a GLSL float
const v3 = (a) => `vec3(${a.map(f).join(',')})`;
const TAU = Math.PI * 2;

const wave = ([dx, dz, len, h, c]) => {
  const n = Math.hypot(dx, dz), k = TAU / len;
  return `{ float ph=dot(q,vec2(${f(dx / n)},${f(dz / n)}))*${f(k)}-wTime*${f(c * k)}; float fd=1.-smoothstep(${f(len * 45)},${f(len * 140)},d);
    g+=vec2(${f(dx / n)},${f(dz / n)})*(${f(h * 0.5 * k)}*fd)*(cos(ph)+.35*cos(2.*ph+.6)); hgt+=${f(h * 0.5)}*fd*sin(ph); }`;
};

const box = ({ min, max, col, k = 1, lattice = 0 }) => `{ vec3 t0=(${v3(min)}-o)*inv, t1=(${v3(max)}-o)*inv, ta=min(t0,t1), tb=max(t0,t1);
    float tn=max(max(ta.x,ta.y),ta.z), tf=min(min(tb.x,tb.y),tb.z);
    if(tf>max(tn,0.)&&tn<best){ float kk=${f(k)};
      ${lattice ? `vec3 h=o+rd*max(tn,0.); float u=h.x+h.z, w=h.y; kk*=max(step(abs(fract((u+w)/${f(lattice)})-.5),.1),max(step(abs(fract((u-w)/${f(lattice)})-.5),.1),step(abs(fract(w/${f(lattice * 1.9)}+.5)-.5),.06)));` : ''}
      if(kk>0.){ best=tn; occ=kk; oc=${v3(col)}; } } }`;

export function waterLayer(cfg, { lite = false, tag = 'water' } = {}) {
  const waves = lite ? cfg.waves.slice(0, 2) : cfg.waves, boxes = lite ? cfg.boxes.slice(0, 3) : cfg.boxes;
  return {
    tag: tag + (lite ? '-lite' : ''),
    decl: `
vec2 slWG=vec2(0.); float slWH=0., slWLane=0.;
void slSwell(vec2 p,float d){ vec2 g=vec2(0.); float hgt=0.;
  vec2 q=p+${f(cfg.drift)}*vec2(slNoise(p*.021+wTime*.004),slNoise(p*.021+17.3-wTime*.003));
  ${waves.map(wave).join('\n  ')}
  slWG=g; slWH=hgt; }
void slMirror(vec3 o,vec3 rd,out float occ,out vec3 oc){ occ=0.; oc=vec3(0.); float best=1e6;
  vec3 inv=1./(rd+vec3(1e-5));
  ${boxes.map(box).join('\n  ')} }`,
    colour: `{ vec2 p=vWPosAO.xz; float d=length(vViewPosition);
  slSwell(p,d);
  float lane=slNoise(p*${f(cfg.lanes[0])}+vec2(wTime*.006,0.))*slNoise(p*${f(cfg.lanes[0] * 0.37)}+5.1);
  slWLane=smoothstep(.18,.42,lane);
  float land=max(0.,${cfg.shoal});
  float sh=exp(-land*${f(1 / cfg.shoalFade)});
  vec3 body=mix(${v3(cfg.deep)},${v3(cfg.shallow)},sh);
  body*=1.+${f(cfg.scatter)}*slWH*(1.-smoothstep(30.,160.,d));
  diffuseColor.rgb=mix(body,diffuseColor.rgb,wShore); }`,
    rough: `roughnessFactor=clamp(roughnessFactor+${f(cfg.lanes[1])}*(slWLane-.5)*(1.-wShore),.02,1.);`,
    normal: `normal=normalize(normal+(viewMatrix*vec4(-slWG.x,0.,-slWG.y,0.)).xyz*(1.-.6*wShore));`,
    light: `{ vec3 wn=normalize(vec3(-slWG.x*1.6,1.,-slWG.y*1.6)); vec3 vd=normalize(vWPosAO-cameraPosition);
  vec3 rd=reflect(vd,wn); rd.y=abs(rd.y)+.015; rd=normalize(rd);
  float occ; vec3 oc; slMirror(vWPosAO,rd,occ,oc);
  occ*=1.-.8*wShore;
  float fres=.03+.97*pow(1.-clamp(dot(-vd,wn),0.,1.),5.);
  material.specularColor*=1.-occ; material.specularF90*=1.-occ;
  totalEmissiveRadiance+=oc*(occ*fres*${f(cfg.mirror)}); }`,
  };
}

// The map's own water: a layered copy of the library's (the library's own water, and every other map, untouched).
// src/water.js finds it by userData.waterSurface.
export function waterMaterial(base, cfg, opts) {
  const m = scanLayer(scanCopy(base.water), waterLayer(cfg, opts));
  if (m.userData) m.userData.waterSurface = true;
  return m;
}
