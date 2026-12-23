// The team callouts' words, English and Simplified Chinese, registered in src/text_all.js.
//   voiceVol, callouts, captions      the Settings > Sound labels
//   vo.<kind>.<n>                     the variants of each line ({p}: the location words, {name}: a fallen team-mate)
//   vo.w.<word>                       the location words ({a}: a named place, from src/text_area.js in Chinese)
// Pure data: src/voice_lines.js reads it directly so the lines can be made in either language.
const LINES = {
  spot: [['Enemy{p}!', '敌人{p}！'], ['Contact{p}!', '发现敌人{p}！']],
  enemyDown: [['Enemy down!', '敌人倒下！'], ['Got one!', '干掉一个！']],
  clear: [['Area clear.', '这边安全。'], ['Clear here.', '区域安全。']],
  nadeWarn: [['Grenade{p}!', '手雷{p}！'], ['Grenade, get clear{p}!', '小心手雷{p}！']],
  air: [['Enemy drone{p}!', '敌方无人机{p}！'], ['Drone overhead{p}!', '头上有无人机{p}！']],
  covering: [["I've got you covered.", '我掩护你。'], ['Covering you.', '掩护你。']],
  reload: [['Reloading!', '换弹！'], ['Changing mag!', '正在换弹！']],
  reloadCover: [['Reloading, cover me!', '换弹，掩护我！']],
  nadeOut: [['Grenade out!', '扔手雷！'], ['Frag out!', '手雷出手！']],
  droneUp: [['Drone up.', '无人机起飞。'], ['Launching drone.', '放出无人机。']],
  hurt: [['Taking fire!', '遭到攻击！'], ["I'm hit!", '我中弹了！']],
  lowHp: [["I'm hurt bad!", '我伤得很重！'], ['Need help here!', '需要支援！']],
  manDown: [['Man down!', '有人倒下！'], ['We lost {name}!', '{name}阵亡！']],
  roundStart: [["Let's go!", '出发！'], ['Move out!', '行动！']],
  won: [['We got them!', '我们赢了！'], ["That's the match!", '赢了！']],
  lost: [['They got us.', '我们输了。'], ['We get them next time.', '下次赢回来。']],
  flagGot: [["I've got their flag!", '我拿到他们的旗了！'], ['Flag in hand, cover me!', '旗在我手上，掩护我！']],
  flagBack: [['Our flag is back!', '我们的旗夺回来了！'], ['Flag returned!', '旗子送回去了！']],
};

const WORDS = {
  ahead: ['ahead of you', '你前方'], left: ['on your left', '你左边'], right: ['on your right', '你右边'],
  behind: ['behind you', '你后方'], upstairs: ['upstairs', '楼上'], high: ['high', '高处'], below: ['below', '下方'],
  near: ['near {a}', '{a}附近'], close: ['close', '很近'], sep: [', ', '，'],
};

const en = { voiceVol: 'Team voice volume', callouts: 'Team callouts (spoken)', captions: 'Callout captions' };
const zh = { voiceVol: '队友语音音量', callouts: '队友语音报点', captions: '报点字幕' };
for (const [kind, list] of Object.entries(LINES)) list.forEach(([e, z], i) => { en[`vo.${kind}.${i}`] = e; zh[`vo.${kind}.${i}`] = z; });
for (const [w, [e, z]] of Object.entries(WORDS)) { en['vo.w.' + w] = e; zh['vo.w.' + w] = z; }

export const VOICE_COUNTS = Object.freeze(Object.fromEntries(Object.entries(LINES).map(([k, l]) => [k, l.length])));
export const VOICE_TEXT = { en, zh };
