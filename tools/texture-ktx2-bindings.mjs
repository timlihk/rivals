// r170's Emscripten wrapper compiles Embind call signatures with Function().
// Register the matching WASM offline and emit those exact functions as ordinary
// JS. The browser can then run the stock transcoder under the existing CSP.
import vm from 'node:vm';

export async function compileBindings(source, wasmBinary, fixture) {
  const signatures = new Map();
  const calls = /newFunc\(Function,(args|params)\)/g;
  if (Array.from(source.matchAll(calls)).length !== 2) throw new Error('unexpected Basis wrapper');
  const sandbox = vm.createContext({ WebAssembly, TextDecoder, TextEncoder,
    record(args) {
      const key = JSON.stringify(args);
      signatures.set(key, 'function(' + args.slice(0, -1).join(',') + '){' + args.at(-1) + '}');
      return vm.runInContext('(' + signatures.get(key) + ')', sandbox);
    },
  });
  const factory = vm.runInContext(source.replace(calls, 'record($1)') + '\nBASIS', sandbox);
  const module = await factory({ wasmBinary });
  module.initializeBasis();
  const tex = new module.KTX2File(fixture);
  try {
    if (!tex.startTranscoding()) throw new Error('invalid KTX2 encoder fixture');
    tex.getImageLevelInfo(0, 0, 0);
    const output = new Uint8Array(tex.getImageTranscodedSizeInBytes(0, 0, 0, 10));
    if (!tex.transcodeImage(output, 0, 0, 0, 10, 0, -1, -1)) throw new Error('Basis fixture failed');
  } finally { tex.close(); tex.delete(); }
  const table = [...signatures].map(([key, fn]) => '[' + JSON.stringify(key) + ',' + fn + ']');
  return 'const basisBindings = new Map([' + table.join(',\n') + ']);\n' +
    source.replace(calls, 'basisBindings.get(JSON.stringify($1))');
}
