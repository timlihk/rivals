// Strings of the context action slot (src/context_slot.js): one table per language, the same keys, registered
// with the one lookup in src/text_all.js, so t('ctxSkip') works everywhere. A feature that claims
// the slot passes one of these keys as its label (or adds its own key here in both languages).

export const CONTEXT_TEXT = {
  en: {
    ctxSlot: 'Action',            // the empty slot in the layout editor
    ctxHold: 'hold',              // after the label of a hold-to-confirm action in the keyboard hint
    ctxSkip: 'Skip', ctxReward: 'Reward', ctxEnter: 'Get in', ctxExit: 'Get out',
    ctxDropGrenade: 'Drop', ctxDropFlag: 'Drop flag', ctxTest: 'Test',
  },
  zh: {
    ctxSlot: '动作',
    ctxHold: '长按',
    ctxSkip: '跳过', ctxReward: '奖励', ctxEnter: '上车', ctxExit: '下车',
    ctxDropGrenade: '投弹', ctxDropFlag: '丢下旗', ctxTest: '测试',
  },
};
