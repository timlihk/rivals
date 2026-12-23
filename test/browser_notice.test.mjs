// The Safari notice (src/browser_notice.js): only Safari is flagged, and the WebKit-wrapping third-party
// browsers on iOS (CriOS / EdgiOS / FxiOS) are not, nor are desktop Chrome, Edge or Firefox.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isSafari } from '../src/browser_notice.js';

const UAS = {
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/604.1',
  safariIpad: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  criosIpad: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.0.0 Mobile/15E148 Safari/604.1',
  edgeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
  firefoxMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0',
  edgiOSIpad: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/120.0.0.0 Mobile/15E148 Safari/604.1',
  fxiosIpad: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/121.0 Mobile/15E148 Safari/604.1',
};

test('only Safari is flagged as Safari', () => {
  assert.equal(isSafari(UAS.safariMac), true, 'Safari on macOS');
  assert.equal(isSafari(UAS.safariIpad), true, 'Safari on iPadOS');
  assert.equal(isSafari(UAS.chromeMac), false, 'Chrome on macOS');
  assert.equal(isSafari(UAS.criosIpad), false, 'Chrome on iPadOS (CriOS)');
  assert.equal(isSafari(UAS.edgeMac), false, 'Edge on macOS');
  assert.equal(isSafari(UAS.firefoxMac), false, 'Firefox on macOS');
});

test('WebKit-wrapping browsers on iOS are not Safari, and empty input is not Safari', () => {
  assert.equal(isSafari(UAS.edgiOSIpad), false, 'Edge on iPadOS (EdgiOS)');
  assert.equal(isSafari(UAS.fxiosIpad), false, 'Firefox on iPadOS (FxiOS)');
  assert.equal(isSafari(''), false, 'empty UA');
  assert.equal(isSafari(undefined), false, 'no UA');
  assert.equal(isSafari(null), false, 'null UA');
});
