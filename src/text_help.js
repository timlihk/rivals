// The controls help (src/help_data.js) and the first-run coach (src/hud_coach_steps.js) in Chinese. The English
// stays in those files; this table copies it under keys made from the English label, so a new help row or coach
// step without Chinese fails test/i18n.test.mjs ("every help row and coach step has Chinese").
//   help.sec.<section title>   help.<row label>  help.<row label>.keys  help.<row label>.touch
//   help.note.<note title>  help.note.<note title>.text      coach.<step id>.<touch|touchMirror>
import { HELP_SECTIONS, HELP_NOTES } from './help_data.js';
import { COACH_STEPS } from './hud_coach_steps.js';

const SEC_ZH = {
  Movement: '移动', Shooting: '射击', 'Specials (grapple, drone, shrink ray)': '特殊武器（钩爪、无人机、缩小枪）', Match: '比赛',
  'Kill-streak rewards (team matches)': '连杀奖励（团队比赛）',
};

// [label, keys, touch]
const ROW_ZH = {
  Move: ['移动', 'W A S D 或方向键', '在屏幕的移动一侧拖动，使用摇杆。'],
  Sprint: ['冲刺', '按住 Shift（消耗体力）', '把摇杆推到最前'],
  Jump: ['跳', '空格', '点“跳”'],
  Crouch: ['蹲', '按住 C', '点“蹲”蹲下，再点一次站起'],
  Slide: ['滑铲', '在地面冲刺时按 C（消耗体力）', '摇杆推到最前时点“蹲”'],
  'Lean out of cover (left / right)': ['探身（左 / 右）', '按住 Q / E', '在墙角瞄准会自动探身。在设置里打开“左探 / 右探”可手动控制。'],
  'Vault a wall, mantle a ledge': ['翻墙、攀上边缘', '跑向它并按空格；助跑能翻得更高', '在墙边或边缘点“跳”。默认冲刺撞上矮障碍也会翻过去。'],
  Fire: ['开火', '鼠标左键', '按住“开火”并拖动瞄准。把视角拖动滑到“开火”上即开始射击。第二个“开火”键能空出转视角的拇指。'],
  'Aim / look through the scope': ['瞄准 / 用瞄具看', '鼠标右键（设置里选按住或切换），或按住 F', '点“瞄准”瞄准，再点一次取消'],
  'Scope zoom, one step per press': ['瞄具变倍，每按一次一档', '瞄准时滚轮，或 + / −，或 ] / [', '用多档瞄具瞄准时点 + / −。触屏没有瞄具模式键（已关闭）。'],
  'Hold breath to steady the scope': ['屏息稳住瞄具', '用放大瞄具瞄准时按 Shift', '用放大瞄具瞄准时点“屏息”。触屏本身已把瞄具晃动减少 40%。'],
  Reload: ['换弹', 'R', '点“换弹”'],
  Grenade: ['手雷', '按住 G，松开投出', '按住“手雷”，向上滑加远，松手投出'],
  'Pick a weapon': ['选武器', '1 / 2 / 3，或滚轮轮换', '点“切枪”在三个武器位间轮换'],
  'Back to the last weapon': ['切回上一把武器', 'X', '触屏没有这个键：“切枪”只向后轮换'],
  'Detonate the remote charges': ['引爆遥控炸药', '放置炸药后点右键', '点“瞄准”，炸药在外时它显示为“引爆”'],
  'Grapple gun: throw the hook': ['钩爪枪：射出钩子', '对着墙、边缘或人点左键', '开火'],
  'Grapple gun: let go': ['钩爪枪：松开', '再点左键，或按空格', '再点“开火”，或点“跳”'],
  'Spy drone: launch, then shoot its gun': ['侦察无人机：放飞后用机枪射击', '左键放飞，按住左键用无人机机枪射击（子弹很少，不用换弹）', '点“开火”放飞，之后“开火”就是无人机机枪'],
  'Spy drone: speed boost': ['侦察无人机：加速', '飞行时按 Shift', '无人机在外时“切枪”显示为“加速”'],
  'Spy drone: dive and blow up': ['侦察无人机：俯冲自爆', '飞行时按 E', '无人机在外时“换弹”显示为“俯冲”'],
  'Spy drone: drop its grenade': ['侦察无人机：投下手雷', '飞行时按 G（每次飞行一枚）', '无人机在外时“手雷”显示为“投弹”'],
  'Use a reward (3 kills in a row: air strike or supply crate; 5: sentry)': ['使用奖励（连杀 3 人：空袭或补给箱；连杀 5 人：哨戒炮）', 'T 打开；鼠标左键使用；鼠标右键收起', '“奖励”（仅在有奖励时可用），然后点“开火”；“瞄准”收起'],
  'Supply crate instead of the air strike': ['改投补给箱，不用空袭', '空袭圆圈出现时再按 T', '再点“奖励”（仅在有奖励时可用）'],
  'Take supplies (ammo, grenades, health)': ['领取补给（弹药、手雷、生命值）', '走到本队的补给箱上', '走到补给箱上'],
  'Spy drone: recall': ['侦察无人机：召回', '鼠标右键', '点“瞄准”，无人机在外时它显示为“召回”'],
  'Spy drone: climb, descend': ['侦察无人机：上升、下降', '飞行时按住空格 / C', '“跳”显示为“上升”，“蹲”显示为“下降”'],
  'Shrink ray: hold the beam on a target': ['缩小枪：光束对准目标不放', '按住左键', '按住“开火”'],
  'Action on screen (skip, get in, drop ...) when one is offered': ['屏幕上出现动作时执行（跳过、上车、投弹……）', 'L（提示上显示的键）；有些要长按', '点“跳”上方出现的按钮；需要长按的会填满一圈'],
  'Shared practice': ['共同练习', '按 J 试一次重生，按 K 由房主开始计分', '点“重生”。房主可以点“开始计分”'],
  'Mark a spot for your team (team battle and co-op; it shows for 6 seconds, never to the other team)': ['给队友标记一个位置（团队战和合作生存；显示 6 秒，对方队伍看不到）', '鼠标中键或 V，每秒最多一次', '点“标记”（团队战和合作生存中开启）'],
  'Scoreboard (team battle only)': ['记分板（仅团队战）', '按住 Tab', '点“比分”显示，再点一次隐藏'],
  'Watch the next team mate (while dead)': ['观看下一位队友（阵亡时）', '左键', '点画面'],
  'Skip the replay of how you were killed': ['跳过你被击倒经过的回放', '空格或鼠标左键', '轻触回放画面任意处'],
  'Change weapon (while dead)': ['更换武器（阵亡时）', 'B：暂停重生倒计时并放开鼠标。然后点一把武器，或用方向键 / 1-9；按 B 或 Esc 关闭', '点“更换武器”，再点一把武器'],
  'Deploy after picking a weapon (while dead)': ['选好武器后出发（阵亡时）', 'Enter', '点“出发”'],
  'Pause, settings, quit': ['暂停、设置、退出', 'Esc', '点暂停（II）键。'],
};

// [title, text]
const NOTE_ZH = {
  'Full screen': ['全屏', '在开始界面或暂停卡片上点“全屏”。设置 > 画面 > 全屏选“自动”时，比赛开始或继续时也会自动全屏。按 Esc（或平板的系统手势）退出全屏并暂停；点“继续”回到全屏。在 Android 上，添加到主屏幕后会以全屏打开游戏。'],
  'Bullet drop': ['子弹下坠', '子弹会随距离下坠。用放大瞄具上的刻度判断下坠量。'],
  Penetration: ['穿透', '薄掩体能减少伤害。砖墙、混凝土和钢板能挡住子弹。'],
  'Loadout groups': ['武器分组', '选枪界面按类别分区：步枪、制式武器（M4A1、AK-12、QBZ-191、MP7、巴雷特 M82、贝内利 M4、QBU-203）、重武器、特种和特殊武器（无人机、钩爪、缩小枪）。房主可以在一场比赛里关闭特殊武器。'],
  'Team callouts': ['队友报点', '团队战中，队友和机器人会用页面的语言报出看到的和正在做的事（敌人在前方、换弹、手雷）。设置 > 声音里可以调节队友语音音量，并开关语音报点和字幕；设备没有该语言的本地语音时仍会显示字幕。'],
  'Weapon in hand': ['手中的武器', '制式武器和特殊武器共用同一组触屏按键：开火、瞄准、换弹、手雷和切枪的位置不变，只有部分文字会变（引爆、召回、上升、下降，无人机在外时“换弹”显示为“俯冲”、“手雷”显示为“投弹”、“切枪”显示为“加速”）。'],
  'Drone sorties': ['无人机出击', '每次最多飞行 5 分钟：200 发子弹（三发一组）、一枚手雷，每场 4 架。先躲好，再放飞、标记敌人、只打一次，在没电前召回。带着手雷俯冲威力最大。嗡嗡声会暴露无人机，而飞行时你的本体站着不动。房主也可以选经典无人机。'],
};

// step id -> { touch, touchMirror? } (desktop prompts name the bound keys: src/keybind_text.js coach*)
const COACH_ZH = {
  look: { touch: '拖动右半边转视角', touchMirror: '拖动左半边转视角' },
  move: { touch: '拖动左半边移动', touchMirror: '拖动右半边移动' },
  fire: { touch: '按住“开火”射击' },
  aim: { touch: '点“瞄准”打开瞄具' },
  reload: { touch: '点“换弹”补满弹药' },
  sprint: { touch: '摇杆推满冲刺，“蹲”滑铲' },
  crouch: { touch: '点“蹲”蹲下' },
  swap: { touch: '点“切枪”换武器' },
  frag: { touch: '按住“手雷”，松手投出' },
  ready: { touch: '准备好了' },
};

const STATIC = {
  en: { 'help.title': 'Controls', 'help.close': 'Close', 'help.action': 'Action', 'help.kb': 'Keyboard + mouse', 'help.touch': 'Touch controls',
    'help.colon': ': ', 'coach.skip': 'Skip', 'coach.skipDesktop': 'Esc · Skip', 'coach.skipAria': 'Skip controls guide', 'coach.replay': 'Replay controls guide' },
  zh: { 'help.title': '操作说明', 'help.close': '关闭', 'help.action': '动作', 'help.kb': '键盘 + 鼠标', 'help.touch': '触屏操作',
    'help.colon': '：', 'coach.skip': '跳过', 'coach.skipDesktop': 'Esc · 跳过', 'coach.skipAria': '跳过操作引导', 'coach.replay': '重看操作引导' },
};

function build() {
  const en = { ...STATIC.en }, zh = { ...STATIC.zh };
  const put = (k, e, z) => { en[k] = e; if (z != null) zh[k] = z; };
  for (const s of HELP_SECTIONS) {
    put('help.sec.' + s.title, s.title, SEC_ZH[s.title]);
    for (const r of s.rows) {
      const z = ROW_ZH[r.label] || [];
      put('help.' + r.label, r.label, z[0]);
      put('help.' + r.label + '.keys', r.keys, z[1]);
      put('help.' + r.label + '.touch', r.touch, z[2]);
    }
  }
  for (const [what, text] of HELP_NOTES) {
    const z = NOTE_ZH[what] || [];
    put('help.note.' + what, what, z[0]);
    put('help.note.' + what + '.text', text, z[1]);
  }
  for (const step of COACH_STEPS) {
    for (const v of ['touch', 'touchMirror']) if (step[v]) put('coach.' + step.id + '.' + v, step[v], COACH_ZH[step.id]?.[v]);
  }
  return { en, zh };
}

// built on first use: src/hud_coach_steps.js reaches this module through src/keybind_hints.js -> menu_text.js
let built = null;
export const helpText = () => (built ||= build());
