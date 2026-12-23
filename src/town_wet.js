// Old Town's ground after rain, and what the low sun leaves damp. Two static fields are baked once at build
// into the green and blue channels of the settle map (src/town_settle.js, one RGBA8 texture, no noise per pixel):
//   level: how high the paving lies (0 low .. 1 high): the kerb channels, a dip round each drain, the low side
//          of the square, the splash ring of the fountain and the slow unevenness of old ground;
//   shade: 1 where the evening sun (src/town_sun.js) never reaches the ground, from the map's own colliders.
// The paving program turns the level, less a water line that rises with the rain, into the shared bands of
// src/wet_ground.js (standing water, soaked, damp halo); the relief plate's height is added, so the joints fill
// first and the crowns of the setts stand out of a pool's edge. In clear weather only the shaded low ground
// keeps a little damp. Reflections are the sky and the sun on the smoother surface, and the puddle mirror the
// map already has for nearby soldiers; nothing new is rendered.
import { TOWN_SUN } from './town_sun.js';

const STREET = { half: 5, laneMid: 25, laneHalf: 4, piazzaX: 10, piazzaZ: 14 };
export const TOWN_WET = Object.freeze({
  base: 0.34, wander: 0.44,       // level of open paving: base + wander * noise
  gutter: 0.27, gutterW: 0.45,    // depth and width (m) of the kerb channel's fall
  drain: 0.2, drainR: 1.1,        // depth and radius (m) of the dip round a drain
  drainsX: [14, 28, 42, 56], drainsZ: [12, 26, 40], // along the main street kerbs (|x|) and the lane kerbs (|z|)
  square: 0.1,                    // fall across the square towards its south side
  ring: [2.9, 0.6, 0.16],         // fountain splash ring: radius, width, depth
  rainLine: 0.52, dryLine: 0.82,  // water line in rain (a storm stands a little higher); per unit of residual damp in clear weather
  skyCap: 1, skyPool: 1,          // when the weather hides the sun: brightest mirrored sky on wet paving, and what open water mirrors, as shares of the overcast
  relief: 0.09,                   // how much of the level one stone's height is worth
  shadeStep: 0.6, shadeReach: 60, shadeCell: 2, // march towards the sun: step and reach (m), cells per sample
});
const f = (n) => n.toFixed(3);

const hash = (x, y) => {
  let i = Math.imul(x + 371, 1597334677) ^ Math.imul(y + 923, 3812015801);
  i = Math.imul(i ^ (i >>> 16), 2246822519);
  return ((i ^ (i >>> 13)) >>> 0) / 4294967296;
};
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const s = fx * fx * (3 - 2 * fx), t = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * s + (c - a) * t + (a - b - c + d) * s * t;
}
const bell = (d, w) => Math.exp(-(d * d) / (w * w));

// Distance to the nearest kerb line, as the paving program measures it (src/town_history.js `tEdge`).
function kerb(x, z) {
  const main = Math.abs(x) >= STREET.piazzaX, lane = Math.abs(z) >= STREET.half;
  const a = main ? Math.abs(Math.abs(z) - STREET.half) : 9, b = lane ? Math.abs(Math.abs(Math.abs(x) - STREET.laneMid) - STREET.laneHalf) : 9;
  return Math.min(a, b);
}
function drainDip(x, z, o) {
  let d = Infinity;
  const ax = Math.abs(x), az = Math.abs(z);
  for (const dx of o.drainsX) d = Math.min(d, Math.hypot(ax - dx, az - (STREET.half - 0.3)));
  for (const dz of o.drainsZ) for (const kx of [STREET.laneMid - STREET.laneHalf + 0.3, STREET.laneMid + STREET.laneHalf - 0.3]) d = Math.min(d, Math.hypot(ax - kx, az - dz));
  return bell(d, o.drainR);
}
export function levelAt(x, z, o = TOWN_WET) {
  let l = o.base + o.wander * (0.65 * noise(x / 9 + 3.1, z / 9 + 7.7) + 0.35 * noise(x / 3.1, z / 3.1));
  l -= o.gutter * bell(kerb(x, z), o.gutterW) + o.drain * drainDip(x, z, o);
  if (Math.abs(x) < STREET.piazzaX && Math.abs(z) < STREET.piazzaZ) {
    l -= o.square * Math.max(0, z / STREET.piazzaZ) + o.ring[2] * bell(Math.hypot(x, z) - o.ring[0], o.ring[1]);
  }
  return Math.max(0, Math.min(1, l));
}

/**
 * bounds { minX, maxX, minZ, maxZ }, a grid of w x h cells of `cell` metres. Returns { level, shade } as bytes.
 * colliders: boxes { minX, maxX, minY, maxY, minZ, maxZ }; anything standing on the ground can shade it.
 */
export function groundFields(colliders, bounds, w, h, cell, o = TOWN_WET) {
  const level = new Uint8Array(w * h), shade = new Uint8Array(w * h), top = new Float32Array(w * h);
  for (const c of colliders) {
    if (c.maxY < 0.5 || c.minY > 2.5) continue; // roofs, beams and balconies do not stand on the ground
    const x0 = Math.max(0, Math.floor((c.minX - bounds.minX) / cell)), x1 = Math.min(w - 1, Math.floor((c.maxX - bounds.minX) / cell));
    const z0 = Math.max(0, Math.floor((c.minZ - bounds.minZ) / cell)), z1 = Math.min(h - 1, Math.floor((c.maxZ - bounds.minZ) / cell));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (c.maxY > top[z * w + x]) top[z * w + x] = c.maxY;
  }
  const [sx, sy, sz] = TOWN_SUN.dir, flat = Math.hypot(sx, sz), rise = sy / flat, ux = sx / flat / cell, uz = sz / flat / cell;
  const n = o.shadeCell, steps = Math.ceil(o.shadeReach / o.shadeStep);
  for (let z = 0; z < h; z += n) for (let x = 0; x < w; x += n) {
    let dark = 0;
    for (let k = 1; k <= steps; k++) {
      const s = k * o.shadeStep, px = Math.round(x + ux * s), pz = Math.round(z + uz * s);
      if (px < 0 || pz < 0 || px >= w || pz >= h) break;
      if (top[pz * w + px] > s * rise + 0.15) { dark = 255; break; }
    }
    for (let j = z; j < Math.min(h, z + n); j++) shade.fill(dark, j * w + x, j * w + Math.min(w, x + n));
  }
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    level[z * w + x] = Math.round(255 * levelAt(bounds.minX + (x + 0.5) * cell, bounds.minZ + (z + 0.5) * cell, o));
  }
  return { level, shade };
}

// Paving, before the lights (after the shared weather body): tSet is the settle map's texel, tH the stone's
// height from the relief plate, townWet.x the map's residual damp (daylight.damp).
export const pavingWet = `
{
  float tRain=wxWet*wxOpenV*wxK.x, tDry=townWet.x*max(tSet.b,.55*tGutter)*(1.-wxWet);
  float tW=max(tRain,tDry)*tLevel;
  if(tW>.01){
    float fld=tSet.g-max(${f(TOWN_WET.rainLine)}*(min(1.,tRain*1.2)+.06*smoothstep(.85,1.,tRain)),${f(TOWN_WET.dryLine)}*tDry)+(tH-.5)*${f(TOWN_WET.relief)};
    vec3 tb=wetBands(fld,length(fwidth(tg)),tFine)*tLevel;
    tb.x*=tRain;
    diffuseColor.rgb*=1.-(.30*tb.z+.14*tb.y)*(1.-.55*tRain);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.052,.048),.38*tb.x); // shallow silted water keeps cobbles faintly legible
    roughnessFactor=min(roughnessFactor,wetRough(tb,mix(roughnessFactor,min(roughnessFactor,.28),tRain))); // every open stone carries a film in rain
    normal=normalize(mix(normal,normalize(nonPerturbedNormal+mat3(viewMatrix)*vec3(tRip.x,0.,tRip.y)),clamp(tb.x+tb.y*.45,0.,1.)));
    wxPuddleWet=max(wxPuddleWet,max(tb.x,tb.y*.65));
  }
}
#include <lights_physical_fragment>`;
// After the lights: a wet surface mirrors the sun only as far as the weather lets the sun through (townWet.y).
export const glintDecl = 'uniform vec2 townWet;';
export const sunGlint = `
#include <lights_fragment_end>
  reflectedLight.directSpecular*=1.-min(1.,wxWet*4.)*(1.-smoothstep(.3,.9,townWet.y));`;
export const pavingGlint = sunGlint + `
#ifdef USE_FOG
  if(wxWet>.01){
    // Under a sky that hides the sun, wet paving and puddles mirror the street canyon: dark wet facades below
    // the rooflines, brighter overcast sky above, plus vertically stretched amber streaks from street lanterns.
    float tHid=min(1.,wxWet*4.)*(1.-smoothstep(.3,.9,townWet.y)), tSky=dot(fogColor,vec3(.2126,.7152,.0722));
    float tSp=dot(reflectedLight.indirectSpecular,vec3(.2126,.7152,.0722));
    reflectedLight.indirectSpecular*=mix(1.,min(1.,${f(TOWN_WET.skyCap)}*tSky/max(tSp,1e-4)),tHid);
    vec3 tV=normalize(vViewPosition);
    vec3 tR=inverseTransformDirection(reflect(-tV,normal),viewMatrix);
    float tFr=.03+.97*pow(1.-clamp(dot(normal,tV),0.,1.),5.);
    float tSide=max(tRoadX*abs(tR.z),tRoadZ*abs(tR.x));
    float tBaseH=mix(.05,.18,clamp((62.-abs(tg.x))*.083,0.,1.)*clamp((42.-abs(tg.y))*.125,0.,1.));
    float tWallH=mix(tBaseH,.38,clamp(tSide*1.05+tCrev*.9+tSet.b*.45+(1.-clamp(tEdge*.45,0.,1.))*.3,0.,1.));
    vec3 tFacade=fogColor*vec3(.23,.20,.17);
    if(townDetail>.9){
      float tAz=atan(tR.z,tR.x);
      tWallH+=.045*sin(tAz*5.+tg.x*.14)+.03*cos(tAz*11.-tg.y*.14);
      tFacade=fogColor*mix(vec3(.17,.15,.13),vec3(.31,.25,.20),.5+.5*sin(tAz*13.+tg.x*.25));
    }
    float tSkySlot=smoothstep(tWallH-.07,tWallH+.09,tR.y);
    vec3 tMirrorCol=mix(tFacade,fogColor*(.95+.25*clamp((tR.y-.15)*1.8,0.,1.)),tSkySlot)*(.90+.16*tFine);
    vec3 tLampSpec=vec3(0.);
    if(wxWet>.05 && tLevel>.5 && abs(tg.x)>9.5 && abs(tg.x)<56. && (wxPuddleWet>.04 || roughnessFactor<.45)){
      int t0=townDetail>.9?0:(tR.z<0.?1:0), t1=townDetail>.9?1:t0;
      for(int tk=0;tk<2;tk++){
        if(tk<t0 || tk>t1) continue;
        vec3 ld=townLantern(vWPosAO,tk)-vWPosAO; float d2=dot(ld,ld);
        if(d2<260.){
          vec3 lDir=ld*inversesqrt(max(d2,.1));
          float dAz=dot(normalize(tR.xz+vec2(1e-4)),normalize(lDir.xz+vec2(1e-4)));
          float dEl=tR.y-lDir.y;
          float a=max(dAz,0.); a*=a; a*=a; a*=a; a*=a; a*=a;
          float st=a*exp(-dEl*dEl*mix(3.2,1.6,roughnessFactor));
          float sh=tk==0?townShade0:townShade1;
          tLampSpec+=vec3(1.,.64,.30)*st*sh/(1.+.038*d2);
        }
      }
    }
    reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,tMirrorCol*(tFr*${f(TOWN_WET.skyPool)}),clamp(wxPuddleWet*wxWet,0.,1.));
    reflectedLight.indirectSpecular+=tLampSpec*wxWet*(.35+1.35*wxPuddleWet);
  }
#endif`;
