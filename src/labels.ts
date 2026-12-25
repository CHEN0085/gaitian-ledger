import type { EmotionTag, ItemStatus, VerdictOutcome } from './types.ts';

export const emotionLabels: Record<EmotionTag, string> = {
  perfectionism: '追求完美', overwhelm: '事情太多，无从下手', awkwardness: '怕尴尬',
  waiting_perfect_time: '等一个完美时机', low_energy: '精力不足',
};

export const statusLabels: Record<ItemStatus, string> = {
  slotted: '已立字据 · 占名额', sparked: '已迈出第一步', drifting: '一直拖着', released: '已正式放下',
};

export const outcomeLabels: Record<VerdictOutcome, string> = {
  fulfilled: '按约做到了', pivoted: '方向有变，清醒调整', honest_miss: '没做到，如实记录原因',
};
