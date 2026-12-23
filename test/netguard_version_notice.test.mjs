// Netguard: the "new version available" notice (src/version_check.js bannerFor) and the build-stamp identity
// (src/build_id.js BUILD_REV) shared between the page and build.mjs. The full checkNewBuild also guards on a
// live match and swallows fetch failures, verified here with a stubbed fetch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bannerFor, checkNewBuild } from '../src/version_check.js';
import { BUILD_REV } from '../src/build_id.js';
import { BUILD } from '../src/lobby.js';

const S_OLD = '1215-0900-combat1-m5-r2', S_NEW = '1215-1400-combat1-m5-r2';

test('BUILD_REV is the revision suffix of BUILD (dev in the test runtime)', () => {
  assert.equal(typeof BUILD_REV, 'string');
  assert.ok(BUILD_REV.length > 0);
  assert.equal(BUILD, 'dev', 'without the __BUILD__ define the runtime build is dev');
});

test('bannerFor shows the banner only for a genuinely newer served build', () => {
  assert.equal(bannerFor(S_OLD, S_NEW), 'A new version is available — refresh to play it.');
  assert.equal(bannerFor(S_NEW, S_OLD), '', 'a page ahead of the served build stays quiet');
  assert.equal(bannerFor(S_NEW, S_NEW), '');
  assert.equal(bannerFor(S_NEW, ''), '');
  assert.equal(bannerFor('dev', S_NEW), '', 'a dev page never nags about a stamped build');
});

test('checkNewBuild does nothing mid-match, on fetch failure, and on non-http(s) protocols', async () => {
  const calls = [];
  const game = { _inMatch: () => true, hud: { setVersionBanner: (t) => calls.push(t) } };
  await checkNewBuild(game, { protocol: 'https:' });
  assert.equal(calls.length, 0, 'no check during a live match');

  const game2 = { _inMatch: () => false, hud: { setVersionBanner: (t) => calls.push(t) } };
  const oldFetch = globalThis.fetch;
  let fetches = 0;
  try {
    globalThis.fetch = async () => { fetches++; throw new Error('offline'); };
    await checkNewBuild(game2, { protocol: 'https:' });
    assert.equal(fetches, 1, 'fetches on https:');
    assert.equal(calls.length, 0, 'fetch failure is silent');

    fetches = 0;
    for (const loc of [{ protocol: 'file:' }, { protocol: 'about:' }, { protocol: 'data:' }, { protocol: '' }, null, undefined]) {
      await checkNewBuild(game2, loc);
    }
    assert.equal(fetches, 0, 'must not fetch when page was not served over http or https');
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('checkNewBuild uses globalThis.location.protocol when no location argument is given', async () => {
  const calls = [];
  const game = { _inMatch: () => false, hud: { setVersionBanner: (t) => calls.push(t) } };
  const oldFetch = globalThis.fetch;
  const oldLoc = Object.getOwnPropertyDescriptor(globalThis, 'location');
  let fetches = 0;
  try {
    globalThis.fetch = async () => { fetches++; return { ok: true, json: async () => ({ build: BUILD }) }; };
    Object.defineProperty(globalThis, 'location', { configurable: true, writable: true, value: { protocol: 'file:' } });
    await checkNewBuild(game);
    assert.equal(fetches, 0, 'file: page never fetches /info');

    globalThis.location = { protocol: 'http:' };
    await checkNewBuild(game);
    assert.equal(fetches, 1, 'http: page fetches /info');
    assert.deepEqual(calls, [''], 'the banner is cleared for a matching build on http:');

    globalThis.location = { protocol: 'https:' };
    await checkNewBuild(game);
    assert.equal(fetches, 2, 'https: page fetches /info');
    assert.deepEqual(calls, ['', ''], 'the banner is cleared for a matching build on https:');
  } finally {
    globalThis.fetch = oldFetch;
    if (oldLoc) Object.defineProperty(globalThis, 'location', oldLoc);
    else delete globalThis.location;
  }
});
