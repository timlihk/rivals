// The static gate: only a manifest basename is servable. Traversal never reaches the disk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ASSET_PACK_CONFIG, fileNameFor } from '../src/asset_pack_format.js';
import { resolvePackRequest } from '../src/asset_pack_static.js';

const C = ASSET_PACK_CONFIG;
const sha = 'ab'.repeat(C.sha256Hex / 2);
const other = 'cd'.repeat(C.sha256Hex / 2);
const file = fileNameFor('props', sha);
const audioFile = fileNameFor('audio', other);
const prefix = C.packPathPrefix;

function manifest() {
  return {
    packs: {
      props: { name: 'props', file, bytes: C.headerBytes, sha256: sha },
      audio: { name: 'audio', file: audioFile, bytes: C.maxPackBytes, sha256: other },
    },
  };
}

function refuse(pathname, status, packs = manifest()) {
  const hit = resolvePackRequest(pathname, packs);
  assert.equal(hit.ok, false, pathname);
  assert.equal(hit.status, status, pathname);
  assert.equal(hit.file, undefined);
}

test('an exact manifest path is the only 200, and the file is a basename', () => {
  const hit = resolvePackRequest(prefix + file, manifest());
  assert.equal(hit.ok, true);
  assert.equal(hit.status, 200);
  assert.equal(hit.file, file);
  assert.equal(hit.file.includes('/'), false);
  assert.equal(hit.bytes, C.headerBytes);
  assert.equal(hit.sha256, sha);
  assert.equal(hit.contentType, C.packContentType);
  assert.equal(hit.cacheControl, C.immutableCacheControl);
  const audio = resolvePackRequest(prefix + audioFile, manifest());
  assert.equal(audio.ok, true);
  assert.equal(audio.file, audioFile);
  assert.equal(audio.bytes, C.maxPackBytes);
});

test('traversal, encoding, absolute paths, and a wrong hash are refused', () => {
  const wrong = fileNameFor('props', other);
  refuse(prefix + '../server.js', 400);
  refuse('/packs/../server.js', 400);
  refuse(prefix + '..%2fserver.js', 400);
  refuse(prefix + '%2e%2e/%2e%2e/etc/passwd', 400);
  refuse(prefix + '%252e%252e/secret', 400);
  refuse(prefix + './' + file, 400);
  refuse('//' + 'packs/' + file, 400);
  refuse(prefix + '/' + file, 400);
  refuse('/etc/passwd', 404);
  refuse('file:///etc/passwd', 400);
  refuse(prefix + wrong, 404);
  refuse('packs/' + file, 400);
  refuse(prefix + 'nested/' + file, 404);
  refuse('/packs\\' + file, 400);
  refuse(prefix + file + '?x=1', 400);
  refuse(prefix + file.replace('pack', 'pack\0'), 400);
  refuse('/PACKS/' + file, 400);
  refuse('', 400);
  refuse('/' + 'a'.repeat(C.maxPathLength), 400);
  refuse(null, 400);
  refuse(prefix + file, 404, null);
});

test('a poisoned manifest cannot point the basename at another path', () => {
  const packs = manifest();
  packs.packs.props = { name: 'props', file: '../server.js', bytes: C.headerBytes, sha256: sha };
  refuse('/packs/../server.js', 400, packs);
  refuse(prefix + file, 404, packs);
  const small = manifest();
  small.packs.props = { ...small.packs.props, bytes: C.headerBytes - 1 };
  refuse(prefix + file, 404, small);
  const huge = manifest();
  huge.packs.props = { ...huge.packs.props, bytes: C.maxPackBytes + 1 };
  refuse(prefix + file, 404, huge);
  const lied = manifest();
  lied.packs.props = { ...lied.packs.props, sha256: other };
  refuse(prefix + file, 404, lied);
  const renamed = manifest();
  renamed.packs.props = { ...renamed.packs.props, name: 'audio' };
  refuse(prefix + file, 404, renamed);
  const dup = manifest();
  dup.packs.extra = { name: 'props', file, bytes: C.headerBytes, sha256: sha };
  refuse(prefix + file, 404, dup);
});
