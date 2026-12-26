// What the menu's weapon card says a weapon does (src/menu_weapon.js, lines chosen by src/menu_facts.js
// weaponCard). Part of the menu's table (src/menu_text.js spreads both halves in).
//   wc.<id>        one line for a weapon whose own description is history, not use (the real guns)
//   wc.<id>.1..3   three short lines for a gadget, which nobody can guess from four gun facts
//   wct.<id>       the gadget's line on the start screen's Weapon tile
// Every other weapon shows its description from the game data (src/text_data.js weaponDesc).
// Numbers come from the game's tables as {placeholders}, so a retune cannot leave a wrong card behind.
export const WCARD_EN = {
  round1: '1 round',
  'wc.m4a1': 'Full-auto rifle with a gentle kick. Three body hits out to medium range.',
  'wc.ak12': 'The hardest-hitting rifle: three body hits even far away. It kicks hard and fires a little slower.',
  'wc.qbz191': 'Rifle with a 3x sight for far targets. Four body hits, or a headshot and one more.',
  'wc.mp7': 'Small and very fast, {n} rounds. Strong up close, weak far away.',
  'wc.m82': 'Huge sniper rifle with {n} rounds and no bolt to work. Two body hits. Heavy to carry.',
  'wc.benelli': 'Shotgun with {n} shells that fires faster than the BREACHER; each shell hits a little lighter.',
  'wc.qbu203': 'Bolt-action sniper rifle, {n} rounds. Two body hits. The lightest of the sniper rifles.',
  'wc.grapple.1': 'Shoot the hook at a wall or a ledge up to {range} m away: the rope pulls you there.',
  'wc.grapple.2': 'Jump or fire again to let go.',
  'wc.grapple.3': 'Hook a person to pull them towards you. It hardly hurts them.',
  'wc.drone.1': 'You fly it and see through its camera, for up to {mins} minutes.',
  'wc.drone.2': 'It has a gun with {rounds} rounds, one bomb to drop and one dive that blows it up.',
  'wc.drone.3': 'Your body stays behind and cannot move: hide first. {n} drones a match.',
  'wc.shrink.1': 'Hold the beam on someone within {range} m for {hold} second.',
  'wc.shrink.2': 'They shrink to half size for {secs} seconds: faster, harder to hit, and their shots do less.',
  'wc.shrink.3': 'The beam itself does no damage. Bring a friend, or swap to the revolver.',
  'wct.grapple': 'Hook and rope · climb anywhere',
  'wct.drone': 'Flies · gun, bomb and dive',
  'wct.shrink': 'Shrinks an enemy · no damage',
};

export const WCARD_ZH = {
  round1: '1 发',
  'wc.m4a1': '全自动步枪，后坐力小。中距离内打中身体三枪就倒。',
  'wc.ak12': '威力最大的步枪：很远也只要打中身体三枪。后坐力大，射速稍慢。',
  'wc.qbz191': '带 3 倍镜的步枪，适合打远处。打中身体四枪，或者爆头再补一枪。',
  'wc.mp7': '小巧，射速极快，弹匣 {n} 发。近处厉害，远处威力小。',
  'wc.m82': '巨大的狙击步枪，{n} 发，不用拉栓。打中身体两枪就倒。很重，跑不快。',
  'wc.benelli': '{n} 发的霰弹枪，比破门者打得快，每发威力稍小。',
  'wc.qbu203': '栓动狙击步枪，{n} 发。打中身体两枪就倒。狙击步枪里最轻便的一支。',
  'wc.grapple.1': '把钩爪射向 {range} 米内的墙或边缘，绳子会把你拉过去。',
  'wc.grapple.2': '按跳或再开一枪就松开。',
  'wc.grapple.3': '钩住人能把他拉向你，几乎不造成伤害。',
  'wc.drone.1': '由你操控飞行，通过它的镜头看，最多飞 {mins} 分钟。',
  'wc.drone.2': '它有一挺 {rounds} 发的机枪、一枚可以投下的炸弹，还能俯冲自爆一次。',
  'wc.drone.3': '你的身体留在原地不能动：先躲好。每场 {n} 架。',
  'wc.shrink.1': '把光束对准 {range} 米内的人，持续 {hold} 秒。',
  'wc.shrink.2': '对方缩小一半，持续 {secs} 秒：跑得更快、更难打中，但开枪的伤害变低。',
  'wc.shrink.3': '光束本身不造成伤害。和队友配合，或者换左轮。',
  'wct.grapple': '钩爪和绳索 · 哪里都能爬',
  'wct.drone': '会飞 · 机枪、炸弹和俯冲',
  'wct.shrink': '把敌人缩小 · 不造成伤害',
};
