// PEAKREAL: reproduces assets/peakreal/ (the Peak pilot's scanned surfaces, sky and leaf textures). Kept as the
// pilot's entry point; the work is done by the shared tool, tools/real-assets.mjs --map=peak.
//   node tools/peakreal-assets.mjs                 every asset
//   node tools/peakreal-assets.mjs --only=rock,sky one or more keys
//   node tools/peakreal-assets.mjs --licences      only re-check the licence of every source page
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRealAssets, metaModule } from './real-assets.mjs';

export { metaModule };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runRealAssets('peak', process.argv.slice(2)).catch((error) => {
    process.stderr.write('peakreal-assets: ' + (error?.message || error) + '\n');
    process.exitCode = 1;
  });
}
