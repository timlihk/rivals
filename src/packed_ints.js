// Integer tables in the built page (build.mjs packs the generated map data with packInts; the source files
// keep plain arrays). One table is a string of base-44 digits from an 88-character alphabet (the first 44
// end a number, the other 44 continue it), zigzag-coded, each value stored as its difference from the value
// `stride` places earlier in its row. rows: the table is an array of arrays, each preceded by its length.
const A = '#$%&()*+,-./0123456789:;=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxyz{|}~!';
const HALF = 44;

export function packInts(table, stride, rows) {
  let s = '';
  const put = (v) => { let n = v < 0 ? -2 * v - 1 : 2 * v; while (n >= HALF) { s += A[HALF + (n % HALF)]; n = Math.floor(n / HALF); } s += A[n]; };
  const row = (r) => r.forEach((v, i) => put(i >= stride && stride ? v - r[i - stride] : v));
  if (rows) for (const r of table) { put(r.length); row(r); } else row(table);
  return s;
}

export function unpackInts(s, stride, rows) {
  const out = [];
  let row = rows ? null : out, left = 0, n = 0, m = 1;
  for (let k = 0; k < s.length; k++) {
    const i = A.indexOf(s[k]);
    if (i >= HALF) { n += (i - HALF) * m; m *= HALF; continue; }
    n += i * m;
    const v = n % 2 ? -(n + 1) / 2 : n / 2;
    n = 0; m = 1;
    if (rows && !left) { row = []; out.push(row); left = v; continue; }
    row.push(stride && row.length >= stride ? v + row[row.length - stride] : v);
    left--;
  }
  return out;
}
