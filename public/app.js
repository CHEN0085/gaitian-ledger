// ============================================================================
// 剩下的额度 · REMAINDER — Route B Complete Frontend Controller (Zero Build ESM)
// ============================================================================

const CATEGORY_LABELS = {
  kinship: '家人与亲情',
  opus: '想做成的作品/大事',
  self: '个人心愿与爱好',
  bond: '朋友与远方',
};

const STATUS_LABELS = {
  drifting: '一直拖着',
  sparked: '已迈出第一步',
  slotted: '已立字据 · 占名额',
  released: '已正式放下',
};

const VERDICT_LABELS = {
  fulfilled: '按约做到了',
  pivoted: '方向有变，清醒调整',
  honest_miss: '没做到，如实记录原因',
};

const EMOTION_META = {
  perfectionism: {
    label: '怕做出来不够好',
    tip: '离线起步建议：刻意用 10 分钟写/做一版粗糙的草稿并保存，只求存在不求完美。',
    suggestion: '今晚关掉反复修改的念头，花 10 分钟刻意写出一版粗糙草稿并保存到桌面',
  },
  overwhelm: {
    label: '太大，不知从哪下手',
    tip: '离线起步建议：拿纸笔只拆出 3 个最小步骤，并立刻做完第一个不超过 5 分钟的。',
    suggestion: '今晚只列出 3 个最小步骤，并立刻做完第一个不超过 5 分钟的动作',
  },
  awkwardness: {
    label: '怕打扰对方或开口尴尬',
    tip: '离线起步建议：现在发一条不超过 20 字的简短问候，只破冰不强求深聊。',
    suggestion: '今晚发一条不超过 20 字的简短问候消息给对方，不强求立刻深聊',
  },
  waiting_perfect_time: {
    label: '总想等大块空闲再开始',
    tip: '离线起步建议：利用此刻 5 分钟打开文件或拨通电话，证明不用完美时机也能动。',
    suggestion: '利用此刻 5 分钟直接打开文件或拨通电话，先推进最开头的一小步',
  },
  low_energy: {
    label: '单纯太累，提不起劲',
    tip: '离线起步建议：今天只做 2 分钟准备动作（把工具摆到桌面），做完就允许休息。',
    suggestion: '今晚只花 2 分钟把需要用到的资料或工具摆到桌面上并记下进度',
  },
};

const VAGUE_PHRASES = [
  '改天', '下次再', '以后多', '以后要', '多努力', '更努力', '更专注',
  '注意心态', '调整心态', '尽量坚持', '好好努力', '顺其自然', '看情况吧', '有空再',
];

const INSPIRATION_PRESETS = {
  kinship: {
    category: 'kinship',
    title: '答应爸妈一直没兑现的那顿饭或那趟旅行',
    yearsAgo: 3,
    emotion: 'waiting_perfect_time',
    quote: '每次打电话都说“等这阵子忙完、下次放假一定回去”，结果一年又一年过去了。',
  },
  opus: {
    category: 'opus',
    title: '一直说“等准备充分就动手”的个人作品',
    yearsAgo: 2,
    emotion: 'perfectionism',
    quote: '总觉得还得再看点资料、再打磨一下工具，其实一直没敢真正交出第一版。',
  },
  bond: {
    category: 'bond',
    title: '说过“改天一定聚”却好久没联系的老朋友',
    yearsAgo: 4,
    emotion: 'awkwardness',
    quote: '上次分开时说“回头有空约顿饭”，后来连朋友圈都很少点开问候一句。',
  },
};

let appState = null;
let currentFilter = 'all';
let searchQuery = '';
let sortBy = 'overdue';
let currentRoute = 'today';
let activeDetailItemId = null;
// mode: 'spark' | 'slot' | 'release' | 'verdict' | 'edit' | 'milestone'
let activeWorkbench = null;
let activeSlotPicker = null; // { slotIndex: number, tab: 'existing' | 'create' }
let profileSaveTimer = null;
let pendingRestoreBundle = null;
const diptychNodeSelection = new Map(); // itemId -> { leftKey: string, rightKey: string }

// Mature Product Preferences (Persisted locally)
const THEME_STORAGE_KEY = 'remainder_theme_v1';
const SOUND_STORAGE_KEY = 'remainder_sound_v1';
const THEME_LABELS = { cotton: '暖棉纸', ivory: '素宣白', night: '夜间书房' };
const THEME_ORDER = ['cotton', 'ivory', 'night'];
const VALID_ROUTES = ['today', 'ledger', 'life', 'archive'];
let currentTheme = 'cotton';
let soundEnabled = true;

// Daily Almanac Epigrams (单向历式每日温柔提醒)
const DAILY_EPIGRAMS = [
  '所有后来，都是今天没有推迟的那一小步。',
  '把拖了三年的事做完前五分钟，往往比在脑子里内耗三年轻松得多。',
  '不是每一句「改天」都非做不可——诚实地撕掉不适合的，也是一种清醒。',
  '越是包容你的人，越容易被排在「忙完这阵」后面。',
  '先交出一个有点糙但真实存在的第一版，胜过脑海里打磨十年的蓝图。',
  '时间不会催你，它只是把没说出口的问候悄悄变成旧年份。',
  '今天只挑一件最轻的小事核销，余下的明天再说。',
  '把心里悬着的那件事落到纸上，大脑后台就会立刻安静一半。',
  '真正的开始往往不需要整块周末，只需要此刻不被打扰的五分钟。',
  '比起从不拖延的人，更珍贵的是发现逾期后仍愿亲手兑现的人。',
  '答应自己的身体、休息和热爱，和答应别人的事一样算数。',
  '发出一句很轻的问候，比在心里默念三年「改天聚」更有温度。',
  '余生的大事名额有限，把今晚留给真正值得占据一席的人和事。',
  '每亲手结清一张旧欠条，生活就多腾出一小块清爽的空地。',
];

// Someday Receipt Machine State (Front Door — 3 Curated 5-Card Decks)
let activeReceipt = null;
let activeScene = 'kinship';
let activeExcuse = '';
let promptPageIndex = 0;
let activeAmmoIdx = 0;
let activeAuditBill = null;
let lastTornSnapshot = null;
let flipAnimToken = 0;
let tearResultTimer = null;
let audioCtxSingleton = null;

// 3 Curated 5-Card Zero-Typing Reflection Decks (15 Cards Total)
const STORY_DECKS = {
  daily: [
    {
      id: 'sc-kin',
      tag: '家人与父母',
      category: 'kinship',
      excuse: 'waiting_perfect_time',
      question: '你有多久，没跟爸妈认真吃过一顿不看手机的饭了？',
      okLabel: '最近刚陪过',
      debtLabel: '拖了好久了…',
      title: '陪爸妈认真吃一顿不看手机的饭',
      quote: '总觉得等放假、等这阵忙完再好好陪他们，结果每次见面都在看手机或匆匆离开。',
    },
    {
      id: 'sc-bond',
      tag: '老友与联系',
      category: 'bond',
      excuse: 'awkwardness',
      question: '微信里，是不是躺着一个说了「改天聚」却一两年没联系的老朋友？',
      okLabel: '经常联系',
      debtLabel: '确实躺着…',
      title: '约那个一直没联系的老朋友吃顿饭',
      quote: '上次分开时说回头有空一定聚，后来隔得太久，连发一句问候都觉得有点唐突。',
    },
    {
      id: 'sc-opus',
      tag: '一直想做的事',
      category: 'opus',
      excuse: 'perfectionism',
      question: '有没有一个你一直等「准备充分」再开始、至今没动手的想法？',
      okLabel: '已经在做了',
      debtLabel: '一直拖着…',
      title: '动手做那个一直说等准备好的作品',
      quote: '总觉得资料还没看全、条件还不够好，其实一直在躲着交出粗糙第一版的那天。',
    },
    {
      id: 'sc-self',
      tag: '欠自己的生活',
      category: 'self',
      excuse: 'low_energy',
      question: '有没有一本落灰的旧书/乐器，或一份拖着没去复查的体检单？',
      okLabel: '都没有',
      debtLabel: '被说中了…',
      title: '把落灰的旧爱好或体检复查捡起来',
      quote: '别人交代的事从不迟到，唯独答应自己的身体、休息和热爱一再往后推。',
    },
    {
      id: 'sc-heart',
      tag: '未说出口的话',
      category: 'bond',
      excuse: 'awkwardness',
      question: '有没有一句想说出口的「谢谢」或「对不起」，一直拖到了今天？',
      okLabel: '没有遗憾',
      debtLabel: '还藏在心里…',
      title: '认真说出那句一直没开口的话',
      quote: '在对话框里打了一半又删掉，其实早点说出口，两个人都轻松。',
    },
  ],
  kinship: [
    {
      id: 'sk-checkup',
      tag: '父母健康',
      category: 'kinship',
      excuse: 'waiting_perfect_time',
      question: '说过带爸妈做一次全面体检，是不是已经拖过了好几个冬天？',
      okLabel: '今年查过了',
      debtLabel: '一直没安排…',
      title: '安排爸妈做一次全面体检',
      quote: '每次听他们说老毛病犯了都说等放假带去检查，却一拖又是一年。',
    },
    {
      id: 'sk-dish',
      tag: '家的味道',
      category: 'kinship',
      excuse: 'waiting_perfect_time',
      question: '有没有一道爸妈最拿手的家常菜，你总说「下次回家跟您学」？',
      okLabel: '已经学会了',
      debtLabel: '还没学过…',
      title: '跟爸妈学做那道最拿手的家常菜',
      quote: '总以为那道菜永远在餐桌上等着，却从没认真在厨房旁边记过一次步骤。',
    },
    {
      id: 'sk-voice',
      tag: '留住声音',
      category: 'kinship',
      excuse: 'overwhelm',
      question: '家里老人年轻时的故事和老相册，你是不是一直说回头整理备份？',
      okLabel: '已经存好了',
      debtLabel: '还没动过…',
      title: '把家里的旧相册扫描备份并录一段家常聊天',
      quote: '相册已经微微泛黄，声音和旧故事如果现在不留下来，以后只能靠回忆拼凑。',
    },
    {
      id: 'sk-mentor',
      tag: '念念不忘的人',
      category: 'bond',
      excuse: 'awkwardness',
      question: '有没有一位曾经拉过你一把的老师或前辈，总想「等混好了再联系」？',
      okLabel: '一直有问候',
      debtLabel: '确实没发过…',
      title: '给曾帮过自己的前辈或老师发一句近况问候',
      quote: '其实他们从不在意你有没有功成名就，收到一句平安近况就会很开心。',
    },
    {
      id: 'sk-city',
      tag: '远方老友',
      category: 'bond',
      excuse: 'waiting_perfect_time',
      question: '有没有一个在别的城市的老友，说过「下次顺路一定去找你」？',
      okLabel: '最近刚见过',
      debtLabel: '拖了好几年…',
      title: '兑现去另一座城市看老友的约定',
      quote: '高铁明明只要几个小时，却把「顺路再约」变成了朋友圈里彼此的点赞。',
    },
  ],
  self: [
    {
      id: 'ss-release',
      tag: '未竟作品',
      category: 'opus',
      excuse: 'perfectionism',
      question: '有没有一个躺在收藏夹或草稿箱里，始终没发出去的个人作品？',
      okLabel: '已经发过初版',
      debtLabel: '还躺在草稿箱…',
      title: '把草稿箱里的个人作品做出粗糙第一版并发布',
      quote: '教程囤了上百篇，却一直不敢把不完美的第一版真正交到真实世界面前。',
    },
    {
      id: 'ss-career',
      tag: '人生换轨',
      category: 'opus',
      excuse: 'overwhelm',
      question: '是不是很久没更新过自己的作品集或简历，明明早就想换一条路走？',
      okLabel: '早就更新好了',
      debtLabel: '打开就关掉…',
      title: '认真整理作品集与简历，为下一阶段铺路',
      quote: '每天都在消耗中叹气，周末打开空白文档五分钟却因为工程量太大又合上电脑。',
    },
    {
      id: 'ss-body',
      tag: '身体信号',
      category: 'self',
      excuse: 'awkwardness',
      question: '体检单上写着「建议复查」或一直隐隐不舒服的地方，拖着没去挂号？',
      okLabel: '都看明白了',
      debtLabel: '一直拖着没去…',
      title: '把体检建议复查的那一项去医院彻底看明白',
      quote: '既嫌挂号麻烦，又有点不敢面对结果，总拿「过两周不忙再去」糊弄自己。',
    },
    {
      id: 'ss-solo',
      tag: '独处喘息',
      category: 'self',
      excuse: 'waiting_perfect_time',
      question: '你有多久没给自己安排过一次不回工作消息的散步、看展或独行了？',
      okLabel: '最近刚放松过',
      debtLabel: '很久没有了…',
      title: '给自己留出一段不回工作消息的独处时光',
      quote: '总怕请假耽误事、怕显得太自私，结果紧绷了一整年都没真正喘过一口气。',
    },
    {
      id: 'ss-declutter',
      tag: '清爽空间',
      category: 'self',
      excuse: 'low_energy',
      question: '手机里爆满的相册和杂乱的角落，是不是每次看到都说周末彻底整理？',
      okLabel: '一直很清爽',
      debtLabel: '堆成小山了…',
      title: '花 15 分钟整理手机相册或桌面最乱的一角',
      quote: '不必一口气大扫除，今天只清出一小块清爽桌面，心情就会轻很多。',
    },
  ],
};

const STORY_CARDS = STORY_DECKS.daily;
const DECK_ORDER = ['daily', 'kinship', 'self'];
let activeDeck = 'daily';
let storyCardIndex = 0;
let storyCardDebts = []; // array of collected audit entries from flip cards
let storyCardHistory = []; // array of 'ok' | 'debt' for instant Undo (← 上一张)
let tailPresetScene = 'kinship';

const TAIL_PERSON_PRESETS = {
  parents: { age: 58, expect: 85, visits: 6, scene: 'kinship' },
  grandparents: { age: 80, expect: 92, visits: 4, scene: 'kinship' },
  friend: { age: 30, expect: 80, visits: 2, scene: 'bond' },
};

function getHumanDisplayItem(item) {
  if (!item) return item;
  if (item.isSample && String(item.title || '').includes('waste')) {
    return {
      ...item,
      title: '把那个一直想做的个人小作品做出第一版',
      originQuote: '总说等资料看全、等放假有整块时间再开始，一晃两年过去了，第一版还没动笔。',
      firstStepAction: item.firstStepAction && item.firstStepAction.includes('waste')
        ? '今晚关掉参考网页，花 15 分钟写下第一版草稿并保存'
        : item.firstStepAction,
    };
  }
  return item;
}

// 24 Scene-Tailored Life Prompts (6 per scene)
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
    label: '一直想做的作品/事',
    storeName: '【未竟作品清算台】',
    placeholder: '例如：等准备充分就动手做那个自己的作品',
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
    label: '欠自己的身体与爱好',
    storeName: '【欠自己的生活账本】',
    placeholder: '例如：买回来就再也没翻过第三十页的旧书与旧琴',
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

// 12 High-Resonance Audit Checklist Items (3 per scene)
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

const EXCUSE_DIAGNOSIS = {
  waiting_perfect_time: '「等忙完这阵」是最温柔的谎话——忙完这一阵，前面永远还有下一阵。',
  perfectionism: '你不是懒，你是怕一动手，做出来的现实配不上脑海里完美的想象。',
  awkwardness: '其实对方并没有责怪你久未联系，只是你们都在等对方先发出第一句。',
  overwhelm: '把整件事一口气想得太大，大脑就会自动按下逃避键；拆成 5 分钟就能动。',
  low_energy: '你只是太累了，不必逼自己今晚做完，只摆出开头 2 分钟就已经赢了。',
};

const CATEGORY_DEFAULT_DIAGNOSIS = {
  kinship: '我们总下意识以为家人的时间是无限的，其实每一次「下次」都在消耗余额。',
  bond: '感情往往不是因为吵架走散的，而是在一次次「改天约」里慢慢静音的。',
  opus: '拖住你的从来不是缺少教程，而是迟迟不肯交出那个「有点糙但真实存在」的第一版。',
  self: '亏欠别人的很快会被催，唯独欠自己的承诺没人追债，所以最容易被无限顺延。',
};

const auditSelectionState = new Map(); // id -> { checked: boolean, yearsAgo: number }
AUDIT_CHECKLIST_ITEMS.forEach((it) => {
  auditSelectionState.set(it.id, { checked: false, yearsAgo: it.defaultYears });
});

// Focus Timer State
let focusTimer = {
  itemId: null,
  totalSec: 15 * 60,
  remainingSec: 15 * 60,
  running: false,
  intervalId: null,
};

// Diptych Preview Modal State
let previewState = {
  itemId: null,
  leftKey: null,
  rightKey: null,
  ratio: 'landscape',
  privacyMask: false,
  hideTitle: false,
};

// 5-Min Clearing Ritual State
let ritualState = {
  queue: [],
  index: 0,
  releasing: false,
};

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
  if (days <= 0) return `${prefix}今天刚刚记下`;
  const years = Math.floor(days / 365.2425);
  const remMonths = Math.floor((days - years * 365.2425) / 30.437);
  if (years > 0 && remMonths > 0) {
    return `${prefix}${days.toLocaleString('zh-CN')} 天（${years} 年 ${remMonths} 个月）`;
  }
  if (years > 0) {
    return `${prefix}${days.toLocaleString('zh-CN')} 天（整 ${years} 年）`;
  }
  return `${prefix}${days.toLocaleString('zh-CN')} 天`;
}

function previewOriginDateGap(rawDateStr) {
  const trimmed = String(rawDateStr || '').trim();
  const todayStr = appState?.serverToday || new Date().toISOString().slice(0, 10);
  if (!trimmed) return '只记得年份或年月也没关系，系统会标注“约多少天”';
  if (!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(trimmed)) return '格式示例：2021、2021-06 或 2019-12-25';
  const precision = trimmed.length === 4 ? 'year' : trimmed.length === 7 ? 'month' : 'day';
  let norm = trimmed + (precision === 'year' ? '-07-01' : precision === 'month' ? '-15' : '');
  if (precision !== 'day' && todayStr.startsWith(trimmed) && norm > todayStr) norm = todayStr;
  const [y, m, d] = norm.split('-').map(Number);
  const checkDt = new Date(0);
  checkDt.setUTCFullYear(y, m - 1, d);
  if (!y || checkDt.toISOString().slice(0, 10) !== norm) return '这个日期在日历上不存在，请检查月份和天数';
  const diff = Math.round((utcMidnightMs(todayStr) - checkDt.getTime()) / 86400000);
  if (diff < 0) return '不能晚于今天，请填过去已经发生或开始拖延的日期';
  return `→ 算了一下：这件事距今已经过去 ${formatDaysHuman(diff, precision !== 'day')}`;
}

function checkVaguePhrasesLocally(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return '';
  const hits = VAGUE_PHRASES.filter((p) => trimmed.includes(p));
  if (hits.length > 0) {
    return `检测到空泛口号「${hits.join('、')}」，提交时会被拦截——请改成具体时间、对象和动作。`;
  }
  if ([...trimmed].length < 6) {
    return '再写具体一点（至少 6 个字），说明什么时候做什么。';
  }
  return '';
}

function defaultDueDatePlusDays(days = 14) {
  const base = appState?.serverToday ? new Date(`${appState.serverToday}T00:00:00`) : new Date();
  base.setDate(base.getDate() + days);
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
}

let toastTimeout = null;
function showToast(message, isError = false) {
  const el = document.getElementById('toast-banner');
  if (!el) return;
  el.textContent = message;
  el.classList.toggle('is-error', Boolean(isError));
  el.classList.remove('hidden');
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => el.classList.add('hidden'), 4600);
}

// Inline 2-step destructive confirmation helper (zero window.confirm popups)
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

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      resolve(null);
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error('图片体积超过 8 MB，请压缩或裁剪后再放入账本。'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => reject(new Error('读取本地图片失败。'));
    reader.readAsDataURL(file);
  });
}

async function apiRequest(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && typeof options.body !== 'string') {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(path, {
    ...options,
    headers,
    body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body,
  });
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) {
    const msg =
      payload && typeof payload === 'object' && payload.message
        ? payload.message
        : `请求未通过（HTTP ${response.status}）`;
    const err = new Error(msg);
    err.payload = payload;
    err.status = response.status;
    throw err;
  }
  return payload;
}

// Build ordered comparison nodes for an item (origin + present + milestones)
function buildComparisonNodes(item) {
  const nodes = [
    {
      key: 'origin',
      label: `当年 · ${item.originDate}`,
      stamp: `当年 · ${item.originDate}`,
      date: item.originDate,
      isApprox: item.originDatePrecision !== 'day',
      text: `「${item.originQuote}」`,
      mediaUrl: item.originMediaUrl,
    },
  ];
  const hasPresent = Boolean(item.presentDate || item.presentNote || item.presentMediaUrl || item.status === 'sparked');
  if (hasPresent) {
    const pDate = item.presentDate || (item.updatedAt ? item.updatedAt.slice(0, 10) : appState.serverToday);
    nodes.push({
      key: 'present',
      label: `首次破冰 · ${pDate}`,
      stamp: `首次破冰 · ${pDate}`,
      date: pDate,
      isApprox: false,
      text: item.presentNote || item.firstStepAction || '今天终于迈出了推迟已久的第一步。',
      mediaUrl: item.presentMediaUrl,
    });
  }
  const sortedMilestones = [...(item.milestones || [])].sort((a, b) => a.date.localeCompare(b.date));
  for (const m of sortedMilestones) {
    nodes.push({
      key: `ms:${m.id}`,
      label: `进展 · ${m.date}`,
      stamp: `阶段进展 · ${m.date}`,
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
  if (right.key === left.key) {
    right = nodes[nodes.length - 1].key !== left.key ? nodes[nodes.length - 1] : nodes[0];
  }
  return { nodes, left, right };
}

// ----------------------------------------------------------------------------
// Tactile Web Audio Synthesizers (Zero External Assets, Silent Safe Fallback)
// ----------------------------------------------------------------------------

function getAudioCtx() {
  try {
    const AudioCtx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!AudioCtx) return null;
    if (!audioCtxSingleton) audioCtxSingleton = new AudioCtx();
    if (audioCtxSingleton.state === 'suspended') audioCtxSingleton.resume().catch(() => {});
    return audioCtxSingleton;
  } catch {
    return null;
  }
}

function playSplitFlapTick() {
  if (!soundEnabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.032);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  } catch { /* audio optional */ }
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
    gain.gain.setValueAtTime(0.18, now);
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
    const duration = 0.42;
    const sampleRate = ctx.sampleRate;
    const frameCount = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      const progress = i / frameCount;
      // Modulate white noise with crackling bursts resembling tearing paper fibers
      const env = Math.sin(progress * Math.PI) * (0.6 + 0.4 * Math.sin(progress * 42));
      data[i] = (Math.random() * 2 - 1) * env * 0.35;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1850, ctx.currentTime);
    filter.frequency.linearRampToValueAtTime(2900, ctx.currentTime + duration);
    filter.Q.value = 1.1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  } catch { /* audio optional */ }
}

// ----------------------------------------------------------------------------
// Front Door: 《改天》实体欠条机 Helpers & Rendering
// ----------------------------------------------------------------------------

function parseMachineOriginDate(rawDateStr, todayStr) {
  const trimmed = String(rawDateStr || '').trim();
  if (!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(trimmed)) {
    return { ok: false, reason: '日期格式请填年份、年月或完整日期，例如 2019、2021-06 或 2019-12-25。' };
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
    return { ok: false, reason: '日期不能晚于今天，请填过去说过这句「改天」的时间。' };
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
  if (/[朋友老友同学聚约顿饭见面联系]/.test(s)) return 'bond';
  if (/[作品写书上线发布项目原型创业论文设计]/.test(s)) return 'opus';
  return 'self';
}

function buildHumanEquivalents(days) {
  if (days <= 0) {
    return [
      '就在今天刚说出口——趁还没变成「改天」，现在动手最轻',
      '此刻还没有任何逾期利息，花 5 分钟就能当场清零',
      '大多数一拖好几年的事，最初都只是今天晚了一步',
    ];
  }
  if (days < 30) {
    return [
      `已经走过 ${days} 次日落与深夜的「明天再说」`,
      `相当于 ${(days * 24).toLocaleString('zh-CN')} 个小时静静从指缝溜走`,
      '趁记忆和念头还热，花 15 分钟就能亲手画上句号',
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
  if (days >= 2200) {
    lifeScale = '足够一只小猫从睁开眼陪你走到暮年';
  } else if (days >= 1400) {
    lifeScale = '足够一个年轻人从大一新生一直读到毕业';
  } else if (days >= 700) {
    lifeScale = `足够从零学会一门乐器，或走过约 ${Math.round(days / 29.53)} 次阴晴圆缺`;
  }
  return [
    `地球已经载着你绕太阳转了 ${orbits} 圈`,
    `已经悄悄翻过了 ${seasons} 个春夏秋冬`,
    lifeScale,
  ];
}

function buildReceiptFromItem(rawItem) {
  const item = getHumanDisplayItem(rawItem);
  return {
    id: item.id,
    isSaved: true,
    isPresetDemo: Boolean(item.isSample),
    title: item.title,
    originQuote: item.originQuote,
    originDate: item.originDate,
    category: item.category || guessCategoryFromText(item.title),
    emotionTag: item.emotionTag || null,
    elapsedDays: item.elapsedDays,
    isApprox: Boolean(item.isApproximateElapsed),
    status: item.status,
    presentDate: item.presentDate || null,
    presentNote: item.presentNote || null,
    firstStepAction: item.firstStepAction || null,
    sealHash: item.sealHash || null,
  };
}

function getShortCleanTitle(title) {
  return String(title || '').replace(/^[「『"“]+|[」』"”]+$/g, '').trim();
}

function sanitizeTopicForStep(title, fallback = '这件事') {
  let clean = getShortCleanTitle(title);
  for (const phrase of VAGUE_PHRASES) {
    clean = clean.split(phrase).join('');
  }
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
  const isSettled = Boolean(receipt?.status === 'sparked' || (receipt?.status === 'slotted' && receipt?.presentDate));
  const storeName = SCENE_CONFIG[cat].storeName;
  const yearsApprox = Math.max(1, Math.round(days / 365.25));
  const weeksApprox = Math.max(1, Math.round(days / 7));
  const seasonsApprox = Math.max(1, Math.floor(days / 91.31));
  const orbitsStr = (days / 365.2425).toFixed(1);

  let lifeScale = `翻过了约 ${seasonsApprox} 个春夏秋冬`;
  if (days <= 0) lifeScale = '就在今天刚说出口，趁热动手最轻';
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
    prescription = '今晚发一条不到 20 秒的语音给家人，直接约好这个周末通话或学做这件事的具体时间。';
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
    prescription = '点下方「今天就兑现」，直接一键复制 1 条零尴尬开场白发到微信，不强求立刻深聊。';
  } else if (cat === 'opus') {
    const lostHours = Math.max(3, Math.round((days / 7) * 3));
    const versions = Math.max(1, Math.floor(lostHours / 40));
    breakdown = [
      { label: '按每周仅挤 3h 算已流走', value: days <= 0 ? '今天正好是第 0 小时' : `约 ${lostHours.toLocaleString('zh-CN')} 小时` },
      { label: '原本够交付的粗糙初版', value: days <= 0 ? '今晚 15 分钟就能出雏形' : `约 ${versions} 个完整第一版` },
      { label: '换算成自然刻度', value: lifeScale },
    ];
    prescription = '现在关掉教程与收藏夹，新建一个空白文件，花 5 分钟写出最丑的 3 行大纲并保存。';
  } else {
    breakdown = [
      { label: '荒废的周末早晨', value: days <= 0 ? '从这个周末立刻开始' : `约 ${weeksApprox.toLocaleString('zh-CN')} 个双休日` },
      { label: '大脑后台隐形内耗', value: days <= 0 ? '尚未产生逾期利息' : `静默挂起 ${days.toLocaleString('zh-CN')} 天` },
      { label: '换算成生命尺度', value: lifeScale },
    ];
    prescription = '今天只做 2 分钟启动动作：把吃灰的书/装备摆到桌面上，或打开手机完成挂号预约。';
  }

  const diagnosis =
    (receipt?.emotionTag && EXCUSE_DIAGNOSIS[receipt.emotionTag]) ||
    CATEGORY_DEFAULT_DIAGNOSIS[cat];

  const footerNote = isSettled
    ? '此笔「改天」已亲手破冰核销 · 愿余生少一点下次'
    : '本欠条免收违约金 · 今天迈出 5 分钟即可当场核销';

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
      heading: '不知道怎么自然开口？选一条直接复制发微信，或点「设为第一步」：',
      defaultConcreteStep: `今晚 8 点前给家人发一条 20 秒语音，定下周末兑现「${shortTopic}」的具体时间`,
      cards: [
        {
          tone: '轻松自然',
          message: `妈/爸，刚才刷到一个算时间的小工具，突然发现「${clean}」这事居然已经${daysPhrase}了！这周末有空吗，咱们视频/回家把这事安排上吧～`,
          step: `今晚发微信/语音给爸妈约好这周末兑现「${shortTopic}」的具体时间`,
        },
        {
          tone: '坦诚暖心',
          message: `最近总觉得时间过得太快，想起之前答应过「${clean}」一直没兑现。不想再拖延了，这周挑一天我专门空出来陪你们好不好？`,
          step: `今晚打一通 10 分钟不催挂的电话，跟父母定下「${shortTopic}」的明确日期`,
        },
        {
          tone: '直接定日程',
          message: `本周六下午或者周日上午你们哪天方便呀？我提前把东西/时间准备好，这次一定把「${clean}」给办了。`,
          step: `现在打开日历锁定本周末 2 小时，发消息跟家里确认「${shortTopic}」`,
        },
      ],
    };
  }

  if (cat === 'bond') {
    return {
      type: 'social',
      heading: '怕隔太久发消息尴尬？选一条零压力开场白，一键复制去微信发：',
      defaultConcreteStep: `现在发一条不超过 30 字的微信给对方，自然约好「${shortTopic}」的见面时间`,
      cards: [
        {
          tone: '借小工具自然破冰',
          message: `哈喽！刚才玩一个「改天欠条机」，一算发现咱俩上次说「${clean}」竟然已经${daysPhrase}了哈哈。最近忙不忙？挑个周末吃顿饭呀！`,
          step: `今晚发微信给老友，约好下两周内见面兑现「${shortTopic}」`,
        },
        {
          tone: '零压力轻量问候',
          message: `突然想起你了，最近一切都还好吗？不用急着回长消息，等你有空咱约杯咖啡或打个电话叙叙旧。`,
          step: `现在发一条 20 字以内的轻松问候给老友，不强求立刻深聊`,
        },
        {
          tone: '直接给两个时间',
          message: `不想再把见面拖到明年啦！下周六晚上或者下周日下午，你哪天有空？我来订地方。`,
          step: `现在发消息给出两个具体备选时间，把「${shortTopic}」落到日历上`,
        },
      ],
    };
  }

  if (cat === 'opus') {
    return {
      type: 'steps',
      heading: '不用苦想第一步——按此刻精力挑一档微步骤，点一下立刻填入：',
      defaultConcreteStep: `今晚关掉参考资料，用 5 分钟新建空白文件写出「${shortTopic}」的 3 行粗糙大纲`,
      cards: [
        {
          tone: '2 分钟极速起手',
          message: `新建一个空白文档/项目文件夹，只写下「${shortTopic}」的标题和最核心的 3 行丑大纲并保存。`,
          step: `现在用 2 分钟新建文件并写下「${shortTopic}」的 3 行粗糙大纲`,
        },
        {
          tone: '5 分钟破冰动作',
          message: `关掉所有教程和搜索标签页，给「${shortTopic}」写出/做出哪怕很丑但能看的第一小段，绝不回头修改。`,
          step: `今晚关掉教程，花 5 分钟完成「${shortTopic}」的第一小段粗糙草稿`,
        },
        {
          tone: '15 分钟交付初版',
          message: `开启 15 分钟静音倒计时，专心把「${shortTopic}」最小可演示原型跑起来，完成后立刻存一张截图。`,
          step: `开启 15 分钟静音倒计时，推进「${shortTopic}」最小原型并截一张进度图`,
        },
      ],
    };
  }

  return {
    type: 'steps',
    heading: '降低启动阻力——挑一个今天 5 分钟内绝对能干完的动作：',
    defaultConcreteStep: `今晚花 5 分钟把「${shortTopic}」需要的物品摆到桌面或完成第一步预约`,
    cards: [
      {
        tone: '2 分钟极简启动',
        message: `把「${shortTopic}」用到的书、装备或病历/清单摆到最显眼的桌面上，拍张照片作为重启起点。`,
        step: `今晚用 2 分钟把「${shortTopic}」的物品摆到桌面并拍一张今日起点照`,
      },
      {
        tone: '5 分钟真正开始',
        message: `只做 5 分钟：翻开第 1 页、练 5 分钟、或者打开手机完成医院挂号/日程预约，做完就允许休息。`,
        step: `今晚只花 5 分钟实际动手推进「${shortTopic}」（读 1 页 / 预约 / 动起来）`,
      },
      {
        tone: '15 分钟沉浸享受',
        message: `手机开免打扰，开启 15 分钟计时，心无旁骛地把这段时间还给「${shortTopic}」和自己。`,
        step: `手机开免打扰，开启 15 分钟倒计时专心把这段时间还给「${shortTopic}」`,
      },
    ],
  };
}

function buildTotalBillAnalysis(entries) {
  const totalDays = entries.reduce((sum, it) => sum + Number(it.elapsedDays || 0), 0);
  const totalSomedayYears = (totalDays / 365.2425).toFixed(1);
  const earliestYear = entries.reduce((minY, it) => Math.min(minY, Number(String(it.originDate).slice(0, 4)) || minY), 9999);

  const catCounts = { kinship: 0, bond: 0, opus: 0, self: 0 };
  for (const it of entries) catCounts[it.category] = (catCounts[it.category] || 0) + 1;
  const sortedCats = Object.entries(catCounts).sort((a, b) => b[1] - a[1]);
  const dominantCategory = sortedCats[0]?.[0] || 'self';

  let personaTitle = '全能型「改天」大户';
  let personaDesc = '你把太多真心想做、真心想见的人，都轻轻放进了「以后有空」的候车室里。';

  if (entries.length >= 8) {
    personaTitle = '大脑后台过载的「改天」大户';
    personaDesc = '你不是不在乎生活，而是背了太多未关闭的旧窗口——今晚先亲手撕掉 2 张、兑现 1 张，整个人就会轻一半。';
  } else if (dominantCategory === 'kinship') {
    personaTitle = '把最亲近的人留给「下次」的人';
    personaDesc = '越是包容你的人，越容易被排在日程表最后。其实他们要的从来不是完美的安排，而是今晚一通不赶时间的电话。';
  } else if (dominantCategory === 'bond') {
    personaTitle = '嘴硬心软的沉默想念型';
    personaDesc = '你心里记得很多人，只是每次点开对话框又怕打扰。发出一句很轻的问候，比在心里想念三年更有力量。';
  } else if (dominantCategory === 'opus') {
    personaTitle = '重度「等准备好」收藏家';
    personaDesc = '你攒了很多想法和参考资料，只差允许自己交出一个“不完美但真实存在”的粗糙第一版。';
  } else if (dominantCategory === 'self') {
    personaTitle = '最擅长亏欠自己的温柔好人';
    personaDesc = '别人交代的事你很少迟到，唯独答应自己的休息、身体和爱好一拖再拖——今晚先还自己 5 分钟。';
  }

  // Pick the most emotionally urgent item (kinship first among oldest, else longest overdue)
  const topItem = [...entries].sort((a, b) => {
    const scoreA = a.elapsedDays + (a.category === 'kinship' ? 400 : 0);
    const scoreB = b.elapsedDays + (b.category === 'kinship' ? 400 : 0);
    return scoreB - scoreA;
  })[0] || null;

  return {
    items: entries,
    totalDays,
    totalSomedayYears,
    earliestYear: earliestYear === 9999 ? 2023 : earliestYear,
    dominantCategory,
    personaTitle,
    personaDesc,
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

// ----------------------------------------------------------------------------
// Theme, Sound Preferences, Almanac Header & Unified 4-Route Navigation
// ----------------------------------------------------------------------------

function applyTheme(theme, persist = true) {
  const valid = Object.hasOwn(THEME_LABELS, theme) ? theme : 'cotton';
  currentTheme = valid;
  if (document.documentElement) {
    document.documentElement.dataset.theme = valid;
  }
  const labelEl = document.getElementById('theme-cycle-label');
  if (labelEl) labelEl.textContent = THEME_LABELS[valid];
  document.querySelectorAll('.theme-opt-btn[data-set-theme]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.setTheme === valid);
  });
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, valid);
    } catch { /* storage optional */ }
  }
}

function cycleTheme() {
  const idx = THEME_ORDER.indexOf(currentTheme);
  const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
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
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, soundEnabled ? '1' : '0');
    } catch { /* storage optional */ }
  }
}

function loadSavedPreferences() {
  try {
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    applyTheme(savedTheme || 'cotton', false);
    const savedSound = localStorage.getItem(SOUND_STORAGE_KEY);
    applySoundPref(savedSound !== '0', false);
  } catch {
    applyTheme('cotton', false);
    applySoundPref(true, false);
  }
}

function renderAlmanacHeader(serverToday, items) {
  const dateEl = document.getElementById('almanac-date-text');
  const epiEl = document.getElementById('almanac-epigram-text');
  const momEl = document.getElementById('positive-momentum-pill');

  const todayStr = serverToday && /^\d{4}-\d{2}-\d{2}$/.test(serverToday) ? serverToday : '2026-12-25';
  const [y, m, d] = todayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const wd = weekdays[dt.getUTCDay()] || '';
  if (dateEl) dateEl.textContent = `${y} 年 ${m} 月 ${d} 日 · ${wd}`;

  const dayOfYear = Math.floor((dt.getTime() - Date.UTC(y, 0, 1)) / 86400000);
  if (epiEl) {
    epiEl.textContent = DAILY_EPIGRAMS[Math.abs(dayOfYear) % DAILY_EPIGRAMS.length];
  }

  if (momEl && Array.isArray(items)) {
    const personal = items.filter((it) => !it.isSample);
    const settled = personal.filter((it) => it.status === 'sparked' || (it.status === 'slotted' && it.presentDate));
    const released = personal.filter((it) => it.status === 'released');
    if (settled.length > 0) {
      const totalDays = settled.reduce((sum, it) => sum + Number(it.elapsedDays || 0), 0);
      momEl.textContent =
        totalDays > 0
          ? `已亲手结清 ${settled.length} 笔 · 跨越 ${totalDays.toLocaleString('zh-CN')} 天`
          : `已亲手兑现 ${settled.length} 笔约定`;
      momEl.classList.remove('hidden');
    } else if (released.length > 0) {
      momEl.textContent = `已轻装放下 ${released.length} 笔旧账`;
      momEl.classList.remove('hidden');
    } else {
      momEl.classList.add('hidden');
      momEl.textContent = '';
    }
  }
}

function getActiveDeckCards() {
  return STORY_DECKS[activeDeck] || STORY_DECKS.daily;
}

function switchStoryDeck(deckKey) {
  if (!STORY_DECKS[deckKey]) return;
  activeDeck = deckKey;
  document.querySelectorAll('.deck-pill[data-deck]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.deck === deckKey);
  });
  resetStoryCards();
}

function syncComposeModeTabs(mode) {
  const isWrite = mode === 'write';
  const btnCards = document.getElementById('btn-mode-cards');
  const btnWrite = document.getElementById('btn-mode-write');
  btnCards?.classList.toggle('is-active', !isWrite);
  btnCards?.setAttribute('aria-selected', !isWrite ? 'true' : 'false');
  btnWrite?.classList.toggle('is-active', isWrite);
  btnWrite?.setAttribute('aria-selected', isWrite ? 'true' : 'false');
}

function openCustomWriteMode(prefillScene = null) {
  if (prefillScene && SCENE_CONFIG[prefillScene]) {
    activeScene = prefillScene;
    const sel = document.getElementById('machine-scene-select');
    if (sel) sel.value = prefillScene;
  }
  syncComposeModeTabs('write');
  document.getElementById('compose-cards-panel')?.classList.add('hidden');
  document.getElementById('compose-custom-panel')?.classList.remove('hidden');
  const cfg = SCENE_CONFIG[activeScene] || SCENE_CONFIG.kinship;
  const input = document.getElementById('machine-quote-input');
  if (input) {
    input.placeholder = cfg.placeholder;
    input.focus();
  }
}

function resetStoryCards() {
  storyCardIndex = 0;
  storyCardDebts = [];
  storyCardHistory = [];
  syncComposeModeTabs('cards');
  document.getElementById('compose-custom-panel')?.classList.add('hidden');
  document.getElementById('compose-cards-panel')?.classList.remove('hidden');
  renderStoryCard();
}

function renderStoryCard() {
  const deck = getActiveDeckCards();
  const stepEl = document.getElementById('card-step-text');
  const prevBtn = document.getElementById('btn-card-prev');
  const dotsEl = document.getElementById('card-progress-dots');
  const earlyBar = document.getElementById('cards-early-bar');
  const earlySummary = document.getElementById('cards-early-summary');
  const earlyBtn = document.getElementById('btn-cards-early-print');
  const tagEl = document.getElementById('story-card-tag');
  const qEl = document.getElementById('story-card-question');
  const choicesEl = document.getElementById('story-card-choices');
  const durEl = document.getElementById('story-card-duration');
  const allGoodEl = document.getElementById('story-card-allgood');
  const okBtn = document.getElementById('btn-card-ok');
  const debtBtn = document.getElementById('btn-card-debt');
  const cardEl = document.getElementById('story-card');
  if (!tagEl || !qEl) return;

  if (prevBtn) {
    prevBtn.classList.toggle('hidden', storyCardIndex <= 0 || storyCardIndex >= deck.length);
  }

  if (dotsEl) {
    dotsEl.innerHTML = deck
      .map((_, i) => {
        let cls = 'progress-dot';
        if (i === storyCardIndex) cls += ' is-current';
        else if (i < storyCardHistory.length) cls += storyCardHistory[i] === 'debt' ? ' is-debt' : ' is-ok';
        return `<span class="${cls}"></span>`;
      })
      .join('');
  }

  const showEarly = storyCardDebts.length > 0 && storyCardIndex < deck.length;
  earlyBar?.classList.toggle('hidden', !showEarly);
  if (earlySummary && showEarly) {
    earlySummary.textContent = `已记下 ${storyCardDebts.length} 件一直拖着的事`;
  }
  if (earlyBtn) {
    earlyBtn.textContent = storyCardDebts.length === 1 ? '直接印出这张小票 →' : `印出这 ${storyCardDebts.length} 件的小票 →`;
  }

  if (cardEl) {
    cardEl.style.animation = 'none';
    void cardEl.offsetWidth;
    cardEl.style.animation = '';
  }

  if (storyCardIndex >= deck.length) {
    if (storyCardDebts.length === 1) {
      const only = storyCardDebts[0];
      runFlipRevealAndPrint({
        id: null,
        isSaved: false,
        isPresetDemo: false,
        title: only.title,
        originQuote: only.quote || only.title,
        originDate: only.originDate,
        category: only.category,
        emotionTag: only.emotionTag,
        elapsedDays: only.elapsedDays,
        isApprox: true,
        status: 'drifting',
        presentDate: null,
        presentNote: null,
        firstStepAction: null,
        sealHash: null,
      });
      return;
    }
    if (storyCardDebts.length >= 2) {
      runAuditFlipAndPrint(storyCardDebts);
      return;
    }
    if (stepEl) stepEl.textContent = `${deck.length} 张已翻完`;
    tagEl.textContent = '一切安好';
    qEl.textContent = `这 ${deck.length} 件事里，你一件都没有亏欠`;
    choicesEl?.classList.add('hidden');
    durEl?.classList.add('hidden');
    allGoodEl?.classList.remove('hidden');
    return;
  }

  const card = deck[storyCardIndex];
  if (stepEl) stepEl.textContent = `第 ${storyCardIndex + 1} / ${deck.length} 张`;
  tagEl.textContent = card.tag;
  qEl.textContent = card.question;
  if (okBtn) okBtn.textContent = card.okLabel;
  if (debtBtn) debtBtn.textContent = card.debtLabel;
  choicesEl?.classList.remove('hidden');
  durEl?.classList.add('hidden');
  allGoodEl?.classList.add('hidden');
}

function finishStoryCardsNow() {
  const deck = getActiveDeckCards();
  if (storyCardDebts.length === 1) {
    storyCardIndex = deck.length;
    renderStoryCard();
  } else if (storyCardDebts.length >= 2) {
    runAuditFlipAndPrint(storyCardDebts);
  }
}

function renderScenePrompts() {
  const cfg = SCENE_CONFIG[activeScene] || SCENE_CONFIG.kinship;
  const input = document.getElementById('machine-quote-input');
  if (input) input.placeholder = cfg.placeholder;
}

function renderAuditChecklist() {
  // Retained safely for backward-compat calls; front door uses the 3 curated 5-card decks.
}

function switchMachineMode(mode) {
  if (mode === 'single') openCustomWriteMode();
  else resetStoryCards();
}

function syncMachineYearOptions(serverToday) {
  const select = document.getElementById('machine-year-select');
  if (!select || !serverToday || !/^\d{4}-\d{2}-\d{2}$/.test(serverToday)) return;
  if (select.dataset.syncedYear === serverToday.slice(0, 4)) return;
  const currentYear = Number(serverToday.slice(0, 4));
  const defaultYear = currentYear - 7;
  const opts = [`<option value="${currentYear}-01">今年年初</option>`];
  for (let y = currentYear - 1; y >= currentYear - 10; y--) {
    opts.push(`<option value="${y}"${y === defaultYear ? ' selected' : ''}>${y} 年</option>`);
  }
  opts.push('<option value="custom">自定义日期…</option>');
  select.innerHTML = opts.join('');
  select.dataset.syncedYear = String(currentYear);
}

function makeSerialCode(receipt, todayStr) {
  const seed = `${receipt.title}|${receipt.originDate}`;
  let acc = 0;
  for (let i = 0; i < seed.length; i++) acc = (acc * 31 + seed.charCodeAt(i)) % 9999;
  const tail = String(1000 + (acc % 9000)).slice(-4);
  return `NO. ${todayStr.replace(/-/g, '')}-${tail}`;
}

function navigateTo(route, { updateHash = true, keepDetail = false } = {}) {
  const next = VALID_ROUTES.includes(route) ? route : 'today';
  if (next !== 'today') {
    flipAnimToken++;
    if (tearResultTimer) {
      clearTimeout(tearResultTimer);
      tearResultTimer = null;
    }
  }
  if (!keepDetail && activeDetailItemId) {
    closeItemDetail();
  }
  currentRoute = next;
  document.querySelectorAll('.nav-item[data-route]').forEach((item) => {
    const active = item.dataset.route === next;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('.mobile-nav-item[data-route]').forEach((item) => {
    item.classList.toggle('is-active', item.dataset.route === next);
  });
  VALID_ROUTES.forEach((r) => {
    document.getElementById(`view-${r}`)?.classList.toggle('is-active', r === next);
  });
  if (updateHash && typeof window !== 'undefined' && window.location && window.location.hash !== `#${next}`) {
    if (window.history && typeof window.history.pushState === 'function') {
      window.history.pushState(null, '', `#${next}`);
    } else {
      window.location.hash = next;
    }
  }
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function openMachineView(resetToCompose = false) {
  navigateTo('today');
  if (resetToCompose) {
    showMachineStage('stage-compose');
    resetStoryCards();
  }
}

function openDrawerView(paneId = 'pane-ledger') {
  switchWorkspace(paneId);
}

function showMachineStage(stageId) {
  flipAnimToken++;
  if (tearResultTimer) {
    clearTimeout(tearResultTimer);
    tearResultTimer = null;
  }
  ['stage-compose', 'stage-flipping', 'stage-receipt', 'stage-audit-receipt'].forEach((id) => {
    document.getElementById(id)?.classList.toggle('hidden', id !== stageId);
  });
}

function renderSavedPeek(items) {
  const peekEl = document.getElementById('machine-saved-peek');
  if (!peekEl) return;
  // Keep first-time front door pure: only display bottom quick-peek when user has personal non-released records
  const personal = items.filter((it) => !it.isSample && it.status !== 'released').slice(0, 3);
  if (personal.length === 0) {
    peekEl.classList.add('hidden');
    peekEl.innerHTML = '';
    return;
  }
  peekEl.innerHTML = `
    <div class="saved-peek-title">
      <span>最近存下的小票（点开可重印）</span>
      <button type="button" class="text-link-quiet" data-open-drawer-peek="1">全部小票 →</button>
    </div>
    <div class="saved-peek-list">
      ${personal
        .map((raw) => {
          const it = getHumanDisplayItem(raw);
          const isDone = it.status === 'sparked' || (it.status === 'slotted' && it.presentDate);
          return `
        <button type="button" class="saved-peek-card" data-peek-item="${escapeHtml(it.id)}">
          <strong style="font-size:0.88rem;line-height:1.35;">${escapeHtml(it.title)}</strong>
          <span class="mono-num" style="font-size:0.76rem;color:${!isDone ? 'var(--cinnabar)' : 'var(--pine)'};white-space:nowrap;">
            ${!isDone ? `已拖 ${it.isApproximateElapsed ? '约 ' : ''}${it.elapsedDays.toLocaleString('zh-CN')} 天` : '已做到'}
          </span>
        </button>`;
        })
        .join('')}
    </div>
  `;
  peekEl.classList.remove('hidden');
}

function renderFulfillAmmunition(receipt) {
  const box = document.getElementById('rcpt-ammo-box');
  if (!box || !receipt) return;
  const ammo = buildFulfillAmmunition(receipt);
  const isSocial = ammo.type === 'social';
  const idx = ((activeAmmoIdx % ammo.cards.length) + ammo.cards.length) % ammo.cards.length;
  const card = ammo.cards[idx];

  box.innerHTML = `
    <div class="single-tip-top">
      <span><span class="single-tip-tone">${escapeHtml(card.tone)}</span> · ${isSocial ? '可直接发微信' : '现成起步建议'} (${idx + 1}/${ammo.cards.length})</span>
      <button type="button" class="text-link-quiet" data-next-ammo="1">换一条 ↻</button>
    </div>
    <p class="single-tip-text">${escapeHtml(card.message)}</p>
    <div class="single-tip-actions">
      ${isSocial ? `<button type="button" class="tip-mini-btn" data-copy-ammo="${idx}">复制发微信</button>` : ''}
      <button type="button" class="tip-mini-btn" data-apply-ammo="${idx}">填入下方第一步</button>
      ${isSocial ? `<button type="button" class="tip-mini-btn" data-ammo-invite="1">导出邀请函图</button>` : ''}
    </div>
  `;
  box.dataset.defaultStep = ammo.defaultConcreteStep;
}

function syncFulfillModeUI() {
  // Single clean card now uses collapsible optional extras; no complex mode tabs needed.
}

function renderReceiptCard(receipt, { justSettled = false } = {}) {
  const todayStr = appState?.serverToday || new Date().toISOString().slice(0, 10);
  const isSettled = Boolean(receipt.status === 'sparked' || (receipt.status === 'slotted' && receipt.presentDate));
  const daysStr = `${receipt.isApprox ? '约 ' : ''}${Number(receipt.elapsedDays || 0).toLocaleString('zh-CN')} 天`;
  const profile = buildSceneReceiptProfile(receipt);

  const paperEl = document.getElementById('receipt-paper');
  const tornEl = document.getElementById('receipt-torn-halves');
  const aftermathEl = document.getElementById('torn-aftermath');
  const actionsDock = document.getElementById('receipt-primary-actions');
  const celebBar = document.getElementById('settled-celebration-bar');

  if (tornEl) {
    tornEl.classList.add('hidden');
    tornEl.style.height = '';
    const leftH = document.getElementById('torn-half-left');
    const rightH = document.getElementById('torn-half-right');
    if (leftH) leftH.innerHTML = '';
    if (rightH) rightH.innerHTML = '';
  }
  aftermathEl?.classList.add('hidden');
  actionsDock?.classList.remove('hidden');
  document.getElementById('rcpt-fulfill-panel')?.classList.add('hidden');
  document.getElementById('rcpt-tear-panel')?.classList.add('hidden');

  if (celebBar) {
    if (justSettled && isSettled) {
      const celebText = document.getElementById('settled-celebration-text');
      if (celebText) {
        celebText.textContent =
          Number(receipt.elapsedDays || 0) > 0
            ? `太棒了！这件拖了 ${daysStr} 的事，今天终于动起来了。`
            : '太棒了！今天说到做到，没有留到「改天」。';
      }
      document.getElementById('btn-celeb-diptych')?.classList.toggle('hidden', !receipt.id);
      celebBar.classList.remove('hidden');
    } else {
      celebBar.classList.add('hidden');
    }
  }

  if (paperEl) {
    paperEl.classList.remove('hidden');
    paperEl.style.animation = 'none';
    void paperEl.offsetWidth;
    paperEl.style.animation = '';
  }

  const storeEl = document.getElementById('rcpt-store-name');
  if (storeEl) storeEl.textContent = profile.storeName;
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

  document.getElementById('rcpt-overdue-label').textContent = isSettled ? '跨 越 等 待' : '已 逾 期';
  const daysEl = document.getElementById('rcpt-overdue-days');
  daysEl.textContent = daysStr;
  daysEl.classList.toggle('is-settled', isSettled);

  // Itemized Scene Breakdown
  document.getElementById('rcpt-equivalents').innerHTML = profile.breakdown
    .map(
      (row) => `
      <li class="receipt-breakdown-row">
        <span class="receipt-breakdown-label">${escapeHtml(row.label)}</span>
        <span class="receipt-breakdown-val mono-num">${escapeHtml(row.value)}</span>
      </li>`
    )
    .join('');

  // Kinship Tail-End note
  const tailNoteEl = document.getElementById('rcpt-tail-note');
  if (tailNoteEl) {
    if (profile.tailEndNote) {
      tailNoteEl.textContent = profile.tailEndNote;
      tailNoteEl.classList.remove('hidden');
    } else {
      tailNoteEl.classList.add('hidden');
    }
  }

  // Diagnosis & Printed 3-min prescription
  const diagEl = document.getElementById('rcpt-diagnosis');
  if (diagEl) diagEl.textContent = profile.diagnosis;
  const rxEl = document.getElementById('rcpt-prescription');
  if (rxEl) {
    rxEl.textContent = isSettled ? '' : `今日建议：${profile.prescription}`;
    rxEl.classList.toggle('hidden', isSettled);
  }

  const settledBlock = document.getElementById('rcpt-settled-block');
  if (isSettled) {
    document.getElementById('rcpt-settled-date').textContent = `已于 ${receipt.presentDate || todayStr} 迈出兑现第一步`;
    document.getElementById('rcpt-settled-note').textContent =
      receipt.presentNote || receipt.firstStepAction || '今天终于没有再说“改天”。';
    settledBlock.classList.remove('hidden');
  } else {
    settledBlock.classList.add('hidden');
  }

  const stampEl = document.getElementById('rcpt-stamp');
  stampEl.className = `receipt-stamp ${isSettled ? 'is-settled' : 'is-overdue'}`;
  stampEl.innerHTML = isSettled
    ? '<span>已 做 到</span><small>终 于 动 手</small>'
    : '<span>还 没 做</span><small>改 天 再 说</small>';
  stampEl.style.animation = 'none';
  void stampEl.offsetWidth;
  stampEl.style.animation = '';

  document.getElementById('rcpt-footer-code').textContent = isSettled
    ? '今天终于没有再说「改天」'
    : '今天迈出 5 分钟，就能当场盖上「已做到」';

  // Update actions below receipt
  const fulfillBtn = document.getElementById('btn-rcpt-fulfill');
  if (fulfillBtn) fulfillBtn.textContent = isSettled ? '补充今天的感受' : '今天就去做';

  const inviteBtn = document.getElementById('btn-rcpt-invite-png');
  if (inviteBtn) inviteBtn.classList.toggle('hidden', !profile.isSocial);

  const storeBtn = document.getElementById('btn-rcpt-store');
  if (storeBtn) {
    storeBtn.textContent = receipt.id ? '在我的小票里查看' : '存进我的小票';
  }

  const diptychBtn = document.getElementById('btn-rcpt-diptych');
  if (diptychBtn) {
    diptychBtn.classList.toggle('hidden', !(isSettled && receipt.id));
  }
}

function renderAuditReceipt(analysis) {
  activeAuditBill = analysis;
  const todayStr = appState?.serverToday || '2026-12-25';
  document.getElementById('audit-rcpt-serial').textContent = `NO. ${todayStr.replace(/-/g, '')}-ALL`;
  document.getElementById('audit-rcpt-date-line').textContent = `核对日期 ${todayStr} · 共 ${analysis.items.length} 件（点任意一行可单独处理）`;

  document.getElementById('audit-rcpt-items').innerHTML = analysis.items
    .map(
      (it, idx) => `
      <li>
        <button type="button" class="audit-bill-row-btn" data-audit-open-idx="${idx}">
          <span>${escapeHtml(it.title)}</span>
          <span class="audit-bill-days mono-num">约 ${it.elapsedDays.toLocaleString('zh-CN')} 天 →</span>
        </button>
      </li>`
    )
    .join('');

  document.getElementById('audit-rcpt-total-days').textContent = `约 ${analysis.totalDays.toLocaleString('zh-CN')} 天`;
  document.getElementById('audit-rcpt-total-years').textContent = `折合 ${analysis.totalSomedayYears} 个「改天年」`;
  document.getElementById('audit-persona-title').textContent = analysis.personaTitle;
  document.getElementById('audit-persona-desc').textContent = analysis.personaDesc;
  document.getElementById('audit-stamp-count').textContent = `共 ${analysis.items.length} 件`;

  const topBtn = document.getElementById('btn-audit-act-top');
  if (topBtn && analysis.topItem) {
    topBtn.textContent = '先做最在意的一件';
  }
  const storeAllBtn = document.getElementById('btn-audit-store-all');
  if (storeAllBtn) {
    storeAllBtn.disabled = false;
    storeAllBtn.textContent = `全部存进我的小票 (${analysis.items.length})`;
  }
}

function runFlipAnimation({ originYear, todayYear, targetDays, eyebrow, onComplete }) {
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reducedMotion || targetDays <= 0) {
    onComplete();
    playStampSound();
    return;
  }

  const eyeEl = document.getElementById('flip-eyebrow-text');
  if (eyeEl && eyebrow) eyeEl.textContent = eyebrow;

  showMachineStage('stage-flipping');
  const myToken = ++flipAnimToken;
  const yearEl = document.getElementById('flip-year-display');
  const daysEl = document.getElementById('flip-days-display');
  const durationMs = 1350;
  const startAt = performance.now();
  let lastShownYear = originYear;

  yearEl.textContent = String(originYear);
  daysEl.textContent = '0';
  playSplitFlapTick();

  const step = (now) => {
    if (myToken !== flipAnimToken) return;
    const rawT = Math.min(1, (now - startAt) / durationMs);
    const eased = 1 - Math.pow(1 - rawT, 3);
    const curYear = Math.round(originYear + (todayYear - originYear) * eased);
    const curDays = Math.round(targetDays * eased);

    if (curYear !== lastShownYear) {
      lastShownYear = curYear;
      playSplitFlapTick();
    }
    yearEl.textContent = String(curYear);
    daysEl.textContent = curDays.toLocaleString('zh-CN');

    if (rawT < 1) {
      requestAnimationFrame(step);
    } else {
      yearEl.textContent = String(todayYear);
      daysEl.textContent = targetDays.toLocaleString('zh-CN');
      setTimeout(() => {
        if (myToken !== flipAnimToken) return;
        onComplete();
        playStampSound();
      }, 210);
    }
  };
  requestAnimationFrame(step);
}

function runFlipRevealAndPrint(receipt) {
  activeReceipt = receipt;
  const todayStr = appState?.serverToday || new Date().toISOString().slice(0, 10);
  const parsed = parseMachineOriginDate(receipt.originDate, todayStr);
  const originYear = parsed.ok ? parsed.originYear : Number(todayStr.slice(0, 4));
  const todayYear = parsed.ok ? parsed.todayYear : Number(todayStr.slice(0, 4));
  const targetDays = receipt.elapsedDays ?? (parsed.ok ? parsed.elapsedDays : 0);

  runFlipAnimation({
    originYear,
    todayYear,
    targetDays,
    eyebrow: '正在核对那句「改天」至今走过的时间',
    onComplete: () => {
      showMachineStage('stage-receipt');
      renderReceiptCard(receipt);
    },
  });
}

function runAuditFlipAndPrint(entries) {
  const analysis = buildTotalBillAnalysis(entries);
  const todayStr = appState?.serverToday || '2026-12-25';
  const todayYear = Number(todayStr.slice(0, 4));

  runFlipAnimation({
    originYear: analysis.earliestYear,
    todayYear,
    targetDays: analysis.totalDays,
    eyebrow: `正在汇总你勾选的 ${entries.length} 句「改天」累计逾期天数`,
    onComplete: () => {
      showMachineStage('stage-audit-receipt');
      renderAuditReceipt(analysis);
    },
  });
}

function triggerTearCeremony(receipt, persistedToDrawer, releaseNote) {
  lastTornSnapshot = { receipt, releaseNote };
  const paperEl = document.getElementById('receipt-paper');
  const tornEl = document.getElementById('receipt-torn-halves');
  const leftHalf = document.getElementById('torn-half-left');
  const rightHalf = document.getElementById('torn-half-right');
  const aftermathEl = document.getElementById('torn-aftermath');
  const aftermathText = document.getElementById('torn-aftermath-text');

  document.getElementById('rcpt-tear-panel')?.classList.add('hidden');
  document.getElementById('receipt-primary-actions')?.classList.add('hidden');

  const measuredHeight = paperEl ? Math.max(360, paperEl.offsetHeight) : 460;
  if (paperEl && tornEl && leftHalf && rightHalf) {
    const cloneLeft = paperEl.cloneNode(true);
    const cloneRight = paperEl.cloneNode(true);
    cloneLeft.removeAttribute('id');
    cloneRight.removeAttribute('id');
    cloneLeft.style.animation = 'none';
    cloneRight.style.animation = 'none';
    cloneLeft.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    cloneRight.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));

    leftHalf.innerHTML = '';
    rightHalf.innerHTML = '';
    leftHalf.appendChild(cloneLeft);
    rightHalf.appendChild(cloneRight);

    tornEl.style.height = `${measuredHeight}px`;
    paperEl.classList.add('hidden');
    tornEl.classList.remove('hidden');
  }

  playPaperRipSound();

  const daysLabel = `${receipt.isApprox ? '约 ' : ''}${Number(receipt.elapsedDays || 0).toLocaleString('zh-CN')} 天`;
  aftermathText.textContent = persistedToDrawer
    ? `这张欠了 ${daysLabel} 的旧欠条已经亲手撕掉并归档进「已撕掉放下」。你不用再为它感到内疚了。`
    : `这张欠了 ${daysLabel} 的旧欠条已经亲手撕掉了。不是每一句「改天」都非做不可——你不用再为它感到内疚了。`;

  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  tearResultTimer = setTimeout(() => {
    tornEl?.classList.add('hidden');
    aftermathEl?.classList.remove('hidden');
  }, reducedMotion ? 20 : 880);
}

// ----------------------------------------------------------------------------
// Four High-DPI Offline Canvas Exporters (Receipt / Total Bill / Invitation / Relief)
// ----------------------------------------------------------------------------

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
  ctx.strokeStyle = '#4a566f';
  ctx.lineWidth = 2;
  ctx.strokeRect(slotX, slotY, slotW, slotH);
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
  ctx.fillStyle = '#f8f9fb';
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
  ctx.rotate(-0.16);
  ctx.fillStyle = 'rgba(248, 249, 251, 0.94)';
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
  ctx.fillStyle = '#1c2230';
  while (cx < barX + barW) {
    const bw = pattern[pi % pattern.length];
    if (pi % 2 === 0 && cx + bw <= barX + barW) ctx.fillRect(cx, barY, bw, 44);
    cx += bw + 3;
    pi++;
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7c889b';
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

// Exporter 1: Itemized Scene Thermal Receipt (1080×1620)
function exportReceiptPng(receipt) {
  const canvas = document.getElementById('receipt-export-canvas');
  if (!canvas || !receipt) return;
  const ctx = canvas.getContext('2d');
  const W = 1080;
  const H = 1620;
  canvas.width = W;
  canvas.height = H;

  const todayStr = appState?.serverToday || new Date().toISOString().slice(0, 10);
  const isSettled = Boolean(receipt.status === 'sparked' || (receipt.status === 'slotted' && receipt.presentDate));
  const daysStr = `${receipt.isApprox ? '约 ' : ''}${Number(receipt.elapsedDays || 0).toLocaleString('zh-CN')} 天`;
  const profile = buildSceneReceiptProfile(receipt);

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

  ctx.fillStyle = '#111622';
  ctx.font = '700 38px "Noto Serif SC", "Songti SC", Georgia, serif';
  y = drawWrappedText(ctx, receipt.title, ix, y, iw, 52, 2);

  if (receipt.originQuote && receipt.originQuote.trim() !== receipt.title.trim()) {
    y += 6;
    ctx.fillStyle = '#556378';
    ctx.font = '400 23px "Noto Serif SC", "Songti SC", Georgia, serif';
    y = drawWrappedText(ctx, receipt.originQuote, ix, y, iw, 34, 2);
  }

  y += 20;
  ctx.fillStyle = '#667387';
  ctx.font = '500 20px sans-serif';
  ctx.fillText('立约时间', ix, y);
  ctx.fillText('核对日期', ix + iw / 2 + 20, y);
  y += 30;
  ctx.fillStyle = '#171c26';
  ctx.font = '700 25px Consolas, monospace';
  ctx.fillText(`${receipt.originDate}${receipt.isApprox ? ' (约)' : ''}`, ix, y);
  ctx.fillText(todayStr, ix + iw / 2 + 20, y);

  y += 28;
  drawReceiptDashedLine(ctx, ix, ix + iw, y);
  y += 48;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#667387';
  ctx.font = '600 22px sans-serif';
  ctx.fillText(isSettled ? '跨  越  等  待' : '已   逾   期', W / 2, y);
  y += 78;
  ctx.fillStyle = isSettled ? '#1d6b52' : '#c2352b';
  ctx.font = '800 76px Consolas, monospace';
  ctx.fillText(daysStr, W / 2, y);
  ctx.textAlign = 'left';

  y += 44;
  ctx.fillStyle = '#7c889b';
  ctx.font = '600 18px Consolas, monospace';
  ctx.fillText('逾期明细账 // TIME COST BREAKDOWN', ix, y);
  y += 34;

  for (const row of profile.breakdown) {
    ctx.fillStyle = '#5a677b';
    ctx.font = '400 23px "Microsoft YaHei UI", sans-serif';
    ctx.fillText(row.label, ix, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#161d29';
    ctx.font = '700 23px Consolas, "Microsoft YaHei UI", monospace';
    ctx.fillText(row.value, ix + iw, y);
    ctx.textAlign = 'left';
    y += 40;
  }

  if (profile.tailEndNote) {
    y += 4;
    ctx.fillStyle = '#f1ede4';
    ctx.fillRect(ix, y - 22, iw, 68);
    ctx.fillStyle = '#a67c2e';
    ctx.fillRect(ix, y - 22, 6, 68);
    ctx.fillStyle = '#4f4124';
    ctx.font = '500 20px "Microsoft YaHei UI", sans-serif';
    drawWrappedText(ctx, profile.tailEndNote, ix + 20, y + 6, iw - 34, 28, 2);
    y += 64;
  }

  y += 8;
  drawReceiptDashedLine(ctx, ix, ix + iw, y);
  y += 38;

  // Diagnosis
  ctx.fillStyle = '#4a5970';
  ctx.font = '700 19px sans-serif';
  ctx.fillText('【心理诊断签】', ix, y);
  y += 30;
  ctx.fillStyle = '#222b3a';
  ctx.font = '400 23px "Noto Serif SC", "Songti SC", Georgia, serif';
  y = drawWrappedText(ctx, profile.diagnosis, ix, y, iw, 33, 2);

  y += 14;
  if (isSettled) {
    ctx.fillStyle = '#1d6b52';
    ctx.font = '700 20px Consolas, sans-serif';
    ctx.fillText(`【已于 ${receipt.presentDate || todayStr} 迈出兑现第一步】`, ix, y);
    y += 32;
    ctx.fillStyle = '#1b3d32';
    ctx.font = '400 23px "Noto Serif SC", "Songti SC", Georgia, serif';
    drawWrappedText(ctx, receipt.presentNote || receipt.firstStepAction || '今天终于没有再说「改天」。', ix, y, iw - 230, 33, 2);
  } else {
    ctx.fillStyle = '#1d6b52';
    ctx.font = '700 19px sans-serif';
    ctx.fillText('【今日 3 分钟结清处方】', ix, y);
    y += 30;
    ctx.fillStyle = '#1b3d32';
    ctx.font = '400 22px "Noto Serif SC", "Songti SC", Georgia, serif';
    drawWrappedText(ctx, profile.prescription, ix, y, iw - 230, 32, 2);
  }

  const footerLineY = py + ph - 138;
  drawThermalStamp(
    ctx,
    ix + iw - 110,
    footerLineY - 72,
    isSettled ? '#1d6b52' : '#c2352b',
    isSettled ? '已 兑 现' : '未 兑 现',
    isSettled ? '终 于 动 手' : '改 天 再 说'
  );
  drawThermalBarcodeFooter(ctx, W, ix, iw, footerLineY, profile.footerNote);

  triggerCanvasDownload(
    canvas,
    `改天欠条-${receipt.originDate}-${Number(receipt.elapsedDays || 0)}天.png`,
    '高清分场景《改天》明细欠条 (.PNG) 已保存。'
  );
}

// Exporter 2: 30-Second Audit Long Supermarket Total Bill (1080 × Adaptive Height)
function exportTotalBillPng(analysis) {
  const canvas = document.getElementById('receipt-export-canvas');
  if (!canvas || !analysis) return;
  const ctx = canvas.getContext('2d');
  const todayStr = appState?.serverToday || '2026-12-25';
  const W = 1080;
  const paperH = Math.max(1380, 960 + analysis.items.length * 76);
  const H = paperH + 190;
  canvas.width = W;
  canvas.height = H;

  const { py, ph, ix, iw } = drawThermalPaperBase(ctx, W, H, paperH);
  let y = py + 70;

  ctx.fillStyle = '#556378';
  ctx.font = '700 22px "Microsoft YaHei UI", Consolas, monospace';
  ctx.fillText('【个人「改天」总清算局】', ix, y);
  ctx.textAlign = 'right';
  ctx.fillText(`NO. ${todayStr.replace(/-/g, '')}-ALL`, ix + iw, y);
  ctx.textAlign = 'left';

  y += 28;
  drawReceiptDashedLine(ctx, ix, ix + iw, y);
  y += 62;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#111622';
  ctx.font = '700 44px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('个人「改天」总账单', W / 2, y);
  y += 38;
  ctx.fillStyle = '#667387';
  ctx.font = '400 22px Consolas, sans-serif';
  ctx.fillText(`核对日期 ${todayStr} · 共勾选 ${analysis.items.length} 笔未兑现事项`, W / 2, y);
  ctx.textAlign = 'left';

  y += 44;
  ctx.fillStyle = '#7c889b';
  ctx.font = '600 18px Consolas, monospace';
  ctx.fillText('未兑现清单 // ITEMIZED SOMEDAY LIST', ix, y);
  y += 36;

  analysis.items.forEach((it, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const titleShort = it.title.length > 22 ? `${it.title.slice(0, 22)}…` : it.title;
    ctx.fillStyle = '#7c889b';
    ctx.font = '600 20px Consolas, monospace';
    ctx.fillText(num, ix, y);
    ctx.fillStyle = '#171c26';
    ctx.font = '500 23px "Microsoft YaHei UI", sans-serif';
    ctx.fillText(titleShort, ix + 40, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c2352b';
    ctx.font = '700 23px Consolas, monospace';
    ctx.fillText(`约 ${it.elapsedDays.toLocaleString('zh-CN')} 天`, ix + iw, y);
    ctx.textAlign = 'left';
    y += 24;
    ctx.strokeStyle = '#dde3ec';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ix, y);
    ctx.lineTo(ix + iw, y);
    ctx.stroke();
    y += 42;
  });

  drawReceiptDashedLine(ctx, ix, ix + iw, y);
  y += 56;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#667387';
  ctx.font = '600 24px sans-serif';
  ctx.fillText('合  计  已  逾  期', W / 2, y);
  y += 88;
  ctx.fillStyle = '#c2352b';
  ctx.font = '800 80px Consolas, monospace';
  ctx.fillText(`约 ${analysis.totalDays.toLocaleString('zh-CN')} 天`, W / 2, y);
  y += 42;
  ctx.fillStyle = '#5b687c';
  ctx.font = '500 22px "Microsoft YaHei UI", sans-serif';
  ctx.fillText(`折合 ${analysis.totalSomedayYears} 个悄悄流走的「改天年」`, W / 2, y);
  ctx.textAlign = 'left';

  y += 38;
  drawReceiptDashedLine(ctx, ix, ix + iw, y);
  y += 44;

  ctx.fillStyle = '#4a5970';
  ctx.font = '700 20px sans-serif';
  ctx.fillText('【你的欠条人格签】', ix, y);
  y += 42;
  ctx.fillStyle = '#141b27';
  ctx.font = '700 32px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(analysis.personaTitle, ix, y);
  y += 40;
  ctx.fillStyle = '#384559';
  ctx.font = '400 23px "Noto Serif SC", "Songti SC", serif';
  drawWrappedText(ctx, analysis.personaDesc, ix, y, iw - 230, 34, 3);

  const footerLineY = py + ph - 142;
  drawThermalStamp(ctx, ix + iw - 110, footerLineY - 76, '#c2352b', '待 核 销', `共 ${analysis.items.length} 笔`);
  drawThermalBarcodeFooter(ctx, W, ix, iw, footerLineY, '无需一次性还清 · 今晚挑最轻的一笔开始核销');

  triggerCanvasDownload(
    canvas,
    `个人改天总账单-${analysis.items.length}笔-${analysis.totalDays}天.png`,
    '《个人改天总账单》超市长小票 (.PNG) 已保存，可直接分享！'
  );
}

// Exporter 3: Warm Postcard "今日兑现邀请函" (1080×1350, for Kinship / Bond)
function exportInvitationCardPng(receipt) {
  const canvas = document.getElementById('receipt-export-canvas');
  if (!canvas || !receipt) return;
  const ctx = canvas.getContext('2d');
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;

  const todayStr = appState?.serverToday || '2026-12-25';
  const cleanTitle = getShortCleanTitle(receipt.title);
  const daysStr = `${receipt.isApprox ? '约 ' : ''}${Number(receipt.elapsedDays || 0).toLocaleString('zh-CN')} 天`;
  const isKin = (receipt.category || guessCategoryFromText(receipt.title)) === 'kinship';

  // Warm cream cotton paper background
  ctx.fillStyle = '#f6f1e7';
  ctx.fillRect(0, 0, W, H);
  // Subtle archival double brass frame
  ctx.strokeStyle = '#a67c2e';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, W - 96, H - 96);
  ctx.strokeStyle = 'rgba(166, 124, 46, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(66, 66, W - 132, H - 132);

  // Kicker
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8a6421';
  ctx.font = '600 24px Consolas, "Microsoft YaHei UI", monospace';
  ctx.fillText('A SMALL INVITATION // 今日兑现邀请函', W / 2, 165);

  ctx.strokeStyle = '#c8b080';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(420, 198);
  ctx.lineTo(660, 198);
  ctx.stroke();

  // Headline
  ctx.fillStyle = '#1c2433';
  ctx.font = '700 48px "Noto Serif SC", "Songti SC", Georgia, serif';
  ctx.fillText(isKin ? '不想再把陪伴留在「下次」了' : '不想再把重逢留在「改天」了', W / 2, 305);

  // Highlighted Promise Box
  ctx.fillStyle = '#efe7d8';
  ctx.fillRect(118, 375, W - 236, 235);
  ctx.strokeStyle = '#c8b080';
  ctx.lineWidth = 2;
  ctx.strokeRect(118, 375, W - 236, 235);

  ctx.fillStyle = '#8a6421';
  ctx.font = '600 22px sans-serif';
  ctx.fillText(`挂在心里 ${daysStr} 的那句约定`, W / 2, 430);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#141b27';
  ctx.font = '700 38px "Noto Serif SC", "Songti SC", serif';
  drawWrappedText(ctx, `「${cleanTitle}」`, 164, 498, W - 328, 54, 2);

  // Warm Message Body
  ctx.fillStyle = '#3c4654';
  ctx.font = '400 30px "Noto Serif SC", "Songti SC", serif';
  const bodyText = isKin
    ? `从 ${receipt.originDate} 到今天（${todayStr}），居然已经悄悄走过了 ${daysStr}。趁现在天气和时间都刚好，这周末方便一起吃顿饭、或者打一通不赶时间的视频吗？`
    : `从 ${receipt.originDate} 到今天（${todayStr}），一转眼已经过去了 ${daysStr}。最近如果得空，挑个周末一起吃顿饭、喝杯咖啡叙叙旧吧——时间你定，我来安排。`;
  drawWrappedText(ctx, bodyText, 128, 700, W - 256, 52, 5);

  // Emerald Seal on bottom right
  drawThermalStamp(ctx, W - 220, 1055, '#1d6b52', '今 日 赴 约', '不 再 改 天');

  // Footer gentle note
  ctx.fillStyle = '#7b6d54';
  ctx.font = '400 24px "Microsoft YaHei UI", sans-serif';
  ctx.fillText('不用回很长，回一个「好」或者发个有空的日子就行。', 128, 1065);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#9a8c74';
  ctx.font = '500 20px Consolas, monospace';
  ctx.fillText(`发自《改天 · 欠条机》 · ${todayStr}`, W / 2, H - 108);
  ctx.textAlign = 'left';

  triggerCanvasDownload(
    canvas,
    `今日兑现邀请函-${todayStr}.png`,
    '温暖版「今日兑现邀请函」(.PNG) 已保存，可以直接发给家人或老友啦！'
  );
}

// Exporter 4: Minimalist Midnight "已放过自己 · 释怀签" (1080×1350)
function exportReliefCardPng(snapshot, releaseNote) {
  const canvas = document.getElementById('receipt-export-canvas');
  if (!canvas || !snapshot) return;
  const ctx = canvas.getContext('2d');
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;

  const todayStr = appState?.serverToday || '2026-12-25';
  const daysStr = `${snapshot.isApprox ? '约 ' : ''}${Number(snapshot.elapsedDays || 0).toLocaleString('zh-CN')} 天`;

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#131b2c');
  grad.addColorStop(1, '#0c111c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(212, 169, 83, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(52, 52, W - 104, H - 104);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#d4a953';
  ctx.font = '600 24px Consolas, monospace';
  ctx.fillText('PERMISSION TO LET GO // 已放过自己 · 释怀签', W / 2, 175);

  ctx.fillStyle = '#f2f5fa';
  ctx.font = '700 44px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(`今天亲手撕掉了一张欠了 ${daysStr} 的旧账`, W / 2, 290);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fillRect(118, 370, W - 236, 200);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(118, 370, W - 236, 200);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fb0c9';
  ctx.font = '400 22px sans-serif';
  ctx.fillText(`已注销旧念头 · 立于 ${snapshot.originDate}`, 160, 428);
  ctx.fillStyle = '#e5ebf4';
  ctx.font = '600 34px "Noto Serif SC", "Songti SC", serif';
  drawWrappedText(ctx, snapshot.title, 160, 488, W - 320, 48, 2);

  ctx.fillStyle = '#d4a953';
  ctx.font = '600 22px sans-serif';
  ctx.fillText('告别理由', 128, 668);
  ctx.fillStyle = '#dbe3f0';
  ctx.font = '400 30px "Noto Serif SC", "Songti SC", serif';
  drawWrappedText(ctx, releaseNote || '时过境迁，今天正式放过自己，不再内耗。', 128, 725, W - 256, 50, 4);

  ctx.strokeStyle = 'rgba(212, 169, 83, 0.3)';
  ctx.beginPath();
  ctx.moveTo(128, 1020);
  ctx.lineTo(W - 128, 1020);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#a5b3c7';
  ctx.font = '400 28px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('你不必把过去的每一句随口承诺，都背成余生的债。', W / 2, 1110);
  ctx.fillStyle = '#6f7e96';
  ctx.font = '500 20px Consolas, monospace';
  ctx.fillText(`REMAINDER · 正式放下于 ${todayStr}`, W / 2, 1225);
  ctx.textAlign = 'left';

  triggerCanvasDownload(canvas, `已放过自己-释怀签-${todayStr}.png`, '「已放过自己」释怀签 (.PNG) 已保存。');
}

// ----------------------------------------------------------------------------
// Deep Drawer Bridge Renderers (The Tail End & Procrastination Profile)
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
      : `按还能健康陪伴 <strong>${remainingYears} 年</strong>、每年当面相聚 <strong>${visits} 天</strong> 算：你和 TA 这一生剩下的面对面时光，总共只剩 <strong class="mono-num" style="color:var(--cinnabar);font-size:1.25rem;">${remainingDays.toLocaleString('zh-CN')} 天</strong>（如果你 18 岁后离家生活，你们这一生超过 <strong class="mono-num">${passedPercent}%</strong> 的面对面其实已经过完了）。`;

  const dotsEl = document.getElementById('tail-end-dots');
  const maxDots = 360;
  const shown = Math.min(remainingDays, maxDots);
  const parts = [];
  for (let i = 0; i < shown; i++) parts.push('<span class="tail-dot" aria-hidden="true"></span>');
  if (remainingDays > maxDots) {
    parts.push(`<span class="tail-dot is-extra mono-num">+${(remainingDays - maxDots).toLocaleString('zh-CN')} 天</span>`);
  }
  dotsEl.innerHTML = parts.join('');
}

// ----------------------------------------------------------------------------
// Quiet Top Reminder Guard (Kept minimal & non-intrusive; hidden for samples)
// ----------------------------------------------------------------------------

function renderTopReminders(items, serverToday) {
  const todayMs = utcMidnightMs(serverToday);
  const drawerCountBadge = document.getElementById('drawer-count-badge');
  if (drawerCountBadge) drawerCountBadge.textContent = String(items.length);

  const dueItems = items
    .filter((it) => !it.isSample && it.status === 'slotted' && it.reviewDueDate && /^\d{4}-\d{2}-\d{2}$/.test(it.reviewDueDate))
    .map((it) => ({
      item: it,
      daysLeft: Math.round((utcMidnightMs(it.reviewDueDate) - todayMs) / 86400000),
    }))
    .filter((entry) => entry.daysLeft <= 7)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const dueBanner = document.getElementById('due-reminder-banner');
  if (!dueBanner) return;
  if (dueItems.length > 0) {
    const first = dueItems[0];
    const statusText =
      first.daysLeft < 0
        ? `已超过验收日 ${Math.abs(first.daysLeft)} 天`
        : first.daysLeft === 0
          ? '今天就是验收日'
          : `还有 ${first.daysLeft} 天到期验收`;
    const isFirstSealed = Boolean(first.item.sealHash);
    dueBanner.innerHTML = `
      <div>
        <strong style="color:var(--cinnabar-deep);">到期验收提醒（共 ${dueItems.length} 件）：</strong>
        「${escapeHtml(first.item.title)}」${statusText}（验收日 ${escapeHtml(first.item.reviewDueDate)}）。
      </div>
      <button type="button" class="btn btn-cinnabar btn-jump-due" data-id="${escapeHtml(first.item.id)}" data-mode="${isFirstSealed ? 'verdict' : 'slot'}">
        ${isFirstSealed ? '立即对照复盘' : '去完善并锁定字据'}
      </button>
    `;
    dueBanner.classList.remove('hidden');
  } else {
    dueBanner.classList.add('hidden');
  }
}

// ----------------------------------------------------------------------------
// Render Ledger Items, Workbenches & Multi-Milestone Timeline
// ----------------------------------------------------------------------------

function buildWorkbenchHtml(item) {
  if (!activeWorkbench || activeWorkbench.itemId !== item.id) return '';
  const mode = activeWorkbench.mode;
  const isSealed = Boolean(item.sealHash);
  if (item.status === 'released' && !(isSealed && mode === 'verdict')) return '';
  if (isSealed && (mode === 'slot' || mode === 'edit')) return '';
  if (!isSealed && mode === 'verdict') return '';
  if (mode === 'edit' && (item.status !== 'drifting' || Boolean(item.presentDate))) return '';
  if (mode === 'milestone' && (item.status === 'drifting' || item.status === 'released')) return '';

  if (mode === 'edit') {
    const displayItem = getHumanDisplayItem(item);
    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.55rem;font-family:var(--font-serif);">修改小票内容</h4>
        <form class="form-workbench-edit" data-item-id="${escapeHtml(item.id)}">
          <div class="form-grid">
            <div class="field-group">
              <label>这件事是什么？</label>
              <input name="title" type="text" required maxlength="120" value="${escapeHtml(displayItem.title)}" />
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
              <label>说起的大概时间（如 2021 或 2019-12-25）</label>
              <input name="originDate" type="text" required value="${escapeHtml(item.originDate)}" />
            </div>
          </div>
          <input name="emotionTag" type="hidden" value="${escapeHtml(item.emotionTag || '')}" />
          <div class="field-group">
            <label>当时的原话或想法</label>
            <textarea name="originQuote" required>${escapeHtml(displayItem.originQuote)}</textarea>
          </div>
          <div class="form-grid">
            <div class="field-group">
              <label>补充或更换当年旧照片（可选）</label>
              <input name="originPhoto" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" />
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
          <div class="interceptor-alert hidden wb-error" role="alert"></div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary">保存修改</button>
            <button type="button" class="btn btn-quiet btn-close-wb">取消</button>
          </div>
        </form>
      </div>
    `;
  }

  if (mode === 'spark') {
    const displayItem = getHumanDisplayItem(item);
    const todayVal = item.presentDate || appState.serverToday;
    const lockedFirstStep = Boolean(item.sealHash);
    const lockedPresentDate = Boolean(item.presentDate);
    const ammo = buildFulfillAmmunition(displayItem);
    const prefillStep = displayItem.firstStepAction || ammo.defaultConcreteStep;

    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.4rem;font-family:var(--font-serif);">${item.presentDate ? '补充今天的感受或照片' : '今天就迈出第一步'}</h4>
        <p class="field-hint" style="margin:0 0 0.85rem;">
          不用一口气全部做完，今天做完这一小步就能盖上「已做到」印章。
        </p>
        <form class="form-workbench-spark" data-item-id="${escapeHtml(item.id)}" data-sealed="${lockedFirstStep ? '1' : '0'}" data-date-locked="${lockedPresentDate ? '1' : '0'}">
          <div class="field-group">
            <label>今天要做的小事（已帮你写好，可直接改）</label>
            <input name="firstStepAction" type="text" ${lockedFirstStep ? 'readonly style="opacity:0.7;"' : 'required data-concrete-check="1"'} value="${escapeHtml(prefillStep)}" placeholder="例如：今晚 8 点发一条语音约好周末见面" />
            <span class="field-hint live-slogan-tip"></span>
          </div>
          <div class="field-group">
            <label>做完后的感受（可选，留给以后翻看）</label>
            <textarea name="presentNote" placeholder="写一两句真实的感受，比如：其实拨通那一刻特别轻松……">${escapeHtml(item.presentNote || '')}</textarea>
          </div>
          <div class="form-grid">
            <div class="field-group" style="margin-bottom:0;">
              <label>记录日期</label>
              <input name="presentDate" type="date" ${lockedPresentDate ? 'readonly style="opacity:0.7;"' : ''} value="${escapeHtml(todayVal)}" />
            </div>
            <div class="field-group" style="margin-bottom:0;">
              <label>传一张今天的照片（可选，可做前后对比图）</label>
              <input name="presentPhoto" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" />
            </div>
          </div>
          <div class="interceptor-alert hidden wb-error" role="alert"></div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;margin-top:0.9rem;">
            <button type="submit" class="btn-pine-action" data-launch-timer="0">${item.presentDate ? '保存感受' : '盖上「已做到」印章'}</button>
            <button type="submit" class="btn" data-launch-timer="1">先开 5 分钟倒计时去做</button>
            <button type="button" class="btn btn-quiet btn-close-wb">取消</button>
          </div>
        </form>
      </div>
    `;
  }

  if (mode === 'milestone') {
    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.4rem;font-family:var(--font-serif);">记一句新进展或新照片</h4>
        <p class="field-hint" style="margin:0 0 0.8rem;">
          每次多向前走了一步，都可以顺手留下一条带日期和照片的小记录。
        </p>
        <form class="form-workbench-milestone" data-item-id="${escapeHtml(item.id)}">
          <div class="form-grid">
            <div class="field-group">
              <label>日期</label>
              <input name="date" type="date" required value="${escapeHtml(appState.serverToday)}" />
            </div>
            <div class="field-group">
              <label>配一张新照片（可选）</label>
              <input name="media" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" />
            </div>
          </div>
          <div class="field-group">
            <label>今天的新进展或感受</label>
            <textarea name="note" required placeholder="比如：周末真的回家学做了红烧带鱼，比想象中简单很多……"></textarea>
          </div>
          <div class="interceptor-alert hidden wb-error" role="alert"></div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary">存下这条记录</button>
            <button type="button" class="btn btn-quiet btn-close-wb">取消</button>
          </div>
        </form>
      </div>
    `;
  }

  if (mode === 'slot') {
    const rules = appState.rules || [];
    const defaultSlot = activeWorkbench.preferredSlot || item.slotIndex || '';
    const dueVal = item.reviewDueDate || defaultDueDatePlusDays(14);
    const rulesChecklist =
      rules.length === 0
        ? `<p class="field-hint" style="margin:0;">你的「拖延自查表」目前是空的，可直接提交。</p>`
        : rules
            .map(
              (r) => `
            <label class="preflight-check-item">
              <input type="checkbox" name="ackRule" value="${escapeHtml(r.id)}" required />
              <span><strong>留意借口「${escapeHtml(r.excusePattern)}」</strong> —— 如果发现 <em>${escapeHtml(r.redFlagSignal)}</em>，就立刻：${escapeHtml(r.hardInterceptor)}</span>
            </label>`
            )
            .join('');

    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.45rem;font-family:var(--font-serif);">占一个大事名额 · 立下不可改口的字据</h4>
        <p class="field-hint" style="margin:0 0 0.85rem;">
          提交后会用 SHA-256 指纹锁定这份字据，以后不能偷偷改口，到期只能回来写复盘结果。
        </p>
        <form class="form-workbench-slot" data-item-id="${escapeHtml(item.id)}">
          <div class="preflight-box">
            <strong style="font-size:0.84rem;display:block;margin-bottom:0.35rem;">开干前先打勾自查（来自你的「拖延自查表」）：</strong>
            ${rulesChecklist}
          </div>

          <div class="form-grid">
            <div class="field-group">
              <label>今天立刻动手的第一步是什么？</label>
              <input name="firstStepAction" type="text" required data-concrete-check="1" value="${escapeHtml(item.firstStepAction || '')}" placeholder="写一个今晚就能干完的具体动作" />
              <span class="field-hint live-slogan-tip"></span>
            </div>
            <div class="field-group">
              <label>放进第几个名额？（1 ~ ${appState.computation.totalOpusSlots}，留空自动分配）</label>
              <input name="slotIndex" type="text" value="${escapeHtml(defaultSlot)}" placeholder="留空自动选第一个空名额" />
            </div>
          </div>

          <div class="field-group">
            <label>为了腾出时间做它，我明确暂停或放弃哪件不重要的事？</label>
            <input name="killList" type="text" required data-concrete-check="1" value="${escapeHtml(item.killList || '')}" placeholder="例如：停掉可有可无的支线任务，睡前两小时不再刷短视频" />
            <span class="field-hint live-slogan-tip"></span>
          </div>

          <div class="field-group">
            <label>说句真话：我之前一直拖着它，心里到底在怕什么？</label>
            <input name="fearTruth" type="text" required data-concrete-check="1" value="${escapeHtml(item.fearTruth || '')}" placeholder="例如：怕认真做完后发现结果一般，所以一直躲在“还没准备好”后面" />
            <span class="field-hint live-slogan-tip"></span>
          </div>

          <div class="form-grid">
            <div class="field-group">
              <label>怎么算做成？（写一个到期看得见的验收标准）</label>
              <input name="falsifiableMilestone" type="text" required data-concrete-check="1" value="${escapeHtml(item.falsifiableMilestone || '')}" placeholder="例如：14 天内做出能跑通的第一个版本并拿给别人试用" />
              <span class="field-hint live-slogan-tip"></span>
            </div>
            <div class="field-group">
              <label>哪天回来验收？（保存后可导出手机日历提醒）</label>
              <input name="reviewDueDate" type="date" required value="${escapeHtml(dueVal)}" />
            </div>
          </div>

          <details class="optional-details">
            <summary>可选增强：自估把握度与止损触发线（防沉没成本死扛）</summary>
            <div class="form-grid" style="margin-top:0.75rem;margin-bottom:0;">
              <div class="field-group" style="margin-bottom:0;">
                <label style="display:flex;align-items:center;gap:0.4rem;">
                  <input name="enableConfidence" type="checkbox" class="enable-conf-chk" ${item.confidencePercent != null ? 'checked' : ''} />
                  <span>记录此刻把握度：<span class="mono-num conf-val-out">${item.confidencePercent ?? 60}%</span></span>
                </label>
                <input name="confidencePercent" type="range" min="0" max="100" step="1" value="${item.confidencePercent ?? 60}" class="conf-slider-live" />
              </div>
              <div class="field-group" style="margin-bottom:0;">
                <label>止损触发线（留空则不设）</label>
                <input name="killCriteria" type="text" data-concrete-check="1" value="${escapeHtml(item.killCriteria || '')}" placeholder="例如：如果到期仍未跑出第一组真实数据，就承认方向不对并止损" />
                <span class="field-hint live-slogan-tip"></span>
              </div>
            </div>
          </details>

          <div class="interceptor-alert hidden wb-error" role="alert"></div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
            <button type="submit" class="btn btn-cinnabar">确认占名额并锁定字据</button>
            <button type="button" class="btn btn-quiet btn-close-wb">取消</button>
          </div>
        </form>
      </div>
    `;
  }

  if (mode === 'verdict') {
    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.45rem;font-family:var(--font-serif);">到期对照复盘</h4>
        <p class="field-hint" style="margin:0 0 0.85rem;">
          当初立下的字据原封不动保留；这里追加你今天的真实检验结果，留给未来的自己对照。
        </p>
        <form class="form-workbench-verdict" data-item-id="${escapeHtml(item.id)}">
          <div class="field-group">
            <label>最后结果怎么样？</label>
            <select name="outcome">
              <option value="fulfilled">按约做到了</option>
              <option value="pivoted">方向有变，清醒调整</option>
              <option value="honest_miss">没做到，如实记录原因</option>
            </select>
          </div>
          <div class="field-group">
            <label>对照当时写下的恐惧和标准，现在的真实复盘</label>
            <textarea name="reflection" required placeholder="做到了什么？卡在了哪里？如果重来一次会怎么改？"></textarea>
          </div>
          <div class="interceptor-alert hidden wb-error" role="alert"></div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary">记入复盘记录</button>
            <button type="button" class="btn btn-quiet btn-close-wb">取消</button>
          </div>
        </form>
      </div>
    `;
  }

  if (mode === 'release') {
    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.45rem;font-family:var(--font-serif);">正式放下，不再内耗</h4>
        <p class="field-hint" style="margin:0 0 0.85rem;">
          不是每一句“改天”都非做不可。承认它已经不再适合现在的自己，把被占用的心力和名额腾出来。
        </p>
        <form class="form-workbench-release" data-item-id="${escapeHtml(item.id)}">
          <div class="field-group">
            <label>写一句告别的理由</label>
            <textarea name="releaseNote" required placeholder="例如：那是前几年的执念，谢谢它陪过我一阵子，今天正式放下。">${escapeHtml(item.releaseNote || '')}</textarea>
          </div>
          <div class="interceptor-alert hidden wb-error" role="alert"></div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary">确认放下并归档</button>
            <button type="button" class="btn btn-quiet btn-close-wb">取消</button>
          </div>
        </form>
      </div>
    `;
  }

  return '';
}

function buildDiptychHtml(rawItem) {
  const item = getHumanDisplayItem(rawItem);
  const { nodes, left, right } = getSelectedPair(item);
  const showDiptych = nodes.length >= 2 || Boolean(item.originMediaUrl);
  if (!showDiptych) return '';

  if (!right) {
    const pastBgStyle = left.mediaUrl ? `background-image: url('${escapeHtml(left.mediaUrl)}');` : '';
    return `
      <div class="diptych-frame">
        <div class="diptych-header">
          <span>当年留下的记忆 · ${escapeHtml(item.originDate)}</span>
          <span>点下方「今天就去做」补上今天的新照，就能生成前后对比图</span>
        </div>
        <div class="diptych-stage" style="height:260px;">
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
          <span>任选两个时间点对比：</span>
          <select class="diptych-select-left" data-item-id="${escapeHtml(item.id)}" aria-label="选择左侧对比节点">
            ${nodes.map((n) => `<option value="${escapeHtml(n.key)}" ${n.key === left.key ? 'selected' : ''}>${escapeHtml(n.label)}</option>`).join('')}
          </select>
          <span>↔</span>
          <select class="diptych-select-right" data-item-id="${escapeHtml(item.id)}" aria-label="选择右侧对比节点">
            ${nodes.map((n) => `<option value="${escapeHtml(n.key)}" ${n.key === right.key ? 'selected' : ''}>${escapeHtml(n.label)}</option>`).join('')}
          </select>
        </div>`
      : '';

  return `
    <div class="diptych-frame" data-diptych-id="${escapeHtml(item.id)}">
      <div class="diptych-header">
        <span>前后对比 · 相隔 <strong class="mono-num" style="color:var(--brass-bright);">${isApprox ? '约 ' : ''}${spanDays.toLocaleString('zh-CN')}</strong> 天</span>
        <button type="button" class="btn btn-brass btn-preview-diptych" style="padding:0.25rem 0.7rem;font-size:0.78rem;" data-print-id="${escapeHtml(item.id)}">
          保存对比图 (.PNG)
        </button>
      </div>
      ${nodePickersHtml}
      <div class="diptych-stage">
        <div class="diptych-layer diptych-past" style="${pastBgStyle}">
          <div class="diptych-overlay-scrim"></div>
          <span class="diptych-stamp">${escapeHtml(left.stamp)}</span>
          <div class="diptych-layer-content">
            <p class="diptych-caption">${escapeHtml(left.text)}</p>
          </div>
        </div>
        <div class="diptych-layer diptych-present" style="${presentBgStyle} clip-path: inset(0 0 0 48%);">
          <div class="diptych-overlay-scrim" style="background:linear-gradient(180deg, rgba(14,35,31,0.48) 0%, rgba(11,26,23,0.86) 100%);"></div>
          <span class="diptych-stamp" style="align-self:flex-end;">${escapeHtml(right.stamp)}</span>
          <div class="diptych-layer-content" style="align-self:flex-end;text-align:right;">
            <p class="diptych-caption">${escapeHtml(right.text)}</p>
          </div>
        </div>
      </div>
      <div class="diptych-slider-row">
        <span>← 往左拖看从前</span>
        <input type="range" class="diptych-curtain-range" min="0" max="100" value="52" aria-label="拖动对比前后时间点" />
        <span>往右拖看现在 →</span>
      </div>
    </div>
  `;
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

function getVisualStatus(item) {
  if (item.status === 'released') return 'released';
  if (item.status === 'sparked' || (item.status === 'slotted' && item.presentDate)) return 'sparked';
  return 'drifting';
}

function filterAndSortItems(items, filter = 'all', query = '', sortMode = 'overdue') {
  let list;
  if (filter === 'all') {
    list = [...items];
  } else if (filter === 'pending') {
    list = items.filter((it) => getVisualStatus(it) === 'drifting');
  } else if (filter === 'done') {
    list = items.filter((it) => getVisualStatus(it) === 'sparked');
  } else {
    list = items.filter((it) => it.status === filter);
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
    list.sort((a, b) => {
      const relDiff = (a.status === 'released' ? 1 : 0) - (b.status === 'released' ? 1 : 0);
      if (relDiff !== 0) return relDiff;
      const dayDiff = Number(b.elapsedDays || 0) - Number(a.elapsedDays || 0);
      if (dayDiff !== 0) return dayDiff;
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
  }
  return list;
}

function formatItemStatusShort(item) {
  const vs = getVisualStatus(item);
  if (vs === 'released') return '已撕掉';
  if (vs === 'sparked') return `已做到${item.presentDate ? ` · ${item.presentDate}` : ''}`;
  return `还没做 · 已拖 ${item.isApproximateElapsed ? '约 ' : ''}${item.elapsedDays.toLocaleString('zh-CN')} 天`;
}

function renderLedger(items) {
  const sampleBanner = document.getElementById('sample-banner');
  const sampleItemCount = items.filter((it) => it.isSample).length;
  sampleBanner?.classList.toggle('hidden', sampleItemCount === 0);
  const sampleTextEl = document.getElementById('sample-banner-text');
  if (sampleTextEl && sampleItemCount > 0) {
    sampleTextEl.textContent = `下面有 ${sampleItemCount} 张示范小票，帮你先看看效果，随时可以一键清空。`;
  }

  const pendingCnt = items.filter((it) => getVisualStatus(it) === 'drifting').length;
  const doneCnt = items.filter((it) => getVisualStatus(it) === 'sparked').length;
  const releasedCnt = items.filter((it) => it.status === 'released').length;
  const setCnt = (id, n) => {
    const el = document.getElementById(id);
    if (el) el.textContent = n > 0 ? String(n) : '';
  };
  setCnt('cnt-all', items.length);
  setCnt('cnt-pending', pendingCnt);
  setCnt('cnt-done', doneCnt);
  setCnt('cnt-released', releasedCnt);

  const filtered = filterAndSortItems(items, currentFilter, searchQuery, sortBy);
  const statsEl = document.getElementById('ledger-stats-summary');
  if (statsEl) {
    statsEl.textContent =
      filtered.length === items.length ? `共 ${items.length} 张` : `找到 ${filtered.length} / ${items.length} 张`;
  }

  const listEl = document.getElementById('ledger-list');
  if (!listEl) return;

  if (filtered.length === 0) {
    const hasFilterOrSearch = currentFilter !== 'all' || Boolean(searchQuery.trim());
    if (hasFilterOrSearch && items.length > 0) {
      listEl.innerHTML = `
        <div class="empty-ledger-box">
          <svg class="empty-svg" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/><path d="M8 11h6"/>
          </svg>
          <p style="font-family:var(--font-serif);font-size:1.1rem;margin:0 0 0.4rem;">没找到符合条件的小票</p>
          <p class="field-hint" style="margin:0 0 1rem;">换个关键词试试，或切回「全部」看看。</p>
          <button type="button" class="btn btn-primary" id="btn-empty-clear-filter">查看全部小票</button>
        </div>
      `;
      document.getElementById('btn-empty-clear-filter')?.addEventListener('click', () => {
        searchQuery = '';
        currentFilter = 'all';
        const searchEl = document.getElementById('ledger-search-input');
        if (searchEl) searchEl.value = '';
        document.querySelectorAll('.filter-pill[data-filter]').forEach((p) => p.classList.toggle('is-active', p.dataset.filter === 'all'));
        if (appState) renderLedger(appState.items);
      });
      return;
    }

    listEl.innerHTML = `
      <div class="empty-ledger-box">
        <svg class="empty-svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M9 8h6M9 12h4"/>
        </svg>
        <p style="font-family:var(--font-serif);font-size:1.12rem;margin:0 0 0.4rem;">这里还是空的</p>
        <p class="field-hint" style="margin:0 0 1.1rem;">去「今天」翻几张卡，或者写下第一句你一直拖着的事吧。</p>
        <div style="display:flex;gap:0.55rem;flex-wrap:wrap;justify-content:center;">
          <button type="button" class="btn btn-primary" id="btn-empty-to-today">去翻卡测一测</button>
          <button type="button" class="btn" id="btn-empty-salvage">+ 自己写一句</button>
        </div>
      </div>
    `;
    document.getElementById('btn-empty-to-today')?.addEventListener('click', () => openMachineView(true));
    document.getElementById('btn-empty-salvage')?.addEventListener('click', () => {
      navigateTo('today');
      showMachineStage('stage-compose');
      openCustomWriteMode();
    });
    return;
  }

  listEl.innerHTML = filtered
    .map((raw) => {
      const item = getHumanDisplayItem(raw);
      const vs = getVisualStatus(item);
      const sampleBadge = item.isSample ? `<span class="sample-tag">示范</span>` : '';
      const statusText = formatItemStatusShort(item);
      const excerptText =
        vs === 'released' && item.releaseNote
          ? `告别理由：${item.releaseNote}`
          : item.presentNote
            ? `感受：${item.presentNote}`
            : item.firstStepAction
              ? `打算做的第一步：${item.firstStepAction}`
              : item.originQuote;
      const thumbUrl = item.presentMediaUrl || item.originMediaUrl || null;

      return `
        <article id="item-card-${escapeHtml(item.id)}" class="master-card status-${escapeHtml(vs)}" data-open-detail="${escapeHtml(item.id)}" tabindex="0" role="button" aria-label="查看小票：${escapeHtml(item.title)}">
          <div class="master-cat-icon is-${escapeHtml(vs)}">
            ${getCategorySvg(item.category)}
          </div>
          <div class="master-card-body">
            <div class="master-card-top">
              <span class="status-line status-text-${escapeHtml(vs)}">
                <span class="status-dot is-${escapeHtml(vs)}" aria-hidden="true"></span>
                ${escapeHtml(statusText)}
              </span>
              ${sampleBadge}
              <span class="field-hint mono-num">起于 ${escapeHtml(item.originDate)}</span>
            </div>
            <h3 class="master-card-title">${escapeHtml(item.title)}</h3>
            <p class="master-card-excerpt">${escapeHtml(excerptText)}</p>
          </div>
          ${thumbUrl ? `<img class="master-card-thumb" src="${escapeHtml(thumbUrl)}" alt="" loading="lazy" />` : ''}
          <div class="master-card-right">
            ${
              vs !== 'released'
                ? `<button type="button" class="icon-only-btn btn-reprint-receipt" data-id="${escapeHtml(item.id)}" title="印出热敏小票" aria-label="印出热敏小票">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
                  </button>`
                : ''
            }
            <svg class="master-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </div>
        </article>
      `;
    })
    .join('');
}

function openItemDetail(itemId, wbMode = null, preferredSlot = null) {
  if (!appState) return;
  const item = appState.items.find((it) => it.id === itemId);
  if (!item) return;
  activeDetailItemId = itemId;
  if (wbMode) {
    activeWorkbench = { itemId, mode: wbMode, ...(preferredSlot ? { preferredSlot } : {}) };
  } else if (activeWorkbench?.itemId !== itemId) {
    activeWorkbench = null;
  }
  document.getElementById('detail-drawer-backdrop')?.classList.remove('hidden');
  renderDetailDrawer();
}

function closeItemDetail() {
  activeDetailItemId = null;
  activeWorkbench = null;
  document.getElementById('detail-drawer-backdrop')?.classList.add('hidden');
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
  const vs = getVisualStatus(item);
  const isSealed = Boolean(item.sealHash);
  const canEditDraft = item.status === 'drifting' && !isSealed && !item.presentDate;
  const canRunFocusTimer = vs !== 'released' && Boolean(item.firstStepAction);
  const hasDiptychPair = buildComparisonNodes(item).length >= 2;

  if (pillEl) {
    pillEl.className = `detail-status-pill is-${vs}`;
    pillEl.textContent = formatItemStatusShort(item);
  }

  const metaParts = [
    CATEGORY_LABELS[item.category] || '生活小事',
    `起于 ${item.originDate}`,
    `距今 ${formatDaysHuman(item.elapsedDays, item.isApproximateElapsed)}`,
  ];

  // Clean Consumer Action Bar: MAX 3 clear primary actions, zero geek clutter!
  const primaryActions = [];
  if (vs === 'drifting') {
    primaryActions.push(`<button type="button" class="btn-pine-action btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="spark">今天就去做</button>`);
    primaryActions.push(`<button type="button" class="btn btn-reprint-receipt" data-id="${escapeHtml(item.id)}">印出热敏小票</button>`);
    primaryActions.push(`<button type="button" class="btn btn-quiet btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="release">不想做了，撕掉</button>`);
  } else if (vs === 'sparked') {
    const nextMode = item.presentNote ? 'milestone' : 'spark';
    primaryActions.push(`<button type="button" class="btn btn-primary btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="${nextMode}">记一句新感受 / 传照片</button>`);
    if (hasDiptychPair) {
      primaryActions.push(`<button type="button" class="btn btn-preview-diptych" data-print-id="${escapeHtml(item.id)}">生成前后对比图</button>`);
    }
    primaryActions.push(`<button type="button" class="btn btn-reprint-receipt" data-id="${escapeHtml(item.id)}">印出已做到小票</button>`);
  }

  // Quiet secondary text links (never competing with the 3 main actions)
  const secondaryLinks = [];
  if (canRunFocusTimer) {
    secondaryLinks.push(`<button type="button" class="text-link-quiet btn-open-focus" data-id="${escapeHtml(item.id)}">开 5 分钟专注计时</button>`);
  }
  if (canEditDraft) {
    secondaryLinks.push(`<button type="button" class="text-link-quiet btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="edit">修改内容</button>`);
  }
  if (vs === 'sparked') {
    secondaryLinks.push(`<button type="button" class="text-link-quiet btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="release">撕掉放下</button>`);
  }
  if (!isSealed || item.isSample) {
    secondaryLinks.push(`<button type="button" class="text-link-quiet btn-delete-item" data-id="${escapeHtml(item.id)}">删除这条记录</button>`);
  }

  const notesCells = [];
  if (item.firstStepAction) notesCells.push(`<div class="covenant-cell"><strong>迈出的第一步</strong><span>${escapeHtml(item.firstStepAction)}</span></div>`);
  if (item.presentNote) notesCells.push(`<div class="covenant-cell"><strong>做完后的感受</strong><span>${escapeHtml(item.presentNote)}</span></div>`);

  const releaseHtml =
    vs === 'released' && item.releaseNote
      ? `<div class="detail-section-label">放下的理由</div>
         <div class="covenant-cell"><strong>告别的话</strong><span>${escapeHtml(item.releaseNote)}</span></div>`
      : '';

  const milestonesHtml =
    item.milestones && item.milestones.length > 0
      ? `<div class="detail-section-label">后续记录 (${item.milestones.length})</div>
         <div class="milestone-timeline-list">
           ${[...item.milestones]
             .sort((a, b) => a.date.localeCompare(b.date))
             .map(
               (m) => `
             <div>
               <div class="milestone-node-date">${escapeHtml(m.date)}</div>
               <div style="font-size:0.86rem;">${escapeHtml(m.note)}</div>
               ${m.mediaUrl ? `<img class="milestone-thumb" src="${escapeHtml(m.mediaUrl)}" alt="配图" />` : ''}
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

    <blockquote class="detail-quote-block">「${escapeHtml(item.originQuote)}」</blockquote>

    ${buildDiptychHtml(rawItem)}

    ${primaryActions.length > 0 ? `<div class="detail-action-grid">${primaryActions.join('')}</div>` : ''}

    ${buildWorkbenchHtml(rawItem)}

    ${releaseHtml}
    ${notesCells.length > 0 ? `<div class="detail-section-label">行动与感受</div><div class="covenant-grid">${notesCells.join('')}</div>` : ''}
    ${milestonesHtml}

    ${secondaryLinks.length > 0 ? `<div class="detail-secondary-links">${secondaryLinks.join('')}</div>` : ''}
  `;
}

// ----------------------------------------------------------------------------
// Quiet 5 / 15 / 25-Min Focus Timer + Soft Synthesized Chime
// ----------------------------------------------------------------------------

function playGentleChime() {
  if (!soundEnabled || !document.getElementById('chk-focus-sound')?.checked) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.14 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 1.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 1.2);
    });
  } catch { /* audio optional */ }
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
}

function openFocusTimer(item, minutes = 15, autoStart = false) {
  stopFocusInterval();
  focusTimer.itemId = item.id;
  focusTimer.totalSec = minutes * 60;
  focusTimer.remainingSec = minutes * 60;
  document.getElementById('focus-modal-title').textContent = item.title;
  document.getElementById('focus-action-text').textContent = `当下只做这一件事：${item.firstStepAction || '迈出推迟已久的第一步'}`;
  document.querySelectorAll('[data-focus-min]').forEach((b) => {
    b.classList.toggle('is-active', Number(b.dataset.focusMin) === minutes);
  });
  renderFocusTimer();
  document.getElementById('focus-timer-modal').classList.remove('hidden');
  if (autoStart) toggleFocusTimerRunning();
}

function toggleFocusTimerRunning() {
  if (focusTimer.running) {
    stopFocusInterval();
    renderFocusTimer();
    return;
  }
  if (focusTimer.remainingSec <= 0) focusTimer.remainingSec = focusTimer.totalSec;
  focusTimer.running = true;
  renderFocusTimer();
  focusTimer.intervalId = setInterval(() => {
    focusTimer.remainingSec = Math.max(0, focusTimer.remainingSec - 1);
    renderFocusTimer();
    if (focusTimer.remainingSec <= 0) {
      stopFocusInterval();
      renderFocusTimer();
      playGentleChime();
      showToast('破冰计时完成！点「我做完了，立刻记下进展」写下此刻感受吧。');
    }
  }, 1000);
}

// ----------------------------------------------------------------------------
// P1-4: High-DPI Diptych Preview Modal (Landscape 16:10 / Portrait 9:16 + Privacy Mask)
// ----------------------------------------------------------------------------

function loadImageElement(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 6) {
  const chars = Array.from(String(text || ''));
  let line = '';
  let lineCount = 0;
  for (let i = 0; i < chars.length; i++) {
    const testLine = line + chars[i];
    if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
      lineCount++;
      if (lineCount >= maxLines) {
        ctx.fillText(`${line.slice(0, -1)}…`, x, y);
        return y + lineHeight;
      }
      ctx.fillText(line, x, y);
      line = chars[i];
      y += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

function drawCoverImage(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (img.width - sw) / 2;
  const sy = (img.height - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

async function renderDiptychCanvas() {
  const rawItem = appState?.items.find((it) => it.id === previewState.itemId);
  if (!rawItem) return null;
  const item = getHumanDisplayItem(rawItem);
  const { left, right } = getSelectedPair(item);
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

  ctx.fillStyle = '#0f1828';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#a67c2e';
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 32, W - 64, H - 64);

  ctx.fillStyle = '#d4a953';
  ctx.font = '600 24px Consolas, monospace';
  ctx.fillText('REMAINDER // 跨时空前后对比纪念卡', 68, 92);

  if (!previewState.hideTitle) {
    ctx.fillStyle = '#eef2f7';
    ctx.font = isPortrait
      ? '700 44px "Noto Serif SC", "Songti SC", Georgia, serif'
      : '700 42px "Noto Serif SC", "Songti SC", Georgia, serif';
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

    ctx.fillStyle = '#d4a953';
    ctx.font = '600 23px Consolas, monospace';
    ctx.fillText(stamp, x + 34, y + 50);

    if (!hidePrivate) {
      ctx.fillStyle = '#f2f6fb';
      ctx.font = '400 30px "Noto Serif SC", "Songti SC", Georgia, serif';
      drawWrappedText(ctx, captionText, x + 34, y + h - 220, w - 68, 46, 4);
    }
  };

  if (isPortrait) {
    const px = 68;
    const pw = W - 136;
    const ph = 680;
    drawPanel(pastImg, px, 270, pw, ph, '#182338', '#314566', 'rgba(12,18,30,0.58)', left.stamp, left.text);
    drawPanel(presentImg, px, 1080, pw, ph, '#142b27', '#d4a953', 'rgba(11,27,24,0.56)', right.stamp, right.text);

    // Center horizontal time-bridge band
    const bx = 290;
    const by = 970;
    const bw = 500;
    const bh = 90;
    ctx.fillStyle = '#0f1828';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = '#d4a953';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9fb0c9';
    ctx.font = '500 20px sans-serif';
    ctx.fillText('跨 越 时 间 差', W / 2, by + 33);
    ctx.fillStyle = '#d4a953';
    ctx.font = '700 32px Consolas, monospace';
    ctx.fillText(daysText, W / 2, by + 72);
    ctx.textAlign = 'left';
  } else {
    const panelY = 225;
    const panelH = 640;
    const panelW = 706;
    drawPanel(pastImg, 68, panelY, panelW, panelH, '#182338', '#314566', 'rgba(12,18,30,0.62)', left.stamp, left.text);
    drawPanel(presentImg, 826, panelY, panelW, panelH, '#142b27', '#d4a953', 'rgba(11,27,24,0.60)', right.stamp, right.text);

    const bw = 240;
    const bh = 86;
    const bx = (W - bw) / 2;
    const by = panelY + panelH / 2 - bh / 2;
    ctx.fillStyle = '#0f1828';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = '#d4a953';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9fb0c9';
    ctx.font = '500 18px sans-serif';
    ctx.fillText('跨 越 时 间 差', W / 2, by + 30);
    ctx.fillStyle = '#d4a953';
    ctx.font = '700 28px Consolas, monospace';
    ctx.fillText(daysText, W / 2, by + 66);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#9fb0c9';
  ctx.font = '400 20px Consolas, monospace';
  const footerY = H - 72;
  const leftFooter = hidePrivate
    ? '剩下的额度 · REMAINDER（隐私脱敏分享版）'
    : item.sealHash
      ? `SHA-256: ${item.sealHash.slice(0, 32)}…`
      : `ARCHIVE: ${item.id.slice(0, 18)}`;
  ctx.fillText(leftFooter, 68, footerY);
  if (!isPortrait) {
    ctx.fillText(`保存于 ${appState.serverToday}`, 1320, footerY);
  }
  return { canvas, filename: `REMAINDER-对比-${left.date}-至-${right.date}-${previewState.ratio}.png` };
}

async function openDiptychPreview(itemId) {
  previewState.itemId = itemId;
  document.getElementById('diptych-preview-modal').classList.remove('hidden');
  await renderDiptychCanvas();
}

// ----------------------------------------------------------------------------
// State Orchestration & Event Wiring
// ----------------------------------------------------------------------------

function applyState(nextState) {
  appState = nextState;
  syncMachineYearOptions(appState.serverToday);
  renderAlmanacHeader(appState.serverToday, appState.items);
  renderScenePrompts();
  renderTailEndWidget();
  renderTopReminders(appState.items, appState.serverToday);
  renderSavedPeek(appState.items);
  renderLedger(appState.items);
  if (activeDetailItemId) {
    renderDetailDrawer();
  }
  if (activeReceipt?.id) {
    const fresh = appState.items.find((it) => it.id === activeReceipt.id);
    if (fresh && fresh.status !== 'released') {
      activeReceipt = buildReceiptFromItem(fresh);
    }
  }
}

function switchWorkspace(paneId) {
  if (paneId === 'pane-slots' || paneId === 'pane-rules') {
    navigateTo('life');
  } else if (paneId === 'pane-vault') {
    navigateTo('archive');
  } else {
    navigateTo('ledger');
  }
}

function bindEvents() {
  // Global live anti-slogan & confidence slider listener
  document.addEventListener('input', (e) => {
    const target = e.target;
    if (target instanceof HTMLElement && target.dataset.concreteCheck === '1') {
      const tip = target.closest('.field-group, .rcpt-field')?.querySelector('.live-slogan-tip');
      const warn = checkVaguePhrasesLocally(target.value);
      if (tip) tip.textContent = warn;
      if (target.id === 'rcpt-fulfill-action') {
        document.getElementById('btn-rcpt-rewrite')?.classList.toggle('hidden', !warn);
      }
    }
    if (target instanceof HTMLInputElement && target.classList.contains('conf-slider-live')) {
      const group = target.closest('.field-group');
      const out = group?.querySelector('.conf-val-out');
      if (out) out.textContent = `${target.value}%`;
      const chk = group?.querySelector('.enable-conf-chk');
      if (chk instanceof HTMLInputElement) chk.checked = true;
    }
  });

  // ==========================================================================
  // Mature App Shell Navigation, Theme/Sound Preferences & Keyboard Shortcuts
  // ==========================================================================

  document.getElementById('btn-brand-home')?.addEventListener('click', () => openMachineView(true));
  document.getElementById('btn-mobile-brand')?.addEventListener('click', () => openMachineView(true));

  const openNewReceiptFlow = () => {
    navigateTo('today');
    showMachineStage('stage-compose');
    openCustomWriteMode();
  };
  document.getElementById('btn-quick-new')?.addEventListener('click', openNewReceiptFlow);
  document.getElementById('btn-mobile-new')?.addEventListener('click', openNewReceiptFlow);
  document.getElementById('btn-ledger-add')?.addEventListener('click', openNewReceiptFlow);

  document.querySelectorAll('.nav-item[data-route], .mobile-nav-item[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.route));
  });

  // Theme & Sound Preferences (Sidebar + Mobile Topbar + Settings Card)
  document.getElementById('btn-theme-cycle')?.addEventListener('click', () => cycleTheme());
  document.getElementById('btn-mobile-theme')?.addEventListener('click', () => cycleTheme());
  document.querySelectorAll('.theme-opt-btn[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme(btn.dataset.setTheme, true));
  });
  document.getElementById('btn-sound-toggle')?.addEventListener('click', () => applySoundPref(!soundEnabled, true));
  document.getElementById('chk-pref-sound')?.addEventListener('change', (e) => applySoundPref(e.target.checked, true));

  // Hash & History Navigation
  if (typeof window !== 'undefined') {
    const syncRouteFromHash = () => {
      const h = (window.location?.hash || '').replace(/^#/, '');
      if (VALID_ROUTES.includes(h) && h !== currentRoute) {
        navigateTo(h, { updateHash: false });
      }
    };
    window.addEventListener('hashchange', syncRouteFromHash);
    window.addEventListener('popstate', syncRouteFromHash);
  }

  // Global Keyboard Shortcuts (Quiet power-user convenience: Esc / N)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (activeDetailItemId) {
        closeItemDetail();
        return;
      }
      const focusModal = document.getElementById('focus-timer-modal');
      if (focusModal && !focusModal.classList.contains('hidden')) {
        stopFocusInterval();
        focusModal.classList.add('hidden');
        return;
      }
      const previewModal = document.getElementById('diptych-preview-modal');
      if (previewModal && !previewModal.classList.contains('hidden')) {
        previewModal.classList.add('hidden');
      }
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;

    if (e.key === '/') {
      e.preventDefault();
      navigateTo('ledger');
      requestAnimationFrame(() => {
        const searchEl = document.getElementById('ledger-search-input');
        if (searchEl) {
          searchEl.focus();
          searchEl.select();
        }
      });
    } else if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      requestAnimationFrame(() => openNewReceiptFlow());
    }
  });

  // ==========================================================================
  // View 1: Today — Clear 2-Mode Switch + 3 Decks with Undo + Minimal Writer
  // ==========================================================================

  document.getElementById('btn-mode-cards')?.addEventListener('click', () => {
    syncComposeModeTabs('cards');
    document.getElementById('compose-custom-panel')?.classList.add('hidden');
    document.getElementById('compose-cards-panel')?.classList.remove('hidden');
  });
  document.getElementById('btn-mode-write')?.addEventListener('click', () => openCustomWriteMode());

  document.querySelectorAll('.deck-pill[data-deck]').forEach((btn) => {
    btn.addEventListener('click', () => switchStoryDeck(btn.dataset.deck));
  });

  // 5-Card Flip Interactions + Instant Undo (← 上一张)
  document.getElementById('btn-card-prev')?.addEventListener('click', () => {
    if (storyCardIndex <= 0) return;
    const prevAction = storyCardHistory.pop();
    if (prevAction === 'debt' && storyCardDebts.length > 0) {
      storyCardDebts.pop();
    }
    storyCardIndex = Math.max(0, storyCardIndex - 1);
    renderStoryCard();
  });
  document.getElementById('btn-card-ok')?.addEventListener('click', () => {
    storyCardHistory.push('ok');
    storyCardIndex++;
    renderStoryCard();
  });
  document.getElementById('btn-card-debt')?.addEventListener('click', () => {
    document.getElementById('story-card-choices')?.classList.add('hidden');
    document.getElementById('story-card-duration')?.classList.remove('hidden');
  });
  document.getElementById('btn-card-back-choice')?.addEventListener('click', () => {
    document.getElementById('story-card-duration')?.classList.add('hidden');
    document.getElementById('story-card-choices')?.classList.remove('hidden');
  });
  document.querySelectorAll('.duration-pill[data-card-years]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const deck = getActiveDeckCards();
      const card = deck[storyCardIndex];
      if (!card) return;
      const yrs = Number(btn.dataset.cardYears) || 3;
      const todayStr = appState?.serverToday || '2026-12-25';
      const originYr = String(Math.max(1990, Number(todayStr.slice(0, 4)) - yrs));
      const parsed = parseMachineOriginDate(originYr, todayStr);
      storyCardHistory.push('debt');
      storyCardDebts.push({
        id: card.id,
        title: card.title,
        quote: card.quote,
        category: card.category,
        emotionTag: card.excuse,
        yearsAgo: yrs,
        originDate: originYr,
        elapsedDays: parsed.ok ? parsed.elapsedDays : yrs * 365,
        isApprox: true,
      });
      storyCardIndex++;
      renderStoryCard();
    });
  });
  document.getElementById('btn-cards-early-print')?.addEventListener('click', () => finishStoryCardsNow());
  document.getElementById('btn-allgood-restart')?.addEventListener('click', () => {
    const nextIdx = (DECK_ORDER.indexOf(activeDeck) + 1) % DECK_ORDER.length;
    switchStoryDeck(DECK_ORDER[nextIdx]);
  });
  document.getElementById('btn-allgood-write')?.addEventListener('click', () => openCustomWriteMode());

  // Settled Celebration Bar Buttons
  document.getElementById('btn-celeb-save-png')?.addEventListener('click', () => {
    if (activeReceipt) exportReceiptPng(activeReceipt);
  });
  document.getElementById('btn-celeb-diptych')?.addEventListener('click', async () => {
    if (activeReceipt?.id) await openDiptychPreview(activeReceipt.id);
  });
  document.getElementById('btn-celeb-done')?.addEventListener('click', () => {
    showMachineStage('stage-compose');
    resetStoryCards();
  });

  // Minimal Custom Writer Interactions
  const sceneSelect = document.getElementById('machine-scene-select');
  sceneSelect?.addEventListener('change', () => {
    activeScene = sceneSelect.value;
    renderScenePrompts();
  });

  document.getElementById('btn-shuffle-prompts')?.addEventListener('click', () => {
    const cfg = SCENE_CONFIG[activeScene] || SCENE_CONFIG.kinship;
    const p = cfg.prompts[promptPageIndex % cfg.prompts.length];
    promptPageIndex++;
    const input = document.getElementById('machine-quote-input');
    const yearSel = document.getElementById('machine-year-select');
    const customIn = document.getElementById('machine-custom-date');
    const todayYear = Number((appState?.serverToday || '2026-12-25').slice(0, 4));
    const targetYr = String(Math.max(todayYear - 10, todayYear - p.yearsAgo));
    if (input) {
      input.value = getShortCleanTitle(p.title);
      input.dataset.originQuoteHint = p.quote;
      activeExcuse = p.excuse || '';
      input.focus();
    }
    if (yearSel && Array.from(yearSel.options).some((o) => o.value === targetYr)) {
      yearSel.value = targetYr;
      customIn?.classList.add('hidden');
    }
  });

  const yearSelect = document.getElementById('machine-year-select');
  const customDateInput = document.getElementById('machine-custom-date');
  yearSelect?.addEventListener('change', () => {
    const isCustom = yearSelect.value === 'custom';
    customDateInput?.classList.toggle('hidden', !isCustom);
    if (isCustom) customDateInput?.focus();
  });

  document.getElementById('form-receipt-input')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const errEl = document.getElementById('machine-input-error');
    errEl?.classList.add('hidden');

    const inputEl = document.getElementById('machine-quote-input');
    const quote = inputEl.value.trim();
    if (!quote) {
      errEl.textContent = '先写一句你一直拖到今天的「改天」，或点下方随机填一句。';
      errEl.classList.remove('hidden');
      return;
    }
    const rawDate = yearSelect.value === 'custom' ? customDateInput.value.trim() : yearSelect.value;
    const todayStr = appState?.serverToday || new Date().toISOString().slice(0, 10);
    const parsed = parseMachineOriginDate(rawDate, todayStr);
    if (!parsed.ok) {
      errEl.textContent = parsed.reason;
      errEl.classList.remove('hidden');
      return;
    }

    const hintQuote = inputEl.dataset.originQuoteHint || '';
    const useQuote = hintQuote && quote.length >= 6 ? hintQuote : quote;
    inputEl.dataset.originQuoteHint = '';
    const chosenScene = sceneSelect?.value || guessCategoryFromText(quote);

    runFlipRevealAndPrint({
      id: null,
      isSaved: false,
      isPresetDemo: false,
      title: quote,
      originQuote: useQuote,
      originDate: parsed.dateStr,
      category: chosenScene,
      emotionTag: activeExcuse || null,
      elapsedDays: parsed.elapsedDays,
      isApprox: parsed.isApprox,
      status: 'drifting',
      presentDate: null,
      presentNote: null,
      firstStepAction: null,
      sealHash: null,
    });
  });

  // Total Bill Receipt Actions (Click any row to open that single receipt!)
  document.getElementById('audit-rcpt-items')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-audit-open-idx]');
    if (!btn || !activeAuditBill?.items) return;
    const t = activeAuditBill.items[Number(btn.dataset.auditOpenIdx)];
    if (!t) return;
    activeReceipt = {
      id: null,
      isSaved: false,
      isPresetDemo: false,
      title: t.title,
      originQuote: t.quote || t.title,
      originDate: t.originDate,
      category: t.category,
      emotionTag: t.emotionTag || null,
      elapsedDays: t.elapsedDays,
      isApprox: true,
      status: 'drifting',
      presentDate: null,
      presentNote: null,
      firstStepAction: null,
      sealHash: null,
    };
    showMachineStage('stage-receipt');
    renderReceiptCard(activeReceipt);
  });

  document.getElementById('btn-audit-save-png')?.addEventListener('click', () => {
    if (activeAuditBill) exportTotalBillPng(activeAuditBill);
  });

  document.getElementById('btn-audit-act-top')?.addEventListener('click', () => {
    if (!activeAuditBill?.topItem) return;
    const t = activeAuditBill.topItem;
    activeReceipt = {
      id: null,
      isSaved: false,
      isPresetDemo: false,
      title: t.title,
      originQuote: t.quote || t.title,
      originDate: t.originDate,
      category: t.category,
      emotionTag: t.emotionTag || null,
      elapsedDays: t.elapsedDays,
      isApprox: true,
      status: 'drifting',
      presentDate: null,
      presentNote: null,
      firstStepAction: null,
      sealHash: null,
    };
    showMachineStage('stage-receipt');
    renderReceiptCard(activeReceipt);
    document.getElementById('btn-rcpt-fulfill')?.click();
  });

  document.getElementById('btn-audit-store-all')?.addEventListener('click', async (e) => {
    if (!activeAuditBill?.items?.length) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = '正在存入…';
    try {
      let latestState = appState;
      const existingTitles = new Set((appState?.items || []).map((it) => it.title));
      let added = 0;
      for (const entry of activeAuditBill.items) {
        if (existingTitles.has(entry.title)) continue;
        latestState = await apiRequest('/api/items', {
          method: 'POST',
          body: {
            title: entry.title,
            category: entry.category,
            originDate: entry.originDate,
            originQuote: entry.quote || entry.title,
            ...(entry.emotionTag ? { emotionTag: entry.emotionTag } : {}),
          },
        });
        existingTitles.add(entry.title);
        added++;
      }
      if (latestState) applyState(latestState);
      btn.textContent = added > 0 ? `已存入账本 (+${added})` : '已在账本中';
      showToast(added > 0 ? `已把 ${added} 笔「改天」存进时光账本。` : '这些欠条已在你的时光账本里了。');
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '收进时光账本';
      showToast(err.message, true);
    }
  });

  document.getElementById('btn-audit-redo')?.addEventListener('click', () => {
    showMachineStage('stage-compose');
    resetStoryCards();
  });
  document.getElementById('btn-audit-to-single')?.addEventListener('click', () => {
    showMachineStage('stage-compose');
    openCustomWriteMode();
  });

  // Quiet bottom saved-peek clicks
  document.getElementById('machine-saved-peek')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-drawer-peek]')) {
      openDrawerView('pane-ledger');
      return;
    }
    const card = e.target.closest('[data-peek-item]');
    if (!card || !appState) return;
    const item = appState.items.find((it) => it.id === card.dataset.peekItem);
    if (item) runFlipRevealAndPrint(buildReceiptFromItem(item));
  });

  // Receipt Actions: Save PNG / Invitation PNG / Relief PNG / Store / New
  document.getElementById('btn-rcpt-save-png')?.addEventListener('click', () => {
    if (activeReceipt) exportReceiptPng(activeReceipt);
  });

  document.getElementById('btn-rcpt-invite-png')?.addEventListener('click', () => {
    if (activeReceipt) exportInvitationCardPng(activeReceipt);
  });

  document.getElementById('btn-save-relief-png')?.addEventListener('click', () => {
    if (lastTornSnapshot) exportReliefCardPng(lastTornSnapshot.receipt, lastTornSnapshot.releaseNote);
  });

  document.getElementById('btn-rcpt-store')?.addEventListener('click', async () => {
    if (!activeReceipt) return;
    if (activeReceipt.id) {
      const targetId = activeReceipt.id;
      navigateTo('ledger');
      currentFilter = 'all';
      document.querySelectorAll('.filter-pill[data-filter]').forEach((p) => p.classList.toggle('is-active', p.dataset.filter === 'all'));
      if (appState) renderLedger(appState.items);
      openItemDetail(targetId);
      return;
    }
    try {
      const nextState = await apiRequest('/api/items', {
        method: 'POST',
        body: {
          title: activeReceipt.title,
          category: activeReceipt.category || 'self',
          originDate: activeReceipt.originDate,
          originQuote: activeReceipt.originQuote || activeReceipt.title,
          ...(activeReceipt.emotionTag ? { emotionTag: activeReceipt.emotionTag } : {}),
        },
      });
      const created = nextState.items[nextState.items.length - 1];
      applyState(nextState);
      if (created) {
        activeReceipt = buildReceiptFromItem(created);
        document.getElementById('btn-rcpt-store').textContent = '在账本中查看';
      }
      showToast('已收进你的本地时光账本。');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById('btn-rcpt-new')?.addEventListener('click', () => {
    showMachineStage('stage-compose');
    resetStoryCards();
  });

  document.getElementById('btn-after-tear-new')?.addEventListener('click', () => {
    showMachineStage('stage-compose');
    resetStoryCards();
  });

  document.getElementById('btn-rcpt-diptych')?.addEventListener('click', async () => {
    if (activeReceipt?.id) await openDiptychPreview(activeReceipt.id);
  });

  // Single-Tip Cycle + Copy / Apply / Invite inside Fulfill Card
  document.getElementById('rcpt-ammo-box')?.addEventListener('click', async (e) => {
    if (!activeReceipt) return;
    if (e.target.closest('[data-next-ammo]')) {
      activeAmmoIdx++;
      renderFulfillAmmunition(activeReceipt);
      return;
    }
    if (e.target.closest('[data-ammo-invite]')) {
      exportInvitationCardPng(activeReceipt);
      return;
    }
    const ammo = buildFulfillAmmunition(activeReceipt);
    const copyBtn = e.target.closest('[data-copy-ammo]');
    if (copyBtn) {
      const card = ammo.cards[Number(copyBtn.dataset.copyAmmo)];
      if (card) {
        try {
          if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(card.message);
          showToast('已复制话术！打开微信直接粘贴发出去吧。');
        } catch {
          showToast('话术已就绪，可直接复制发送。');
        }
        const actionInput = document.getElementById('rcpt-fulfill-action');
        if (actionInput && !actionInput.readOnly) actionInput.value = card.step;
      }
      return;
    }
    const applyBtn = e.target.closest('[data-apply-ammo]');
    if (applyBtn) {
      const card = ammo.cards[Number(applyBtn.dataset.applyAmmo)];
      const actionInput = document.getElementById('rcpt-fulfill-action');
      if (card && actionInput && !actionInput.readOnly) {
        actionInput.value = card.step;
        document.querySelector('#form-rcpt-fulfill .live-slogan-tip').textContent = '';
        document.getElementById('btn-rcpt-rewrite')?.classList.add('hidden');
        actionInput.focus();
      }
    }
  });

  // Gentle 1-Click Slogan Rewriter
  document.getElementById('btn-rcpt-rewrite')?.addEventListener('click', () => {
    const actionInput = document.getElementById('rcpt-fulfill-action');
    const ammoBox = document.getElementById('rcpt-ammo-box');
    if (actionInput && !actionInput.readOnly) {
      actionInput.value = ammoBox?.dataset.defaultStep || '今晚 8 点前花 5 分钟完成这件事的最小第一步并记录进展';
      document.querySelector('#form-rcpt-fulfill .live-slogan-tip').textContent = '';
      document.getElementById('btn-rcpt-rewrite')?.classList.add('hidden');
      actionInput.focus();
    }
  });

  // Receipt Action: Fulfill panel toggle & submit (auto-prefills safe concrete step for 1-tap simplicity!)
  document.getElementById('btn-rcpt-fulfill')?.addEventListener('click', () => {
    if (!activeReceipt) return;
    document.getElementById('rcpt-tear-panel')?.classList.add('hidden');
    const panel = document.getElementById('rcpt-fulfill-panel');
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    if (willOpen) {
      activeAmmoIdx = 0;
      renderFulfillAmmunition(activeReceipt);
      const ammo = buildFulfillAmmunition(activeReceipt);
      const actionInput = document.getElementById('rcpt-fulfill-action');
      const noteInput = document.getElementById('rcpt-fulfill-note');
      const pastPhotoField = document.getElementById('rcpt-fulfill-past-photo')?.closest('.rcpt-field');
      const existingItem = activeReceipt.id ? appState?.items.find((it) => it.id === activeReceipt.id) : null;
      const canAttachOriginPhoto = !existingItem || (existingItem.status === 'drifting' && !existingItem.sealHash && !existingItem.presentDate);
      pastPhotoField?.classList.toggle('hidden', !canAttachOriginPhoto);
      actionInput.readOnly = Boolean(existingItem?.sealHash);
      if (activeReceipt.firstStepAction) actionInput.value = activeReceipt.firstStepAction;
      else if (!actionInput.value.trim()) actionInput.value = ammo.defaultConcreteStep;
      if (activeReceipt.presentNote && !noteInput.value) noteInput.value = activeReceipt.presentNote;
      document.querySelector('#form-rcpt-fulfill .live-slogan-tip').textContent = '';
      document.getElementById('btn-rcpt-rewrite')?.classList.add('hidden');
      document.getElementById('rcpt-fulfill-error')?.classList.add('hidden');
      panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });
  document.getElementById('btn-close-fulfill')?.addEventListener('click', () => {
    document.getElementById('rcpt-fulfill-panel')?.classList.add('hidden');
  });

  document.getElementById('form-rcpt-fulfill')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeReceipt) return;
    const errBox = document.getElementById('rcpt-fulfill-error');
    errBox.classList.add('hidden');
    const launchTimer = e.submitter?.dataset?.launchTimer === '1';

    try {
      const actionText = document.getElementById('rcpt-fulfill-action').value.trim();
      const noteText = document.getElementById('rcpt-fulfill-note').value.trim();
      const pastFile = document.getElementById('rcpt-fulfill-past-photo')?.files?.[0] || null;
      const nowFile = document.getElementById('rcpt-fulfill-now-photo')?.files?.[0] || null;
      const [originMediaDataUrl, presentMediaDataUrl] = await Promise.all([
        readFileAsDataUrl(pastFile),
        readFileAsDataUrl(nowFile),
      ]);

      let itemId = activeReceipt.id;
      let latestState = appState;

      if (!itemId) {
        latestState = await apiRequest('/api/items', {
          method: 'POST',
          body: {
            title: activeReceipt.title,
            category: activeReceipt.category || 'self',
            originDate: activeReceipt.originDate,
            originQuote: activeReceipt.originQuote || activeReceipt.title,
            ...(activeReceipt.emotionTag ? { emotionTag: activeReceipt.emotionTag } : {}),
            ...(originMediaDataUrl ? { originMediaDataUrl } : {}),
          },
        });
        const created = latestState.items[latestState.items.length - 1];
        itemId = created.id;
      }

      let existingItem = latestState.items.find((it) => it.id === itemId);
      if (
        activeReceipt.id &&
        originMediaDataUrl &&
        existingItem &&
        existingItem.status === 'drifting' &&
        !existingItem.sealHash &&
        !existingItem.presentDate
      ) {
        latestState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}`, {
          method: 'PATCH',
          body: { originMediaDataUrl },
        });
        existingItem = latestState.items.find((it) => it.id === itemId);
      }
      const isSealed = Boolean(existingItem?.sealHash);
      const isDateLocked = Boolean(existingItem?.presentDate);
      const sparkBody = {
        ...(isSealed ? {} : { firstStepAction: actionText }),
        presentNote: noteText || null,
        ...(!isDateLocked && latestState?.serverToday ? { presentDate: latestState.serverToday } : {}),
        ...(presentMediaDataUrl ? { presentMediaDataUrl } : {}),
      };

      const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}/spark`, {
        method: 'POST',
        body: sparkBody,
      });

      e.target.reset();
      const tip = document.querySelector('#form-rcpt-fulfill .live-slogan-tip');
      if (tip) tip.textContent = '';
      document.getElementById('btn-rcpt-rewrite')?.classList.add('hidden');

      applyState(nextState);
      const updatedItem = nextState.items.find((it) => it.id === itemId);
      if (updatedItem) {
        activeReceipt = buildReceiptFromItem(updatedItem);
        renderReceiptCard(activeReceipt, { justSettled: !launchTimer });
        playStampSound();
        if (launchTimer) {
          openFocusTimer(updatedItem, 5, true);
        } else {
          showToast('已盖上「已做到」印章！');
        }
      }
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  // Receipt Action: Tear panel toggle & 4 clean pills
  document.getElementById('btn-rcpt-tear')?.addEventListener('click', () => {
    if (!activeReceipt) return;
    document.getElementById('rcpt-fulfill-panel')?.classList.add('hidden');
    const panel = document.getElementById('rcpt-tear-panel');
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    if (willOpen) {
      document.getElementById('rcpt-tear-error')?.classList.add('hidden');
      panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });
  document.getElementById('btn-close-tear')?.addEventListener('click', () => {
    document.getElementById('rcpt-tear-panel')?.classList.add('hidden');
  });
  document.querySelectorAll('.tear-pill[data-tear-reason]').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.tear-pill').forEach((p) => p.classList.toggle('is-selected', p === pill));
      const input = document.getElementById('rcpt-tear-reason');
      if (input) input.value = pill.dataset.tearReason || '';
    });
  });

  document.getElementById('form-rcpt-tear')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeReceipt) return;
    const errBox = document.getElementById('rcpt-tear-error');
    errBox.classList.add('hidden');
    const releaseNote = document.getElementById('rcpt-tear-reason').value.trim();
    if (!releaseNote) {
      errBox.textContent = '写一句简短的告别理由，再亲手撕掉吧。';
      errBox.classList.remove('hidden');
      return;
    }

    try {
      const snapshot = { ...activeReceipt };
      let persisted = false;
      if (activeReceipt.id) {
        const nextState = await apiRequest(`/api/items/${encodeURIComponent(activeReceipt.id)}/release`, {
          method: 'POST',
          body: { releaseNote },
        });
        applyState(nextState);
        persisted = true;
      } else if (!activeReceipt.isPresetDemo) {
        const createdState = await apiRequest('/api/items', {
          method: 'POST',
          body: {
            title: activeReceipt.title,
            category: activeReceipt.category || 'self',
            originDate: activeReceipt.originDate,
            originQuote: activeReceipt.originQuote || activeReceipt.title,
            ...(activeReceipt.emotionTag ? { emotionTag: activeReceipt.emotionTag } : {}),
          },
        });
        const created = createdState.items[createdState.items.length - 1];
        const releasedState = await apiRequest(`/api/items/${encodeURIComponent(created.id)}/release`, {
          method: 'POST',
          body: { releaseNote },
        });
        applyState(releasedState);
        persisted = true;
      }
      activeReceipt = null;
      triggerTearCeremony(snapshot, persisted, releaseNote);
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  // View 3: 还能见几面 — 3 Relationship Presets + Sliders + Direct Receipt Jump
  ['tail-age', 'tail-expect', 'tail-visits'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', () => renderTailEndWidget());
  });
  document.querySelectorAll('[data-tail-person]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = TAIL_PERSON_PRESETS[btn.dataset.tailPerson];
      if (!preset) return;
      document.querySelectorAll('[data-tail-person]').forEach((b) => b.classList.toggle('is-active', b === btn));
      const ageEl = document.getElementById('tail-age');
      const expEl = document.getElementById('tail-expect');
      const visEl = document.getElementById('tail-visits');
      if (ageEl) ageEl.value = String(preset.age);
      if (expEl) expEl.value = String(preset.expect);
      if (visEl) visEl.value = String(preset.visits);
      tailPresetScene = preset.scene;
      renderTailEndWidget();
    });
  });
  document.querySelectorAll('[data-tail-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const visEl = document.getElementById('tail-visits');
      if (visEl) {
        visEl.value = btn.dataset.tailPreset;
        renderTailEndWidget();
      }
    });
  });
  document.getElementById('btn-tail-to-receipt')?.addEventListener('click', () => {
    openMachineView(false);
    showMachineStage('stage-compose');
    openCustomWriteMode(tailPresetScene);
  });

  // Due banner jump (hidden unless a legacy due item exists)
  document.getElementById('due-reminder-banner')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-jump-due');
    if (!btn) return;
    navigateTo('ledger');
    openItemDetail(btn.dataset.id, btn.dataset.mode || 'verdict');
  });

  // Clear samples (2-step inline confirm)
  document.getElementById('btn-clear-samples')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!requireSecondClick(btn, '再点一次清空示范小票')) return;
    try {
      const nextState = await apiRequest('/api/samples', { method: 'DELETE' });
      activeWorkbench = null;
      activeSlotPicker = null;
      closeItemDetail();
      applyState(nextState);
      showToast('示范小票已清空，现在可以放心记录自己的事了。');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Search, Sort & Status Filter Controls
  document.getElementById('ledger-search-input')?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    if (appState) renderLedger(appState.items);
  });

  document.getElementById('ledger-sort-select')?.addEventListener('change', (e) => {
    sortBy = e.target.value;
    if (appState) renderLedger(appState.items);
  });

  document.querySelectorAll('.filter-pill[data-filter]').forEach((pill) => {
    pill.addEventListener('click', () => {
      currentFilter = pill.dataset.filter;
      document.querySelectorAll('.filter-pill[data-filter]').forEach((p) => p.classList.toggle('is-active', p === pill));
      if (appState) renderLedger(appState.items);
    });
  });

  // Master List Click & Keyboard Open -> Spacious Right-Side Detail Slide-Over
  const ledgerList = document.getElementById('ledger-list');
  ledgerList.addEventListener('click', (e) => {
    const reprintBtn = e.target.closest('.btn-reprint-receipt');
    if (reprintBtn) {
      e.stopPropagation();
      const item = appState?.items.find((it) => it.id === reprintBtn.dataset.id);
      if (item) {
        openMachineView(false);
        runFlipRevealAndPrint(buildReceiptFromItem(item));
      }
      return;
    }
    const card = e.target.closest('[data-open-detail]');
    if (card) {
      openItemDetail(card.dataset.openDetail);
    }
  });

  ledgerList.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest('[data-open-detail]');
    if (card && e.target === card) {
      e.preventDefault();
      openItemDetail(card.dataset.openDetail);
    }
  });

  // Right-Side Detail Slide-Over Controls & Delegated Workbench/Diptych Events
  const detailBackdrop = document.getElementById('detail-drawer-backdrop');
  const detailBody = document.getElementById('detail-drawer-body');
  document.getElementById('btn-close-detail')?.addEventListener('click', () => closeItemDetail());
  detailBackdrop?.addEventListener('click', (e) => {
    if (e.target === detailBackdrop) closeItemDetail();
  });

  detailBody?.addEventListener('input', (e) => {
    if (e.target.classList.contains('diptych-curtain-range')) {
      const frame = e.target.closest('.diptych-frame');
      const presentLayer = frame?.querySelector('.diptych-present');
      if (presentLayer) presentLayer.style.clipPath = `inset(0 0 0 ${100 - Number(e.target.value)}%)`;
    }
  });

  detailBody?.addEventListener('change', (e) => {
    if (e.target.classList.contains('diptych-select-left') || e.target.classList.contains('diptych-select-right')) {
      const itemId = e.target.dataset.itemId;
      const frame = e.target.closest('.diptych-frame');
      const leftKey = frame.querySelector('.diptych-select-left')?.value;
      const rightKey = frame.querySelector('.diptych-select-right')?.value;
      diptychNodeSelection.set(itemId, { leftKey, rightKey });
      const item = appState?.items.find((it) => it.id === itemId);
      if (item && frame) {
        frame.outerHTML = buildDiptychHtml(item);
      }
    }
  });

  detailBody?.addEventListener('click', async (e) => {
    // Emotion pills inside edit workbench
    const wbEmo = e.target.closest('[data-wb-emotion]');
    if (wbEmo) {
      const form = wbEmo.closest('form');
      const hidden = form.elements.namedItem('emotionTag');
      const nextVal = hidden.value === wbEmo.dataset.wbEmotion ? '' : wbEmo.dataset.wbEmotion;
      hidden.value = nextVal;
      form.querySelectorAll('[data-wb-emotion]').forEach((b) => b.classList.toggle('is-selected', b.dataset.wbEmotion === nextVal));
      return;
    }

    // Emotion pills inside spark workbench + apply suggestion
    const sparkEmo = e.target.closest('[data-spark-emotion]');
    if (sparkEmo) {
      const form = sparkEmo.closest('form');
      const hidden = form.elements.namedItem('emotionTag');
      const nextVal = hidden.value === sparkEmo.dataset.sparkEmotion ? '' : sparkEmo.dataset.sparkEmotion;
      hidden.value = nextVal;
      form.querySelectorAll('[data-spark-emotion]').forEach((b) => b.classList.toggle('is-selected', b.dataset.sparkEmotion === nextVal));
      const tip = form.querySelector('.spark-emotion-tip');
      const applyBtn = form.querySelector('.btn-apply-microstep');
      if (nextVal && EMOTION_META[nextVal]) {
        if (tip) tip.textContent = EMOTION_META[nextVal].tip;
        applyBtn?.classList.remove('hidden');
      } else {
        if (tip) tip.textContent = '';
        applyBtn?.classList.add('hidden');
      }
      return;
    }

    if (e.target.closest('.btn-apply-microstep')) {
      const form = e.target.closest('form');
      const emo = form?.elements.namedItem('emotionTag')?.value;
      if (emo && EMOTION_META[emo]) {
        const input = form.elements.namedItem('firstStepAction');
        input.value = EMOTION_META[emo].suggestion;
        input.focus();
      }
      return;
    }

    const openBtn = e.target.closest('.btn-open-wb');
    if (openBtn) {
      const itemId = openBtn.dataset.id;
      const mode = openBtn.dataset.mode;
      activeWorkbench = activeWorkbench?.itemId === itemId && activeWorkbench?.mode === mode ? null : { itemId, mode };
      renderDetailDrawer();
      return;
    }

    if (e.target.closest('.btn-close-wb')) {
      activeWorkbench = null;
      renderDetailDrawer();
      return;
    }

    const focusBtn = e.target.closest('.btn-open-focus');
    if (focusBtn) {
      const item = appState.items.find((it) => it.id === focusBtn.dataset.id);
      if (item) openFocusTimer(item, 15, false);
      return;
    }

    const reprintBtn = e.target.closest('.btn-reprint-receipt');
    if (reprintBtn) {
      const item = appState.items.find((it) => it.id === reprintBtn.dataset.id);
      if (item) {
        closeItemDetail();
        openMachineView(false);
        runFlipRevealAndPrint(buildReceiptFromItem(item));
      }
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

  // Detail Slide-Over Workbench Form Submits
  detailBody?.addEventListener('submit', async (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    e.preventDefault();
    const errBox = form.querySelector('.wb-error');
    if (errBox) errBox.classList.add('hidden');
    const itemId = form.dataset.itemId;

    try {
      if (form.classList.contains('form-workbench-edit')) {
        const photoFile = form.elements.namedItem('originPhoto')?.files?.[0] || null;
        const clearOrigin = Boolean(form.elements.namedItem('clearOriginMedia')?.checked);
        const originMediaDataUrl = photoFile ? await readFileAsDataUrl(photoFile) : clearOrigin ? null : undefined;
        const emotionVal = form.elements.namedItem('emotionTag').value || null;
        const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}`, {
          method: 'PATCH',
          body: {
            title: form.elements.namedItem('title').value.trim(),
            category: form.elements.namedItem('category').value,
            originDate: form.elements.namedItem('originDate').value.trim(),
            originQuote: form.elements.namedItem('originQuote').value.trim(),
            emotionTag: emotionVal,
            ...(originMediaDataUrl !== undefined ? { originMediaDataUrl } : {}),
          },
        });
        activeWorkbench = null;
        applyState(nextState);
        showToast('草稿修改已保存。');
        return;
      }

      if (form.classList.contains('form-workbench-spark')) {
        const launchTimer = e.submitter?.dataset?.launchTimer === '1';
        const file = form.elements.namedItem('presentPhoto')?.files?.[0] || null;
        const presentMediaDataUrl = await readFileAsDataUrl(file);
        const isSealed = form.dataset.sealed === '1';
        const isDateLocked = form.dataset.dateLocked === '1';
        const rawDate = form.elements.namedItem('presentDate').value;
        const emoVal = form.elements.namedItem('emotionTag')?.value;
        const sparkBody = {
          ...(isSealed ? {} : { firstStepAction: form.elements.namedItem('firstStepAction').value.trim() }),
          presentNote: form.elements.namedItem('presentNote').value.trim() || null,
          ...(!isDateLocked && rawDate ? { presentDate: rawDate } : {}),
          ...(!isSealed && emoVal !== undefined ? { emotionTag: emoVal || null } : {}),
          ...(presentMediaDataUrl ? { presentMediaDataUrl } : {}),
        };
        const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}/spark`, {
          method: 'POST',
          body: sparkBody,
        });
        activeWorkbench = null;
        applyState(nextState);
        const updatedItem = nextState.items.find((it) => it.id === itemId);
        if (launchTimer && updatedItem) {
          openFocusTimer(updatedItem, 15, true);
        } else {
          showToast('进展已记录，前后对比已更新。');
        }
        return;
      }

      if (form.classList.contains('form-workbench-milestone')) {
        const file = form.elements.namedItem('media')?.files?.[0] || null;
        const mediaDataUrl = await readFileAsDataUrl(file);
        const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}/milestones`, {
          method: 'POST',
          body: {
            date: form.elements.namedItem('date').value,
            note: form.elements.namedItem('note').value.trim(),
            ...(mediaDataUrl ? { mediaDataUrl } : {}),
          },
        });
        activeWorkbench = null;
        applyState(nextState);
        showToast('阶段进展已追加到时间轴，现在可在对比区任选两个时间点对照。');
        return;
      }

      if (form.classList.contains('form-workbench-slot')) {
        const ackBoxes = form.querySelectorAll('input[name="ackRule"]:checked');
        const acknowledgedRuleIds = Array.from(ackBoxes).map((cb) => cb.value);
        const rawSlot = form.elements.namedItem('slotIndex').value.trim();
        const slotIndex = rawSlot ? Number(rawSlot) : undefined;
        const rawKillCriteria = form.elements.namedItem('killCriteria')?.value?.trim() || '';
        const rawConf = form.elements.namedItem('confidencePercent')?.value;
        const confEnabled = Boolean(form.elements.namedItem('enableConfidence')?.checked);

        const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}/slot`, {
          method: 'POST',
          body: {
            slotIndex,
            firstStepAction: form.elements.namedItem('firstStepAction').value.trim(),
            killList: form.elements.namedItem('killList').value.trim(),
            fearTruth: form.elements.namedItem('fearTruth').value.trim(),
            falsifiableMilestone: form.elements.namedItem('falsifiableMilestone').value.trim(),
            reviewDueDate: form.elements.namedItem('reviewDueDate').value,
            ...(confEnabled && rawConf ? { confidencePercent: Number(rawConf) } : {}),
            ...(rawKillCriteria ? { killCriteria: rawKillCriteria } : {}),
            acknowledgedRuleIds,
            sealNow: true,
          },
        });
        activeWorkbench = null;
        applyState(nextState);
        const slottedItem = nextState.items.find((it) => it.id === itemId);
        showToast(`已占入第 #${String(slottedItem?.slotIndex ?? '').padStart(2, '0')} 号大事名额并锁定字据。`);
        return;
      }

      if (form.classList.contains('form-workbench-verdict')) {
        const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}/verdicts`, {
          method: 'POST',
          body: {
            outcome: form.elements.namedItem('outcome').value,
            reflection: form.elements.namedItem('reflection').value.trim(),
          },
        });
        activeWorkbench = null;
        applyState(nextState);
        showToast('复盘结果已保存。');
        return;
      }

      if (form.classList.contains('form-workbench-release')) {
        const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}/release`, {
          method: 'POST',
          body: { releaseNote: form.elements.namedItem('releaseNote').value.trim() },
        });
        activeWorkbench = null;
        applyState(nextState);
        showToast('已正式放下并归档，心力和名额已腾出。');
      }
    } catch (err) {
      if (errBox) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      } else showToast(err.message, true);
    }
  });

  // Focus Timer Modal controls
  document.getElementById('btn-close-focus').addEventListener('click', () => {
    stopFocusInterval();
    document.getElementById('focus-timer-modal').classList.add('hidden');
  });
  document.getElementById('btn-focus-toggle').addEventListener('click', () => toggleFocusTimerRunning());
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
  document.getElementById('btn-focus-done').addEventListener('click', () => {
    stopFocusInterval();
    const id = focusTimer.itemId;
    document.getElementById('focus-timer-modal').classList.add('hidden');
    if (!id || !appState) return;
    const item = appState.items.find((it) => it.id === id);
    if (!item) return;
    if (currentRoute === 'today' && activeReceipt?.id === id) {
      const panel = document.getElementById('rcpt-fulfill-panel');
      renderFulfillAmmunition(activeReceipt);
      panel?.classList.remove('hidden');
      const details = document.getElementById('rcpt-extras-details');
      if (details) details.open = true;
      const actionInput = document.getElementById('rcpt-fulfill-action');
      const noteInput = document.getElementById('rcpt-fulfill-note');
      if (actionInput && item.firstStepAction) actionInput.value = item.firstStepAction;
      if (noteInput && item.presentNote) noteInput.value = item.presentNote;
      panel?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      noteInput?.focus();
      showToast('干得漂亮！补一句刚做完的感受或上传今天的新照，即可生成前后对比图。');
      return;
    }
    navigateTo('ledger');
    openItemDetail(id, item.presentNote ? 'milestone' : 'spark');
    showToast('干得漂亮！写两句刚做完的感受或传一张照片，生成你的前后对比图吧。');
  });

  // Diptych Preview Modal controls
  document.getElementById('btn-close-preview').addEventListener('click', () => {
    document.getElementById('diptych-preview-modal').classList.add('hidden');
  });
  document.querySelectorAll('[data-print-ratio]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      previewState.ratio = btn.dataset.printRatio;
      document.querySelectorAll('[data-print-ratio]').forEach((b) => b.classList.toggle('is-active', b === btn));
      await renderDiptychCanvas();
    });
  });
  document.getElementById('chk-privacy-mask').addEventListener('change', async (e) => {
    previewState.privacyMask = e.target.checked;
    await renderDiptychCanvas();
  });
  document.getElementById('chk-hide-title')?.addEventListener('change', async (e) => {
    previewState.hideTitle = e.target.checked;
    await renderDiptychCanvas();
  });
  document.getElementById('btn-download-png').addEventListener('click', async () => {
    const rendered = await renderDiptychCanvas();
    if (!rendered) return;
    const link = document.createElement('a');
    link.href = rendered.canvas.toDataURL('image/png');
    link.download = rendered.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast('高清前后对比图 (.PNG) 已下载。');
  });
  document.getElementById('btn-copy-png').addEventListener('click', async () => {
    const rendered = await renderDiptychCanvas();
    if (!rendered) return;
    try {
      const blob = await new Promise((res) => rendered.canvas.toBlob(res, 'image/png'));
      if (!blob || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
        throw new Error('当前浏览器不支持直接复制图片，请点右侧下载 PNG。');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      showToast('已复制到剪贴板，可直接粘贴发送给家人或朋友。');
    } catch (err) {
      showToast(err.message || '复制失败，请点击下载 PNG。', true);
    }
  });

  // Optional Markdown folder export (tucked gently inside Settings)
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

  // P0-2: 2-step Confirmed JSON Backup Restore
  const restoreBox = document.getElementById('restore-confirm-box');
  document.getElementById('input-restore-backup').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const bundle = JSON.parse(await file.text());
      pendingRestoreBundle = bundle;
      const itemCnt = Array.isArray(bundle.items) ? bundle.items.length : 0;
      const ruleCnt = Array.isArray(bundle.rules) ? bundle.rules.length : 0;
      restoreBox.innerHTML = `
        <div style="margin-bottom:0.55rem;">即将从 <strong>${escapeHtml(file.name)}</strong> 恢复 <strong>${itemCnt}</strong> 条记录与 <strong>${ruleCnt}</strong> 条自查规则（当前未锁定内容将被备份覆盖）。确认执行恢复吗？</div>
        <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
          <button type="button" id="btn-confirm-restore" class="btn btn-cinnabar">确认恢复备份</button>
          <button type="button" id="btn-cancel-restore" class="btn btn-quiet">取消</button>
        </div>
      `;
      restoreBox.classList.remove('hidden');
    } catch (err) {
      pendingRestoreBundle = null;
      showToast(`读取备份文件失败：${err.message}`, true);
    } finally {
      e.target.value = '';
    }
  });

  restoreBox.addEventListener('click', async (e) => {
    if (e.target.closest('#btn-cancel-restore')) {
      pendingRestoreBundle = null;
      restoreBox.classList.add('hidden');
      return;
    }
    if (e.target.closest('#btn-confirm-restore') && pendingRestoreBundle) {
      try {
        const nextState = await apiRequest('/api/import/backup', {
          method: 'POST',
          body: pendingRestoreBundle,
        });
        pendingRestoreBundle = null;
        restoreBox.classList.add('hidden');
        closeItemDetail();
        activeWorkbench = null;
        activeSlotPicker = null;
        applyState(nextState);
        navigateTo('ledger');
        showToast('备份校验通过，全部记录和原图已无损恢复。');
      } catch (err) {
        showToast(`恢复备份失败：${err.message}`, true);
      }
    }
  });
}

// ----------------------------------------------------------------------------
// Boot
// ----------------------------------------------------------------------------

async function boot() {
  loadSavedPreferences();
  renderStoryCard();
  bindEvents();
  if (typeof window !== 'undefined' && window.location?.hash) {
    const initRoute = window.location.hash.replace(/^#/, '');
    if (VALID_ROUTES.includes(initRoute)) {
      navigateTo(initRoute, { updateHash: false });
    }
  }
  try {
    const initial = await apiRequest('/api/state');
    applyState(initial);
  } catch (err) {
    showToast(`连接本地服务失败：${err.message}`, true);
  }
}

boot();
