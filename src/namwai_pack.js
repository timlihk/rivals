// Packed house materials of Nam Wai. A village of forty houses drew a mesh for every paint colour, frame colour,
// gate colour, tank colour and stain colour. Here one material per finish (painted render, tile, brick, stain film,
// sheet) draws them all: the geometry carries, in place of UVs it never used, a colour and a variant per face
// (uv.x: 15-bit sRGB colour; uv.y: variant number + the house's age 0..1), so every house can have its own shade,
// age and upkeep, and steel, aluminium, plastic and shutters ride in the painted-render batch. The surface bodies
// are the shared ones of src/namwai_surface.js with a head and a tail added (kinds pk*, drawn only on this map).
import { bodies } from './namwai_surface.js';
import { nwMat } from './namwai_mats.js';
import { Quads, Tagged } from './namwai_quads.js';
import { setWetClass } from './weather_surface.js';
import { NW_RENDER, nwReal } from './namwai_real.js';

const HEAD = (own) => `float nwVar=0.,nwAge=.4;vec4 nwQ=nwP;vec3 nwEmit=V3(0.),nwPc=dC.rgb;
if(nwK>.5){nwPc=nwCol(nwUV.x);dC.rgb=nwPc;nwVar=floor(nwUV.y+.001);nwAge=nwUV.y-nwVar;nwQ.w=fract(nwUV.x*.01371+nwAge*3.7);${own}}
`;
const aged = (body) => body.replace(/nwP\b/g, 'nwQ').replace('base*=1.-.6*crack;', 'base*=1.-.2*crack;').replace('vec3 W=nwWeather(nwSt,nwAbove,nwBelow,nwN);', 'vec3 W=nwWeather(nwSt,nwAbove,nwBelow,nwN);W*=nwK>.5?mix(.32,.85,nwAge):1.;W.y*=nwK>.5?.42:1.;');

// Variants of the painted-render batch (uv.y integer part): 0 wall paint, 1 gloss paint on steel, 2 aluminium and
// galvanised steel, 3 roller-shutter slats, 4 plastic (pipes, casings), 5 a lit lamp lens, 6 matte (terracotta,
// timber, dark recess), 7 a painted skirting band, 8 cement and cast trim, 9 tinted balcony glass.
export const VAR = { wall: 0, steel: 1, alu: 2, shutter: 3, plastic: 4, lamp: 5, matte: 6, skirt: 7, cement: 8, bglass: 9 };
bodies.pkplaster = HEAD('nwQ.x=(nwVar<.5||abs(nwVar-7.)<.5)?mix(.12,.68,nwAge):0.;') +
  `if(nwK<.5||nwVar<.5||abs(nwVar-7.)<.5){` + aged(bodies.plaster) + NW_RENDER + `
if(nwK>.5){
if(nwVar<.5){
float hiF=ss(2.5,8.,nwAbove)*(.3+.7*max(dot(nwN.xz,normalize(nwSun.xz)),0.))*nwAge;
dC.rgb=mix(dC.rgb,V3(dot(dC.rgb,V3(.34)))*1.10+.015,.4*hiF);
vec2 rp=nwPatch(nwSt+nwQ.w*31.,V2(3.3,2.1),nwQ.w*7.,.05+.14*nwAge);
vec3 pt=mix(nwPc*1.06,V3(.62,.60,.56),step(.55,fract(nwQ.w*13.+floor(nwSt.x/3.3+nwQ.w*7.)*.37)))*(.86+.18*pf(nwSt*2.));
dC.rgb=mix(dC.rgb,pt,rp.x*.55*ss(.25,.6,nwAbove));dC.rgb*=1.-.20*rp.y;
float ej=abs(fract(nwSu/4.6+nwQ.w)-.5)*4.6;dC.rgb*=1.-.38*(1.-ss(.004,.007+nwPix,ej))*step(.35,nwAge)*ss(.7,.4,abs(nwN.y));nwHt-=.002*(1.-ss(.004,.01,ej))*step(.35,nwAge)*nwNear;
}else{
if(wetFx.x>1.5&&nwPix<.012){vec4 dmg=paintDamage(nwSt+nwQ.w*3.,(.34+.48*nwAge)*(1.-abs(nwN.y)),nwPix);dC.rgb=paintWorn(dC.rgb,dmg,pn(nwSt*60.));nwRough=paintRough(nwRough,dmg);nwHt-=.0005*dmg.x*nwNear;}
}}}else if(nwVar<6.5){
float g2=pn(nwSt*60.),m2=pf(nwSt*1.7+nwQ.w*9.),lowR=exp(-max(nwAbove,0.)/.5);
vec3 mc=nwPc*(.84+.26*m2);nwHt=.0003*g2*nwNear;
if(nwVar<1.5){if(nwPix<.012){vec4 dmg=paintDamage(nwSt+nwQ.w*7.,clamp(.42+.52*nwAge+.25*lowR,0.,1.)*(1.-abs(nwN.y)),nwPix);mc=paintWorn(mc,dmg,g2);nwRough=paintRough(.40,dmg);nwHt-=.0005*dmg.x*nwNear;}else{nwRough=.44;}}
else if(nwVar<2.5){mc=nwPc*(.74+.3*pf(V2(nwSu*3.,nwPos.y*40.)+nwQ.w))*(1.-.3*ss(.5,.8,m2)*nwAge);nwRough=.36+.2*m2;}
else if(nwVar<3.5){float sl=fract(nwPos.y/.075),rib=ss(0.,.3,sl)*ss(1.,.6,sl);
mc=nwPc*(.52+.5*rib)*(.8+.3*m2)*(1.-.4*ss(.45,.75,pf(V2(nwSu*9.,nwPos.y*.7)+nwQ.w))*nwAge);
if(nwPix<.012){vec4 dmg=paintDamage(V2(nwSu,nwPos.y)+nwQ.w*5.,(.40+.55*nwAge)*(1.-abs(nwN.y)),nwPix);mc=paintWorn(mc,dmg,g2);nwHt=.006*rib*nwNear-.0005*dmg.x*nwNear;nwRough=paintRough(.50,dmg);}else{nwHt=.006*rib*nwNear;nwRough=.50;}}
else if(nwVar<4.5){mc*=1.-.35*ss(.5,.8,pf(V2(nwSu*13.,nwPos.y*1.1)+nwQ.w*3.))*(.3+.7*nwAge);nwRough=.55;}
else if(nwVar<5.5){mc=nwPc;nwEmit=nwPc*2.6;nwRough=.3;}
else{mc=nwPc*(.7+.45*m2)*(.9+.2*g2);nwRough=.92;}
dC.rgb=mc;
}else if(nwVar<8.5){
vec3 W=nwWeather(nwSt,nwAbove,nwBelow,nwN)*mix(.4,1.15,nwAge);
float g2=pn(nwSt*85.),m2=pf(nwSt*1.1+nwQ.w*5.),po=ss(.70,.86,g2)*nwNear;
vec3 mc=nwPc*(.62+.52*m2+.14*g2)*(1.-.3*po);
mc*=1.-.5*W.x;mc=mix(mc,V3(.040,.055,.026)*(.7+.6*g2),W.y*.55);mc*=1.-.35*exp(-max(nwAbove,0.)/.25);
dC.rgb=mc;nwRough=clamp(.82+.14*(m2-.5),.4,1.);nwHt=(.0005*g2-.001*po)*nwNear;
}else{
float bf=pow(1.-clamp(abs(dot(nwN,normalize(vViewPosition))),0.,1.),3.5);
dC.rgb=mix(nwPc*.68,V3(.38,.52,.50),bf*.72);nwRough=.05;nwHt=0.;
}`;
// Tile variants: fine HK mosaic/ceramic tiles: 0 55 mm square, 1 95 x 48 mm finger tile, 2 42 mm mosaic, 3 75 mm square.
bodies.pktile = HEAD('nwQ.xy=nwVar<.5?V2(.055):nwVar<1.5?V2(.095,.048):nwVar<2.5?V2(.042):V2(.075);') +
  aged(bodies.tile)
    .replace('vec3 base=dC.rgb*(.84+.26*tid*vis+.12*pf(nwSt*.5));', 'vec3 base=dC.rgb*(.92+.14*tid*vis+.08*pf(nwSt*.5));')
    .replace('float gone=step(tid,.06)*mend', 'float gone=step(tid,.015)*mend')
    .replace('vec3 grout=V3(.33,.32,.29)*(.6+.5*grain)*(1.-.5*W.z);', 'vec3 grout=mix(base*.76,V3(.52,.51,.48),.45)*(.82+.3*grain)*(1.-.3*W.z);');
bodies.pkbrick = HEAD('') + aged(bodies.brick);

// Films on the walls. uv.x: 0..1 across + 2 x kind; uv.y: 0 where the film is strongest, 1 where it has faded out.
export const FILM_KIND = { dirt: 0, rust: 1, algae: 2, shade: 3, lime: 4, line: 5 };
bodies.pkfilm = `
float fk=floor(nwUV.x*.5+.001),fx=nwUV.x-2.*fk,sv=nwUV.y;
float sn=pf(V2(nwSt.x*11.,nwSt.y*.9)+fk),sn2=pf(V2(nwSt.x*31.,nwSt.y*1.7)+3.);
float edge=ss(.5,.12,abs(fx-.5)+(sn-.5)*.45),top=ss(0.,.06,sv),fall=(1.-sv)*(1.-sv),fa=0.;
vec3 fc=V3(.05,.045,.035);
if(fk<.5)fa=fall*edge*top*(.40+.55*sn);
else if(fk<1.5){fc=V3(.20,.09,.035);fa=fall*edge*top*(.45+.5*sn);}
else if(fk<2.5){fc=V3(.035,.062,.026)*(.6+.8*sn2);fa=(1.-sv*sv)*ss(.5,.25,abs(fx-.5)+(sn-.5)*.4)*ss(.30,.62,sn*.55+sn2*.5)*.92;}
else if(fk<3.5){fc=V3(.010,.012,.018);fa=fall*.66*ss(0.,.03,fx)*ss(1.,.97,fx);}
else if(fk<4.5){fc=V3(.60,.59,.54);fa=(1.-sv)*edge*top*(.2+.55*sn2);}
else{fc=V3(.028,.028,.03);fa=.9;}
dC=vec4(fc*(.7+.6*sn),fa*nwP.x);nwRough=.92;`;

// Sheets. uv.x: metres along the eave; uv.y: 0 (wall) .. 1 (lip) + 2 x kind. Kinds 0-5 canvas (odd ones striped),
// 6-9 corrugated sheet: galvanised, green paint, red oxide, pale fibreglass; 10-11 Spanish-tile mansard eave skirt.
export const SHEET_KIND = { canvas: 0, corr: 6, tileRed: 10, tileTerra: 11 };
bodies.pksheet = `
float ak=floor(nwUV.y*.5+.001),av=nwUV.y-2.*ak,am=pf(nwPos.xz*1.7+ak),ag=pn(nwPos.xz*300.);vec3 base;
if(ak<5.5){
vec3 ac=ak<.5?V3(.020,.095,.050):ak<1.5?V3(.033,.073,.18):ak<2.5?V3(.26,.033,.022):ak<3.5?V3(.42,.36,.17):ak<4.5?V3(.10,.16,.24):V3(.30,.30,.27);
float as=mod(ak,2.)>.5?step(.5,fract(nwUV.x/.16)):0.;
base=mix(ac,V3(.57,.54,.46),as*.85)*(.7+.5*am);
BL(V3(.42,.40,.34),.42*pf(nwPos.xz*.6));
base*=1.-.5*ss(.45,1.,av)*pf(V2(nwUV.x*7.,2.));
nwRough=.85;nwHt=.0006*ag*nwNear;
}else if(ak<9.5){
vec3 ac=ak<6.5?V3(.33,.35,.36):ak<7.5?V3(.045,.13,.085):ak<8.5?V3(.20,.062,.040):V3(.30,.40,.36);
float rb=cos(nwUV.x*82.67),rib=.5+.5*rb,rs=ss(.70-.3*av,.84-.3*av,pf(V2(nwUV.x*3.,av*2.3)+ak)+.16*(ag-.5))*step(ak,8.5);
base=ac*(.62+.42*rib)*(.78+.34*am);
base*=1.-.3*ss(.5,.8,pf(V2(nwUV.x*17.,av*.8)+ak*3.));
BL(V3(.19,.085,.035)*(.7+.6*ag),rs);
nwRough=mix(ak<6.5?.42:.6,.92,rs);nwHt=.008*rb*nwNear;
if(ak>6.5&&ak<8.5&&nwPix<.012){vec2 sp=V2(nwUV.x,av*1.4);vec4 dmg=paintDamage(sp+ak*3.1,.72,length(fwidth(sp)));base=paintWorn(base,dmg,ag);nwRough=paintRough(nwRough,dmg);}
}else{
vec3 ac=ak<10.5?V3(.30,.048,.052):V3(.42,.12,.070);
float rb=pow(abs(sin(nwUV.x*15.7)),.65),cr=fract(av*4.2),lap=ss(0.,.14,cr);
base=ac*(.58+.48*rb)*(.72+.36*lap)*(.85+.24*am);
float moss=ss(.55,.8,pf(V2(nwUV.x*2.1,av*3.)+ak));
BL(V3(.045,.055,.030),moss*.45*(1.-rb*.5));
nwRough=mix(.26,.64,moss);nwHt=.011*rb*nwNear;
}
dC.rgb=base;`;

const c01 = (v) => Math.min(1, Math.max(0, v));
// sRGB triple -> the 15-bit colour a packed face carries
export const pk = (rgb) => (Math.round(c01(rgb[0]) * 31) << 10) | (Math.round(c01(rgb[1]) * 31) << 5) | Math.round(c01(rgb[2]) * 31);

const lin = (rgb) => rgb.map((v) => { const x = c01(v); return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
// what the mirror shows a sheet kind as (the shader's own palette, near enough)
const SHEET_TONE = [[0.02, 0.1, 0.05], [0.03, 0.07, 0.18], [0.26, 0.03, 0.02], [0.42, 0.36, 0.17], [0.1, 0.16, 0.24], [0.3, 0.3, 0.27], [0.3, 0.32, 0.33], [0.05, 0.13, 0.09], [0.2, 0.06, 0.04], [0.3, 0.4, 0.36], [0.30, 0.05, 0.05], [0.42, 0.12, 0.07]];
const CELL = [48, 26], SPLIT = new Set(['pkplaster', 'concrete']);
const FILM = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
const TONES = { mirrorTones: true };
const UNSEEN = { noShadow: true, noAOMesh: true, giHooked: true };

// The batches of one build. q(name) is what the house builders always asked for (a named material's quads);
// the names of the old separate paints now resolve to a face colour and variant in a packed batch (`alias`).
// paint / tile / brick / film / sheet hand out a packed batch directly. age: the current house's, 0..0.98.
export class Batches {
  constructor(legacy, alias) {
    this.legacy = legacy; this.alias = alias; this.Q = {}; this.age = 0.4; this.cell = '@';
    this.mats = {
      pkplaster: nwReal(nwMat('pkplaster', [1, 1, 1], [0.7, 0, 1, 0], { k: 1, userData: TONES }), 'pkplaster'),
      pktile: nwMat('pktile', [1, 1, 1], [0.1, 0.1, 1, 0], { k: 1, userData: TONES }),
      pkbrick: nwMat('pkbrick', [1, 1, 1], [0, 0, 1, 0], { k: 1, userData: TONES }),
      pkfilm: nwMat('pkfilm', [1, 1, 1], [1, 0, 1, 0], { std: FILM, userData: UNSEEN }),
      pksheet: nwMat('pksheet', [1, 1, 1], [0, 0, 1, 0], { std: { side: 2 }, userData: TONES }),
    };
    for (const k of ['pkplaster', 'pktile', 'pkbrick', 'pksheet']) setWetClass(this.mats[k], 0.55, 0);
  }
  // The heavy batches are kept per block of the village (at(x, z) says where the current house stands), so that
  // the camera culls the houses behind it instead of drawing every window of the village in every frame.
  at(x, z) { this.cell = '@' + Math.floor((x + 96) / CELL[0]) + (z < CELL[1] ? 'a' : 'b'); }
  raw(name, k = 1) { const key = SPLIT.has(name) ? name + this.cell : name; return this.Q[key] || (this.Q[key] = new Quads(k)); }
  packed(kind, rgb, v = 0) { return new Tagged(this.raw(kind), [pk(rgb), v + this.age], null, lin(rgb)); }
  paint(rgb, v = 0) { return this.packed('pkplaster', rgb, v); }
  tile(rgb, v = 0) { return this.packed('pktile', rgb, v); }
  brick(rgb) { return this.packed('pkbrick', rgb, 0); }
  wall(finish, rgb, v = 0) { return finish === 'tile' ? this.tile(rgb, v) : finish === 'brick' ? this.brick(rgb) : this.paint(rgb, v); }
  film(kind) { return new Tagged(this.raw('pkfilm'), null, [2 * kind, 0]); }
  sheet(kind) { return new Tagged(this.raw('pksheet'), null, [0, 2 * kind], SHEET_TONE[kind] || SHEET_TONE[5]); }
  q(name) {
    const a = this.alias[name];
    if (!a) return this.raw(name, this.legacy.uv ? this.legacy.uv(name) : 1);
    return a[0] === 'pkfilm' ? this.film(a[1]) : a[0] === 'pksheet' ? this.sheet(a[1]) : this.packed(a[0], a[1], a[2]);
  }
  flush(b) {
    for (const [name, g] of Object.entries(this.Q)) if (!g.empty) {
      const [m, cell] = name.split('@'), mat = this.mats[m] || this.legacy.mats[m];
      if (cell && b._addMesh) b._addMesh(g.geo(), mat); else b.add(mat, g.geo()); // a block's batch stays a mesh of its own
    }
  }
}
