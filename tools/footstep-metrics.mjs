// Measurements of one footstep buffer (pure, no dependencies; used by tools/footstep-check.mjs and
// test/footstep.test.mjs): transient pair (heel, then toe / sole), spectral centroid, the 10-90 % energy
// band, share of energy under 200 Hz, spectral flatness (0 = tonal, 1 = white), decay to -20 dB, peak and
// short-term RMS level. x: Float32Array (mono), sr: sample rate.

const db = (v) => (v > 1e-12 ? 20 * Math.log10(v) : -240);
const r1 = (v) => Math.round(v * 10) / 10;

// in-place radix-2 FFT on re / im (length a power of two)
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2;
        const tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

// power spectrum of x[from..from+len) averaged over Hann frames of `size` samples (50 % overlap)
export function powerSpectrum(x, sr, size = 2048, from = 0, len = x.length - from) {
  const pw = new Float64Array(size / 2), re = new Float64Array(size), im = new Float64Array(size);
  let frames = 0;
  for (let s = from; s + size <= from + Math.max(len, size) && s + size <= x.length + size; s += size / 2) {
    for (let i = 0; i < size; i++) { const v = s + i < x.length ? x[s + i] : 0; re[i] = v * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1))); im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < size / 2; k++) pw[k] += re[k] * re[k] + im[k] * im[k];
    frames++;
    if (s + size >= from + len) break;
  }
  return { pw, hz: sr / size, frames };
}

// envelope: RMS in 1 ms hops (dB)
export function envelope(x, sr, hopMs = 1) {
  const h = Math.max(1, Math.round(sr * hopMs / 1000)), n = Math.floor(x.length / h), e = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < h; j++) { const v = x[i * h + j]; s += v * v; } e[i] = db(Math.sqrt(s / h)); }
  return e;
}

// onsets: the 2 ms envelope jumps >= rise dB above its minimum over the previous 12 ms, within range dB
// of the loudest frame and at least gap ms after the previous onset. Returns times in ms.
export function onsets(x, sr, { rise = 9, gap = 20, range = 24 } = {}) {
  const e = envelope(x, sr, 2), top = Math.max(...e), out = [];
  for (let i = 1; i < e.length; i++) {
    if (e[i] < top - range) continue;
    let lo = Infinity;
    for (let k = Math.max(0, i - 6); k < i; k++) lo = Math.min(lo, e[k]);
    if (i < 6) lo = Math.min(lo, -240);
    if (e[i] - lo >= rise && (!out.length || i * 2 - out[out.length - 1] >= gap)) out.push(i * 2);
  }
  return out;
}

// the full measurement record of one step
export function measureStep(x, sr) {
  let pk = 0, at = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > pk) { pk = a; at = i; } }
  const { pw, hz } = powerSpectrum(x, sr, 2048);
  let tot = 0, cen = 0, low = 0, hf1500 = 0;
  for (let k = 1; k < pw.length; k++) { tot += pw[k]; cen += pw[k] * k * hz; if (k * hz < 200) low += pw[k]; if (k * hz >= 1500) hf1500 += pw[k]; }
  let acc = 0, f10 = 0, f90 = 0;
  for (let k = 1; k < pw.length; k++) { acc += pw[k]; if (!f10 && acc >= tot * 0.1) f10 = k * hz; if (!f90 && acc >= tot * 0.9) { f90 = k * hz; break; } }
  // flatness over 100 Hz .. min(8 kHz, Nyquist): geometric / arithmetic mean of the power
  let lg = 0, ar = 0, m = 0;
  for (let k = Math.ceil(100 / hz); k * hz < Math.min(8000, sr / 2 - hz); k++) { lg += Math.log(pw[k] + 1e-20); ar += pw[k]; m++; }
  const flat = m ? Math.exp(lg / m) / (ar / m) : 0;
  // decay: last 1 ms frame above peak-20 dB after the loudest frame
  const e = envelope(x, sr), top = Math.max(...e), ip = e.indexOf(top);
  let t20 = ip; for (let i = ip; i < e.length; i++) if (e[i] >= top - 20) t20 = i;
  let t40 = ip; for (let i = ip; i < e.length; i++) if (e[i] >= top - 40) t40 = i;
  // short-term level: RMS over 100 ms from the first onset
  const on = onsets(x, sr), s0 = Math.round((on.length ? on[0] : 0) * sr / 1000), w = Math.round(0.1 * sr);
  let ss = 0; for (let i = s0; i < Math.min(x.length, s0 + w); i++) ss += x[i] * x[i];
  return {
    peakDb: r1(db(pk)), peakMs: Math.round(at / sr * 1000), rms100Db: r1(db(Math.sqrt(ss / w))),
    onsets: on, pairMs: on.length > 1 ? on[1] - on[0] : null,
    centroidHz: Math.round(cen / tot), band10: Math.round(f10), band90: Math.round(f90),
    low200: Math.round(low / tot * 1000) / 1000, hf1500: Math.round(hf1500 / tot * 1000) / 1000, flatness: Math.round(flat * 1000) / 1000,
    t20Ms: t20 - ip, t40Ms: t40 - ip,
  };
}

// left / right difference of a stereo pair in dB (RMS)
export function balanceDb(l, r) {
  let a = 0, b = 0;
  for (let i = 0; i < l.length; i++) { a += l[i] * l[i]; b += r[i] * r[i]; }
  return r1(db(Math.sqrt(a / l.length)) - db(Math.sqrt(b / r.length)));
}
