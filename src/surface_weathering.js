// Seamless world-space fields for wear, grain and differences in soil moisture.
export const wearField = `
float ph(vec2 p){vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787)); a+=dot(a,a.yzx+19.19);return fract((a.x+a.y)*a.z);}
float pn(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
return mix(mix(ph(i),ph(i+vec2(1,0)),f.x),mix(ph(i+vec2(0,1)),ph(i+1.),f.x),f.y);}
float pf(vec2 p){return .56*pn(p)+.28*pn(p*2.1+8.)+.16*pn(p*4.23-13.);}
`;
