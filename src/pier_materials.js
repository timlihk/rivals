import { reflectSurface } from './surface_reflection.js';
import * as THREE from 'three';
import { lumber } from './pier_lumber.js';
import { pierWetMap } from './pier_wetmap.js';
import { scatterSurface } from './pier_air.js';
import { pierInk, cargoInk, crateInk } from './pier_ink.js';
import { field, deckPaint, timber, sea } from './pier_surface.js';
import { apron } from './pier_apron.js';
import { enamel, concrete } from './pier_finish.js';
import { stackPaint, stackDecl } from './pier_boxpaint.js';
import { lampField, lampSurface } from './pier_light.js';
import { withAO } from './materials.js';
import { breakableFinish } from './destruct_registry.js';
import { WX_UNIFORMS, setWetClass } from './weather_surface.js';
import { WIND_U } from './weather_wind.js';
import { wetGround, reflectWetGround } from './wet_ground.js';
import { wetSurfaceHook } from './wet_surfaces.js';
import { paintDamageGLSL } from './paint_damage.js';
import { pierTintOf } from './pier_tint.js';
import { PIER_REAL_FAMILY } from './pier_real_config.js';
import { PR_FUNCS } from './pier_real_glsl.js';
import { realDecl, realSample } from './peak_real_glsl.js';
import { bindSurfaces } from './peak_real_state.js';

const bodies = { deck: apron, timber, crate: timber, paint: enamel, corr: enamel, mineral: concrete, sea, stack: stackPaint };
// Scenery classes. full / lite: drawn on the desktop tiers or on the tablet and lower tiers only (src/pier_tiers.js).
// far: beyond the sun's shadow box and too small for the planar mirrors. trim: small parts the mirrors skip.
export const PIER_TAGS = Object.freeze({
  steel: { noMirror: true },
  full: { pierTier: 'full', noMirror: true }, lite: { pierTier: 'lite', noMirror: true, noShadow: true },
  far: { noShadow: true, noMirror: true }, trim: { noMirror: true }, fine: { pierTier: 'full', noMirror: true, noShadow: true },
});
// The scans a family samples (src/pier_real_config.js): defines, the library and the pier's helpers.
function realHead(family) {
  const real = PIER_REAL_FAMILY[family] || [];
  return real.length ? real.map((k) => '#define PK_REAL_' + k + '\n').join('') + realDecl(real) + real.map(realSample).join('') + PR_FUNCS : '';
}
function finish(m, family) {
  withAO(m, 'pier-'+family, s => {
    bindSurfaces(s, PIER_REAL_FAMILY[family] || []);
    const isSea = family === 'sea';
    s.uniforms.pierTime=WX_UNIFORMS.wxTime;
    if (isSea) {
      s.uniforms.wxWind = WIND_U.wxWind;
      s.uniforms.wxSeaWind = WIND_U.wxSeaWind;
      s.uniforms.wxSeaDrift = WIND_U.wxSeaDrift;
    }
    const wood = family === 'timber' || family === 'crate', deck = family === 'deck';
    if(wood) s.uniforms.pierLumber=lumber;
    if(deck) s.uniforms.pierWetMap=pierWetMap();
    const inked = family==='corr'||family==='crate'||family==='stack'||deck;
    if(inked) s.uniforms.pierInk={value:pierInk()};
    const stack = family === 'stack';
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 pierUV;' + (stack ? '\nattribute vec3 color; attribute vec4 crate; varying vec3 stackTone; varying vec4 vBox;' : ''))
      .replace('#include <uv_vertex>', '#include <uv_vertex>\npierUV=uv;' + (stack ? 'stackTone=color;vBox=crate;' : ''));
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + realHead(family) + field + lampField + (deck ? deckPaint + wetGround : '') + (family==='paint'||family==='corr' ? paintDamageGLSL : '') +
      '\nvarying vec2 pierUV; uniform float pierTime;\n'+
      (isSea ? 'uniform vec4 wxWind, wxSeaWind; uniform vec2 wxSeaDrift;\n' : '')+
      (wood ? 'uniform sampler2D pierLumber;\n' : '')+(deck ? 'uniform sampler2D pierWetMap;\n' : '')+(inked ? 'uniform sampler2D pierInk;\n' : '')+(stack ? stackDecl : '')+'#define PIER_SLOT '+(family==='timber' ? '.22' : '1.')+'\n#define PIER_SILVER '+(family==='crate' ? '.45' : '.86')+'\n#define PIER_DECK '+Number(family==='deck')+'\n#define PIER_CORR '+Number(family==='corr'))
      .replace('#include <map_fragment>','#include <color_fragment>\n#include <map_fragment>\nfloat pierHeight=0.,pierRough=roughness,pierWet=0.;vec2 pierSlope=vec2(0.);\n'+bodies[family]+(family==='corr' ? cargoInk : family==='crate' ? crateInk : ''))
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=pierRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif(PIER_CORR==1){vec3 panelN=normalize(cross(dFdx(-vViewPosition),dFdy(-vViewPosition)));normal=normalize(mix(normal,panelN,.62));} normal=microNormal(-vViewPosition,normal,pierSlope+vec2(dFdx(pierHeight),dFdy(pierHeight)));');
    lampSurface(s);
    scatterSurface(s);
    if (family === 'sea') reflectSurface(s,true,'pierWet');
    if (deck) reflectWetGround(s);
    // standing dampness after the shower: everything but the inside of the four huts
    else if (family !== 'sea') wetSurfaceHook(s, { open: 'smoothstep(-.25,.15,min(length(max(abs((vWPosAO.x<0.?vWPosAO.xz:-vWPosAO.xz)-vec2(-24.5,-16.5))-vec2(1.55,1.25),0.)),length(max(abs((vWPosAO.x<0.?vWPosAO.xz:-vWPosAO.xz)-vec2(-22.,17.))-vec2(1.15,1.35),0.)))-.2)' });
  });
  m.name='Pier '+family;
  m.userData.pierCargo = family==='corr';
  // Box sheets are single skins. With the sun 12 degrees up, a skin that only casts from its lee face let light
  // through the box's sunward sheets onto the foot of its own shadow; both faces cast.
  if (family==='corr') m.shadowSide = THREE.DoubleSide;
  return m;
}

const libraries=new WeakMap();
export function pierMaterials(base) {
  if(libraries.has(base)) return libraries.get(base);
  const make=(family,c,roughness,metalness=0)=>finish(new THREE.MeshStandardMaterial({ color:c, roughness, metalness }),family);
  const paintCache=new Map(), tintBases=new Map();
  // Every colour of a finish shares one vertex-coloured base material, so a colour is a vertex colour, not a batch.
  const tintBase=(family,tag)=>{
    const key=family+'/'+tag;
    if(!tintBases.has(key)) {
      const m=make(family,new THREE.Color(1,1,1),.44,.24);
      m.vertexColors=true; m.userData.mirrorTones=true; Object.assign(m.userData,PIER_TAGS[tag]);
      tintBases.set(key,m);
    }
    return tintBases.get(key);
  };
  const colored=(family,r,g,b,tag='')=>{
    const key=[family,r,g,b,tag].join('/');
    if(!paintCache.has(key)) {
      const c=new THREE.Color().setRGB(r,g,b,THREE.SRGBColorSpace);
      c.lerp(new THREE.Color(.10,.11,.11),.23);
      const m=make(family,c,.44,.24); Object.assign(m.userData,PIER_TAGS[tag]);
      paintCache.set(key,m);
      pierTintOf(tintBase(family,tag),m);
    }
    return paintCache.get(key);
  };
  const paint=(r,g,b)=>colored('paint',r,g,b);
  const wood=breakableFinish(make('timber',0x888888,.8));
  const crateBoard=breakableFinish(make('crate',0x888888,.78));
  const planks=make('deck',0x888888,.45),water=make('sea',0x305159,.17);
  setWetClass(planks,0,0); // the apron shades its own water from the weather uniforms (src/pier_apron.js)
  water.userData.waterSurface=true; water.userData.noShadow=true; water.userData.noAOMesh=true;
  const stack=make('stack',0xffffff,.5,.2);
  stack.userData.mirrorTones='hazed';
  const glass=withAO(new THREE.MeshStandardMaterial({color:0x0e161d,roughness:.08,metalness:.18}),'simple');
  glass.name='Pier glass'; glass.userData.noShadow=true;
  const library=Object.assign(Object.create(base),{paint,corr:(r,g,b)=>colored('corr',r,g,b),wood,crateBoard,planks,water,stack,glass,
    wall:make('mineral',0x92918a,.75),steel:colored('paint',.22,.245,.25,'steel'),rail:paint(.48,.34,.13),
    tread:make('mineral',0x5b6264,.48,.65)});
  // Tagged copies share the family's shader program; each is its own batch.
  const views=new Map();
  library.as=(tag)=>{
    if(!views.has(tag)){
      const extra=(family,c,r,m=0)=>{const x=make(family,c,r,m); Object.assign(x.userData,PIER_TAGS[tag]); return x;};
      views.set(tag,Object.assign(Object.create(library),{paint:(r,g,b)=>colored('paint',r,g,b,tag),corr:(r,g,b)=>colored('corr',r,g,b,tag),
        steel:colored('paint',.22,.245,.25,tag),rail:colored('paint',.48,.34,.13,tag),wall:extra('mineral',0x92918a,.75),wood:extra('timber',0x888888,.8)}));
    }
    return views.get(tag);
  };
  libraries.set(base,library);
  return library;
}
