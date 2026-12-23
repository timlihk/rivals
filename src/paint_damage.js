// One paint-damage model for painted steel, shared by any shader that has the world-space noise of
// src/surface_weathering.js (ph, pn). Coordinates are metres on the face: x along it, y up.
//   paintDamage(p, amount, aa) -> x chip (bare primer and rust in the middle), y rust halo round a chip,
//                                 z rust run dripping below a chip, w scratch
// Chips come in clusters (a slow field decides where the knocks landed), each with a ragged outline; the halo
// is the paint that has lifted round it; the run starts at the chip's lower lip and thins out downward.
// paintWorn(base, d, fleck) applies it; `amount` 0..1 scales how much of the face is hit. Fine terms fade with
// the pixel footprint `aa` (metres per pixel), so a far face keeps only the stains.
// To use on another map: include paintDamageGLSL after the noise, call paintDamage with face metres, then
// paintWorn on the diffuse colour and paintRough on the roughness (see src/pier_finish.js).
export const PAINT = Object.freeze({ cell: .21, chance: .34, radius: [.012, .05], run: [.25, .9], scratchRow: .085 });
const f = (n) => n.toFixed(3);
export const paintDamageGLSL = `
vec4 paintDamage(vec2 p,float amount,float aa){
  float cluster=smoothstep(.56,.80,pn(p*.62+vec2(3.1,7.7))+.22*(pn(p*2.3)-.5))*amount;
  float fine=1.-smoothstep(.004,.02,aa), chip=0., halo=0., run=0.;
  vec2 q=p/${f(PAINT.cell)}, id=floor(q);
  // this cell and the one above it: a chip up there drips into this one
  for(int k=0;k<2;k++){
    vec2 c=id+vec2(0.,float(k)), h=vec2(ph(c+17.),ph(c+41.));
    float on=step(1.-${f(PAINT.chance)}*cluster,ph(c+5.));
    vec2 d=(q-c-(.25+.5*h))*${f(PAINT.cell)};
    float r=mix(${f(PAINT.radius[0])},${f(PAINT.radius[1])},h.x*h.y), rag=r*(.75+.5*pn(p*46.+c));
    float dist=length(d*vec2(1.+.9*h.y,1.6-.9*h.y));
    if(k==0){
      chip=on*(1.-smoothstep(rag*.72,rag,dist))*fine;
      halo=on*(1.-smoothstep(rag,rag*2.6,dist));
    }
    float len=mix(${f(PAINT.run[0])},${f(PAINT.run[1])},h.y)*${f(PAINT.cell)}*2.;
    float lane=1.-smoothstep(r*.25,r*.85,abs(d.x+.006*(pn(vec2(p.y*17.,c.x))-.5)));
    run=max(run,on*lane*step(d.y,0.)*exp(d.y/len*2.2)*(1.-smoothstep(len*.7,len,-d.y)));
  }
  // scratches: long shallow strokes where something was dragged along the face
  vec2 s=vec2(p.x*.55+p.y*.31,p.y/${f(PAINT.scratchRow)}+.9*sin(p.x*.7)), si=floor(s);
  float sh=ph(si+71.), sl=abs(fract(s.y)-(.3+.4*sh)-.08*sin(s.x*7.+sh*40.))*${f(PAINT.scratchRow)};
  float span=smoothstep(.0,.12,fract(s.x)-.1*sh)*(1.-smoothstep(.5+.4*sh,.62+.4*sh,fract(s.x)));
  float scratch=step(1.-.09*cluster-.012*amount,sh)*(1.-smoothstep(.0012,.0012+max(aa,.0006),sl))*span*fine;
  return vec4(chip,halo,run,scratch);
}
vec3 paintWorn(vec3 base,vec4 d,float fleck){
  vec3 rust=mix(vec3(.045,.021,.012),vec3(.135,.058,.026),fleck);
  base*=mix(vec3(1.),vec3(.60,.46,.36),max(d.y*.5,d.z*.6));   // lifted paint and the run stain it brown
  base=mix(base,mix(mix(vec3(.028,.021,.018),rust,.45),vec3(.16,.155,.145),smoothstep(.7,.95,fleck)*.5),d.x*.94); // primer and rust in the chip
  return mix(base,mix(base*1.25+.03,rust*1.3,step(.5,fleck)),d.w*.6);          // a scratch shows bright metal or rust
}
float paintRough(float r,vec4 d){ return mix(mix(r,.80,max(d.x,max(d.y*.5,d.z*.7))),.30,d.w); }
`;
