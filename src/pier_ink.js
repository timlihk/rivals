// Runtime glyph coverage only. The surface shader prints this mask into the steel/wood BRDF,
// so a stencil follows the flutes, flakes with the paint and takes the same light as its panel.
import * as THREE from 'three';
let texture;
export function pierInk() {
  if(texture) return texture;
  const c=document.createElement('canvas');c.width=1024;c.height=512;
  const g=c.getContext('2d');
  g.fillStyle='#000';g.fillRect(0,0,c.width,c.height); g.fillStyle='#fff';
  const label=(str,x,y,size,font='Helvetica Neue',weight='bold')=>{
    g.font=weight+' '+size+'px "'+font+'",sans-serif';g.fillText(str,x,y);
  };
  // Company device: three offset slips stepping down to the waterline.
  for(let i=0;i<3;i++){
    g.beginPath();g.moveTo(30+i*13,30+i*27);g.lineTo(139+i*13,30+i*27);
    g.lineTo(119+i*13,49+i*27);g.lineTo(10+i*13,49+i*27);g.fill();
  }
  label('SOUND LINE',191,98,92);
  label('COASTAL  /  FREIGHT',193,130,24,'Menlo');
  label('N S L   7 6 4 2',22,220,41,'Menlo');label('22G1',22,271,36,'Menlo');
  for(const [i,v] of ['MAX. GROSS     30 480 KG','TARE            2 180 KG','NET            28 300 KG','CU. CAP.         33.2 M3'].entries()) label(v,22,316+i*29,21,'Menlo');
  label('TIDEMARK',608,206,56,'Helvetica Neue','900');
  label('07',650,405,212,'Helvetica Neue','900');
  // bay numbers for the deck
  for(const [i,v] of ['12','14','31'].entries()) label(v,772+i*84,503,62,'Helvetica Neue','900');
  label('NORTH WHARF',25,489,58);
  label('PORT SURVEY',555,465,24,'Menlo');
  label('WORKSHOP CHECK   07',555,484,12,'Menlo');
  label('INSPECTED   12  24',555,502,12,'Menlo');
  texture=new THREE.CanvasTexture(c);texture.anisotropy=4;
  return texture;
}

export const cargoInk=`
{
  vec2 unit=(pierUV-vec2(16.36,1.48))/vec2(3.75,.58);
  float brand=0.;
  if(all(greaterThan(unit,vec2(0))) && all(lessThan(unit,vec2(1)))) brand=texture2D(pierInk,vec2(unit.x,1.-(1.-unit.y)*.29)).r;
  vec2 small=(pierUV-vec2(32.10,.95))/vec2(.82,.57);
  float code=0.;
  if(all(greaterThan(small,vec2(0))) && all(lessThan(small,vec2(1)))) code=texture2D(pierInk,vec2(small.x*.565,.67-(1.-small.y)*.49)).r;
  // Low-mounted survey plate, held by four bright fasteners. UVs are in physical metres.
  vec2 plate=(pierUV-vec2(20.54,.38))/vec2(.49,.174);
  if(all(greaterThan(plate,vec2(0.))) && all(lessThan(plate,vec2(1.)))) {
    float edge=min(min(plate.x,1.-plate.x),min(plate.y,1.-plate.y));
    vec2 eye=min(plate,1.-plate)*vec2(.49,.174)-vec2(.016,.014);
    float bolt=lineAA(length(eye),.003,length(fwidth(pierUV))*.4);
    float lettering=texture2D(pierInk,vec2(.526+plate.x*.251,.018+plate.y*.13)).r;
    diffuseColor.rgb=mix(vec3(.18,.19,.18),vec3(.024,.031,.029),lettering)+bolt*.16;
    diffuseColor.rgb*=.6+.4*smoothstep(0.,.04,edge);
    pierRough=.45;
  }
  float ink=max(brand,code);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.52,.51,.43),ink*clamp(1.-rust*1.4-.45*smoothstep(.44,.76,fleck),0.,1.)*.66);
}`;

// Local metre UVs on each packing-case body keep its steel strapping continuous across the lid.
export const crateInk=`
if(pierUV.x>14.){
  vec2 q=pierUV-vec2(16.,0.);
  float band=lineAA(abs(abs(q.x)-.255),.014,fwidth(q.x));
  float rolled=lineAA(abs(abs(abs(q.x)-.255)-.013),.0016,fwidth(q.x));
  float pitting=pn(vWPosAO.xz*87.+vWPosAO.y*79.);
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.032,.040,.039),vec3(.167,.097,.046),smoothstep(.56,.85,pitting))+rolled*.040,band);
  pierRough=mix(pierRough,.42+.22*pitting,band);
  vec2 label=(q-vec2(-.192,-.072))/vec2(.38,.169);
  if(all(greaterThan(label,vec2(0.))) && all(lessThan(label,vec2(1.)))){
    float stencil=texture2D(pierInk,vec2(label.x*.565,.67-(1.-label.y)*.49)).r;
    diffuseColor.rgb*=1.-stencil*(.79-.28*grain.r);
  }
}`;
