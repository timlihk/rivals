// Small visual-only fabrication primitives in a local dock/ship frame. Going straight through add()
// keeps every single piece out of the collision builder, even when placed at the edge of the deck.
import { boxGeo, cylGeo, rodGeo, beamGeo } from './geo.js';

export function fixture(builder, x, y, z, yaw=0, scale=1) {
  const add=(mat,g)=>{
    g.scale(scale,scale,scale);
    if(yaw) g.rotateY(yaw);
    g.translate(x,y,z); builder.add(mat,g);
  };
  const box=(mat,px,py,pz,w,h,d,bevel=0)=>add(mat,boxGeo(w,h,d,bevel,0,0,0,true).translate(px,py,pz));
  const cylinder=(mat,px,py,pz,top,bottom,h,steps=16)=>add(mat,cylGeo(top,bottom,h,steps).translate(px,py,pz));
  const beam=(mat,a,b,w,h=w)=>add(mat,beamGeo(...a,...b,w,h));
  const pipe=(mat,a,b,r,seg=8)=>add(mat,rodGeo(...a,...b,r,seg));
  const wire=(mat,a,b,sag,r)=>{
    let start=a;
    for(let j=1;j<=8;j++){
      const t=j/8, end=a.map((v,i)=>v+(b[i]-v)*t-(i===1 ? 4*t*(1-t)*sag : 0));
      pipe(mat,start,end,r,5); start=end;
    }
  };
  const rail=(mat,a,b)=>{
    const [x,y,z]=a,[ex,,ez]=b, bays=Math.ceil(Math.hypot(ex-x,ez-z)/1.5);
    for(const h of [.54,1.02]) pipe(mat,[x,y+h,z],[ex,y+h,ez],.036);
    for(let j=0;j<=bays;j++){const t=j/bays,px=x+(ex-x)*t,pz=z+(ez-z)*t;pipe(mat,[px,y,pz],[px,y+1.02,pz],.033);}
  };
  return { add,box,cylinder,beam,pipe,wire,rail };
}
