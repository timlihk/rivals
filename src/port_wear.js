// Container Port, marks of use (GLSL for the scan layers of src/port_real.js; no texture is read):
//   yard   the concrete apron: every 4 m bay its own tone and a few re-laid darker, traffic routes worn dark, tyre
//          arcs where tractors turned, oil and hydraulic drips with a sheen, damp standing in the lows
//   hull   a ship's side: strakes of plate with welded seams and staggered butts, each plate its own tone, rust
//          weeping under the seams and running from the scuppers, black fender scuffs at the height of the quay
// Both are functions of world position only, so host, guest and every tier draw the same marks.
const f = (v) => { const t = String(+(+v).toFixed(5)); return /[.e]/.test(t) ? t : t + '.0'; };

export const YARD_WEAR = Object.freeze({
  bay: 4, relaid: 0.88, tone: [0.86, 1.1],            // slab size (the library floor's joints), share re-laid, tone range
  traffic: 0.24, arcs: [17, 23], track: 1.9, rubber: 0.85, // darkening of the routes; turning-circle cells (m); track gauge; mark strength
  oil: { cell: 4.3, share: 0.6, dark: 0.62, gloss: 0.2 },
  damp: { dark: 0.36, gloss: 0.07, share: 0.62 },
});
export const HULL_WEAR = Object.freeze({
  strake: 2.4, plate: 9.6, seam: 0.3, tone: [0.93, 1.06], // strake height, plate length (m), seam darkening, plate tone range
  weep: 0.6, runs: { every: 5.5, share: 0.7, k: 0.8 }, scuff: { y: -0.2, h: 0.9, k: 0.6 }, rust: [0.15, 0.07, 0.03],
  tide: { y: -2.1, h: 0.75, k: 0.7, weed: [0.03, 0.045, 0.028] }, // the waterline (PORT water level), height of the stained band
});

export function yardWear(Y = YARD_WEAR) {
  return {
    tag: 'yardwear',
    decl: `
float ptWet=0.,ptOil=0.,ptRub=0.;
float ptArc(vec2 p,float cell,float size){
  vec2 id=floor(p/size), c=(id+.5+(vec2(slHash(id+cell),slHash(id+cell+7.))-.5)*.8)*size;
  float R=size*(.26+.3*slHash(id+cell+3.)), d=length(p-c);
  float tr=max(1.-smoothstep(0.,.14,abs(d-R)-.19),1.-smoothstep(0.,.14,abs(d-R-${f(Y.track)})-.19));
  float a=fract(atan(p.y-c.y,p.x-c.x)/6.2832+.5-slHash(id+cell+5.));
  return tr*smoothstep(0.,.05,a)*(1.-smoothstep(.28,.42,a))*step(.3,slHash(id+cell+9.)); }
void ptYardWear(vec2 p,inout vec3 col){
  float n1=slNoise(p*.11+3.), n2=slNoise(p*.47+9.), n3=slNoise(p*2.3);
  vec2 bay=floor(p/${f(Y.bay)}+.5);
  col*=mix(${f(Y.tone[0])},${f(Y.tone[1])},slHash(bay+3.7))*(1.-.2*step(${f(Y.relaid)},slHash(bay+11.3)));
  col*=1.-${f(Y.traffic)}*smoothstep(.45,.75,n1)*(.6+.4*n2);
  ptRub=max(ptArc(p,0.,${f(Y.arcs[0])}),ptArc(p+31.7,13.,${f(Y.arcs[1])}))*(.5+.5*n3)*(.45+.55*n2);
  col=mix(col,vec3(.018,.018,.02),ptRub*${f(Y.rubber)});
  vec2 oc=floor(p/${f(Y.oil.cell)}), op=(oc+.2+.6*vec2(slHash(oc+1.3),slHash(oc+8.1)))*${f(Y.oil.cell)};
  float od=length(p-op)/(.3+1.1*slHash(oc+4.4)*slHash(oc+2.2));
  ptOil=(1.-smoothstep(.45,1.,od+.4*n3))*step(${f(1 - Y.oil.share)},slHash(oc+6.6));
  col*=1.-${f(Y.oil.dark)}*ptOil;
  ptWet=smoothstep(${f(Y.damp.share)},${f(Y.damp.share + 0.16)},slNoise(p*.19+41.)*.75+n2*.25);
  col*=1.-${f(Y.damp.dark)}*ptWet; }`,
    colour: 'if(slUp>.5){ ptYardWear(vWPosAO.xz,diffuseColor.rgb); slNK*=1.-.85*ptWet; }',
    rough: `roughnessFactor=mix(mix(mix(roughnessFactor,.6,ptRub*.5),${f(Y.oil.gloss)},ptOil*.7),${f(Y.damp.gloss)},ptWet*.9);`,
  };
}

export function hullWear(H = HULL_WEAR) {
  return {
    tag: 'hullwear',
    decl: 'float ptHullRust=0.;',
    colour: `if(slUp<.5){ vec2 m=slM; float y=m.y, sk=floor(y/${f(H.strake)}), fy=fract(y/${f(H.strake)}), aa=fwidth(y)+fwidth(m.x)+1e-4;
  float u=m.x/${f(H.plate)}+sk*.37, fu=fract(u), far=1.-smoothstep(.02,.12,aa);
  float sd=min(fy,1.-fy)*${f(H.strake)}, bd=min(fu,1.-fu)*${f(H.plate)};
  float seam=max(1.-smoothstep(.012,.012+aa,sd),1.-smoothstep(.012,.012+aa,bd))*far;
  diffuseColor.rgb*=mix(${f(H.tone[0])},${f(H.tone[1])},slHash(vec2(floor(u),sk)))*(1.-${f(H.seam)}*seam);
  float weep=smoothstep(.5,.9,slNoise(vec2(m.x*1.7,sk*5.3)))*(1.-smoothstep(0.,1.5,(1.-fy)*${f(H.strake)}))*${f(H.weep)};
  float sc=floor(m.x/${f(H.runs.every)}+.3), sx=(fract(m.x/${f(H.runs.every)}+.3)-.5)*${f(H.runs.every)};
  float run=(1.-smoothstep(.03,.1+.26*slNoise(vec2(sc*3.1,y*.8)),abs(sx+.35*slNoise(vec2(sc*7.,y*.45)))))*smoothstep(-1.5,5.6,y)*step(${f(1 - H.runs.share)},slHash(vec2(sc,2.)))*${f(H.runs.k)};
  ptHullRust=max(weep,run)*(.6+.4*slNoise(m*vec2(9.,1.3)));
  diffuseColor.rgb=mix(diffuseColor.rgb,${`vec3(${H.rust.map(f).join(',')})`},ptHullRust);
  float scuff=(1.-smoothstep(0.,${f(H.scuff.h)},abs(y-(${f(H.scuff.y)}))))*smoothstep(.42,.7,slNoise(m*vec2(.25,3.)+7.));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.02),scuff*${f(H.scuff.k)});
  float tide=(1.-smoothstep(${f(H.tide.y + 0.12)},${f(H.tide.y + H.tide.h)},y+.2*slNoise(vec2(m.x*.6,3.))))*${f(H.tide.k)};
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(${H.tide.weed.map(f).join(',')}),tide); ptHullRust=max(ptHullRust,tide*.6); }`,
    rough: 'roughnessFactor=mix(roughnessFactor,.95,ptHullRust); metalnessFactor*=1.-ptHullRust;',
  };
}

// A layer with marks of use laid over it: the marks run after the layer's own colour and roughness.
export function withWear(layer, wear) {
  return {
    ...layer, tag: layer.tag + '+' + wear.tag,
    decl: (layer.decl || '') + wear.decl,
    colour: (layer.colour || '') + '\n' + wear.colour,
    rough: (layer.rough || '') + '\n' + wear.rough,
  };
}
