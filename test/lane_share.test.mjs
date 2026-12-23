// Lane depth on a long spawn line (src/bot_roles.js laneShare). Every map whose spawn line is at most
// SEARCH.laneRef keeps its lane shares exactly. Hong Kong Central's duel spawn line is just over laneRef
// (136 m; Headland Park, about 202 m, was the previous long sample and has been removed), so its shares are
// measured from the middle at the laneRef scale.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/maps.js';
import { SEARCH, BOT_STYLES } from '../src/config_bot_team.js';
import { laneShare, laneGeo } from '../src/bot_roles.js';

const lineOf = (m) => { const g = laneGeo(m); return Math.hypot(g.ax - g.bx, g.az - g.bz); };

test('laneShare: unchanged on every map up to laneRef', () => {
  for (const [key, m] of Object.entries(MAPS)) {
    const len = lineOf(m);
    if (len > SEARCH.laneRef) continue;
    for (const t of [0, 0.18, 0.39, 0.5, 0.69, 0.88, 1]) assert.equal(laneShare(t, len), t, `${key} ${t}`);
  }
});

test('laneShare: a long line keeps the reference spacing, measured from the middle', () => {
  const len = lineOf(MAPS.hkcentral);
  assert.ok(len > SEARCH.laneRef, 'Hong Kong Central is the long one');
  assert.ok(lineOf(MAPS.oceanpark) > SEARCH.laneRef, 'Headland Park is also over laneRef');
  const anchor = BOT_STYLES.find((s) => s.name === 'anchor').depth;
  const gap = (1 - 2 * laneShare(anchor, len)) * len, ref = (1 - 2 * anchor) * SEARCH.laneRef;
  assert.ok(Math.abs(gap - ref) < 1e-9, `anchors ${gap.toFixed(1)} m apart, as on a ${SEARCH.laneRef} m line`);
  assert.equal(laneShare(0.5, len), 0.5, 'the middle stays the middle');
  assert.ok(laneShare(0.2, len) > 0.2 && laneShare(0.8, len) < 0.8, 'both ends pull in toward the middle');
  assert.ok(laneShare(0.3, len) < laneShare(0.4, len), 'order is kept');
});
