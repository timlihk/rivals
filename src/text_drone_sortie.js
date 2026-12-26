// The drone sorties' strings, in both languages, registered with the lookup by src/text_all.js (t()).
// The Settings row and the help row of the boost key are in src/keybind_text.js and src/help_data.js.
export const DRONE_SORTIE_TEXT = {
  en: {
    classicDrone: 'Classic drone (automatic gun, no boost, 10 a match)',
    droneBoost: '{key} BOOST', droneBoostWait: 'BOOST {n}s', droneBoostOn: 'BOOSTING',
    droneBoostButton: 'BOOST', droneRecallKey: '{key} RECALL', droneRecallHint: '[{key}]', pilotBody: 'YOUR BODY {n} m',
    droneBody: 'BODY {n}', droneHull: 'HULL {n}', droneWait: 'DRONE READY IN {n}s',
    dronesDive: 'DRONE DIVING AT YOU', dronesDiveBody: 'DRONE DIVING AT YOUR BODY',
    dronesBodyHit: 'YOUR BODY IS HIT: RECALL',
    dronesLow: 'LOW BATTERY {n}s', dronesLowNow: 'BATTERY {n}s: RECALL NOW',
    dronesMarked: 'MARKED BY A DRONE',
    dronesNear: 'DRONE {n} m', dronesNearBody: 'DRONE {n} m FROM YOUR BODY',
    dronesDown: 'DRONE DOWN', dronesLostShot: 'DRONE SHOT DOWN', dronesLostBattery: 'BATTERY EMPTY: DRONE LOST',
  },
  zh: {
    classicDrone: '经典无人机（机枪全自动、没有加速、每场 10 架）',
    droneBoost: '{key} 加速', droneBoostWait: '加速 {n}秒', droneBoostOn: '加速中',
    droneBoostButton: '加速', droneRecallKey: '{key} 召回', droneRecallHint: '[{key}]', pilotBody: '你的本体 {n} 米',
    droneBody: '本体 {n}', droneHull: '机身 {n}', droneWait: '无人机 {n}秒后可用',
    dronesDive: '无人机正向你俯冲', dronesDiveBody: '无人机正俯冲你的本体',
    dronesBodyHit: '本体中弹：快召回',
    dronesLow: '电量低 {n}秒', dronesLowNow: '电量 {n}秒：立即召回',
    dronesMarked: '你被无人机标记',
    dronesNear: '无人机 {n} 米', dronesNearBody: '无人机距你的本体 {n} 米',
    dronesDown: '击落无人机', dronesLostShot: '无人机被击落', dronesLostBattery: '电量耗尽：无人机损失',
  },
};
