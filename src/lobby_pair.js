// All remote labels are text nodes. The room code for a nearby offer is disclosed only
// after a separate tap. A last-partner key is room-scoped and has no seat privileges.
import { teamLike } from './menu_facts.js';
import { cleanName } from './names.js';
import { validKey } from './net_reconnect.js';
import { t } from './menu_text.js';
import { tMsg } from './text_msg.js';
const CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/;
function button(text, click) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'ghost'; b.textContent = text;
  b.style.minHeight = '44px'; b.style.minWidth = '44px';
  if (click) b.addEventListener('click', click);
  return b;
}
function dialog(title, label, name, last) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'pair-dialog';
    const form = document.createElement('form');
    form.method = 'dialog';
    const heading = document.createElement('h2'); heading.textContent = title;
    form.append(heading);
    let input, previous;
    if (name !== undefined) {
      input = document.createElement('input');
      input.className = 'tm-input'; input.placeholder = t('pair.name'); input.value = name;
      input.setAttribute('aria-label', t('pair.name')); input.maxLength = 12; input.required = true;
      input.addEventListener('input', () => input.setCustomValidity(''));
      form.append(input);
      if (last) {
        const line = document.createElement('label');
        previous = document.createElement('input'); previous.type = 'checkbox'; previous.checked = true;
        line.append(previous, ' ' + t('pair.lastRoom')); form.append(line);
      }
    }
    const row = document.createElement('div'); row.className = 'row';
    const ok = button(label); ok.type = 'submit';
    row.append(button(t('pair.cancel'), () => d.close()), ok); form.append(row);
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (input && !cleanName(input.value)) {
        input.setCustomValidity(t('pair.enterName')); input.reportValidity(); return;
      }
      d.close('yes');
    });
    d.addEventListener('close', () => {
      d.remove();
      resolve(d.returnValue === 'yes' && { name: cleanName(input?.value), last: previous?.checked });
    }, { once: true });
    d.setAttribute('aria-label', title);
    d.append(form); document.body.append(d); d.showModal();
  });
}

export function shareButton(url) {
  return button(t(navigator.share ? 'pair.share' : 'pair.copy'), async e => {
    const b = e.currentTarget;
    try {
      if (navigator.share) await navigator.share({ title: 'RIVALS', url });
      else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); b.textContent = t('pair.copied'); }
      else {
        const field = document.createElement('textarea'); field.value = url; b.after(field);
        field.select(); const copied = document.execCommand('copy');
        if (copied) { field.remove(); b.textContent = t('pair.copied'); }
      }
    } catch { /* the user can dismiss the system share sheet */ }
  });
}

export function initPairing(g) {
  for (const [selector, team] of [['#lanPanel', false], ['#teamPanel', true], ['#lobby .lb-room', true]]) {
    const root = document.querySelector(selector);
    if (!root) continue;
    const b = button('', () => quick(g, team));
    b.dataset.t = 'pair.play'; b.textContent = t('pair.play');
    b.classList.add('pair-play');
    if (!team) root.querySelector('.row').append(b); else root.append(b);
    const note = document.createElement('div');
    note.className = 'pair-note'; note.setAttribute('role', 'status'); root.append(note);
  }
  const join = g.params.get('join')?.toUpperCase();
  if (CODE.test(join || '')) dialog(t('pair.joinRoomQ', { room: join }), t('pair.joinRoom')).then(ok => { if (ok) acceptInvite(g, join); });
}

// an accepted ?join= invitation: the team panel opens first, so "Connecting…" and a refusal (full, expired)
// show there; from the Solo menu they used to go to the hidden panel. A duel room still switches back to LAN.
export function acceptInvite(g, code) {
  if (!teamLike(g.settings.mode)) g.setSetting('mode', 'team');
  return g.teamJoin(code);
}

export function pairNote(g, text = '') {
  clearTimeout(g.pairNoteTimer);
  for (const note of document.querySelectorAll('.pair-note')) note.textContent = text;
}
async function quick(g, team) {
  const n = g.net;
  if (g.pairBusy || g._inMatch()) return;
  if (n.room && (!n.host || n.peer)) { g.hud.toast(t('pair.leaveFirst')); return; }
  g.pairBusy = true;
  let provisional = false;
  try {
    let last;
    try { last = localStorage.getItem('rivals.lastPartner'); } catch { /* storage unavailable */ }
    const pick = await dialog(t('pair.title'), t('pair.find'), g._teamName(), validKey(last));
    if (!pick) return;
    g.setSetting('name', pick.name);
    const cap = team ? g.hud.teamPanel.roomCap() : 2;
    let hello;
    if (!n.room) { hello = await n.hostRoom({ name: pick.name, cap }); provisional = true; }
    if (!n.recovery.token) throw new Error('This relay supports room codes. Use Host or Join.');
    const result = await n.seek(pick.last ? last : undefined, pick.name);
    if (result.t === 'waiting') {
      if (provisional) {
        provisional = false;
        if (team) await g.teamHost({ cap, hello }); else await g.lanHost(hello);
      }
      const ms = Math.min(60000, Math.max(1, Number(result.ms) || 60000));
      pairNote(g, t('pair.waiting', { s: Math.ceil(ms / 1000) }));
      g.pairNoteTimer = setTimeout(() => pairNote(g, t('pair.ended')), ms);
      return;
    }
    const name = cleanName(result.name);
    if (!name || !await dialog(t('pair.joinNameQ', { name }), t('pair.joinRoom'))) return;
    if (n.peer) return;
    const offer = await n.confirm();
    if (!CODE.test(offer.room) || !validKey(offer.invite)) throw new Error('Offer expired.');
    if (g.teamCtx) g.teamLeave();
    await g.teamJoin(offer.room, offer.invite);
    provisional = false;
  } catch (e) { if (!e.superseded) { pairNote(g, tMsg(e.message)); g.hud.toast(tMsg(e.message), 4500); } }
  finally { if (provisional) n.close(); g.pairBusy = false; }
}
