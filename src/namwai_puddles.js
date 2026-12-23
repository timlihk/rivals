// CPU contact masks for the ground, lane and road films drawn by namwai_surface.js.
// The hash in surface_weathering.js needs shader precision: its last product is large enough
// that rounding before taking the fractional part changes the placement of the wet patches.
import { DataUtils } from 'three';
import { NW_SITE } from './namwai_site.js';

const fract = x => x - Math.floor(x), f = Math.fround;
const mix = (a, b, t) => a + (b - a) * t;
function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function hash(x, z) {
  const a = fract(f(x * f(.1031))), b = fract(f(z * f(.11369))), c = fract(f(x * f(.13787)));
  const dot = f(f(f(a * f(b + f(19.19))) + f(b * f(c + f(19.19)))) + f(c * f(a + f(19.19))));
  return fract(f(f(f(a + dot) + f(b + dot)) * f(c + dot)));
}

function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = smooth(0, 1, x - i), v = smooth(0, 1, z - j);
  return mix(mix(hash(i,j), hash(i+1,j), u), mix(hash(i,j+1), hash(i+1,j+1), u), v);
}

function field(x, z, scale, offset = 0) {
  x = x * scale + offset; z = z * scale + offset;
  return .56 * noise(x,z) + .28 * noise(x*2.1+8,z*2.1+8) + .16 * noise(x*4.23-13,z*4.23-13);
}

// Bilinear sample of the bare-earth channel in the same site texture the shader reads.
const bare = (data, width, i, j) => DataUtils.fromHalfFloat(data[(j * width + i) * 4 + 2]);
function bareAt(x, z) {
  const tex = NW_SITE.nwSite.value;
  if (!tex) return 0;
  const { width: w, height: h, data } = tex.image, xf = NW_SITE.nwSiteXf.value;
  const u = Math.max(0, Math.min(w-1, (x-xf.x)*xf.z*w-.5)), v = Math.max(0, Math.min(h-1, (z-xf.y)*xf.w*h-.5));
  const i = Math.floor(u), j = Math.floor(v), i1 = Math.min(w-1, i+1), j1 = Math.min(h-1, j+1);
  return mix(mix(bare(data,w,i,j), bare(data,w,i1,j), u-i),
    mix(bare(data,w,i,j1), bare(data,w,i1,j1), u-i), v-j);
}

function wetGround(x, z, nx, nz) {
  const detail = field(x, z, 1.9);
  const turf = 1 - bareAt(x + .25*nx, z + .25*nz) + (field(x,z,.33,3)-.5)*.55 + (detail-.5)*.25;
  const grass = smooth(.38,.60,turf) * (1 - .85*smooth(.56,.66,field(x,z,.41,23)+.2*(detail-.5)));
  return smooth(.635,.665,field(x,z,.19,7)+.16*detail) * (1-grass) > .5;
}

function wetLane(x, z, across, hw, seed) {
  const edge = smooth(hw-.5, hw+.03, Math.abs(across) + (field(x,z,1.3)-.5)*.55);
  const low = field(x,z,.21,seed*3) + .17*field(x,z,1.1) + .10*edge + .10*smooth(.5,.1,Math.abs(across-(hw-.3))) - .06;
  return Math.hypot((x+39.5)*.6,z-26.3) < 1.125 || low > .675;
}

function wetRoad(x, z, across, along, hw, seed) {
  const edge = smooth(hw-1.2, hw-.1, Math.abs(across)), track = (Math.abs(across)-1.5)/.55;
  const low = field(x,z,.16,9) + .14*field(x,z,.9) + .13*edge + .07*Math.exp(-track*track) - .1;
  if (low < .7125) return false;
  const lid = Math.hypot(across-.9,along%29-14.5) < .335 && hash(Math.floor(along/29),5) >= .4;
  const grate = seed >= 4 && Math.abs(Math.abs(across)-(hw-.62)) <= .17 && Math.abs(along%23-11.5) <= .27;
  return !lid && !grate;
}

function interpolate(attr, component, a, b, c, u, v) {
  const s = attr.itemSize, arr = attr.array;
  return (1-u-v)*arr[a*s+component] + u*arr[b*s+component] + v*arr[c*s+component];
}

export function puddles(kind, hw, seed) {
  return { depth: .005, wet(tri, x, z, u, v) {
    const g = tri.g, i = tri.index, ix = g.index;
    const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i+1) : i+1, c = ix ? ix.getX(i+2) : i+2;
    const { normal, uv } = g.attributes;
    const nx = interpolate(normal,0,a,b,c,u,v), ny = interpolate(normal,1,a,b,c,u,v), nz = interpolate(normal,2,a,b,c,u,v);
    const length = Math.hypot(nx,ny,nz), ground = kind === 'ground';
    if (ny / length < (ground ? .985 : .99)) return false;
    if (ground) return wetGround(x,z,nx/length,nz/length);
    const across = interpolate(uv,0,a,b,c,u,v);
    if (kind === 'lane') return wetLane(x,z,across,hw,seed);
    return wetRoad(x,z,across,interpolate(uv,1,a,b,c,u,v),hw,seed);
  } };
}
