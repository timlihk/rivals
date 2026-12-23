// Architectural finishes of The Peak's two buildings (world-space bodies for src/peak_materials.js
// worldSurface): honed stone panel cladding, suspended ceiling tile, polished interior stone floor, the tram
// platform floor with its edge strip, timber-boarded shed soffit, a rooflight, see-through tinted glazing
// (breakable, mirrors more at a glancing angle) and the shop rooms seen behind the shop windows.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { worldSurface } from './peak_materials.js';

const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

// Stone panel cladding: 1.2 x 0.6 m honed panels in stack bond, open joints, a darker course at the foot of
// every storey, rain streaks from the copings, soot under the string courses.
export function stonePanel(M, r, g, b, tag) {
  const scan = M.plaster || M.wall || M.floor;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, color: srgb(r, g, b), roughness: 0.6, metalness: 0.02 });
  const m = worldSurface(mat, 'stone-panel', `
    float far=smoothstep(.02,.10,pkPx);
    vec2 unit=vec2(1.2,.6);
    vec2 q=pkP/unit; vec2 id=floor(q), f=fract(q), e=min(f,1.-f)*unit;
    float joint=pkAA(min(e.x,e.y),.005,pkPx)*(1.-far);
    float h=pkH1(id), h2=pkH1(id+11.7);
    vec3 grain=pkMicro(pkP/2.6+h*3.,2.6);
    vec4 n1=texture2D(pkNoise,pkP*.045), n2=texture2D(pkNoise,pkP*.33+.2);
    vec3 col=diffuseColor.rgb*(.95+.08*h)*(.90+.18*n1.r)*mix(vec3(1.),grain,.34);
    #ifdef PK_REAL_granite
    // honed granite cladding: one of the scan's flags per panel, brought to the panel's own tone
    pkRS gs; float gk=pkgranite_on;
    if(gk>0.){ float k=floor(h*5.999); vec2 cell=vec2(mod(k,3.),floor(k/3.)), ins=pkGI;
      vec2 sc=(1.-2.*ins)/vec2(3.*.6,2.*1.2);
      gs=pkgraniteAt((cell+ins+vec2(f.y,f.x)*(1.-2.*ins))/vec2(3.,2.),vec2(pkdx.y,pkdx.x)*sc,vec2(pkdy.y,pkdy.x)*sc);
      col=mix(col,gs.col/vec3(.21,.20,.185)*diffuseColor.rgb*.82*(.95+.08*h),gk); pkMN.xy=mix(pkMN.xy,gs.nrm.yx*.5,gk); }
    #endif
    col=mix(col,col*vec3(1.03,.99,.94),step(.78,h2)*.5);
    float t=fract(vWPosAO.y/4.0)*(1.-pkUp)+pkUp;
    float foot=smoothstep(.20,0.,t)*(.45+.55*n2.g)*(1.-pkUp);
    float head=smoothstep(.80,1.,t)*(.4+.6*n2.r)*(1.-pkUp);
    float streak=smoothstep(.56,.86,texture2D(pkNoise,vec2(pkP.x*.42,pkP.y*.028)).g)*(1.-pkUp);
    col*=1.-.24*foot; col*=1.-.12*head; col*=1.-.14*streak;
    col=mix(col,vec3(.12,.15,.07),foot*smoothstep(.55,.8,n2.b)*.45);
    col=mix(col,col*.45,joint*.8);
    pkRough=.52+.16*(h-.5)+.26*foot+.14*joint+.12*streak; pkNK=.35;
    #ifdef PK_REAL_granite
    if(gk>0.) pkRough=mix(pkRough,gs.rough*.62+.26*foot+.14*joint+.12*streak,gk);
    #endif
    pkHgt=-joint*.003+(h-.5)*.0006;
    diffuseColor.rgb=col;
  `, { real: ['granite'] });
  m.name = 'Peak ' + tag;
  return m;
}

// Suspended ceiling: 0.6 m mineral-fibre tiles in a white T-bar grid, a slotted air diffuser here and there,
// the odd tile a shade off, a faint water stain.
export function ceilingTile() {
  const mat = new THREE.MeshStandardMaterial({ color: srgb(0.74, 0.73, 0.69), roughness: 0.92, metalness: 0 });
  return worldSurface(mat, 'ceiling-tile', `
    float far=smoothstep(.02,.10,pkPx);
    vec2 q=pkP/.6; vec2 id=floor(q), f=fract(q), e=min(f,1.-f)*.6;
    float bar=pkAA(min(e.x,e.y),.011,pkPx)*(1.-far);
    float h=pkH1(id), vent=step(.94,pkH1(id+3.3));
    vec4 n1=texture2D(pkNoise,pkP*.06), n2=texture2D(pkNoise,pkP*3.1);
    vec3 col=diffuseColor.rgb*(.93+.09*h)*(.94+.10*n1.r);
    col*=1.-.10*smoothstep(.62,.80,n2.g)*(1.-far);
    col*=1.-.20*smoothstep(.72,.92,n1.b)*smoothstep(.3,.7,n1.g);
    float slot=step(.5,fract(f.y*7.))*step(.10,min(f.x,1.-f.x))*step(.08,min(f.y,1.-f.y));
    col=mix(col,vec3(.10,.10,.11),vent*slot*(1.-far)*.85);
    col=mix(col,vec3(.56,.56,.54),bar*.8);
    pkRough=.9; pkNK=0.;
    diffuseColor.rgb=col;
  `);
}

// Interior floor: 0.8 m honed pale stone tiles with fine chips, a darker border tile on a 4.8 m grid, duller
// on the walked lines.
export function interiorStone(M) {
  const scan = M.floor || M.stone;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, roughness: 0.45, metalness: 0.0 });
  return worldSurface(mat, 'interior-stone', `
    float far=smoothstep(.02,.10,pkPx);
    vec2 q=pkP/.8; vec2 id=floor(q), f=fract(q), e=min(f,1.-f)*.8;
    float joint=pkAA(min(e.x,e.y),.003,pkPx)*(1.-far);
    float h=pkH1(id);
    vec3 grain=pkMicro(f*.8/1.7+h*4.,1.7);
    vec4 n1=texture2D(pkNoise,pkP*.035), n2=texture2D(pkNoise,pkP*1.9+.3);
    float band=max(step(mod(id.x,6.),.5),step(mod(id.y,6.),.5));
    vec3 col=mix(vec3(.47,.45,.41),vec3(.54,.52,.47),h);
    col=mix(col,vec3(.33,.32,.31),band*.7);
    col*=mix(vec3(1.),grain,.22)*(.93+.12*n1.r);
    col=mix(col,vec3(.36,.34,.31),smoothstep(.68,.76,n2.r)*.22*(1.-far));
    col=mix(col,vec3(.64,.61,.56),smoothstep(.72,.80,n2.g)*.2*(1.-far));
    float wear=smoothstep(.35,.7,n1.g);
    col*=1.-.10*wear;
    col=mix(col,vec3(.10,.10,.10),joint*.7);
    pkRough=.34+.22*wear+.25*joint; pkNK=.3;
    pkHgt=-joint*.002;
    diffuseColor.rgb=col;
  `);
}

// Tram platform: dark anti-slip tiles 0.4 m, a tactile yellow strip is laid as its own piece.
export function platformTile(M) {
  const scan = M.floor || M.stone;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, roughness: 0.7, metalness: 0.0 });
  return worldSurface(mat, 'platform-tile', `
    float far=smoothstep(.02,.10,pkPx);
    vec2 q=pkP/.4; vec2 id=floor(q), f=fract(q), e=min(f,1.-f)*.4;
    float joint=pkAA(min(e.x,e.y),.004,pkPx)*(1.-far);
    float h=pkH1(id);
    vec3 grain=pkMicro(pkP/1.5,1.5);
    vec4 n1=texture2D(pkNoise,pkP*.05), n2=texture2D(pkNoise,pkP*.6);
    vec3 col=mix(vec3(.30,.29,.28),vec3(.36,.34,.32),h)*mix(vec3(1.),grain,.6)*(.86+.24*n1.r);
    vec2 st=abs(fract(f*4.)-.5);
    col*=1.-.12*(1.-smoothstep(.18,.26,length(st)))*(1.-far);
    col*=1.-.22*smoothstep(.55,.85,n2.b)*smoothstep(.4,.8,n1.g);
    col=mix(col,vec3(.09,.09,.09),joint*.75);
    pkRough=.66+.2*(n2.g-.5); pkNK=.6;
    diffuseColor.rgb=col;
  `);
}

// Shed soffit: tongue-and-groove boards 0.14 m between the steel rafters, varnish gone dull, a few dark boards.
export function boardSoffit(M) {
  const scan = M.wood || M.floor;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, roughness: 0.7, metalness: 0.0 });
  return worldSurface(mat, 'board-soffit', `
    float far=smoothstep(.02,.10,pkPx);
    float bx=pkP.x/.14, id=floor(bx), f=fract(bx);
    float groove=pkAA(min(f,1.-f)*.14,.006,pkPx)*(1.-far);
    float h=pkH1(vec2(id,2.));
    vec3 grain=pkMicro(vec2(pkP.y/2.4+h*5.,pkP.x/1.2),2.);
    vec4 n1=texture2D(pkNoise,pkP*.05);
    vec3 col=mix(vec3(.34,.24,.15),vec3(.46,.34,.22),h)*mix(vec3(1.),grain,.7)*(.84+.3*n1.r);
    col=mix(col,col*.55,step(.9,pkH1(vec2(id,9.))));
    col=mix(col,vec3(.05,.04,.03),groove*.8);
    pkRough=.62+.2*(n1.g-.5); pkNK=.5;
    diffuseColor.rgb=col;
  `);
}

// Rooflight over the tram shed: obscured glass lit by the sky, glazing bars every 0.9 m.
export function rooflight() {
  const mat = new THREE.MeshStandardMaterial({ color: srgb(0.62, 0.68, 0.72), roughness: 0.5, metalness: 0 });
  const m = worldSurface(mat, 'rooflight', `
    float far=smoothstep(.02,.12,pkPx);
    vec2 q=pkP/vec2(.9,3.); vec2 f=fract(q);
    float bar=max(pkAA(min(f.x,1.-f.x)*.9,.03,pkPx),pkAA(min(f.y,1.-f.y)*3.,.04,pkPx))*(1.-far*.6);
    vec4 n1=texture2D(pkNoise,pkP*.21);
    vec3 col=diffuseColor.rgb*(.85+.3*n1.r);
    diffuseColor.rgb=mix(col,vec3(.07,.08,.09),bar);
    pkRl=1.-bar; pkRough=.5; pkNK=0.;
  `, { emit: 'totalEmissiveRadiance+=diffuseColor.rgb*pkRl*1.5;' });
  const hook = m.onBeforeCompile;
  m.onBeforeCompile = (s) => { hook(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nfloat pkRl=0.;'); };
  m.userData.noShadow = true;
  return m;
}

// Tinted float glass you can see through: about a third opaque face on, a mirror at a glancing angle.
// Breakable like the shared window glass (src/destruct_registry.js) and out of the AO and GI passes.
export function glazing(breakable = true) {
  const m = new THREE.MeshStandardMaterial({
    color: srgb(0.56, 0.66, 0.68), roughness: 0.05, metalness: 0.72, transparent: true, opacity: 0.45, depthWrite: false,
  });
  withAO(m, breakable ? 'pk-glazing' : 'pk-glazing-fixed', (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 gN=normalize(cross(dFdx(vWPosAO),dFdy(vWPosAO))), gV=normalize(cameraPosition-vWPosAO);
  float fr=pow(1.-abs(dot(gN,gV)),3.);
  diffuseColor.a=mix(.30,.93,fr); }`);
  });
  m.name = 'Peak Glazing';
  // seeThroughPane: when this breakable pane shatters its triangles are removed (open hole), not covered by
  // the opaque shattered-window card used for facade glass with closed rooms behind it.
  // Both variants break since BREAKALL (the fixed one only keeps its own AO key / batch).
  Object.assign(m.userData, { breakablePane: true, seeThroughPane: true, noShadow: true, noAOMesh: true });
  return m;
}

// The shop behind a shop window: the pane's own plane is the opening of a room 2.6 m deep, and the view ray
// is carried to its back wall, side walls, floor or ceiling, so the shelves slide against the frame as the
// player walks past. Stock is plain shapes in dull colours (no lettering), a counter stands in the middle,
// strip lights run along the ceiling.
export function shopRoom(M) {
  const scan = M.plaster || M.floor;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, roughness: 0.7, metalness: 0.0 });
  const m = worldSurface(mat, 'shop-room', `
    vec3 V=normalize(vWPosAO-cameraPosition);
    vec3 nIn=-pkGN*sign(dot(pkGN,-V));
    vec3 d=vec3(dot(V,pkT),V.y,max(dot(V,nIn),.04));
    float sid=pkH1(vec2(floor(dot(vWPosAO,pkGN)*.5+.5),floor(vWPosAO.y/4.)+3.));
    vec3 o=vec3(pkP.x,fract(vWPosAO.y/4.)*4.,0.);
    vec3 lo=vec3(o.x-40.,0.,0.), hi=vec3(o.x+40.,3.05,2.6);
    vec3 tt=(mix(lo,hi,step(0.,d))-o)/d;
    float t=min(tt.x,min(tt.y,tt.z)); vec3 p=o+d*t;
    vec3 tone=mix(vec3(.60,.50,.38),vec3(.42,.47,.50),sid);
    vec3 col; float lit=1.;
    if(t==tt.y){
      if(d.y<0.){ vec2 fq=abs(fract(p.xz/.6)-.5); col=vec3(.30,.27,.24)*(1.-.35*step(.47,max(fq.x,fq.y))); }
      else { float strip=step(abs(fract(p.z/1.3)-.5),.07)*step(abs(p.x),2.1); col=mix(vec3(.50,.49,.46),vec3(1.5,1.4,1.2),strip); }
    } else {
      vec2 w=t==tt.z?vec2(p.x,p.y):vec2(p.z+7.,p.y);
      float rowH=.44, row=floor(w.y/rowH), fy=fract(w.y/rowH);
      float wd=mix(.10,.26,pkH1(vec2(row,sid*9.))), cel=floor(w.x/wd), fx=fract(w.x/wd);
      float hh=pkH1(vec2(cel+row*17.,sid*5.));
      vec3 wood=mix(vec3(.20,.14,.09),vec3(.40,.38,.35),step(.5,sid));
      vec3 item=mix(tone,.5+.5*cos(6.2831*(hh+vec3(0.,.33,.67))),.09)*mix(.45,.9,pkH1(vec2(cel,row+sid)));
      float tall=.4+.5*pkH1(vec2(cel*1.7,row));
      col=(fy<.08||fy>.08+.9*tall||hh<.14)?wood*(fy<.08?1.:.35):item*(.75+.25*smoothstep(0.,.15,fx)*smoothstep(1.,.85,fx));
      if(w.y>2.6) col=tone*.55;
      lit=.55+.45*smoothstep(0.,2.6,w.y);
    }
    // counter in the middle of the room
    { float tc=(1.2-o.z)/d.z; vec3 pc=o+d*tc; if(tc<t&&abs(mod(pc.x,4.8)-2.4)<1.2&&pc.y<.95){ col=mix(vec3(.24,.15,.09),vec3(.30,.29,.28),step(.9,pc.y))*(.8+.2*step(.05,fract(pc.x/.55))); lit=.8; } }
    float depth=clamp(t*d.z/2.6,0.,1.);
    diffuseColor.rgb=col*lit*(1.-.35*depth);
    pkRough=.8; pkNK=0.;
  `, { emit: 'totalEmissiveRadiance+=diffuseColor.rgb*.85;' });
  m.userData.noShadow = true;
  return m;
}

// Cast iron set in the paving: a slotted drain grating and a chequer-plate cover, both rusting in the pits.
export function ironwork(cover) {
  const mat = new THREE.MeshStandardMaterial({ color: srgb(0.2, 0.19, 0.18), roughness: 0.6, metalness: 0.55 });
  const m = worldSurface(mat, cover ? 'iron-cover' : 'iron-grate', cover ? `
    float far=smoothstep(.01,.05,pkPx);
    vec2 d=abs(fract(vec2(pkP.x+pkP.y,pkP.x-pkP.y)/.055)-.5);
    float tread=step(max(d.x*3.2,d.y),.36)*(1.-far)+.5*far;
    vec4 n1=texture2D(pkNoise,pkP*.9);
    vec3 col=mix(vec3(.10,.095,.09),vec3(.23,.22,.20),tread);
    col=mix(col,vec3(.24,.13,.07),smoothstep(.55,.8,n1.r)*.5);
    pkRough=.5+.3*n1.g; pkMetal=.5; pkNK=0.;
    diffuseColor.rgb=col;
  ` : `
    float far=smoothstep(.01,.05,pkPx);
    vec2 f=fract(pkP/vec2(.045,.045));
    float hole=step(.22,f.x)*step(f.x,.78)*step(.12,f.y)*step(f.y,.88)*(1.-far);
    vec4 n1=texture2D(pkNoise,pkP*.7);
    vec3 col=mix(vec3(.17,.16,.15),vec3(.25,.15,.08),smoothstep(.5,.8,n1.r)*.5);
    col=mix(col*(1.-.5*far),vec3(.012),hole);
    pkRough=.55+.3*n1.g; pkMetal=.5*(1.-hole); pkNK=0.;
    diffuseColor.rgb=col;
  `);
  m.userData.noShadow = true;
  return m;
}

// Yellow tactile guide paving: 0.3 m tiles of raised bars, scuffed grey along the middle where people walk.
export function tactilePaving() {
  const mat = new THREE.MeshStandardMaterial({ color: srgb(0.7, 0.55, 0.14), roughness: 0.8, metalness: 0 });
  const m = worldSurface(mat, 'tactile', `
    float far=smoothstep(.01,.06,pkPx);
    vec2 f=fract(pkP/.3)*.3, e=min(f,.3-f);
    float joint=pkAA(min(e.x,e.y),.004,pkPx)*(1.-far);
    float bar=smoothstep(.2,.45,abs(fract(pkP.x/.075+pkP.y/.075*0.)-.5))*(1.-far);
    vec4 n1=texture2D(pkNoise,pkP*.11), n2=texture2D(pkNoise,pkP*.7);
    vec3 col=vec3(.62,.47,.10)*(.8+.3*n1.r)*(.86+.2*bar);
    col=mix(col,vec3(.36,.33,.27),smoothstep(.45,.8,n1.g)*.55+.15*n2.r);
    col=mix(col,vec3(.12,.11,.09),joint*.8);
    pkRough=.82; pkNK=.6; pkMN.x+=(bar-.5)*.5*(1.-far);
    diffuseColor.rgb=col;
  `);
  m.userData.noShadow = true;
  return m;
}

// Small granite setts in a running bond, darker and rougher than the flags: the centre of the square.
export function settPaving(M) {
  const scan = M.stone || M.floor;
  const mat = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, roughness: 0.85, metalness: 0 });
  const m = worldSurface(mat, 'setts', `
    float far=smoothstep(.01,.06,pkPx);
    vec2 q=pkP/vec2(.2,.11); q.x+=.5*mod(floor(q.y),2.);
    vec2 id=floor(q), f=fract(q), e=min(f,1.-f)*vec2(.2,.11);
    float joint=pkAA(min(e.x,e.y),.007,pkPx)*(1.-far);
    float h=pkH1(id);
    vec4 n1=texture2D(pkNoise,pkP*.06), n2=texture2D(pkNoise,pkP*.9);
    vec3 col=mix(vec3(.17,.17,.17),vec3(.26,.25,.24),h)*(.85+.3*n1.r)*mix(vec3(1.),pkMicro(pkP/1.3,1.3),.6);
    col=mix(col,vec3(.25,.21,.18),step(.88,h)*.6);
    col=mix(col,vec3(.10,.10,.09),joint*.85);
    col=mix(col,vec3(.09,.12,.05),joint*smoothstep(.5,.75,n1.g)*.5);
    pkRough=.8+.1*(n2.g-.5); pkNK=1.;
    pkHgt=-joint*.004;
    diffuseColor.rgb=col;
  `);
  m.userData.noShadow = true;
  return m;
}
