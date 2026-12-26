// Names that live in the game data (weapons, maps, weather, bot skill, medals): the English stays in the data
// files, the Chinese is here, keyed by the data's id. The English table is built from the data, so the parity
// test (test/i18n.test.mjs) fails when a weapon, map or weather is added without a Chinese name.
// Helpers: weaponName(w), weaponShort(w), weaponClass(w), weaponDesc(w), weaponCountry(w), mapName(key),
// mapDesc(key), weatherLabel(key), weatherDesc(key), diffLabel(key), medalLabel(id), guideTip(map). It registers itself: import it
// where these names are shown (it pulls in the map list, so the plain text tables do not import it).
import { WEAPONS, DIFFICULTY } from './config.js';
import { MAPS, MAP_ORDER } from './maps.js';
import { PRESETS } from './weather_presets.js';
import { MEDAL_LABEL } from './medal_rules.js';
import { GUIDES } from './map_guidance.js';
import { t, hasText, registerText } from './i18n.js';

// [name, short name, class, description, country]; real designations (M4A1, AK-12 ...) stay as they are
const W_ZH = {
  ar: ['KR-7 卡宾枪', '卡宾枪', '突击步枪', '全自动 5.56 毫米，弹匣 30 发。要学会压枪。'],
  shotgun: ['破门者 12', '霰弹枪', '霰弹枪', '一发九颗 00 号鹿弹，8 米内一击致命。'],
  sniper: ['长弓 .338', '狙击枪', '狙击步枪', '.338 栓动步枪，4/8/12 倍镜。按 Shift 屏住呼吸。'],
  bazooka: ['歌利亚火箭筒', '火箭筒', '火箭筒', '一发火箭，爆炸范围大，小心溅射。飞出六米后才会引爆。'],
  railgun: ['红隼电磁炮', '电磁炮', '电磁炮', '瞬间命中，爆头必杀。6 倍镜。'],
  plasma: ['离子脉冲步枪', '等离子枪', '等离子步枪', '高速能量弹，没有下坠，也不会衰减。'],
  revolver: ['警长 .44', '左轮', '左轮手枪', '.44 马格南六发左轮，打中身体两枪就倒。'],
  knife: ['格斗刀', '刀', '近战', '无声无息，从背后一刀致命。'],
  minigun: ['风暴转管机枪', '转管机枪', '转管机枪', '先转起来，再倾泻 150 发弹雨。拿着它走得慢。'],
  gl: ['重锤 40', '榴弹', '榴弹发射器', '六发弹鼓，40 毫米弹会弹跳，直接命中立刻爆炸。'],
  crossbow: ['夜鹰弩', '弩', '弩', '无声弩箭，真实下坠，爆头必杀。'],
  flamer: ['焦土喷火器', '喷火器', '喷火器', '短距离火焰，敌人待在火里会一直烧。'],
  tesla: ['电弧枪', '电弧', '闪电枪', '20 米内闪电自动吸附敌人，稳定输出，不会衰减。'],
  freeze: ['冰霜射线', '冰霜', '冰冻射线', '发射冰球，伤害低，但每次命中都会让敌人减速片刻。'],
  sticky: ['吸附炸药', '炸药', '遥控炸药', '最多扔出 3 个粘性炸药，按右键全部引爆。'],
  disc: ['弹射飞盘', '飞盘', '飞盘发射器', '发光飞盘会在墙上反弹 3 次，小心弹回来。'],
  homing: ['黄蜂导弹巢', '黄蜂', '追踪导弹', '瞄准锁定后，慢速导弹会追着敌人飞。躲到看不见的地方就能甩掉。'],
  grapple: ['钩爪枪', '钩爪', '钩爪枪', '射出钩爪，钩住墙或边缘就会把你拉过去；钩住人能把他拽到身边。'],
  drone: ['侦察无人机', '无人机', '遥控无人机', '操控一架小无人机，为队友标记敌人。可以俯冲撞向敌人自爆一次。'],
  dronegun: ['无人机机枪', '无人机机枪', '无人机机枪', '侦察无人机下方的轻型机枪。'],
  shrink: ['缩小射线', '缩小枪', '缩小射线', '光束对准敌人持续一秒，对方会缩小一半，持续十秒。'],
  m4a1: ['M4A1', 'M4A1', '突击步枪', '美国陆军已全面换装 M4A1 卡宾枪。', '美国'],
  ak12: ['AK-12', 'AK-12', '突击步枪', 'AK-12 于 2018 年列装。', '俄罗斯'],
  qbz191: ['QBZ-191', 'QBZ-191', '突击步枪', 'QBZ-191 首次亮相于 2019 年 10 月的阅兵。', '中国'],
  mp7: ['HK MP7', 'HK MP7', '冲锋枪', 'HK 公司为 MP7 提供三种容量的弹匣。', '德国'],
  m82: ['巴雷特 M82', '巴雷特 M82', '狙击步枪', '美国陆军于 2002 年将其列装为 M107。', '美国'],
  benelli: ['伯奈利 M4', '伯奈利 M4', '霰弹枪', '美国海军陆战队于 1999 年将其列装为 M1014。', '意大利'],
  qbu203: ['QBU-203', 'QBU-203', '狙击步枪', '解放军 7.62 毫米栓动狙击步枪，属于 CS/LR35 系列。', '中国'],
};

const MAP_ZH = {
  pier: ['海港码头', '水面上的木栈桥'], bridge: ['钢铁大桥', '钢桁架之间的桥面公路'],
  port: ['集装箱港', '集装箱堆场、龙门吊和货仓'], town: ['古镇', '街道、庭院和两层老房子'],
  hkcentral: ['中环', '电车、高楼和皇后像广场 · 地图数据 © OpenStreetMap 贡献者'],
  namwai: ['南围', '新界村落：小巷、庭院和天台 · 地图数据 © OpenStreetMap 贡献者'],
  oceanpark: ['海洋公园', '灵感来自港岛的海滨乐园 · 地图数据 © OpenStreetMap 贡献者'],
  school: ['山坡学校', '暑假里空无一人的山坡校园 · 建筑轮廓来自 OpenStreetMap 数据'],
  peak: ['山顶', '山顶缆车总站、广场和卢吉道观景台，俯瞰维多利亚港'],
};

const WX_ZH = {
  clear: ['晴天', '阳光明媚，视野开阔'], rain: ['下雨', '天色阴沉，地面湿滑'], storm: ['暴风雨', '大雨夹着雷声'],
  snow: ['下雪', '雪花飘落，屋顶全白'], fog: ['大雾', '浓雾弥漫，看不远'], dusk: ['黄昏', '金色的低斜阳光'],
  night: ['夜晚', '月光下角落昏暗'], neon: ['霓虹雨夜', '湿漉漉的夜晚，城市灯火'], humid: ['闷热晴天', '晴朗，暖暖的薄雾'],
  afternoon: ['闷热午后', '阳光强烈，暖暖的薄雾'], raindusk: ['雨中黄昏', '细雨不停，窗里亮着灯'],
  seaside: ['海边正午', '晴朗明亮，海上薄雾'], golden: ['黄金时刻', '海面上温暖的低斜阳光'],
};

// the pause card's and the lobby's route tip per map (src/map_guidance.js)
const GUIDE_ZH = {
  pier: '金色箭头标出了绕过出生点路障的两条路：走外侧栈道，或者折回龙门吊那边。',
  bridge: '金色箭头标出了绕过卡车的路线，两边人行道都通向天桥楼梯。',
  port: '在中央货仓里的金色旗子处会合，就在两层夹层之间。',
  town: '在小镇广场喷泉南侧的金色旗子处会合。',
  hkcentral: '金色台阶通往上层走廊。南边的楼梯经行人天桥跨过德辅道中。',
  namwai: '金色台阶标出了通往三处天台的室外楼梯，还有溪边的坡道。',
  oceanpark: '金色台阶连接各层台地。从东岸往上爬，就能走过泻湖桥。',
  school: '金色台阶连接下层球场和上层校园。沿楼梯往北走就能上去。',
  peak: '金色台阶标出了上山的路线。走广场北端的双跑楼梯可以到观景台。',
};

const DIFF_ZH = { trainee: '学员', easy: '新兵', normal: '老兵', hard: '精英' };

const MEDAL_ZH = {
  FIRST_BLOOD: '第一滴血', COMEBACK: '绝地反击', MULTI: '多杀', TRIPLE: '三杀', DOUBLE: '双杀',
  STREAK_8: '八连杀', STREAK_5: '五连杀', STREAK_3: '三连杀', HEADSHOT: '爆头', LONG: '远距离击杀',
  REVENGE: '复仇', SAVIOUR: '救星', CLOSE: '死里逃生',
};

const WF = ['name', 'short', 'cls', 'desc', 'country'];

function build() {
  const en = {}, zh = {};
  for (const [id, w] of Object.entries(WEAPONS)) {
    WF.forEach((f, i) => {
      if (typeof w[f] !== 'string' || !w[f]) return;
      en['w.' + id + '.' + f] = w[f];
      const z = W_ZH[id] && W_ZH[id][i];
      if (z) zh['w.' + id + '.' + f] = z;
    });
  }
  for (const k of MAP_ORDER) {
    en['map.' + k] = MAPS[k].name; en['map.' + k + '.desc'] = MAPS[k].desc;
    if (MAP_ZH[k]) { zh['map.' + k] = MAP_ZH[k][0]; zh['map.' + k + '.desc'] = MAP_ZH[k][1]; }
  }
  for (const [k, p] of Object.entries(PRESETS)) {
    en['wx.' + k] = p.label; en['wx.' + k + '.desc'] = p.desc;
    if (WX_ZH[k]) { zh['wx.' + k] = WX_ZH[k][0]; zh['wx.' + k + '.desc'] = WX_ZH[k][1]; }
  }
  for (const [k, d] of Object.entries(DIFFICULTY)) { en['diff.' + k] = d.label; if (DIFF_ZH[k]) zh['diff.' + k] = DIFF_ZH[k]; }
  for (const [k, g] of Object.entries(GUIDES)) { en['guide.' + k] = g.tip; if (GUIDE_ZH[k]) zh['guide.' + k] = GUIDE_ZH[k]; }
  for (const [k, label] of Object.entries(MEDAL_LABEL)) { en['medal.' + k] = label; if (MEDAL_ZH[k]) zh['medal.' + k] = MEDAL_ZH[k]; }
  return { en, zh };
}

// built at the first lookup: the game data modules may still be loading when this one is imported
let built = null;
export const dataText = () => (built ||= build());
registerText(dataText);

// the data's own English when the current language has no text for it (also keeps unknown ids working)
const pick = (key, fallback) => (hasText(key) ? t(key) : fallback);

const wid = (w) => (w && typeof w.id === 'string' ? w.id : '');
export const weaponName = (w) => (w ? pick('w.' + wid(w) + '.name', w.name || '') : '');
export const weaponShort = (w) => (w ? pick('w.' + wid(w) + '.short', w.short || w.name || '') : '');
export const weaponClass = (w) => (w ? pick('w.' + wid(w) + '.cls', w.cls || '') : '');
export const weaponDesc = (w) => (w ? pick('w.' + wid(w) + '.desc', w.desc || '') : '');
export const weaponCountry = (w) => (w ? pick('w.' + wid(w) + '.country', w.country || '') : '');
export const mapName = (key) => pick('map.' + key, (MAPS[key] && MAPS[key].name) || String(key || ''));
export const mapDesc = (key) => pick('map.' + key + '.desc', (MAPS[key] && MAPS[key].desc) || '');
export const weatherLabel = (key) => pick('wx.' + key, (PRESETS[key] && PRESETS[key].label) || String(key || ''));
export const weatherDesc = (key) => pick('wx.' + key + '.desc', (PRESETS[key] && PRESETS[key].desc) || '');
export const diffLabel = (key) => pick('diff.' + key, (DIFFICULTY[key] && DIFFICULTY[key].label) || String(key || '').toUpperCase());
// a quality preset's word ('high' -> 'High' / '高'), the Settings menu's own keys (src/menu_text.js qAuto ...)
export const qualityName = (q) => (typeof q === 'string' && q ? t('q' + q[0].toUpperCase() + q.slice(1)) : '');
export const guideTip = (key) => (GUIDES[key] ? pick('guide.' + key, GUIDES[key].tip) : '');
export const medalLabel = (id) => pick('medal.' + id, MEDAL_LABEL[id] || String(id || ''));
