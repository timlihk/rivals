// The death card's place names on the maps without real street names (src/death_area.js DESCRIPTIVE_AREAS),
// keyed 'area.' + the English name. Hong Kong Central's streets keep their own OpenStreetMap names.
const AREA_ZH = {
  'the central gantry': '中央龙门吊', 'the north quay': '北码头', 'the south quay': '南码头', 'the outer deck': '外侧栈道',
  'the pedestrian overpass': '行人天桥', 'the road deck': '桥面车道', 'the sidewalks': '人行道',
  'the central cargo shed': '中央货仓', 'the gantry crane': '岸边吊机',
  'the fountain': '喷泉', 'the town square': '小镇广场', 'the main street': '大街', 'the west lane': '西巷', 'the east lane': '东巷',
  'the west rooftop stairs': '西侧天台楼梯', 'the central rooftop stairs': '中间天台楼梯', 'the east rooftop stairs': '东侧天台楼梯',
  'the stream': '溪边',
  'the lagoon bridge': '泻湖桥', 'the east bank': '东岸', 'the terraces': '台地', 'the lagoon edge': '泻湖边',
  'the lower court': '下层球场', 'the upper campus': '上层校园', 'the atrium': '中庭', 'the link bridges': '连廊',
  'the summit plaza': '山顶广场', 'the tram shed': '缆车站', 'the lookout': '观景台', 'the viaduct': '高架桥', 'the hillside stairs': '山坡楼梯',
};

const en = {}, zh = {};
for (const [name, cn] of Object.entries(AREA_ZH)) { en['area.' + name] = name; zh['area.' + name] = cn; }
export const AREA_TEXT = { en, zh };
