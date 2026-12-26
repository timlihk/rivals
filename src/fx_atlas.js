// Procedural texture atlases for the gun effects, drawn once on canvases (no downloaded assets).
//   particleAtlas(S): 4 x 4 tiles for the batched billboards (src/fx_particles.js)
//   holeTexture(mat): one bullet-hole texture per impact material (src/fx_decals.js)
import * as THREE from 'three';
import { makeRng, Noise2D } from './textures.js';

const T = 128; // tile size (px)
const SHEET_COLS = 8, SMOKE_CELLS = [40, 41]; // smoke stills in assets/fx/blast.webp (tools/fx-sheet.py)
export const ATLAS = { cols: 4, rows: 4 };
// tile index per particle look; S.* textures map onto the first four
export const TILE = { puff: 0, smoke: 1, glow: 2, flash: 3, flash2: 4, streak: 5, chip: 6, ring: 7, billow: 8, vapour: 9, flame: 10, wisp: 11, ripple: 12, drop: 13 };

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, srgb) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
function radial(g, x, y, r, stops) {
  const rg = g.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, c] of stops) rg.addColorStop(o, c);
  g.fillStyle = rg;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
}

// End-on combustion cells and a lengthwise gas jet. The shape is baked once;
// the muzzle only rotates, stretches and selects the cells when a shot fires.
function gasTile(g,x0,y0,kind,seed) {
  const pic=g.createImageData?.(T,T);
  if (!pic?.data) return;
  const noise=new Noise2D(seed), sat=v=>Math.min(1,Math.max(0,v));
  for(let y=0;y<T;y++) for(let x=0;x<T;x++) {
    const u=(x+.5)/T, v=(y+.5)/T, dx=u-.5, dy=v-.5;
    const n=noise.fbm(4*u,6*v,16,4), phase=noise.get(0,v*3,16);
    let density, core;
    if(kind==='wisp') {
      const curl=.12*Math.sin(v*8)+.15*(phase-.5);
      const width=.025+.085*v;
      const ridge=(dx-curl)/width;
      density=Math.exp(-ridge*ridge)*Math.sin(v*Math.PI)**1.4*sat(2.3*n-.35);
      core=.85;
    } else if(kind==='flame') {
      // The lower edge of this cell sits at the port. Keep a hot narrow
      // centreline and let the colder fringes break up toward the far tip.
      const bend=(phase-.5)*.16*(1-v);
      const width=.025+.18*Math.sin(v*Math.PI)**.72;
      const taper=(dx-bend)/width;
      core=Math.exp(-5*taper*taper)*Math.sqrt(v);
      density=Math.exp(-2.8*taper*taper)*sat(v*4)*sat((1-v)*14)*
        (.19+.81*sat(3*n-.80));
    } else {
      const angle=Math.atan2(dy,dx), r=Math.hypot(dx,dy)*2;
      const lobe=Math.max(0,Math.cos(angle*kind+phase*1.45+n*.7))**5;
      const width=.17+.66*lobe*(.63+n*.7);
      core=Math.exp(-22*r*r);
      density=sat(Math.exp(-2.8*(r/width)**2)*(.30+.70*sat(3*n-.73))+
        .65*core)*sat((1-r)*5);
    }
    const i=(y*T+x)*4;
    pic.data[i]=255; pic.data[i+1]=kind==='wisp'?249:195+60*core;
    pic.data[i+2]=kind==='wisp'?242:113+142*core*core;
    pic.data[i+3]=255*density;
  }
  g.putImageData(pic,x0,y0);
}

// Bake density and side lighting together. The turbulent edge of one puff
// stays visible through its neighbours during the transition from flame to soot.
function plumeTile(g, x0, y0, seed) {
  const image = g.createImageData?.(T,T);
  if (!image?.data) return; // collision and pool simulations have a drawing-only canvas stub
  const noise = new Noise2D(seed);
  for (let y=0;y<T;y++) for (let x=0;x<T;x++) {
    const u=(x+.5)/T, v=(y+.5)/T;
    const r=Math.hypot((u-.50)*2.22,(v-.51)*2.20);
    const n=noise.fbm(u*4+2,v*4+3,16,4);
    const density=Math.min(1,Math.max(0,(.80-r+(n-.5)*.94)*2.7));
    const shade=Math.min(1,Math.max(.40,.42+n*.62+(1.-v)*.15));
    const i=(y*T+x)*4;
    image.data[i]=image.data[i+1]=image.data[i+2]=255*shade;
    image.data[i+3]=255*density*density*(3-2*density);
  }
  g.putImageData(image,x0,y0);
}

// Replace the two procedural billows with photographic smoke stills once the blast sheet has decoded
// (src/fx_fireball.js). flipY: false when the decoded sheet is stored bottom row first.
export function photoSmoke(atlas, sheet, flipY) {
  const old = atlas.image, cell = sheet.width / SHEET_COLS, k = Math.max(T, Math.min(2 * T, cell));
  const c = canvas(k * ATLAS.cols, k * ATLAS.rows), g = c.getContext('2d');
  g.drawImage(old, 0, 0, c.width, c.height);
  for (const [tile, n] of [[TILE.billow, SMOKE_CELLS[0]], [TILE.vapour, SMOKE_CELLS[1]]]) {
    const x = (tile % ATLAS.cols) * k, y = Math.floor(tile / ATLAS.cols) * k;
    const top = Math.floor(n / SHEET_COLS) * cell, sx = (n % SHEET_COLS) * cell;
    g.clearRect(x, y, k, k);
    g.save();
    if (!flipY) { g.translate(0, 2 * y + k); g.scale(1, -1); }
    g.drawImage(sheet, sx, flipY ? top : sheet.height - top - cell, cell, cell, x, y, k, k);
    g.restore();
  }
  atlas.dispose(); // the size changes: the next upload allocates again
  atlas.image = c;
  atlas.needsUpdate = true;
}

// Soot of an explosion: dense in the middle, blown outwards in soft ragged rays that thin to nothing.
// smear: the soft stain a fire leaves on a wall (no rays, never solid) instead of the star of a blast.
export function sootTexture(smear = false) {
  const N = 256, c = canvas(N, N), g = c.getContext('2d'), noise = new Noise2D(311), im = g.createImageData?.(N, N);
  if (im?.data) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x - N / 2 + 0.5) / (N / 2), v = (y - N / 2 + 0.5) / (N / 2), r = Math.hypot(u, v) || 1e-6, cu = u / r, cv = v / r;
      // broad lobes carry the soot far, thin spikes between them make the star; the middle 0.27 of the half width
      // (1.5 m across at a frag's 5.6 m) is solid soot
      const ray = noise.fbm(8 + cu * 5, 8 + cv * 5, 32, 3), spike = noise.fbm(40 + cu * 17, 40 + cv * 17, 32, 2), blot = noise.fbm(20 + u * 6, 20 + v * 6, 64, 4);
      const reach = smear ? 0.55 + 0.4 * ray : Math.min(0.97, 0.36 + 0.8 * Math.max(0, ray - 0.2) + 0.7 * Math.max(0, spike - 0.5)); // how far this ray carries
      const deposit = Math.max(0, 1 - r / reach), i = (y * N + x) * 4;
      im.data[i] = 11 + 12 * blot; im.data[i + 1] = 10 + 10 * blot; im.data[i + 2] = 9 + 9 * blot;
      const core = smear ? 0 : 1 - Math.min(1, Math.max(0, (r - 0.2) / 0.12));
      im.data[i + 3] = smear ? 255 * 0.62 * deposit * deposit * (3 - 2 * deposit) * (0.45 + 0.8 * blot) : Math.min(255, 255 * Math.max(core * (0.86 + 0.2 * blot), Math.min(1, deposit * 2.6) * (0.7 + 0.45 * blot))); // dense to about half the reach, thinning to the ray tips
    }
    g.putImageData(im, 0, 0);
  }
  return tex(c, true);
}

export function particleAtlas(S) {
  const c = canvas(T * ATLAS.cols, T * ATLAS.rows), g = c.getContext('2d'), rnd = makeRng(71);
  const at = (i) => [(i % ATLAS.cols) * T, Math.floor(i / ATLAS.cols) * T];
  const put = (i, img) => { const [x, y] = at(i); if (img) g.drawImage(img, x, y, T, T); };
  put(TILE.puff, S.puff && S.puff.image);
  put(TILE.smoke, S.smoke && S.smoke.image);
  put(TILE.glow, S.glow && S.glow.image);
  gasTile(g,...at(TILE.flash),3,71);
  gasTile(g,...at(TILE.flash2),5,42);
  gasTile(g,...at(TILE.flame),'flame',17);
  gasTile(g,...at(TILE.wisp),'wisp',53);
  { // streak: soft line along the tile's v axis (sparks, droplets, side jets)
    const [x, y] = at(TILE.streak);
    const lg = g.createLinearGradient(x, y + 4, x, y + T - 4);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.35, 'rgba(255,255,255,0.9)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.save(); g.beginPath(); g.ellipse(x + T / 2, y + T / 2, 46, T / 2 - 4, 0, 0, Math.PI * 2); g.clip();
    g.fillStyle = lg; g.fillRect(x, y, T, T);
    g.globalCompositeOperation = 'destination-in';
    const hg = g.createLinearGradient(x + T / 2 - 46, 0, x + T / 2 + 46, 0);
    hg.addColorStop(0, 'rgba(0,0,0,0)'); hg.addColorStop(0.3, 'rgba(0,0,0,0.5)'); hg.addColorStop(0.5, 'rgba(0,0,0,1)'); hg.addColorStop(0.7, 'rgba(0,0,0,0.5)'); hg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = hg; g.fillRect(x, y, T, T);
    g.restore();
  }
  { // chip / droplet: a small hard-edged irregular blob
    const [x, y] = at(TILE.chip);
    g.fillStyle = 'rgba(255,255,255,1)';
    g.beginPath();
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, r = 30 + rnd() * 22; g.lineTo(x + T / 2 + Math.cos(a) * r, y + T / 2 + Math.sin(a) * r); }
    g.closePath(); g.fill();
  }
  { // ring: energy weapons' muzzle ring
    const [x, y] = at(TILE.ring);
    radial(g, x + T / 2, y + T / 2, T / 2 - 2, [[0, 'rgba(255,255,255,0.5)'], [0.5, 'rgba(255,255,255,0.1)'], [0.72, 'rgba(255,255,255,0.95)'], [0.85, 'rgba(255,255,255,0.15)'], [1, 'rgba(255,255,255,0)']]);
  }
  plumeTile(g,...at(TILE.billow),339);
  plumeTile(g,...at(TILE.vapour),821);
  // A pair of low-contrast wavefronts. The vertex shader places this tile
  // on the water plane, so its ellipse follows the viewing angle.
  {
    const [x,y]=at(TILE.ripple);
    radial(g,x+T/2,y+T/2,T*.48,[[0,'rgba(0,0,0,0)'],[.67,'rgba(0,0,0,0)'],
      [.70,'rgba(30,54,61,.34)'],[.74,'rgba(219,235,235,.56)'],[.79,'rgba(0,0,0,0)'],
      [.89,'rgba(0,0,0,0)'],[.92,'rgba(22,47,53,.40)'],[.95,'rgba(225,238,240,.72)'],[1,'rgba(0,0,0,0)']]);
  }
  { // Shaded water bead with a small off-centre sky reflection.
    const [x,y] = at(TILE.drop);
    radial(g,x+T*.5,y+T*.5,T*.42,[[0,'rgba(160,194,202,.42)'],[.55,'rgba(96,130,142,.55)'],
      [.82,'rgba(192,218,225,.73)'],[1,'rgba(115,149,156,0)']]);
    radial(g,x+T*.42,y+T*.34,T*.17,[[0,'rgba(245,250,248,.92)'],[1,'rgba(228,241,246,0)']]);
  }
  const t = tex(c, true);
  return t;
}

// ---------------------------------------------------------------- bullet holes
const HOLE = 128;
function jagged(g, rnd, r, jag, style) {
  g.fillStyle = style;
  g.beginPath();
  for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, rr = r * (1 - jag + rnd() * jag * 2); g.lineTo(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}

const HOLES = {
  dirt(g,rnd) {
    // Displaced crumbs and a shallow divot. Gaps reveal the original soil.
    for(let i=0;i<115;i++) {
      const a=rnd()*Math.PI*2, r=Math.sqrt(rnd())*47;
      const x=64+Math.cos(a)*r, y=64+Math.sin(a)*r*.72;
      const tone=(r<20 ? 27 : 62)+Math.floor(rnd()*38);
      g.fillStyle='rgba('+tone+','+Math.floor(tone*.81)+','+Math.floor(tone*.56)+','+(.28+rnd()*.49)+')';
      g.beginPath(); g.ellipse(x,y,1+rnd()*5,1+rnd()*3,a,0,Math.PI*2); g.fill();
    }
  },
  glass(g, rnd) {
    const tips=Array.from({length:12},(_,i)=>({
      a:(i+.15+rnd()*.72)*Math.PI/6, r:27+rnd()*35, kink:rnd()*.24-.12,
    }));
    const ring=(v,f)=>[64+Math.cos(v.a+v.kink*f)*v.r*f,64+Math.sin(v.a+v.kink*f)*v.r*f];
    for(let i=0;i<tips.length;i++) {
      const t=tips[i], next=tips[(i+1)%tips.length];
      g.lineWidth=.7+rnd()*.9; g.strokeStyle='rgba(216,234,239,.88)';
      g.beginPath(); g.moveTo(64,64); g.lineTo(...ring(t,.48)); g.lineTo(...ring(t,1)); g.stroke();
      for(const f of [.22,.44,.73]) {
        if(rnd()<.37) continue;
        g.strokeStyle='rgba(180,200,207,.64)'; g.beginPath();
        g.moveTo(...ring(t,f)); g.lineTo(...ring(next,f*(.77+rnd()*.29))); g.stroke();
      }
    }
    jagged(g,rnd,8,.34,'rgba(211,228,232,.90)');
    jagged(g,rnd,4,.28,'rgba(26,33,37,.95)');
  },
  rubber(g, rnd) {
    jagged(g, rnd, 30, 0.25, 'rgba(70,70,70,0.6)');
    radial(g, 64, 64, 24, [[0, 'rgba(4,4,4,1)'], [1, 'rgba(10,10,10,0)']]);
  },
};

export function holeTexture(mat) {
  const c = canvas(HOLE, HOLE), g = c.getContext('2d');
  (HOLES[mat] || HOLES.rubber)(g, makeRng(90 + Object.keys(HOLES).indexOf(mat)));
  return tex(c, true);
}
export const HOLE_MATERIALS = ['concrete','metal','wood','plaster','brick',...Object.keys(HOLES)];
