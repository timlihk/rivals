// Offline sound analysis for tools/audio-check.mjs (pure Node, no dependencies): WAV read/write, level
// metrics (peak, RMS, K-weighted "LUFS-ish" loudness, crest, DC, clipping), envelope timing (attack,
// decay to -20 / -40 dB), band energy split, stereo balance, and a log-frequency spectrogram written as PNG.
import fs from 'node:fs';
import zlib from 'node:zlib';

const db = (x) => (x > 1e-12 ? 20 * Math.log10(x) : -240);

export function readWav(file) {
  const b = fs.readFileSync(file);
  let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4), len = b.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { tag: b.readUInt16LE(p + 8), ch: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === 'data') data = b.subarray(p + 8, p + 8 + len);
    p += 8 + len + (len & 1);
  }
  if (!fmt || !data) throw new Error('not a WAV file: ' + file);
  const bps = fmt.bits / 8, n = Math.floor(data.length / (bps * fmt.ch));
  const chans = Array.from({ length: fmt.ch }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < fmt.ch; c++) {
      const o = (i * fmt.ch + c) * bps;
      let v;
      if (fmt.tag === 3) v = data.readFloatLE(o);
      else if (bps === 2) v = data.readInt16LE(o) / 32768;
      else if (bps === 3) v = data.readIntLE(o, 3) / 8388608;
      else v = data.readInt32LE(o) / 2147483648;
      chans[c][i] = v;
    }
  }
  return { sr: fmt.sr, chans };
}

export function writeWav(file, sr, chans) {
  const n = chans[0].length, ch = chans.length, b = Buffer.alloc(44 + n * ch * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * ch * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch, 22); b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * ch * 2, 28); b.writeUInt16LE(ch * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * ch * 2, 40);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(chans[c][i] * 32767))), 44 + (i * ch + c) * 2);
  fs.writeFileSync(file, b);
}

// direct-form biquad (RBJ cookbook), in place
function biquad(x, sr, type, f, q, gainDb = 0) {
  const w = 2 * Math.PI * f / sr, cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * q), A = Math.pow(10, gainDb / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else { // high shelf
    const s = 2 * Math.sqrt(A) * al;
    b0 = A * ((A + 1) + (A - 1) * cs + s); b1 = -2 * A * ((A - 1) + (A + 1) * cs); b2 = A * ((A + 1) + (A - 1) * cs - s);
    a0 = (A + 1) - (A - 1) * cs + s; a1 = 2 * ((A - 1) - (A + 1) * cs); a2 = (A + 1) - (A - 1) * cs - s;
  }
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

// smoothed amplitude envelope (peak-hold-ish RMS over win ms), one value per hop ms
export function envelope(x, sr, win = 2, hop = 1) {
  const w = Math.max(1, Math.round(sr * win / 1000)), h = Math.max(1, Math.round(sr * hop / 1000)), out = [];
  for (let i = 0; i + w <= x.length; i += h) {
    let s = 0;
    for (let k = 0; k < w; k++) s += x[i + k] * x[i + k];
    out.push(Math.sqrt(s / w));
  }
  return out;
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

// power spectrum frames: Float32Array per frame of N/2 bins
export function stft(x, N = 1024, hop = 256) {
  const frames = [], win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let s = 0; s + N <= x.length; s += hop) {
    for (let i = 0; i < N; i++) { re[i] = x[s + i] * win[i]; im[i] = 0; }
    fft(re, im);
    const p = new Float32Array(N / 2);
    for (let k = 0; k < N / 2; k++) p[k] = (re[k] * re[k] + im[k] * im[k]) / (N * N / 4);
    frames.push(p);
  }
  return frames;
}

const BANDS = [['sub', 20, 80], ['low', 80, 300], ['mid', 300, 2000], ['high', 2000, 6000], ['air', 6000, 20000]];

export function analyse(chans, sr) {
  const n = chans[0].length, mono = new Float32Array(n);
  for (const c of chans) for (let i = 0; i < n; i++) mono[i] += c[i] / chans.length;
  let peak = 0, sum = 0, dc = 0, clip = 0;
  for (const c of chans) {
    let run = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(c[i]);
      if (a > peak) peak = a;
      if (a >= 0.999) { run++; if (run === 3) clip++; } else run = 0;
    }
  }
  for (let i = 0; i < n; i++) { sum += mono[i] * mono[i]; dc += mono[i]; }
  // K-weighting (BS.1770 stage 1 shelf + stage 2 high-pass), ungated over the part above -60 dB of the peak
  const kw = biquad(biquad(mono, sr, 'shelf', 1681, 0.707, 4), sr, 'hp', 38, 0.5);
  const env = envelope(mono, sr, 2, 1);
  let ep = 0, ei = 0;
  env.forEach((v, i) => { if (v > ep) { ep = v; ei = i; } });
  let a10 = 0, a90 = ei;
  for (let i = ei; i >= 0; i--) { if (env[i] >= 0.9 * ep) a90 = i; if (env[i] < 0.1 * ep) { a10 = i; break; } }
  const after = (dB) => { const thr = ep * Math.pow(10, dB / 20); for (let i = ei; i < env.length; i++) if (env[i] < thr) { let ok = true; for (let k = i; k < Math.min(env.length, i + 20); k++) if (env[k] >= thr) { ok = false; break; } if (ok) return i - ei; } return null; };
  let last = 0; const thr60 = ep * 1e-3;
  for (let i = 0; i < env.length; i++) if (env[i] > thr60) last = i;
  const act0 = Math.round(a10 * sr / 1000), act1 = Math.max(act0 + 1, Math.round((last + 2) * sr / 1000));
  let ks = 0; for (let i = act0; i < Math.min(n, act1); i++) ks += kw[i] * kw[i];
  const lufs = -0.691 + 10 * Math.log10(ks / Math.max(1, Math.min(n, act1) - act0) + 1e-20);
  // spectrum over the active part
  const frames = stft(mono.subarray(act0, Math.min(n, act1 + 1024)), 4096, 1024);
  const spec = new Float64Array(2048);
  for (const f of frames) for (let k = 0; k < 2048; k++) spec[k] += f[k];
  let tot = 0, cen = 0;
  const band = {};
  for (const [name] of BANDS) band[name] = 0;
  for (let k = 1; k < 2048; k++) {
    const f = k * sr / 4096; tot += spec[k]; cen += spec[k] * f;
    for (const [name, lo, hi] of BANDS) if (f >= lo && f < hi) band[name] += spec[k];
  }
  for (const k of Object.keys(band)) band[k] = tot > 0 ? Math.round(100 * band[k] / tot) : 0;
  let bal = 0, corr = 1;
  if (chans.length === 2) {
    let l = 0, r = 0, lr = 0;
    for (let i = 0; i < n; i++) { l += chans[0][i] ** 2; r += chans[1][i] ** 2; lr += chans[0][i] * chans[1][i]; }
    bal = 10 * Math.log10((l + 1e-20) / (r + 1e-20)); corr = lr / Math.sqrt(l * r + 1e-20);
  }
  const r1 = (v) => Math.round(v * 10) / 10;
  return {
    peakDb: r1(db(peak)), rmsDb: r1(db(Math.sqrt(sum / n))), lufs: r1(lufs), crestDb: r1(db(peak) - db(Math.sqrt(ks / Math.max(1, act1 - act0)))),
    dc: Math.round(dc / n * 1e5) / 1e5, clipRuns: clip,
    attackMs: Math.max(0, a90 - a10), peakAtMs: ei, t20Ms: after(-20), t40Ms: after(-40), activeMs: last - a10,
    centroidHz: tot > 0 ? Math.round(cen / tot) : 0, bands: band, balanceDb: r1(bal), corr: Math.round(corr * 100) / 100,
  };
}

// ------------------------------------------------------------------ PNG spectrogram
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
export function writePng(file, w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
const heat = (t) => { // black -> purple -> orange -> yellow-white
  const s = [[0, 0, 0], [60, 10, 110], [190, 40, 90], [250, 140, 30], [255, 250, 200]];
  const x = Math.max(0, Math.min(0.9999, t)) * (s.length - 1), i = Math.floor(x), f = x - i;
  return s[i].map((v, k) => Math.round(v + (s[i + 1][k] - v) * f));
};

// spectrogram (log frequency 30 Hz..sr/2, -90..0 dBFS) under a waveform strip; grid lines at 100 Hz,
// 1 kHz, 10 kHz (grey) and every 100 ms (dark). seconds = width of the time axis.
export function spectrogramPng(file, x, sr, seconds = 1.2, title = '') {
  const W = 600, HS = 240, HW = 60, H = HS + HW, hop = Math.max(1, Math.round(seconds * sr / W)), N = 2048;
  const pad = new Float32Array(Math.round(seconds * sr) + N); pad.set(x.subarray(0, Math.min(x.length, pad.length)));
  const rgb = Buffer.alloc(W * H * 3);
  const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const re = new Float64Array(N), im = new Float64Array(N), f0 = 30, f1 = sr / 2;
  for (let col = 0; col < W; col++) {
    const s = col * hop;
    for (let i = 0; i < N; i++) { const j = s + i - N / 2; re[i] = (j >= 0 ? pad[j] : 0) * win[i]; im[i] = 0; }
    fft(re, im);
    for (let row = 0; row < HS; row++) {
      const f = f0 * Math.pow(f1 / f0, 1 - row / (HS - 1)), k = Math.min(N / 2 - 1, Math.round(f * N / sr));
      const p = (re[k] * re[k] + im[k] * im[k]) / (N * N / 16), d = 10 * Math.log10(p + 1e-20);
      const c = heat((d + 90) / 90), o = ((HW + row) * W + col) * 3;
      rgb[o] = c[0]; rgb[o + 1] = c[1]; rgb[o + 2] = c[2];
    }
    // waveform strip: min/max of the column, plus the -6 dBFS lines
    let mn = 0, mx = 0;
    for (let i = s; i < s + hop && i < pad.length; i++) { if (pad[i] < mn) mn = pad[i]; if (pad[i] > mx) mx = pad[i]; }
    for (let row = 0; row < HW; row++) {
      const v = 1 - 2 * row / (HW - 1), o = (row * W + col) * 3, on = v <= mx && v >= mn, ref = Math.abs(Math.abs(v) - 0.5) < 0.017;
      const c = on ? (Math.abs(v) > 0.98 ? [255, 60, 60] : [120, 220, 140]) : ref ? [50, 50, 50] : [12, 12, 16];
      rgb[o] = c[0]; rgb[o + 1] = c[1]; rgb[o + 2] = c[2];
    }
  }
  for (const f of [100, 1000, 10000]) {
    const row = Math.round((1 - Math.log(f / f0) / Math.log(f1 / f0)) * (HS - 1));
    for (let col = 0; col < W; col += 3) { const o = ((HW + row) * W + col) * 3; rgb[o] = rgb[o + 1] = rgb[o + 2] = 140; }
  }
  for (let t = 0.1; t < seconds; t += 0.1) {
    const col = Math.round(t / seconds * W);
    for (let row = HW; row < H; row += 4) { const o = (row * W + col) * 3; rgb[o] = rgb[o + 1] = rgb[o + 2] = 90; }
  }
  writePng(file, W, H, rgb);
  return { file, title };
}
