// Turns the canonical credits table (CREDITS.md at the repository root) into the data module the game
// reads (src/credits_data.js), so the in-game Credits panel and the loadout picker cannot drift from the
// document. The document is the only source of authors, URLs and licences: this script never adds facts.
//   node tools/credits-build.mjs            -> rewrites src/credits_data.js
//   node tools/credits-build.mjs --check    -> exits 1 when src/credits_data.js is stale
// `test/credits.test.mjs` runs the same parse and compares, so a hand edit of either file fails a test.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DOC = path.join(ROOT, 'CREDITS.md');
export const OUT = path.join(ROOT, 'src', 'credits_data.js');

// The columns of an asset table, in order. A table whose header is not exactly this is an error: a
// silently ignored column would drop a credit.
export const ASSET_COLUMNS = Object.freeze(['Asset', 'Files', 'Author', 'Source', 'Licence', 'Changes made']);
// Section that maps a licence short name to its legal text (used for the links in game).
export const LICENCE_SECTION = 'Licence texts';
export const LICENCE_COLUMNS = Object.freeze(['Licence', 'URL']);
const MISSING = 'not stated in source file';

const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isSeparator = (line) => /^\|[\s:|-]+\|$/.test(line.trim());

// Every http(s) URL in a cell, in order of appearance. Markdown links keep their target only.
export function urlsIn(text) {
  const out = [];
  const re = /\[[^\]]*\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s|,;]+)/g;
  for (const m of String(text).matchAll(re)) {
    const url = m[1] || m[2];
    if (url && !out.includes(url)) out.push(url.replace(/[.),;]+$/, ''));
  }
  return out;
}

// Plain display text of a cell: markdown link text and code spans survive, bare URLs are left as they are.
export function plain(text) {
  return String(text)
    .replace(/\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, url) => label || url)
    .replace(/`/g, '');
}

/**
 * Parses CREDITS.md. Returns `{ sections, licences }`:
 *   sections: [{ title, items: [{ asset, files, author, source, url, licence, changes }] }]
 *   licences: [{ name, url }]
 * Throws on a malformed table or a missing column, with the section title in the message.
 */
export function parseCredits(md) {
  const lines = String(md).split('\n');
  const sections = [], licences = [];
  let title = null, rows = null, columns = null;
  const flush = () => {
    if (!title || !rows) { rows = null; columns = null; return; }
    if (columns === LICENCE_COLUMNS) {
      for (const r of rows) licences.push({ name: plain(r[0]), url: urlsIn(r[1])[0] || '' });
    } else {
      sections.push({
        title,
        items: rows.map((r) => ({
          asset: plain(r[0]),
          files: plain(r[1]),
          author: plain(r[2]),
          source: plain(r[3]),
          url: urlsIn(r[3])[0] || '',
          licence: plain(r[4]),
          changes: plain(r[5]),
        })),
      });
    }
    rows = null; columns = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^##\s+/.test(line)) { flush(); title = line.replace(/^##\s+/, '').trim(); continue; }
    if (/^#\s+/.test(line)) { flush(); title = null; continue; }
    if (!title || !line.trim().startsWith('|')) continue;
    const next = lines[i + 1] || '';
    if (!isSeparator(next)) continue;                       // a stray table row outside a table
    const head = cells(line).map((c) => c.replace(/\*\*/g, ''));
    const expected = title === LICENCE_SECTION ? LICENCE_COLUMNS : ASSET_COLUMNS;
    if (head.join('|') !== expected.join('|')) {
      throw new Error(`CREDITS.md: table under "${title}" has columns ${JSON.stringify(head)}, expected ${JSON.stringify(expected)}`);
    }
    columns = expected;
    const body = [];
    for (i += 2; i < lines.length && lines[i].trim().startsWith('|'); i++) body.push(cells(lines[i]));
    i--;
    rows = body;
    flush();
  }
  flush();
  return { sections, licences };
}

// Every third-party asset the game could fall out of step with must carry a "changes" statement when its
// licence asks for attribution; the builder only refuses to invent one.
export function creditGaps({ sections, licences }) {
  const gaps = [];
  const names = new Set(licences.map((l) => l.name));
  for (const s of sections) {
    for (const it of s.items) {
      for (const key of ['asset', 'files', 'author', 'source', 'licence', 'changes']) {
        if (!it[key]) gaps.push(`${s.title}: "${it.asset || '?'}" has no ${key}`);
      }
      if (it.licence && !names.has(it.licence)) gaps.push(`${s.title}: "${it.asset}" licence "${it.licence}" has no row in ${LICENCE_SECTION}`);
      if (/^CC BY/i.test(it.licence) && it.changes === MISSING) gaps.push(`${s.title}: "${it.asset}" is ${it.licence} but its changes are ${MISSING}`);
    }
  }
  return gaps;
}

const q = (v) => JSON.stringify(v);
const row = (o, indent = '    ') => indent + '{ ' + Object.entries(o).map(([k, v]) => `${k}: ${q(v)}`).join(', ') + ' },';

/** The exact text of src/credits_data.js for a parsed document. */
export function renderModule(doc) {
  const out = [
    '// GENERATED by tools/credits-build.mjs from CREDITS.md: do not edit by hand.',
    '// Rebuild with `node tools/credits-build.mjs`; test/credits.test.mjs fails when this file is stale.',
    '// Each item keeps the document\'s own words: author, source and licence are copied, never inferred.',
    '',
    'export const LICENCES = [',
    ...doc.licences.map((l) => row({ name: l.name, url: l.url }, '  ')),
    '];',
    '',
    'export const CREDITS = [',
  ];
  for (const s of doc.sections) {
    out.push('  {', `    title: ${q(s.title)},`, '    items: [');
    for (const it of s.items) out.push(row(it));
    out.push('    ],', '  },');
  }
  out.push('];', '');
  return out.join('\n');
}

export function build({ doc = DOC, out = OUT } = {}) {
  const md = fs.readFileSync(doc, 'utf8');
  const parsed = parseCredits(md);
  const gaps = creditGaps(parsed);
  if (gaps.length) throw new Error('CREDITS.md is incomplete:\n  ' + gaps.join('\n  '));
  const text = renderModule(parsed);
  const current = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  const stale = current !== text;
  if (stale && out !== OUT) fs.writeFileSync(out, text);
  return { parsed, text, stale, out };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const { parsed, text, stale } = build();
  const count = parsed.sections.reduce((n, s) => n + s.items.length, 0);
  if (check) {
    process.stdout.write(stale ? 'CREDITS: src/credits_data.js is stale, run node tools/credits-build.mjs\n' : 'CREDITS: up to date\n');
    process.exit(stale ? 1 : 0);
  }
  if (stale) fs.writeFileSync(OUT, text);
  process.stdout.write(`CREDITS: ${parsed.sections.length} sections, ${count} items, ${parsed.licences.length} licences -> src/credits_data.js (${text.length} bytes${stale ? ', rewritten' : ', unchanged'})\n`);
}
