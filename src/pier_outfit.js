// Bind-pose water beads. A cell holds one off-centre lens, with a size distribution and dry cells.
export const pierDamp={value:0};
export const droplets=`
uniform float pierDamp;
float pierBead(vec2 p) {
  vec2 id=floor(p),f=fract(p);
  vec3 n=fract(vec3(id.xyx)*vec3(.1031,.1030,.0973));n+=dot(n,n.yzx+33.33);
  vec3 h=fract((n.xxy+n.yzz)*n.zyx);
  vec2 d=(f-(.24+.52*h.xy))*vec2(1.,.86);float r=.055+.165*h.z*h.z;
  return (1.-smoothstep(r*.28,r+.015,length(d)))*step(.43,h.y);
}`;
