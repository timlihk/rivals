// Some relays refuse the HTTP upgrade, whose status Safari cannot expose to WebSocket clients.
// The Node relay can identify a join cooldown in its close frame. Keep that detail for this attempt only.
// Net records each close (closes, lastClose) before its own handlers run: the join's failure reaches this
// function before a listener added here would hear the close, so that record is what decides.
import { t } from './menu_text.js';
import { tMsg } from './text_msg.js';

const joinLimit = (c) => !!c && c.code === 1008 && c.reason === 'join limit';
export function roomFeedback(net) {
  let joining = false, limited = false, attempt = 0, closesBefore = 0;
  return text => {
    if (text === 'Connecting…' || text === t('lb.connecting')) {
      joining = true;
      limited = false;
      closesBefore = net.closes || 0;
      const current = ++attempt;
      queueMicrotask(() => {
        if (current !== attempt) return;
        net.ws?.addEventListener('close', e => {
          if (current === attempt) limited = e.code === 1008 && e.reason === 'join limit';
        }, { once: true });
      });
      return t('room.joining');
    }
    const wasJoining = joining;
    joining = false;
    attempt++;
    if (!limited && (net.closes || 0) > closesBefore) limited = joinLimit(net.lastClose);
    if (limited && wasJoining) return t('room.tooMany');
    if (/Cannot reach the LAN server|Could not open a connection|server did not answer/i.test(text || ''))
      return t(wasJoining ? 'room.cantJoin' : 'room.cantReach');
    if (text === 'Disconnected from the LAN server.') return t('room.disconnected');
    if (text === 'That match already has two players.') return t('room.full');
    return tMsg(text);
  };
}

// iOS can keep the layout viewport at full height while the keyboard covers its lower half.
export function fitRoomKeyboard(screen) {
  const vp = window.visualViewport;
  if (!vp) return;
  const fit = () => {
    const field = document.activeElement;
    const active = screen.contains(field) && field.matches('input:not([type]),input[type=text]');
    screen.classList.toggle('keyboard-open', active);
    // kb-up: an on-screen keyboard really covers part of the page (the start screen then shows only the room strip)
    screen.classList.toggle('kb-up', active && vp.height < window.innerHeight * 0.8);
    if (!active) return;
    screen.style.setProperty('--keyboard-top', vp.offsetTop + 'px');
    screen.style.setProperty('--keyboard-height', vp.height + 'px');
    field.scrollIntoView({ block: 'nearest' });
  };
  screen.addEventListener('focusin', fit);
  screen.addEventListener('focusout', () => queueMicrotask(fit));
  vp.addEventListener('resize', fit);
  vp.addEventListener('scroll', fit);
}
