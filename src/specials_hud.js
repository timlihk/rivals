import {SHRINK, DRONE_GUN} from './config_specials.js';
import {PILOT_VIEW} from './config_drone_sortie.js';
import {t, getLang} from './menu_text.js';

// The drone gun's crosshair gap in px: the cone of the next round at the camera's vertical field of view.
export function aimGap(spreadDeg, fovDeg, viewH) {
  if (!(fovDeg > 0) || !(viewH > 0)) return 6;
  const k = Math.tan(spreadDeg * Math.PI / 180) / Math.tan(fovDeg * Math.PI / 360);
  return Math.max(3, Math.min(viewH / 4, k * viewH / 2));
}

// the boost in the key line: its key when ready, else the seconds until it is
function boostHint(d, info) {
  if (d.boosting) return t('droneBoostOn');
  return d.boost < 1 ? t('droneBoostWait', { n: Math.ceil(info.boostS) }) : t('droneBoost', { key: info.boostKey || 'SHIFT' });
}

export const css = `
#specHud,#specFeed,.specMark{position:fixed;pointer-events:none;z-index:7;color:#e9fff5;font:600 13px/1.3 ui-monospace,Menlo,monospace;text-shadow:0 1px 3px #071d20}
#specHud{bottom:17%;left:50%;transform:translateX(-50%);display:grid;justify-items:center;gap:5px}
#specHud span:not(:empty){background:#071a20d9;padding:4px 9px;border-radius:3px}
#specTimer{width:49px;height:49px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(#83ffcf var(--left),#23403d 0)}
#specTimer b{background:#102023;border-radius:50%;width:39px;height:39px;display:grid;place-items:center}
#specFeed{inset:0;border:solid clamp(9px,1.7vw,24px) #071719a3;box-sizing:border-box;background:radial-gradient(ellipse at center,transparent 38%,#061a20a6 100%)}
#specStatic{position:absolute;inset:0;background:repeating-linear-gradient(0deg,#10242699 0 1px,transparent 1px 4px);opacity:.25}
#specNoise{position:absolute;inset:0;background:repeating-linear-gradient(177deg,transparent 0 14px,#c1e9da99 15px 16px,transparent 17px 39px);animation:specRoll .18s steps(3) infinite}
@keyframes specRoll{to{background-position:0 40px}}
.specPlate{position:absolute;background:#081c20de;border-left:3px solid #81efc8;padding:7px 12px;letter-spacing:.08em}
#specCall{top:3%;left:3%}#specRadio{top:3%;right:3%}#specAlt{bottom:9%;left:50%;transform:translateX(-50%);white-space:nowrap}
#specAim{position:absolute;top:50%;left:50%;width:0;height:0;--gap:6px}
#specAim i{position:absolute;background:#a4ffdc;box-shadow:0 0 2px #071d20}
#specAim i:nth-child(1),#specAim i:nth-child(2){width:2px;height:9px;left:-1px}
#specAim i:nth-child(3),#specAim i:nth-child(4){height:2px;width:9px;top:-1px}
#specAim i:nth-child(1){bottom:var(--gap)}#specAim i:nth-child(2){top:var(--gap)}
#specAim i:nth-child(3){right:var(--gap)}#specAim i:nth-child(4){left:var(--gap)}
#specAim b{position:absolute;width:2px;height:2px;left:-1px;top:-1px;background:#e9fff5}
#specAmmo{bottom:9%;right:3%;display:grid;gap:5px;min-width:118px}
#specAmmo u{display:block;height:4px;background:linear-gradient(90deg,#83ffcf var(--left),#23403d 0);text-decoration:none}
#specAmmo.low{border-left-color:#ff9e83;color:#ffd2c4}#specAmmo.low u{background:linear-gradient(90deg,#ff9e83 var(--left),#3f2a26 0)}
#specFeed[hidden],#specTimer[hidden]{display:none}
/* a narrow desktop window: the key line (longer since it names recall) sits above the gun plate, not on it */
@media (max-width:1360px){body:not(.touch) #specAlt{bottom:calc(9% + 68px)}}
#specRadio.low1{border-left-color:#ffc94a;color:#ffe9b8}#specRadio.low2{border-left-color:#ff5a4a;color:#ffd2c4}
body.specFlying :is(#hud,#tmTop,#tmProtect,#tmShimmer,.tb.swap,.tb.score){visibility:hidden}
/* the pilot still follows the match: a duel's clock, round wins and both health bars, a team match's score, a
   co-op wave, the countdown and the banners (a round won from the air used to show nothing). The two top plates
   sit under that bar, and a round's result under the left plate on a low screen */
body.specFlying :is(#top,#tmTop,#coopTop,#banner,#count){visibility:visible}
body.specFlying :is(#specCall,#specRadio){top:max(3%,calc(72px + var(--ui-top,0px)))}
body.touch.specFlying #specFeed #specRadio{top:max(var(--tb-ammo-y,60px),calc(100px + var(--safe-top,env(safe-area-inset-top,0px))))} /* touch: it sits by the pause button (index.html) */
body.specFlying #banner.show.result{top:max(27%,calc(150px + var(--ui-top,0px)))}
body.specFlying .tb:is(.fire,.jump,.ads,.crouch,.reload,.nade){font:700 clamp(12px,1.35vw,16px)/1 ui-monospace,Menlo,monospace!important;color:#effff8;background:#091d22cc;border-color:#a1eed0}
/* a sortie (src/config_drone_sortie.js): the pilot sees the hits it lands, and SWAP is the boost button */
body.specFlying.droneSortie :is(#hitmarker,#pending,#nums){visibility:visible}
body.touch.specFlying.droneSortie #touch .tb.swap{visibility:visible;opacity:1;border-style:solid;font:700 clamp(12px,1.35vw,16px)/1 ui-monospace,Menlo,monospace!important;color:#effff8;background:#091d22cc;border-color:#a1eed0}
body.touch.specFlying.droneSortie.droneBoostWait #touch .tb.swap{opacity:.42;border-style:dashed}
.specMark[data-team="0"],.specMark[data-team="1"]{transform:translate(10px,-150%);padding:2px 5px;background:#0b1c23c9;border-left:2px solid currentColor;letter-spacing:.06em}
.specMark[data-team="0"]{color:#8cdfff}.specMark[data-team="1"]{color:#ff9e83}
.specMark{color:#ffdf83;font-size:13px;transform:translate(-50%,-100%)}
/* the pilot's view: no text under 13 px, larger on a touch screen (an iPad at arm's length) */
body.touch :is(#specFeed,.specMark){font-size:clamp(14px,1.45vw,18px)}
/* the two figures a pilot flies by, battery and rounds, a size up */
#specFeed :is(#specRadio,#specAmmo){font-size:clamp(15px,2.1vh,19px)}
/* the corner map stays up in flight (src/hud_minimap.js centres it on the drone); the plate of its corner moves under it */
body.specFlying.pilotMap #minimap{visibility:visible}
body.specFlying.pilotMap.mm-on:not(.mm-mirror) #specCall{top:calc(var(--mm-bottom,148px) + 10px)}
body.specFlying.pilotMap.mm-on.mm-mirror #specFeed #specRadio{top:calc(var(--mm-bottom,148px) + 10px)}
body.specFlying.pilotMap.mm-on:not(.mm-mirror) #banner.show.result{top:max(27%,calc(var(--mm-bottom,148px) + 64px))}
/* the pilot's own body: on it when in view, else on the screen edge with an arrow that points the way */
#specBody{position:absolute;left:0;top:0;display:flex;align-items:center;gap:6px;padding:3px 8px;background:#081c20d9;border:1px solid #8cdfffb3;border-radius:3px;color:#d8f4ff;letter-spacing:.06em;white-space:nowrap;pointer-events:none;transform:translate(-50%,-135%)}
#specBody[hidden]{display:none}
#specBody.edge{transform:translate(-50%,-50%)}
#specBody svg{width:14px;height:14px;flex:none;transform:rotate(var(--turn,180deg))}
#specBody:not(.edge)::after{content:'';position:absolute;left:50%;top:100%;margin-left:-5px;border:5px solid transparent;border-top-color:#8cdfff}
/* an enemy the camera sees: thin corners, nothing else */
.specSpot{position:absolute;left:0;top:0;box-sizing:border-box;pointer-events:none;transform:translate(-50%,-50%);opacity:.85;--c:#ffb29c;--l:7px;background:
linear-gradient(var(--c),var(--c)) left top/var(--l) 2px no-repeat,linear-gradient(var(--c),var(--c)) left top/2px var(--l) no-repeat,
linear-gradient(var(--c),var(--c)) right top/var(--l) 2px no-repeat,linear-gradient(var(--c),var(--c)) right top/2px var(--l) no-repeat,
linear-gradient(var(--c),var(--c)) left bottom/var(--l) 2px no-repeat,linear-gradient(var(--c),var(--c)) left bottom/2px var(--l) no-repeat,
linear-gradient(var(--c),var(--c)) right bottom/var(--l) 2px no-repeat,linear-gradient(var(--c),var(--c)) right bottom/2px var(--l) no-repeat;filter:drop-shadow(0 0 1px #071d20)}
.specSpot[hidden]{display:none}
`;
const ARROW = '<path d="M12 3 20 20 12 15.5 4 20Z" fill="currentColor"/>';
export function createSpecialsHud(doc) {
  if (!doc?.body) return {sync() {}};
  const node = (tag, id, parent) => {
    const el = doc.createElement(tag);
    if (id) el.id = id;
    parent.appendChild(el);
    return el;
  };
  node('style', '', doc.head).textContent = css;
  const feed = node('div', 'specFeed', doc.body);
  feed.hidden = true;
  const scan = node('div', 'specStatic', feed), noise = node('div', 'specNoise', feed);
  const call = node('div', 'specCall', feed), radio = node('div', 'specRadio', feed),
        alt = node('div', 'specAlt', feed);
  call.className = radio.className = alt.className = 'specPlate';
  const aim = node('div', 'specAim', feed);
  for (let i = 0; i < 4; i++) node('i', '', aim);
  node('b', '', aim);
  const ammo = node('div', 'specAmmo', feed), ammoText = node('span', '', ammo), ammoBar = node('u', '', ammo);
  ammo.className = 'specPlate';
  let lastGap = -1, lastAmmo = -1;
  // the pilot's aids (src/pilot_view.js): the marker of the pilot's own body and the brackets on soldiers in view
  const body = node('div', 'specBody', feed), bodyArrow = doc.createElementNS ? doc.createElementNS('http://www.w3.org/2000/svg', 'svg') : node('i', '', body);
  if (bodyArrow.setAttribute) { bodyArrow.setAttribute('viewBox', '0 0 24 24'); bodyArrow.innerHTML = ARROW; }
  if (bodyArrow.parentNode !== body) body.appendChild(bodyArrow);
  const bodyText = node('span', '', body), spotEls = [];
  body.hidden = true;
  let bodyKey = '', turn = null;
  const place = (el, x, y) => { el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px'; };
  function aids(info) {
    const m = info.body || null;
    if (body.hidden === !!m) body.hidden = !m;
    if (m) {
      place(body, m.x, m.y);
      const key = Math.round(m.dist) + getLang();
      if (key !== bodyKey) { bodyKey = key; write(bodyText, t('pilotBody', { n: Math.round(m.dist) })); }
      body.classList.toggle('edge', !!m.edge);
      const deg = m.edge ? Math.round(m.angle * 180 / Math.PI / 5) * 5 : null;
      if (deg !== turn) { turn = deg; if (bodyArrow.style) { bodyArrow.style.display = deg == null ? 'none' : ''; body.style.setProperty('--turn', (deg || 0) + 'deg'); } }
    }
    const spots = info.spots || [];
    for (let i = 0; i < Math.max(spotEls.length, spots.length); i++) {
      const el = spotEls[i] || (spotEls[i] = Object.assign(node('div', '', feed), { className: 'specSpot' })), s = spots[i];
      if (el.hidden === !!s) el.hidden = !s;
      if (!s) continue;
      place(el, s.x, s.y);
      el.style.width = Math.round(s.w) + 'px'; el.style.height = Math.round(s.h) + 'px';
    }
  }
  const root = node('div', 'specHud', doc.body), ring = node('div', 'specTimer', root),
        seconds = node('b', '', ring);
  ring.hidden = true;
  const label = node('span', '', root), hint = node('span', '', root), pips = [];
  const write = (el, s) => {
    if (el.textContent !== s) el.textContent = s;
  };
  return {
    sync(info) {
      const d = info?.drone, s = info?.shrink;
      const flying = d?.phase === 'flying' || d?.phase === 'diving';
      if (feed.hidden === flying) {
        feed.hidden = !flying;
        doc.body.classList.toggle('specFlying', flying);
        doc.body.classList.toggle('droneSortie', flying && !!info.sortie);
        doc.body.classList.toggle('pilotMap', flying && PILOT_VIEW.minimap);
      }
      if (flying) aids(info);
      if (flying) {
        write(call, '●  ' + t('drone.cam') + '  /  ' + t(d.diving ? 'drone.dive' : 'drone.live'));
        write(radio, t('drone.bat') + ' ' + Math.ceil(d.batteryS) + 's   ·   ' + (info.sortie
          ? t('droneHull', { n: Math.ceil(d.hp) }) + '   ·   ' + t('droneBody', { n: Math.max(0, Math.ceil(info.bodyHp || 0)) })
          : t('drone.sig') + ' ' + Math.round(d.signal * 100) + '%'));
        const plate = 'specPlate low' + (info.hurt ? 2 : d.low || 0);
        if (radio.className !== plate) radio.className = plate;
        doc.body.classList.toggle('droneBoostWait', !!info.sortie && !d.boosting && d.boost < 1);
        const fire = info.fireKey ? t('drone.keyGun', { key: info.fireKey }) : t('drone.fireGun');
        const dive = fire + '  ·  ' + t('drone.keyDive', { key: info.diveKey || 'E' }) + (info.bombHint ? '  ·  ' + info.bombHint : '') +
          (info.sortie && !info.touch ? '  ·  ' + boostHint(d, info) : '');
        const climb = t('drone.keysFly', { up: info.climbKey || t('drone.space'), down: info.descendKey || 'C' });
        // the way home is named on the line too: the warnings say RECALL, and only the Help sheet said how (B2)
        const keys = info.touch ? dive : dive + '  ·  ' + climb + (info.recallKey ? '  ·  ' + t('droneRecallKey', { key: info.recallKey }) : '');
        write(alt, t('drone.alt') + ' ' + (info.altitude || 0).toFixed(1) + ' m   /   ' + (d.diving ? t('drone.diving') : keys));
        const gap = Math.round(aimGap(d.spread || DRONE_GUN.spread, info.fov, doc.defaultView?.innerHeight || 0));
        if (gap !== lastGap) { lastGap = gap; aim.style.setProperty('--gap', gap + 'px'); }
        const left = Number.isFinite(d.ammo) ? d.ammo : DRONE_GUN.mag;
        if (left + getLang() !== lastAmmo) {
          lastAmmo = left + getLang();
          write(ammoText, t('drone.gun') + '  ' + (left > 0 ? left + ' / ' + (d.mag || DRONE_GUN.mag) : t('drone.empty')));
          ammoBar.style.setProperty('--left', (left / (d.mag || DRONE_GUN.mag)) * 100 + '%');
          ammo.classList.toggle('low', left <= (d.mag || DRONE_GUN.mag) / 6);
        }
        scan.style.opacity = String(.25 + (1 - d.signal) * .45);
        noise.style.opacity = String(info.sortie && info.hurt && !info.calm ? .55 : (1 - d.signal) * .8); // a hit shakes the picture
      }
      const small = s?.phase === 'small' || s?.phase === 'blocked' || s?.phase === 'growing';
      ring.hidden = !small;
      if (small) {
        ring.style.setProperty('--left', Math.max(0, s.timeLeft / SHRINK.duration) * 360 + 'deg');
        write(seconds, Math.ceil(s.timeLeft) + 's');
      }
      write(
          label,
          small              ? t(s.phase === 'blocked'     ? 'shrink.noRoom' :
                                      s.phase === 'growing' ? 'shrink.growing' :
                                                              'shrink.small') :
              s?.meter > .02 ? t('shrink.meter', { n: Math.round(s.meter * 100) }) :
              info?.droneNone ? t('drone.none') :
              info?.waitS > 0 ? t('droneWait', { n: Math.ceil(info.waitS) }) :
                               '');
      write(hint, info?.grapple?.hint || '');
      const marks = info?.marks || [];
      for (let i = 0; i < Math.max(pips.length, marks.length); i++) {
        const pip = pips[i] ||= node('div', '', doc.body), m = marks[i];
        pip.hidden = !m;
        if (m) {
          pip.className = 'specMark';
          pip.dataset.team = m.team;
          write(pip, m.label);
          pip.style.left = m.x + 'px';
          pip.style.top = m.y + 'px';
        }
      }
    }
  };
}
