// Two pages on different builds: the older page is told to refresh itself (src/build_age.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { olderBuild, versionAdvice } from '../src/build_age.js';
import { newLobby, withMember, canStart } from '../src/lobby_state.js';

const OLD = '1213-1313-combat1-m5-r1', NEW = '1213-1337-combat1-m5-r1';

test('olderBuild compares minute stamps and gives up when it cannot tell', () => {
  assert.equal(olderBuild(OLD, NEW), 'mine');
  assert.equal(olderBuild(NEW, OLD), 'theirs');
  assert.equal(olderBuild('1130-2359-ab12cd34-combat1', '1201-0001-ab12cd34-combat1'), 'mine');
  assert.equal(olderBuild('1231-2300-x', '0101-0100-x'), 'unknown', 'a year boundary is not a seven-month-old page');
  assert.equal(olderBuild(OLD, OLD.replace('r1', 'r2')), 'unknown', 'same minute');
  assert.equal(olderBuild('dev', NEW), 'unknown');
  assert.equal(olderBuild(NEW, undefined), 'unknown');
});

test('the duel message sends the refresh to the device that has the old page', () => {
  assert.match(versionAdvice(OLD, NEW).line, /This page is out of date.*Refresh this page/);
  assert.match(versionAdvice(NEW, OLD).line, /OTHER device/);
  assert.match(versionAdvice(NEW, null).line, /OTHER device/, 'a page that never answered is the old one');
  assert.match(versionAdvice('dev', NEW).line, /both devices/);
});

test('the team lobby hint on an old page says to refresh this page, not that the host must refresh', () => {
  let l = withMember(newLobby({ size: 2 }), { id: 1, ver: NEW });
  l = withMember(l, { id: 2, ver: OLD });
  assert.match(canStart(l, OLD).hint, /Refresh this page: it is out of date \(different game version\)/, 'the member view shows hints with that phrase (hud_lobby.js)');
  assert.equal(canStart(l, OLD).ok, false);
  assert.match(canStart(l, NEW).hint, /PLAYER 2 must refresh/);
});
