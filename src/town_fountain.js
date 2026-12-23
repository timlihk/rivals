// The piazza fountain: a turned travertine basin and bowl on the old footprint. Every moulding is its own
// turned piece so the arrises stay crisp, and the arrises of the rim and plinth are chipped. The stone carries
// its own history (block joints, lichen, lime scale, the green of standing water, wet runs under the eight
// spouts); the basin is dressed in lead and the water shows that floor through itself with moving caustics,
// rings spreading from where the jets land and the sky on top. Colliders are the two original boxes.
import * as THREE from 'three';
import { place } from './geo.js';
import { turnProfile } from './town_shapes.js';
import { reflectSurface } from './surface_reflection.js';
import { withAO } from './materials.js';
import { metals } from './town_monuments.js';
import { townU } from './town_history.js';
import { glintDecl, sunGlint } from './town_wet.js';
import { SURFACE } from './config_surface.js';

const BASIN_FLOOR = 0.4, FSH = SURFACE.shoreline;
const WATER_Y = 0.584, LAND_R = 1.67, SPOUTS = 8, FLOOR_DEPTH = 0.19;
const f = (n) => n.toFixed(3);
const STEP = (Math.PI * 2 / SPOUTS).toFixed(6);

// Stone history, in the fountain's own cylinder (it stands at the origin of the map).
const STONE = `
    vec3 fp=vWPosAO; float fr=length(fp.xz), fa=atan(fp.z,fp.x);
    vec3 fN=normalize(cross(dFdx(vWPosAO),dFdy(vWPosAO))); fN*=sign(dot(fN,cameraPosition-vWPosAO));
    vec2 fs=vec2(fa*fr,fp.y+fr*.6);
    float fGrain=pn(fs*31.), fBlot=pf(fs*2.6+11.); vec2 fw0=fs+pn(fs*9.)*.05;
    // the blocks the rings were cut from: upright joints, staggered course by course, edges chipped
    float fCourse=floor(fp.y*3.1+.4), fSeg=abs(fract(fa*${f(8 / Math.PI)}+.5*mod(fCourse,2.)+.13*fCourse)-.5)*${f(Math.PI / 8)}*fr;
    float fChip=smoothstep(.55,.85,pn(fs*23.+3.))*(1.-smoothstep(0.,.045,fSeg));
    float fJoint=(1.-smoothstep(.0015,.006,fSeg-.012*fChip))*step(.25,fr);
    diffuseColor.rgb*=1.-.5*fJoint; diffuseColor.rgb*=1.+.1*fChip*(1.-fJoint);
    // travertine: bedding lines and small voids
    float fBed=pn(vec2(fa*fr*1.3,fp.y*46.)); diffuseColor.rgb*=.93+.12*fBed;
    diffuseColor.rgb*=1.-.3*smoothstep(.66,.8,pn(fw0*vec2(26.,75.)))*smoothstep(.4,.7,fBlot);
    // weather on the faces that look up: grey crust, then yellow and pale lichen in colonies
    float fUp=smoothstep(.15,.85,fN.y), fDry=smoothstep(${f(WATER_Y + 0.12)},${f(WATER_Y + 0.4)},fp.y)+step(${f(2.4 - 0.1)},fr);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.62,.63,.6),fUp*.55*smoothstep(.3,.75,fBlot));
    vec2 fw=fs+vec2(pn(fs*13.+2.),pn(fs*13.+9.))*.09;
    float fLi=smoothstep(.57,.66,pf(fw*3.7+27.)+.1*fUp-.08)*clamp(fDry,0.,1.)*(.35+.65*fUp);
    float fSpot=smoothstep(.42,.6,pf(fw*19.)+.25*pn(fw*61.)-.1);
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.5,.4,.13),vec3(.55,.57,.48),smoothstep(.4,.6,pn(fw*1.7+5.)))*(.8+.3*pn(fw*90.)),fLi*.7*fSpot);
    // rain runs down the upright faces
    float fRun=smoothstep(.5,.9,pn(vec2(fa*fr*5.2,fp.y*.4)))*pn(vec2(fa*fr*27.,fp.y*1.1))*(1.-fUp);
    diffuseColor.rgb*=1.-.3*fRun;
    // water: wet runs and algae under each spout, the tide marks of the basin, a wet rim
    float fLip=abs(fract(fa/${STEP}+.5)-.5)*${STEP}*fr;
    float fSpill=(1.-smoothstep(.015,.11+.05*fGrain,fLip))*step(fr,1.05)*smoothstep(.75,1.,fp.y)*(1.-smoothstep(1.98,2.06,fp.y))*(.5+.5*pn(vec2(fa*40.,fp.y*3.)));
    float inner=step(fr,${f(2.4 - 0.14)});
    float fTide=inner*(1.-smoothstep(${f(WATER_Y + 0.02)},${f(WATER_Y + FSH.fountainTideH)},fp.y+.025*fGrain))*step(${f(WATER_Y - 0.08)},fp.y);
    float fScale=inner*exp(-520.*(fp.y-${f(WATER_Y + FSH.fountainTideH * 0.85)})*(fp.y-${f(WATER_Y + FSH.fountainTideH * 0.85)}))*(.4+.6*fGrain);
    float fSplash=step(fr,${f(2.4 - 0.02)})*step(1.9,fr)*smoothstep(.6,.66,fp.y)*smoothstep(.3,.7,pn(fp.xz*9.+wxTime*.05));
    float fBowl=step(fr,.9)*step(1.95,fp.y);
    float fWet=clamp(fSpill+fTide+.6*fSplash+fBowl,0.,1.);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.4,.43,.36),fWet*.85);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.1,.15,.06),clamp(fSpill*.55*smoothstep(.2,.6,fBlot)+fTide*.7,0.,1.));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.77,.7),clamp(fScale*.75+fSpill*.3*smoothstep(.06,.1,fLip),0.,1.)*.8);
    // dirt in the mouldings and at the foot
    diffuseColor.rgb*=1.-.4*(1.-smoothstep(0.,.1,fp.y))-.2*smoothstep(.2,-.6,fN.y)*step(fp.y,.7);`;
// Flutes under the bowl and round the pedestal's vase, as a turn of the normal about the axis.
const FLUTES = `
    {
      float band=smoothstep(1.56,1.62,fp.y)*(1.-smoothstep(1.86,1.92,fp.y))*step(fr,.95)+smoothstep(.86,.9,fp.y)*(1.-smoothstep(1.26,1.3,fp.y))*step(fr,.5);
      normal=normalize(normal+mat3(viewMatrix)*(vec3(-fp.z,0.,fp.x)/max(fr,.01))*sin(fa*30.)*.55*band);
    }`;

// The water. diffuseColor becomes the lead floor seen through it (refracted, lit by caustics), the normal carries
// the rings from the eight jets, the planar mirror adds the sky and the fountain itself.
const WATER = `
      vec2 p=vWPosAO.xz; float r=length(p), t=wxTime;
      vec3 wV=normalize(cameraPosition-vWPosAO);
      float a0=floor(atan(p.y,p.x)/${STEP}+.5)*${STEP};
      vec2 tilt=vec2(0.); float churn=0.;
      for(int k=-1;k<=1;k++){
        float a=a0+float(k)*${STEP}; vec2 d=p-${f(LAND_R)}*vec2(cos(a),sin(a)); float l=length(d), w=exp(-2.1*l);
        tilt+=d/max(l,.01)*cos(44.*l-t*7.4+float(k))*.13*w; churn+=exp(-90.*l*l);
      }
      tilt+=normalize(p+vec2(.001))*cos(r*21.-t*2.6)*.02*smoothstep(.5,.7,r)*(1.-smoothstep(.7,1.3,r));
      tilt+=vec2(sin(p.y*17.+p.x*7.+t*1.6),sin(p.x*19.-p.y*5.-t*1.3))*.018;
      vec2 q=p-wV.xz/max(wV.y,.3)*${f(FLOOR_DEPTH * 0.75)}+tilt*.09;
      // lead sheets: rolled seams every 0.6 m, white oxide, silt and leaves gathered at the wall, a few coins
      float qr=length(q), seam=1.-smoothstep(.012,.03,abs(fract(q.x*1.65+.5*floor(q.y*.9))-.5)/1.65);
      seam=max(seam,1.-smoothstep(.01,.025,abs(fract(q.y*.9)-.5)/.9));
      vec3 lead=vec3(.27,.3,.31)*(.75+.5*wxNoise(q*6.))+vec3(.2)*smoothstep(.55,.8,wxNoise(q*13.+3.));
      lead=mix(lead,vec3(.36,.39,.4),seam*.7);
      float silt=smoothstep(1.2,2.15,qr)*(.4+.6*wxNoise(q*4.))+smoothstep(.45,.75,wxNoise(q*2.2+9.))*.5;
      lead=mix(lead,vec3(.2,.19,.1)*(.6+.8*wxNoise(q*31.)),clamp(silt,0.,.9));
      vec2 cell=floor(q*5.5); vec2 cq=fract(q*5.5)-.5-(vec2(wxHash(cell),wxHash(cell+7.))-.5)*.6;
      lead=mix(lead,vec3(.75,.5,.22),step(.93,wxHash(cell+3.))*(1.-smoothstep(.05,.07,length(cq))));
      mat3 cm=mat3(-2.,-1.,2.,3.,-2.,1.,1.,2.,2.);
      vec3 ca=vec3(q*1.9+tilt*1.4,t*.33)*cm, cb=ca*cm*.4, cd=cb*cm*.3;
      float caustic=pow(min(min(length(.5-fract(ca)),length(.5-fract(cb))),length(.5-fract(cd))),7.)*25.*smoothstep(.15,.85,townWet.y);
      float wall=smoothstep(${f(2.4 - 0.32)},${f(2.4 - 0.225)},r);
      diffuseColor.rgb=lead*vec3(.5,.7,.6)*(.5+.9*min(caustic,1.5))*(1.-.5*wall);
      diffuseColor.rgb*=mix(.74,1.,smoothstep(.15,.85,townWet.y));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.11,.17,.08),wall*.6);
      float fEdgeD=min(max(0.,${f(FSH.fountainInnerR)}-r),max(0.,r-${f(FSH.fountainPedR)}));
      float fSurge=.5+.5*sin(t*2.4+atan(p.y,p.x)*6.+wxNoise(p*9.)*3.);
      float fMeniscus=(1.-smoothstep(.0,${f(FSH.fountainMeniscusW)}+.04*fSurge,fEdgeD))*(.52+.48*wxNoise(p*26.+t*.7))*${f(FSH.fountainMeniscusK)};
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.86,.84),clamp(max(fMeniscus,churn*(.5+.9*wxNoise(p*70.+t*3.))),0.,.88));
      waterTilt=tilt*(1.-.55*fMeniscus);`;

const waterCache = new WeakMap();
function fountainWater(M) {
  if (waterCache.has(M)) return waterCache.get(M);
  const water = withAO(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0 }), 'town-water', (shader) => {
    Object.assign(shader.uniforms, townU);
    reflectSurface(shader, true, '0.88');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', glintDecl + '\nvoid main() {\nvec2 waterTilt=vec2(0.);')
      .replace('#include <map_fragment>', '#include <map_fragment>' + WATER)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+mat3(viewMatrix)*vec3(waterTilt.x,0.,waterTilt.y));')
      .replace('#include <lights_fragment_end>', sunGlint + '\n  reflectedLight.indirectSpecular*=1.-.55*min(1.,wxWet*4.)*(1.-smoothstep(.3,.9,townWet.y));');
  });
  water.name = 'town/fountain water';
  // Rounds and thrown things meet the water where it is drawn (src/water.js): the level, and the depth down to
  // the basin's stone floor (the plinth collider's lower part, 0.4 m).
  water.userData.noShadow = water.userData.waterSurface = true;
  water.userData.waterDepth = WATER_Y - BASIN_FLOOR;
  waterCache.set(M, water);
  return water;
}
const stoneCache = new WeakMap();
function fountainStone(M) {
  if (!stoneCache.has(M)) stoneCache.set(M, M.custom('plaster', 0xe4d9c2, 'fountain stone', (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('diffuseColor.rgb *= .76+.37*coat;', 'diffuseColor.rgb *= .8+.3*coat;' + STONE)
      .replace('roughnessFactor *= sampledDiffuseColor.a;', 'roughnessFactor *= sampledDiffuseColor.a*(1.-.72*fWet);')
      .replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale;' + FLUTES);
  }));
  return stoneCache.get(M);
}

// Turned pieces: each array is one smooth run of [radius, height]; neighbours meet in a crisp arris.
// `chip` notches the ring of the run's first point (a worn, knocked edge).
function turned(b, mat, x, z, runs, segments, chip = null) {
  for (const [k, run] of runs.entries()) {
    const g = turnProfile(run, segments);
    if (chip && chip.includes(k)) {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (Math.abs(p.getY(i) - run[0][1]) > 1e-4) continue;
        const a = Math.atan2(p.getZ(i), p.getX(i)), n = Math.sin(a * 37 + k * 5) * Math.sin(a * 11 + 1.3);
        const bite = n > 0.55 ? (n - 0.55) * 0.05 : 0, r = Math.hypot(p.getX(i), p.getZ(i));
        p.setXYZ(i, p.getX(i) * (1 - bite / r), p.getY(i) + bite * 0.5 * Math.sign(run[1][1] - run[0][1] || 1), p.getZ(i) * (1 - bite / r));
      }
      g.computeVertexNormals();
    }
    b.add(mat, place(g, x, 0, z));
  }
}

export function fountain(b, M, x, z, r) {
  const stone = fountainStone(M), A = metals(M);
  // basin: plinth, torus, scotia, dado, cavetto, bullnose rim, inner lip
  turned(b, stone, x, z, [
    [[r + 0.15, 0], [r + 0.15, 0.065]],
    [[r + 0.15, 0.065], [r + 0.105, 0.085]],
    [[r + 0.105, 0.085], [r + 0.118, 0.105], [r + 0.122, 0.13], [r + 0.11, 0.155], [r + 0.085, 0.168]],
    [[r + 0.085, 0.168], [r + 0.07, 0.175]],
    [[r + 0.07, 0.175], [r + 0.03, 0.19], [r + 0.005, 0.22], [r - 0.005, 0.26]],
    [[r - 0.005, 0.26], [r - 0.005, 0.275]],
    [[r - 0.005, 0.275], [r - 0.03, 0.275]],
    [[r - 0.03, 0.275], [r - 0.03, 0.5]],
    [[r - 0.03, 0.5], [r - 0.01, 0.5]],
    [[r - 0.01, 0.5], [r - 0.01, 0.51]],
    [[r - 0.01, 0.51], [r + 0.005, 0.53], [r + 0.035, 0.555], [r + 0.05, 0.565]],
    [[r + 0.05, 0.565], [r + 0.05, 0.583]],
    [[r + 0.05, 0.583], [r + 0.075, 0.6], [r + 0.082, 0.63], [r + 0.07, 0.662], [r + 0.04, 0.68]],
    [[r + 0.04, 0.68], [r - 0.15, 0.68]],
    [[r - 0.15, 0.68], [r - 0.185, 0.668], [r - 0.2, 0.64]],
    [[r - 0.2, 0.64], [r - 0.224, WATER_Y - 0.06]],
  ], 96, [1, 12, 14]);
  // raised panels round the dado
  for (let j = 0; j < 16; j++) {
    const a = (j + 0.5) * Math.PI / 8, w = (r - 0.03) * Math.PI / 8 - 0.16;
    const g = new THREE.BoxGeometry(w, 0.15, 0.022).translate(0, 0.39, r - 0.03 + 0.008).rotateY(a);
    b.add(stone, g.translate(x, 0, z));
  }
  // lead dressed over the inner lip
  turned(b, A.lead, x, z, [[[r - 0.222, WATER_Y - 0.08], [r - 0.196, 0.642], [r - 0.18, 0.672], [r - 0.15, 0.684], [r - 0.12, 0.684]]], 64);
  b.add(fountainWater(M), place(new THREE.CircleGeometry(r - 0.224, 80).rotateX(-Math.PI / 2), x, WATER_Y, z));
  // pedestal: base block, vase, collar; bowl: fluted underside, moulded lip, inner dish
  turned(b, stone, x, z, [
    [[0.6, 0.45], [0.6, 0.7]],
    [[0.6, 0.7], [0.52, 0.735]],
    [[0.52, 0.735], [0.535, 0.76], [0.53, 0.8], [0.5, 0.82]],
    [[0.5, 0.82], [0.42, 0.86]],
    [[0.42, 0.86], [0.44, 0.95], [0.4, 1.08], [0.33, 1.2], [0.3, 1.3]],
    [[0.3, 1.3], [0.38, 1.33], [0.4, 1.365], [0.38, 1.4], [0.3, 1.42]],
    [[0.3, 1.42], [0.29, 1.5], [0.33, 1.56]],
    [[0.33, 1.56], [0.52, 1.66], [0.72, 1.78], [0.88, 1.9], [0.93, 1.965]],
    [[0.93, 1.965], [0.955, 1.975]],
    [[0.955, 1.975], [0.985, 2.0], [0.995, 2.035], [0.98, 2.07], [0.95, 2.085]],
    [[0.95, 2.085], [0.9, 2.085]],
    [[0.9, 2.085], [0.84, 2.05], [0.6, 1.99], [0.24, 1.955]],
  ], 64, [9]);
  turned(b, M.bronze, x, z, [[[0.2, 1.955], [0.21, 2.0], [0.17, 2.035]], [[0.17, 2.035], [0.1, 2.06], [0.075, 2.12], [0.1, 2.17], [0.12, 2.23], [0.1, 2.3], [0.05, 2.35], [0, 2.37]]], 20);
  if (!A.jet) A.jet = M.plain('water jets', 0xdce6e4, { transparent: true, opacity: 0.34, roughness: 0.06, metalness: 0.1, depthWrite: false });
  A.jet.userData.noShadow = true;
  for (let j = 0; j < SPOUTS; j++) {
    const a = (j * Math.PI * 2) / SPOUTS, s = Math.sin(a), c = Math.cos(a);
    const path = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(x + 1.0 * s, 2.03, z + 1.0 * c),
      new THREE.Vector3(x + 1.47 * s, 2.1, z + 1.47 * c),
      new THREE.Vector3(x + LAND_R * s, WATER_Y, z + LAND_R * c)
    );
    b.add(A.jet, new THREE.TubeGeometry(path, 20, 0.0085, 5, false));
    for (let k = 0; k < 10; k++) {
      const pt = path.getPoint(0.45 + k * 0.05), drop = new THREE.SphereGeometry(0.009 + (k % 3) * 0.003, 5, 4).scale(1, 2, 1);
      b.add(A.jet, drop.translate(pt.x + s * 0.02 * Math.sin(k * 3), pt.y, pt.z + c * 0.02 * Math.cos(k)));
    }
    // a bronze spout through the lip of the bowl
    const spout = new THREE.CylinderGeometry(0.02, 0.032, 0.13, 8).rotateX(Math.PI / 2 - 0.12).translate(0, 2.035, 0.96).rotateY(a);
    b.add(M.bronze, spout.translate(x, 0, z));
    b.add(M.bronze, place(new THREE.TorusGeometry(0.045, 0.014, 5, 12), x + s * 0.992, 2.035, z + c * 0.992, a));
  }
  const k = r * 0.8;
  // Stone floor and short rim sections leave the actual bowl open to projectiles (as shipped in the release).
  const plinth = b.collider(x - k, 0, z - k, x + k, 0.7, z + k, { surface: 'stone' });
  const parts = [{ ...plinth, maxY: BASIN_FLOOR }];
  for (let i = 0; i < 48; i++) {
    const at = i * Math.PI / 24, next = (i + 1) * Math.PI / 24, mid = r - 0.1;
    const ax = x + mid * Math.cos(at), az = z + mid * Math.sin(at);
    const bx = x + mid * Math.cos(next), bz = z + mid * Math.sin(next);
    parts.push({ minX: Math.min(ax, bx) - 0.09, maxX: Math.max(ax, bx) + 0.09, minZ: Math.min(az, bz) - 0.09, maxZ: Math.max(az, bz) + 0.09, minY: 0, maxY: 0.71, surface: 'stone' });
  }
  plinth.parts = parts; // finer contact geometry for rays and small objects
  b.collider(x - 0.5, 0, z - 0.5, x + 0.5, 2.2, z + 0.5, { surface: 'stone' });
}
