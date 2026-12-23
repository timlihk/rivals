// Copy the pack gate and the packs that sit next to a built page into a
// private relay directory. lan-test and mp-lib copy only server.js and the
// html; without this, a --packs page cannot see its bins.
import fs from 'node:fs';
import path from 'node:path';

const MODULES = Object.freeze(['asset_pack_static.js', 'asset_pack_format.js', 'relay_pair.cjs']);

/**
 * @param {string} tmp directory that already holds server.js and rivals.html
 * @param {string} html the page that was copied (packs live beside it)
 * @param {string} repoRoot repository root, for the ES modules server.js imports
 */
export function stageRelayFiles(tmp, html, repoRoot) {
  for (const ext of ['.br', '.gz']) {
    if (fs.existsSync(html + ext)) fs.copyFileSync(html + ext, path.join(tmp, 'rivals.html' + ext));
  }
  const packSrc = path.join(path.dirname(html), 'packs');
  if (fs.existsSync(packSrc)) {
    fs.cpSync(packSrc, path.join(tmp, 'packs'), { recursive: true, dereference: true });
  }
  const srcDir = path.join(tmp, 'src');
  fs.mkdirSync(srcDir, { recursive: true });
  for (const name of MODULES) {
    const from = path.join(repoRoot, 'src', name);
    if (fs.existsSync(from)) fs.copyFileSync(from, path.join(srcDir, name));
  }
}
