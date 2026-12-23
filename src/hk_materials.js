// Central's material library: the base library's photo sets under world-space street fields
// (src/hk_surface.js), in the shape Harbour Pier's library has (src/pier_materials.js): an object that
// inherits the base library and replaces the families this map dresses. Shared mechanisms, not copies:
// the noise / micro-normal field and the sun-shaft march are Pier's, wetness reads the weather's own
// uniforms and rain-cover map, the planar reflection is fed by src/hk_mirror.js.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { hookMaterial } from './gi_shader.js';
import { field } from './pier_surface.js';
import { airU, scattering } from './pier_air.js';
import { WX_UNIFORMS, setWetClass } from './weather_surface.js';
import * as surface from './hk_surface.js';
import { CAR_FAMILY, carShader } from './hk_car_paint.js';
import { centralSky } from './hk_sky.js';
import { spillU, SPILL_XF } from './hk_spill.js';
import { wetGround } from './wet_ground.js';
import { wetFieldU, wetFieldTexture } from './hk_wet_field.js';
import { wetSurfaceHook } from './wet_surfaces.js';
import { wearField } from './surface_weathering.js';
import { paintDamageGLSL } from './paint_damage.js';
import { HK_PRINCES, HK_HALL } from './hk_config.js';
import { leafScanUniforms, LEAF_SCAN_VS, LEAF_SCAN_DECL, LEAF_SCAN_NORMAL } from './hk_leaf_scan.js';

export const centralUniforms = {
  hkTime: WX_UNIFORMS.wxTime, hkDetail: { value: 1 }, hkGrain: { value: 1 }, hkMirrorFx: { value: new THREE.Vector3(1, 0, 0) },
  hkMirrorOn: { value: 0 }, hkMirror: { value: null }, hkActors: { value: null }, hkMirrorM: { value: new THREE.Matrix4() },
};
const GROUND = { road: 1, marking: 1, boxMark: 1, paving: 1, kerb: 1, rail: 1, bed: 1, pool: 1 };
const EDGED = { marking: 1, boxMark: 1 }; // painted strips carry their across-coordinate (src/hk_geo.js)
const MAIN = 'void main() {';

// Sun shafts in the haze (Pier's march through the sun's shadow map), added after the fog.
// Central's air is humid all round: the lit haze shows across the sun as well as towards it (Pier's is a
// narrow forward lobe), so shafts between the towers read from the side streets too.
export const centralAir = scattering.replace(' || phase<.006', '').replace('air*(pierMist/pierSteps)', '2.*(.2+.8*air/pierSteps)*pierMist') // a veil everywhere, shafts on top
  .replace('min(dist,45.)', 'min(dist,170.)').replace('*.105)', '*.02)').replace('L*.016', 'L*L*.000025')
  // two temperatures: warm only in the cone towards the sun, thin cool air elsewhere
  .replace('vec3(.51,.34,.21)*phase', '(vec3(.035,.05,.075)+vec3(.5,.33,.2)*phase)'); // street scale: deeper, taller air
// Central only (hkShaft 1; School compiles the same text and keeps it at 0): the sunlit part of the wet air also
// shows from the side and at close range, so the light between towers and under the footbridge stands in the
// street as shafts with the shadows of the blocks cut out of them.
export const shaftU = { hkShaft: { value: 0 } };
const hkAirGLSL = `
vec3 hkAir(vec3 dir,float dist){
  float fw=dot(dir,pierSun), fpos=max(0.,fw);
  float dStart=max(0.,dist-18.);
  float depth=1.-exp(-dStart*dStart*.000085-dStart*.0028);
  float avgY=cameraPosition.y+dir.y*min(dist,160.)*.5;
  float hFade=exp(-max(0.,avgY-8.)*.010);
  vec3 haze=mix(vec3(.085,.125,.185),vec3(.44,.30,.17),pow(fpos,2.5))*depth*hFade*pierMist*.42;
  if(fw<-.10||pierMist<.015) return haze;
  float phase=.22*smoothstep(-.10,.55,fw)+.85*pow(fpos,7.);
  float L=min(dist,68.);
  vec3 uv=(pierToShadow*vec4(cameraPosition,1.)).xyz, span=(pierToShadow*vec4(dir*L,0.)).xyz;
  float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float air=0., amp=.85*(1.-smoothstep(22.,52.,dist));
  for(int i=0;i<8;i++){
    if(float(i)>=pierSteps)break;
    float u=(float(i)+.5+amp*(jitter-.5))/pierSteps, t=u*u;
    vec3 p=uv+span*t;
    float vis=step(p.z-.0003,pierSunDepth(clamp(p.xy,0.,1.)));
    float h=cameraPosition.y+dir.y*L*t;
    float fg=smoothstep(5.,16.,t*L);
    float dust=exp(-max(0.,h-1.2)*.065)*(1.+.35*pierDust*exp(-t*L*.15));
    air+=vis*fg*dust*u*exp(-t*L*.016);
  }
  return haze+vec3(.64,.43,.24)*phase*air*(2.*L/pierSteps)*.0070*pierMist;
}`;
export const centralShafts = centralAir.replace('uniform float pierMist', 'uniform float hkShaft,pierMist')
  .replace('vec3 saltAir(vec3 dir,float dist) {', hkAirGLSL + '\nvec3 saltAir(vec3 dir,float dist) {\n  if(hkShaft>.5) return hkAir(dir,dist);');
export function airHook(s) {
  if (!s.fragmentShader.includes('vWPosAO') || s.fragmentShader.includes('saltAir')) return;
  Object.assign(s.uniforms, airU, shaftU);
  s.fragmentShader = s.fragmentShader.replace(MAIN, centralShafts + '\n' + MAIN)
    .replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb+=saltAir(normalize(vWPosAO-cameraPosition),length(vViewPosition));');
}

// Ground in shade under open sky takes the sky's blue from above, under a roof the warm light of the arcade
// lamps; lit shop windows throw their pools onto it (src/hk_spill.js).
const FILL = `
{
  float hkSunE=dot(reflectedLight.directDiffuse,vec3(.33))/max(dot(diffuseColor.rgb,vec3(.33)),.01);
  float hkShd=1.-smoothstep(.04,.4,hkSunE), hkSkyUp=smoothstep(-.3,-.05,vWPosAO.y-hkCovR), hkDay=1.-clamp(wxFillCol.r*4.,0.,1.);
  vec4 hkPool4=texture2D(hkSpill,(vWPosAO.xz-vec2(${SPILL_XF[0].toFixed(2)},${SPILL_XF[1].toFixed(2)}))*vec2(${SPILL_XF[2].toFixed(6)},${SPILL_XF[3].toFixed(6)})); vec3 hkPool=hkPool4.rgb;
  if(hkPool4.a>.005) outgoingLight*=1.-.46*hkPool4.a*(.65+.35*pn(vWPosAO.xz*4.5)); // contact AO & capillary silt at bases/doors
  outgoingLight+=diffuseColor.rgb*(hkShd*hkDay*mix(vec3(.078,.052,.026),vec3(.042,.078,.145),hkSkyUp)+hkPool*(.25+.75*hkShd)*(.8+.5*(1.-hkDay)));
}`;
const MIRROR = FILL + `
if(hkMirrorOn>.5){
  float hkRefl=hkMir, wr=roughnessFactor;
  if(hkMirrorFx.y<=.5) hkRefl*=1.-smoothstep(.14,.34,wr);
  if(hkRefl>.005){
    vec4 sc=hkMirrorM*vec4(vWPosAO.x,.06-vWPosAO.y,vWPosAO.z,1.); // a surface above the mirror's plane (kerb paving, a raised pool) looks up the same ray from lower down
    vec3 nW=normalize(inverseTransformDirection(normal,viewMatrix));
    vec3 axis=normalize(vWPosAO-cameraPosition);
    vec2 bend=vec2(dot(nW,(vec4(1.,0.,0.,0.)*viewMatrix).xyz),dot(nW.xz,axis.xz));
    vec4 bounce=vec4(0.);
    if(hkMirrorFx.y>.5){
      float lod=.55+wr*8.5;
      vec2 uv0=sc.xy/sc.w+bend*vec2(.014,.014+.30*wr);
      float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      for(int i=0;i<3;i++){
        if(float(i)>=hkMirrorFx.x)break;
        float t=(float(i)+ign)/hkMirrorFx.x-.5;
        bounce+=textureLod(hkMirror,clamp(uv0+vec2(0.,t*wr*.11),.001,.999),lod);
      }
      bounce/=hkMirrorFx.x;
    }else{
      vec2 uv0=clamp(sc.xy/sc.w+bend*vec2(.014,.014+.14*wr),.001,.999);
      bounce=texture2D(hkMirror,uv0);
    }
    float fres=.025+.975*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.);
    outgoingLight=mix(outgoingLight,outgoingLight-reflectedLight.indirectSpecular+bounce.rgb*fres,hkRefl);
  }
  vec4 hkAp=hkMirrorM*vec4(vWPosAO,1.);
  vec4 hkAct=texture2D(hkActors,hkAp.xy/hkAp.w);
  outgoingLight=mix(outgoingLight,hkAct.rgb,hkAct.a*(.22+.5*max(hkFilm,hkPud)));
}
#include <opaque_fragment>`;

// Prince's Building indoors: the ground-floor lobby (hall and its two door passages) and the first-floor walkway
// gallery under the podium. No sun reaches either and the probes hold next to nothing there, so their stone,
// plaster and paint were black. The ceilings' downlights (a 2.4 m grid, the one the soffits use) light them here:
// pools on the floor under each fitting, an even wash on walls and columns, and in the lobby the fittings
// themselves as lit discs in the ceiling (the gallery's soffit draws its own, src/hk_cladding.js). A world-space
// test, no texture; everywhere else the cost is the two box tests.
const fx = (v) => v.toFixed(2);
const inBox = (r, y0, y1) => `(hkHw.y>${fx(y0)}&&hkHw.y<${fx(y1)}&&hkHw.x>${fx(r[0])}&&hkHw.x<${fx(r[2])}&&hkHw.z>${fx(r[1])}&&hkHw.z<${fx(r[3])})`;
export const hallLight = (alive) => `
{ vec3 hkHw=vWPosAO; bool hkHlob=${inBox(HK_PRINCES.tower, -1, HK_PRINCES.lobbyH + 0.2)}, hkHgal=${inBox(HK_PRINCES.podium, HK_PRINCES.slab[1] - 0.1, HK_PRINCES.l1Top + 0.1)};
  if(hkHlob||hkHgal){
    vec3 hkHn=normalize(inverseTransformDirection(normal,viewMatrix));
    vec2 hkHg=abs(fract(hkHw.xz/${fx(HK_HALL.grid)})-.5)*${fx(HK_HALL.grid)}; float hkHd=dot(hkHg,hkHg);
    float hkHup=max(hkHn.y,0.), hkHdn=max(-hkHn.y,0.), hkHside=1.-abs(hkHn.y), hkHtop=hkHlob?${fx(HK_PRINCES.lobbyH)}:${fx(HK_PRINCES.l1Top)};
    float hkHe=hkHup*(${fx(HK_HALL.floor)}+${fx(HK_HALL.pool)}*exp(-hkHd*1.2))+hkHside*(${fx(HK_HALL.wall)}+.10*smoothstep(hkHtop,hkHtop-3.6,hkHw.y))+hkHdn*${fx(HK_HALL.ceiling)};
    // the gallery is open to the street along its parapet: daylight carries the edge, the lamps the depth of it
    if(hkHgal) hkHe*=${fx(HK_HALL.gallery)};
    float hkHa=${alive ? 'hkLampAlive(hkHw)' : '1.'};
    vec3 hkHc=vec3(${HK_HALL.colour.map(fx).join(',')});
    outgoingLight+=diffuseColor.rgb*hkHc*hkHe*hkHa;
    if(hkHlob) outgoingLight+=hkHc*hkHdn*hkHa*${fx(HK_HALL.fitting)}*(1.-smoothstep(.075,.10,sqrt(hkHd)))*step(${fx(HK_PRINCES.lobbyH - 0.3)},hkHw.y);
  } }`;

function compile(family) {
  const ground = !!GROUND[family], edged = !!EDGED[family];
  return (s) => {
    if (!s.fragmentShader.includes('wxCover')) return; // the weather hook declares the cover map and wetness
    Object.assign(s.uniforms, centralUniforms, spillU, wetFieldU, surface.HK_DEAD_U);
    if (CAR_FAMILY[family]) s.uniforms.hkPlate = centralSky.plate;
    if (family === 'leafCard') { Object.assign(s.uniforms, leafScanUniforms()); s.vertexShader = s.vertexShader.replace('#include <common>', LEAF_SCAN_VS[0]).replace('#include <begin_vertex>', LEAF_SCAN_VS[1]); }
    if (edged) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aEdge; varying vec2 vEdge;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge=aEdge;');
    let fs = s.fragmentShader.replace(MAIN, field + (ground ? wetGround : '') + (family === 'hoard' || family === 'carCoat' ? paintDamageGLSL : '') + 'uniform float hkTime; uniform sampler2D hkSpill;\n' + (edged ? 'varying vec2 vEdge;\n' : '') + (family === 'leafCard' ? LEAF_SCAN_DECL : '') + surface.common + (ground ? surface.groundCommon : '') + '\n' + MAIN)
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat hkHeight=0.,hkFilm=0.,hkPud=0.,hkMir=0.,hkDry=0.,hkWetRough=.4,hkCovR=0.;vec3 hkBand=vec3(0.);vec2 hkSlope=vec2(0.);vec4 hkLn=vec4(.5,.5,1.,1.);\n' + (surface[family] || '') + (ground ? '\nif(hkMirrorFx.z>.5&&hkPud>.2&&hkDetail>.5){vec2 hkRg=hkPud*hkRipple(vWPosAO.xz);hkSlope+=vec2(dot(hkRg,dFdx(vWPosAO.xz)),dot(hkRg,dFdy(vWPosAO.xz)));}' : ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(mix(normal,nonPerturbedNormal,max(hkPud,.45*hkFilm)));\nnormal=microNormal(-vViewPosition,normal,hkSlope+vec2(dFdx(hkHeight),dFdy(hkHeight)));');
    if (family === 'leafCard') fs = fs.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);nonPerturbedNormal=normal;' + LEAF_SCAN_NORMAL); // the crown's normal on both faces, each scanned leaf tilting it
    if (family === 'leaf' || family === 'leafCard' || family === 'hoard') fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=hkWetRough;');
    if (family === 'clad') fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=.24+.3*roughnessFactor;');
    if (ground) {
      fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nfloat hkBaseR=' + (family === 'pool' ? 'hkWetRough' : 'mix(.86,hkWetRough,step(.05,wxWet))') + ';roughnessFactor=mix(wetRough(hkBand*(1.-hkDry),mix(hkBaseR,.88,hkDry)),.05+.06*wxRain,hkPud);')
        .replace('#include <opaque_fragment>', MIRROR);
    } else if (family === 'mineral' || family === 'granite' || family === 'clad' || family === 'hoard') {
      fs = fs.replace('#include <opaque_fragment>', '\noutgoingLight+=diffuseColor.rgb*vec3(.22,.15,.085)*exp(-max(vWPosAO.y,0.)*.28)*(1.-abs(wxWN.y))*(1.-clamp(wxFillCol.r*4.,0.,1.));\n' + (family === 'hoard' ? '' : hallLight(true)) + '\n#include <opaque_fragment>');
    }
    s.fragmentShader = CAR_FAMILY[family] ? carShader(family, s, fs) : fs;
    if (!ground && !CAR_FAMILY[family] && family !== 'leafCard' && family !== 'leaf' && family !== 'grass') {
      wetSurfaceHook(s, { open: '0.' });
    }
    airHook(s);
  };
}

function dressed(src, family, o = {}) {
  const given = {};
  for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'roughness', 'metalness', 'color']) if (src[k] != null) given[k] = src[k];
  const m = new THREE.MeshStandardMaterial({ ...given, ...o });
  withAO(m, 'hk-' + family, compile(family));
  if (family === 'grass' || family === 'leaf' || family === 'leafCard' || family === 'bark') setWetClass(m, 0.5, 0); // damp, never a standing film
  if (GROUND[family] || CAR_FAMILY[family]) setWetClass(m, 0, 0); // these families shade their own water from the same weather uniforms
  hookMaterial(m);
  m.name = 'Central ' + family;
  return m;
}

// A base material with only the sun shafts added (its own colour, maps and hooks are kept).
const airedCache = new WeakMap();
export function aired(src, aged = 0.55) {
  if (!src || !src.isMeshStandardMaterial || !src.onBeforeCompile || !src.userData.aoHooked) return src;
  if (airedCache.has(src)) return airedCache.get(src);
  hookMaterial(src);
  const m = src.clone();
  m.onBeforeCompile = function (s, r) {
    src.onBeforeCompile.call(src, s, r);
    const needPh = !s.fragmentShader.includes('float ph(');
    if (!s.fragmentShader.includes('vec4 paintDamage(')) {
      s.uniforms.hkAged = { value: aged };
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\n' + (needPh ? wearField : '') + 'uniform float hkAged;\n' + paintDamageGLSL)
        .replace('#include <lights_physical_fragment>', `{
          vec2 hkSt=vec2(vWPosAO.x+vWPosAO.z,vWPosAO.y);
          float hkAa=max(length(fwidth(hkSt)),.001);
          if(hkAa<.035){
            float hkUp=1.-abs(wxWN.y);
            vec4 hkDmg=paintDamage(hkSt,hkAged*(.45+.55*hkUp),hkAa);
            float hkFlk=hkAa<.025?pn(hkSt*73.):.5;
            diffuseColor.rgb=paintWorn(diffuseColor.rgb,hkDmg,hkFlk);
            roughnessFactor=paintRough(roughnessFactor,hkDmg);
          }
        }\n#include <lights_physical_fragment>`);
    } else if (needPh) {
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + wearField);
    }
    if (s.fragmentShader.includes('inverseTransformDirection')) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', hallLight(false) + '\n#include <opaque_fragment>');
    wetSurfaceHook(s, { open: '0.' });
    airHook(s);
  };
  m.customProgramCacheKey = () => src.customProgramCacheKey() + '|hk-air2';
  m.userData.aoHooked = true; m.userData.giHooked = true;
  if (src.userData.wxK) m.userData.wxK = src.userData.wxK;
  airedCache.set(src, m);
  return m;
}

const libraries = new WeakMap();
export function centralMaterials(base) {
  if (libraries.has(base)) return libraries.get(base);
  wetFieldTexture();
  const paints = new Map();
  const paintOf = (family) => (r, g, b) => {
    const key = family + r + ',' + g + ',' + b;
    if (!paints.has(key)) paints.set(key, dressed({ roughness: 0.62, metalness: 0 }, family, { color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace) }));
    return paints.get(key);
  };
  const roadPaint = paintOf('marking');
  const plain = (family, r, g, b, rough) => {
    const key = family + r + ',' + g + ',' + b;
    if (!paints.has(key)) paints.set(key, dressed({ roughness: rough, metalness: 0 }, family, { color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace) }));
    return paints.get(key);
  };
  const library = Object.assign(Object.create(base), {
    hkCentral: true, airHook,
    asphalt: dressed(base.asphalt, 'road'), floor: dressed(base.floor, 'paving'),
    stone: dressed(base.stone, 'granite'), wall: dressed(base.wall, 'mineral'), marble: dressed(base.marble, 'granite'),
    cladStone: dressed(base.wall, 'clad', { color: new THREE.Color(0.66, 0.67, 0.68) }),
    carCoat: dressed({ roughness: 0.3, metalness: 0 }, 'carCoat', { vertexColors: true, side: THREE.DoubleSide }),
    carPane: dressed({ roughness: 0.04, metalness: 0 }, 'carPane', { vertexColors: true, side: THREE.DoubleSide, transparent: true }),
    hkCarGlass: withAO(new THREE.MeshStandardMaterial({ color: 0x0b1114, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.4, side: THREE.DoubleSide, envMapIntensity: 2.2 }), 'simple-hk', airHook),
    cardMat: (r, g, b, extra) => { const m = plain('leafCard', r + (extra ? 0.001 : 0), g, b, 0.6); m.side = THREE.DoubleSide; m.userData.hkExtra = !!extra; return m; },
    hoardPaint: (r, g, b) => plain('hoard', r, g, b, 0.62),
    poolWater: dressed({ roughness: 0.05, metalness: 0 }, 'pool', { color: new THREE.Color(0.02, 0.035, 0.04) }),
    grassMat: (r, g, b) => plain('grass', r, g, b, 0.95), leafMat: (r, g, b) => plain('leaf', r, g, b, 0.85), barkMat: (r, g, b) => plain('bark', r, g, b, 0.95),
    kerbStone: dressed(base.stone, 'kerb'), trackBed: dressed(base.wall, 'bed', { color: new THREE.Color(0.5, 0.5, 0.49) }),
    railHead: dressed({ roughness: 0.3, metalness: 0.85 }, 'rail', { color: new THREE.Color(0.42, 0.43, 0.44) }),
    roadPaint, roadBoxPaint: paintOf('boxMark'),
    paint: (r, g, b, o) => aired(base.paint(r, g, b, o), 0.58),
    steel: aired(base.steel, 0.42), rail: aired(base.rail, 0.42),
    carGlass: withAO(new THREE.MeshStandardMaterial({ color: 0x7f8f95, roughness: 0.06, metalness: 1 }), 'simple-hk', airHook),
  });
  if (base.plaster) library.plaster = dressed(base.plaster, 'mineral');
  library.poolWater.userData.waterSurface = true;
  library.poolWater.userData.waterDepth = (z, y) => y > 1 ? 0.03 : y; // raised stone slab or plaza floor
  libraries.set(base, library);
  return library;
}
