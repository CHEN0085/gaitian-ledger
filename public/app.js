// ============================================================================
// 改天 · 清账本 (Direction B — Long-Term Personal Fulfillment Ledger)
// Classic script (zero build, 100% local SQLite backed, 3-stage real lifecycle)
// ============================================================================

const CATEGORY_LABELS = {
  kinship: '家人与父母',
  bond: '老友与联系',
  opus: '想做成的事',
  self: '身体与生活爱好',
};

const VERDICT_LABELS = {
  fulfilled: '按约做到了',
  pivoted: '方向有变，清醒调整',
  honest_miss: '没做到，如实记录原因',
};

const EMOTION_META = {
  perfectionism: {
    label: '怕做出来不够好',
    tip: '先做一版粗糙的开头，只求存在不求完美。',
    suggestion: '今晚花 10 分钟刻意写出一版粗糙草稿并保存',
  },
  overwhelm: {
    label: '太大，不知从哪下手',
    tip: '只拆出最开头的 1 个小动作，5 分钟内能做完。',
    suggestion: '今晚只列 3 个最小步骤并完成第一个',
  },
  awkwardness: {
    label: '怕打扰对方或开口尴尬',
    tip: '发一句不超过 20 字的轻松问候，不强求深聊。',
    suggestion: '今晚发一条 20 字以内的简短问候给对方',
  },
  waiting_perfect_time: {
    label: '总想等大块空闲再开始',
    tip: '不等完美长假，先用此刻 5 分钟敲定一个具体日子。',
    suggestion: '现在打开微信或日历，把这件事敲定到本周具体一天',
  },
  low_energy: {
    label: '太累，提不起劲',
    tip: '今天只花 2 分钟把物品摆到桌上或完成预约。',
    suggestion: '今晚只花 2 分钟把需要的东西摆到桌面并开始',
  },
};

const VAGUE_PHRASES = [
  '改天', '下次再', '以后多', '以后要', '多努力', '更努力', '更专注',
  '注意心态', '调整心态', '尽量坚持', '好好努力', '顺其自然', '看情况吧', '有空再',
];

const SCENE_CONFIG = {
  kinship: {
    label: '家人与父母',
    storeName: '【亲情时间补票处】',
    placeholder: '例如：妈，下次回家教我做那道红烧带鱼',
    prompts: [
      { title: '「妈，下次回家教我做那道红烧带鱼」', yearsAgo: 7, excuse: 'waiting_perfect_time', quote: '那年冬至刚过，电话里随口说了一句“下次回来一定跟您学”，以为下次就是下个月。' },
      { title: '「等放假一定带爸妈做一次全面体检」', yearsAgo: 2, excuse: 'waiting_perfect_time', quote: '每次听到他们说老毛病犯了，都说等手头这阵忙完就安排，结果拖过了一个又一个冬天。' },
      { title: '「改天带父母去一趟他们一直想看的海」', yearsAgo: 4, excuse: 'overwhelm', quote: '总觉得要攒够一整个长假、做好完美攻略才出发，却忘了他们腿脚最好的年份正在倒数。' },
      { title: '「这周末一定给家里打一通不催挂的长视频」', yearsAgo: 1, excuse: 'low_energy', quote: '每次接起电话都在忙工作或说“先挂了回头聊”，其实他们只是想多看看你吃饭的样子。' },
      { title: '「回头把爸妈年轻时的旧相册扫描备份好」', yearsAgo: 3, excuse: 'overwhelm', quote: '相册已经微微泛黄了，总说等周末有空一张张整理，至今还没打开过第一页。' },
      { title: '「回家前一定给爷爷奶奶 / 外婆外公录一段聊家常的声音」', yearsAgo: 3, excuse: 'waiting_perfect_time', quote: '总觉得以后回家的机会还多，却忘了声音和那些旧故事一旦错过就再也听不到了。' },
    ],
  },
  bond: {
    label: '老友与想见的人',
    storeName: '【老友重逢账房】',
    placeholder: '例如：等这阵子忙完，改天一定约顿饭',
    prompts: [
      { title: '「等这阵子忙完，改天一定约顿饭」', yearsAgo: 4, excuse: 'awkwardness', quote: '上次分开时说回头有空一定聚，后来连朋友圈都很少点开问候一句。' },
      { title: '「下次路过你的城市，一定去找你坐坐」', yearsAgo: 5, excuse: 'waiting_perfect_time', quote: '明明高铁只要几个小时，却把“顺路再约”拖成了好几年没见过面。' },
      { title: '「早就想好好跟你道一声谢（或解开那次误会）」', yearsAgo: 3, excuse: 'awkwardness', quote: '话在对话框里打了一半又删掉，总怕突然发过去显得太唐突。' },
      { title: '「回头把以前一起拍的旧合照翻出来发给你」', yearsAgo: 2, excuse: 'low_energy', quote: '聊天时答应晚上回家就找，结果一转头就忘了，成了没下文的一句顺口溜。' },
      { title: '「毕业之后说过每年至少聚齐一次的大学室友」', yearsAgo: 5, excuse: 'overwhelm', quote: '群里每次有人提议约饭都说“我都行看大家时间”，结果谁也没定下具体的那一天。' },
      { title: '「给那个曾经帮过自己一把的老前辈 / 老师发句近况问候」', yearsAgo: 3, excuse: 'awkwardness', quote: '总觉得等自己混出点成绩再联系，结果一拖就是好几年不敢开口。' },
    ],
  },
  opus: {
    label: '想做成的事',
    storeName: '【未竟作品清算台】',
    placeholder: '例如：把一直想做的个人小作品做出第一版',
    prompts: [
      { title: '「等准备充分就动手做那个自己的作品」', yearsAgo: 3, excuse: 'perfectionism', quote: '总觉得资料还没看全、工具还没搭好，其实一直在躲着真正交出粗糙第一版的那天。' },
      { title: '「改天认真更新简历和作品集，换一条想走的路」', yearsAgo: 2, excuse: 'overwhelm', quote: '每天下班都在抱怨现状，但周末打开空白简历文档五分钟又关掉了。' },
      { title: '「等周末有整块时间，把拖了很久的副业第一版上线」', yearsAgo: 2, excuse: 'waiting_perfect_time', quote: '脑海里已经规划了十几个功能，现实里连给第一个真实用户看的页面还没发出去。' },
      { title: '「把收藏夹里囤了上百篇教程的技能真正练出成品」', yearsAgo: 4, excuse: 'perfectionism', quote: '收藏等于学会的错觉让我很安心，但从没真正合上教程独立做完过一次。' },
      { title: '「认真写完那篇 / 那本一直记在备忘录里的长文或故事」', yearsAgo: 3, excuse: 'perfectionism', quote: '大纲和金句攒了十几条，正文却始终停在第一段没再往下写。' },
      { title: '「考完那个说了好几年、总差临门一脚的关键资格或语言」', yearsAgo: 3, excuse: 'low_energy', quote: '教材买了一套又一套，每次都从第一章第一页重新背起。' },
    ],
  },
  self: {
    label: '身体与生活爱好',
    storeName: '【欠自己的生活账本】',
    placeholder: '例如：去医院复查体检单上建议复查的那一项',
    prompts: [
      { title: '「买回来就再也没翻过第三十页的旧书与旧琴」', yearsAgo: 5, excuse: 'low_energy', quote: '当时兴冲冲买回来，说周末一定每天练半小时，结果一放就是好几年。' },
      { title: '「把体检报告上写了『建议复查』的那一项去医院看明白」', yearsAgo: 1, excuse: 'awkwardness', quote: '既嫌挂号麻烦，又有点不敢面对结果，一直拿“过两周不忙再去”糊弄过去。' },
      { title: '「从下周一开始早睡半小时、认真去跑一次步」', yearsAgo: 2, excuse: 'low_energy', quote: '运动鞋就在门边摆着，每个周一都因为太累顺延到了“下周一”。' },
      { title: '「攒个假期给自己来一次不回工作消息的独自旅行」', yearsAgo: 3, excuse: 'waiting_perfect_time', quote: '总怕请假耽误事、怕独自出门麻烦，结果连着好几年都没好好喘过一口气。' },
      { title: '「把手机里攒了上万张照片和杂乱房间彻底断舍离一次」', yearsAgo: 2, excuse: 'overwhelm', quote: '一想到工程量太大就头疼，宁愿继续忍着爆满的存储空间也不愿动前 5 分钟。' },
      { title: '「重新捡起小时候最喜欢、长大后却丢掉的那个小爱好」', yearsAgo: 6, excuse: 'waiting_perfect_time', quote: '总觉得成年人做“没用”的事很奢侈，却忘了那是让自己眼里重新有光的东西。' },
    ],
  },
};

// Retained pure reference data for compatibility with Direction A & regression guards
const AUDIT_CHECKLIST_ITEMS = [
  { id: 'aud-k1', category: 'kinship', defaultYears: 3, excuse: 'waiting_perfect_time', title: '答应陪爸妈好好吃顿饭、或学做一道拿手菜' },
  { id: 'aud-k2', category: 'kinship', defaultYears: 2, excuse: 'waiting_perfect_time', title: '说过带爸妈去做一次全面体检或出门旅游' },
  { id: 'aud-k3', category: 'kinship', defaultYears: 1, excuse: 'low_energy', title: '总想着周末给家里打一通不催挂的长视频' },
  { id: 'aud-b1', category: 'bond', defaultYears: 3, excuse: 'awkwardness', title: '跟老朋友说过「等忙完这阵改天一定聚」' },
  { id: 'aud-b2', category: 'bond', defaultYears: 4, excuse: 'waiting_perfect_time', title: '说过下次路过对方的城市一定去找 TA 坐坐' },
  { id: 'aud-b3', category: 'bond', defaultYears: 2, excuse: 'awkwardness', title: '一直想认真给某个人道一声谢，或解开一次误会' },
  { id: 'aud-o1', category: 'opus', defaultYears: 3, excuse: 'perfectionism', title: '等「准备充分」就动手做那个属于自己的作品' },
  { id: 'aud-o2', category: 'opus', defaultYears: 2, excuse: 'overwhelm', title: '想认真整理作品集或简历，换一条真正想走的路' },
  { id: 'aud-o3', category: 'opus', defaultYears: 3, excuse: 'perfectionism', title: '把收藏夹里囤了一堆教程的技能真正练出第一版' },
  { id: 'aud-s1', category: 'self', defaultYears: 3, excuse: 'low_energy', title: '买回来就再也没翻过第三十页的旧书、乐器或装备' },
  { id: 'aud-s2', category: 'self', defaultYears: 1, excuse: 'awkwardness', title: '体检报告上写了「建议复查」却一直拖着没去挂号' },
  { id: 'aud-s3', category: 'self', defaultYears: 2, excuse: 'low_energy', title: '答应自己少熬夜、去跑一次步或来一场独行' },
];

const STORY_DECKS = {
  daily: [
    { id: 'sc-kin', tag: '家人与父母', category: 'kinship', excuse: 'waiting_perfect_time', title: '陪爸妈认真吃一顿不看手机的饭' },
    { id: 'sc-bond', tag: '老友与联系', category: 'bond', excuse: 'awkwardness', title: '约那个一直没联系的老朋友吃顿饭' },
    { id: 'sc-opus', tag: '一直想做的事', category: 'opus', excuse: 'perfectionism', title: '动手做那个一直说等准备好的作品' },
    { id: 'sc-self', tag: '欠自己的生活', category: 'self', excuse: 'low_energy', title: '把落灰的旧爱好或体检复查捡起来' },
    { id: 'sc-heart', tag: '未说出口的话', category: 'bond', excuse: 'awkwardness', title: '认真说出那句一直没开口的话' },
  ],
  kinship: [
    { id: 'sk-checkup', tag: '父母健康', category: 'kinship', excuse: 'waiting_perfect_time', title: '安排爸妈做一次全面体检' },
    { id: 'sk-dish', tag: '家的味道', category: 'kinship', excuse: 'waiting_perfect_time', title: '跟爸妈学做那道最拿手的家常菜' },
    { id: 'sk-voice', tag: '留住声音', category: 'kinship', excuse: 'overwhelm', title: '把家里的旧相册扫描备份并录一段家常聊天' },
    { id: 'sk-mentor', tag: '念念不忘的人', category: 'bond', excuse: 'awkwardness', title: '给曾帮过自己的前辈或老师发一句近况问候' },
    { id: 'sk-city', tag: '远方老友', category: 'bond', excuse: 'waiting_perfect_time', title: '兑现去另一座城市看老友的约定' },
  ],
  self: [
    { id: 'ss-release', tag: '未竟作品', category: 'opus', excuse: 'perfectionism', title: '把草稿箱里的个人作品做出粗糙第一版并发布' },
    { id: 'ss-career', tag: '人生换轨', category: 'opus', excuse: 'overwhelm', title: '认真整理作品集与简历，为下一阶段铺路' },
    { id: 'ss-body', tag: '身体信号', category: 'self', excuse: 'awkwardness', title: '把体检建议复查的那一项去医院彻底看明白' },
    { id: 'ss-solo', tag: '独处喘息', category: 'self', excuse: 'waiting_perfect_time', title: '给自己留出一段不回工作消息的独处时光' },
    { id: 'ss-declutter', tag: '清爽空间', category: 'self', excuse: 'low_energy', title: '花 15 分钟整理手机相册或桌面最乱的一角' },
  ],
};

const EXCUSE_DIAGNOSIS = {
  waiting_perfect_time: '「等忙完这阵」是最温柔的谎话——忙完这一阵，前面永远还有下一阵。',
  perfectionism: '你不是懒，你是怕一动手，做出来的现实配不上脑海里完美的想象。',
  awkwardness: '其实对方并没有责怪你久未联系，只是你们都在等对方先发出第一句。',
  overwhelm: '把整件事一口气想得太大，大脑就会自动按下逃避键；拆成一小步就能动。',
  low_energy: '你只是太累了，不必逼自己今晚做完，定好一个轻松的日子就已经赢了。',
};

const CATEGORY_DEFAULT_DIAGNOSIS = {
  kinship: '我们总下意识以为家人的时间是无限的，其实每一次「下次」都在消耗余额。',
  bond: '感情往往不是因为吵架走散的，而是在一次次「改天约」里慢慢静音的。',
  opus: '拖住你的从来不是缺少教程，而是迟迟不肯交出那个「有点糙但真实存在」的第一版。',
  self: '亏欠别人的很快会被催，唯独欠自己的承诺没人追债，所以最容易被无限顺延。',
};

const TAIL_PERSON_PRESETS = {
  parents: { age: 58, expect: 85, visits: 6 },
  grandparents: { age: 80, expect: 92, visits: 4 },
  friend: { age: 30, expect: 80, visits: 2 },
};

const THEME_STORAGE_KEY = 'remainder_theme_v1';
const SOUND_STORAGE_KEY = 'remainder_sound_v1';
const THEME_LABELS = { cotton: '暖棉纸', ivory: '素宣白', night: '夜间书房' };
const THEME_META_COLORS = { cotton: '#f6f2ea', ivory: '#faf9f6', night: '#171513' };
const THEME_ORDER = ['cotton', 'ivory', 'night'];
const VALID_ROUTES = ['today', 'echoes', 'pending', 'history', 'settings'];
const FLASH_DRAFT_STORAGE_KEY = 'gaitian_flash_draft_v1';

// Application State
let appState = null;
let storageMode = 'server'; // 'server' (local Node SQLite) | 'browser' (IndexedDB on static hosts / PWA)
let currentRoute = 'today';
let currentTheme = 'cotton';
let soundEnabled = true;

// Today & Echoes View States (A + B High-Frequency Daily Workbench)
let todayTaskBucket = 'today'; // 'today' | 'inbox'
let editingTaskId = null;
let editingNoteId = null;
let flashPhotoState = null;
let flashPhotoSeq = 0;
let flashPhotoPending = null;
let pastEchoIndex = 0;
let echoFilter = 'all'; // 'all' | 'pinned' | 'photos' | 'wins'
let echoTagFilter = null;
let echoDayFilter = null;
let echoSearch = '';
let randomEchoNoteId = null;

// Wishes (改天) View States
let pendingFilter = 'active'; // 'active' | 'in_progress' | 'pending'
let pendingCategory = 'all'; // 'all' | 'kinship' | 'bond' | 'opus' | 'self'
let pendingSearch = '';
let pendingSort = 'overdue';
let historyFilter = 'history'; // 'history' | 'completed' | 'released'
let historySearch = '';
const scrollYByRoute = { today: 0, echoes: 0, pending: 0, history: 0, settings: 0 };

// Quick-Add Composer State (defaults to '0' = 最近刚说起 so new notes never fabricate 3-year guilt!)
let quickAddCategory = 'kinship';
let quickAddCatManual = false;
let quickAddYears = '0'; // '0' | '1' | '3' | '5' | 'custom'
const QUICK_DRAFT_STORAGE_KEY = 'gaitian_quick_draft_v1';

// Detail Slide-Over, Workbench & Modal States
let activeDetailItemId = null;
// mode: 'plan' | 'complete' | 'milestone' | 'edit' | 'release' | 'slot' (legacy test compat)
let activeWorkbench = null;
let activeReceiptItem = null;
let activeSummaryData = null;
let activeReceiptTab = 'ticket'; // 'ticket' | 'invite' | 'summary'
let activeInviteDefaultText = '';
let activeAmmoIdx = 0;
let deferredInstallPrompt = null;
let swRegistration = null;
let swUpdateBannerDismissed = false;
let lastSwUpdateCheckAt = 0;
let swReloadPending = false;
let pendingRestoreContext = null; // immutable { bundle, expectedRev, expectedStateHash }
let restorePreviewSeq = 0;
let audioCtxSingleton = null;
let quickAddPhotoState = null; // { file, origDataUrl, compressedDataUrl, origBytes, compressedBytes, useCompressed }
let quickAddPhotoSeq = 0;
let quickAddPhotoPending = null;
let workbenchPhotoState = null;
let workbenchPhotoSeq = 0;
let workbenchPhotoContextKey = '';
let workbenchPhotoPending = null;
let lastFocusedBeforeOverlay = null;
let lastFocusedBeforeLightbox = null;
let overlayHistoryPushed = false;
let suppressNextPopClose = false;
const diptychNodeSelection = new Map();

let focusTimer = {
  kind: 'item', // 'item' | 'task'
  itemId: null,
  taskId: null,
  totalSec: 5 * 60,
  remainingSec: 5 * 60,
  endAtMs: null,
  running: false,
  intervalId: null,
};

let previewState = {
  itemId: null,
  ratio: 'landscape',
  privacyMask: false,
  hideTitle: false,
};

// ----------------------------------------------------------------------------
// Core Pure Helpers & Real-Life 3-Stage Human State Machine
// ----------------------------------------------------------------------------

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getHumanDisplayItem(item) {
  if (!item) return item;
  if (item.isSample && String(item.title || '').includes('waste')) {
    return {
      ...item,
      title: '把那个一直想做的个人小作品做出第一版',
      originQuote: '总说等资料看全、等放假有整块时间再开始，一晃两年过去了，第一版还没动笔。',
      firstStepAction:
        item.firstStepAction && item.firstStepAction.includes('waste')
          ? '本周末关掉参考网页，花 15 分钟写下第一版草稿并保存'
          : item.firstStepAction,
    };
  }
  return item;
}

// Truthful 4-state human lifecycle mapped cleanly onto existing backend schema:
// pending (一直拖着) -> in_progress (已定计划/进行中) -> completed (真的做完了) | released (已撕掉)
function getHumanStage(item) {
  if (!item) return 'pending';
  if (item.status === 'released') return 'released';
  const hasRealCompletion = Boolean(
    item.presentNote ||
    item.presentMediaUrl ||
    (Array.isArray(item.milestones) && item.milestones.length > 0)
  );
  if (hasRealCompletion) return 'completed';
  if (item.status === 'sparked' || item.status === 'slotted' || Boolean(item.firstStepAction)) {
    return 'in_progress';
  }
  return 'pending';
}

function formatLocalDateFromIso(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return null;
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return null;
  return [
    String(dt.getFullYear()).padStart(4, '0'),
    String(dt.getMonth() + 1).padStart(2, '0'),
    String(dt.getDate()).padStart(2, '0'),
  ].join('-');
}

// Truthful frozen wait-span: completed freezes at origin -> presentDate (or earliest milestone date); released freezes at local calendar date of releasedAt; active ticks to today
function getEffectiveWaitSpan(item, todayStr) {
  const refToday = todayStr || appState?.serverToday || '2026-12-25';
  const stage = getHumanStage(item);
  let endDate = refToday;
  if (stage === 'completed') {
    if (item?.presentDate && /^\d{4}-\d{2}-\d{2}$/.test(item.presentDate)) {
      endDate = item.presentDate;
    } else if (Array.isArray(item?.milestones) && item.milestones.length > 0) {
      const sortedDates = item.milestones
        .map((m) => m?.date)
        .filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort();
      if (sortedDates.length > 0) endDate = sortedDates[0];
    }
  } else if (stage === 'released' && item?.releasedAt) {
    endDate = formatLocalDateFromIso(item.releasedAt) || refToday;
  }
  const origNorm = normalizePartialDate(item?.originDate, endDate);
  if (!origNorm || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return {
      days: Number(item?.elapsedDays || 0),
      isApprox: Boolean(item?.isApproximateElapsed),
      endDate,
    };
  }
  const days = Math.max(0, Math.round((utcMidnightMs(endDate) - utcMidnightMs(origNorm.norm)) / 86400000));
  return { days, isApprox: origNorm.isApprox, endDate };
}

function utcMidnightMs(ymdStr) {
  const [y, m, d] = ymdStr.split('-').map(Number);
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  return dt.getTime();
}

function normalizePartialDate(rawDateStr, clampToYmd) {
  const raw = String(rawDateStr || '');
  if (!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(raw)) return null;
  const precision = raw.length === 4 ? 'year' : raw.length === 7 ? 'month' : 'day';
  let norm = raw + (precision === 'year' ? '-07-01' : precision === 'month' ? '-15' : '');
  if (precision !== 'day' && clampToYmd && /^\d{4}-\d{2}-\d{2}$/.test(clampToYmd) && clampToYmd.startsWith(raw) && norm > clampToYmd) {
    norm = clampToYmd;
  }
  return { norm, isApprox: precision !== 'day' };
}

function computePairSpan(nodeA, nodeB) {
  const fallbackToday = appState?.serverToday || '2026-12-25';
  const aFull = /^\d{4}-\d{2}-\d{2}$/.test(String(nodeA?.date || '')) ? nodeA.date : null;
  const bFull = /^\d{4}-\d{2}-\d{2}$/.test(String(nodeB?.date || '')) ? nodeB.date : null;
  const normA = normalizePartialDate(nodeA?.date, bFull || fallbackToday);
  const normB = normalizePartialDate(nodeB?.date, aFull || fallbackToday);
  if (!normA || !normB) {
    return { spanDays: 0, isApprox: Boolean(nodeA?.isApprox || nodeB?.isApprox) };
  }
  const spanDays = Math.abs(Math.round((utcMidnightMs(normB.norm) - utcMidnightMs(normA.norm)) / 86400000));
  return { spanDays, isApprox: Boolean(normA.isApprox || normB.isApprox || nodeA?.isApprox || nodeB?.isApprox) };
}

function formatDaysHuman(days, isApprox) {
  const prefix = isApprox ? '约 ' : '';
  if (days <= 0) return `${prefix}今天刚记下`;
  const years = Math.floor(days / 365.2425);
  const remMonths = Math.floor((days - years * 365.2425) / 30.437);
  if (years > 0 && remMonths > 0) return `${prefix}${days.toLocaleString('zh-CN')} 天（${years} 年 ${remMonths} 个月）`;
  if (years > 0) return `${prefix}${days.toLocaleString('zh-CN')} 天（整 ${years} 年）`;
  return `${prefix}${days.toLocaleString('zh-CN')} 天`;
}

function previewOriginDateGap(rawDateStr) {
  const trimmed = String(rawDateStr || '').trim();
  const todayStr = appState?.serverToday || new Date().toISOString().slice(0, 10);
  if (!trimmed) return '只填年份（如 2021）或年月（如 2022-06）也行';
  const parsed = parseMachineOriginDate(trimmed, todayStr);
  if (!parsed.ok) return parsed.reason;
  return `→ 算了一下：距今已经过去 ${formatDaysHuman(parsed.elapsedDays, parsed.isApprox)}`;
}

function checkVaguePhrasesLocally(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return '';
  const hits = VAGUE_PHRASES.filter((p) => trimmed.includes(p));
  if (hits.length > 0) {
    return `先去掉「${hits.join('、')}」，直接写定在哪一天做什么小事。`;
  }
  if ([...trimmed].length < 6) {
    return '再多写两三个字（至少 6 个字），比如什么时候做或约谁。';
  }
  return '';
}

function defaultDueDatePlusDays(days = 14) {
  const base = appState?.serverToday ? new Date(`${appState.serverToday}T00:00:00`) : new Date();
  base.setDate(base.getDate() + days);
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
}

function parseMachineOriginDate(rawDateStr, todayStr) {
  const trimmed = String(rawDateStr || '').trim();
  if (!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(trimmed)) {
    return { ok: false, reason: '日期请填年份、年月或完整日期，例如 2021、2022-06 或 2019-12-25。' };
  }
  const precision = trimmed.length === 4 ? 'year' : trimmed.length === 7 ? 'month' : 'day';
  let norm = trimmed + (precision === 'year' ? '-07-01' : precision === 'month' ? '-15' : '');
  if (precision !== 'day' && todayStr.startsWith(trimmed) && norm > todayStr) norm = todayStr;
  const [y, m, d] = norm.split('-').map(Number);
  const checkDt = new Date(0);
  checkDt.setUTCFullYear(y, m - 1, d);
  if (!y || checkDt.toISOString().slice(0, 10) !== norm) {
    return { ok: false, reason: '这个日期在日历上不存在，请检查月份和天数。' };
  }
  const diff = Math.round((utcMidnightMs(todayStr) - checkDt.getTime()) / 86400000);
  if (diff < 0) {
    return { ok: false, reason: '日期不能晚于今天，请填过去说起这件事的时间。' };
  }
  return {
    ok: true,
    dateStr: trimmed,
    normalizedDate: norm,
    originYear: y,
    todayYear: Number(todayStr.slice(0, 4)),
    elapsedDays: diff,
    isApprox: precision !== 'day',
  };
}

function guessCategoryFromText(text) {
  const s = String(text || '');
  if (/[妈爸母父家外婆外公爷爷奶奶回家团圆菜]/.test(s)) return 'kinship';
  if (/[朋友老友同学聚约顿饭见面联系前辈老师]/.test(s)) return 'bond';
  if (/[作品写书上线发布项目原型创业论文设计简历]/.test(s)) return 'opus';
  return 'self';
}

function buildHumanEquivalents(days) {
  if (days <= 0) {
    return [
      '就在今天刚记下——趁还没拖成「改天」，现在定个时间最轻',
      '此刻还没有任何逾期天数，5 分钟就能敲定第一步',
      '大多数一拖好几年的事，最初都只是今天晚了一步',
    ];
  }
  if (days < 30) {
    return [
      `已经走过 ${days} 次日落与深夜的「明天再说」`,
      `相当于 ${(days * 24).toLocaleString('zh-CN')} 个小时静静从指缝溜走`,
      '趁念头还热，趁这周敲定一个具体日子吧',
    ];
  }
  if (days < 365) {
    const moons = Math.max(1, Math.round(days / 29.53));
    const seasons = Math.max(1, Math.round(days / 91.3));
    const tries = Math.max(2, Math.floor(days / 14));
    return [
      `已经跨过约 ${moons} 次月圆月缺`,
      `大约走完了 ${seasons} 个完整的季节更替`,
      `哪怕每两周只推进一小步，也早够完成 ${tries} 轮`,
    ];
  }
  const orbits = (days / 365.2425).toFixed(1);
  const seasons = Math.max(4, Math.floor(days / 91.31));
  let lifeScale = `足够你趁周末慢慢读完约 ${Math.max(10, Math.round(days / 21))} 本一直想看的书`;
  if (days >= 2200) lifeScale = '足够一只小猫从睁开眼陪你走到暮年';
  else if (days >= 1400) lifeScale = '足够一个年轻人从大一新生一直读到毕业';
  else if (days >= 700) lifeScale = `足够从零学会一门乐器，或走过约 ${Math.round(days / 29.53)} 次阴晴圆缺`;
  return [
    `地球已经载着你绕太阳转了 ${orbits} 圈`,
    `已经悄悄翻过了 ${seasons} 个春夏秋冬`,
    lifeScale,
  ];
}

function getShortCleanTitle(title) {
  return String(title || '').replace(/^[「『"“]+|[」』"”]+$/g, '').trim();
}

function sanitizeTopicForStep(title, fallback = '这件事') {
  let clean = getShortCleanTitle(title);
  for (const phrase of VAGUE_PHRASES) clean = clean.split(phrase).join('');
  clean = clean
    .replace(/^[，,、。！？!?\s]+|[，,、。！？!?\s]+$/g, '')
    .replace(/[，,]{2,}/g, '，')
    .trim();
  if ([...clean].length < 2) return fallback;
  return clean.length > 16 ? `${clean.slice(0, 16)}…` : clean;
}

function buildSceneReceiptProfile(receipt) {
  const cat = SCENE_CONFIG[receipt?.category] ? receipt.category : guessCategoryFromText(receipt?.title || '');
  const days = Math.max(0, Number(receipt?.elapsedDays || 0));
  const stage = receipt?.stage || getHumanStage(receipt);
  const isCompleted = stage === 'completed';
  const storeName = SCENE_CONFIG[cat].storeName;
  const yearsApprox = Math.max(1, Math.round(days / 365.25));
  const weeksApprox = Math.max(1, Math.round(days / 7));
  const seasonsApprox = Math.max(1, Math.floor(days / 91.31));
  const orbitsStr = (days / 365.2425).toFixed(1);

  let lifeScale = `翻过了约 ${seasonsApprox} 个春夏秋冬`;
  if (days <= 0) lifeScale = '刚刚记下，趁热定好日子最轻松';
  else if (days >= 2200) lifeScale = '≈ 一只小猫从出生走到暮年';
  else if (days >= 1400) lifeScale = '≈ 从大一新生一直读到毕业';
  else if (days >= 700) lifeScale = `≈ 地球绕太阳转了 ${orbitsStr} 圈`;
  else if (days >= 30) lifeScale = `≈ 跨过约 ${Math.max(1, Math.round(days / 29.53))} 次月圆月缺`;
  else lifeScale = `≈ ${(days * 24).toLocaleString('zh-CN')} 小时静静溜走`;

  let breakdown = [];
  let tailEndNote = null;
  let prescription = '';

  if (cat === 'kinship') {
    breakdown =
      days >= 365
        ? [
            { label: '已错过的春节与中秋', value: `约 ${yearsApprox} 次春节 · ${yearsApprox} 次中秋` },
            { label: '悄悄翻过的周末问候', value: `约 ${weeksApprox.toLocaleString('zh-CN')} 个周末` },
            { label: '换算成生命尺度', value: lifeScale },
          ]
        : [
            { label: '悄悄翻过的周末', value: days <= 0 ? '今天刚开始计时' : `约 ${weeksApprox} 个周末` },
            { label: '静默溜走的小时', value: `约 ${(days * 24).toLocaleString('zh-CN')} 小时` },
            { label: '换算成自然尺度', value: lifeScale },
          ];
    tailEndNote = '剩余见面提醒（The Tail End）：若一年只回家 2 次，每再拖 1 年，这一生面对面的总次数就实打实少掉 2 次。';
    prescription = '今晚发一条 20 秒语音给家人，先敲定这周哪一天见面或通话。';
  } else if (cat === 'bond') {
    breakdown =
      days >= 365
        ? [
            { label: '彼此沉默的生日与跨年', value: `约 ${yearsApprox} 轮寒暑` },
            { label: '停在聊天框的「下次聚」', value: `${days.toLocaleString('zh-CN')} 天未发出` },
            { label: '换算成生命尺度', value: lifeScale },
          ]
        : [
            { label: '停在聊天框里的沉默', value: days <= 0 ? '趁热发出去最自然' : `累计 ${days} 天未开口` },
            { label: '跨过的月圆月缺', value: `约 ${Math.max(1, Math.round(days / 29.53))} 次月圆` },
            { label: '开口阻力提示', value: '越久不发，下一次打招呼越难开口' },
          ];
    prescription = '发一条 20 字的轻松问候约好具体哪一天，不用等完美时机。';
  } else if (cat === 'opus') {
    const lostHours = Math.max(3, Math.round((days / 7) * 3));
    const versions = Math.max(1, Math.floor(lostHours / 40));
    breakdown = [
      { label: '按每周仅挤 3h 算已流走', value: days <= 0 ? '今天正好是第 0 小时' : `约 ${lostHours.toLocaleString('zh-CN')} 小时` },
      { label: '原本够交付的粗糙初版', value: days <= 0 ? '今晚 15 分钟就能出雏形' : `约 ${versions} 个完整第一版` },
      { label: '换算成自然刻度', value: lifeScale },
    ];
    prescription = '定好这周一个 15 分钟的空闲时段，关掉教程写出最丑的 3 行大纲。';
  } else {
    breakdown = [
      { label: '荒废的周末早晨', value: days <= 0 ? '从这个周末立刻开始' : `约 ${weeksApprox.toLocaleString('zh-CN')} 个双休日` },
      { label: '大脑后台隐形内耗', value: days <= 0 ? '刚刚记入清账本' : `静默挂起 ${days.toLocaleString('zh-CN')} 天` },
      { label: '换算成生命尺度', value: lifeScale },
    ];
    prescription = '先定好这周哪一天花 5 分钟完成挂号、翻开第一页或摆出装备。';
  }

  const diagnosis = (receipt?.emotionTag && EXCUSE_DIAGNOSIS[receipt.emotionTag]) || CATEGORY_DEFAULT_DIAGNOSIS[cat];
  const footerNote = isCompleted
    ? '这件事已真正做到 · 愿余生少一点改天'
    : stage === 'in_progress'
      ? '已定好行动计划 · 做完那天回来打卡留念'
      : stage === 'released'
        ? '已坦然撕掉放下 · 把心力留给当下'
        : '改天 · 清账本 · 定个具体日子就不算拖延';

  return {
    category: cat,
    storeName,
    breakdown,
    tailEndNote,
    diagnosis,
    prescription,
    footerNote,
    isSocial: cat === 'kinship' || cat === 'bond',
  };
}

function buildFulfillAmmunition(receipt) {
  const cat = SCENE_CONFIG[receipt?.category] ? receipt.category : guessCategoryFromText(receipt?.title || '');
  const clean = getShortCleanTitle(receipt?.title || '这件事');
  const shortTopic = sanitizeTopicForStep(receipt?.title, cat === 'bond' ? '老友聚会' : cat === 'kinship' ? '家人约定' : '这件事');
  const days = Math.max(0, Number(receipt?.elapsedDays || 0));
  const daysPhrase = days > 30 ? `拖了快 ${days.toLocaleString('zh-CN')} 天` : '惦记了很久';

  if (cat === 'kinship') {
    return {
      type: 'social',
      heading: '现成的自然微信邀约（点一下直接复制发送）：',
      defaultConcreteStep: `本周末抽空跟家人兑现「${shortTopic}」`,
      cards: [
        {
          tone: '轻松自然',
          message: `妈/爸，突然发现「${clean}」这事居然已经${daysPhrase}了！这周末有空吗，咱们视频/回家把这事安排上吧～`,
          step: `本周末跟爸妈约好兑现「${shortTopic}」的具体时间`,
        },
        {
          tone: '坦诚暖心',
          message: `最近总觉得时间过得太快，想起之前答应过「${clean}」一直没兑现。这周挑一天我专门空出来陪你们好不好？`,
          step: `今晚打一通 10 分钟不催挂的电话，跟父母定下「${shortTopic}」的明确日期`,
        },
        {
          tone: '直接定日程',
          message: `本周六下午或者周日上午你们哪天方便呀？我提前把时间空出来，这次一定把「${clean}」给办了。`,
          step: `打开日历锁定本周末 2 小时，发消息跟家里确认「${shortTopic}」`,
        },
      ],
    };
  }

  if (cat === 'bond') {
    return {
      type: 'social',
      heading: '怕隔太久开口尴尬？选一条零压力微信消息直接发：',
      defaultConcreteStep: `今晚发微信给对方，敲定「${shortTopic}」的见面时间`,
      cards: [
        {
          tone: '轻松破冰',
          message: `哈喽！刚才整理清单突然发现咱俩上次说「${clean}」竟然已经${daysPhrase}了哈哈。最近忙不忙？挑个周末吃顿饭呀！`,
          step: `今晚发微信给老友，约好下两周内见面兑现「${shortTopic}」`,
        },
        {
          tone: '轻量问候',
          message: `突然想起你了，最近一切都还好吗？不用急着回长消息，等你有空咱约杯咖啡或打个电话叙叙旧。`,
          step: `今晚发一条 20 字以内的轻松问候给老友，不强求立刻深聊`,
        },
        {
          tone: '直接给两个时间',
          message: `不想再把见面拖到明年啦！下周六晚上或者下周日下午，你哪天有空？我来订地方。`,
          step: `发消息给出两个具体备选时间，把「${shortTopic}」落到日历上`,
        },
      ],
    };
  }

  if (cat === 'opus') {
    return {
      type: 'steps',
      heading: '定一个轻松能落地的起步计划：',
      defaultConcreteStep: `今晚关掉参考资料，用 15 分钟写出「${shortTopic}」的 3 行粗糙大纲`,
      cards: [
        {
          tone: '5 分钟极速起手',
          message: `新建一个空白文档或文件夹，只写下「${shortTopic}」的标题和 3 行粗糙大纲并保存。`,
          step: `今晚用 5 分钟新建文件并写下「${shortTopic}」的 3 行粗糙大纲`,
        },
        {
          tone: '15 分钟做出雏形',
          message: `关掉所有教程标签页，给「${shortTopic}」写出哪怕很糙但真实存在的第一小段。`,
          step: `本周末关掉教程，花 15 分钟完成「${shortTopic}」的第一小段粗糙草稿`,
        },
        {
          tone: '25 分钟交付初版',
          message: `开启 25 分钟免打扰计时，把「${shortTopic}」最小可演示版本跑起来并截一张图。`,
          step: `开启 25 分钟免打扰计时，推进「${shortTopic}」最小原型并截一张进度图`,
        },
      ],
    };
  }

  return {
    type: 'steps',
    heading: '定一个今天或这周就能轻松做完的小计划：',
    defaultConcreteStep: `今晚花 5 分钟把「${shortTopic}」需要的物品摆到桌面或完成预约`,
    cards: [
      {
        tone: '2 分钟摆出起点',
        message: `把「${shortTopic}」用到的书、装备或清单摆到最显眼的桌面上。`,
        step: `今晚用 2 分钟把「${shortTopic}」的物品摆到桌面准备开始`,
      },
      {
        tone: '5 分钟真正开始',
        message: `只做 5 分钟：翻开第 1 页、练 5 分钟，或者打开手机完成医院挂号预约。`,
        step: `今晚花 5 分钟实际动手推进「${shortTopic}」（读 1 页 / 预约 / 动起来）`,
      },
      {
        tone: '15 分钟沉浸享受',
        message: `手机开免打扰，留出 15 分钟完整时间还给「${shortTopic}」和自己。`,
        step: `本周末手机开免打扰，留出 15 分钟专心把这段时间还给「${shortTopic}」`,
      },
    ],
  };
}

function buildCompletedSummaryData(items, todayStr) {
  const refToday = todayStr || appState?.serverToday || '2026-12-25';
  const allList = Array.isArray(items) ? items : [];
  const allCompleted = allList.filter((it) => getHumanStage(it) === 'completed');
  if (allCompleted.length === 0) return null;

  const personalCompleted = allCompleted.filter((it) => !it.isSample);
  const isSamplePreview = personalCompleted.length === 0;
  const chosen = isSamplePreview ? allCompleted : personalCompleted;
  const releasedCount = allList.filter((it) => getHumanStage(it) === 'released' && (isSamplePreview ? it.isSample : !it.isSample)).length;

  const rows = chosen
    .map((raw) => {
      const item = getHumanDisplayItem(raw);
      const span = getEffectiveWaitSpan(item, refToday);
      return {
        id: item.id,
        title: getShortCleanTitle(item.title),
        originDate: item.originDate,
        endDate: span.endDate,
        days: span.days,
        isApprox: span.isApprox,
        category: item.category,
      };
    })
    .sort((a, b) => String(b.endDate || '').localeCompare(String(a.endDate || '')) || b.days - a.days);

  const totalDays = rows.reduce((sum, r) => sum + r.days, 0);
  const hasApprox = rows.some((r) => r.isApprox);
  const earliestYear = rows.reduce((minY, r) => {
    const yr = Number(String(r.originDate || '').slice(0, 4));
    return yr > 0 && yr < minY ? yr : minY;
  }, 9999);

  return {
    todayStr: refToday,
    isSamplePreview,
    count: rows.length,
    totalDays,
    totalYearsStr: (totalDays / 365.2425).toFixed(1),
    hasApprox,
    earliestYear: earliestYear === 9999 ? Number(refToday.slice(0, 4)) : earliestYear,
    latestDate: rows[0]?.endDate || refToday,
    releasedCount,
    rows,
  };
}

function buildTotalBillAnalysis(entries) {
  const totalDays = entries.reduce((sum, it) => sum + Number(it.elapsedDays || 0), 0);
  const totalSomedayYears = (totalDays / 365.2425).toFixed(1);
  const earliestYear = entries.reduce((minY, it) => Math.min(minY, Number(String(it.originDate).slice(0, 4)) || minY), 9999);
  const catCounts = { kinship: 0, bond: 0, opus: 0, self: 0 };
  for (const it of entries) catCounts[it.category] = (catCounts[it.category] || 0) + 1;
  const dominantCategory = Object.entries(catCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'self';
  const topItem =
    [...entries].sort((a, b) => b.elapsedDays + (b.category === 'kinship' ? 400 : 0) - (a.elapsedDays + (a.category === 'kinship' ? 400 : 0)))[0] ||
    null;
  return {
    items: entries,
    totalDays,
    totalSomedayYears,
    earliestYear: earliestYear === 9999 ? 2023 : earliestYear,
    dominantCategory,
    personaTitle: '清醒清账中的生活家',
    personaDesc: '不用一次性还清所有旧愿，挑最在意的一件敲定具体日子就好。',
    topItem,
  };
}

function computeTailEndStats(currentAge, expectAge, daysPerYear) {
  const safeCur = Math.max(1, Number(currentAge) || 58);
  const safeExp = Math.max(safeCur, Number(expectAge) || 85);
  const safeDays = Math.max(1, Number(daysPerYear) || 6);
  const remainingYears = Math.max(0, safeExp - safeCur);
  const remainingDays = remainingYears * safeDays;
  const childhoodTogetherDays = 18 * 340;
  const passedPercent = Math.min(99, Math.max(10, Math.round((childhoodTogetherDays / (childhoodTogetherDays + remainingDays)) * 100)));
  return { remainingYears, remainingDays, passedPercent };
}

function filterAndSortItems(items, filter = 'all', query = '', sortMode = 'overdue', categoryFilter = 'all') {
  let list;
  if (filter === 'all') {
    list = [...items];
  } else if (filter === 'active') {
    list = items.filter((it) => {
      const st = getHumanStage(it);
      return st === 'pending' || st === 'in_progress';
    });
  } else if (filter === 'pending') {
    list = items.filter((it) => getHumanStage(it) === 'pending');
  } else if (filter === 'in_progress') {
    list = items.filter((it) => getHumanStage(it) === 'in_progress');
  } else if (filter === 'completed' || filter === 'done') {
    list = items.filter((it) => getHumanStage(it) === 'completed');
  } else if (filter === 'history') {
    list = items.filter((it) => {
      const st = getHumanStage(it);
      return st === 'completed' || st === 'released';
    });
  } else {
    list = items.filter((it) => it.status === filter);
  }

  if (categoryFilter && categoryFilter !== 'all') {
    list = list.filter((it) => it.category === categoryFilter);
  }

  const q = String(query || '').trim().toLowerCase();
  if (q) {
    list = list.filter((raw) => {
      const it = getHumanDisplayItem(raw);
      const haystack = [
        it.title,
        it.originQuote,
        it.presentNote,
        it.firstStepAction,
        it.releaseNote,
        ...(Array.isArray(it.milestones) ? it.milestones.map((m) => m?.note) : []),
        CATEGORY_LABELS[it.category],
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  if (sortMode === 'updated') {
    list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  } else if (sortMode === 'oldest') {
    list.sort((a, b) => String(a.originDate || '').localeCompare(String(b.originDate || '')));
  } else {
    // Default 'overdue': in_progress gently first inside active view (nearer planned date first!), then longest waiting first, released last
    const stageWeight = (it) => {
      const st = getHumanStage(it);
      if (filter === 'active') return st === 'in_progress' ? 0 : 1;
      return st === 'released' ? 2 : 0;
    };
    list.sort((a, b) => {
      const sw = stageWeight(a) - stageWeight(b);
      if (sw !== 0) return sw;
      if (getHumanStage(a) === 'in_progress' && getHumanStage(b) === 'in_progress') {
        const da = a.reviewDueDate || '9999-12-31';
        const db = b.reviewDueDate || '9999-12-31';
        if (da !== db) return da.localeCompare(db);
      }
      const dayDiff = Number(b.elapsedDays || 0) - Number(a.elapsedDays || 0);
      if (dayDiff !== 0) return dayDiff;
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
  }
  return list;
}

// ----------------------------------------------------------------------------
// UI Feedback, Audio & API Transport
// ----------------------------------------------------------------------------

let toastTimeout = null;
function showToast(message, isError = false) {
  const el = document.getElementById('toast-banner');
  if (!el) return;
  el.textContent = message;
  el.classList.toggle('is-error', Boolean(isError));
  el.classList.remove('hidden');
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => el.classList.add('hidden'), 4400);
}

function requireSecondClick(btn, confirmLabel) {
  if (btn.dataset.armed === '1') {
    clearTimeout(Number(btn.dataset.armTimer || 0));
    delete btn.dataset.armed;
    btn.classList.remove('btn-confirming');
    return true;
  }
  const origText = btn.textContent;
  btn.dataset.origText = origText;
  btn.dataset.armed = '1';
  btn.textContent = confirmLabel;
  btn.classList.add('btn-confirming');
  const timerId = setTimeout(() => {
    if (btn.dataset.armed === '1') {
      delete btn.dataset.armed;
      btn.textContent = btn.dataset.origText || origText;
      btn.classList.remove('btn-confirming');
    }
  }, 3600);
  btn.dataset.armTimer = String(timerId);
  return false;
}

function formatBytesHuman(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function readRawDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => reject(new Error('读取本地图片失败。'));
    reader.readAsDataURL(file);
  });
}

async function compressImageDataUrl(origDataUrl, maxEdge = 1600, quality = 0.84) {
  const img = await loadImageElement(origDataUrl);
  if (!img || !img.width || !img.height) return null;
  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

function estimateDataUrlBytes(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return 0;
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return 0;
  const b64 = dataUrl.slice(comma + 1);
  return Math.max(0, Math.floor((b64.length * 3) / 4));
}

async function prepareImageSelection(file) {
  if (!file) return null;
  const isCompressible = /^image\/(jpeg|jpg|png|webp)$/i.test(file.type || '');
  if (!isCompressible && file.size > 8 * 1024 * 1024) {
    throw new Error('图片超过 8 MB，请压缩后再试。');
  }
  const origDataUrl = await readRawDataUrl(file);
  if (!origDataUrl) throw new Error('读取本地图片失败。');
  const origBytes = file.size || estimateDataUrlBytes(origDataUrl);
  let compressedDataUrl = null;
  let compressedBytes = origBytes;
  if (isCompressible && origBytes > 450 * 1024) {
    try {
      const candidate = await compressImageDataUrl(origDataUrl, 1600, 0.84);
      const candBytes = estimateDataUrlBytes(candidate);
      if (candidate && candBytes > 0 && candBytes < origBytes * 0.88) {
        compressedDataUrl = candidate;
        compressedBytes = candBytes;
      }
    } catch { /* fall back to original if canvas fails */ }
  }
  const mustCompress = origBytes > 8 * 1024 * 1024;
  if (mustCompress && (!compressedDataUrl || compressedBytes > 8 * 1024 * 1024)) {
    throw new Error('原图过大，自动压缩后仍超过 8 MB，请换一张较小的照片。');
  }
  return {
    file,
    name: file.name || '照片',
    origDataUrl,
    compressedDataUrl,
    origBytes,
    compressedBytes,
    useCompressed: Boolean(compressedDataUrl && (mustCompress || origBytes > 800 * 1024)),
    mustCompress,
  };
}

function getSelectedImageDataUrl(photoState) {
  if (!photoState) return null;
  if (photoState.useCompressed && photoState.compressedDataUrl) return photoState.compressedDataUrl;
  return photoState.origDataUrl;
}

function renderPhotoPreviewBar(containerEl, photoState, targetKind) {
  if (!containerEl) return;
  if (!photoState) {
    containerEl.innerHTML = '';
    containerEl.classList.add('hidden');
    return;
  }
  const activeUrl = getSelectedImageDataUrl(photoState);
  const canToggle = Boolean(photoState.compressedDataUrl && !photoState.mustCompress);
  const sizeNote = photoState.compressedDataUrl
    ? photoState.useCompressed
      ? `原图 ${formatBytesHuman(photoState.origBytes)} → 压缩后 ${formatBytesHuman(photoState.compressedBytes)}`
      : `保留原图 ${formatBytesHuman(photoState.origBytes)}（可压缩至 ${formatBytesHuman(photoState.compressedBytes)}）`
    : formatBytesHuman(photoState.origBytes);

  containerEl.innerHTML = `
    <img class="photo-preview-thumb" src="${escapeHtml(activeUrl)}" alt="照片预览" />
    <div class="photo-preview-meta">
      <div class="photo-preview-size mono-num">${escapeHtml(sizeNote)}</div>
      <div class="photo-preview-controls">
        ${
          canToggle
            ? `<label class="photo-compress-chk"><input type="checkbox" data-toggle-compress="${escapeHtml(targetKind)}" ${photoState.useCompressed ? 'checked' : ''} /><span>本机压缩（省空间）</span></label>`
            : photoState.mustCompress
              ? '<span class="field-hint">原图超过 8 MB，已自动启用清晰压缩</span>'
              : ''
        }
        <button type="button" class="text-link-quiet" data-clear-photo="${escapeHtml(targetKind)}">移除照片</button>
      </div>
    </div>
  `;
  containerEl.classList.remove('hidden');
}

async function readFileAsDataUrl(file) {
  if (!file) return null;
  const prepared = await prepareImageSelection(file);
  return getSelectedImageDataUrl(prepared);
}

async function withSubmitLock(form, fn) {
  if (!form || form.dataset.submitting === '1') return;
  form.dataset.submitting = '1';
  const lockControls = Array.from(
    form.querySelectorAll('button[type="submit"], input[type="file"], [data-clear-photo], [data-toggle-compress]')
  );
  const prevDisabled = new Map();
  lockControls.forEach((el) => {
    prevDisabled.set(el, Boolean(el.disabled));
    el.disabled = true;
    if (el.tagName === 'BUTTON') el.setAttribute('aria-busy', 'true');
  });
  try {
    return await fn();
  } finally {
    delete form.dataset.submitting;
    lockControls.forEach((el) => {
      el.disabled = prevDisabled.get(el) || false;
      el.removeAttribute('aria-busy');
    });
  }
}

function canNativeShareFiles() {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function' || typeof File === 'undefined') return false;
    const probe = new File(['x'], 'probe.png', { type: 'image/png' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

async function shareCanvasAsPng(canvas, filename, titleText) {
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) throw new Error('生成图片失败，请重试。');
  const file = new File([blob], filename, { type: 'image/png' });
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ title: titleText || '改天 · 清账本', files: [file] });
    return true;
  }
  return false;
}

function addDaysToYmd(baseYmd, offsetDays) {
  const [y, m, d] = String(baseYmd || '2026-12-25').split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + offsetDays));
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function computePlanDatePreset(when, todayStr) {
  const ref = todayStr && /^\d{4}-\d{2}-\d{2}$/.test(todayStr) ? todayStr : new Date().toISOString().slice(0, 10);
  if (when === '今晚') return ref;
  if (when === '明天') return addDaysToYmd(ref, 1);
  if (when === '下周') return addDaysToYmd(ref, 7);
  if (when === '本周末') {
    const [y, m, d] = ref.split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
    const daysToSat = dow === 6 ? 0 : dow === 0 ? 0 : 6 - dow;
    return addDaysToYmd(ref, daysToSat);
  }
  return addDaysToYmd(ref, 1);
}

function formatPlanDueLabel(reviewDueDate, todayStr) {
  if (!reviewDueDate || !/^\d{4}-\d{2}-\d{2}$/.test(reviewDueDate)) return '';
  const ref = todayStr && /^\d{4}-\d{2}-\d{2}$/.test(todayStr) ? todayStr : '2026-12-25';
  const diff = Math.round((utcMidnightMs(reviewDueDate) - utcMidnightMs(ref)) / 86400000);
  if (diff === 0) return `计划就在今天（${reviewDueDate}）`;
  if (diff === 1) return `计划在明天（${reviewDueDate}）`;
  if (diff > 1 && diff <= 14) return `计划 ${reviewDueDate}（${diff} 天后）`;
  if (diff < 0) return `原定 ${reviewDueDate}（可随时顺延调整）`;
  return `计划 ${reviewDueDate}`;
}

function foldIcsLine(line) {
  const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  let bytes = 0;
  let out = '';
  for (const ch of Array.from(String(line || ''))) {
    const size = encoder ? encoder.encode(ch).length : ch.codePointAt(0) > 0x7f ? 3 : 1;
    if (bytes + size > 75) {
      out += '\r\n ';
      bytes = 1;
    }
    out += ch;
    bytes += size;
  }
  return out;
}

function inferPlanDateFromText(planText, refToday) {
  const text = String(planText || '');
  if (!refToday || !/^\d{4}-\d{2}-\d{2}$/.test(refToday)) return null;

  const [ry, rm, rd] = refToday.split('-').map(Number);
  const dow = new Date(Date.UTC(ry, rm - 1, rd)).getUTCDay(); // 0=Sun..6=Sat
  const monIdx = (dow + 6) % 7; // Mon=0..Sun=6
  const weekdayMap = { '一': 0, '二': 1, '三': 2, '四': 3, '五': 4, '六': 5, '日': 6, '天': 6 };

  const tokenRe =
    /(?:\b\d{4}-\d{2}-\d{2}\b|下(?:周|星期)[一二三四五六日天]|下周末|(?:本|这)(?:周|星期)[一二三四五六日天]|(?:本|这)周末|(?<![上下本这])(?:周|星期)[一二三四五六日天]|今晚|今天|明早|明晚|明天|后天|下周)/g;
  const matches = text.match(tokenRe);
  if (!matches || matches.length === 0) return null;

  const resolved = new Set();
  for (const tok of matches) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(tok)) {
      const [y, m, d] = tok.split('-').map(Number);
      const dt = new Date(0);
      dt.setUTCFullYear(y, m - 1, d);
      if (!y || dt.toISOString().slice(0, 10) !== tok) return null;
      resolved.add(tok);
      continue;
    }
    const nextW = tok.match(/^下(?:周|星期)([一二三四五六日天])$/);
    if (nextW) {
      resolved.add(addDaysToYmd(refToday, (7 - monIdx) + weekdayMap[nextW[1]]));
      continue;
    }
    if (tok === '下周末') {
      resolved.add(addDaysToYmd(refToday, (7 - monIdx) + 5));
      continue;
    }
    const thisW = tok.match(/^(?:本|这)(?:周|星期)([一二三四五六日天])$/);
    if (thisW) {
      const diff = weekdayMap[thisW[1]] - monIdx;
      // If a specifically named day of THIS week has already passed, refuse guessing next week!
      if (diff < 0) return null;
      resolved.add(addDaysToYmd(refToday, diff));
      continue;
    }
    if (tok === '本周末' || tok === '这周末') {
      resolved.add(computePlanDatePreset('本周末', refToday));
      continue;
    }
    const bareW = tok.match(/^(?:周|星期)([一二三四五六日天])$/);
    if (bareW) {
      const diff = (weekdayMap[bareW[1]] - monIdx + 7) % 7;
      resolved.add(addDaysToYmd(refToday, diff));
      continue;
    }
    if (tok === '今晚' || tok === '今天') {
      resolved.add(refToday);
    } else if (tok === '明天' || tok === '明早' || tok === '明晚') {
      resolved.add(addDaysToYmd(refToday, 1));
    } else if (tok === '后天') {
      resolved.add(addDaysToYmd(refToday, 2));
    } else if (tok === '下周') {
      resolved.add(addDaysToYmd(refToday, 7));
    }
  }
  // Multiple distinct candidate dates (e.g. "周六或周日") are ambiguous -> require explicit user choice!
  if (resolved.size !== 1) return null;
  return Array.from(resolved)[0];
}

function buildPlanIcsContent(rawItem, { todayStr, nowDate, hour, minute = 0 } = {}) {
  const item = getHumanDisplayItem(rawItem);
  const now = nowDate instanceof Date ? nowDate : new Date();
  const refToday =
    todayStr && /^\d{4}-\d{2}-\d{2}$/.test(todayStr)
      ? todayStr
      : appState?.serverToday && /^\d{4}-\d{2}-\d{2}$/.test(appState.serverToday)
        ? appState.serverToday
        : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const planText = String(item.firstStepAction || '');
  let targetYmd = null;
  if (item.reviewDueDate && /^\d{4}-\d{2}-\d{2}$/.test(item.reviewDueDate)) {
    targetYmd = item.reviewDueDate;
  } else {
    // Only infer relative date phrases from text when there is no cross-day drift (same day as saved, or explicit YYYY-MM-DD in text)
    const hasExplicitYmd = /\b\d{4}-\d{2}-\d{2}\b/.test(planText);
    const savedDay = item.updatedAt ? formatLocalDateFromIso(item.updatedAt) : null;
    if (hasExplicitYmd || !savedDay || savedDay === refToday) {
      targetYmd = inferPlanDateFromText(planText, refToday);
    }
  }

  if (!targetYmd) {
    return {
      ok: false,
      reason: '这条计划还没确定唯一的具体日期，请先在「修改计划」里选定一个日期再导出日历提醒。',
    };
  }

  const defaultHour =
    typeof hour === 'number'
      ? hour
      : planText.includes('今晚') || planText.includes('明晚') || planText.includes('晚上') || planText.includes('睡前')
        ? 20
        : planText.includes('下午')
          ? 14
          : 10;

  const [ty, tm, td] = targetYmd.split('-').map(Number);
  const startDt = new Date(ty, tm - 1, td, defaultHour, minute, 0);
  const endDt = new Date(startDt.getTime() + 30 * 60000);
  const pad = (n) => String(n).padStart(2, '0');
  const toUtcIcs = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const escIcs = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gaitian Ledger//CN',
    'BEGIN:VEVENT',
    `UID:${escIcs(item.id)}@gaitian-ledger`,
    `DTSTAMP:${toUtcIcs(now)}`,
    `DTSTART:${toUtcIcs(startDt)}`,
    `DTEND:${toUtcIcs(endDt)}`,
    `SUMMARY:${escIcs(`改天清账：${item.title}`)}`,
    `DESCRIPTION:${escIcs(`已定计划：${item.firstStepAction || item.title}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return {
    ok: true,
    content: lines.map(foldIcsLine).join('\r\n') + '\r\n',
    targetYmd,
    timeLabel: `${pad(defaultHour)}:${pad(minute)}`,
  };
}

function downloadPlanIcs(rawItem) {
  const built = buildPlanIcsContent(rawItem);
  if (!built.ok) {
    showToast(built.reason, true);
    if (rawItem?.id) {
      openItemDetail(rawItem.id, 'plan');
      requestAnimationFrame(() => document.querySelector('#detail-drawer-body input[name="planDate"]')?.focus?.());
    }
    return;
  }
  downloadTextFile(
    built.content,
    `改天提醒-${built.targetYmd}.ics`,
    'text/calendar; charset=utf-8',
    `已导出 ${built.targetYmd} ${built.timeLabel} 的日历提醒 (.ICS)，点开即可加入手机或电脑日历。`
  );
}

async function copyTextToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return true;
  }
  return false;
}

// Unified overlay stack & scroll lock / mobile back-button / focus restore
function hasAnyOpenOverlay() {
  return Boolean(
    activeDetailItemId ||
      !document.getElementById('photo-lightbox-modal')?.classList.contains('hidden') ||
      !document.getElementById('receipt-modal')?.classList.contains('hidden') ||
      !document.getElementById('tail-end-modal')?.classList.contains('hidden') ||
      !document.getElementById('focus-timer-modal')?.classList.contains('hidden') ||
      !document.getElementById('diptych-preview-modal')?.classList.contains('hidden')
  );
}

function openPhotoLightbox(src, caption = '照片原图') {
  if (!src || typeof src !== 'string') return;
  const modal = document.getElementById('photo-lightbox-modal');
  const img = document.getElementById('lightbox-img');
  const cap = document.getElementById('lightbox-caption');
  if (!modal || !img) return;
  lastFocusedBeforeLightbox =
    typeof document !== 'undefined' && document.activeElement && typeof document.activeElement.focus === 'function'
      ? document.activeElement
      : null;
  img.setAttribute('src', src);
  if (cap) cap.textContent = caption || '照片原图';
  modal.classList.remove('hidden');
  syncOverlayState(true);
  requestAnimationFrame(() => document.getElementById('btn-close-lightbox')?.focus({ preventScroll: true }));
}

function closePhotoLightbox() {
  const modal = document.getElementById('photo-lightbox-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  document.getElementById('lightbox-img')?.removeAttribute('src');
  const restoreTarget = lastFocusedBeforeLightbox;
  lastFocusedBeforeLightbox = null;
  syncOverlayState(false);
  if (hasAnyOpenOverlay() && restoreTarget && typeof restoreTarget.focus === 'function' && restoreTarget.isConnected !== false) {
    requestAnimationFrame(() => {
      try { restoreTarget.focus({ preventScroll: true }); } catch { /* ignore */ }
    });
  }
}

function isOverlayCoveringDetailDrawer() {
  return Boolean(
    !document.getElementById('photo-lightbox-modal')?.classList.contains('hidden') ||
      !document.getElementById('receipt-modal')?.classList.contains('hidden') ||
      !document.getElementById('tail-end-modal')?.classList.contains('hidden') ||
      !document.getElementById('focus-timer-modal')?.classList.contains('hidden') ||
      !document.getElementById('diptych-preview-modal')?.classList.contains('hidden')
  );
}

function getTopmostOverlayId() {
  const order = [
    'photo-lightbox-modal',
    'receipt-modal',
    'tail-end-modal',
    'focus-timer-modal',
    'diptych-preview-modal',
    'detail-drawer-backdrop',
  ];
  for (const id of order) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden')) return id;
  }
  return activeDetailItemId ? 'detail-drawer-backdrop' : null;
}

function setNodeInert(el, isInert) {
  if (!el) return;
  el.inert = Boolean(isInert);
  if (typeof el.setAttribute === 'function') {
    if (isInert) el.setAttribute('aria-hidden', 'true');
    else el.removeAttribute?.('aria-hidden');
  }
}

function syncOverlayInert() {
  const topmostId = getTopmostOverlayId();
  const appShell = typeof document.querySelector === 'function' ? document.querySelector('.app-layout') : null;
  setNodeInert(appShell, Boolean(topmostId));
  for (const id of [
    'detail-drawer-backdrop',
    'diptych-preview-modal',
    'focus-timer-modal',
    'tail-end-modal',
    'receipt-modal',
    'photo-lightbox-modal',
  ]) {
    const el = document.getElementById(id);
    if (!el) continue;
    const isHidden = el.classList.contains('hidden') && !(id === 'detail-drawer-backdrop' && activeDetailItemId);
    setNodeInert(el, Boolean(topmostId && id !== topmostId && !isHidden));
  }
}

function syncOverlayState(opening = false) {
  const anyOpen = hasAnyOpenOverlay();
  document.body?.classList?.toggle('has-overlay-open', anyOpen);
  syncOverlayInert();
  if (opening && !overlayHistoryPushed && typeof window !== 'undefined' && window.history?.pushState) {
    lastFocusedBeforeOverlay =
      typeof HTMLElement !== 'undefined'
        ? document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null
        : typeof document.activeElement?.focus === 'function'
          ? document.activeElement
          : null;
    try {
      window.history.pushState({ gaitianOverlay: true }, '', window.location.href);
      overlayHistoryPushed = true;
      suppressNextPopClose = false;
    } catch { /* ignore */ }
  } else if (!anyOpen) {
    if (overlayHistoryPushed && typeof window !== 'undefined' && window.history?.state?.gaitianOverlay) {
      overlayHistoryPushed = false;
      suppressNextPopClose = true;
      try { window.history.back(); } catch { suppressNextPopClose = false; }
    } else {
      overlayHistoryPushed = false;
    }
    if (lastFocusedBeforeOverlay && typeof lastFocusedBeforeOverlay.focus === 'function' && lastFocusedBeforeOverlay.isConnected) {
      const target = lastFocusedBeforeOverlay;
      lastFocusedBeforeOverlay = null;
      requestAnimationFrame(() => { try { target.focus({ preventScroll: true }); } catch { /* ignore */ } });
    } else {
      lastFocusedBeforeOverlay = null;
    }
  }
}

function closeTopmostOverlay() {
  const lightboxModal = document.getElementById('photo-lightbox-modal');
  if (lightboxModal && !lightboxModal.classList.contains('hidden')) {
    closePhotoLightbox();
    return true;
  }
  const receiptModal = document.getElementById('receipt-modal');
  if (receiptModal && !receiptModal.classList.contains('hidden')) {
    receiptModal.classList.add('hidden');
    syncOverlayState(false);
    return true;
  }
  const tailModal = document.getElementById('tail-end-modal');
  if (tailModal && !tailModal.classList.contains('hidden')) {
    tailModal.classList.add('hidden');
    syncOverlayState(false);
    return true;
  }
  const focusModal = document.getElementById('focus-timer-modal');
  if (focusModal && !focusModal.classList.contains('hidden')) {
    stopFocusInterval();
    focusModal.classList.add('hidden');
    syncOverlayState(false);
    return true;
  }
  const previewModal = document.getElementById('diptych-preview-modal');
  if (previewModal && !previewModal.classList.contains('hidden')) {
    previewModal.classList.add('hidden');
    syncOverlayState(false);
    return true;
  }
  if (activeDetailItemId) {
    closeItemDetail();
    return true;
  }
  return false;
}

function shouldUseBrowserStoreFirst() {
  if (typeof window === 'undefined' || !window.location) return false;
  if (window.location.protocol === 'file:') return true;
  if (typeof URLSearchParams !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === 'static') {
    return true;
  }
  const host = String(window.location.hostname || '').toLowerCase();
  return host !== '127.0.0.1' && host !== 'localhost' && host !== '[::1]';
}

function syncConnectivityUi() {
  const isBrowser = storageMode === 'browser';
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const sidePrivacy = document.getElementById('privacy-sidebar-text');
  if (sidePrivacy) {
    sidePrivacy.textContent = isBrowser
      ? isOffline
        ? '离线模式 · 仍可照常记录与翻看'
        : '数据仅存本机浏览器，不上传云端'
      : '数据仅存本机，不上传云端';
  }
  const dot = typeof document.querySelector === 'function' ? document.querySelector('.privacy-dot') : null;
  dot?.classList?.toggle('is-offline', isBrowser && isOffline);
  document.getElementById('mobile-offline-pill')?.classList.toggle('hidden', !(isBrowser && isOffline));
}

function syncPwaInstallUi() {
  const row = document.getElementById('pwa-install-row');
  if (!row) return;
  const isStandalone =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator?.standalone === true);
  row.classList.toggle('hidden', !deferredInstallPrompt || isStandalone);
}

function getAppBuildTag() {
  const meta = typeof document.querySelector === 'function' ? document.querySelector('meta[name="app-build"]') : null;
  return meta?.getAttribute?.('content') || 'dev';
}

function showPwaUpdateBanner() {
  if (swUpdateBannerDismissed) return;
  document.getElementById('pwa-update-banner')?.classList.remove('hidden');
}

function syncPwaVersionUi() {
  const row = document.getElementById('pwa-version-row');
  const note = document.getElementById('pwa-version-note');
  if (!row || !note) return;
  if (storageMode !== 'browser') {
    row.classList.add('hidden');
    return;
  }
  const tag = getAppBuildTag();
  const swReady = Boolean(typeof navigator !== 'undefined' && navigator.serviceWorker?.controller);
  const waiting = Boolean(swRegistration?.waiting);
  note.textContent = waiting
    ? `版本 ${tag} · 已下载新版本，刷新生效`
    : swReady
      ? `版本 ${tag} · 离线缓存已就绪`
      : `版本 ${tag} · 本地浏览器运行中`;
  row.classList.remove('hidden');
}

function registerServiceWorkerSafely() {
  if (typeof window === 'undefined' || window.location?.protocol !== 'https:' || typeof navigator === 'undefined' || !navigator.serviceWorker) {
    return;
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (swReloadPending) {
      swReloadPending = false;
      window.location?.reload?.();
    } else {
      syncPwaVersionUi();
    }
  });
  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      swRegistration = reg;
      lastSwUpdateCheckAt = Date.now();
      if (reg.waiting && navigator.serviceWorker.controller) {
        showPwaUpdateBanner();
      }
      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            swUpdateBannerDismissed = false;
            showPwaUpdateBanner();
            syncPwaVersionUi();
          }
        });
      });
      syncPwaVersionUi();
    })
    .catch(() => {});
}

function applyStorageModeUi() {
  const isBrowser = storageMode === 'browser';
  syncConnectivityUi();
  syncPwaInstallUi();
  syncPwaVersionUi();
  const settingsNote = document.getElementById('settings-privacy-note');
  if (settingsNote && isBrowser) {
    settingsNote.textContent =
      '所有文字与照片都只保存在当前手机/电脑的浏览器本地（支持离线使用、可添加到手机主屏幕），绝不上传任何服务器；换设备时点下方「导出 / 恢复备份」即可无损迁移。';
  }
  document.getElementById('btn-export-md-folder')?.classList.toggle('hidden', isBrowser);
  const bookLink = document.getElementById('link-open-book');
  if (bookLink && isBrowser && typeof URLSearchParams !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === 'static') {
    bookLink.setAttribute('href', './book.html?mode=static');
  }
}

function downloadTextFile(content, filename, mimeType, toastMsg) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  if (toastMsg) showToast(toastMsg);
}

function resetQuickAddPhotoState() {
  quickAddPhotoSeq++;
  quickAddPhotoPending = null;
  quickAddPhotoState = null;
}

function resetWorkbenchPhotoState(contextKey = '') {
  workbenchPhotoSeq++;
  workbenchPhotoPending = null;
  workbenchPhotoState = null;
  workbenchPhotoContextKey = contextKey;
}

function computeStateFingerprint(stateObj) {
  const items = Array.isArray(stateObj?.items) ? stateObj.items : [];
  return items.map((i) => `${i.id}:${i.updatedAt || ''}:${i.status || ''}`).join('|');
}

async function apiRequest(path, options = {}) {
  // Privacy lock: on static/browser hosts, NEVER fall back to network /api/* if local-store.js failed to load!
  if (storageMode === 'browser' || shouldUseBrowserStoreFirst()) {
    storageMode = 'browser';
    if (typeof window !== 'undefined' && window.GaitianLocalStore?.defaultStore) {
      return window.GaitianLocalStore.defaultStore.handleApi(path, options);
    }
    const err = new Error('浏览器本地存储引擎未能加载，已阻止向外发送数据以保护隐私。请刷新页面重试。');
    err.status = 503;
    err.code = 'LOCAL_STORE_UNAVAILABLE';
    throw err;
  }
  const headers = { ...(options.headers || {}) };
  if (options.body && typeof options.body !== 'string') headers['Content-Type'] = 'application/json';
  const response = await fetch(path, {
    ...options,
    headers,
    body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body,
  });
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) {
    const msg = payload && typeof payload === 'object' && payload.message ? payload.message : `请求未通过（HTTP ${response.status}）`;
    const err = new Error(msg);
    err.payload = payload;
    err.status = response.status;
    throw err;
  }
  return payload;
}

function getAudioCtx() {
  try {
    const AudioCtx = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
    if (!AudioCtx) return null;
    if (!audioCtxSingleton) audioCtxSingleton = new AudioCtx();
    if (audioCtxSingleton.state === 'suspended') audioCtxSingleton.resume().catch(() => {});
    return audioCtxSingleton;
  } catch {
    return null;
  }
}

function playStampSound() {
  if (!soundEnabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  } catch { /* audio optional */ }
}

function playPaperRipSound() {
  if (!soundEnabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const duration = 0.38;
    const sampleRate = ctx.sampleRate;
    const frameCount = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      const p = i / frameCount;
      data[i] = (Math.random() * 2 - 1) * Math.sin(p * Math.PI) * (0.6 + 0.4 * Math.sin(p * 42)) * 0.32;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1850, ctx.currentTime);
    filter.frequency.linearRampToValueAtTime(2900, ctx.currentTime + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  } catch { /* audio optional */ }
}

function playGentleChime() {
  if (!soundEnabled || !document.getElementById('chk-focus-sound')?.checked) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.14 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 1.0);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 1.1);
    });
  } catch { /* audio optional */ }
}

// ----------------------------------------------------------------------------
// Theme, Sound Preferences & 3-Route Navigation
// ----------------------------------------------------------------------------

function applyTheme(theme, persist = true) {
  const valid = Object.hasOwn(THEME_LABELS, theme) ? theme : 'cotton';
  currentTheme = valid;
  if (document.documentElement) document.documentElement.dataset.theme = valid;
  const metaTheme = typeof document.querySelector === 'function' ? document.querySelector('meta[name="theme-color"]') : null;
  if (metaTheme) metaTheme.setAttribute('content', THEME_META_COLORS[valid] || '#f6f2ea');
  const labelEl = document.getElementById('theme-cycle-label');
  if (labelEl) labelEl.textContent = THEME_LABELS[valid];
  document.querySelectorAll('.theme-opt-btn[data-set-theme]').forEach((btn) => {
    const active = btn.dataset.setTheme === valid;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  if (persist) {
    try { localStorage.setItem(THEME_STORAGE_KEY, valid); } catch { /* ignore */ }
  }
}

function cycleTheme() {
  const next = THEME_ORDER[(THEME_ORDER.indexOf(currentTheme) + 1) % THEME_ORDER.length];
  applyTheme(next, true);
}

function applySoundPref(enabled, persist = true) {
  soundEnabled = Boolean(enabled);
  document.getElementById('icon-sound-on')?.classList.toggle('hidden', !soundEnabled);
  document.getElementById('icon-sound-off')?.classList.toggle('hidden', soundEnabled);
  const labelEl = document.getElementById('sound-toggle-label');
  if (labelEl) labelEl.textContent = soundEnabled ? '音效开' : '已静音';
  document.getElementById('btn-sound-toggle')?.setAttribute('aria-pressed', soundEnabled ? 'true' : 'false');
  const prefChk = document.getElementById('chk-pref-sound');
  if (prefChk) prefChk.checked = soundEnabled;
  const focusChk = document.getElementById('chk-focus-sound');
  if (focusChk) focusChk.checked = soundEnabled;
  if (persist) {
    try { localStorage.setItem(SOUND_STORAGE_KEY, soundEnabled ? '1' : '0'); } catch { /* ignore */ }
  }
}

function loadSavedPreferences() {
  try {
    applyTheme(localStorage.getItem(THEME_STORAGE_KEY) || 'cotton', false);
    applySoundPref(localStorage.getItem(SOUND_STORAGE_KEY) !== '0', false);
  } catch {
    applyTheme('cotton', false);
    applySoundPref(true, false);
  }
}

function navigateTo(route, { updateHash = true, keepDetail = false, resetScroll = false } = {}) {
  const next = VALID_ROUTES.includes(route) ? route : 'today';
  if (typeof window !== 'undefined' && typeof window.scrollY === 'number' && currentRoute !== next) {
    scrollYByRoute[currentRoute] = window.scrollY;
  }
  if (!keepDetail && activeDetailItemId) closeItemDetail();
  const routeChanged = currentRoute !== next;
  currentRoute = next;
  const navHighlight = next === 'history' ? 'pending' : next;
  document.querySelectorAll('.nav-item[data-route]').forEach((el) => {
    const active = el.dataset.route === navHighlight;
    el.classList.toggle('is-active', active);
    el.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('.mobile-nav-item[data-route]').forEach((el) => {
    const active = el.dataset.route === navHighlight;
    el.classList.toggle('is-active', active);
    if (active) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  VALID_ROUTES.forEach((r) => {
    document.getElementById(`view-${r}`)?.classList.toggle('is-active', r === next);
  });
  if (routeChanged && appState) {
    if (next === 'today') renderTodayView();
    else if (next === 'echoes') renderEchoesView();
    else if (next === 'pending' || next === 'history') renderLists(appState.items);
  }
  if (routeChanged && next === 'settings') {
    renderStorageHealth();
  }
  if (updateHash && typeof window !== 'undefined' && window.location && window.location.hash !== `#${next}`) {
    if (window.history && typeof window.history.pushState === 'function') {
      window.history.pushState(null, '', `#${next}`);
    } else {
      window.location.hash = next;
    }
  }
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    const targetTop = resetScroll ? 0 : scrollYByRoute[next] || 0;
    window.scrollTo({ top: targetTop, behavior: 'auto' });
  }
}

// ----------------------------------------------------------------------------
// A + B High-Frequency Daily Workbench Renderers (今天 & 回声)
// ----------------------------------------------------------------------------

function formatTimeHm(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return '';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '';
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

function formatDayHeading(ymdStr, todayStr) {
  if (!ymdStr || !/^\d{4}-\d{2}-\d{2}$/.test(ymdStr)) return ymdStr || '';
  if (ymdStr === todayStr) return `今天 · ${ymdStr}`;
  if (ymdStr === addDaysToYmd(todayStr, -1)) return `昨天 · ${ymdStr}`;
  const [y, m, d] = ymdStr.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  return `${ymdStr} · ${weekdays[dow] || ''}`;
}

function renderNoteContentWithTags(content) {
  const raw = String(content || '');
  const re = /(^|[\s(（[【「])#([^\s#.,!?;:，。！？；：、()（）【】[\]「」"'<>\/]{1,24})/g;
  let out = '';
  let lastIdx = 0;
  for (const m of raw.matchAll(re)) {
    const fullStart = m.index ?? 0;
    const prefix = m[1] || '';
    const tag = m[2];
    out += escapeHtml(raw.slice(lastIdx, fullStart) + prefix);
    out += `<button type="button" class="echo-inline-tag" data-jump-tag="${escapeHtml(tag)}">#${escapeHtml(tag)}</button>`;
    lastIdx = fullStart + m[0].length;
  }
  out += escapeHtml(raw.slice(lastIdx));
  return out;
}

function resetFlashPhotoState() {
  flashPhotoSeq++;
  flashPhotoPending = null;
  flashPhotoState = null;
}

function saveFlashDraft() {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const text = document.getElementById('flash-note-input')?.value || '';
    if (!text.trim()) sessionStorage.removeItem(FLASH_DRAFT_STORAGE_KEY);
    else sessionStorage.setItem(FLASH_DRAFT_STORAGE_KEY, text);
  } catch { /* ignore */ }
}

function restoreFlashDraft() {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const saved = sessionStorage.getItem(FLASH_DRAFT_STORAGE_KEY);
    const ta = document.getElementById('flash-note-input');
    if (ta && saved && !ta.value) ta.value = saved;
  } catch { /* ignore */ }
}

function clearFlashDraft() {
  try { sessionStorage?.removeItem?.(FLASH_DRAFT_STORAGE_KEY); } catch { /* ignore */ }
}

function openFlashCapture(prefill = '') {
  navigateTo('today', { resetScroll: false });
  const ta = document.getElementById('flash-note-input');
  if (!ta) return;
  if (prefill) {
    ta.value = prefill;
    saveFlashDraft();
  }
  requestAnimationFrame(() => {
    ta.focus();
    ta.setSelectionRange?.(ta.value.length, ta.value.length);
    ta.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  });
}

function buildDailyTaskRowHtml(task, { compact = false, isInbox = false } = {}) {
  const isDone = Boolean(task.completedAt);
  const isEditing = editingTaskId === task.id;
  const linkedItem = task.sourceItemId && appState?.items ? appState.items.find((i) => i.id === task.sourceItemId) : null;
  const linkedBadge = linkedItem
    ? `<button type="button" class="task-pill-wish" data-open-linked-wish="${escapeHtml(linkedItem.id)}" title="查看对应的改天记录">来自改天</button>`
    : '';
  const focusBadge = task.focusMinutes > 0 ? `<span class="task-pill-focus mono-num">专注 ${task.focusMinutes}m</span>` : '';

  if (isEditing) {
    return `
      <div class="daily-task-row" data-task-id="${escapeHtml(task.id)}">
        <form class="inline-task-form form-edit-task" data-edit-task-id="${escapeHtml(task.id)}" style="width:100%;">
          <input type="text" name="title" maxlength="180" value="${escapeHtml(task.title)}" required aria-label="修改待办标题" />
          <button type="submit" class="btn btn-primary btn-sm">保存</button>
          <button type="button" class="btn btn-quiet btn-sm btn-cancel-task-edit">取消</button>
        </form>
      </div>
    `;
  }

  return `
    <div class="daily-task-row ${isDone ? 'is-done' : ''}" data-task-id="${escapeHtml(task.id)}">
      <button
        type="button"
        class="task-check-btn"
        data-task-toggle="${escapeHtml(task.id)}"
        aria-label="${isDone ? '取消完成' : '标记完成'}：${escapeHtml(task.title)}"
        aria-pressed="${isDone ? 'true' : 'false'}"
      >
        ${isDone ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
      </button>
      <div class="task-body">
        <span class="task-title-text" data-task-edit="${escapeHtml(task.id)}" title="点击修改">${escapeHtml(task.title)}</span>
        ${linkedBadge || focusBadge ? `<div class="task-meta-badges">${linkedBadge}${focusBadge}</div>` : ''}
      </div>
      <div class="task-row-actions">
        ${!isDone ? `<button type="button" class="task-icon-btn is-focus-trigger" data-task-focus="${escapeHtml(task.id)}" title="专注推进这件事">▶ 专注</button>` : ''}
        ${
          !isDone && isInbox
            ? `<button type="button" class="task-icon-btn" data-task-to-today="${escapeHtml(task.id)}" title="移到今天">→ 今天</button>`
            : !isDone && compact
              ? `<button type="button" class="task-icon-btn" data-task-pin-prio="${escapeHtml(task.id)}" title="提为今日 3 件事之一">↑ 重点</button>`
              : !isDone && task.isPriority
                ? `<button type="button" class="task-icon-btn" data-task-unpin-prio="${escapeHtml(task.id)}" title="移到顺手小事">↓</button>`
                : ''
        }
        ${!isDone && !isInbox ? `<button type="button" class="task-icon-btn" data-task-tomorrow="${escapeHtml(task.id)}" title="顺延到明天">明天</button>` : ''}
        <button type="button" class="task-icon-btn" data-task-del="${escapeHtml(task.id)}" title="删除待办" aria-label="删除待办">×</button>
      </div>
    </div>
  `;
}

function buildFlashNoteCardHtml(note, { showDate = false } = {}) {
  const isEditing = editingNoteId === note.id;
  const timeStr = showDate ? `${note.date} ${formatTimeHm(note.createdAt)}` : formatTimeHm(note.createdAt) || note.date;

  if (isEditing) {
    return `
      <article class="echo-card ${note.pinned ? 'is-pinned' : ''}" data-note-id="${escapeHtml(note.id)}">
        <form class="form-edit-note" data-edit-note-id="${escapeHtml(note.id)}">
          <textarea class="echo-edit-area" name="content" maxlength="5000" aria-label="编辑闪念">${escapeHtml(note.content)}</textarea>
          <div style="display:flex;gap:0.45rem;margin-top:0.5rem;">
            <button type="submit" class="btn btn-primary btn-sm">保存修改</button>
            <button type="button" class="btn btn-quiet btn-sm btn-cancel-note-edit">取消</button>
          </div>
        </form>
      </article>
    `;
  }

  return `
    <article class="echo-card ${note.pinned ? 'is-pinned' : ''}" data-note-id="${escapeHtml(note.id)}">
      <div class="echo-card-head">
        <span class="mono-num">${note.pinned ? '📌 ' : ''}${escapeHtml(timeStr)}</span>
        <div class="echo-card-actions">
          <button type="button" class="task-icon-btn" data-note-to-task="${escapeHtml(note.id)}" title="把这条想法提到今天去做">→ 提到今天</button>
          <button type="button" class="task-icon-btn" data-note-pin="${escapeHtml(note.id)}" title="${note.pinned ? '取消置顶' : '置顶这条闪念'}">${note.pinned ? '取消置顶' : '置顶'}</button>
          <button type="button" class="task-icon-btn" data-note-edit="${escapeHtml(note.id)}" title="编辑">编辑</button>
          <button type="button" class="task-icon-btn" data-note-del="${escapeHtml(note.id)}" title="删除">删除</button>
        </div>
      </div>
      ${note.content ? `<p class="echo-content">${renderNoteContentWithTags(note.content)}</p>` : ''}
      ${
        note.mediaUrl
          ? `<button type="button" class="echo-photo-btn" data-zoom-src="${escapeHtml(note.mediaUrl)}" data-zoom-cap="${escapeHtml(note.date + ' 闪念配图')}" aria-label="点击放大查看闪念配图">
              <img src="${escapeHtml(note.mediaUrl)}" alt="闪念配图" loading="lazy" />
            </button>`
          : ''
      }
    </article>
  `;
}

function buildWinCardHtml(task) {
  const timeStr = formatTimeHm(task.completedAt);
  const linkedItem = task.sourceItemId && appState?.items ? appState.items.find((i) => i.id === task.sourceItemId) : null;
  const canSettleWish = linkedItem && (getHumanStage(linkedItem) === 'pending' || getHumanStage(linkedItem) === 'in_progress');
  const focusNote = task.focusMinutes > 0 ? ` · 专注 ${task.focusMinutes} 分钟` : '';
  return `
    <div class="win-card">
      <div class="win-card-main">
        <span class="win-check-dot" aria-hidden="true">✓</span>
        <span><span class="mono-num" style="color:var(--stone);margin-right:0.35rem;">${escapeHtml(timeStr)}</span>完成了「<strong>${escapeHtml(task.title)}</strong>」${escapeHtml(focusNote)}</span>
      </div>
      ${
        canSettleWish
          ? `<button type="button" class="text-link-quiet" data-settle-linked-wish="${escapeHtml(linkedItem.id)}" style="color:var(--pine);font-weight:700;">去「改天」盖章留念 →</button>`
          : `<button type="button" class="text-link-quiet" data-reflect-task="${escapeHtml(task.title)}">补一句感想</button>`
      }
    </div>
  `;
}

function renderTodayView() {
  if (!appState) return;
  const today = appState.serverToday || '2026-12-25';
  const tasks = Array.isArray(appState.dailyTasks) ? appState.dailyTasks : [];
  const notes = Array.isArray(appState.notes) ? appState.notes : [];
  const items = Array.isArray(appState.items) ? appState.items : [];

  // Update Top Date & Calm Greeting
  const [y, m, d] = today.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const dateEl = document.getElementById('today-date-text');
  if (dateEl) dateEl.textContent = `${y} 年 ${m} 月 ${d} 日 · ${weekdays[dt.getUTCDay()] || ''}`;

  const todayPriorities = tasks.filter((t) => t.scheduledDate === today && t.isPriority);
  const openPriorities = todayPriorities.filter((t) => !t.completedAt);
  const donePriorities = todayPriorities.filter((t) => Boolean(t.completedAt));
  const todayErrands = tasks.filter((t) => t.scheduledDate === today && !t.isPriority);
  const inboxTasks = tasks.filter((t) => t.scheduledDate === null && !t.completedAt);
  const pastUnfinished = tasks.filter((t) => !t.completedAt && t.scheduledDate && t.scheduledDate < today);
  const todayDoneAll = tasks.filter((t) => t.completedDate === today);
  const todayNotes = notes.filter((n) => n.date === today);
  const todayFocusMins = tasks
    .filter((t) => t.scheduledDate === today || t.completedDate === today)
    .reduce((sum, t) => sum + (t.focusMinutes || 0), 0);

  // Sidebar & tab badges
  const remainingTodayCount = openPriorities.length + todayErrands.filter((t) => !t.completedAt).length;
  const todayBadge = document.getElementById('nav-today-badge');
  if (todayBadge) {
    todayBadge.textContent = String(remainingTodayCount);
    todayBadge.classList.toggle('hidden', remainingTodayCount === 0);
  }
  const echoesBadge = document.getElementById('nav-echoes-badge');
  if (echoesBadge) echoesBadge.textContent = String(notes.length);

  // Header pulse line & win pill
  const pulseEl = document.getElementById('today-pulse-line');
  if (pulseEl) {
    const parts = [];
    if (todayDoneAll.length > 0) parts.push(`今天已完成 ${todayDoneAll.length} 件事`);
    if (todayNotes.length > 0) parts.push(`记下 ${todayNotes.length} 条闪念`);
    if (todayFocusMins > 0) parts.push(`专注 ${todayFocusMins} 分钟`);
    pulseEl.textContent =
      parts.length > 0
        ? parts.join(' · ')
        : '先把今天最想做成的 3 件事放进来，想到什么随时记一笔。';
  }
  const winPill = document.getElementById('today-win-pill');
  if (winPill) {
    if (todayDoneAll.length > 0 || todayFocusMins > 0) {
      winPill.textContent = todayFocusMins > 0 ? `今日已推进 ${todayDoneAll.length} 项 · 专注 ${todayFocusMins}m` : `今日已完成 ${todayDoneAll.length} 项`;
      winPill.classList.remove('hidden');
    } else {
      winPill.classList.add('hidden');
    }
  }

  // Gentle Yesterday Rollover Strip
  const rollBar = document.getElementById('yesterday-rollover-bar');
  const rollText = document.getElementById('yesterday-rollover-text');
  if (rollBar) {
    rollBar.classList.toggle('hidden', pastUnfinished.length === 0);
    if (rollText && pastUnfinished.length > 0) {
      rollText.textContent = `前两天还有 ${pastUnfinished.length} 件没顾上做，要顺延到今天还是先放回收件箱？`;
    }
  }

  // Today Priority Top 3 Card
  const countEl = document.getElementById('today-focus-count');
  if (countEl) {
    countEl.textContent =
      donePriorities.length > 0 && openPriorities.length === 0
        ? `已全部完成 (${donePriorities.length})`
        : `${openPriorities.length} / 3 进行中${donePriorities.length > 0 ? ` · 已完成 ${donePriorities.length}` : ''}`;
  }
  const prioListEl = document.getElementById('today-priority-list');
  if (prioListEl) {
    const orderedPrio = [...openPriorities, ...donePriorities];
    if (orderedPrio.length === 0) {
      prioListEl.innerHTML = `<div class="today-empty-hint">今天还没排重点，在下面写 1 件最想搞定的事，或者点右上角从「改天」里抽 1 件。</div>`;
    } else {
      prioListEl.innerHTML = orderedPrio.map((t) => buildDailyTaskRowHtml(t)).join('');
    }
  }
  const prioForm = document.getElementById('form-today-priority');
  if (prioForm) {
    prioForm.classList.toggle('hidden', openPriorities.length >= 3);
  }

  // Wish Picker Panel (if visible)
  const wishPanel = document.getElementById('wish-picker-panel');
  if (wishPanel && !wishPanel.classList.contains('hidden')) {
    const activeWishes = items.filter((it) => {
      const st = getHumanStage(it);
      return st === 'pending' || st === 'in_progress';
    });
    if (activeWishes.length === 0) {
      wishPanel.innerHTML = '<div class="field-hint">「改天」心愿池里眼下没有待办了。</div>';
    } else {
      wishPanel.innerHTML = activeWishes
        .slice(0, 6)
        .map((raw) => {
          const it = getHumanDisplayItem(raw);
          const stepTitle = it.firstStepAction || it.title;
          return `
            <div class="wish-picker-row">
              <span class="wish-picker-title" title="${escapeHtml(stepTitle)}">${escapeHtml(stepTitle)}</span>
              <button type="button" class="btn-promote-today" data-promote-wish="${escapeHtml(it.id)}">+ 放进今天</button>
            </div>
          `;
        })
        .join('');
    }
  }

  // Subtasks: Errands (Today) vs Inbox
  const cntTodayEl = document.getElementById('cnt-errands-today');
  const cntInboxEl = document.getElementById('cnt-errands-inbox');
  if (cntTodayEl) cntTodayEl.textContent = String(todayErrands.filter((t) => !t.completedAt).length);
  if (cntInboxEl) cntInboxEl.textContent = String(inboxTasks.length);
  document.querySelectorAll('[data-task-bucket]').forEach((b) => {
    const active = b.dataset.taskBucket === todayTaskBucket;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const errandsListEl = document.getElementById('today-errands-list');
  if (errandsListEl) {
    if (todayTaskBucket === 'inbox') {
      errandsListEl.innerHTML =
        inboxTasks.length > 0
          ? inboxTasks.map((t) => buildDailyTaskRowHtml(t, { compact: true, isInbox: true })).join('')
          : '<div class="today-empty-hint">收件箱是空的，随时把脑子里冒出来的小事丢进来清空大脑。</div>';
    } else {
      const openErrands = todayErrands.filter((t) => !t.completedAt);
      const doneErrands = todayErrands.filter((t) => Boolean(t.completedAt));
      const allErrands = [...openErrands, ...doneErrands];
      errandsListEl.innerHTML =
        allErrands.length > 0
          ? allErrands.map((t) => buildDailyTaskRowHtml(t, { compact: true })).join('')
          : '';
    }
  }
  const errandInput = document.getElementById('input-today-errand');
  if (errandInput) {
    errandInput.placeholder =
      todayTaskBucket === 'inbox'
        ? '+ 丢进收件箱（不限日期，想到什么先记下来）…'
        : '+ 顺手记件小事（如：拿快递、回消息、交水电费）…';
  }

  // Quick-tag pills inside 1-second Flash Capture
  const quickTagsEl = document.getElementById('flash-quick-tags');
  if (quickTagsEl) {
    const freq = new Map();
    for (const n of notes) {
      for (const tg of n.tags || []) freq.set(tg, (freq.get(tg) || 0) + 1);
    }
    const topUserTags = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([tg]) => tg);
    const mergedTags = [...new Set([...topUserTags, '灵感', '工作', '复盘', '生活'])].slice(0, 4);
    quickTagsEl.innerHTML = mergedTags
      .map((tg) => `<button type="button" class="flash-tag-btn" data-insert-tag="${escapeHtml(tg)}">#${escapeHtml(tg)}</button>`)
      .join('');
  }

  // Today Unified Stream (Notes + Completed Wins, newest first)
  const streamMetaEl = document.getElementById('today-stream-meta');
  const streamListEl = document.getElementById('today-stream-list');
  const streamEntries = [
    ...todayNotes.map((n) => ({ kind: 'note', ts: n.createdAt, data: n })),
    ...todayDoneAll.map((t) => ({ kind: 'win', ts: t.completedAt || t.updatedAt, data: t })),
  ].sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || '')));
  if (streamMetaEl) {
    streamMetaEl.textContent = streamEntries.length > 0 ? `${todayNotes.length} 条闪念 · ${todayDoneAll.length} 项完成` : '今天还没有记录';
  }
  if (streamListEl) {
    if (streamEntries.length === 0) {
      streamListEl.innerHTML = `
        <div class="today-empty-hint" style="padding:0.9rem 0.4rem;">
          在上面随手写一句话，或者勾掉一件小事，今天的时间轴就会从这里慢慢长出来。
        </div>
      `;
    } else {
      streamListEl.innerHTML = streamEntries
        .map((entry) => (entry.kind === 'note' ? buildFlashNoteCardHtml(entry.data) : buildWinCardHtml(entry.data)))
        .join('');
    }
  }

  // Quiet Past Echo (1 calm random memory from previous days)
  const pastNotes = notes.filter((n) => n.date < today);
  const pastCard = document.getElementById('today-past-echo');
  if (pastCard) {
    if (pastNotes.length === 0) {
      pastCard.classList.add('hidden');
    } else {
      const picked = pastNotes[pastEchoIndex % pastNotes.length];
      const dateLbl = document.getElementById('past-echo-date');
      const bodyEl = document.getElementById('past-echo-body');
      if (dateLbl) dateLbl.textContent = `往日回声 · ${picked.date}`;
      if (bodyEl) bodyEl.innerHTML = picked.content ? renderNoteContentWithTags(picked.content) : '（一张过往随手拍下的照片）';
      pastCard.classList.remove('hidden');
    }
  }
}

function renderEchoesView() {
  if (!appState) return;
  const today = appState.serverToday || '2026-12-25';
  const notes = Array.isArray(appState.notes) ? appState.notes : [];
  const tasks = Array.isArray(appState.dailyTasks) ? appState.dailyTasks : [];
  const doneTasks = tasks.filter((t) => Boolean(t.completedAt && t.completedDate));

  const echoesBadge = document.getElementById('nav-echoes-badge');
  if (echoesBadge) echoesBadge.textContent = String(notes.length);

  // Sync book link for static mode
  const echoesBook = document.getElementById('link-echoes-book');
  if (echoesBook && storageMode === 'browser' && typeof URLSearchParams !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === 'static') {
    echoesBook.setAttribute('href', './book.html?mode=static');
  }

  // 28-Day Calm Rhythm Grid
  const countsByDay = new Map();
  for (const n of notes) countsByDay.set(n.date, (countsByDay.get(n.date) || 0) + 1);
  for (const t of doneTasks) countsByDay.set(t.completedDate, (countsByDay.get(t.completedDate) || 0) + 1);
  const rhythmGrid = document.getElementById('echoes-rhythm-grid');
  if (rhythmGrid) {
    const cells = [];
    for (let offset = -27; offset <= 0; offset++) {
      const dayStr = addDaysToYmd(today, offset);
      const cnt = countsByDay.get(dayStr) || 0;
      const lv = cnt >= 4 ? 'lv-3' : cnt >= 2 ? 'lv-2' : cnt >= 1 ? 'lv-1' : '';
      const sel = echoDayFilter === dayStr ? 'is-selected' : '';
      cells.push(
        `<button type="button" class="rhythm-cell ${lv} ${sel}" data-echo-day="${escapeHtml(dayStr)}" title="${escapeHtml(dayStr)}：${cnt} 条记录" aria-label="${escapeHtml(dayStr)}：${cnt} 条记录"></button>`
      );
    }
    rhythmGrid.innerHTML = cells.join('');
  }
  document.getElementById('btn-clear-echo-day')?.classList.toggle('hidden', !echoDayFilter);

  // Tag Cloud
  const tagCounts = new Map();
  for (const n of notes) {
    for (const tg of n.tags || []) tagCounts.set(tg, (tagCounts.get(tg) || 0) + 1);
  }
  const tagBar = document.getElementById('echoes-tag-bar');
  if (tagBar) {
    const sortedTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]);
    if (sortedTags.length === 0) {
      tagBar.classList.add('hidden');
      tagBar.innerHTML = '';
    } else {
      tagBar.classList.remove('hidden');
      tagBar.innerHTML =
        `<button type="button" class="cat-chip ${!echoTagFilter ? 'is-active' : ''}" data-echo-tag="" aria-pressed="${!echoTagFilter ? 'true' : 'false'}">全部标签</button>` +
        sortedTags
          .map(
            ([tg, cnt]) =>
              `<button type="button" class="cat-chip ${echoTagFilter === tg ? 'is-active' : ''}" data-echo-tag="${escapeHtml(tg)}" aria-pressed="${echoTagFilter === tg ? 'true' : 'false'}">#${escapeHtml(tg)} <span class="mono-num">${cnt}</span></button>`
          )
          .join('');
    }
  }

  // Random echo box (if triggered)
  const randBox = document.getElementById('echoes-random-box');
  if (randBox) {
    const randNote = randomEchoNoteId ? notes.find((n) => n.id === randomEchoNoteId) : null;
    if (!randNote) {
      randBox.classList.add('hidden');
      randBox.innerHTML = '';
    } else {
      randBox.classList.remove('hidden');
      randBox.innerHTML = `
        <div class="past-echo-head">
          <span class="field-hint mono-num">随机回声 · ${escapeHtml(randNote.date)}</span>
          <div style="display:flex;gap:0.65rem;">
            <button type="button" id="btn-echoes-random-next" class="text-link-quiet">再翻一条 ↻</button>
            <button type="button" id="btn-echoes-random-close" class="text-link-quiet">收起</button>
          </div>
        </div>
        <div class="past-echo-body">${randNote.content ? renderNoteContentWithTags(randNote.content) : '（一张随手拍下的照片）'}</div>
      `;
    }
  }

  // Filter & Group Entries by Date
  const q = echoSearch.trim().toLowerCase();
  const entries = [];
  if (echoFilter !== 'wins') {
    for (const n of notes) {
      if (echoFilter === 'pinned' && !n.pinned) continue;
      if (echoFilter === 'photos' && !n.mediaUrl) continue;
      if (echoTagFilter && !(n.tags || []).includes(echoTagFilter)) continue;
      if (echoDayFilter && n.date !== echoDayFilter) continue;
      if (q) {
        const hay = `${n.content} ${(n.tags || []).map((t) => '#' + t).join(' ')} ${n.date}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      entries.push({ kind: 'note', date: n.date, ts: n.createdAt, data: n });
    }
  }
  if (echoFilter === 'all' || echoFilter === 'wins') {
    if (!echoTagFilter) {
      for (const t of doneTasks) {
        if (echoDayFilter && t.completedDate !== echoDayFilter) continue;
        if (q && !`${t.title} ${t.completedDate}`.toLowerCase().includes(q)) continue;
        entries.push({ kind: 'win', date: t.completedDate, ts: t.completedAt || t.updatedAt, data: t });
      }
    }
  }
  entries.sort((a, b) => {
    const dCmp = String(b.date || '').localeCompare(String(a.date || ''));
    if (dCmp !== 0) return dCmp;
    return String(b.ts || '').localeCompare(String(a.ts || ''));
  });

  const statsEl = document.getElementById('echoes-stats-summary');
  if (statsEl) statsEl.textContent = `共 ${entries.length} 条记录`;

  const timelineEl = document.getElementById('echoes-timeline');
  if (!timelineEl) return;
  if (entries.length === 0) {
    const hasFilter = Boolean(q || echoTagFilter || echoDayFilter || echoFilter !== 'all');
    timelineEl.innerHTML = hasFilter
      ? `<div class="empty-ledger-box"><p style="font-family:var(--font-serif);margin:0 0 0.5rem;">没有找到匹配的回声</p><button type="button" class="btn btn-quiet" id="btn-reset-echo-filters">重置筛选</button></div>`
      : `<div class="empty-ledger-box"><p style="font-family:var(--font-serif);margin:0 0 0.4rem;">时间轴正安静等你写下第一笔</p><p class="field-hint" style="margin:0 0 0.9rem;">回到「今天」记一句闪念或勾掉一件小事，这里会自动按日期归档。</p><button type="button" class="btn btn-primary" id="btn-echo-go-today">回到今天记一笔</button></div>`;
    return;
  }

  const byDate = new Map();
  for (const e of entries) {
    if (!byDate.has(e.date)) byDate.set(e.date, []);
    byDate.get(e.date).push(e);
  }
  const sections = [];
  for (const [dayStr, list] of byDate.entries()) {
    sections.push(`
      <section>
        <h3 class="echo-day-heading">${escapeHtml(formatDayHeading(dayStr, today))}</h3>
        <div class="echo-stream-list">
          ${list.map((e) => (e.kind === 'note' ? buildFlashNoteCardHtml(e.data) : buildWinCardHtml(e.data))).join('')}
        </div>
      </section>
    `);
  }
  timelineEl.innerHTML = sections.join('');
}

// ----------------------------------------------------------------------------
// Header Summary, Saved-Peek (compat), Reminders & Category Icons
// ----------------------------------------------------------------------------

function renderAlmanacHeader(serverToday, items) {
  const dateEl = document.getElementById('almanac-date-text');
  const momEl = document.getElementById('positive-momentum-pill');

  const todayStr = serverToday && /^\d{4}-\d{2}-\d{2}$/.test(serverToday) ? serverToday : '2026-12-25';
  const [y, m, d] = todayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  if (dateEl) dateEl.textContent = `${y} 年 ${m} 月 ${d} 日 · ${weekdays[dt.getUTCDay()] || ''}`;

  if (momEl && Array.isArray(items)) {
    const personal = items.filter((it) => !it.isSample);
    const completed = personal.filter((it) => getHumanStage(it) === 'completed');
    const released = personal.filter((it) => getHumanStage(it) === 'released');
    if (completed.length > 0) {
      const totalDays = completed.reduce((sum, it) => sum + getEffectiveWaitSpan(it, todayStr).days, 0);
      momEl.textContent =
        totalDays > 0
          ? `已亲手结清 ${completed.length} 笔 · 跨越 ${totalDays.toLocaleString('zh-CN')} 天`
          : `已亲手做到 ${completed.length} 件`;
      momEl.classList.remove('hidden');
    } else if (released.length > 0) {
      momEl.textContent = `已坦然放下 ${released.length} 件旧念头`;
      momEl.classList.remove('hidden');
    } else {
      momEl.classList.add('hidden');
      momEl.textContent = '';
    }
  }
}

// Retained for backward-compat regression test; Direction B renders personal items directly in #pending-list
function renderSavedPeek(items) {
  const peekEl = document.getElementById('machine-saved-peek');
  if (!peekEl) return;
  const personal = items.filter((it) => !it.isSample && it.status !== 'released').slice(0, 3);
  if (personal.length === 0) {
    peekEl.classList.add('hidden');
    peekEl.innerHTML = '';
    return;
  }
  peekEl.innerHTML = personal
    .map((it) => `<div>${escapeHtml(it.title)} · ${it.isApproximateElapsed ? '约 ' : ''}${it.elapsedDays} 天</div>`)
    .join('');
  peekEl.classList.remove('hidden');
}

function renderTopReminders(items, serverToday) {
  const todayMs = utcMidnightMs(serverToday);
  const dueItems = items
    .filter((it) => !it.isSample && it.status === 'slotted' && it.reviewDueDate && /^\d{4}-\d{2}-\d{2}$/.test(it.reviewDueDate))
    .map((it) => ({ item: it, daysLeft: Math.round((utcMidnightMs(it.reviewDueDate) - todayMs) / 86400000) }))
    .filter((entry) => entry.daysLeft <= 7)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const dueBanner = document.getElementById('due-reminder-banner');
  if (!dueBanner) return;
  if (dueItems.length > 0) {
    const first = dueItems[0];
    const isFirstSealed = Boolean(first.item.sealHash);
    dueBanner.innerHTML = `
      <div>
        <strong style="color:var(--cinnabar-deep);">到期提醒（共 ${dueItems.length} 件）：</strong>
        「${escapeHtml(first.item.title)}」（${escapeHtml(first.item.reviewDueDate)}）
      </div>
      <button type="button" class="btn btn-cinnabar btn-jump-due" data-id="${escapeHtml(first.item.id)}" data-mode="${isFirstSealed ? 'complete' : 'slot'}">
        ${isFirstSealed ? '去查看进展' : '去完善并锁定字据'}
      </button>
    `;
    dueBanner.classList.remove('hidden');
  } else {
    dueBanner.classList.add('hidden');
  }
}

function getCategorySvg(cat) {
  if (cat === 'kinship') {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/><path d="M9.5 21v-6h5v6"/></svg>';
  }
  if (cat === 'bond') {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
  }
  if (cat === 'opus') {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>';
  }
  return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
}

function formatStageBadge(item) {
  const st = getHumanStage(item);
  if (st === 'released') return '已撕掉放下';
  if (st === 'completed') return `已做到${item.presentDate ? ` · ${item.presentDate}` : ''}`;
  if (st === 'in_progress') {
    const dueLabel = formatPlanDueLabel(item.reviewDueDate, appState?.serverToday);
    return dueLabel ? `进行中 · ${dueLabel}` : '进行中 · 已定计划';
  }
  return item.elapsedDays > 0
    ? `还没开始 · 已过 ${item.isApproximateElapsed ? '约 ' : ''}${item.elapsedDays.toLocaleString('zh-CN')} 天`
    : '还没开始 · 今天记下';
}

// ----------------------------------------------------------------------------
// Pending List & History List Renderers
// ----------------------------------------------------------------------------

function buildMasterCardHtml(raw) {
  const item = getHumanDisplayItem(raw);
  const st = getHumanStage(item);
  const sampleBadge = item.isSample ? '<span class="sample-tag">示范</span>' : '';
  const statusText = formatStageBadge(item);
  const excerptText =
    st === 'released' && item.releaseNote
      ? `告别理由：${item.releaseNote}`
      : st === 'completed'
        ? item.presentNote || item.milestones?.[0]?.note || '已完成并留念'
        : st === 'in_progress'
          ? `当前计划：${item.firstStepAction || '已开始推进'}`
          : item.originQuote && item.originQuote !== item.title
            ? item.originQuote
            : `起于 ${item.originDate}，还没有定下具体时间`;
  const thumbUrl = item.presentMediaUrl || item.originMediaUrl || null;

  return `
    <article id="item-card-${escapeHtml(item.id)}" class="master-card status-${escapeHtml(st)}">
      <button type="button" class="master-card-main" data-open-detail="${escapeHtml(item.id)}" aria-label="查看：${escapeHtml(item.title)}">
        <div class="master-cat-icon is-${escapeHtml(st)}">
          ${getCategorySvg(item.category)}
        </div>
        <div class="master-card-body">
          <div class="master-card-top">
            <span class="status-line status-text-${escapeHtml(st)}">
              <span class="status-dot is-${escapeHtml(st)}" aria-hidden="true"></span>
              ${escapeHtml(statusText)}
            </span>
            ${sampleBadge}
            <span class="field-hint mono-num">起于 ${escapeHtml(item.originDate)}</span>
          </div>
          <h3 class="master-card-title">${escapeHtml(item.title)}</h3>
          <p class="master-card-excerpt">${escapeHtml(excerptText)}</p>
        </div>
        ${thumbUrl ? `<img class="master-card-thumb" src="${escapeHtml(thumbUrl)}" alt="" loading="lazy" />` : ''}
      </button>
      <div class="master-card-right">
        ${
          st === 'pending' || st === 'in_progress'
            ? `<button type="button" class="btn-promote-today" data-promote-wish="${escapeHtml(item.id)}" title="把这件事的一小步放进今天去做">放进今天</button>`
            : ''
        }
        <button type="button" class="icon-only-btn btn-open-receipt" data-id="${escapeHtml(item.id)}" title="查看热敏小票" aria-label="查看热敏小票">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
        </button>
        <svg class="master-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="9 18 15 12 9 6"/>
        </svg>
      </div>
    </article>
  `;
}

function renderLists(items, { renderAll = false } = {}) {
  const inProgressItems = items.filter((it) => getHumanStage(it) === 'in_progress');
  const waitingItems = items.filter((it) => getHumanStage(it) === 'pending');
  const completedItems = items.filter((it) => getHumanStage(it) === 'completed');
  const releasedItems = items.filter((it) => getHumanStage(it) === 'released');
  const activeTotal = inProgressItems.length + waitingItems.length;
  const historyTotal = completedItems.length + releasedItems.length;

  // Sidebar & pill counters
  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  setText('nav-pending-badge', String(activeTotal));
  setText('nav-history-badge', String(historyTotal));
  setText('subtab-pending-count', String(activeTotal));
  setText('subtab-pending-count-alt', String(activeTotal));
  setText('subtab-history-count-alt', String(historyTotal));
  setText('cnt-pending-all', activeTotal > 0 ? String(activeTotal) : '');
  setText('cnt-in-progress', inProgressItems.length > 0 ? String(inProgressItems.length) : '');
  setText('cnt-waiting', waitingItems.length > 0 ? String(waitingItems.length) : '');
  setText('cnt-history-all', historyTotal > 0 ? String(historyTotal) : '');
  setText('cnt-completed', completedItems.length > 0 ? String(completedItems.length) : '');
  setText('cnt-released', releasedItems.length > 0 ? String(releasedItems.length) : '');

  // Header summaries
  const pendingSummary = document.getElementById('pending-summary-line');
  if (pendingSummary) {
    if (activeTotal === 0) {
      pendingSummary.textContent = '眼下没有悬着的事了，想到哪件一直说着「改天」的事，随时记在下面。';
    } else if (inProgressItems.length > 0) {
      pendingSummary.textContent = `当前有 ${activeTotal} 件待结清（${inProgressItems.length} 件已定好计划正在推进，${waitingItems.length} 件还没定时间）。`;
    } else {
      pendingSummary.textContent = `当前有 ${waitingItems.length} 件还没开始的事——挑最在意的一件定个具体日子去做，或者坦然放下。`;
    }
  }

  const historySummary = document.getElementById('history-summary-line');
  const summaryData = buildCompletedSummaryData(items, appState?.serverToday);
  const summaryBtn = document.getElementById('btn-open-summary-receipt');
  if (summaryBtn) {
    summaryBtn.classList.toggle('hidden', !summaryData);
    if (summaryData) {
      summaryBtn.textContent = summaryData.isSamplePreview ? '预览清账总结小票' : '生成清账总结小票';
    }
  }
  if (historySummary) {
    const personalCompleted = completedItems.filter((it) => !it.isSample);
    const personalReleased = releasedItems.filter((it) => !it.isSample);
    const todayStr = appState?.serverToday || '2026-12-25';
    const conqueredDays = personalCompleted.reduce((sum, it) => sum + getEffectiveWaitSpan(it, todayStr).days, 0);
    if (personalCompleted.length > 0 || personalReleased.length > 0) {
      historySummary.textContent =
        personalCompleted.length > 0
          ? `你已亲手做到 ${personalCompleted.length} 件（累计跨越 ${conqueredDays.toLocaleString('zh-CN')} 天），坦然撕掉 ${personalReleased.length} 件。`
          : `你已坦然撕掉 ${personalReleased.length} 件旧念头，把心力留给当下更重要的事。`;
    } else {
      historySummary.textContent = '真正做完留下的回忆，与坦然撕掉放下的旧念头，都会安静收在这里。';
    }
  }

  // Sample banner (only if starter samples exist)
  const sampleCount = items.filter((it) => it.isSample).length;
  const sampleBanner = document.getElementById('sample-banner');
  sampleBanner?.classList.toggle('hidden', sampleCount === 0);
  const sampleTextEl = document.getElementById('sample-banner-text');
  if (sampleTextEl && sampleCount > 0) {
    sampleTextEl.textContent = `含 ${sampleCount} 条示范记录（帮你看清「还没开始 / 进行中 / 已做到」的区别），随时可一键清空。`;
  }

  // Render View 1: Pending List (only rebuild active tab DOM unless forced)
  if (renderAll || currentRoute === 'pending') {
    const pendingFiltered = filterAndSortItems(items, pendingFilter, pendingSearch, pendingSort, pendingCategory);
    setText(
      'pending-stats-summary',
      pendingFiltered.length === activeTotal ? `共 ${activeTotal} 件` : `找到 ${pendingFiltered.length} / ${activeTotal} 件`
    );
    const pendingListEl = document.getElementById('pending-list');
    if (pendingListEl) {
      if (pendingFiltered.length === 0) {
        const hasSearchOrSubFilter = Boolean(pendingSearch.trim()) || pendingFilter !== 'active' || pendingCategory !== 'all';
        pendingListEl.innerHTML = hasSearchOrSubFilter && activeTotal > 0
          ? `
            <div class="empty-ledger-box">
              <p style="font-family:var(--font-serif);font-size:1.08rem;margin:0 0 0.4rem;">没找到匹配的事项</p>
              <p class="field-hint" style="margin:0 0 1rem;">换个关键词试试，或切回「全部待结清」。</p>
              <button type="button" class="btn btn-primary" id="btn-empty-clear-pending">查看全部待结清</button>
            </div>`
          : `
            <div class="empty-ledger-box">
              <svg class="empty-svg" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>
              </svg>
              <p style="font-family:var(--font-serif);font-size:1.12rem;margin:0 0 0.4rem;">这里空空如也，心里真轻松</p>
              <p class="field-hint" style="margin:0 0 1rem;">直接在上方输入框记一件你一直说着「改天」的具体事吧。</p>
              <button type="button" class="btn btn-primary" id="btn-empty-focus-add">记一件「改天」</button>
            </div>`;
        document.getElementById('btn-empty-clear-pending')?.addEventListener('click', () => {
          pendingSearch = '';
          pendingFilter = 'active';
          pendingCategory = 'all';
          const inp = document.getElementById('pending-search-input');
          if (inp) inp.value = '';
          document.querySelectorAll('[data-pending-filter]').forEach((b) => {
            const active = b.dataset.pendingFilter === 'active';
            b.classList.toggle('is-active', active);
            b.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
          document.querySelectorAll('[data-pending-cat]').forEach((b) => {
            const active = b.dataset.pendingCat === 'all';
            b.classList.toggle('is-active', active);
            b.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
          if (appState) renderLists(appState.items);
        });
        document.getElementById('btn-empty-focus-add')?.addEventListener('click', () => openQuickAddComposer());
      } else if (pendingFilter === 'active' && !pendingSearch.trim() && pendingSort === 'overdue' && pendingCategory === 'all') {
        const grpInProg = pendingFiltered.filter((it) => getHumanStage(it) === 'in_progress');
        const grpWait = pendingFiltered.filter((it) => getHumanStage(it) === 'pending');
        const parts = [];
        if (grpInProg.length > 0) {
          parts.push(`<div class="section-group-label">进行中 · 已定计划 (${grpInProg.length})</div>`);
          parts.push(grpInProg.map(buildMasterCardHtml).join(''));
        }
        if (grpWait.length > 0) {
          if (grpInProg.length > 0) parts.push(`<div class="section-group-label">还没开始 · 还没定时间 (${grpWait.length})</div>`);
          parts.push(grpWait.map(buildMasterCardHtml).join(''));
        }
        pendingListEl.innerHTML = parts.join('');
      } else {
        pendingListEl.innerHTML = pendingFiltered.map(buildMasterCardHtml).join('');
      }
    }
  }

  // Render View 2: History List (only rebuild active tab DOM unless forced)
  if (renderAll || currentRoute === 'history') {
    const historyFiltered = filterAndSortItems(items, historyFilter, historySearch, 'updated');
    setText(
      'history-stats-summary',
      historyFiltered.length === historyTotal ? `共 ${historyTotal} 件` : `找到 ${historyFiltered.length} / ${historyTotal} 件`
    );
    const historyListEl = document.getElementById('history-list');
    if (historyListEl) {
      if (historyFiltered.length === 0) {
        historyListEl.innerHTML = `
          <div class="empty-ledger-box">
            <svg class="empty-svg" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 9h8M8 13h5"/>
            </svg>
            <p style="font-family:var(--font-serif);font-size:1.1rem;margin:0 0 0.4rem;">还没有已了结的记录</p>
            <p class="field-hint" style="margin:0 0 1rem;">去「待结清」里真正做成一件事并留念，或坦然放下不想做的旧念头吧。</p>
            <button type="button" class="btn btn-primary" id="btn-empty-to-pending">回到待结清</button>
          </div>`;
        document.getElementById('btn-empty-to-pending')?.addEventListener('click', () => navigateTo('pending'));
      } else {
        historyListEl.innerHTML = historyFiltered.map(buildMasterCardHtml).join('');
      }
    }
  }
}

// ----------------------------------------------------------------------------
// Before/After Comparison Nodes & Diptych Block
// ----------------------------------------------------------------------------

function buildComparisonNodes(rawItem) {
  const item = getHumanDisplayItem(rawItem);
  const nodes = [
    {
      key: 'origin',
      label: `从前 · ${item.originDate}`,
      stamp: `从前 · ${item.originDate}`,
      date: item.originDate,
      isApprox: item.originDatePrecision !== 'day',
      text: `「${item.originQuote}」`,
      mediaUrl: item.originMediaUrl,
    },
  ];
  const hasPresent = Boolean(item.presentNote || item.presentMediaUrl);
  if (hasPresent) {
    const pDate = item.presentDate || (item.updatedAt ? item.updatedAt.slice(0, 10) : appState?.serverToday || '2026-12-25');
    nodes.push({
      key: 'present',
      label: `做到那天 · ${pDate}`,
      stamp: `做到那天 · ${pDate}`,
      date: pDate,
      isApprox: false,
      text: item.presentNote || '终于没有再说改天，真正做到了。',
      mediaUrl: item.presentMediaUrl,
    });
  }
  const sortedMilestones = [...(item.milestones || [])].sort((a, b) => a.date.localeCompare(b.date));
  for (const m of sortedMilestones) {
    nodes.push({
      key: `ms:${m.id}`,
      label: `后续 · ${m.date}`,
      stamp: `后续记录 · ${m.date}`,
      date: m.date,
      isApprox: false,
      text: m.note,
      mediaUrl: m.mediaUrl,
    });
  }
  return nodes;
}

function getSelectedPair(item) {
  const nodes = buildComparisonNodes(item);
  if (nodes.length < 2) return { nodes, left: nodes[0], right: null };
  const saved = diptychNodeSelection.get(item.id);
  const left = nodes.find((n) => n.key === saved?.leftKey) || nodes[0];
  let right = nodes.find((n) => n.key === saved?.rightKey) || nodes[nodes.length - 1];
  if (right.key === left.key) right = nodes[nodes.length - 1].key !== left.key ? nodes[nodes.length - 1] : nodes[0];
  return { nodes, left, right };
}

function applyDiptychSplit(frame, rawPct) {
  if (!frame) return;
  const pct = Math.min(100, Math.max(0, Number(rawPct)));
  if (Number.isNaN(pct)) return;
  const presentLayer = frame.querySelector('.diptych-present');
  if (presentLayer) presentLayer.style.clipPath = `inset(0 0 0 ${pct}%)`;
  const handle = frame.querySelector('.diptych-divider-handle');
  if (handle) handle.style.left = `${pct}%`;
  const range = frame.querySelector('.diptych-curtain-range');
  if (range) range.value = String(Math.round(pct));
}

function buildDiptychHtml(rawItem) {
  const item = getHumanDisplayItem(rawItem);
  const { nodes, left, right } = getSelectedPair(item);
  if (nodes.length < 2 && !item.originMediaUrl) return '';

  if (!right) {
    const pastBgStyle = left.mediaUrl ? `background-image: url('${escapeHtml(left.mediaUrl)}');` : '';
    const zoomAttrs = left.mediaUrl
      ? `data-lightbox-item="${escapeHtml(item.id)}" data-lightbox-node="left"`
      : '';
    return `
      <div class="diptych-frame">
        <div class="diptych-header">
          <span>当年留下的记忆 · ${escapeHtml(item.originDate)}</span>
          <div class="diptych-header-actions">
            ${left.mediaUrl ? `<button type="button" class="diptych-zoom-btn" ${zoomAttrs}>查看原图</button>` : '<span>等做完传新照，就能生成前后对比图</span>'}
          </div>
        </div>
        <div class="diptych-stage${left.mediaUrl ? ' is-zoomable' : ''}" style="height:240px;" ${zoomAttrs}>
          <div class="diptych-layer diptych-past" style="${pastBgStyle}">
            <div class="diptych-overlay-scrim"></div>
            <span class="diptych-stamp">${escapeHtml(left.stamp)}</span>
            <div class="diptych-layer-content">
              <p class="diptych-caption">${escapeHtml(left.text)}</p>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  const pastBgStyle = left.mediaUrl ? `background-image: url('${escapeHtml(left.mediaUrl)}');` : '';
  const presentBgStyle = right.mediaUrl ? `background-image: url('${escapeHtml(right.mediaUrl)}');` : '';
  const { spanDays, isApprox } = computePairSpan(left, right);

  const nodePickersHtml =
    nodes.length > 2
      ? `
        <div class="diptych-node-pickers">
          <span>选两个时间点对比：</span>
          <select class="diptych-select-left" data-item-id="${escapeHtml(item.id)}" aria-label="选择左侧节点">
            ${nodes.map((n) => `<option value="${escapeHtml(n.key)}" ${n.key === left.key ? 'selected' : ''}>${escapeHtml(n.label)}</option>`).join('')}
          </select>
          <span>↔</span>
          <select class="diptych-select-right" data-item-id="${escapeHtml(item.id)}" aria-label="选择右侧节点">
            ${nodes.map((n) => `<option value="${escapeHtml(n.key)}" ${n.key === right.key ? 'selected' : ''}>${escapeHtml(n.label)}</option>`).join('')}
          </select>
        </div>`
      : '';

  const isReversedPair = String(left.date || '') > String(right.date || '');
  const leftZoomLabel = isReversedPair ? '查看左图' : '看旧照';
  const rightZoomLabel = isReversedPair ? '查看右图' : '看新照';

  return `
    <div class="diptych-frame" data-diptych-id="${escapeHtml(item.id)}">
      <div class="diptych-header">
        <span>前后对比 · 相隔 <strong class="mono-num" style="color:var(--brass-bright);">${isApprox ? '约 ' : ''}${spanDays.toLocaleString('zh-CN')}</strong> 天</span>
        <div class="diptych-header-actions">
          ${left.mediaUrl ? `<button type="button" class="diptych-zoom-btn" data-lightbox-item="${escapeHtml(item.id)}" data-lightbox-node="left">${leftZoomLabel}</button>` : ''}
          ${right.mediaUrl ? `<button type="button" class="diptych-zoom-btn" data-lightbox-item="${escapeHtml(item.id)}" data-lightbox-node="right">${rightZoomLabel}</button>` : ''}
          <button type="button" class="btn btn-brass btn-preview-diptych" style="padding:0.25rem 0.7rem;font-size:0.78rem;" data-print-id="${escapeHtml(item.id)}">
            保存对比图 (.PNG)
          </button>
        </div>
      </div>
      ${nodePickersHtml}
      <div class="diptych-stage is-draggable">
        <div class="diptych-layer diptych-past" style="${pastBgStyle}">
          <div class="diptych-overlay-scrim"></div>
          <span class="diptych-stamp">${escapeHtml(left.stamp)}</span>
          <div class="diptych-layer-content">
            <p class="diptych-caption">${escapeHtml(left.text)}</p>
          </div>
        </div>
        <div class="diptych-layer diptych-present" style="${presentBgStyle} clip-path: inset(0 0 0 50%);">
          <div class="diptych-overlay-scrim" style="background:linear-gradient(180deg, rgba(14,35,31,0.48) 0%, rgba(11,26,23,0.86) 100%);"></div>
          <span class="diptych-stamp" style="align-self:flex-end;">${escapeHtml(right.stamp)}</span>
          <div class="diptych-layer-content" style="align-self:flex-end;text-align:right;">
            <p class="diptych-caption">${escapeHtml(right.text)}</p>
          </div>
        </div>
        <div class="diptych-divider-handle" style="left:50%;" aria-hidden="true">
          <span class="diptych-divider-line"></span>
          <span class="diptych-divider-knob">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="8 7 3 12 8 17"/><polyline points="16 7 21 12 16 17"/></svg>
          </span>
        </div>
      </div>
      <div class="diptych-slider-row">
        <span>${isReversedPair ? '左图' : '从前'}</span>
        <input type="range" class="diptych-curtain-range" min="0" max="100" value="50" aria-label="${isReversedPair ? '左右拖动对比左右两图' : '左右拖动对比从前与现在'}" />
        <span>${isReversedPair ? '右图' : '现在'}</span>
      </div>
    </div>
  `;
}

// ----------------------------------------------------------------------------
// Detail Drawer Workbenches (plan / complete / milestone / edit / release + legacy slot compat)
// ----------------------------------------------------------------------------

function buildWorkbenchHtml(rawItem) {
  const item = getHumanDisplayItem(rawItem);
  if (!activeWorkbench || activeWorkbench.itemId !== item.id) return '';
  const mode = activeWorkbench.mode;
  const isSealed = Boolean(item.sealHash);

  if (mode === 'plan') {
    const ammo = buildFulfillAmmunition(item);
    const isSocial = ammo.type === 'social';
    const card = ammo.cards[((activeAmmoIdx % ammo.cards.length) + ammo.cards.length) % ammo.cards.length];
    const currentPlan = item.firstStepAction || ammo.defaultConcreteStep;

    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.35rem;font-family:var(--font-serif);">定一个具体计划（记入「进行中」）</h4>
        <p class="field-hint" style="margin:0 0 0.85rem;">
          先敲定什么时候做、做什么，不急着盖「已做到」——等真正做完那天再回来打卡留念。
        </p>

        ${
          isSocial
            ? `<div class="rcpt-single-tip-box">
                <div class="single-tip-top">
                  <span><span class="single-tip-tone">${escapeHtml(card.tone)}</span> · 可直接发微信约时间</span>
                  <button type="button" class="text-link-quiet" data-wb-next-ammo="1">换一句 ↻</button>
                </div>
                <p class="single-tip-text">${escapeHtml(card.message)}</p>
                <div class="single-tip-actions">
                  <button type="button" class="tip-mini-btn" data-wb-copy-ammo="1">复制发微信</button>
                  <button type="button" class="tip-mini-btn" data-wb-invite="1">生成邀请函图 (.PNG)</button>
                </div>
              </div>`
            : ''
        }

        <form class="form-workbench-plan" data-item-id="${escapeHtml(item.id)}" data-sealed="${isSealed ? '1' : '0'}">
          <div class="field-group">
            <label>快捷选个时间</label>
            <div class="pill-choice-row">
              <button type="button" class="choice-chip" data-plan-when="今晚">今晚</button>
              <button type="button" class="choice-chip" data-plan-when="明天">明天</button>
              <button type="button" class="choice-chip" data-plan-when="本周末">本周末</button>
              <button type="button" class="choice-chip" data-plan-when="下周">下周</button>
            </div>
          </div>
          <div class="form-grid">
            <div class="field-group" style="margin-bottom:0;">
              <label>打算什么时候、做哪一小步？</label>
              <input name="firstStepAction" type="text" ${isSealed ? 'readonly style="opacity:0.7;"' : 'required data-concrete-check="1"'} value="${escapeHtml(currentPlan)}" placeholder="例如：本周六下午给老王发微信约火锅" />
              <span class="field-hint live-slogan-tip"></span>
            </div>
            <div class="field-group" style="margin-bottom:0;">
              <label>${item.status === 'slotted' ? '复盘/计划日期（已占名额必填）' : '计划日期（可选，用于排序与导出日历）'}</label>
              <input name="planDate" type="date" ${isSealed ? 'readonly style="opacity:0.7;"' : item.status === 'slotted' ? 'required' : ''} value="${escapeHtml(item.reviewDueDate || '')}" />
            </div>
          </div>
          <div class="interceptor-alert hidden wb-error" role="alert"></div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;margin-top:0.85rem;">
            <button type="submit" class="btn btn-primary" data-launch-timer="0">定好计划，开始推进</button>
            ${!isSocial ? '<button type="submit" class="btn" data-launch-timer="1">现在就开 5 分钟专注计时</button>' : ''}
            <button type="button" class="btn btn-quiet btn-close-wb">取消</button>
          </div>
        </form>
      </div>
    `;
  }

  if (mode === 'complete') {
    const todayVal = item.presentDate || appState?.serverToday || '2026-12-25';
    const lockedPresentDate = Boolean(item.presentDate);
    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.35rem;font-family:var(--font-serif);">真的做完了 · 打卡留念</h4>
        <p class="field-hint" style="margin:0 0 0.85rem;">
          写一句真实感受，或者只传一张今天的照片也行——盖上「已做到」绿章并收进「已了结」回忆里。
        </p>
        <form class="form-workbench-complete" data-item-id="${escapeHtml(item.id)}" data-sealed="${isSealed ? '1' : '0'}" data-date-locked="${lockedPresentDate ? '1' : '0'}">
          <div class="field-group">
            <label>做完之后，此刻的真实感受是？（写感受或传照片，二选一即可）</label>
            <textarea name="presentNote" placeholder="例如：原以为隔了三年不好意思开口，见面聊了三个小时，特别开心！">${escapeHtml(item.presentNote || '')}</textarea>
          </div>
          <div class="form-grid">
            <div class="field-group" style="margin-bottom:0;">
              <label>完成日期</label>
              <input name="presentDate" type="date" ${lockedPresentDate ? 'readonly style="opacity:0.7;"' : ''} value="${escapeHtml(todayVal)}" />
            </div>
            <div class="field-group" style="margin-bottom:0;">
              <label>传一张今天的照片（可做前后对比图）</label>
              <input name="presentPhoto" class="wb-photo-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" />
            </div>
          </div>
          <div id="wb-photo-preview" class="photo-preview-bar hidden" style="margin-top:0.65rem;"></div>
          <div class="interceptor-alert hidden wb-error" role="alert"></div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;margin-top:0.9rem;">
            <button type="submit" class="btn-pine-action">确认完成，盖上「已做到」印章</button>
            <button type="button" class="btn btn-quiet btn-close-wb">取消</button>
          </div>
        </form>
      </div>
    `;
  }

  if (mode === 'milestone') {
    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.35rem;font-family:var(--font-serif);">补记一段后续或新照片</h4>
        <form class="form-workbench-milestone" data-item-id="${escapeHtml(item.id)}">
          <div class="form-grid">
            <div class="field-group">
              <label>日期</label>
              <input name="date" type="date" required value="${escapeHtml(appState?.serverToday || '2026-12-25')}" />
            </div>
            <div class="field-group">
              <label>配一张照片（可选）</label>
              <input name="media" class="wb-photo-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" />
            </div>
          </div>
          <div id="wb-photo-preview" class="photo-preview-bar hidden" style="margin-bottom:0.75rem;"></div>
          <div class="field-group">
            <label>新进展或回忆</label>
            <textarea name="note" required placeholder="记下今天的新进展或感受……"></textarea>
          </div>
          <div class="interceptor-alert hidden wb-error" role="alert"></div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary">存下记录</button>
            <button type="button" class="btn btn-quiet btn-close-wb">取消</button>
          </div>
        </form>
      </div>
    `;
  }

  if (mode === 'edit') {
    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.55rem;font-family:var(--font-serif);">修改内容</h4>
        <form class="form-workbench-edit" data-item-id="${escapeHtml(item.id)}">
          <div class="form-grid">
            <div class="field-group">
              <label>这件事是什么？</label>
              <input name="title" type="text" required maxlength="120" value="${escapeHtml(item.title)}" />
            </div>
            <div class="field-group">
              <label>属于哪一类</label>
              <select name="category">
                ${Object.entries(CATEGORY_LABELS)
                  .map(([k, lbl]) => `<option value="${k}" ${item.category === k ? 'selected' : ''}>${escapeHtml(lbl)}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="field-group">
              <label>大概什么时候起拖着的（如 2021 或 2019-12-25）</label>
              <input name="originDate" type="text" required value="${escapeHtml(item.originDate)}" />
            </div>
          </div>
          <div class="field-group">
            <label>当时的原话或备注</label>
            <textarea name="originQuote" required>${escapeHtml(item.originQuote)}</textarea>
          </div>
          <div class="form-grid">
            <div class="field-group">
              <label>补充或更换当年旧照片（可选）</label>
              <input name="originPhoto" class="wb-photo-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" />
            </div>
            ${
              item.originMediaUrl
                ? `<div class="field-group" style="justify-content:center;">
                    <label style="display:inline-flex;align-items:center;gap:0.4rem;cursor:pointer;">
                      <input name="clearOriginMedia" type="checkbox" />
                      <span>移除当前旧照片</span>
                    </label>
                  </div>`
                : ''
            }
          </div>
          <div id="wb-photo-preview" class="photo-preview-bar hidden" style="margin-bottom:0.75rem;"></div>
          <div class="interceptor-alert hidden wb-error" role="alert"></div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary">保存修改</button>
            <button type="button" class="btn btn-quiet btn-close-wb">取消</button>
          </div>
        </form>
      </div>
    `;
  }

  if (mode === 'release') {
    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.35rem;font-family:var(--font-serif);">不想做了，坦然撕掉放下</h4>
        <p class="field-hint" style="margin:0 0 0.75rem;">
          不是每一句「改天」都非做不可。选一句告别的话，把它从「待结清」挪去「已了结」：
        </p>
        <div class="tear-chip-row">
          <button type="button" class="tear-pill is-selected" data-wb-tear-reason="过去的执念，已经不再适合现在的我，谢谢它陪过我一阵子。">不再适合现在的我</button>
          <button type="button" class="tear-pill" data-wb-tear-reason="这是别人对我的期待，不是我真正想过的生活，今天正式还回去。">那是别人的期待</button>
          <button type="button" class="tear-pill" data-wb-tear-reason="当时的条件和精力有限，我决定原谅那时的自己，不再反复自责。">原谅当时的自己</button>
          <button type="button" class="tear-pill" data-wb-tear-reason="时间和精力有限，我把心力留给当下更重要的人和事。">留给更重要的事</button>
        </div>
        <form class="form-workbench-release" data-item-id="${escapeHtml(item.id)}">
          <div class="field-group">
            <textarea name="releaseNote" required>过去的执念，已经不再适合现在的我，谢谢它陪过我一阵子。</textarea>
          </div>
          <div class="interceptor-alert hidden wb-error" role="alert"></div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
            <button type="submit" class="btn-cinnabar-solid">确认撕掉放下</button>
            <button type="button" class="btn btn-quiet btn-close-wb">先留着</button>
          </div>
        </form>
      </div>
    `;
  }

  // Legacy slot workbench kept cleanly for backward compatibility with existing automated regression test
  if (mode === 'slot' && !isSealed) {
    const dueVal = item.reviewDueDate || defaultDueDatePlusDays(14);
    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <form class="form-workbench-slot" data-item-id="${escapeHtml(item.id)}">
          <input name="reviewDueDate" type="date" required value="${escapeHtml(dueVal)}" />
          <label>
            <input name="enableConfidence" type="checkbox" class="enable-conf-chk" ${item.confidencePercent != null ? 'checked' : ''} />
            <span class="mono-num conf-val-out">${item.confidencePercent ?? 60}%</span>
          </label>
          <input name="confidencePercent" type="range" min="0" max="100" step="1" value="${item.confidencePercent ?? 60}" class="conf-slider-live" />
          <button type="submit" class="btn btn-primary">确认</button>
        </form>
      </div>
    `;
  }

  return '';
}

// ----------------------------------------------------------------------------
// Right-Side Detail Slide-Over (Truthful 3-Stage Actions)
// ----------------------------------------------------------------------------

function openItemDetail(itemId, wbMode = null) {
  if (!appState) return;
  const item = appState.items.find((it) => it.id === itemId);
  if (!item) return;
  const wasClosed = !activeDetailItemId;
  activeDetailItemId = itemId;
  activeAmmoIdx = 0;
  if (wbMode) activeWorkbench = { itemId, mode: wbMode };
  else if (activeWorkbench?.itemId !== itemId) activeWorkbench = null;
  resetWorkbenchPhotoState(activeWorkbench ? `${itemId}:${activeWorkbench.mode}` : '');
  document.getElementById('detail-drawer-backdrop')?.classList.remove('hidden');
  renderDetailDrawer();
  if (wasClosed) syncOverlayState(true);
  if (wbMode) {
    requestAnimationFrame(() => {
      document.querySelector('#detail-drawer-body .action-workbench')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  } else {
    requestAnimationFrame(() => {
      document.getElementById('btn-close-detail')?.focus({ preventScroll: true });
    });
  }
}

function closeItemDetail() {
  activeDetailItemId = null;
  activeWorkbench = null;
  resetWorkbenchPhotoState('');
  document.getElementById('detail-drawer-backdrop')?.classList.add('hidden');
  syncOverlayState(false);
}

function renderDetailDrawer() {
  const backdrop = document.getElementById('detail-drawer-backdrop');
  const pillEl = document.getElementById('detail-status-pill');
  const bodyEl = document.getElementById('detail-drawer-body');
  if (!backdrop || !bodyEl) return;

  if (!activeDetailItemId || !appState) {
    backdrop.classList.add('hidden');
    return;
  }

  const rawItem = appState.items.find((it) => it.id === activeDetailItemId);
  if (!rawItem) {
    closeItemDetail();
    return;
  }

  const item = getHumanDisplayItem(rawItem);
  const st = getHumanStage(item);
  const isSealed = Boolean(item.sealHash);
  const isSocial = item.category === 'kinship' || item.category === 'bond';
  const canEditDraft = item.status === 'drifting' && !isSealed && !item.presentDate;
  const hasDiptychPair = buildComparisonNodes(rawItem).length >= 2;

  if (pillEl) {
    pillEl.className = `detail-status-pill is-${st}`;
    pillEl.textContent = formatStageBadge(item);
  }

  const waitSpan = getEffectiveWaitSpan(item, appState?.serverToday);
  const spanLabel =
    st === 'completed'
      ? `跨越 ${formatDaysHuman(waitSpan.days, waitSpan.isApprox)}`
      : st === 'released'
        ? `曾挂念 ${formatDaysHuman(waitSpan.days, waitSpan.isApprox)}`
        : `距今 ${formatDaysHuman(waitSpan.days, waitSpan.isApprox)}`;
  const metaParts = [
    CATEGORY_LABELS[item.category] || '生活小事',
    `起于 ${item.originDate}`,
    spanLabel,
  ];

  // Plan callout for in_progress items
  const planDueText = st === 'in_progress' ? formatPlanDueLabel(item.reviewDueDate, appState?.serverToday) : '';
  const planCalloutHtml =
    st === 'in_progress' && item.firstStepAction
      ? `<div class="plan-callout-box">
          <span class="plan-callout-label">${escapeHtml(planDueText ? `进行中 · ${planDueText}` : '当前已定计划 · 进行中')}</span>
          <span>${escapeHtml(item.firstStepAction)}</span>
        </div>`
      : '';

  // Stage-specific honest Primary Actions (max 3!)
  const primaryActions = [];
  if (st === 'pending') {
    primaryActions.push(`<button type="button" class="btn btn-primary btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="plan">定个计划去做</button>`);
    primaryActions.push(`<button type="button" class="btn-pine-action btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="complete">做到了，留个纪念</button>`);
    primaryActions.push(`<button type="button" class="btn btn-quiet btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="release">决定放下</button>`);
  } else if (st === 'in_progress') {
    primaryActions.push(`<button type="button" class="btn-pine-action btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="complete">做到了，留个纪念</button>`);
    primaryActions.push(`<button type="button" class="btn btn-open-receipt" data-id="${escapeHtml(item.id)}">查看小票 / 邀约函</button>`);
    primaryActions.push(`<button type="button" class="btn btn-quiet btn-open-focus" data-id="${escapeHtml(item.id)}">开 5 分钟专注计时</button>`);
  } else if (st === 'completed') {
    primaryActions.push(`<button type="button" class="btn btn-primary btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="milestone">补记后续 / 传新照</button>`);
    if (hasDiptychPair) {
      primaryActions.push(`<button type="button" class="btn btn-preview-diptych" data-print-id="${escapeHtml(item.id)}">生成前后对比图</button>`);
    }
    primaryActions.push(`<button type="button" class="btn btn-open-receipt" data-id="${escapeHtml(item.id)}">查看「已做到」小票</button>`);
  } else if (st === 'released') {
    primaryActions.push(`<button type="button" class="btn btn-save-relief-item" data-id="${escapeHtml(item.id)}">保存释怀签 (.PNG)</button>`);
    primaryActions.push(`<button type="button" class="btn btn-quiet btn-revive-released" data-id="${escapeHtml(item.id)}">重新记一件</button>`);
    primaryActions.push(`<button type="button" class="btn btn-quiet btn-open-receipt" data-id="${escapeHtml(item.id)}">查看小票</button>`);
  }

  // Secondary quiet links (opt-in exploration without repetitive guilt nudges)
  const secondaryLinks = [];
  if (st === 'pending') {
    secondaryLinks.push(`<button type="button" class="text-link-quiet btn-open-receipt" data-id="${escapeHtml(item.id)}">查看热敏小票</button>`);
  }
  if (st === 'in_progress' && !isSealed) {
    secondaryLinks.push(`<button type="button" class="text-link-quiet btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="plan">修改计划</button>`);
  }
  if (st === 'in_progress') {
    secondaryLinks.push(`<button type="button" class="text-link-quiet btn-export-plan-ics" data-id="${escapeHtml(item.id)}">加入日历提醒 (.ICS)</button>`);
  }
  if (isSocial && (st === 'pending' || st === 'in_progress')) {
    secondaryLinks.push(`<button type="button" class="text-link-quiet btn-open-tail-modal" data-tail-cat="${escapeHtml(item.category)}">算算还能见几面</button>`);
  }
  if (canEditDraft) {
    secondaryLinks.push(`<button type="button" class="text-link-quiet btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="edit">修改内容</button>`);
  }
  if (st === 'in_progress') {
    secondaryLinks.push(`<button type="button" class="text-link-quiet btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="release">决定放下</button>`);
  }
  if (!isSealed || item.isSample) {
    secondaryLinks.push(`<button type="button" class="text-link-quiet btn-delete-item" data-id="${escapeHtml(item.id)}">删除这条记录</button>`);
  }

  // Real recorded details
  const notesCells = [];
  if (st === 'completed' && item.firstStepAction) {
    notesCells.push(`<div class="covenant-cell"><strong>当时定下的第一步</strong><span>${escapeHtml(item.firstStepAction)}</span></div>`);
  }
  if (item.presentNote) {
    notesCells.push(`<div class="covenant-cell"><strong>做到后的真实感受</strong><span>${escapeHtml(item.presentNote)}</span></div>`);
  }

  const releaseHtml =
    st === 'released' && item.releaseNote
      ? `<div class="detail-section-label">放下的理由</div>
         <div class="covenant-cell"><strong>告别的话</strong><span>${escapeHtml(item.releaseNote)}</span></div>`
      : '';

  const milestonesHtml =
    item.milestones && item.milestones.length > 0
      ? `<div class="detail-section-label">后续回忆 (${item.milestones.length})</div>
         <div class="milestone-timeline-list">
           ${[...item.milestones]
             .sort((a, b) => a.date.localeCompare(b.date))
             .map(
               (m) => `
             <div>
               <div class="milestone-node-date">${escapeHtml(m.date)}</div>
               <div style="font-size:0.86rem;">${escapeHtml(m.note)}</div>
               ${m.mediaUrl ? `<img class="milestone-thumb" src="${escapeHtml(m.mediaUrl)}" alt="配图" data-lightbox-caption="后续回忆 · ${escapeHtml(m.date)}" tabindex="0" role="button" title="点击查看大图" />` : ''}
             </div>`
             )
             .join('')}
         </div>`
      : '';

  bodyEl.innerHTML = `
    <h2 id="detail-drawer-title" class="detail-title">${escapeHtml(item.title)}</h2>
    <div class="detail-meta-strip">
      ${metaParts.map((p) => `<span>${escapeHtml(p)}</span>`).join('<span>·</span>')}
      ${item.isSample ? '<span class="sample-tag">示范</span>' : ''}
    </div>

    ${item.originQuote && item.originQuote !== item.title ? `<blockquote class="detail-quote-block">「${escapeHtml(item.originQuote)}」</blockquote>` : ''}

    ${planCalloutHtml}
    ${buildDiptychHtml(rawItem)}

    <div class="detail-action-grid">${primaryActions.join('')}</div>

    ${buildWorkbenchHtml(rawItem)}

    ${releaseHtml}
    ${notesCells.length > 0 ? `<div class="detail-section-label">完成回忆</div><div class="covenant-grid">${notesCells.join('')}</div>` : ''}
    ${milestonesHtml}

    ${secondaryLinks.length > 0 ? `<div class="detail-secondary-links">${secondaryLinks.join('')}</div>` : ''}
  `;
}

// ----------------------------------------------------------------------------
// In-Place Thermal Receipt Modal & High-DPI PNG Exporters
// ----------------------------------------------------------------------------

function makeSerialCode(receipt, todayStr) {
  const seed = `${receipt.title}|${receipt.originDate}`;
  let acc = 0;
  for (let i = 0; i < seed.length; i++) acc = (acc * 31 + seed.charCodeAt(i)) % 9999;
  return `NO. ${todayStr.replace(/-/g, '')}-${String(1000 + (acc % 9000)).slice(-4)}`;
}

function buildDefaultInvitationBody(receipt, todayStr) {
  const refToday = todayStr || appState?.serverToday || '2026-12-25';
  const st = receipt?.stage || getHumanStage(receipt);
  const span = getEffectiveWaitSpan(receipt, refToday);
  const daysStr = `${span.isApprox ? '约 ' : ''}${span.days.toLocaleString('zh-CN')} 天`;
  const isKin = (receipt.category || guessCategoryFromText(receipt.title)) === 'kinship';
  if (st === 'completed') {
    return isKin
      ? `上次从 ${receipt.originDate} 惦记到 ${span.endDate}（${daysStr}），终于兑现了一次。趁最近刚好有空，这周末再一起吃顿饭、或者打一通不赶时间的视频吧！`
      : `上次从 ${receipt.originDate} 惦记到 ${span.endDate}（${daysStr}），终于聚成了一次。趁最近得空，再挑个周末一起吃顿饭、喝杯咖啡叙叙旧吧——时间你定，我来安排。`;
  }
  return isKin
    ? `从 ${receipt.originDate} 到今天（${refToday}），居然已经悄悄走过了 ${daysStr}。趁现在刚好有空，这周末方便一起吃顿饭、或者打一通不赶时间的视频吗？`
    : `从 ${receipt.originDate} 到今天（${refToday}），一转眼已经过去了 ${daysStr}。最近如果得空，挑个周末一起吃顿饭、喝杯咖啡叙叙旧吧——时间你定，我来安排。`;
}

function buildInvitationDaysLabel(receipt, todayStr) {
  const refToday = todayStr || appState?.serverToday || '2026-12-25';
  const st = receipt?.stage || getHumanStage(receipt);
  const span = getEffectiveWaitSpan(receipt, refToday);
  const daysStr = `${span.isApprox ? '约 ' : ''}${span.days.toLocaleString('zh-CN')} 天`;
  return st === 'completed'
    ? `曾于 ${span.endDate} 兑现的那句约定（历时 ${daysStr}）`
    : `挂在心里 ${daysStr} 的那句约定`;
}

function resolveInvitationBody(customBodyText, receipt, todayStr, { requireNonEmpty = false } = {}) {
  const raw = typeof customBodyText === 'string' ? customBodyText.trim() : '';
  if (raw) return { ok: true, text: raw };
  if (requireNonEmpty) {
    return { ok: false, error: '请先写一句邀约正文，或点上方「恢复默认」后再保存或复制。' };
  }
  return { ok: true, text: buildDefaultInvitationBody(receipt, todayStr) };
}

function setReceiptModalTab(tab) {
  const validTab = tab === 'invite' || tab === 'summary' ? tab : 'ticket';
  activeReceiptTab = validTab;
  document.getElementById('receipt-modal')?.setAttribute(
    'aria-labelledby',
    validTab === 'invite' ? 'invite-preview-heading' : validTab === 'summary' ? 'sum-rcpt-store' : 'rcpt-title'
  );
  document.getElementById('receipt-ticket-panel')?.classList.toggle('hidden', validTab !== 'ticket');
  document.getElementById('receipt-invite-panel')?.classList.toggle('hidden', validTab !== 'invite');
  document.getElementById('receipt-summary-panel')?.classList.toggle('hidden', validTab !== 'summary');

  document.querySelectorAll('[data-receipt-tab]').forEach((btn) => {
    const active = btn.dataset.receiptTab === validTab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  const topTitle = document.getElementById('receipt-modal-topbar-title');
  if (topTitle) {
    topTitle.textContent =
      validTab === 'invite'
        ? '温暖邀约函 · 改写正文后保存或分享'
        : validTab === 'summary'
          ? '阶段清账总单 · 汇总已做到的「改天」'
          : '热敏小票预览 · 可保存图片或分享';
  }

  const canShare = canNativeShareFiles();
  const st = activeReceiptItem ? activeReceiptItem.stage || getHumanStage(activeReceiptItem) : 'pending';
  const profile = activeReceiptItem ? buildSceneReceiptProfile(activeReceiptItem) : null;
  const canInvite = Boolean(profile?.isSocial && st !== 'released');

  document.getElementById('btn-modal-share-receipt')?.classList.toggle('hidden', !(validTab === 'ticket' && canShare));
  document.getElementById('btn-modal-save-receipt')?.classList.toggle('hidden', validTab !== 'ticket');
  document.getElementById('btn-modal-switch-invite')?.classList.toggle('hidden', !(validTab === 'ticket' && canInvite));
  document.getElementById('btn-modal-save-relief')?.classList.toggle('hidden', !(validTab === 'ticket' && st === 'released'));

  document.getElementById('btn-modal-share-invite')?.classList.toggle('hidden', !(validTab === 'invite' && canShare));
  document.getElementById('btn-modal-save-invite')?.classList.toggle('hidden', validTab !== 'invite');
  document.getElementById('btn-modal-copy-invite-text')?.classList.toggle('hidden', validTab !== 'invite');

  document.getElementById('btn-modal-share-summary')?.classList.toggle('hidden', !(validTab === 'summary' && canShare));
  document.getElementById('btn-modal-save-summary')?.classList.toggle('hidden', validTab !== 'summary');
}

function openReceiptModal(rawItem, { initialTab = 'ticket' } = {}) {
  if (!rawItem) return;
  activeSummaryData = null;
  const item = getHumanDisplayItem(rawItem);
  const st = getHumanStage(item);
  const todayStr = appState?.serverToday || '2026-12-25';
  const span = getEffectiveWaitSpan(item, todayStr);
  const daysStr = `${span.isApprox ? '约 ' : ''}${span.days.toLocaleString('zh-CN')} 天`;
  const receipt = { ...item, elapsedDays: span.days, isApprox: span.isApprox, stage: st };
  activeReceiptItem = receipt;
  const profile = buildSceneReceiptProfile(receipt);

  document.getElementById('rcpt-store-name').textContent = profile.storeName;
  document.getElementById('rcpt-serial').textContent = makeSerialCode(receipt, todayStr);
  document.getElementById('rcpt-title').textContent = receipt.title;

  const quoteEl = document.getElementById('rcpt-quote');
  if (receipt.originQuote && receipt.originQuote.trim() !== receipt.title.trim()) {
    quoteEl.textContent = receipt.originQuote;
    quoteEl.classList.remove('hidden');
  } else {
    quoteEl.textContent = '';
    quoteEl.classList.add('hidden');
  }

  document.getElementById('rcpt-origin-date').textContent = `${receipt.originDate}${receipt.isApprox ? '（约）' : ''}`;
  document.getElementById('rcpt-today-date').textContent = todayStr;

  document.getElementById('rcpt-overdue-label').textContent =
    st === 'completed' ? '跨 越 等 待' : st === 'released' ? '曾 经 挂 念' : '已 拖 延';
  const daysEl = document.getElementById('rcpt-overdue-days');
  daysEl.textContent = daysStr;
  daysEl.classList.toggle('is-settled', st === 'completed');

  document.getElementById('rcpt-equivalents').innerHTML = profile.breakdown
    .map(
      (row) => `
      <li class="receipt-breakdown-row">
        <span class="receipt-breakdown-label">${escapeHtml(row.label)}</span>
        <span class="receipt-breakdown-val mono-num">${escapeHtml(row.value)}</span>
      </li>`
    )
    .join('');

  const tailNoteEl = document.getElementById('rcpt-tail-note');
  if (profile.tailEndNote) {
    tailNoteEl.textContent = profile.tailEndNote;
    tailNoteEl.classList.remove('hidden');
  } else {
    tailNoteEl.classList.add('hidden');
  }

  document.getElementById('rcpt-diagnosis').textContent = profile.diagnosis;
  const rxEl = document.getElementById('rcpt-prescription');
  rxEl.textContent = st === 'pending' ? `下一步建议：${profile.prescription}` : '';
  rxEl.classList.toggle('hidden', st !== 'pending');

  const settledBlock = document.getElementById('rcpt-settled-block');
  if (st === 'completed') {
    document.getElementById('rcpt-settled-date').textContent = `已于 ${span.endDate} 真正做到`;
    document.getElementById('rcpt-settled-note').textContent = receipt.presentNote || '终于没有再说「改天」。';
    settledBlock.classList.remove('hidden');
  } else if (st === 'in_progress' && receipt.firstStepAction) {
    document.getElementById('rcpt-settled-date').textContent = '已定好行动计划 · 进行中';
    document.getElementById('rcpt-settled-note').textContent = receipt.firstStepAction;
    settledBlock.classList.remove('hidden');
  } else if (st === 'released' && receipt.releaseNote) {
    document.getElementById('rcpt-settled-date').textContent = '已坦然撕掉放下';
    document.getElementById('rcpt-settled-note').textContent = receipt.releaseNote;
    settledBlock.classList.remove('hidden');
  } else {
    settledBlock.classList.add('hidden');
  }

  const stampEl = document.getElementById('rcpt-stamp');
  if (st === 'completed') {
    stampEl.className = 'receipt-stamp is-settled';
    stampEl.innerHTML = '<span>已 做 到</span><small>终 于 兑 现</small>';
  } else if (st === 'in_progress') {
    stampEl.className = 'receipt-stamp is-in-progress';
    stampEl.innerHTML = '<span>进 行 中</span><small>已 定 计 划</small>';
  } else if (st === 'released') {
    stampEl.className = 'receipt-stamp is-released';
    stampEl.innerHTML = '<span>已 撕 掉</span><small>坦 然 放 下</small>';
  } else {
    stampEl.className = 'receipt-stamp is-overdue';
    stampEl.innerHTML = '<span>还 没 做</span><small>改 天 再 说</small>';
  }

  document.getElementById('rcpt-footer-code').textContent = profile.footerNote;

  // Populate WYSIWYG Warm Invitation Letter for kinship/bond items
  const canInvite = Boolean(profile.isSocial && st !== 'released');
  document.getElementById('receipt-mode-switch')?.classList.toggle('hidden', !canInvite);
  if (canInvite) {
    const isKin = profile.category === 'kinship';
    const cleanTitle = getShortCleanTitle(receipt.title);
    const invHead = document.getElementById('invite-preview-heading');
    if (invHead) invHead.textContent = isKin ? '不想再把陪伴留在「下次」了' : '不想再把重逢留在「改天」了';
    const invDays = document.getElementById('invite-preview-days');
    if (invDays) invDays.textContent = buildInvitationDaysLabel(receipt, todayStr);
    const invTitle = document.getElementById('invite-preview-title');
    if (invTitle) invTitle.textContent = `「${cleanTitle}」`;
    activeInviteDefaultText = buildDefaultInvitationBody(receipt, todayStr);
    const invInput = document.getElementById('invite-custom-message');
    if (invInput) invInput.value = activeInviteDefaultText;
    document.getElementById('btn-reset-invite-text')?.classList.add('hidden');
    const invFooter = document.getElementById('invite-footer-code');
    if (invFooter) invFooter.textContent = `改天 · 清账本 · ${todayStr}`;
  }

  setReceiptModalTab(canInvite && initialTab === 'invite' ? 'invite' : 'ticket');
  document.getElementById('receipt-modal')?.classList.remove('hidden');
  syncOverlayState(true);
  requestAnimationFrame(() => document.getElementById('btn-close-receipt-modal')?.focus({ preventScroll: true }));
}

function openSummaryReceiptModal() {
  const summary = buildCompletedSummaryData(appState?.items || [], appState?.serverToday);
  if (!summary) {
    showToast('还没有已做到的记录，完成第一件事后就能生成清账总结小票啦。');
    return;
  }
  activeReceiptItem = null;
  activeSummaryData = summary;
  document.getElementById('receipt-mode-switch')?.classList.add('hidden');

  const storeEl = document.getElementById('sum-rcpt-store');
  if (storeEl) storeEl.textContent = summary.isSamplePreview ? '【阶段清账总单 · 示范预览】' : '【改天 · 阶段清账总单】';
  const dateEl = document.getElementById('sum-rcpt-date');
  if (dateEl) dateEl.textContent = `截至 ${summary.todayStr}`;
  const kickerEl = document.getElementById('sum-rcpt-kicker');
  if (kickerEl) kickerEl.textContent = summary.isSamplePreview ? '示 范 账 本 预 览' : '累 计 亲 手 结 清';
  const countEl = document.getElementById('sum-rcpt-count');
  if (countEl) countEl.textContent = `${summary.count} 件事`;
  const daysEl = document.getElementById('sum-rcpt-days');
  if (daysEl) {
    const yearsNote = summary.totalDays >= 365 ? `（${summary.totalYearsStr} 年）` : '';
    daysEl.textContent = `共跨越 ${summary.hasApprox ? '约 ' : ''}${summary.totalDays.toLocaleString('zh-CN')} 天${yearsNote}`;
  }
  const rangeEl = document.getElementById('sum-rcpt-range');
  if (rangeEl) rangeEl.textContent = `最早起于 ${summary.earliestYear} 年 · 最新兑现 ${summary.latestDate}`;

  const listEl = document.getElementById('sum-rcpt-list');
  const shownRows = summary.rows.slice(0, 10);
  if (listEl) {
    listEl.innerHTML = shownRows
      .map(
        (r) => `
        <li class="summary-receipt-item">
          <span class="summary-receipt-title">${escapeHtml(r.title)}</span>
          <span class="summary-receipt-days mono-num">${r.isApprox ? '约 ' : ''}${r.days.toLocaleString('zh-CN')} 天</span>
        </li>`
      )
      .join('');
  }
  const moreEl = document.getElementById('sum-rcpt-more');
  if (moreEl) {
    const hiddenCnt = summary.rows.length - shownRows.length;
    moreEl.textContent = hiddenCnt > 0 ? `…以及另外 ${hiddenCnt} 件已兑现的记录` : '';
    moreEl.classList.toggle('hidden', hiddenCnt <= 0);
  }
  const relEl = document.getElementById('sum-rcpt-released');
  if (relEl) {
    relEl.textContent =
      summary.releasedCount > 0 ? `另有 ${summary.releasedCount} 件不再适合当下的旧念头，已坦然撕掉放下。` : '';
    relEl.classList.toggle('hidden', summary.releasedCount <= 0);
  }
  const footEl = document.getElementById('sum-rcpt-footer');
  if (footEl) footEl.textContent = summary.isSamplePreview ? '清掉示范后，这里只印你自己的故事' : '改天 · 清账本 · 每一次兑现都算数';

  setReceiptModalTab('summary');
  document.getElementById('receipt-modal')?.classList.remove('hidden');
  syncOverlayState(true);
  requestAnimationFrame(() => document.getElementById('btn-close-receipt-modal')?.focus({ preventScroll: true }));
}

function exportSummaryReceiptPng(summary, { shareOnly = false } = {}) {
  const canvas = document.getElementById('receipt-export-canvas');
  if (!canvas || !summary) return;
  const ctx = canvas.getContext('2d');
  const shownRows = summary.rows.slice(0, 10);
  const extraRows = Math.max(0, summary.rows.length - shownRows.length);
  const W = 1080;
  const listBlockH = shownRows.length * 56 + (extraRows > 0 ? 44 : 0) + (summary.releasedCount > 0 ? 86 : 0);
  const paperH = Math.max(1140, 790 + listBlockH);
  const H = paperH + 190;
  canvas.width = W;
  canvas.height = H;

  const { py, ph, ix, iw } = drawThermalPaperBase(ctx, W, H, paperH);
  let y = py + 68;

  ctx.fillStyle = '#556378';
  ctx.font = '700 22px "Microsoft YaHei UI", Consolas, monospace';
  ctx.fillText(summary.isSamplePreview ? '【阶段清账总单 · 示范预览】' : '【改天 · 阶段清账总单】', ix, y);
  ctx.textAlign = 'right';
  ctx.font = '600 21px Consolas, monospace';
  ctx.fillText(`截至 ${summary.todayStr}`, ix + iw, y);
  ctx.textAlign = 'left';

  y += 26;
  drawReceiptDashedLine(ctx, ix, ix + iw, y);
  y += 52;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#7b7166';
  ctx.font = '600 22px sans-serif';
  ctx.fillText(summary.isSamplePreview ? '示  范  账  本  预  览' : '累  计  亲  手  结  清', W / 2, y);
  y += 74;
  ctx.fillStyle = '#1f6349';
  ctx.font = '800 72px Consolas, "Microsoft YaHei UI", monospace';
  ctx.fillText(`${summary.count} 件事`, W / 2, y);
  y += 46;
  ctx.fillStyle = '#231f1b';
  ctx.font = '700 28px Consolas, "Microsoft YaHei UI", monospace';
  const yearsNote = summary.totalDays >= 365 ? `（${summary.totalYearsStr} 年）` : '';
  ctx.fillText(`共跨越 ${summary.hasApprox ? '约 ' : ''}${summary.totalDays.toLocaleString('zh-CN')} 天${yearsNote}`, W / 2, y);
  y += 34;
  ctx.fillStyle = '#7b7166';
  ctx.font = '500 20px Consolas, "Microsoft YaHei UI", monospace';
  ctx.fillText(`最早起于 ${summary.earliestYear} 年 · 最新兑现 ${summary.latestDate}`, W / 2, y);
  ctx.textAlign = 'left';

  y += 28;
  drawReceiptDashedLine(ctx, ix, ix + iw, y);
  y += 48;

  for (const row of shownRows) {
    ctx.fillStyle = '#231f1b';
    ctx.font = '600 24px "Noto Serif SC", "Songti SC", Georgia, serif';
    const cleanTitle = truncateCanvasText(ctx, row.title, iw - 190);
    ctx.fillText(cleanTitle, ix, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#1f6349';
    ctx.font = '700 23px Consolas, monospace';
    ctx.fillText(`${row.isApprox ? '约 ' : ''}${row.days.toLocaleString('zh-CN')} 天`, ix + iw, y);
    ctx.textAlign = 'left';
    y += 20;
    ctx.strokeStyle = '#e4ddd1';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(ix, y);
    ctx.lineTo(ix + iw, y);
    ctx.stroke();
    ctx.setLineDash([]);
    y += 36;
  }

  if (extraRows > 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7b7166';
    ctx.font = '500 21px "Microsoft YaHei UI", sans-serif';
    ctx.fillText(`…以及另外 ${extraRows} 件已兑现的记录`, W / 2, y);
    ctx.textAlign = 'left';
    y += 42;
  }

  if (summary.releasedCount > 0) {
    ctx.fillStyle = '#f4ecdc';
    ctx.fillRect(ix, y - 22, iw, 62);
    ctx.fillStyle = '#9b7432';
    ctx.fillRect(ix, y - 22, 6, 62);
    ctx.fillStyle = '#4f4124';
    ctx.font = '500 21px "Microsoft YaHei UI", sans-serif';
    ctx.fillText(`另有 ${summary.releasedCount} 件不再适合当下的旧念头，已坦然撕掉放下。`, ix + 22, y + 16);
    y += 76;
  }

  const footerLineY = py + ph - 138;
  drawThermalStamp(ctx, ix + iw - 110, footerLineY - 72, '#1f6349', '清 账 留 念', '少 一 点 改 天');
  drawThermalBarcodeFooter(
    ctx,
    W,
    ix,
    iw,
    footerLineY,
    summary.isSamplePreview ? '清掉示范后，这里只印你自己的故事' : '改天 · 清账本 · 每一次兑现都算数'
  );

  const filename = `改天清账总单-${summary.todayStr}.png`;
  if (shareOnly) {
    shareCanvasAsPng(canvas, filename, `改天 · 累计结清 ${summary.count} 件大事`)
      .then((shared) => {
        if (!shared) triggerCanvasDownload(canvas, filename, '高清「阶段清账总单」(.PNG) 已保存。');
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') triggerCanvasDownload(canvas, filename, '高清「阶段清账总单」(.PNG) 已保存。');
      });
    return;
  }
  triggerCanvasDownload(canvas, filename, '高清「阶段清账总单」(.PNG) 已保存。');
}

// High-DPI Canvas Helpers & Exporters
function truncateCanvasText(ctx, text, maxWidth) {
  const raw = String(text || '');
  if (ctx.measureText(raw).width <= maxWidth) return raw;
  const chars = Array.from(raw);
  let out = '';
  for (const ch of chars) {
    if (ctx.measureText(`${out}${ch}…`).width > maxWidth) break;
    out += ch;
  }
  return `${out}…`;
}

function layoutWrappedLines(ctx, text, maxWidth, maxLines = Infinity) {
  const paragraphs = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const lines = [];
  for (let p = 0; p < paragraphs.length; p++) {
    const chars = Array.from(paragraphs[p]);
    if (chars.length === 0) {
      if (lines.length + 1 >= maxLines) return lines;
      lines.push('');
      continue;
    }
    let line = '';
    for (let i = 0; i < chars.length; i++) {
      const testLine = line + chars[i];
      if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
        if (lines.length + 1 >= maxLines) {
          lines.push(`${line.length > 1 ? line.slice(0, -1) : line}…`);
          return lines;
        }
        lines.push(line);
        line = chars[i];
      } else {
        line = testLine;
      }
    }
    if (line) {
      const hasMore = p < paragraphs.length - 1;
      if (lines.length + 1 >= maxLines && hasMore) {
        lines.push(`${line.length > 1 ? line.slice(0, -1) : line}…`);
        return lines;
      }
      lines.push(line);
      if (lines.length >= maxLines) return lines;
    }
  }
  return lines;
}

function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 6) {
  const lines = layoutWrappedLines(ctx, text, maxWidth, maxLines);
  for (const line of lines) {
    if (line) ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

function drawReceiptDashedLine(ctx, x1, x2, y) {
  ctx.save();
  ctx.strokeStyle = '#bcc5d3';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function drawThermalPaperBase(ctx, W, H, paperH) {
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#2a241f');
  bgGrad.addColorStop(1, '#1b1714');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const slotX = 110;
  const slotY = 76;
  const slotW = W - 220;
  const slotH = 38;
  ctx.fillStyle = '#252c3b';
  ctx.fillRect(slotX, slotY, slotW, slotH);
  ctx.fillStyle = '#a67c2e';
  ctx.fillRect(slotX, slotY + slotH - 4, slotW, 4);
  ctx.fillStyle = '#090b10';
  ctx.fillRect(slotX + 36, slotY + 13, slotW - 72, 11);

  const px = 136;
  const py = slotY + slotH - 8;
  const pw = W - 272;
  const toothW = 24;
  const toothH = 14;
  const toothCount = Math.floor(pw / toothW);

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 20;
  ctx.fillStyle = '#fffdf9';
  ctx.beginPath();
  ctx.moveTo(px, py + toothH);
  for (let i = 0; i < toothCount; i++) {
    const tx = px + i * toothW;
    ctx.lineTo(tx + toothW / 2, py);
    ctx.lineTo(tx + toothW, py + toothH);
  }
  ctx.lineTo(px + pw, py + toothH);
  ctx.lineTo(px + pw, py + paperH - toothH);
  for (let i = toothCount - 1; i >= 0; i--) {
    const tx = px + i * toothW;
    ctx.lineTo(tx + toothW / 2, py + paperH);
    ctx.lineTo(tx, py + paperH - toothH);
  }
  ctx.lineTo(px, py + paperH - toothH);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  return { px, py, pw, ph: paperH, ix: px + 56, iw: pw - 112 };
}

function drawThermalStamp(ctx, cx, cy, color, line1, line2) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.15);
  ctx.fillStyle = 'rgba(255, 253, 249, 0.94)';
  ctx.fillRect(-102, -50, 204, 100);
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.strokeRect(-102, -50, 204, 100);
  ctx.lineWidth = 2;
  ctx.strokeRect(-92, -40, 184, 80);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.font = '800 31px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(line1, 0, 1);
  ctx.font = '600 17px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(line2, 0, 28);
  ctx.restore();
}

function drawThermalBarcodeFooter(ctx, W, ix, iw, footerLineY, footerText) {
  drawReceiptDashedLine(ctx, ix, ix + iw, footerLineY);
  const barX = ix + 56;
  const barW = iw - 112;
  const barY = footerLineY + 24;
  const pattern = [4, 3, 2, 5, 7, 3, 2, 4, 6, 2, 3, 5, 2, 4, 8, 3];
  let cx = barX;
  let pi = 0;
  ctx.fillStyle = '#231f1b';
  while (cx < barX + barW) {
    const bw = pattern[pi % pattern.length];
    if (pi % 2 === 0 && cx + bw <= barX + barW) ctx.fillRect(cx, barY, bw, 44);
    cx += bw + 3;
    pi++;
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7b7166';
  ctx.font = '500 19px Consolas, "Microsoft YaHei UI", monospace';
  ctx.fillText(footerText, W / 2, barY + 76);
  ctx.textAlign = 'left';
}

function triggerCanvasDownload(canvas, filename, toastMsg) {
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast(toastMsg);
}

function exportReceiptPng(receipt, { shareOnly = false } = {}) {
  const canvas = document.getElementById('receipt-export-canvas');
  if (!canvas || !receipt) return;
  const ctx = canvas.getContext('2d');
  const W = 1080;
  const H = 1620;
  canvas.width = W;
  canvas.height = H;

  const todayStr = appState?.serverToday || '2026-12-25';
  const st = receipt.stage || getHumanStage(receipt);
  const span = getEffectiveWaitSpan(receipt, todayStr);
  const daysStr = `${span.isApprox ? '约 ' : ''}${span.days.toLocaleString('zh-CN')} 天`;
  const profile = buildSceneReceiptProfile({ ...receipt, elapsedDays: span.days, isApprox: span.isApprox });

  const { py, ph, ix, iw } = drawThermalPaperBase(ctx, W, H, 1430);
  let y = py + 68;

  ctx.fillStyle = '#556378';
  ctx.font = '700 22px "Microsoft YaHei UI", Consolas, monospace';
  ctx.fillText(profile.storeName, ix, y);
  ctx.textAlign = 'right';
  ctx.font = '600 21px Consolas, monospace';
  ctx.fillText(makeSerialCode(receipt, todayStr), ix + iw, y);
  ctx.textAlign = 'left';

  y += 26;
  drawReceiptDashedLine(ctx, ix, ix + iw, y);
  y += 56;

  ctx.fillStyle = '#231f1b';
  ctx.font = '700 38px "Noto Serif SC", "Songti SC", Georgia, serif';
  y = drawWrappedText(ctx, receipt.title, ix, y, iw, 52, 2);

  if (receipt.originQuote && receipt.originQuote.trim() !== receipt.title.trim()) {
    y += 6;
    ctx.fillStyle = '#6d645a';
    ctx.font = '400 23px "Noto Serif SC", "Songti SC", Georgia, serif';
    y = drawWrappedText(ctx, receipt.originQuote, ix, y, iw, 34, 2);
  }

  y += 20;
  ctx.fillStyle = '#7b7166';
  ctx.font = '500 20px sans-serif';
  ctx.fillText('说起时间', ix, y);
  ctx.fillText('核对日期', ix + iw / 2 + 20, y);
  y += 30;
  ctx.fillStyle = '#231f1b';
  ctx.font = '700 25px Consolas, monospace';
  ctx.fillText(`${receipt.originDate}${receipt.isApprox ? ' (约)' : ''}`, ix, y);
  ctx.fillText(todayStr, ix + iw / 2 + 20, y);

  y += 28;
  drawReceiptDashedLine(ctx, ix, ix + iw, y);
  y += 48;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#7b7166';
  ctx.font = '600 22px sans-serif';
  ctx.fillText(st === 'completed' ? '跨  越  等  待' : st === 'released' ? '曾  经  挂  念' : '已   拖   延', W / 2, y);
  y += 78;
  ctx.fillStyle = st === 'completed' ? '#1f6349' : '#b4322a';
  ctx.font = '800 76px Consolas, monospace';
  ctx.fillText(daysStr, W / 2, y);
  ctx.textAlign = 'left';

  y += 44;
  for (const row of profile.breakdown) {
    ctx.fillStyle = '#6d645a';
    ctx.font = '400 23px "Microsoft YaHei UI", sans-serif';
    ctx.fillText(row.label, ix, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#231f1b';
    ctx.font = '700 23px Consolas, "Microsoft YaHei UI", monospace';
    ctx.fillText(row.value, ix + iw, y);
    ctx.textAlign = 'left';
    y += 40;
  }

  if (profile.tailEndNote) {
    y += 6;
    ctx.fillStyle = '#f4ecdc';
    ctx.fillRect(ix, y - 22, iw, 68);
    ctx.fillStyle = '#9b7432';
    ctx.fillRect(ix, y - 22, 6, 68);
    ctx.fillStyle = '#4f4124';
    ctx.font = '500 20px "Microsoft YaHei UI", sans-serif';
    drawWrappedText(ctx, profile.tailEndNote, ix + 20, y + 6, iw - 34, 28, 2);
    y += 66;
  }

  y += 8;
  drawReceiptDashedLine(ctx, ix, ix + iw, y);
  y += 38;

  ctx.fillStyle = '#4d453d';
  ctx.font = '400 23px "Noto Serif SC", "Songti SC", Georgia, serif';
  y = drawWrappedText(ctx, profile.diagnosis, ix, y, iw, 33, 2);
  y += 16;

  if (st === 'completed') {
    ctx.fillStyle = '#1f6349';
    ctx.font = '700 20px Consolas, sans-serif';
    ctx.fillText(`【已于 ${span.endDate} 真正做到】`, ix, y);
    y += 32;
    ctx.fillStyle = '#193d30';
    ctx.font = '400 23px "Noto Serif SC", "Songti SC", Georgia, serif';
    drawWrappedText(ctx, receipt.presentNote || '终于没有再说「改天」。', ix, y, iw - 230, 33, 2);
  } else if (st === 'in_progress' && receipt.firstStepAction) {
    ctx.fillStyle = '#9b7432';
    ctx.font = '700 20px sans-serif';
    ctx.fillText('【当前已定计划】', ix, y);
    y += 32;
    ctx.fillStyle = '#4d453d';
    ctx.font = '400 23px "Noto Serif SC", "Songti SC", Georgia, serif';
    drawWrappedText(ctx, receipt.firstStepAction, ix, y, iw - 230, 33, 2);
  }

  const footerLineY = py + ph - 138;
  const stampCfg =
    st === 'completed'
      ? ['#1f6349', '已 做 到', '终 于 兑 现']
      : st === 'in_progress'
        ? ['#9b7432', '进 行 中', '已 定 计 划']
        : st === 'released'
          ? ['#7b7166', '已 撕 掉', '坦 然 放 下']
          : ['#b4322a', '还 没 做', '改 天 再 说'];
  drawThermalStamp(ctx, ix + iw - 110, footerLineY - 72, stampCfg[0], stampCfg[1], stampCfg[2]);
  drawThermalBarcodeFooter(ctx, W, ix, iw, footerLineY, profile.footerNote);

  const filename = `改天小票-${receipt.originDate}-${span.days}天.png`;
  if (shareOnly) {
    shareCanvasAsPng(canvas, filename, `改天小票 · ${receipt.title}`)
      .then((shared) => {
        if (!shared) triggerCanvasDownload(canvas, filename, '高清热敏小票 (.PNG) 已保存。');
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') triggerCanvasDownload(canvas, filename, '高清热敏小票 (.PNG) 已保存。');
      });
    return;
  }
  triggerCanvasDownload(canvas, filename, '高清热敏小票 (.PNG) 已保存。');
}

function exportInvitationCardPng(receipt, customBodyText, { shareOnly = false, requireNonEmpty = false } = {}) {
  const canvas = document.getElementById('receipt-export-canvas');
  if (!canvas || !receipt) return false;
  const ctx = canvas.getContext('2d');
  const todayStr = appState?.serverToday || '2026-12-25';
  const resolved = resolveInvitationBody(customBodyText, receipt, todayStr, { requireNonEmpty });
  if (!resolved.ok) {
    showToast(resolved.error, true);
    document.getElementById('invite-custom-message')?.focus?.();
    return false;
  }

  const W = 1080;
  const cleanTitle = getShortCleanTitle(receipt.title);
  const titleLineH = 54;
  ctx.font = '700 38px "Noto Serif SC", "Songti SC", serif';
  const titleLines = layoutWrappedLines(ctx, `「${cleanTitle}」`, W - 328, Infinity);
  const quoteBoxY = 375;
  const quoteBoxH = Math.max(215, 132 + Math.max(1, titleLines.length) * titleLineH);

  const lineH = 52;
  ctx.font = '400 30px "Noto Serif SC", "Songti SC", serif';
  const bodyLines = layoutWrappedLines(ctx, resolved.text, W - 256, Infinity);
  const bodyStartY = quoteBoxY + quoteBoxH + 85;
  const bodyEndY = bodyStartY + Math.max(1, bodyLines.length) * lineH;
  const stampCy = Math.max(1055, bodyEndY + 120);
  const H = Math.max(1350, stampCy + 295);
  canvas.width = W;
  canvas.height = H;

  const isKin = (receipt.category || guessCategoryFromText(receipt.title)) === 'kinship';

  ctx.fillStyle = '#f6f1e7';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#a67c2e';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, W - 96, H - 96);
  ctx.strokeStyle = 'rgba(166, 124, 46, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(66, 66, W - 132, H - 132);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#8a6421';
  ctx.font = '600 24px Consolas, "Microsoft YaHei UI", monospace';
  ctx.fillText('今 日 邀 约 函', W / 2, 165);

  ctx.fillStyle = '#231f1b';
  ctx.font = '700 48px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.fillText(isKin ? '不想再把陪伴留在「下次」了' : '不想再把重逢留在「改天」了', W / 2, 300);

  ctx.fillStyle = '#efe7d8';
  ctx.fillRect(118, quoteBoxY, W - 236, quoteBoxH);
  ctx.strokeStyle = '#c8b080';
  ctx.lineWidth = 2;
  ctx.strokeRect(118, quoteBoxY, W - 236, quoteBoxH);

  ctx.fillStyle = '#8a6421';
  ctx.font = '600 22px sans-serif';
  ctx.fillText(buildInvitationDaysLabel(receipt, todayStr), W / 2, quoteBoxY + 55);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#231f1b';
  ctx.font = '700 38px "Noto Serif SC", "Songti SC", serif';
  let ty = quoteBoxY + 123;
  for (const tLine of titleLines) {
    if (tLine) ctx.fillText(tLine, 164, ty);
    ty += titleLineH;
  }

  ctx.fillStyle = '#3c4654';
  ctx.font = '400 30px "Noto Serif SC", "Songti SC", serif';
  let y = bodyStartY;
  for (const line of bodyLines) {
    if (line) ctx.fillText(line, 128, y);
    y += lineH;
  }

  drawThermalStamp(ctx, W - 220, stampCy, '#1f6349', '今 日 赴 约', '不 再 改 天');

  ctx.fillStyle = '#7b6d54';
  ctx.font = '400 24px "Microsoft YaHei UI", sans-serif';
  ctx.fillText('不用回很长，回一个「好」或者发个有空的日子就行。', 128, stampCy + 10);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#9a8c74';
  ctx.font = '500 20px Consolas, monospace';
  ctx.fillText(`改天 · 清账本 · ${todayStr}`, W / 2, H - 108);
  ctx.textAlign = 'left';

  const filename = `今日邀约函-${todayStr}.png`;
  if (shareOnly) {
    shareCanvasAsPng(canvas, filename, `今日邀约函 · ${cleanTitle}`)
      .then((shared) => {
        if (!shared) triggerCanvasDownload(canvas, filename, '温暖版「今日邀约函」(.PNG) 已保存，可以直接发给对方！');
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') triggerCanvasDownload(canvas, filename, '温暖版「今日邀约函」(.PNG) 已保存，可以直接发给对方！');
      });
    return true;
  }
  triggerCanvasDownload(canvas, filename, '温暖版「今日邀约函」(.PNG) 已保存，可以直接发给对方！');
  return true;
}

function exportReliefCardPng(item, releaseNote) {
  const canvas = document.getElementById('receipt-export-canvas');
  if (!canvas || !item) return;
  const ctx = canvas.getContext('2d');
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;

  const todayStr = appState?.serverToday || '2026-12-25';
  const span = getEffectiveWaitSpan(item, todayStr);
  const daysStr = `${span.isApprox ? '约 ' : ''}${span.days.toLocaleString('zh-CN')} 天`;

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#1e1b18');
  grad.addColorStop(1, '#12100e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(201, 157, 78, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(52, 52, W - 104, H - 104);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#c99d4e';
  ctx.font = '600 24px Consolas, monospace';
  ctx.fillText('已 放 过 自 己 · 释 怀 签', W / 2, 175);

  ctx.fillStyle = '#f6f2ea';
  ctx.font = '700 44px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(`今天亲手撕掉了一件挂念 ${daysStr} 的旧事`, W / 2, 290);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fillRect(118, 370, W - 236, 200);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(118, 370, W - 236, 200);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#a89f94';
  ctx.font = '400 22px sans-serif';
  ctx.fillText(`已放下的旧念头 · 起于 ${item.originDate}`, 160, 428);
  ctx.fillStyle = '#f6f2ea';
  ctx.font = '600 34px "Noto Serif SC", "Songti SC", serif';
  drawWrappedText(ctx, item.title, 160, 488, W - 320, 48, 2);

  ctx.fillStyle = '#c99d4e';
  ctx.font = '600 22px sans-serif';
  ctx.fillText('告别的话', 128, 668);
  ctx.fillStyle = '#e5ded4';
  ctx.font = '400 30px "Noto Serif SC", "Songti SC", serif';
  drawWrappedText(ctx, releaseNote || item.releaseNote || '时过境迁，今天正式放过自己，不再内耗。', 128, 725, W - 256, 50, 4);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#a89f94';
  ctx.font = '400 28px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('不必把过去的每一句随口答应，都背成余生的债。', W / 2, 1110);
  ctx.fillStyle = '#7b7166';
  ctx.font = '500 20px Consolas, monospace';
  ctx.fillText(`改天 · 清账本 · ${todayStr}`, W / 2, 1225);
  ctx.textAlign = 'left';

  triggerCanvasDownload(canvas, `释怀签-${todayStr}.png`, '「已放过自己」释怀签 (.PNG) 已保存。');
}

// ----------------------------------------------------------------------------
// Contextual Tail-End Modal, Focus Timer & Diptych Preview Modal
// ----------------------------------------------------------------------------

function renderTailEndWidget() {
  const ageEl = document.getElementById('tail-age');
  const expEl = document.getElementById('tail-expect');
  const visEl = document.getElementById('tail-visits');
  if (!ageEl || !expEl || !visEl) return;

  const curAge = Number(ageEl.value);
  let expAge = Number(expEl.value);
  if (expAge < curAge) {
    expAge = curAge;
    expEl.value = String(expAge);
  }
  const visits = Number(visEl.value);

  document.getElementById('tail-age-val').textContent = `${curAge} 岁`;
  document.getElementById('tail-expect-val').textContent = `${expAge} 岁`;
  document.getElementById('tail-visits-val').textContent = `${visits} 天/年`;

  const { remainingYears, remainingDays, passedPercent } = computeTailEndStats(curAge, expAge, visits);
  document.getElementById('tail-end-verdict').innerHTML =
    remainingDays <= 0
      ? `按当前设置，剩余年限为 0——<strong>珍惜眼下的每一次面对面</strong>。`
      : `按还能健康陪伴 <strong>${remainingYears} 年</strong>、每年当面聚 <strong>${visits} 天</strong> 算：你和 TA 这辈子剩下的面对面时光，总共只剩 <strong class="mono-num" style="color:var(--cinnabar);font-size:1.22rem;">${remainingDays.toLocaleString('zh-CN')} 天</strong>（如果你 18 岁后离家生活，超过 <strong class="mono-num">${passedPercent}%</strong> 的相聚其实已经过完了）。`;

  const dotsEl = document.getElementById('tail-end-dots');
  const shown = Math.min(remainingDays, 360);
  const parts = [];
  for (let i = 0; i < shown; i++) parts.push('<span class="tail-dot" aria-hidden="true"></span>');
  if (remainingDays > 360) parts.push(`<span class="tail-dot is-extra mono-num">+${(remainingDays - 360).toLocaleString('zh-CN')} 天</span>`);
  dotsEl.innerHTML = parts.join('');
}

function openTailEndModal(presetKey = 'parents') {
  const key = TAIL_PERSON_PRESETS[presetKey] ? presetKey : 'parents';
  const preset = TAIL_PERSON_PRESETS[key];
  document.querySelectorAll('[data-tail-person]').forEach((b) => b.classList.toggle('is-active', b.dataset.tailPerson === key));
  document.getElementById('tail-age').value = String(preset.age);
  document.getElementById('tail-expect').value = String(preset.expect);
  document.getElementById('tail-visits').value = String(preset.visits);
  renderTailEndWidget();
  document.getElementById('tail-end-modal')?.classList.remove('hidden');
  syncOverlayState(true);
  requestAnimationFrame(() => document.getElementById('btn-close-tail-modal')?.focus({ preventScroll: true }));
}

function renderFocusTimer() {
  const mins = String(Math.floor(focusTimer.remainingSec / 60)).padStart(2, '0');
  const secs = String(focusTimer.remainingSec % 60).padStart(2, '0');
  document.getElementById('focus-countdown-readout').textContent = `${mins}:${secs}`;
  const pct = focusTimer.totalSec > 0 ? ((focusTimer.totalSec - focusTimer.remainingSec) / focusTimer.totalSec) * 100 : 0;
  document.getElementById('focus-progress-fill').style.width = `${Math.min(100, Math.max(0, pct))}%`;
  document.getElementById('btn-focus-toggle').textContent = focusTimer.running ? '暂停计时' : '开始计时';
}

function stopFocusInterval() {
  if (focusTimer.intervalId) {
    clearInterval(focusTimer.intervalId);
    focusTimer.intervalId = null;
  }
  focusTimer.running = false;
  focusTimer.endAtMs = null;
}

function syncFocusTimerFromClock() {
  if (!focusTimer.running || !focusTimer.endAtMs) return;
  const rem = Math.max(0, Math.ceil((focusTimer.endAtMs - Date.now()) / 1000));
  focusTimer.remainingSec = rem;
  renderFocusTimer();
  if (rem <= 0) {
    stopFocusInterval();
    renderFocusTimer();
    playGentleChime();
    showToast('计时完成！如果已经做完了，点「做完了，去打卡留念」记录此刻吧。');
  }
}

function openFocusTimer(rawItem, minutes = 5, autoStart = false) {
  const item = getHumanDisplayItem(rawItem);
  stopFocusInterval();
  focusTimer.kind = 'item';
  focusTimer.itemId = item.id;
  focusTimer.taskId = null;
  focusTimer.totalSec = minutes * 60;
  focusTimer.remainingSec = minutes * 60;
  document.getElementById('focus-modal-title').textContent = item.title;
  document.getElementById('focus-action-text').textContent = `当下只做这一件事：${item.firstStepAction || '迈出推迟已久的第一步'}`;
  const doneBtn = document.getElementById('btn-focus-done');
  if (doneBtn) doneBtn.textContent = '做完了，去打卡留念';
  document.querySelectorAll('[data-focus-min]').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.focusMin) === minutes));
  renderFocusTimer();
  document.getElementById('focus-timer-modal').classList.remove('hidden');
  syncOverlayState(true);
  if (autoStart) toggleFocusTimerRunning();
}

function openDailyTaskFocusTimer(task, minutes = 25, autoStart = true) {
  if (!task) return;
  stopFocusInterval();
  focusTimer.kind = 'task';
  focusTimer.itemId = null;
  focusTimer.taskId = task.id;
  focusTimer.totalSec = minutes * 60;
  focusTimer.remainingSec = minutes * 60;
  document.getElementById('focus-modal-title').textContent = task.title;
  document.getElementById('focus-action-text').textContent =
    task.focusMinutes > 0 ? `已累计专注 ${task.focusMinutes} 分钟，现在继续推进这一件事。` : '先把干扰关掉，专心把这一件事往前推一格。';
  const doneBtn = document.getElementById('btn-focus-done');
  if (doneBtn) doneBtn.textContent = '做完了，记下专注并勾选';
  document.querySelectorAll('[data-focus-min]').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.focusMin) === minutes));
  renderFocusTimer();
  document.getElementById('focus-timer-modal').classList.remove('hidden');
  syncOverlayState(true);
  if (autoStart) toggleFocusTimerRunning();
}

function toggleFocusTimerRunning() {
  if (focusTimer.running) {
    syncFocusTimerFromClock();
    stopFocusInterval();
    renderFocusTimer();
    return;
  }
  if (focusTimer.remainingSec <= 0) focusTimer.remainingSec = focusTimer.totalSec;
  focusTimer.running = true;
  focusTimer.endAtMs = Date.now() + focusTimer.remainingSec * 1000;
  renderFocusTimer();
  focusTimer.intervalId = setInterval(syncFocusTimerFromClock, 500);
}

function loadImageElement(src) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCoverImage(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

async function renderDiptychCanvas() {
  const rawItem = appState?.items.find((it) => it.id === previewState.itemId);
  if (!rawItem) return null;
  const item = getHumanDisplayItem(rawItem);
  const { left, right } = getSelectedPair(rawItem);
  if (!right) return null;

  const canvas = document.getElementById('diptych-print-canvas');
  const ctx = canvas.getContext('2d');
  const isPortrait = previewState.ratio === 'portrait';
  const hidePrivate = previewState.privacyMask;
  const W = isPortrait ? 1080 : 1600;
  const H = isPortrait ? 1920 : 1000;
  canvas.width = W;
  canvas.height = H;

  const { spanDays, isApprox } = computePairSpan(left, right);
  const daysText = `${isApprox ? '约 ' : ''}${spanDays.toLocaleString('zh-CN')} 天`;
  const [pastImg, presentImg] = await Promise.all([loadImageElement(left.mediaUrl), loadImageElement(right.mediaUrl)]);

  ctx.fillStyle = '#1b1815';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#c99d4e';
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 32, W - 64, H - 64);

  ctx.fillStyle = '#c99d4e';
  ctx.font = '600 24px Consolas, monospace';
  ctx.fillText('改天 · 前后对比纪念卡', 68, 92);

  if (!previewState.hideTitle) {
    ctx.fillStyle = '#f6f2ea';
    ctx.font = '700 42px "Noto Serif SC", "Songti SC", Georgia, serif';
    drawWrappedText(ctx, item.title, 68, 154, W - 136, 56, 2);
  }

  const drawPanel = (img, x, y, w, h, fillBg, borderCol, scrimCol, stamp, captionText) => {
    ctx.fillStyle = fillBg;
    ctx.fillRect(x, y, w, h);
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      drawCoverImage(ctx, img, x, y, w, h);
      ctx.fillStyle = scrimCol;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
    }
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = '#c99d4e';
    ctx.font = '600 23px Consolas, monospace';
    ctx.fillText(stamp, x + 34, y + 50);
    if (!hidePrivate) {
      ctx.fillStyle = '#f6f2ea';
      ctx.font = '400 30px "Noto Serif SC", "Songti SC", Georgia, serif';
      drawWrappedText(ctx, captionText, x + 34, y + h - 220, w - 68, 46, 4);
    }
  };

  if (isPortrait) {
    drawPanel(pastImg, 68, 270, W - 136, 680, '#27221d', '#50463b', 'rgba(20,17,14,0.58)', left.stamp, left.text);
    drawPanel(presentImg, 68, 1080, W - 136, 680, '#162d24', '#c99d4e', 'rgba(13,29,23,0.56)', right.stamp, right.text);
    ctx.fillStyle = '#1b1815';
    ctx.fillRect(290, 970, 500, 90);
    ctx.strokeStyle = '#c99d4e';
    ctx.strokeRect(290, 970, 500, 90);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#bfb5a7';
    ctx.font = '500 20px sans-serif';
    ctx.fillText('跨 越 时 间', W / 2, 1003);
    ctx.fillStyle = '#c99d4e';
    ctx.font = '700 32px Consolas, monospace';
    ctx.fillText(daysText, W / 2, 1042);
    ctx.textAlign = 'left';
  } else {
    drawPanel(pastImg, 68, 225, 706, 640, '#27221d', '#50463b', 'rgba(20,17,14,0.62)', left.stamp, left.text);
    drawPanel(presentImg, 826, 225, 706, 640, '#162d24', '#c99d4e', 'rgba(13,29,23,0.58)', right.stamp, right.text);
    const bx = (W - 240) / 2;
    const by = 225 + 320 - 43;
    ctx.fillStyle = '#1b1815';
    ctx.fillRect(bx, by, 240, 86);
    ctx.strokeStyle = '#c99d4e';
    ctx.strokeRect(bx, by, 240, 86);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#bfb5a7';
    ctx.font = '500 18px sans-serif';
    ctx.fillText('跨 越 时 间', W / 2, by + 30);
    ctx.fillStyle = '#c99d4e';
    ctx.font = '700 28px Consolas, monospace';
    ctx.fillText(daysText, W / 2, by + 66);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#a89f94';
  ctx.font = '400 20px Consolas, monospace';
  ctx.fillText(`改天 · 清账本 · 保存于 ${appState?.serverToday || '2026-12-25'}`, 68, H - 72);
  return { canvas, filename: `改天对比-${left.date}-至-${right.date}-${previewState.ratio}.png` };
}

async function openDiptychPreview(itemId) {
  previewState.itemId = itemId;
  document.getElementById('btn-share-diptych')?.classList.toggle('hidden', !canNativeShareFiles());
  document.getElementById('diptych-preview-modal').classList.remove('hidden');
  syncOverlayState(true);
  await renderDiptychCanvas();
}

// ----------------------------------------------------------------------------
// Quick-Add Composer Helpers
// ----------------------------------------------------------------------------

function setQuickAddCategory(cat, isManual = true) {
  if (!CATEGORY_LABELS[cat]) return;
  quickAddCategory = cat;
  if (isManual) quickAddCatManual = true;
  document.querySelectorAll('[data-add-cat]').forEach((b) => {
    const selected = b.dataset.addCat === cat;
    b.classList.toggle('is-selected', selected);
    b.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });
  const tailBtn = document.getElementById('btn-open-tail-from-add');
  if (tailBtn) tailBtn.classList.toggle('hidden', cat !== 'kinship' && cat !== 'bond');
}

function updateQuickGapPill() {
  const pill = document.getElementById('quick-gap-pill');
  if (!pill) return;
  const todayStr = appState?.serverToday || new Date().toISOString().slice(0, 10);
  const parsed = resolveQuickAddDate(todayStr);
  if (!parsed.ok) {
    pill.textContent = '';
    return;
  }
  pill.textContent = parsed.elapsedDays > 0 ? `距今${parsed.isApprox ? '约 ' : ' '}${parsed.elapsedDays.toLocaleString('zh-CN')} 天` : '从今天开始';
}

function saveQuickAddDraft() {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const title = document.getElementById('quick-add-title')?.value || '';
    const quote = document.getElementById('quick-add-quote')?.value || '';
    const customDate = document.getElementById('quick-add-custom-date')?.value || '';
    if (!title.trim() && !quote.trim() && !customDate.trim() && quickAddYears === '0' && !quickAddCatManual) {
      sessionStorage.removeItem(QUICK_DRAFT_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(
      QUICK_DRAFT_STORAGE_KEY,
      JSON.stringify({ title, quote, customDate, category: quickAddCategory, catManual: quickAddCatManual, years: quickAddYears })
    );
  } catch { /* ignore */ }
}

function restoreQuickAddDraft() {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const raw = sessionStorage.getItem(QUICK_DRAFT_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const titleEl = document.getElementById('quick-add-title');
    const quoteEl = document.getElementById('quick-add-quote');
    const customEl = document.getElementById('quick-add-custom-date');
    if (titleEl && typeof parsed.title === 'string' && !titleEl.value) titleEl.value = parsed.title;
    if (quoteEl && typeof parsed.quote === 'string' && !quoteEl.value) quoteEl.value = parsed.quote;
    if (customEl && typeof parsed.customDate === 'string' && !customEl.value) customEl.value = parsed.customDate;
    if (parsed.category && CATEGORY_LABELS[parsed.category]) setQuickAddCategory(parsed.category, Boolean(parsed.catManual));
    if (parsed.years && ['0', '1', '3', '5', 'custom'].includes(String(parsed.years))) setQuickAddYears(String(parsed.years));
    if (customEl && customEl.value) {
      const prevEl = document.getElementById('quick-date-preview');
      if (prevEl) prevEl.textContent = previewOriginDateGap(customEl.value);
    }
    if (parsed.title?.trim() || parsed.quote?.trim() || parsed.customDate?.trim() || (parsed.years && parsed.years !== '0')) {
      document.getElementById('quick-add-expanded')?.classList.remove('hidden');
    }
  } catch { /* ignore */ }
}

function clearQuickAddDraft() {
  try { sessionStorage?.removeItem?.(QUICK_DRAFT_STORAGE_KEY); } catch { /* ignore */ }
}

function setQuickAddYears(val) {
  quickAddYears = String(val);
  document.querySelectorAll('[data-add-years]').forEach((b) => {
    const selected = b.dataset.addYears === quickAddYears;
    b.classList.toggle('is-selected', selected);
    b.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });
  const customRow = document.getElementById('quick-custom-date-row');
  const isCustom = quickAddYears === 'custom';
  customRow?.classList.toggle('hidden', !isCustom);
  updateQuickGapPill();
  if (isCustom) document.getElementById('quick-add-custom-date')?.focus();
}

function openQuickAddComposer() {
  navigateTo('pending', { resetScroll: true });
  document.getElementById('quick-add-card')?.classList.remove('hidden');
  document.getElementById('quick-add-expanded')?.classList.remove('hidden');
  const input = document.getElementById('quick-add-title');
  if (input) {
    input.focus();
    input.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function resolveQuickAddDate(todayStr) {
  if (quickAddYears === 'custom') {
    const raw = document.getElementById('quick-add-custom-date')?.value.trim() || '';
    return parseMachineOriginDate(raw, todayStr);
  }
  const yrs = Number(quickAddYears);
  if (yrs === 0) return parseMachineOriginDate(todayStr, todayStr);
  const yearNum = Math.max(1950, Number(todayStr.slice(0, 4)) - yrs);
  return parseMachineOriginDate(String(yearNum), todayStr);
}

// ----------------------------------------------------------------------------
// State Application & Event Wiring
// ----------------------------------------------------------------------------

async function renderStorageHealth() {
  const locEl = document.getElementById('storage-location-val');
  const usageEl = document.getElementById('storage-usage-val');
  const backupEl = document.getElementById('storage-last-backup-val');
  const persistRow = document.getElementById('storage-persist-row');
  const persistNote = document.getElementById('storage-persist-note');
  const persistBtn = document.getElementById('btn-request-persist');
  if (!locEl || !usageEl || !backupEl) return;

  if (storageMode === 'browser' && typeof window !== 'undefined' && window.GaitianLocalStore?.defaultStore) {
    try {
      const stats = await window.GaitianLocalStore.defaultStore.getStorageStats();
      locEl.textContent = `当前设备浏览器（${stats.backend}）`;
      usageEl.textContent = `${stats.noteCount || 0} 条闪念 · ${stats.taskCount || 0} 条待办 · ${stats.personalCount} 条改天 · ${stats.mediaCount} 张照片（${formatBytesHuman(stats.mediaBytes)}）`;
      backupEl.textContent = stats.lastBackupAt ? stats.lastBackupAt.slice(0, 10) : '尚未导出';
      if (persistRow) {
        if (stats.persisted === true) {
          persistRow.classList.remove('hidden');
          if (persistNote) persistNote.textContent = '已开启浏览器持久存储保护；换手机或清理浏览器前建议导出一份 .JSON 备份。';
          persistBtn?.classList.add('hidden');
        } else if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
          persistRow.classList.remove('hidden');
          if (persistNote) persistNote.textContent = '建议开启持久存储保护，降低浏览器自动清理本地数据的风险。';
          persistBtn?.classList.remove('hidden');
        } else {
          persistRow.classList.add('hidden');
        }
      }
    } catch { /* ignore stats error */ }
  } else if (appState) {
    const personalCnt = appState.items.filter((i) => !i.isSample).length;
    const noteCnt = (appState.notes || []).length;
    const taskCnt = (appState.dailyTasks || []).length;
    const photoCnt =
      appState.items.reduce(
        (sum, i) => sum + (i.originMediaUrl ? 1 : 0) + (i.presentMediaUrl ? 1 : 0) + (i.milestones || []).filter((m) => m.mediaUrl).length,
        0
      ) + (appState.notes || []).filter((n) => n.mediaUrl).length;
    locEl.textContent = '本机 SQLite 数据库';
    usageEl.textContent = `${noteCnt} 条闪念 · ${taskCnt} 条待办 · ${personalCnt} 条改天 · ${photoCnt} 张照片`;
    try {
      const last = localStorage.getItem('gaitian_last_backup_at');
      backupEl.textContent = last ? last.slice(0, 10) : '尚未记录';
    } catch {
      backupEl.textContent = '按需导出';
    }
    persistRow?.classList.add('hidden');
  }
}

function applyState(nextState) {
  appState = nextState;
  document.getElementById('server-offline-banner')?.classList.add('hidden');
  renderAlmanacHeader(appState.serverToday, appState.items);
  renderTopReminders(appState.items, appState.serverToday);
  renderTodayView();
  if (currentRoute === 'echoes') renderEchoesView();
  renderLists(appState.items);
  updateQuickGapPill();
  if (currentRoute === 'settings') renderStorageHealth();
  if (activeDetailItemId) renderDetailDrawer();
}

function bindEvents() {
  // Global live concrete check inside plan form
  document.addEventListener('input', (e) => {
    const target = e.target;
    if (target instanceof HTMLElement && target.dataset.concreteCheck === '1') {
      const tip = target.closest('.field-group')?.querySelector('.live-slogan-tip');
      if (tip) tip.textContent = checkVaguePhrasesLocally(target.value);
    }
    if (target instanceof HTMLInputElement && target.classList.contains('conf-slider-live')) {
      const group = target.closest('.field-group');
      const out = group?.querySelector('.conf-val-out');
      if (out) out.textContent = `${target.value}%`;
      const chk = group?.querySelector('.enable-conf-chk');
      if (chk instanceof HTMLInputElement) chk.checked = true;
    }
  });

  // Navigation, Brand & Preferences
  document.getElementById('btn-brand-home')?.addEventListener('click', () => navigateTo('today'));
  document.getElementById('btn-mobile-brand')?.addEventListener('click', () => navigateTo('today'));
  document.getElementById('btn-quick-new')?.addEventListener('click', () => openFlashCapture());
  document.getElementById('btn-mobile-new')?.addEventListener('click', () => openFlashCapture());
  document.getElementById('btn-toggle-wish-composer')?.addEventListener('click', () => {
    const card = document.getElementById('quick-add-card');
    if (!card) return;
    const willShow = card.classList.contains('hidden');
    card.classList.toggle('hidden', !willShow);
    if (willShow) {
      document.getElementById('quick-add-expanded')?.classList.remove('hidden');
      document.getElementById('quick-add-title')?.focus();
    }
  });

  document.querySelectorAll('.nav-item[data-route], .mobile-nav-item[data-route], .wish-subtab[data-route], #btn-mobile-settings[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.route));
  });

  document.getElementById('btn-theme-cycle')?.addEventListener('click', () => cycleTheme());
  document.getElementById('btn-mobile-theme')?.addEventListener('click', () => cycleTheme());
  document.querySelectorAll('.theme-opt-btn[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme(btn.dataset.setTheme, true));
  });
  document.getElementById('btn-sound-toggle')?.addEventListener('click', () => applySoundPref(!soundEnabled, true));
  document.getElementById('chk-pref-sound')?.addEventListener('change', (e) => applySoundPref(e.target.checked, true));

  // Hash & History Navigation + Mobile Back-Button Overlay Close
  if (typeof window !== 'undefined') {
    const syncRouteFromHash = () => {
      const h = (window.location?.hash || '').replace(/^#/, '');
      if (VALID_ROUTES.includes(h) && h !== currentRoute) navigateTo(h, { updateHash: false });
    };
    window.addEventListener('hashchange', syncRouteFromHash);
    window.addEventListener('online', () => {
      syncConnectivityUi();
      if (storageMode === 'browser') showToast('网络已恢复。');
    });
    window.addEventListener('offline', () => {
      syncConnectivityUi();
      if (storageMode === 'browser') showToast('已切换为离线模式，记录和照片仍可照常使用。');
    });
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      syncPwaInstallUi();
    });
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      syncPwaInstallUi();
      showToast('已安装到设备桌面，以后随时点图标就能打开。');
    });
    window.addEventListener('popstate', () => {
      if (suppressNextPopClose) {
        suppressNextPopClose = false;
        return;
      }
      if (hasAnyOpenOverlay()) {
        overlayHistoryPushed = false;
        closeTopmostOverlay();
        if (hasAnyOpenOverlay() && window.history?.pushState) {
          try {
            window.history.pushState({ gaitianOverlay: true }, '', window.location.href);
            overlayHistoryPushed = true;
          } catch { /* ignore */ }
        }
        return;
      }
      syncRouteFromHash();
    });
  }

  // Keep Focus Timer accurate & check for PWA updates calmly after returning to foreground
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && focusTimer.running) syncFocusTimerFromClock();
    if (!document.hidden && swRegistration && Date.now() - lastSwUpdateCheckAt > 5 * 60 * 1000) {
      lastSwUpdateCheckAt = Date.now();
      swRegistration.update?.().catch(() => {});
    }
  });

  // Safe PWA update refresh controls (never forces reload while user is editing)
  document.getElementById('btn-pwa-reload-update')?.addEventListener('click', () => {
    if (swRegistration?.waiting) {
      swReloadPending = true;
      swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location?.reload?.();
    }
  });
  document.getElementById('btn-pwa-dismiss-update')?.addEventListener('click', () => {
    swUpdateBannerDismissed = true;
    document.getElementById('pwa-update-banner')?.classList.add('hidden');
  });
  document.getElementById('btn-check-sw-update')?.addEventListener('click', async () => {
    if (!swRegistration) {
      showToast('当前环境未启用离线更新检查，直接刷新页面即可。');
      return;
    }
    try {
      lastSwUpdateCheckAt = Date.now();
      await swRegistration.update();
      if (swRegistration.waiting) {
        swUpdateBannerDismissed = false;
        showPwaUpdateBanner();
        showToast('发现新版本已下载，点上方「立即刷新」即可启用。');
      } else if (swRegistration.installing) {
        showToast('发现新版本，正在后台下载，完成后会提示刷新…');
      } else {
        showToast('当前已经是最新版本。');
      }
      syncPwaVersionUi();
    } catch {
      showToast('当前离线或网络受限，暂无法检查更新。');
    }
  });

  // Global Photo Compression Toggle & Clear Photo handlers
  document.addEventListener('change', (e) => {
    const chk = e.target;
    if (chk instanceof HTMLInputElement && chk.dataset.toggleCompress) {
      const kind = chk.dataset.toggleCompress;
      if (kind === 'quick' && quickAddPhotoState) {
        quickAddPhotoState.useCompressed = chk.checked;
        renderPhotoPreviewBar(document.getElementById('quick-photo-preview'), quickAddPhotoState, 'quick');
      } else if (kind === 'flash' && flashPhotoState) {
        flashPhotoState.useCompressed = chk.checked;
        renderPhotoPreviewBar(document.getElementById('flash-photo-preview'), flashPhotoState, 'flash');
      } else if (kind === 'wb' && workbenchPhotoState) {
        workbenchPhotoState.useCompressed = chk.checked;
        renderPhotoPreviewBar(document.getElementById('wb-photo-preview'), workbenchPhotoState, 'wb');
      }
    }
  });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-clear-photo]');
    if (!btn) return;
    const kind = btn.dataset.clearPhoto;
    if (kind === 'quick') {
      resetQuickAddPhotoState();
      const inp = document.getElementById('quick-add-photo');
      if (inp) inp.value = '';
      renderPhotoPreviewBar(document.getElementById('quick-photo-preview'), null, 'quick');
    } else if (kind === 'flash') {
      resetFlashPhotoState();
      const inp = document.getElementById('flash-note-photo');
      if (inp) inp.value = '';
      renderPhotoPreviewBar(document.getElementById('flash-photo-preview'), null, 'flash');
    } else if (kind === 'wb') {
      resetWorkbenchPhotoState(activeWorkbench ? `${activeWorkbench.itemId}:${activeWorkbench.mode}` : '');
      document.querySelectorAll('#detail-drawer-body .wb-photo-input').forEach((el) => { el.value = ''; });
      renderPhotoPreviewBar(document.getElementById('wb-photo-preview'), null, 'wb');
    }
  });

  // Global Keyboard Shortcuts (Esc / Lightbox Tab Trap / N / /)
  document.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      closeTopmostOverlay();
      return;
    }

    if (e.key === 'Tab' && getTopmostOverlayId() === 'photo-lightbox-modal') {
      e.preventDefault();
      document.getElementById('btn-close-lightbox')?.focus?.({ preventScroll: true });
      return;
    }

    if (hasAnyOpenOverlay()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;

    if (e.key === '/') {
      e.preventDefault();
      if (currentRoute === 'today' || currentRoute === 'settings') navigateTo('echoes');
      const targetSearchId =
        currentRoute === 'history'
          ? 'history-search-input'
          : currentRoute === 'pending'
            ? 'pending-search-input'
            : 'echoes-search-input';
      requestAnimationFrame(() => {
        const el = document.getElementById(targetSearchId);
        if (el) { el.focus(); el.select(); }
      });
    } else if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      requestAnimationFrame(() => (currentRoute === 'pending' ? openQuickAddComposer() : openFlashCapture()));
    }
  });

  // --------------------------------------------------------------------------
  // A + B Daily Workbench Events (今天 & 回声)
  // --------------------------------------------------------------------------
  async function promoteWishToToday(itemId) {
    const raw = appState?.items?.find((it) => it.id === itemId);
    if (!raw) return;
    const item = getHumanDisplayItem(raw);
    const today = appState.serverToday || new Date().toISOString().slice(0, 10);
    const openPrioCount = (appState.dailyTasks || []).filter(
      (t) => !t.completedAt && t.isPriority && t.scheduledDate === today
    ).length;
    const stepTitle = (item.firstStepAction || item.title).slice(0, 180);
    try {
      const nextState = await apiRequest('/api/tasks', {
        method: 'POST',
        body: {
          title: stepTitle,
          scheduledDate: today,
          isPriority: openPrioCount < 3,
          sourceItemId: item.id,
        },
      });
      document.getElementById('wish-picker-panel')?.classList.add('hidden');
      applyState(nextState);
      showToast(openPrioCount < 3 ? '已放进「今日 3 件事」，去推进一小步吧！' : '已放进「今日顺手小事」，随时可勾掉！');
    } catch (err) {
      showToast(err.message, true);
    }
  }

  document.getElementById('btn-rollover-today')?.addEventListener('click', async () => {
    try {
      const nextState = await apiRequest('/api/tasks/rollover', { method: 'POST', body: { action: 'today' } });
      applyState(nextState);
      showToast('已顺延到今天，慢慢来就好。');
    } catch (err) {
      showToast(err.message, true);
    }
  });
  document.getElementById('btn-rollover-inbox')?.addEventListener('click', async () => {
    try {
      const nextState = await apiRequest('/api/tasks/rollover', { method: 'POST', body: { action: 'inbox' } });
      applyState(nextState);
      showToast('已先收进「收件箱」，不占用今天的注意力。');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById('btn-toggle-wish-picker')?.addEventListener('click', () => {
    const panel = document.getElementById('wish-picker-panel');
    if (!panel) return;
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) renderTodayView();
  });

  document.getElementById('form-today-priority')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const inp = document.getElementById('input-today-priority');
    const title = inp?.value.trim() || '';
    if (!title) return;
    await withSubmitLock(form, async () => {
      const today = appState?.serverToday || new Date().toISOString().slice(0, 10);
      const openPrioCount = (appState?.dailyTasks || []).filter(
        (t) => !t.completedAt && t.isPriority && t.scheduledDate === today
      ).length;
      try {
        const nextState = await apiRequest('/api/tasks', {
          method: 'POST',
          body: { title, scheduledDate: today, isPriority: openPrioCount < 3 },
        });
        if (inp) inp.value = '';
        applyState(nextState);
        if (openPrioCount >= 3) showToast('今日 3 件重点已满，已顺手放到下方「顺手小事」。');
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  document.getElementById('form-today-errand')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const inp = document.getElementById('input-today-errand');
    const title = inp?.value.trim() || '';
    if (!title) return;
    await withSubmitLock(form, async () => {
      const today = appState?.serverToday || new Date().toISOString().slice(0, 10);
      try {
        const nextState = await apiRequest('/api/tasks', {
          method: 'POST',
          body: { title, scheduledDate: todayTaskBucket === 'inbox' ? null : today, isPriority: false },
        });
        if (inp) inp.value = '';
        applyState(nextState);
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  document.querySelectorAll('[data-task-bucket]').forEach((btn) => {
    btn.addEventListener('click', () => {
      todayTaskBucket = btn.dataset.taskBucket || 'today';
      renderTodayView();
    });
  });

  // 1-Second Flash Note Composer (supports #tags, Ctrl+Enter submit, Ctrl+V image paste, + Save as Task!)
  const flashInput = document.getElementById('flash-note-input');
  const flashForm = document.getElementById('form-flash-note');
  const flashPhotoInput = document.getElementById('flash-note-photo');

  function attachFlashImageFile(file) {
    if (!file) return;
    const seq = ++flashPhotoSeq;
    flashPhotoState = null;
    const job = prepareImageSelection(file)
      .then((prepared) => {
        if (seq !== flashPhotoSeq) return null;
        flashPhotoState = prepared;
        renderPhotoPreviewBar(document.getElementById('flash-photo-preview'), flashPhotoState, 'flash');
        return prepared;
      })
      .catch((err) => {
        if (seq !== flashPhotoSeq) return null;
        flashPhotoState = null;
        if (flashPhotoInput) flashPhotoInput.value = '';
        renderPhotoPreviewBar(document.getElementById('flash-photo-preview'), null, 'flash');
        showToast(err.message, true);
        throw err;
      })
      .finally(() => {
        if (seq === flashPhotoSeq) flashPhotoPending = null;
      });
    flashPhotoPending = job;
    job.catch(() => {});
  }

  document.getElementById('btn-pick-flash-photo')?.addEventListener('click', () => flashPhotoInput?.click());
  flashPhotoInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) {
      resetFlashPhotoState();
      renderPhotoPreviewBar(document.getElementById('flash-photo-preview'), null, 'flash');
      return;
    }
    attachFlashImageFile(file);
  });

  flashInput?.addEventListener('input', () => saveFlashDraft());
  flashInput?.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      flashForm?.requestSubmit?.();
    }
  });
  flashInput?.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const entry of items) {
      if (entry.type && entry.type.startsWith('image/')) {
        const file = entry.getAsFile?.();
        if (file) {
          e.preventDefault();
          attachFlashImageFile(file);
          showToast('已粘贴图片，正在准备预览…');
          break;
        }
      }
    }
  });

  document.getElementById('flash-quick-tags')?.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-insert-tag]');
    if (!btn || !flashInput) return;
    const tag = btn.dataset.insertTag;
    const cur = flashInput.value;
    const needsSpace = cur.length > 0 && !/\s$/.test(cur);
    flashInput.value = `${cur}${needsSpace ? ' ' : ''}#${tag} `;
    flashInput.focus();
    saveFlashDraft();
  });

  document.getElementById('btn-flash-as-task')?.addEventListener('click', async () => {
    const rawText = flashInput?.value.trim() || '';
    if (!rawText) {
      flashInput?.focus();
      showToast('先写一句待办内容吧。', true);
      return;
    }
    const firstLine = rawText
      .split(/\r?\n/)[0]
      .replace(/^(?:\[\s*\]|-\s*|•\s*|待办[:：]\s*)/, '')
      .trim()
      .slice(0, 180);
    if (!firstLine) return;
    const today = appState?.serverToday || new Date().toISOString().slice(0, 10);
    const openPrioCount = (appState?.dailyTasks || []).filter(
      (t) => !t.completedAt && t.isPriority && t.scheduledDate === today
    ).length;
    try {
      const nextState = await apiRequest('/api/tasks', {
        method: 'POST',
        body: { title: firstLine, scheduledDate: today, isPriority: openPrioCount < 3 },
      });
      if (flashInput) flashInput.value = '';
      clearFlashDraft();
      applyState(nextState);
      showToast(openPrioCount < 3 ? '已加入「今日 3 件事」。' : '已加入「今日顺手小事」。');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  flashForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await withSubmitLock(flashForm, async () => {
      while (flashPhotoPending) {
        try { await flashPhotoPending; } catch { /* handled in catch */ }
      }
      const content = flashInput?.value.trim() || '';
      const photoFile = flashPhotoInput?.files?.[0] || null;
      const mediaDataUrl = flashPhotoState ? getSelectedImageDataUrl(flashPhotoState) : await readFileAsDataUrl(photoFile);
      if (!content && !mediaDataUrl) {
        flashInput?.focus();
        showToast('写一句话或附一张图片再存下吧。', true);
        return;
      }
      try {
        const nextState = await apiRequest('/api/notes', {
          method: 'POST',
          body: { content, ...(mediaDataUrl ? { mediaDataUrl } : {}) },
        });
        if (flashInput) flashInput.value = '';
        if (flashPhotoInput) flashPhotoInput.value = '';
        resetFlashPhotoState();
        renderPhotoPreviewBar(document.getElementById('flash-photo-preview'), null, 'flash');
        clearFlashDraft();
        applyState(nextState);
        showToast('已记入今日回声。');
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  // Shared Daily Task & Flash Note Delegation across Today + Echoes
  async function handleDailyAndEchoClick(e) {
    const promoteBtn = e.target.closest?.('[data-promote-wish]');
    if (promoteBtn) {
      e.stopPropagation();
      await promoteWishToToday(promoteBtn.dataset.promoteWish);
      return;
    }

    const toggleTaskBtn = e.target.closest?.('[data-task-toggle]');
    if (toggleTaskBtn) {
      const id = toggleTaskBtn.dataset.taskToggle;
      const task = (appState?.dailyTasks || []).find((t) => t.id === id);
      if (!task) return;
      const nextDone = !task.completedAt;
      try {
        const nextState = await apiRequest(`/api/tasks/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: { completed: nextDone },
        });
        applyState(nextState);
        if (nextDone) {
          playStampSound();
          showToast('太棒了，又完成了一件事！');
        }
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const focusTaskBtn = e.target.closest?.('[data-task-focus]');
    if (focusTaskBtn) {
      const task = (appState?.dailyTasks || []).find((t) => t.id === focusTaskBtn.dataset.taskFocus);
      if (task) openDailyTaskFocusTimer(task, 25, true);
      return;
    }

    const pinPrioBtn = e.target.closest?.('[data-task-pin-prio]');
    if (pinPrioBtn) {
      try {
        const nextState = await apiRequest(`/api/tasks/${encodeURIComponent(pinPrioBtn.dataset.taskPinPrio)}`, {
          method: 'PATCH',
          body: { isPriority: true },
        });
        applyState(nextState);
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const unpinPrioBtn = e.target.closest?.('[data-task-unpin-prio]');
    if (unpinPrioBtn) {
      try {
        const nextState = await apiRequest(`/api/tasks/${encodeURIComponent(unpinPrioBtn.dataset.taskUnpinPrio)}`, {
          method: 'PATCH',
          body: { isPriority: false },
        });
        applyState(nextState);
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const toTodayBtn = e.target.closest?.('[data-task-to-today]');
    if (toTodayBtn) {
      const today = appState?.serverToday || new Date().toISOString().slice(0, 10);
      try {
        const nextState = await apiRequest(`/api/tasks/${encodeURIComponent(toTodayBtn.dataset.taskToToday)}`, {
          method: 'PATCH',
          body: { scheduledDate: today },
        });
        todayTaskBucket = 'today';
        applyState(nextState);
        showToast('已移到今天。');
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const tomorrowBtn = e.target.closest?.('[data-task-tomorrow]');
    if (tomorrowBtn) {
      const today = appState?.serverToday || new Date().toISOString().slice(0, 10);
      try {
        const nextState = await apiRequest(`/api/tasks/${encodeURIComponent(tomorrowBtn.dataset.taskTomorrow)}`, {
          method: 'PATCH',
          body: { scheduledDate: addDaysToYmd(today, 1), isPriority: false },
        });
        applyState(nextState);
        showToast('已温和顺延到明天。');
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const delTaskBtn = e.target.closest?.('[data-task-del]');
    if (delTaskBtn) {
      try {
        const nextState = await apiRequest(`/api/tasks/${encodeURIComponent(delTaskBtn.dataset.taskDel)}`, { method: 'DELETE' });
        applyState(nextState);
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const editTaskEl = e.target.closest?.('[data-task-edit]');
    if (editTaskEl) {
      editingTaskId = editTaskEl.dataset.taskEdit;
      renderTodayView();
      requestAnimationFrame(() => document.querySelector('.form-edit-task input[name="title"]')?.focus());
      return;
    }
    if (e.target.closest?.('.btn-cancel-task-edit')) {
      editingTaskId = null;
      renderTodayView();
      return;
    }

    const openWishBtn = e.target.closest?.('[data-open-linked-wish]');
    if (openWishBtn) {
      openItemDetail(openWishBtn.dataset.openLinkedWish);
      return;
    }
    const settleWishBtn = e.target.closest?.('[data-settle-linked-wish]');
    if (settleWishBtn) {
      openItemDetail(settleWishBtn.dataset.settleLinkedWish, 'complete');
      return;
    }
    const reflectBtn = e.target.closest?.('[data-reflect-task]');
    if (reflectBtn) {
      openFlashCapture(`#复盘 刚完成了「${reflectBtn.dataset.reflectTask}」：`);
      return;
    }

    const jumpTagBtn = e.target.closest?.('[data-jump-tag]');
    if (jumpTagBtn) {
      echoTagFilter = jumpTagBtn.dataset.jumpTag;
      echoFilter = 'all';
      navigateTo('echoes', { resetScroll: true });
      renderEchoesView();
      return;
    }

    const zoomBtn = e.target.closest?.('[data-zoom-src]');
    if (zoomBtn) {
      openPhotoLightbox(zoomBtn.dataset.zoomSrc, zoomBtn.dataset.zoomCap || '照片原图');
      return;
    }

    const noteToTaskBtn = e.target.closest?.('[data-note-to-task]');
    if (noteToTaskBtn) {
      const note = (appState?.notes || []).find((n) => n.id === noteToTaskBtn.dataset.noteToTask);
      if (!note) return;
      const cleanLine = String(note.content || '')
        .split(/\r?\n/)[0]
        .replace(/(?:^|\s)#[^\s#]+/g, '')
        .trim()
        .slice(0, 180);
      if (!cleanLine) {
        showToast('这条纯图闪念没有可转为待办的文字。', true);
        return;
      }
      const today = appState?.serverToday || new Date().toISOString().slice(0, 10);
      const openPrioCount = (appState?.dailyTasks || []).filter(
        (t) => !t.completedAt && t.isPriority && t.scheduledDate === today
      ).length;
      try {
        const nextState = await apiRequest('/api/tasks', {
          method: 'POST',
          body: { title: cleanLine, scheduledDate: today, isPriority: openPrioCount < 3, sourceNoteId: note.id },
        });
        applyState(nextState);
        showToast(openPrioCount < 3 ? '已从闪念提到「今日 3 件事」。' : '已从闪念提到「今日顺手小事」。');
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const pinNoteBtn = e.target.closest?.('[data-note-pin]');
    if (pinNoteBtn) {
      const note = (appState?.notes || []).find((n) => n.id === pinNoteBtn.dataset.notePin);
      if (!note) return;
      try {
        const nextState = await apiRequest(`/api/notes/${encodeURIComponent(note.id)}`, {
          method: 'PATCH',
          body: { pinned: !note.pinned },
        });
        applyState(nextState);
        showToast(note.pinned ? '已取消置顶。' : '已置顶这条闪念。');
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    const editNoteBtn = e.target.closest?.('[data-note-edit]');
    if (editNoteBtn) {
      editingNoteId = editNoteBtn.dataset.noteEdit;
      renderTodayView();
      if (currentRoute === 'echoes') renderEchoesView();
      requestAnimationFrame(() => document.querySelector('.form-edit-note textarea')?.focus());
      return;
    }
    if (e.target.closest?.('.btn-cancel-note-edit')) {
      editingNoteId = null;
      renderTodayView();
      if (currentRoute === 'echoes') renderEchoesView();
      return;
    }

    const delNoteBtn = e.target.closest?.('[data-note-del]');
    if (delNoteBtn) {
      if (!requireSecondClick(delNoteBtn, '再点确认删')) return;
      try {
        const nextState = await apiRequest(`/api/notes/${encodeURIComponent(delNoteBtn.dataset.noteDel)}`, { method: 'DELETE' });
        applyState(nextState);
        showToast('已删除这条闪念。');
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    if (e.target.closest?.('#btn-reset-echo-filters')) {
      echoSearch = '';
      echoTagFilter = null;
      echoDayFilter = null;
      echoFilter = 'all';
      const inp = document.getElementById('echoes-search-input');
      if (inp) inp.value = '';
      document.querySelectorAll('[data-echo-filter]').forEach((b) => {
        const active = b.dataset.echoFilter === 'all';
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      renderEchoesView();
      return;
    }
    if (e.target.closest?.('#btn-echo-go-today')) {
      openFlashCapture();
    }
  }

  async function handleDailyAndEchoSubmit(e) {
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.classList.contains('form-edit-task')) {
      e.preventDefault();
      const id = form.dataset.editTaskId;
      const nextTitle = form.elements.namedItem('title')?.value.trim() || '';
      if (!nextTitle) return;
      try {
        const nextState = await apiRequest(`/api/tasks/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: { title: nextTitle },
        });
        editingTaskId = null;
        applyState(nextState);
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }
    if (form.classList.contains('form-edit-note')) {
      e.preventDefault();
      const id = form.dataset.editNoteId;
      const nextContent = form.elements.namedItem('content')?.value.trim() || '';
      try {
        const nextState = await apiRequest(`/api/notes/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: { content: nextContent },
        });
        editingNoteId = null;
        applyState(nextState);
        showToast('闪念已更新。');
      } catch (err) {
        showToast(err.message, true);
      }
    }
  }

  document.getElementById('view-today')?.addEventListener('click', handleDailyAndEchoClick);
  document.getElementById('view-today')?.addEventListener('submit', handleDailyAndEchoSubmit);
  document.getElementById('view-echoes')?.addEventListener('click', handleDailyAndEchoClick);
  document.getElementById('view-echoes')?.addEventListener('submit', handleDailyAndEchoSubmit);

  document.getElementById('btn-shuffle-past-echo')?.addEventListener('click', () => {
    pastEchoIndex++;
    renderTodayView();
  });

  // Echoes View Filters, Search, Tag Cloud, 28-Day Rhythm, Random Serendipity
  const pickRandomEcho = () => {
    const notes = appState?.notes || [];
    if (notes.length === 0) {
      showToast('还没有历史闪念，先在「今天」随手记一条吧。');
      return;
    }
    const candidates = notes.length > 1 ? notes.filter((n) => n.id !== randomEchoNoteId) : notes;
    randomEchoNoteId = candidates[Math.floor(Math.random() * candidates.length)].id;
    renderEchoesView();
  };
  document.getElementById('btn-echoes-random')?.addEventListener('click', pickRandomEcho);
  document.getElementById('echoes-random-box')?.addEventListener('click', (e) => {
    if (e.target.closest?.('#btn-echoes-random-next')) pickRandomEcho();
    else if (e.target.closest?.('#btn-echoes-random-close')) {
      randomEchoNoteId = null;
      renderEchoesView();
    }
  });
  document.getElementById('echoes-search-input')?.addEventListener('input', (e) => {
    echoSearch = e.target.value;
    renderEchoesView();
  });
  document.querySelectorAll('[data-echo-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      echoFilter = btn.dataset.echoFilter;
      document.querySelectorAll('[data-echo-filter]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      renderEchoesView();
    });
  });
  document.getElementById('echoes-tag-bar')?.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-echo-tag]');
    if (!btn) return;
    echoTagFilter = btn.dataset.echoTag || null;
    renderEchoesView();
  });
  document.getElementById('echoes-rhythm-grid')?.addEventListener('click', (e) => {
    const cell = e.target.closest?.('[data-echo-day]');
    if (!cell) return;
    const day = cell.dataset.echoDay;
    echoDayFilter = echoDayFilter === day ? null : day;
    renderEchoesView();
  });
  document.getElementById('btn-clear-echo-day')?.addEventListener('click', () => {
    echoDayFilter = null;
    renderEchoesView();
  });

  // Quick-Add Composer Interactions
  const quickTitleInput = document.getElementById('quick-add-title');
  quickTitleInput?.addEventListener('focus', () => {
    document.getElementById('quick-add-expanded')?.classList.remove('hidden');
    updateQuickGapPill();
  });
  quickTitleInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) e.preventDefault();
  });
  document.getElementById('btn-pick-quick-photo')?.addEventListener('click', () => {
    document.getElementById('quick-add-photo')?.click();
  });
  document.getElementById('btn-trigger-restore')?.addEventListener('click', () => {
    document.getElementById('input-restore-backup')?.click();
  });
  document.getElementById('quick-add-photo')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) {
      resetQuickAddPhotoState();
      renderPhotoPreviewBar(document.getElementById('quick-photo-preview'), null, 'quick');
      return;
    }
    const seq = ++quickAddPhotoSeq;
    quickAddPhotoState = null;
    const job = prepareImageSelection(file)
      .then((prepared) => {
        if (seq !== quickAddPhotoSeq) return null;
        quickAddPhotoState = prepared;
        renderPhotoPreviewBar(document.getElementById('quick-photo-preview'), quickAddPhotoState, 'quick');
        return prepared;
      })
      .catch((err) => {
        if (seq !== quickAddPhotoSeq) return null;
        quickAddPhotoState = null;
        e.target.value = '';
        renderPhotoPreviewBar(document.getElementById('quick-photo-preview'), null, 'quick');
        showToast(err.message, true);
        throw err;
      })
      .finally(() => {
        if (seq === quickAddPhotoSeq) quickAddPhotoPending = null;
      });
    quickAddPhotoPending = job;
    job.catch(() => {});
  });
  quickTitleInput?.addEventListener('input', () => {
    if (!quickAddCatManual && quickTitleInput.value.trim().length >= 2) {
      setQuickAddCategory(guessCategoryFromText(quickTitleInput.value), false);
    }
    saveQuickAddDraft();
  });
  document.getElementById('quick-add-quote')?.addEventListener('input', () => saveQuickAddDraft());

  document.getElementById('btn-collapse-quick-add')?.addEventListener('click', () => {
    document.getElementById('quick-add-card')?.classList.add('hidden');
  });

  // Fill-in-the-blank Inspiration Chips (selects [bracketed] text for 1-second real personalization!)
  document.querySelectorAll('[data-tpl-text]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tpl = btn.dataset.tplText || '';
      const cat = btn.dataset.tplCat || 'self';
      setQuickAddCategory(cat, true);
      if (quickTitleInput) {
        quickTitleInput.value = tpl;
        quickTitleInput.focus();
        const openIdx = tpl.indexOf('[');
        const closeIdx = tpl.indexOf(']');
        if (openIdx >= 0 && closeIdx > openIdx) {
          quickTitleInput.setSelectionRange(openIdx, closeIdx + 1);
        }
      }
      saveQuickAddDraft();
    });
  });

  document.querySelectorAll('[data-add-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setQuickAddCategory(btn.dataset.addCat, true);
      saveQuickAddDraft();
    });
  });

  document.querySelectorAll('[data-add-years]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setQuickAddYears(btn.dataset.addYears);
      saveQuickAddDraft();
    });
  });

  document.getElementById('quick-add-custom-date')?.addEventListener('input', (e) => {
    document.getElementById('quick-date-preview').textContent = previewOriginDateGap(e.target.value);
    updateQuickGapPill();
    saveQuickAddDraft();
  });

  document.getElementById('btn-open-tail-from-add')?.addEventListener('click', () => {
    openTailEndModal(quickAddCategory === 'bond' ? 'friend' : 'parents');
  });

  document.getElementById('form-quick-add')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const errEl = document.getElementById('quick-add-error');
    errEl?.classList.add('hidden');
    const title = quickTitleInput?.value.trim() || '';
    if (!title) {
      document.getElementById('quick-add-expanded')?.classList.remove('hidden');
      quickTitleInput?.focus();
      errEl.textContent = '先写一件你一直说着「改天」的具体事吧。';
      errEl.classList.remove('hidden');
      return;
    }
    if (/\[[^\]]+\]/.test(title)) {
      errEl.textContent = '把方括号里的提示词换成你真实的人名或事情再保存吧。';
      errEl.classList.remove('hidden');
      const openIdx = title.indexOf('[');
      const closeIdx = title.indexOf(']');
      quickTitleInput?.focus();
      if (openIdx >= 0 && closeIdx > openIdx) quickTitleInput?.setSelectionRange(openIdx, closeIdx + 1);
      return;
    }
    const todayStr = appState?.serverToday || new Date().toISOString().slice(0, 10);
    const parsed = resolveQuickAddDate(todayStr);
    if (!parsed.ok) {
      document.getElementById('quick-add-expanded')?.classList.remove('hidden');
      errEl.textContent = parsed.reason;
      errEl.classList.remove('hidden');
      return;
    }
    const quoteRaw = document.getElementById('quick-add-quote')?.value.trim() || '';
    await withSubmitLock(form, async () => {
      try {
        while (quickAddPhotoPending) {
          const pending = quickAddPhotoPending;
          await pending;
        }
        const originMediaDataUrl = getSelectedImageDataUrl(quickAddPhotoState);
        const prevIds = new Set((appState?.items || []).map((it) => it.id));
        const nextState = await apiRequest('/api/items', {
          method: 'POST',
          body: {
            title,
            category: quickAddCategory,
            originDate: parsed.dateStr,
            originQuote: quoteRaw || title,
            ...(originMediaDataUrl ? { originMediaDataUrl } : {}),
          },
        });
        form.reset();
        clearQuickAddDraft();
        quickAddCatManual = false;
        resetQuickAddPhotoState();
        renderPhotoPreviewBar(document.getElementById('quick-photo-preview'), null, 'quick');
        setQuickAddYears('0');
        document.getElementById('quick-date-preview').textContent = '';
        document.getElementById('quick-add-expanded')?.classList.add('hidden');
        // Clear any conflicting search/filter so the newly saved item is immediately visible and highlighted!
        pendingSearch = '';
        const pendingSearchEl = document.getElementById('pending-search-input');
        if (pendingSearchEl) pendingSearchEl.value = '';
        pendingFilter = 'active';
        pendingCategory = 'all';
        document.querySelectorAll('[data-pending-filter]').forEach((b) => {
          const active = b.dataset.pendingFilter === 'active';
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        document.querySelectorAll('[data-pending-cat]').forEach((b) => {
          const active = b.dataset.pendingCat === 'all';
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        applyState(nextState);
        const created = nextState.items.find((it) => !prevIds.has(it.id)) || nextState.items[nextState.items.length - 1];
        if (created) {
          requestAnimationFrame(() => {
            const cardEl = document.getElementById(`item-card-${created.id}`);
            if (cardEl) {
              cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              cardEl.classList.add('is-just-added');
              setTimeout(() => cardEl.classList.remove('is-just-added'), 1600);
            }
          });
        }
        showToast(
          created && created.elapsedDays > 0
            ? `已记下！这件事距今已过 ${formatDaysHuman(created.elapsedDays, created.isApproximateElapsed)}。`
            : '已记进待结清清单！随时点开定个具体日子去做。'
        );
      } catch (err) {
        document.getElementById('quick-add-expanded')?.classList.remove('hidden');
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      }
    });
  });

  // Desktop Local Server Reconnect Button
  document.getElementById('btn-retry-connect')?.addEventListener('click', () => connectServerState());

  // Clear starter samples
  document.getElementById('btn-clear-samples')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!requireSecondClick(btn, '再点一次确认清空示范')) return;
    try {
      const nextState = await apiRequest('/api/samples', { method: 'DELETE' });
      closeItemDetail();
      applyState(nextState);
      showToast('示范记录已清空，现在清单里全是你自己的事。');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Due reminder jump (hidden unless legacy due item exists)
  document.getElementById('due-reminder-banner')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-jump-due');
    if (btn) openItemDetail(btn.dataset.id, btn.dataset.mode || 'complete');
  });

  // Pending & History Filters / Search / Sort
  document.getElementById('pending-search-input')?.addEventListener('input', (e) => {
    pendingSearch = e.target.value;
    if (appState) renderLists(appState.items);
  });
  document.getElementById('pending-sort-select')?.addEventListener('change', (e) => {
    pendingSort = e.target.value;
    if (appState) renderLists(appState.items);
  });
  document.querySelectorAll('[data-pending-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pendingFilter = btn.dataset.pendingFilter;
      document.querySelectorAll('[data-pending-filter]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (appState) renderLists(appState.items);
    });
  });
  document.querySelectorAll('[data-pending-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pendingCategory = btn.dataset.pendingCat || 'all';
      document.querySelectorAll('[data-pending-cat]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (appState) renderLists(appState.items);
    });
  });

  document.getElementById('btn-open-summary-receipt')?.addEventListener('click', () => openSummaryReceiptModal());

  document.getElementById('history-search-input')?.addEventListener('input', (e) => {
    historySearch = e.target.value;
    if (appState) renderLists(appState.items);
  });
  document.querySelectorAll('[data-history-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      historyFilter = btn.dataset.historyFilter;
      document.querySelectorAll('[data-history-filter]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (appState) renderLists(appState.items);
    });
  });

  // Master Lists Delegation (Pending + History; native <button> handles Enter/Space automatically)
  const wireListEvents = (listEl) => {
    if (!listEl) return;
    listEl.addEventListener('click', async (e) => {
      const promoteBtn = e.target.closest('.btn-promote-today');
      if (promoteBtn) {
        e.stopPropagation();
        await promoteWishToToday(promoteBtn.dataset.promoteWish);
        return;
      }
      const receiptBtn = e.target.closest('.btn-open-receipt');
      if (receiptBtn) {
        e.stopPropagation();
        const item = appState?.items.find((it) => it.id === receiptBtn.dataset.id);
        if (item) openReceiptModal(item);
        return;
      }
      const card = e.target.closest('[data-open-detail]');
      if (card) openItemDetail(card.dataset.openDetail);
    });
  };
  wireListEvents(document.getElementById('pending-list'));
  wireListEvents(document.getElementById('history-list'));

  // Detail Slide-Over Controls & Delegated Workbench Handlers
  const detailBackdrop = document.getElementById('detail-drawer-backdrop');
  const detailBody = document.getElementById('detail-drawer-body');
  document.getElementById('btn-close-detail')?.addEventListener('click', () => closeItemDetail());
  detailBackdrop?.addEventListener('click', (e) => {
    if (e.target === detailBackdrop) closeItemDetail();
  });

  detailBody?.addEventListener('input', (e) => {
    if (e.target.classList.contains('diptych-curtain-range')) {
      applyDiptychSplit(e.target.closest('.diptych-frame'), Number(e.target.value));
    }
  });

  // Interactive Direct-Drag Before/After Diptych Scrubbing (Mouse + Touch)
  let activeDiptychDrag = null;
  detailBody?.addEventListener('pointerdown', (e) => {
    const stage = e.target.closest?.('.diptych-stage.is-draggable');
    if (!stage) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const frame = stage.closest('.diptych-frame');
    if (!frame) return;
    const onHandle = Boolean(e.target.closest?.('.diptych-divider-handle'));
    const immediate = onHandle || e.pointerType === 'mouse';
    activeDiptychDrag = {
      pointerId: e.pointerId,
      stage,
      frame,
      startX: e.clientX,
      startY: e.clientY,
      scrubbing: immediate,
    };
    if (immediate) {
      try { stage.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const rect = stage.getBoundingClientRect();
      if (rect.width > 0) applyDiptychSplit(frame, ((e.clientX - rect.left) / rect.width) * 100);
    }
  });
  detailBody?.addEventListener('pointermove', (e) => {
    if (!activeDiptychDrag || activeDiptychDrag.pointerId !== e.pointerId) return;
    if (!activeDiptychDrag.scrubbing) {
      const dx = Math.abs(e.clientX - activeDiptychDrag.startX);
      const dy = Math.abs(e.clientY - activeDiptychDrag.startY);
      if (dy > 8 && dy > dx) {
        activeDiptychDrag = null;
        return;
      }
      if (dx > 6) {
        activeDiptychDrag.scrubbing = true;
        try { activeDiptychDrag.stage.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      } else {
        return;
      }
    }
    const rect = activeDiptychDrag.stage.getBoundingClientRect();
    if (rect.width > 0) applyDiptychSplit(activeDiptychDrag.frame, ((e.clientX - rect.left) / rect.width) * 100);
  });
  const endDiptychDrag = (e) => {
    if (!activeDiptychDrag || activeDiptychDrag.pointerId !== e.pointerId) return;
    try { activeDiptychDrag.stage.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    activeDiptychDrag = null;
  };
  detailBody?.addEventListener('pointerup', endDiptychDrag);
  detailBody?.addEventListener('pointercancel', endDiptychDrag);

  detailBody?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const thumb = e.target.closest?.('.milestone-thumb');
    if (thumb) {
      e.preventDefault();
      openPhotoLightbox(thumb.currentSrc || thumb.getAttribute('src'), thumb.dataset.lightboxCaption || '后续回忆照片');
    }
  });

  detailBody?.addEventListener('change', (e) => {
    if (e.target.classList.contains('wb-photo-input')) {
      const file = e.target.files?.[0];
      const ctxKey = activeWorkbench ? `${activeWorkbench.itemId}:${activeWorkbench.mode}` : '';
      if (!file) {
        resetWorkbenchPhotoState(ctxKey);
        renderPhotoPreviewBar(document.getElementById('wb-photo-preview'), null, 'wb');
        return;
      }
      const seq = ++workbenchPhotoSeq;
      workbenchPhotoContextKey = ctxKey;
      workbenchPhotoState = null;
      const job = prepareImageSelection(file)
        .then((prepared) => {
          const curCtx = activeWorkbench ? `${activeWorkbench.itemId}:${activeWorkbench.mode}` : '';
          if (seq !== workbenchPhotoSeq || curCtx !== ctxKey) return null;
          workbenchPhotoState = prepared;
          renderPhotoPreviewBar(document.getElementById('wb-photo-preview'), workbenchPhotoState, 'wb');
          return prepared;
        })
        .catch((err) => {
          const curCtx = activeWorkbench ? `${activeWorkbench.itemId}:${activeWorkbench.mode}` : '';
          if (seq !== workbenchPhotoSeq || curCtx !== ctxKey) return null;
          workbenchPhotoState = null;
          e.target.value = '';
          renderPhotoPreviewBar(document.getElementById('wb-photo-preview'), null, 'wb');
          showToast(err.message, true);
          throw err;
        })
        .finally(() => {
          if (seq === workbenchPhotoSeq) workbenchPhotoPending = null;
        });
      workbenchPhotoPending = job;
      job.catch(() => {});
      return;
    }
    if (e.target.classList.contains('diptych-select-left') || e.target.classList.contains('diptych-select-right')) {
      const itemId = e.target.dataset.itemId;
      const frame = e.target.closest('.diptych-frame');
      diptychNodeSelection.set(itemId, {
        leftKey: frame.querySelector('.diptych-select-left')?.value,
        rightKey: frame.querySelector('.diptych-select-right')?.value,
      });
      const item = appState?.items.find((it) => it.id === itemId);
      if (item && frame) frame.outerHTML = buildDiptychHtml(item);
    }
  });

  detailBody?.addEventListener('click', async (e) => {
    if (isOverlayCoveringDetailDrawer()) return;
    const rawItem = appState?.items.find((it) => it.id === activeDetailItemId);
    const displayItem = rawItem ? getHumanDisplayItem(rawItem) : null;

    // Photo Lightbox triggers (diptych zoom pills, single-photo stage, or milestone thumbs)
    const lbNodeTrigger = e.target.closest?.('[data-lightbox-item]');
    if (lbNodeTrigger) {
      const targetItem = appState?.items.find((it) => it.id === lbNodeTrigger.dataset.lightboxItem);
      if (targetItem) {
        const pair = getSelectedPair(targetItem);
        const node = lbNodeTrigger.dataset.lightboxNode === 'right' ? pair.right : pair.left;
        if (node?.mediaUrl) {
          openPhotoLightbox(node.mediaUrl, `${node.stamp} · ${getHumanDisplayItem(targetItem).title}`);
          return;
        }
      }
    }
    const msThumb = e.target.closest?.('.milestone-thumb');
    if (msThumb) {
      openPhotoLightbox(msThumb.currentSrc || msThumb.getAttribute('src'), msThumb.dataset.lightboxCaption || '后续回忆照片');
      return;
    }

    // Update icebreaker copy in-place without re-rendering drawer & wiping user's typed plan!
    if (e.target.closest('[data-wb-next-ammo]') && displayItem) {
      activeAmmoIdx++;
      const ammo = buildFulfillAmmunition(displayItem);
      const card = ammo.cards[((activeAmmoIdx % ammo.cards.length) + ammo.cards.length) % ammo.cards.length];
      const box = e.target.closest('.rcpt-single-tip-box');
      const toneEl = box?.querySelector('.single-tip-tone');
      const textEl = box?.querySelector('.single-tip-text');
      if (toneEl && textEl) {
        toneEl.textContent = card.tone;
        textEl.textContent = card.message;
      } else {
        renderDetailDrawer();
      }
      return;
    }
    if (e.target.closest('[data-wb-copy-ammo]') && displayItem) {
      const ammo = buildFulfillAmmunition(displayItem);
      const card = ammo.cards[((activeAmmoIdx % ammo.cards.length) + ammo.cards.length) % ammo.cards.length];
      try {
        const copied = await copyTextToClipboard(card.message);
        showToast(copied ? '已复制邀约话术！打开微信直接粘贴发出去吧。' : '当前浏览器不支持自动复制，请长按或手动选中话术复制发送。');
      } catch {
        showToast('自动复制失败，请手动选中话术复制发送。', true);
      }
      return;
    }
    if (e.target.closest('[data-wb-invite]') && displayItem) {
      openReceiptModal(rawItem, { initialTab: 'invite' });
      return;
    }

    const planWhenBtn = e.target.closest('[data-plan-when]');
    if (planWhenBtn && displayItem) {
      const when = planWhenBtn.dataset.planWhen;
      const form = planWhenBtn.closest('form');
      form?.querySelectorAll('[data-plan-when]').forEach((b) => {
        const active = b === planWhenBtn;
        b.classList.toggle('is-selected', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      const input = form?.elements.namedItem('firstStepAction');
      const dateInput = form?.elements.namedItem('planDate');
      if (dateInput && !dateInput.readOnly) {
        dateInput.value = computePlanDatePreset(when, appState?.serverToday);
      }
      if (input && !input.readOnly) {
        const topic = sanitizeTopicForStep(displayItem.title);
        input.value =
          displayItem.category === 'kinship' || displayItem.category === 'bond'
            ? `${when}发消息或打电话，约好兑现「${topic}」的具体时间`
            : `${when}留出 15 分钟，先着手推进「${topic}」`;
        const tip = form.querySelector('.live-slogan-tip');
        if (tip) tip.textContent = '';
        input.focus();
      }
      return;
    }

    const tearPill = e.target.closest('[data-wb-tear-reason]');
    if (tearPill) {
      const box = tearPill.closest('.action-workbench');
      box?.querySelectorAll('[data-wb-tear-reason]').forEach((p) => p.classList.toggle('is-selected', p === tearPill));
      const ta = box?.querySelector('textarea[name="releaseNote"]');
      if (ta) ta.value = tearPill.dataset.wbTearReason || '';
      return;
    }

    const openWbBtn = e.target.closest('.btn-open-wb');
    if (openWbBtn) {
      const itemId = openWbBtn.dataset.id;
      const mode = openWbBtn.dataset.mode;
      const opening = !(activeWorkbench?.itemId === itemId && activeWorkbench?.mode === mode);
      activeWorkbench = opening ? { itemId, mode } : null;
      resetWorkbenchPhotoState(opening ? `${itemId}:${mode}` : '');
      renderDetailDrawer();
      if (opening) {
        requestAnimationFrame(() => {
          detailBody.querySelector('.action-workbench')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      }
      return;
    }

    const icsBtn = e.target.closest('.btn-export-plan-ics');
    if (icsBtn) {
      const item = appState?.items.find((it) => it.id === icsBtn.dataset.id);
      if (item) downloadPlanIcs(item);
      return;
    }

    if (e.target.closest('.btn-close-wb')) {
      activeWorkbench = null;
      resetWorkbenchPhotoState('');
      renderDetailDrawer();
      return;
    }

    const receiptBtn = e.target.closest('.btn-open-receipt');
    if (receiptBtn) {
      const item = appState?.items.find((it) => it.id === receiptBtn.dataset.id);
      if (item) openReceiptModal(item);
      return;
    }

    const reliefBtn = e.target.closest('.btn-save-relief-item');
    if (reliefBtn) {
      const item = appState?.items.find((it) => it.id === reliefBtn.dataset.id);
      if (item) exportReliefCardPng(getHumanDisplayItem(item), item.releaseNote);
      return;
    }

    const reviveBtn = e.target.closest('.btn-revive-released');
    if (reviveBtn) {
      const item = appState?.items.find((it) => it.id === reviveBtn.dataset.id);
      if (item) {
        const titleEl = document.getElementById('quick-add-title');
        const quoteEl = document.getElementById('quick-add-quote');
        const customEl = document.getElementById('quick-add-custom-date');
        const photoInput = document.getElementById('quick-add-photo');
        const hasExistingDraft = Boolean(
          titleEl?.value?.trim() ||
            quoteEl?.value?.trim() ||
            customEl?.value?.trim() ||
            quickAddPhotoState ||
            quickAddPhotoPending
        );
        if (hasExistingDraft && !requireSecondClick(reviveBtn, '上方已有草稿，再点一次覆盖')) {
          return;
        }
        const disp = getHumanDisplayItem(item);
        resetQuickAddPhotoState();
        if (photoInput) photoInput.value = '';
        renderPhotoPreviewBar(document.getElementById('quick-photo-preview'), null, 'quick');
        if (customEl) customEl.value = '';
        const datePrevEl = document.getElementById('quick-date-preview');
        if (datePrevEl) datePrevEl.textContent = '';
        closeItemDetail();
        openQuickAddComposer();
        if (titleEl) titleEl.value = disp.title;
        if (quoteEl) quoteEl.value = disp.originQuote && disp.originQuote !== disp.title ? disp.originQuote : '';
        setQuickAddCategory(disp.category || 'self', true);
        setQuickAddYears('0');
        saveQuickAddDraft();
        showToast('已把内容带到上方速记框，确认或微调后点「记下来」即可重新开始。');
      }
      return;
    }

    const tailBtn = e.target.closest('.btn-open-tail-modal');
    if (tailBtn) {
      openTailEndModal(tailBtn.dataset.tailCat === 'bond' ? 'friend' : 'parents');
      return;
    }

    const focusBtn = e.target.closest('.btn-open-focus');
    if (focusBtn) {
      const item = appState?.items.find((it) => it.id === focusBtn.dataset.id);
      if (item) openFocusTimer(item, 5, false);
      return;
    }

    const previewBtn = e.target.closest('.btn-preview-diptych');
    if (previewBtn) {
      await openDiptychPreview(previewBtn.dataset.printId);
      return;
    }

    const delBtn = e.target.closest('.btn-delete-item');
    if (delBtn) {
      if (!requireSecondClick(delBtn, '再点一次确认删除')) return;
      try {
        const nextState = await apiRequest(`/api/items/${encodeURIComponent(delBtn.dataset.id)}`, { method: 'DELETE' });
        closeItemDetail();
        applyState(nextState);
        showToast('已删除这条记录。');
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  // Detail Drawer Workbench Submissions (Truthful 3-Stage Transitions + Double-Submit Lock!)
  detailBody?.addEventListener('submit', async (e) => {
    if (isOverlayCoveringDetailDrawer()) {
      e.preventDefault();
      return;
    }
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    e.preventDefault();
    const errBox = form.querySelector('.wb-error');
    if (errBox) errBox.classList.add('hidden');
    const itemId = form.dataset.itemId;
    const launchTimer = e.submitter?.dataset?.launchTimer === '1';

    await withSubmitLock(form, async () => {
      try {
        // Stage 1 -> Stage 2: Schedule a real plan (intent: 'plan' — never modifies completion evidence or locks presentDate!)
        if (form.classList.contains('form-workbench-plan')) {
          const isSealed = form.dataset.sealed === '1';
          const planText = form.elements.namedItem('firstStepAction').value.trim();
          const rawPlanDate = form.elements.namedItem('planDate')?.value?.trim() || '';
          const todayForPlan = appState?.serverToday && /^\d{4}-\d{2}-\d{2}$/.test(appState.serverToday) ? appState.serverToday : null;
          // Persist uniquely resolvable relative dates (e.g. "明天去跑步") at save time so future-day ICS export never drifts!
          const resolvedPlanDate = rawPlanDate || (todayForPlan ? inferPlanDateFromText(planText, todayForPlan) : null);
          const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}/spark`, {
            method: 'POST',
            body: {
              intent: 'plan',
              ...(isSealed ? {} : { firstStepAction: planText, reviewDueDate: resolvedPlanDate || null }),
            },
          });
          activeWorkbench = null;
          resetWorkbenchPhotoState('');
          applyState(nextState);
          const updated = nextState.items.find((it) => it.id === itemId);
          if (launchTimer && updated) {
            openFocusTimer(updated, 5, true);
          } else {
            showToast('计划已定好，已移入「进行中」！真正做完那天记得回来打卡留念。');
          }
          return;
        }

        // Wait for any in-flight workbench photo compression for THIS exact workbench before submitting!
        const expectedCtxKey = activeWorkbench ? `${activeWorkbench.itemId}:${activeWorkbench.mode}` : '';
        while (workbenchPhotoPending && workbenchPhotoContextKey === expectedCtxKey) {
          const pending = workbenchPhotoPending;
          await pending;
        }
        const matchedWbPhoto = workbenchPhotoContextKey === expectedCtxKey ? workbenchPhotoState : null;

        // Stage 1 or 2 -> Stage 3: Genuine real-life completion (feeling OR photo OR both!)
        if (form.classList.contains('form-workbench-complete')) {
          const isSealed = form.dataset.sealed === '1';
          const isDateLocked = form.dataset.dateLocked === '1';
          const presentNote = form.elements.namedItem('presentNote').value.trim();
          const rawDate = form.elements.namedItem('presentDate').value;
          const file = form.elements.namedItem('presentPhoto')?.files?.[0] || null;
          const presentMediaDataUrl = matchedWbPhoto
            ? getSelectedImageDataUrl(matchedWbPhoto)
            : await readFileAsDataUrl(file);
          const existing = appState?.items.find((it) => it.id === itemId);
          if (!presentNote && !presentMediaDataUrl && !existing?.presentMediaUrl) {
            throw new Error('写一句做完后的真实感受，或者传一张照片再盖章吧。');
          }
          const fallbackStep =
            existing?.firstStepAction ||
            `今天终于亲手完成了「${sanitizeTopicForStep(existing?.title || '这件事')}」并留下纪念`;

          const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}/spark`, {
            method: 'POST',
            body: {
              intent: 'complete',
              ...(isSealed ? {} : { firstStepAction: fallbackStep }),
              presentNote: presentNote || null,
              ...(!isDateLocked && rawDate ? { presentDate: rawDate } : {}),
              ...(presentMediaDataUrl ? { presentMediaDataUrl } : {}),
            },
          });
          activeWorkbench = null;
          resetWorkbenchPhotoState('');
          applyState(nextState);
          playStampSound();
          showToast('太棒了！已盖上「已做到」印章并收进「已了结」回忆里。');
          return;
        }

        if (form.classList.contains('form-workbench-milestone')) {
          const file = form.elements.namedItem('media')?.files?.[0] || null;
          const mediaDataUrl = matchedWbPhoto
            ? getSelectedImageDataUrl(matchedWbPhoto)
            : await readFileAsDataUrl(file);
          const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}/milestones`, {
            method: 'POST',
            body: {
              date: form.elements.namedItem('date').value,
              note: form.elements.namedItem('note').value.trim(),
              ...(mediaDataUrl ? { mediaDataUrl } : {}),
            },
          });
          activeWorkbench = null;
          resetWorkbenchPhotoState('');
          applyState(nextState);
          showToast('后续回忆已保存！');
          return;
        }

        if (form.classList.contains('form-workbench-edit')) {
          const photoFile = form.elements.namedItem('originPhoto')?.files?.[0] || null;
          const clearOrigin = Boolean(form.elements.namedItem('clearOriginMedia')?.checked);
          const originMediaDataUrl = matchedWbPhoto
            ? getSelectedImageDataUrl(matchedWbPhoto)
            : photoFile
              ? await readFileAsDataUrl(photoFile)
              : clearOrigin
                ? null
                : undefined;
          const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}`, {
            method: 'PATCH',
            body: {
              title: form.elements.namedItem('title').value.trim(),
              category: form.elements.namedItem('category').value,
              originDate: form.elements.namedItem('originDate').value.trim(),
              originQuote: form.elements.namedItem('originQuote').value.trim(),
              ...(originMediaDataUrl !== undefined ? { originMediaDataUrl } : {}),
            },
          });
          activeWorkbench = null;
          resetWorkbenchPhotoState('');
          applyState(nextState);
          showToast('修改已保存。');
          return;
        }

        if (form.classList.contains('form-workbench-release')) {
          const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}/release`, {
            method: 'POST',
            body: { releaseNote: form.elements.namedItem('releaseNote').value.trim() },
          });
          activeWorkbench = null;
          resetWorkbenchPhotoState('');
          applyState(nextState);
          playPaperRipSound();
          showToast('已坦然撕掉并移入「已了结」，不用再为它挂念了。');
        }
      } catch (err) {
        if (errBox) {
          errBox.textContent = err.message;
          errBox.classList.remove('hidden');
        } else {
          showToast(err.message, true);
        }
      }
    });
  });

  // Photo Full-Screen Lightbox Controls
  const lightboxModal = document.getElementById('photo-lightbox-modal');
  document.getElementById('btn-close-lightbox')?.addEventListener('click', () => closePhotoLightbox());
  lightboxModal?.addEventListener('click', (e) => {
    if (e.target === lightboxModal || e.target?.id === 'lightbox-stage') closePhotoLightbox();
  });

  // In-Place Receipt / Warm Invitation Modal Controls
  const receiptModal = document.getElementById('receipt-modal');
  const closeReceiptModal = () => {
    receiptModal?.classList.add('hidden');
    syncOverlayState(false);
  };
  document.getElementById('btn-close-receipt-modal')?.addEventListener('click', closeReceiptModal);
  receiptModal?.addEventListener('click', (e) => {
    if (e.target === receiptModal) closeReceiptModal();
  });
  document.querySelectorAll('[data-receipt-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setReceiptModalTab(btn.dataset.receiptTab));
  });
  document.getElementById('btn-modal-switch-invite')?.addEventListener('click', () => setReceiptModalTab('invite'));
  document.getElementById('invite-custom-message')?.addEventListener('input', (e) => {
    const edited = e.target.value.trim() !== activeInviteDefaultText.trim();
    document.getElementById('btn-reset-invite-text')?.classList.toggle('hidden', !edited);
  });
  document.getElementById('btn-reset-invite-text')?.addEventListener('click', () => {
    const ta = document.getElementById('invite-custom-message');
    if (ta) ta.value = activeInviteDefaultText;
    document.getElementById('btn-reset-invite-text')?.classList.add('hidden');
  });
  document.getElementById('btn-modal-share-receipt')?.addEventListener('click', () => {
    if (activeReceiptItem) exportReceiptPng(activeReceiptItem, { shareOnly: true });
  });
  document.getElementById('btn-modal-save-receipt')?.addEventListener('click', () => {
    if (activeReceiptItem) exportReceiptPng(activeReceiptItem);
  });
  document.getElementById('btn-modal-share-invite')?.addEventListener('click', () => {
    if (!activeReceiptItem) return;
    const customMsg = document.getElementById('invite-custom-message')?.value ?? '';
    exportInvitationCardPng(activeReceiptItem, customMsg, { shareOnly: true, requireNonEmpty: true });
  });
  document.getElementById('btn-modal-save-invite')?.addEventListener('click', () => {
    if (!activeReceiptItem) return;
    const customMsg = document.getElementById('invite-custom-message')?.value ?? '';
    exportInvitationCardPng(activeReceiptItem, customMsg, { requireNonEmpty: true });
  });
  document.getElementById('btn-modal-copy-invite-text')?.addEventListener('click', async () => {
    if (!activeReceiptItem) return;
    const ta = document.getElementById('invite-custom-message');
    const resolved = resolveInvitationBody(ta?.value ?? '', activeReceiptItem, appState?.serverToday, { requireNonEmpty: true });
    if (!resolved.ok) {
      showToast(resolved.error, true);
      ta?.focus?.();
      return;
    }
    try {
      const copied = await copyTextToClipboard(resolved.text);
      if (copied) {
        showToast('已复制邀约文字！打开微信直接粘贴发给对方吧。');
      } else {
        ta?.focus?.();
        ta?.select?.();
        showToast('当前环境不支持自动剪贴板，已为你选中正文，请手动复制发送。');
      }
    } catch {
      ta?.focus?.();
      ta?.select?.();
      showToast('自动复制失败，已为你选中正文，请手动复制发送。', true);
    }
  });
  document.getElementById('btn-modal-save-relief')?.addEventListener('click', () => {
    if (activeReceiptItem) exportReliefCardPng(activeReceiptItem, activeReceiptItem.releaseNote);
  });
  document.getElementById('btn-modal-share-summary')?.addEventListener('click', () => {
    if (activeSummaryData) exportSummaryReceiptPng(activeSummaryData, { shareOnly: true });
  });
  document.getElementById('btn-modal-save-summary')?.addEventListener('click', () => {
    if (activeSummaryData) exportSummaryReceiptPng(activeSummaryData);
  });

  // Settings: Quiet Optional PWA Install Action
  document.getElementById('btn-pwa-install')?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    const promptEvt = deferredInstallPrompt;
    deferredInstallPrompt = null;
    try {
      await promptEvt.prompt();
      const choice = await promptEvt.userChoice;
      if (choice?.outcome === 'accepted') {
        showToast('正在将「改天」添加到你的桌面 / 主屏幕…');
      }
    } catch { /* ignore */ } finally {
      syncPwaInstallUi();
    }
  });

  // Contextual Tail-End Modal Controls
  const tailModal = document.getElementById('tail-end-modal');
  const closeTailModal = () => {
    tailModal?.classList.add('hidden');
    syncOverlayState(false);
  };
  document.getElementById('btn-close-tail-modal')?.addEventListener('click', closeTailModal);
  tailModal?.addEventListener('click', (e) => {
    if (e.target === tailModal) closeTailModal();
  });
  ['tail-age', 'tail-expect', 'tail-visits'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', () => renderTailEndWidget());
  });
  document.querySelectorAll('[data-tail-person]').forEach((btn) => {
    btn.addEventListener('click', () => openTailEndModal(btn.dataset.tailPerson));
  });
  document.querySelectorAll('[data-tail-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const visEl = document.getElementById('tail-visits');
      if (visEl) { visEl.value = btn.dataset.tailPreset; renderTailEndWidget(); }
    });
  });

  // Focus Timer Modal Controls (works seamlessly for BOTH Daily Tasks AND 改天 items!)
  document.getElementById('btn-close-focus')?.addEventListener('click', async () => {
    if (focusTimer.running) syncFocusTimerFromClock();
    const elapsedMins = Math.floor((focusTimer.totalSec - focusTimer.remainingSec) / 60);
    const kind = focusTimer.kind;
    const taskId = focusTimer.taskId;
    stopFocusInterval();
    document.getElementById('focus-timer-modal')?.classList.add('hidden');
    syncOverlayState(false);
    if (kind === 'task' && taskId && elapsedMins >= 1) {
      try {
        const nextState = await apiRequest(`/api/tasks/${encodeURIComponent(taskId)}`, {
          method: 'PATCH',
          body: { addFocusMinutes: Math.min(240, elapsedMins) },
        });
        applyState(nextState);
        showToast(`已记下刚才的 ${elapsedMins} 分钟专注。`);
      } catch { /* non-blocking */ }
    }
  });
  document.getElementById('btn-focus-toggle')?.addEventListener('click', () => toggleFocusTimerRunning());
  document.querySelectorAll('[data-focus-min]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stopFocusInterval();
      const mins = Number(btn.dataset.focusMin);
      focusTimer.totalSec = mins * 60;
      focusTimer.remainingSec = mins * 60;
      document.querySelectorAll('[data-focus-min]').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderFocusTimer();
    });
  });
  document.getElementById('btn-focus-done')?.addEventListener('click', async () => {
    if (focusTimer.running) syncFocusTimerFromClock();
    const elapsedSec = Math.max(0, focusTimer.totalSec - focusTimer.remainingSec);
    const kind = focusTimer.kind;
    const taskId = focusTimer.taskId;
    const itemId = focusTimer.itemId;
    const totalMins = Math.max(1, Math.round(focusTimer.totalSec / 60));
    stopFocusInterval();
    document.getElementById('focus-timer-modal')?.classList.add('hidden');
    syncOverlayState(false);
    if (kind === 'task' && taskId) {
      const recordedMins = Math.min(240, Math.max(1, Math.round(elapsedSec / 60) || totalMins));
      try {
        const nextState = await apiRequest(`/api/tasks/${encodeURIComponent(taskId)}`, {
          method: 'PATCH',
          body: { completed: true, addFocusMinutes: recordedMins },
        });
        applyState(nextState);
        playStampSound();
        showToast(`太棒了！已记下 ${recordedMins} 分钟专注并标记完成。`);
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }
    if (itemId) openItemDetail(itemId, 'complete');
  });

  // Diptych Preview Modal Controls
  document.getElementById('btn-close-preview')?.addEventListener('click', () => {
    document.getElementById('diptych-preview-modal')?.classList.add('hidden');
    syncOverlayState(false);
  });
  document.querySelectorAll('[data-print-ratio]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      previewState.ratio = btn.dataset.printRatio;
      document.querySelectorAll('[data-print-ratio]').forEach((b) => b.classList.toggle('is-active', b === btn));
      await renderDiptychCanvas();
    });
  });
  document.getElementById('chk-privacy-mask')?.addEventListener('change', async (e) => {
    previewState.privacyMask = e.target.checked;
    await renderDiptychCanvas();
  });
  document.getElementById('chk-hide-title')?.addEventListener('change', async (e) => {
    previewState.hideTitle = e.target.checked;
    await renderDiptychCanvas();
  });
  document.getElementById('btn-share-diptych')?.addEventListener('click', async () => {
    const rendered = await renderDiptychCanvas();
    if (!rendered) return;
    try {
      const ok = await shareCanvasAsPng(rendered.canvas, rendered.filename, '改天 · 前后对比纪念卡');
      if (!ok) triggerCanvasDownload(rendered.canvas, rendered.filename, '高清前后对比图 (.PNG) 已保存。');
    } catch (err) {
      if (err?.name !== 'AbortError') showToast(`分享失败：${err.message}`, true);
    }
  });
  document.getElementById('btn-download-png')?.addEventListener('click', async () => {
    const rendered = await renderDiptychCanvas();
    if (rendered) triggerCanvasDownload(rendered.canvas, rendered.filename, '高清前后对比图 (.PNG) 已保存。');
  });
  document.getElementById('btn-copy-png')?.addEventListener('click', async () => {
    const rendered = await renderDiptychCanvas();
    if (!rendered) return;
    try {
      const blob = await new Promise((res) => rendered.canvas.toBlob(res, 'image/png'));
      if (!blob || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
        throw new Error('当前浏览器不支持直接复制图片，请点右侧保存图片。');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      showToast('已复制到剪贴板，可直接粘贴发送。');
    } catch (err) {
      showToast(err.message || '复制失败，请点击保存图片。', true);
    }
  });

  // Settings: Request Persistent Browser Storage
  document.getElementById('btn-request-persist')?.addEventListener('click', async () => {
    if (!window.GaitianLocalStore?.defaultStore) return;
    const granted = await window.GaitianLocalStore.defaultStore.requestPersistentStorage();
    await renderStorageHealth();
    showToast(
      granted
        ? '已开启浏览器持久存储保护！数据更不易被系统自动清理。'
        : '当前浏览器未授予持久权限，建议添加到主屏幕并定期导出 .JSON 备份。'
    );
  });

  // Settings: Client-side Exports in Browser Static Mode (NEVER falls back to /api/export/* on static hosts!)
  document.getElementById('link-export-backup')?.addEventListener('click', async (e) => {
    if (storageMode === 'browser' || shouldUseBrowserStoreFirst()) {
      e.preventDefault();
      if (!window.GaitianLocalStore?.defaultStore) {
        showToast('本地存储引擎未加载，无法导出。请刷新页面重试。', true);
        return;
      }
      try {
        const bundle = await window.GaitianLocalStore.defaultStore.exportBackup();
        const today = appState?.serverToday || new Date().toISOString().slice(0, 10);
        downloadTextFile(
          JSON.stringify(bundle, null, 2),
          `gaitian-backup-${today}.json`,
          'application/json; charset=utf-8',
          '无损备份 (.JSON) 已生成并触发下载，可在手机或电脑随时还原。'
        );
        renderStorageHealth();
      } catch (err) {
        showToast(`导出备份失败：${err.message}`, true);
      }
      return;
    }
    try { localStorage.setItem('gaitian_last_backup_at', new Date().toISOString()); } catch { /* ignore */ }
    setTimeout(() => renderStorageHealth(), 400);
  });

  document.getElementById('link-export-capsule')?.addEventListener('click', async (e) => {
    if (storageMode === 'browser' || shouldUseBrowserStoreFirst()) {
      e.preventDefault();
      if (!window.GaitianLocalStore?.defaultStore) {
        showToast('本地存储引擎未加载，无法导出。请刷新页面重试。', true);
        return;
      }
      try {
        const html = await window.GaitianLocalStore.defaultStore.exportCapsuleHtml();
        const today = appState?.serverToday || new Date().toISOString().slice(0, 10);
        downloadTextFile(
          html,
          `gaitian-capsule-${today}.html`,
          'text/html; charset=utf-8',
          '离线回忆网页 (.HTML) 已生成并触发下载，断网也能随时打开翻看。'
        );
      } catch (err) {
        showToast(`导出离线网页失败：${err.message}`, true);
      }
    }
  });

  document.getElementById('link-export-ledger-md')?.addEventListener('click', async (e) => {
    if (storageMode === 'browser' || shouldUseBrowserStoreFirst()) {
      e.preventDefault();
      if (!window.GaitianLocalStore?.defaultStore) {
        showToast('本地存储引擎未加载，无法导出。请刷新页面重试。', true);
        return;
      }
      try {
        const md = await window.GaitianLocalStore.defaultStore.exportSingleMarkdown();
        const today = appState?.serverToday || new Date().toISOString().slice(0, 10);
        downloadTextFile(
          md,
          `gaitian-ledger-${today}.md`,
          'text/markdown; charset=utf-8',
          'Markdown 文件 (.MD) 已导出。'
        );
      } catch (err) {
        showToast(`导出 Markdown 失败：${err.message}`, true);
      }
    }
  });

  document.getElementById('btn-export-md-folder')?.addEventListener('click', async () => {
    try {
      const res = await apiRequest('/api/export/markdown', { method: 'POST', body: {} });
      const out = document.getElementById('md-export-result');
      out.textContent = `已导出 ${res.fileCount} 个文件至：${res.exportDir}`;
      out.classList.remove('hidden');
      showToast(`已导出 Markdown 文件夹（共 ${res.fileCount} 个文件）。`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  const restoreBox = document.getElementById('restore-confirm-box');
  document.getElementById('input-restore-backup')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    // Immediately invalidate any previous preview UI & context before async read starts!
    const seq = ++restorePreviewSeq;
    pendingRestoreContext = null;
    restoreBox?.classList.add('hidden');
    if (restoreBox) restoreBox.innerHTML = '';
    if (!file) return;
    try {
      const bundle = JSON.parse(await file.text());
      if (seq !== restorePreviewSeq) return;
      let summaryLine = '';
      let warnLine = '';
      let blockLine = '';
      let nextCtx = null;

      if (storageMode === 'browser' || shouldUseBrowserStoreFirst()) {
        if (!window.GaitianLocalStore?.defaultStore) {
          throw new Error('浏览器本地存储引擎未加载，请刷新页面重试。');
        }
        const diff = await window.GaitianLocalStore.defaultStore.previewBackupImport(bundle);
        if (seq !== restorePreviewSeq) return;
        nextCtx = Object.freeze({ bundle, expectedRev: diff.expectedRev, expectedStateHash: null });
        const extraDaily =
          (diff.incomingNoteCount || 0) + (diff.incomingTaskCount || 0) > 0
            ? ` · ${diff.incomingNoteCount || 0} 条闪念 · ${diff.incomingTaskCount || 0} 条待办`
            : '';
        summaryLine = `校验通过（${diff.incomingCount} 条改天${extraDaily} · ${diff.mediaCount} 张照片 / ${formatBytesHuman(diff.totalMediaBytes)}）：将新增 <strong>${diff.addedCount}</strong> 条，保留/更新 <strong>${diff.updatedCount}</strong> 条，移除当前未在备份中的 <strong>${diff.removedCount}</strong> 条。`;
        if (diff.blockedCount > 0) {
          blockLine = `<div style="margin-top:0.4rem;font-weight:700;">⛔ 已阻止覆盖：这份旧备份会丢失或回退当前设备上的 ${diff.blockedCount} 条已留存回忆（${escapeHtml((diff.blockedTitles || []).join('；'))}）。为防止回忆丢失，系统拒绝直接回滚；请先导出当前最新备份。</div>`;
        } else {
          if (diff.regressedCount > 0) {
            warnLine += `<div style="margin-top:0.35rem;font-weight:600;">⚠ 同记录内容回退提示：有 ${diff.regressedCount} 条记录会变回旧状态（${escapeHtml((diff.regressedTitles || []).join('；'))}）。</div>`;
          }
          if (diff.removedPersonalCount > 0) {
            warnLine += `<div style="margin-top:0.35rem;font-weight:600;">⚠ 注意：本次恢复会移除当前设备上的 ${diff.removedPersonalCount} 条个人记录，建议先导出一份当前备份。</div>`;
          }
        }
      } else {
        const resp = await fetch('/api/state');
        if (!resp.ok) throw new Error(`读取本地账本状态失败（HTTP ${resp.status}）`);
        const expectedStateHash = resp.headers.get('X-Ledger-State-Hash');
        const latestState = await resp.json();
        if (seq !== restorePreviewSeq) return;
        if (!expectedStateHash) throw new Error('未能获取本地账本版本校验值，请刷新后重试。');
        nextCtx = Object.freeze({ bundle, expectedRev: null, expectedStateHash });
        const incoming = Array.isArray(bundle.items) ? bundle.items : [];
        const curItems = latestState.items || [];
        const curIds = new Set(curItems.map((i) => i.id));
        const inById = new Map(incoming.map((i) => [i.id, i]));
        const added = incoming.filter((i) => !curIds.has(i.id)).length;
        const kept = incoming.length - added;
        const removed = curItems.filter((i) => !inById.has(i.id)).length;
        const removedPersonal = curItems.filter((i) => !i.isSample && !inById.has(i.id)).length;
        const blockedTitles = [];
        const regressedTitles = [];
        for (const ex of curItems) {
          if (ex.isSample) continue;
          const rep = inById.get(ex.id);
          if (rep && rep.isSample) {
            blockedTitles.push(`${ex.title}（个人记录会被降级为示范）`);
            continue;
          }
          const protectedMem = Boolean(ex.sealHash || ex.presentDate !== null || ex.presentNote || ex.presentMediaUrl || ex.status === 'released' || (ex.milestones || []).length > 0);
          if (protectedMem) {
            const exMs = ex.milestones || [];
            const repMs = rep?.milestones || [];
            const milestoneRegressed =
              repMs.length < exMs.length ||
              exMs.some((m, i) => !repMs[i] || repMs[i].id !== m.id || repMs[i].date !== m.date || repMs[i].note !== m.note || repMs[i].mediaUrl !== m.mediaUrl);
            const exVerdicts = ex.verdicts || [];
            const repVerdicts = rep?.verdicts || [];
            const verdictRegressed =
              repVerdicts.length < exVerdicts.length ||
              exVerdicts.some((v, i) => !repVerdicts[i] || repVerdicts[i].id !== v.id || repVerdicts[i].entryHash !== v.entryHash || repVerdicts[i].reflection !== v.reflection || repVerdicts[i].outcome !== v.outcome);
            const sealChanged = Boolean(
              ex.sealHash &&
                (!rep ||
                  rep.sealHash !== ex.sealHash ||
                  rep.sealedAt !== ex.sealedAt ||
                  rep.title !== ex.title ||
                  rep.originDate !== ex.originDate ||
                  rep.originQuote !== ex.originQuote ||
                  rep.firstStepAction !== ex.firstStepAction ||
                  rep.killList !== ex.killList ||
                  rep.fearTruth !== ex.fearTruth ||
                  rep.falsifiableMilestone !== ex.falsifiableMilestone ||
                  rep.reviewDueDate !== ex.reviewDueDate ||
                  (rep.confidencePercent ?? null) !== (ex.confidencePercent ?? null) ||
                  (rep.killCriteria ?? null) !== (ex.killCriteria ?? null))
            );
            if (
              !rep ||
              sealChanged ||
              verdictRegressed ||
              milestoneRegressed ||
              (ex.presentDate !== null && rep.presentDate !== ex.presentDate) ||
              (ex.presentNote && rep.presentNote !== ex.presentNote) ||
              (ex.presentMediaUrl && rep.presentMediaUrl !== ex.presentMediaUrl) ||
              (ex.status === 'released' && (rep.status !== 'released' || rep.releaseNote !== ex.releaseNote || rep.releasedAt !== ex.releasedAt))
            ) {
              blockedTitles.push(ex.title);
            }
          } else if (
            rep &&
            ((ex.firstStepAction && !rep.firstStepAction) ||
              (ex.reviewDueDate && rep.reviewDueDate !== ex.reviewDueDate) ||
              (ex.originMediaUrl && rep.originMediaUrl !== ex.originMediaUrl))
          ) {
            regressedTitles.push(ex.title);
          }
        }
        const incomingNoteCnt = Array.isArray(bundle.notes) ? bundle.notes.length : 0;
        const incomingTaskCnt = Array.isArray(bundle.dailyTasks) ? bundle.dailyTasks.length : 0;
        const extraDaily =
          incomingNoteCnt + incomingTaskCnt > 0 ? `、${incomingNoteCnt} 条闪念、${incomingTaskCnt} 条待办` : '';
        summaryLine = `即将从 <strong>${escapeHtml(file.name)}</strong> 恢复 ${incoming.length} 条改天记录${extraDaily}（新增 ${added} 条、更新 ${kept} 条、移除当前 ${removed} 条）。`;
        if (blockedTitles.length > 0) {
          blockLine = `<div style="margin-top:0.4rem;font-weight:700;">⛔ 已阻止覆盖：这份旧备份会丢失或回退当前账本中 ${blockedTitles.length} 条已留存回忆（${escapeHtml(blockedTitles.slice(0, 3).join('、'))}），请先保留当前最新备份。</div>`;
        } else {
          if (regressedTitles.length > 0) {
            warnLine += `<div style="margin-top:0.35rem;font-weight:600;">⚠ 同记录内容回退提示：有 ${regressedTitles.length} 条未完成记录会丢失计划或旧照片（${escapeHtml(regressedTitles.slice(0, 3).join('、'))}）。</div>`;
          }
          if (removedPersonal > 0) {
            warnLine += `<div style="margin-top:0.35rem;font-weight:600;">⚠ 注意：未在备份中的 ${removedPersonal} 条个人记录将被移除。</div>`;
          }
        }
      }

      if (seq !== restorePreviewSeq) return;
      pendingRestoreContext = blockLine ? null : nextCtx;
      restoreBox.innerHTML = `
        <div style="margin-bottom:0.55rem;">${summaryLine}${blockLine || warnLine}</div>
        <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
          ${blockLine ? '' : '<button type="button" id="btn-confirm-restore" class="btn btn-cinnabar">确认恢复</button>'}
          <button type="button" id="btn-cancel-restore" class="btn btn-quiet">${blockLine ? '知道了' : '取消'}</button>
        </div>
      `;
      restoreBox.classList.remove('hidden');
    } catch (err) {
      if (seq !== restorePreviewSeq) return;
      pendingRestoreContext = null;
      restoreBox?.classList.add('hidden');
      showToast(`备份校验未通过：${err.message}`, true);
    } finally {
      e.target.value = '';
    }
  });

  restoreBox?.addEventListener('click', async (e) => {
    if (e.target.closest('#btn-cancel-restore')) {
      restorePreviewSeq++;
      pendingRestoreContext = null;
      restoreBox.classList.add('hidden');
      return;
    }
    const confirmBtn = e.target.closest('#btn-confirm-restore');
    const ctxSnapshot = pendingRestoreContext;
    if (confirmBtn && ctxSnapshot) {
      const isBrowser = storageMode === 'browser' || shouldUseBrowserStoreFirst();
      if (isBrowser && typeof ctxSnapshot.expectedRev !== 'number') {
        showToast('缺少预览版本信息，请重新选择备份文件。', true);
        return;
      }
      if (!isBrowser && !ctxSnapshot.expectedStateHash) {
        showToast('缺少本地状态版本信息，请重新选择备份文件。', true);
        return;
      }
      confirmBtn.disabled = true;
      try {
        const nextState = await apiRequest('/api/import/backup', {
          method: 'POST',
          body: ctxSnapshot.bundle,
          ...(isBrowser
            ? { expectedRev: ctxSnapshot.expectedRev }
            : { headers: { 'X-Expected-State-Hash': ctxSnapshot.expectedStateHash } }),
        });
        pendingRestoreContext = null;
        restoreBox.classList.add('hidden');
        closeItemDetail();
        applyState(nextState);
        navigateTo('today');
        showToast('备份已无损恢复。');
      } catch (err) {
        confirmBtn.disabled = false;
        if (err?.code === 'WRITE_CONFLICT' || err?.status === 409) {
          pendingRestoreContext = null;
          restoreBox.classList.add('hidden');
        }
        showToast(`恢复备份失败：${err.message}`, true);
      }
    }
  });
}

// ----------------------------------------------------------------------------
// Boot (Strict Environment Mode Lock — NEVER leaks static host writes to /api/*!)
// ----------------------------------------------------------------------------

async function connectServerState() {
  if (storageMode === 'browser' || shouldUseBrowserStoreFirst()) {
    window.location?.reload?.();
    return;
  }
  try {
    const initial = await apiRequest('/api/state');
    storageMode = 'server';
    applyStorageModeUi();
    applyState(initial);
  } catch (err) {
    const banner = document.getElementById('server-offline-banner');
    const txt = document.getElementById('server-offline-text');
    if (txt) txt.textContent = `无法连接本机桌面服务（${err.message}）。为保护数据不混用，请启动本地服务后点右侧重试。`;
    banner?.classList.remove('hidden');
    showToast(`连接本地服务失败：${err.message}`, true);
  }
}

async function boot() {
  loadSavedPreferences();
  bindEvents();
  restoreQuickAddDraft();
  restoreFlashDraft();
  if (typeof window !== 'undefined' && window.location?.hash) {
    const initRoute = window.location.hash.replace(/^#/, '');
    if (VALID_ROUTES.includes(initRoute)) navigateTo(initRoute, { updateHash: false });
  }
  if (shouldUseBrowserStoreFirst()) {
    storageMode = 'browser';
    applyStorageModeUi();
    const hasBrowserStore = typeof window !== 'undefined' && Boolean(window.GaitianLocalStore?.defaultStore);
    if (!hasBrowserStore) {
      const banner = document.getElementById('server-offline-banner');
      const txt = document.getElementById('server-offline-text');
      if (txt) txt.textContent = '浏览器本地存储脚本未能加载，已锁定写入以保护隐私，请刷新页面重试。';
      banner?.classList.remove('hidden');
      showToast('本地存储引擎未加载，请刷新页面重试。', true);
      return;
    }
    try {
      const initial = await apiRequest('/api/state');
      applyState(initial);
      window.GaitianLocalStore.defaultStore.requestPersistentStorage?.().then(() => renderStorageHealth()).catch(() => {});
    } catch (err) {
      showToast(`读取本地浏览器存储失败：${err.message}`, true);
    }
    registerServiceWorkerSafely();
    return;
  }
  storageMode = 'server';
  await connectServerState();
}

boot();
