// Every string of the kill-streak rewards, in both languages, keyed 'ks_<name>': a plain table registered in
// src/text_all.js; st(name, vars) in src/streaks_hud.js reads them through t().
const EN_ = {
  streak: 'STREAK', ready3: 'AIR STRIKE or SUPPLY ready', ready5: 'SENTRY ready', press: 'press {key}', keyTouch: 'REWARD',
  callHint: 'FIRE: air strike on the rings · {key}: supply crate here instead · AIM: put away',
  sentryHint: 'FIRE or {key}: place the sentry · AIM: put away', badSpot: 'No room here', tooFar: 'Too far away',
  incoming: 'AIR STRIKE INCOMING · MOVE!', friendly: 'Your team\'s air strike: keep clear', earned3: 'Streak of {n}: air strike or supply crate', earned5: 'Streak of {n}: sentry turret',
  crateTaken: 'Supplies: ammo, grenades and health', sentryDown: 'Your sentry is down', lobbySwitch: 'Kill-streak rewards',
};
const ZH_ = {
  streak: '连杀', ready3: '空袭或补给已就绪', ready5: '哨戒炮已就绪', press: '按 {key}', keyTouch: '奖励',
  callHint: '开火：对圆圈处空袭 · {key}：改为在此投放补给 · 瞄准：收起',
  sentryHint: '开火或 {key}：放置哨戒炮 · 瞄准：收起', badSpot: '这里放不下', tooFar: '太远了',
  incoming: '空袭来袭 · 快跑！', friendly: '本队空袭：请远离', earned3: '{n} 连杀：空袭或补给箱', earned5: '{n} 连杀：哨戒炮',
  crateTaken: '补给：弹药、手雷和生命值', sentryDown: '你的哨戒炮被摧毁了', lobbySwitch: '连杀奖励',
};
const prefixed = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => ['ks_' + k, v]));
export const STREAK_TEXT = { en: prefixed(EN_), zh: prefixed(ZH_) };
