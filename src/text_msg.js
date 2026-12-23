// Messages that travel as English text and are translated where they are shown: the loading
// bar's steps (src/match_prep.js, src/main.js, src/asset_loading.js pass plain labels), and the relay's and the
// network code's error texts (server.js / edge MSG, Error.message from src/net.js). tMsg(text) returns the
// Chinese when the language is Chinese and the text is known, else the text unchanged. Every toast passes through
// it (src/hud.js toast), so a plain English toast listed here is shown in Chinese.
// test/i18n_msg.test.mjs checks that every loading label written in those files is listed here.
import { getLang } from './i18n.js';

const EXACT = {
  // loading bar
  'Preparing': '准备中', 'Preparing arena': '正在准备战场', 'Starting match': '比赛即将开始', 'Arena ready': '战场就绪',
  'Downloading map': '正在下载地图', 'Building arena': '正在搭建战场', 'Arena built': '战场搭建完成',
  'Preparing soldiers': '正在准备士兵', 'Soldiers ready': '士兵就绪', 'Loading vehicles': '正在载入车辆', 'Vehicles ready': '车辆就绪',
  'Preparing weapons': '正在准备武器', 'Preparing hands': '正在准备手臂模型', 'Compiling weapons': '正在编译武器',
  'Weapons ready': '武器就绪', 'Preparing graphics': '正在准备画面', 'Preparing reflections': '正在准备反射',
  'Shader preparation complete': '着色器准备完成', 'Drawing effects': '正在绘制特效', 'Graphics ready': '画面就绪',
  'Preparing audio': '正在准备声音', 'Building arena geometry': '正在搭建场景', 'Merging arena geometry': '正在合并场景',
  'Lighting arena': '正在布置灯光', 'Starting renderer': '正在启动渲染器', 'Ready': '就绪', 'Preparing scene': '正在准备场景',
  'Creating arena materials': '正在生成材质', 'Waiting for other players': '等待其他玩家',
  'Preparing arena artwork': '正在准备战场贴图', 'Getting the soldiers ready': '士兵正在就位',
  // relay (server.js MSG and its other texts)
  'No match has that code. Check with the host.': '没有这个房间码，请和房主核对。',
  'That match already has two players.': '这场比赛已经有两名玩家了。',
  'The server is busy. Try again in a minute.': '服务器繁忙，请一分钟后再试。',
  'This page is out of date. Refresh to play.': '页面版本过旧，请刷新后再玩。',
  'The host removed you from the match.': '房主把你移出了比赛。',
  'The host’s game is not open right now (another app or a locked screen). Ask the host to go back to the game, then join again.':
    '房主的游戏现在没有打开（切到了别的应用或锁屏了）。请房主回到游戏，然后重新加入。',
  'Host did not reconnect. Match ended.': '房主没有重新连接，比赛结束。',
  'Seat unavailable.': '位置不可用。', 'Pairing unavailable. Try the room code.': '无法自动配对，请使用房间码。',
  'Invalid room request.': '无效的房间请求。',
  // src/net.js and src/lobby_pair.js errors
  'Disconnected from the LAN server.': '与局域网服务器断开连接。',
  'Could not open a connection to the LAN server': '无法连接局域网服务器',
  'Cannot reach the LAN server. Start it with "node server.js" and open the page from the address it prints.':
    '连不上局域网服务器。请运行 "node server.js"，再从它显示的地址打开页面。',
  'Invalid seat response': '位置响应无效', 'Server error': '服务器错误', 'The LAN server did not answer': '局域网服务器没有响应',
  'This relay supports room codes. Use Host or Join.': '这个服务器只支持房间码，请创建或加入房间。',
  'Offer expired.': '邀请已过期。',
  // in-match toasts written as plain English (src/main.js, src/lobby_recovery.js, src/hud_coach.js, src/aim_toggle.js)
  'Graphics were reset - restoring': '画面被重置，正在恢复', 'Graphics could not be restored - reload the page': '画面无法恢复，请刷新页面',
  'Controls guide will start next match': '操作引导将在下一场比赛开始', 'Reconnected': '已重新连接', 'Reconnecting…': '正在重新连接…',
  'Using a Magic Mouse? Switch Aim to Toggle in Settings': '在用妙控鼠标？请在设置里把瞄准改成“切换”',
};

// the Ultra effects a slow frame switches off (src/render_ultra.js LABELS)
const EFFECT_ZH = { 'ambient occlusion': '环境光遮蔽', 'contact shadows': '接触阴影', reflections: '反射', 'soft shadows': '软阴影', 'light shafts': '光束' };

// [pattern, Chinese with $1 ... or a replacer function]
const PATTERNS = [
  [/^That match is full \((\d+) players\)\.$/, '这场比赛已满（$1 人）。'],
  [/^Waiting for other players \((\d+)\/(\d+)\)$/, '等待其他玩家（$1/$2）'],
  [/^Downloaded ([\d.]+) MB in ([\d.]+) s$/, '已下载 $1 MB，用时 $2 秒'],
  [/^(Preparing|Prefetching|Loading|Downloading) .+$/, '正在准备战场贴图'],
  [/^(.+) reconnecting…$/, '$1 正在重新连接…'],
  [/^Graphics: (.+) off for performance$/, (_, fx) => '为保证流畅，已关闭画面效果：' + (EFFECT_ZH[fx] || fx)],
];

export const MSG_ZH = Object.freeze({ ...EXACT });
export const MSG_PATTERNS = PATTERNS;

export function tMsg(text) {
  if (typeof text !== 'string' || getLang() !== 'zh') return text;
  if (Object.hasOwn(EXACT, text)) return EXACT[text];
  for (const [re, zh] of PATTERNS) if (re.test(text)) return text.replace(re, zh);
  return text;
}
