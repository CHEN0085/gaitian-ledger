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
// mode: 'spark' | 'slot' | 'release' | 'verdict' | 'edit' | 'milestone'
let activeWorkbench = null;
let activeSlotPicker = null; // { slotIndex: number, tab: 'existing' | 'create' }
let profileSaveTimer = null;
let pendingRestoreBundle = null;
const diptychNodeSelection = new Map(); // itemId -> { leftKey: string, rightKey: string }

// Someday Receipt Machine State (Front Door)
let activeReceipt = null;
let flipAnimToken = 0;
let tearResultTimer = null;
let audioCtxSingleton = null;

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

function buildReceiptFromItem(item) {
  return {
    id: item.id,
    isSaved: true,
    isPresetDemo: Boolean(item.isSample),
    title: item.title,
    originQuote: item.originQuote,
    originDate: item.originDate,
    category: item.category,
    elapsedDays: item.elapsedDays,
    isApprox: Boolean(item.isApproximateElapsed),
    status: item.status,
    presentDate: item.presentDate || null,
    presentNote: item.presentNote || null,
    firstStepAction: item.firstStepAction || null,
    sealHash: item.sealHash || null,
  };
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

function openMachineView(resetToCompose = false) {
  document.body.classList.add('mode-machine');
  document.body.classList.remove('mode-drawer');
  document.getElementById('machine-stage')?.classList.remove('hidden');
  document.getElementById('deep-drawer-view')?.classList.add('hidden');
  document.getElementById('btn-toggle-drawer')?.setAttribute('aria-expanded', 'false');
  if (resetToCompose) {
    showMachineStage('stage-compose');
    document.getElementById('machine-quote-input')?.focus();
  }
  if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openDrawerView(paneId = 'pane-ledger') {
  flipAnimToken++;
  if (tearResultTimer) {
    clearTimeout(tearResultTimer);
    tearResultTimer = null;
  }
  document.body.classList.remove('mode-machine');
  document.body.classList.add('mode-drawer');
  document.getElementById('machine-stage')?.classList.add('hidden');
  document.getElementById('deep-drawer-view')?.classList.remove('hidden');
  document.getElementById('btn-toggle-drawer')?.setAttribute('aria-expanded', 'true');
  if (paneId) switchWorkspace(paneId);
  if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showMachineStage(stageId) {
  flipAnimToken++;
  if (tearResultTimer) {
    clearTimeout(tearResultTimer);
    tearResultTimer = null;
  }
  ['stage-compose', 'stage-flipping', 'stage-receipt'].forEach((id) => {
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
      <span>抽屉里你最近收下的欠条（点击重新出纸）</span>
      <button type="button" class="btn-desk-link" data-open-drawer-peek="1">全部抽屉 →</button>
    </div>
    <div class="saved-peek-list">
      ${personal
        .map(
          (it) => `
        <button type="button" class="saved-peek-card" data-peek-item="${escapeHtml(it.id)}">
          <strong style="font-size:0.86rem;line-height:1.35;">${escapeHtml(it.title)}</strong>
          <span class="mono-num" style="font-size:0.75rem;color:${it.status === 'drifting' ? '#f38c84' : '#7ad6b4'};">
            ${it.status === 'drifting' ? `已逾期 ${it.isApproximateElapsed ? '约 ' : ''}${it.elapsedDays.toLocaleString('zh-CN')} 天` : '已迈出兑现第一步'}
          </span>
        </button>`
        )
        .join('')}
    </div>
  `;
  peekEl.classList.remove('hidden');
}

function renderReceiptCard(receipt) {
  const todayStr = appState?.serverToday || new Date().toISOString().slice(0, 10);
  const isSettled = Boolean(receipt.status === 'sparked' || (receipt.status === 'slotted' && receipt.presentDate));
  const daysStr = `${receipt.isApprox ? '约 ' : ''}${Number(receipt.elapsedDays || 0).toLocaleString('zh-CN')} 天`;
  const equivalents = buildHumanEquivalents(receipt.elapsedDays || 0);

  const paperEl = document.getElementById('receipt-paper');
  const tornEl = document.getElementById('receipt-torn-halves');
  const aftermathEl = document.getElementById('torn-aftermath');
  const actionsDock = document.getElementById('receipt-primary-actions');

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

  if (paperEl) {
    paperEl.classList.remove('hidden');
    // Retrigger receipt feed-out animation cleanly
    paperEl.style.animation = 'none';
    void paperEl.offsetWidth;
    paperEl.style.animation = '';
  }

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

  document.getElementById('rcpt-equivalents').innerHTML = equivalents.map((line) => `<li>${escapeHtml(line)}</li>`).join('');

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
    ? '<span>已 兑 现</span><small>终 于 动 手</small>'
    : '<span>未 兑 现</span><small>改 天 再 说</small>';
  // Retrigger stamp slam animation
  stampEl.style.animation = 'none';
  void stampEl.offsetWidth;
  stampEl.style.animation = '';

  document.getElementById('rcpt-footer-code').textContent = receipt.sealHash
    ? `SHA-256 · ${receipt.sealHash.slice(0, 16).toUpperCase()}`
    : 'REMAINDER · LOCAL ARCHIVE · 本地零云端';

  // Update actions below receipt
  const fulfillBtn = document.getElementById('btn-rcpt-fulfill');
  if (fulfillBtn) fulfillBtn.textContent = isSettled ? '补充今天的兑现记录' : '我今天就把它兑现掉';

  const storeBtn = document.getElementById('btn-rcpt-store');
  if (storeBtn) {
    storeBtn.textContent = receipt.id ? '已存在「我的抽屉」中 · 去查看' : '先存进抽屉以后兑现';
  }

  const diptychBtn = document.getElementById('btn-rcpt-diptych');
  if (diptychBtn) {
    diptychBtn.classList.toggle('hidden', !(isSettled && receipt.id));
  }
}

function runFlipRevealAndPrint(receipt) {
  activeReceipt = receipt;
  const todayStr = appState?.serverToday || new Date().toISOString().slice(0, 10);
  const parsed = parseMachineOriginDate(receipt.originDate, todayStr);
  const originYear = parsed.ok ? parsed.originYear : Number(todayStr.slice(0, 4));
  const todayYear = parsed.ok ? parsed.todayYear : Number(todayStr.slice(0, 4));
  const targetDays = receipt.elapsedDays ?? (parsed.ok ? parsed.elapsedDays : 0);

  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reducedMotion || targetDays <= 0) {
    showMachineStage('stage-receipt');
    renderReceiptCard(receipt);
    playStampSound();
    return;
  }

  showMachineStage('stage-flipping');
  const myToken = ++flipAnimToken;
  const yearEl = document.getElementById('flip-year-display');
  const daysEl = document.getElementById('flip-days-display');
  const durationMs = 1380;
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
        showMachineStage('stage-receipt');
        renderReceiptCard(receipt);
        playStampSound();
      }, 220);
    }
  };
  requestAnimationFrame(step);
}

function triggerTearCeremony(receipt, persistedToDrawer) {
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
  const equivalents = buildHumanEquivalents(receipt.elapsedDays || 0);

  // Studio desk background
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#1a202c');
  bgGrad.addColorStop(1, '#11151d');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Metallic thermal printer slot mouth
  const slotX = 110;
  const slotY = 92;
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

  // Thermal receipt paper sheet with real serrated top & bottom teeth
  const px = 148;
  const py = slotY + slotH - 8;
  const pw = W - 296;
  const ph = 1370;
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
  ctx.lineTo(px + pw, py + ph - toothH);
  for (let i = toothCount - 1; i >= 0; i--) {
    const tx = px + i * toothW;
    ctx.lineTo(tx + toothW / 2, py + ph);
    ctx.lineTo(tx, py + ph - toothH);
  }
  ctx.lineTo(px, py + ph - toothH);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const ix = px + 60;
  const iw = pw - 120;
  let y = py + 76;

  // Header metadata
  ctx.fillStyle = '#667387';
  ctx.font = '600 22px Consolas, monospace';
  ctx.fillText('改天欠条 // SOMEDAY RECEIPT', ix, y);
  ctx.textAlign = 'right';
  ctx.fillText(makeSerialCode(receipt, todayStr), ix + iw, y);
  ctx.textAlign = 'left';

  y += 30;
  drawReceiptDashedLine(ctx, ix, ix + iw, y);
  y += 62;

  // Title
  ctx.fillStyle = '#111622';
  ctx.font = '700 42px "Noto Serif SC", "Songti SC", Georgia, serif';
  y = drawWrappedText(ctx, receipt.title, ix, y, iw, 58, 2);

  // Optional quote
  if (receipt.originQuote && receipt.originQuote.trim() !== receipt.title.trim()) {
    y += 8;
    ctx.fillStyle = '#556378';
    ctx.font = '400 25px "Noto Serif SC", "Songti SC", Georgia, serif';
    y = drawWrappedText(ctx, receipt.originQuote, ix, y, iw, 36, 2);
  }

  y += 24;
  // Dates grid
  ctx.fillStyle = '#667387';
  ctx.font = '500 21px sans-serif';
  ctx.fillText('立约时间', ix, y);
  ctx.fillText('核对日期', ix + iw / 2 + 20, y);
  y += 32;
  ctx.fillStyle = '#171c26';
  ctx.font = '700 27px Consolas, monospace';
  ctx.fillText(`${receipt.originDate}${receipt.isApprox ? ' (约)' : ''}`, ix, y);
  ctx.fillText(todayStr, ix + iw / 2 + 20, y);

  y += 32;
  drawReceiptDashedLine(ctx, ix, ix + iw, y);
  y += 56;

  // Big Overdue / Settled Centerpiece
  ctx.textAlign = 'center';
  ctx.fillStyle = '#667387';
  ctx.font = '600 24px sans-serif';
  ctx.fillText(isSettled ? '跨  越  等  待' : '已   逾   期', W / 2, y);
  y += 88;
  ctx.fillStyle = isSettled ? '#1d6b52' : '#c2352b';
  ctx.font = '800 82px Consolas, monospace';
  ctx.fillText(daysStr, W / 2, y);
  ctx.textAlign = 'left';

  y += 56;
  // Poetic Human Equivalents
  for (const eq of equivalents) {
    ctx.fillStyle = '#8a6421';
    ctx.font = '700 25px sans-serif';
    ctx.fillText('≈', ix, y);
    ctx.fillStyle = '#3d4a5f';
    ctx.font = '400 24px "Inter", "Microsoft YaHei UI", sans-serif';
    y = drawWrappedText(ctx, eq, ix + 34, y, iw - 34, 34, 2);
    y += 10;
  }

  // Optional settled note (kept clear of bottom-right stamp)
  if (isSettled) {
    y += 12;
    drawReceiptDashedLine(ctx, ix, ix + iw, y);
    y += 38;
    ctx.fillStyle = '#1d6b52';
    ctx.font = '700 22px Consolas, monospace';
    ctx.fillText(`已于 ${receipt.presentDate || todayStr} 迈出兑现第一步`, ix, y);
    y += 34;
    ctx.fillStyle = '#1b3d32';
    ctx.font = '400 25px "Noto Serif SC", "Songti SC", Georgia, serif';
    drawWrappedText(ctx, receipt.presentNote || receipt.firstStepAction || '今天终于没有再说「改天」。', ix, y, iw - 235, 36, 2);
  }

  // Tilted physical rubber stamp (cleanly seated above footer line, clear of settled text)
  const footerLineY = py + ph - 142;
  ctx.save();
  const stampCx = ix + iw - 114;
  const stampCy = footerLineY - 76;
  ctx.translate(stampCx, stampCy);
  ctx.rotate(-0.17);
  const stampColor = isSettled ? '#1d6b52' : '#c2352b';
  ctx.fillStyle = 'rgba(248, 249, 251, 0.92)';
  ctx.fillRect(-104, -52, 208, 104);
  ctx.strokeStyle = stampColor;
  ctx.lineWidth = 5;
  ctx.strokeRect(-104, -52, 208, 104);
  ctx.lineWidth = 2;
  ctx.strokeRect(-94, -42, 188, 84);
  ctx.fillStyle = stampColor;
  ctx.textAlign = 'center';
  ctx.font = '800 32px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(isSettled ? '已 兑 现' : '未 兑 现', 0, 2);
  ctx.font = '600 18px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(isSettled ? '终 于 动 手' : '改 天 再 说', 0, 30);
  ctx.restore();

  // Bottom dashed rule & thermal barcode
  drawReceiptDashedLine(ctx, ix, ix + iw, footerLineY);
  const barX = ix + 64;
  const barW = iw - 128;
  const barY = footerLineY + 26;
  const pattern = [4, 3, 2, 5, 7, 3, 2, 4, 6, 2, 3, 5, 2, 4, 8, 3];
  let cx = barX;
  let pi = 0;
  ctx.fillStyle = '#1c2230';
  while (cx < barX + barW) {
    const bw = pattern[pi % pattern.length];
    if (pi % 2 === 0 && cx + bw <= barX + barW) {
      ctx.fillRect(cx, barY, bw, 46);
    }
    cx += bw + 3;
    pi++;
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7c889b';
  ctx.font = '500 20px Consolas, monospace';
  ctx.fillText('REMAINDER · 改天实体欠条机 · 本地零云端', W / 2, barY + 78);
  ctx.textAlign = 'left';

  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = `改天欠条-${receipt.originDate}-${Number(receipt.elapsedDays || 0)}天.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast('高清《改天》欠条图 (.PNG) 已保存，可直接分享或留作纪念。');
}

// ----------------------------------------------------------------------------
// Render Observatory Hero & Banners (Due Reminders / On This Day / Calibration)
// ----------------------------------------------------------------------------

function computePreviewLocally(profile, occupiedSlots) {
  const rawRemainingHoursPerDay = Math.max(0, 24 - profile.sleepAndSurvivalHoursPerDay - profile.obligationHoursPerDay);
  const sovereignHoursPerDay = rawRemainingHoursPerDay * (1 - profile.fragmentationTaxPercent / 100);
  const sovereignBlocksPerWeek = (sovereignHoursPerDay * 7) / profile.blockHours;
  const totalSovereignBlocks = Math.max(0, Math.floor(sovereignBlocksPerWeek * 52.1775 * profile.horizonYears));
  const totalOpusSlots = Math.max(1, Math.floor(totalSovereignBlocks / profile.blocksPerOpus));
  return {
    rawRemainingHoursPerDay,
    sovereignHoursPerDay,
    sovereignBlocksPerWeek,
    totalSovereignBlocks,
    totalOpusSlots,
    occupiedSlots,
    freeSlots: Math.max(0, totalOpusSlots - occupiedSlots),
  };
}

function renderObservatory(profile, computation, items) {
  document.getElementById('input-horizon').value = String(profile.horizonYears);
  document.getElementById('input-sleep').value = String(profile.sleepAndSurvivalHoursPerDay);
  document.getElementById('input-obligation').value = String(profile.obligationHoursPerDay);
  document.getElementById('input-frag').value = String(profile.fragmentationTaxPercent);
  document.getElementById('input-opus-cost').value = String(profile.blocksPerOpus);

  document.getElementById('val-horizon').textContent = `${profile.horizonYears} 年`;
  document.getElementById('val-sleep').textContent = `${profile.sleepAndSurvivalHoursPerDay} 小时/天`;
  document.getElementById('val-obligation').textContent = `${profile.obligationHoursPerDay} 小时/天`;
  document.getElementById('val-frag').textContent = `${profile.fragmentationTaxPercent}%`;
  document.getElementById('val-opus-cost').textContent = `${profile.blocksPerOpus} 个`;

  document.getElementById('summary-sleep').textContent = `${profile.sleepAndSurvivalHoursPerDay}h`;
  document.getElementById('summary-obligation').textContent = `${profile.obligationHoursPerDay}h`;
  document.getElementById('summary-frag').textContent = `${profile.fragmentationTaxPercent}%`;
  document.getElementById('summary-opus-cost').textContent = String(profile.blocksPerOpus);

  document.querySelectorAll('.preset-btn[data-horizon]').forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.dataset.horizon) === Number(profile.horizonYears));
  });

  const sleepHours = Math.min(24, Math.max(0, profile.sleepAndSurvivalHoursPerDay));
  const obHours = Math.min(24 - sleepHours, Math.max(0, profile.obligationHoursPerDay));
  const rawFree = Math.max(0, 24 - sleepHours - obHours);
  const sovHours = computation.sovereignHoursPerDay;
  const fragHours = Math.max(0, rawFree - sovHours);

  document.getElementById('bar-sleep').style.width = `${(sleepHours / 24) * 100}%`;
  document.getElementById('bar-obligation').style.width = `${(obHours / 24) * 100}%`;
  document.getElementById('bar-frag').style.width = `${(fragHours / 24) * 100}%`;
  document.getElementById('bar-sovereign').style.width = `${(sovHours / 24) * 100}%`;

  document.getElementById('readout-daily-hours').textContent = `${computation.sovereignHoursPerDay.toFixed(2)} 小时`;
  document.getElementById('readout-weekly-blocks').textContent = computation.sovereignBlocksPerWeek.toFixed(1);
  document.getElementById('readout-total-blocks').textContent = computation.totalSovereignBlocks.toLocaleString('zh-CN');

  document.getElementById('readout-slot-ratio').textContent =
    `已占 ${computation.occupiedSlots} / 共 ${computation.totalOpusSlots} 个名额（还剩 ${computation.freeSlots} 个）`;
  const navSlotEl = document.getElementById('nav-slot-count');
  if (navSlotEl) navSlotEl.textContent = `${computation.occupiedSlots}/${computation.totalOpusSlots}`;
  document.getElementById('truth-years').textContent = String(profile.horizonYears);
  document.getElementById('truth-slots').textContent = String(computation.totalOpusSlots);

  const gridEl = document.getElementById('monolith-grid');
  const slottedByIndex = new Map();
  for (const item of items) {
    if (item.status === 'slotted' && item.slotIndex) slottedByIndex.set(item.slotIndex, item);
  }

  const maxVisualSlabs = Math.min(computation.totalOpusSlots, 48);
  const indicesToRender = [];
  for (let idx = 1; idx <= maxVisualSlabs; idx++) indicesToRender.push(idx);
  for (const occupiedIdx of [...slottedByIndex.keys()].sort((a, b) => a - b)) {
    if (occupiedIdx > maxVisualSlabs) indicesToRender.push(occupiedIdx);
  }

  const htmlParts = [];
  for (const idx of indicesToRender) {
    const occupant = slottedByIndex.get(idx);
    const numStr = String(idx).padStart(2, '0');
    if (occupant) {
      htmlParts.push(`
        <button type="button" role="listitem" class="monolith-slab is-occupied" data-jump-item="${escapeHtml(occupant.id)}" title="点击查看第 ${numStr} 号名额：${escapeHtml(occupant.title)}">
          <span class="slab-top">
            <span>#${numStr}</span>
            <span class="slab-seal-dot">${occupant.sealHash ? '● 已立字据' : '已占用'}</span>
          </span>
          <span class="slab-title">${escapeHtml(occupant.title)}</span>
        </button>
      `);
    } else {
      htmlParts.push(`
        <button type="button" role="listitem" class="monolith-slab" data-claim-slot="${idx}" title="第 #${numStr} 号空名额：点击放进一件大事">
          <span class="slab-top">
            <span>#${numStr}</span>
            <span>空名额</span>
          </span>
          <span class="slab-title">点击放进大事</span>
        </button>
      `);
    }
  }
  const hiddenEmptyCount = computation.totalOpusSlots - indicesToRender.length;
  if (hiddenEmptyCount > 0) {
    htmlParts.push(`
      <div class="monolith-slab" style="justify-content:center;align-items:center;text-align:center;">
        <span class="mono-num">+${hiddenEmptyCount} 个</span>
        <span style="font-size:0.75rem;">其余空名额</span>
      </div>
    `);
  }
  gridEl.innerHTML = htmlParts.join('');
}

function renderTopReminders(items, serverToday) {
  const todayMs = utcMidnightMs(serverToday);

  // 1. P0-3 Due / Upcoming Review Strip
  const dueItems = items
    .filter((it) => it.status === 'slotted' && it.reviewDueDate && /^\d{4}-\d{2}-\d{2}$/.test(it.reviewDueDate))
    .map((it) => ({
      item: it,
      daysLeft: Math.round((utcMidnightMs(it.reviewDueDate) - todayMs) / 86400000),
    }))
    .filter((entry) => entry.daysLeft <= 7)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const dueBanner = document.getElementById('due-reminder-banner');
  document.getElementById('drawer-due-dot')?.classList.toggle('hidden', dueItems.length === 0);
  const drawerCountBadge = document.getElementById('drawer-count-badge');
  if (drawerCountBadge) drawerCountBadge.textContent = String(items.length);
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

  // 2. P2-2 On This Day / Anniversary Recall Strip
  const todayYear = Number(serverToday.slice(0, 4));
  const todayMd = serverToday.slice(5);
  const recalls = [];
  for (const it of items) {
    if (it.originDatePrecision === 'day' && it.originDate.slice(5) === todayMd) {
      const yrs = todayYear - Number(it.originDate.slice(0, 4));
      if (yrs > 0) {
        recalls.push({ item: it, text: `${yrs} 年前的今天（${it.originDate}），你留下了关于「${it.title}」的念头。` });
        continue;
      }
    }
    if (it.presentDate && /^\d{4}-\d{2}-\d{2}$/.test(it.presentDate)) {
      const sinceAct = Math.round((todayMs - utcMidnightMs(it.presentDate)) / 86400000);
      if (it.presentDate.slice(5) === todayMd && todayYear > Number(it.presentDate.slice(0, 4))) {
        const yrs = todayYear - Number(it.presentDate.slice(0, 4));
        recalls.push({ item: it, text: `${yrs} 年前的今天，你为「${it.title}」迈出了打破拖延的第一步。` });
      } else if ([100, 365, 500, 1000].includes(sinceAct)) {
        recalls.push({ item: it, text: `距离你为「${it.title}」迈出第一步，今天正好满 ${sinceAct} 天。` });
      }
    }
  }
  const annivBanner = document.getElementById('anniversary-banner');
  if (recalls.length > 0) {
    const top = recalls[0];
    annivBanner.innerHTML = `
      <div>
        <strong style="color:var(--brass-dark);">那年今日 · 回响：</strong>
        ${escapeHtml(top.text)}
      </div>
      <button type="button" class="btn btn-quiet btn-jump-card" data-id="${escapeHtml(top.item.id)}">去看看这条档案</button>
    `;
    annivBanner.classList.remove('hidden');
  } else {
    annivBanner.classList.add('hidden');
  }

  // 3. Clearing Ritual Button Visibility
  const driftingItems = items.filter((it) => it.status === 'drifting');
  const ritualBtn = document.getElementById('btn-open-ritual');
  if (driftingItems.length > 0) {
    const staleCount = driftingItems.filter((it) => it.elapsedDays >= 30).length;
    ritualBtn.textContent = staleCount > 0 ? `5 分钟清理悬置 (${staleCount})` : `5 分钟清理悬置 (${driftingItems.length})`;
    ritualBtn.classList.remove('hidden');
  } else {
    ritualBtn.classList.add('hidden');
  }

  // 4. P1-3 Honest Confidence Calibration Summary in Vault Pane
  const calibrated = items.filter((it) => it.confidencePercent != null && it.verdicts && it.verdicts.length > 0);
  const calEl = document.getElementById('calibration-insight');
  if (calibrated.length > 0) {
    const avgConf = Math.round(calibrated.reduce((sum, it) => sum + it.confidencePercent, 0) / calibrated.length);
    const fulfilledCount = calibrated.filter((it) => it.verdicts.at(-1)?.outcome === 'fulfilled').length;
    const actualRate = Math.round((fulfilledCount / calibrated.length) * 100);
    calEl.innerHTML = `
      <strong>你的预测校准参考：</strong>
      已复盘 <strong>${calibrated.length}</strong> 份带把握度打分的字据——立据时平均自估把握 <strong>${avgConf}%</strong>，实际按约达成 <strong>${actualRate}%</strong>。
      ${actualRate + 15 < avgConf ? '以后立字据时，不妨把第一步切得更小、留足缓冲时间。' : '你的自我评估很清醒，继续保持这份诚实。'}
    `;
    calEl.classList.remove('hidden');
  } else {
    calEl.classList.add('hidden');
  }
}

// ----------------------------------------------------------------------------
// P0-4: Empty Slot Dual-Choice Drawer (Existing Item OR Atomic Create-and-Slot)
// ----------------------------------------------------------------------------

function renderSlotPickerDrawer() {
  const drawer = document.getElementById('slot-picker-drawer');
  if (!activeSlotPicker || !appState) {
    drawer.classList.add('hidden');
    drawer.innerHTML = '';
    return;
  }
  const slotNum = activeSlotPicker.slotIndex;
  const slotStr = String(slotNum).padStart(2, '0');
  const candidates = appState.items.filter((it) => !it.sealHash && (it.status === 'drifting' || it.status === 'sparked'));
  const tab = activeSlotPicker.tab || (candidates.length > 0 ? 'existing' : 'create');
  const rules = appState.rules || [];
  const dueVal = defaultDueDatePlusDays(14);

  const existingHtml =
    candidates.length === 0
      ? `<p class="field-hint">当前清单里没有待转入的记录，可以直接点右侧「新建大事并占入 #${slotStr}」。</p>`
      : `<div class="slot-picker-options">
          ${candidates
            .map(
              (c) => `
            <button type="button" class="slot-candidate-btn" data-pick-existing="${escapeHtml(c.id)}" data-target-slot="${slotNum}">
              <strong style="display:block;font-size:0.9rem;margin-bottom:0.2rem;">${escapeHtml(c.title)}</strong>
              <span class="field-hint">${escapeHtml(STATUS_LABELS[c.status])} · 距 ${escapeHtml(c.originDate)} 已过去 ${c.elapsedDays} 天</span>
            </button>`
            )
            .join('')}
        </div>`;

  const rulesChecklist =
    rules.length === 0
      ? `<p class="field-hint" style="margin:0;">你的「拖延自查表」目前是空的，可直接提交。</p>`
      : rules
          .map(
            (r) => `
          <label class="preflight-check-item">
            <input type="checkbox" name="ackRule" value="${escapeHtml(r.id)}" required />
            <span><strong>留意借口「${escapeHtml(r.excusePattern)}」</strong> — 发现 <em>${escapeHtml(r.redFlagSignal)}</em> 时立刻：${escapeHtml(r.hardInterceptor)}</span>
          </label>`
          )
          .join('');

  const createFormHtml = `
    <form id="form-create-and-slot" data-target-slot="${slotNum}">
      <div class="form-grid">
        <div class="field-group">
          <label>这件大事是什么？</label>
          <input name="title" type="text" required maxlength="120" placeholder="例如：写出并发布我的第一个独立作品" />
        </div>
        <div class="field-group">
          <label>属于哪一类</label>
          <select name="category">
            <option value="opus">想做成的作品/大事</option>
            <option value="kinship">家人与亲情</option>
            <option value="self">个人心愿与爱好</option>
            <option value="bond">朋友与远方</option>
          </select>
        </div>
        <div class="field-group">
          <label>从什么时候起想做的？（年 / 年月 / 年月日）</label>
          <input name="originDate" type="text" required value="${escapeHtml(appState.serverToday)}" placeholder="例如 2022 或 ${escapeHtml(appState.serverToday)}" />
        </div>
      </div>
      <div class="field-group">
        <label>这件事对你为什么重要？</label>
        <textarea name="originQuote" required placeholder="写下真实原因，作为未来回看时的初心记录。"></textarea>
      </div>
      <div class="preflight-box">
        <strong style="font-size:0.84rem;display:block;margin-bottom:0.35rem;">开干前打勾自查（来自你的「拖延自查表」）：</strong>
        ${rulesChecklist}
      </div>
      <div class="form-grid">
        <div class="field-group">
          <label>今天立刻动手的具体第一步</label>
          <input name="firstStepAction" type="text" required data-concrete-check="1" placeholder="写今晚 15 分钟内能干完的具体动作" />
          <span class="field-hint live-slogan-tip"></span>
        </div>
        <div class="field-group">
          <label>哪天回来验收？</label>
          <input name="reviewDueDate" type="date" required value="${escapeHtml(dueVal)}" />
        </div>
      </div>
      <div class="field-group">
        <label>为了腾出时间做它，我明确暂停或放弃哪件不重要的事？</label>
        <input name="killList" type="text" required data-concrete-check="1" placeholder="例如：暂停支线项目 B，停止睡前无意识刷视频" />
        <span class="field-hint live-slogan-tip"></span>
      </div>
      <div class="field-group">
        <label>说句真话：之前一直拖着它，心里到底在怕什么？</label>
        <input name="fearTruth" type="text" required data-concrete-check="1" placeholder="例如：害怕真刀真枪做完后反响平平" />
        <span class="field-hint live-slogan-tip"></span>
      </div>
      <div class="field-group">
        <label>怎么算做成？（写一个到期看得见的验收标准）</label>
        <input name="falsifiableMilestone" type="text" required data-concrete-check="1" placeholder="例如：验收日前交付首个可独立运行的版本并给 3 位朋友试用" />
        <span class="field-hint live-slogan-tip"></span>
      </div>
      <details class="optional-details">
        <summary>可选增强：自估把握度与止损触发线（Annie Duke 止损法）</summary>
        <div class="form-grid" style="margin-top:0.75rem;margin-bottom:0;">
          <div class="field-group" style="margin-bottom:0;">
            <label style="display:flex;align-items:center;gap:0.4rem;">
              <input name="enableConfidence" type="checkbox" class="enable-conf-chk" />
              <span>记录此刻把握度：<span class="mono-num conf-val-out">60%</span></span>
            </label>
            <input name="confidencePercent" type="range" min="0" max="100" step="1" value="60" class="conf-slider-live" />
          </div>
          <div class="field-group" style="margin-bottom:0;">
            <label>止损触发线（留空则不设）</label>
            <input name="killCriteria" type="text" data-concrete-check="1" placeholder="例如：如果到期连最小原型都没跑通，就承认方向不对并止损" />
            <span class="field-hint live-slogan-tip"></span>
          </div>
        </div>
      </details>
      <div class="interceptor-alert hidden wb-error" role="alert"></div>
      <div style="display:flex;gap:0.6rem;flex-wrap:wrap;">
        <button type="submit" class="btn btn-cinnabar">一步创建并占入第 #${slotStr} 号名额</button>
        <button type="button" class="btn btn-quiet btn-close-slot-picker">取消</button>
      </div>
    </form>
  `;

  drawer.innerHTML = `
    <div class="drawer-head-row">
      <div>
        <h2 id="slot-picker-heading">为第 #${slotStr} 号空名额放入一件大事</h2>
        <p class="section-subnote" style="margin-bottom:0;">可以从下面已有清单里选一件升级，也可以直接新建一件并一次性占入此名额。</p>
      </div>
      <button type="button" class="btn btn-quiet btn-close-slot-picker">收起</button>
    </div>
    <div class="filter-pills" style="margin-bottom:1rem;">
      <button type="button" class="filter-pill ${tab === 'existing' ? 'is-active' : ''}" data-slot-tab="existing">从已有清单选一件 (${candidates.length})</button>
      <button type="button" class="filter-pill ${tab === 'create' ? 'is-active' : ''}" data-slot-tab="create">直接新建并占入 #${slotStr}</button>
    </div>
    ${tab === 'existing' ? existingHtml : createFormHtml}
  `;
  drawer.classList.remove('hidden');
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
    const pillsHtml = Object.entries(EMOTION_META)
      .map(
        ([key, meta]) => `
        <button type="button" class="emotion-pill ${item.emotionTag === key ? 'is-selected' : ''}" data-wb-emotion="${key}">${escapeHtml(meta.label)}</button>`
      )
      .join('');

    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.45rem;font-family:var(--font-serif);">修改草稿内容（尚未立字据或破冰前可自由纠错）</h4>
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
              <label>当时的日期（年 / 年月 / 年月日）</label>
              <input name="originDate" type="text" required value="${escapeHtml(item.originDate)}" />
            </div>
          </div>
          <div class="field-group">
            <label>当时卡住的情绪（可选）</label>
            <input name="emotionTag" type="hidden" value="${escapeHtml(item.emotionTag || '')}" />
            <div class="emotion-pill-row">${pillsHtml}</div>
          </div>
          <div class="field-group">
            <label>当时的话或原因</label>
            <textarea name="originQuote" required>${escapeHtml(item.originQuote)}</textarea>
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
    const todayVal = item.presentDate || appState.serverToday;
    const lockedFirstStep = Boolean(item.sealHash);
    const lockedPresentDate = Boolean(item.presentDate);
    const pillsHtml = Object.entries(EMOTION_META)
      .map(
        ([key, meta]) => `
        <button type="button" class="emotion-pill ${item.emotionTag === key ? 'is-selected' : ''}" data-spark-emotion="${key}">${escapeHtml(meta.label)}</button>`
      )
      .join('');
    const currentEmotionMeta = item.emotionTag ? EMOTION_META[item.emotionTag] : null;

    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.45rem;font-family:var(--font-serif);">今天就做第一步 · 打破拖延</h4>
        <p class="field-hint" style="margin:0 0 0.75rem;">
          只写一个<strong>今天 15 分钟内就能干完的具体动作</strong>。保存后可直接启动 15 分钟破冰倒计时，做完回来写感受或传照片即可生成前后对比图。
        </p>
        <form class="form-workbench-spark" data-item-id="${escapeHtml(item.id)}" data-sealed="${lockedFirstStep ? '1' : '0'}" data-date-locked="${lockedPresentDate ? '1' : '0'}">
          ${
            !lockedFirstStep
              ? `<div class="field-group">
                  <label>如果现在觉得难开头，点一个卡点获取 15 分钟起步建议（可选）：</label>
                  <input name="emotionTag" type="hidden" value="${escapeHtml(item.emotionTag || '')}" />
                  <div class="emotion-pill-row">${pillsHtml}</div>
                  <div class="spark-emotion-helper" style="display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem;">
                    <span class="field-hint spark-emotion-tip">${currentEmotionMeta ? escapeHtml(currentEmotionMeta.tip) : ''}</span>
                    <button type="button" class="mini-chip btn-apply-microstep ${currentEmotionMeta ? '' : 'hidden'}">填入这条起步建议</button>
                  </div>
                </div>`
              : ''
          }
          <div class="field-group">
            <label>今天 15 分钟内能完成的具体第一步${lockedFirstStep ? '（已随字据锁定）' : ''}</label>
            <input name="firstStepAction" type="text" ${lockedFirstStep ? 'readonly style="background:#eef1f5;color:#4a5970;"' : 'required data-concrete-check="1"'} value="${escapeHtml(item.firstStepAction || '')}" placeholder="例如：今晚 8 点打 5 分钟视频问清楚第一道步骤" />
            <span class="field-hint live-slogan-tip"></span>
          </div>
          <div class="form-grid">
            <div class="field-group">
              <label>做完后的感受或进展（如果还没做，先留空，保存后可立刻计时 15 分钟去做）</label>
              <textarea name="presentNote" placeholder="写下你真的迈出这一步之后发生了什么……">${escapeHtml(item.presentNote || '')}</textarea>
            </div>
            <div>
              <div class="field-group">
                <label>${lockedPresentDate ? '首次行动日期（已固定记录）' : '行动日期'}</label>
                <input name="presentDate" type="date" ${lockedPresentDate ? 'readonly style="background:#eef1f5;color:#4a5970;"' : ''} value="${escapeHtml(todayVal)}" />
              </div>
              <div class="field-group">
                <label>上传今天的新照片或截图（可选，用来生成前后对比图）</label>
                <input name="presentPhoto" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" />
              </div>
            </div>
          </div>
          <div class="interceptor-alert hidden wb-error" role="alert"></div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary" data-launch-timer="1">保存并立刻开始 15 分钟破冰计时</button>
            <button type="submit" class="btn" data-launch-timer="0">仅保存进展</button>
            <button type="button" class="btn btn-quiet btn-close-wb">取消</button>
          </div>
        </form>
      </div>
    `;
  }

  if (mode === 'milestone') {
    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.45rem;font-family:var(--font-serif);">追加阶段进展节点（记录长期成长轨迹）</h4>
        <p class="field-hint" style="margin:0 0 0.85rem;">
          长期大事不止“开始”和“现在”两个点。每次有重要进展就追加一个带日期和照片的节点，之后可任选两个节点生成前后对比图。
        </p>
        <form class="form-workbench-milestone" data-item-id="${escapeHtml(item.id)}">
          <div class="form-grid">
            <div class="field-group">
              <label>进展日期</label>
              <input name="date" type="date" required value="${escapeHtml(appState.serverToday)}" />
            </div>
            <div class="field-group">
              <label>附一张这一阶段的照片或截图（可选）</label>
              <input name="media" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" />
            </div>
          </div>
          <div class="field-group">
            <label>这一阶段完成了什么？</label>
            <textarea name="note" required placeholder="例如：把第二章草稿写完并拿给两位同行提了意见……"></textarea>
          </div>
          <div class="interceptor-alert hidden wb-error" role="alert"></div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary">记入时间轴</button>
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

function buildDiptychHtml(item) {
  const { nodes, left, right } = getSelectedPair(item);
  const showDiptych = nodes.length >= 2 || Boolean(item.originMediaUrl);
  if (!showDiptych) return '';

  if (!right) {
    const pastBgStyle = left.mediaUrl ? `background-image: url('${escapeHtml(left.mediaUrl)}');` : '';
    return `
      <div class="diptych-frame">
        <div class="diptych-header">
          <span>当年的记录底片 · ${escapeHtml(item.originDate)}</span>
          <span>点下方「今天就做第一步」并补上今天的进展后，可生成前后对比图</span>
        </div>
        <div class="diptych-stage" style="height:200px;">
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
          预览并保存对比图 (.PNG)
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
        <span>← 往左拖看前半段</span>
        <input type="range" class="diptych-curtain-range" min="0" max="100" value="52" aria-label="拖动对比前后时间点" />
        <span>往右拖看后半段 →</span>
      </div>
    </div>
  `;
}

function renderLedger(items) {
  const sampleBanner = document.getElementById('sample-banner');
  const sampleItemCount = items.filter((it) => it.isSample).length;
  const sampleRuleCount = (appState?.rules || []).filter((r) => r.isSample).length;
  const hasSamples = sampleItemCount > 0 || sampleRuleCount > 0;
  sampleBanner.classList.toggle('hidden', !hasSamples);
  const sampleTextEl = document.getElementById('sample-banner-text');
  if (sampleTextEl && hasSamples) {
    sampleTextEl.innerHTML =
      sampleItemCount > 0
        ? `<strong>下面有 ${sampleItemCount} 条帮你熟悉玩法的示例</strong>（修改或立字据后会自动转为你的个人记录，不会被清空）。准备好时可点右侧一键清空其余示例。`
        : `<strong>「我的拖延自查表」中还有 ${sampleRuleCount} 条默认示例规则</strong>，你可以保留使用或点右侧清空。`;
  }

  const driftingItems = items.filter((it) => it.status === 'drifting');
  const driftingTotalDays = driftingItems.reduce((sum, it) => sum + (it.elapsedDays || 0), 0);
  const calloutEl = document.getElementById('drifting-total-callout');
  if (driftingItems.length > 0 && driftingTotalDays > 0) {
    calloutEl.textContent = `一直拖着的 ${driftingItems.length} 件事，合计已在后台悬置 ${driftingTotalDays.toLocaleString('zh-CN')} 天`;
    calloutEl.classList.remove('hidden');
  } else {
    calloutEl.classList.add('hidden');
  }

  const filtered = currentFilter === 'all' ? items : items.filter((it) => it.status === currentFilter);
  document.getElementById('ledger-stats-summary').textContent = `共 ${items.length} 条记录 · 显示 ${filtered.length} 条`;

  const listEl = document.getElementById('ledger-list');
  if (filtered.length === 0) {
    listEl.innerHTML = `
      <div class="empty-ledger-box">
        <p style="font-family:var(--font-serif);font-size:1.15rem;margin:0 0 0.5rem;">这里还是空的</p>
        <p class="field-hint" style="margin:0 0 1rem;">把脑海里那件老说“改天再做”的事写下来，看看它其实已经悬着多少天了。</p>
        <button type="button" class="btn btn-primary" id="btn-empty-salvage">+ 记第一件拖延的事</button>
      </div>
    `;
    document.getElementById('btn-empty-salvage')?.addEventListener('click', () => openSalvageDrawer());
    return;
  }

  listEl.innerHTML = filtered
    .map((item) => {
      const tagClass = `tag-${item.status}`;
      const slotBadge =
        item.status === 'slotted' && item.slotIndex
          ? `<span class="status-tag tag-slotted mono-num">占名额 #${String(item.slotIndex).padStart(2, '0')}</span>`
          : '';
      const emotionBadge =
        item.emotionTag && EMOTION_META[item.emotionTag]
          ? `<span class="emotion-badge">卡点：${escapeHtml(EMOTION_META[item.emotionTag].label)}</span>`
          : '';
      const sampleBadge = item.isSample ? `<span class="sample-tag">示例</span>` : '';

      const covenantCells = [];
      if (item.firstStepAction) {
        covenantCells.push(`<div class="covenant-cell"><strong>第一步具体行动</strong><span>${escapeHtml(item.firstStepAction)}</span></div>`);
      }
      if (item.killList) {
        covenantCells.push(`<div class="covenant-cell"><strong>为了做它，明确放弃/暂停</strong><span>${escapeHtml(item.killList)}</span></div>`);
      }
      if (item.fearTruth) {
        covenantCells.push(`<div class="covenant-cell"><strong>心里真正害怕的事</strong><span>${escapeHtml(item.fearTruth)}</span></div>`);
      }
      if (item.falsifiableMilestone) {
        covenantCells.push(
          `<div class="covenant-cell"><strong>验收标准${item.reviewDueDate ? `（验收日 ${escapeHtml(item.reviewDueDate)}）` : ''}</strong><span>${escapeHtml(item.falsifiableMilestone)}</span></div>`
        );
      }
      if (item.confidencePercent != null) {
        covenantCells.push(`<div class="covenant-cell"><strong>立据时自估把握度</strong><span class="mono-num">${item.confidencePercent}%</span></div>`);
      }
      if (item.killCriteria) {
        covenantCells.push(`<div class="covenant-cell"><strong>止损触发线</strong><span>${escapeHtml(item.killCriteria)}</span></div>`);
      }
      if (item.status === 'released' && item.releaseNote) {
        covenantCells.push(
          `<div class="covenant-cell"><strong>放下理由${item.releasedAt ? ` · ${escapeHtml(item.releasedAt.slice(0, 10))}` : ''}</strong><span>${escapeHtml(item.releaseNote)}</span></div>`
        );
      }

      const milestonesHtml =
        item.milestones && item.milestones.length > 0
          ? `
            <div class="milestone-timeline">
              <strong style="font-size:0.82rem;color:var(--ink-secondary);">阶段进展时间轴（${item.milestones.length} 个节点）：</strong>
              <div class="milestone-timeline-list">
                ${[...item.milestones]
                  .sort((a, b) => a.date.localeCompare(b.date))
                  .map(
                    (m) => `
                  <div class="milestone-node">
                    <div class="milestone-node-date">${escapeHtml(m.date)}</div>
                    <div>${escapeHtml(m.note)}</div>
                    ${m.mediaUrl ? `<img class="milestone-thumb" src="${escapeHtml(m.mediaUrl)}" alt="阶段进展配图" />` : ''}
                  </div>`
                  )
                  .join('')}
              </div>
            </div>`
          : '';

      const sealBarHtml = item.sealHash
        ? `
          <div class="seal-stamp-bar">
            <span class="seal-wax-mark">字据已锁定 · 原文不可偷改</span>
            <span class="seal-hash-code">防篡改指纹 SHA-256: ${escapeHtml(item.sealHash)}</span>
          </div>`
        : '';

      const verdictsHtml =
        item.verdicts && item.verdicts.length > 0
          ? `
            <div class="verdict-history">
              <strong style="font-size:0.8rem;color:var(--ink-secondary);">到期复盘记录（${item.verdicts.length} 条）：</strong>
              ${item.verdicts
                .map(
                  (v) => `
                  <div class="verdict-row">
                    <div>
                      <strong>[${escapeHtml(VERDICT_LABELS[v.outcome] || v.outcome)}]</strong>
                      <span class="mono-num field-hint"> · ${escapeHtml(v.createdAt.slice(0, 10))}</span>
                    </div>
                    <div style="margin:0.2rem 0;">${escapeHtml(v.reflection)}</div>
                    <div class="seal-hash-code" style="font-size:0.7rem;">校验指纹: ${escapeHtml(v.entryHash.slice(0, 24))}…</div>
                  </div>`
                )
                .join('')}
            </div>`
          : '';

      const isSealed = Boolean(item.sealHash);
      const canEditDraft = item.status === 'drifting' && !isSealed && !item.presentDate;
      const canAddMilestone = item.status === 'sparked' || item.status === 'slotted';
      const canRunFocusTimer = item.status !== 'released' && Boolean(item.firstStepAction);
      const nextStepHint =
        item.status === 'drifting'
          ? '给这件事选一条出路：'
          : item.status === 'sparked'
            ? '继续推进，或升级成占名额的长期大事：'
            : item.status === 'slotted'
              ? '这件大事已占一个名额：'
              : '';

      return `
        <article id="item-card-${escapeHtml(item.id)}" class="ledger-sheet status-${escapeHtml(item.status)}">
          <div class="sheet-top-meta">
            <div class="badge-group">
              <span class="status-tag ${tagClass}">${escapeHtml(STATUS_LABELS[item.status] || item.status)}</span>
              ${slotBadge}
              <span class="category-label">${escapeHtml(CATEGORY_LABELS[item.category] || item.category)}</span>
              ${emotionBadge}
              ${sampleBadge}
            </div>
            <div class="elapsed-banner">
              <span class="field-hint">从 ${escapeHtml(item.originDate)} 到今天已过去</span>
              <span class="elapsed-days-num">${escapeHtml(formatDaysHuman(item.elapsedDays, item.isApproximateElapsed))}</span>
            </div>
          </div>

          <h3 class="sheet-title">${escapeHtml(item.title)}</h3>

          <blockquote class="origin-quote-box">
            <span class="origin-quote-date">当年的记录 · ${escapeHtml(item.originDate)}</span>
            ${escapeHtml(item.originQuote)}
          </blockquote>

          ${buildDiptychHtml(item)}
          ${covenantCells.length > 0 ? `<div class="covenant-grid">${covenantCells.join('')}</div>` : ''}
          ${milestonesHtml}
          ${sealBarHtml}
          ${verdictsHtml}

          ${nextStepHint ? `<p class="sheet-next-hint">${nextStepHint}</p>` : ''}

          <div class="sheet-actions" style="${nextStepHint ? 'margin-top:0.35rem;border-top:none;padding-top:0;' : ''}">
            ${
              item.status !== 'released'
                ? `<button type="button" class="btn btn-primary btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="spark">
                    ${item.status === 'sparked' ? '补充首次进展与照片' : '今天就做第一步'}
                  </button>`
                : ''
            }
            ${
              canRunFocusTimer
                ? `<button type="button" class="btn btn-open-focus" data-id="${escapeHtml(item.id)}">15 分钟破冰计时</button>`
                : ''
            }
            ${
              canAddMilestone
                ? `<button type="button" class="btn btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="milestone">+ 追加阶段进展</button>`
                : ''
            }
            ${
              !isSealed && item.status !== 'released'
                ? `<button type="button" class="btn btn-brass btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="slot">占一个名额 · 立字据</button>`
                : isSealed
                  ? `<button type="button" class="btn btn-brass btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="verdict">到期对照复盘</button>`
                  : ''
            }
            ${
              item.reviewDueDate || isSealed
                ? `<a class="btn" href="/api/items/${encodeURIComponent(item.id)}/wakeup.ics" download>导出日历提醒 (.ics)</a>`
                : ''
            }
            ${
              item.status !== 'released'
                ? `<button type="button" class="btn btn-quiet btn-reprint-receipt" data-id="${escapeHtml(item.id)}">印出欠条</button>`
                : ''
            }
            ${
              canEditDraft
                ? `<button type="button" class="btn btn-quiet btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="edit">修改草稿</button>`
                : ''
            }
            ${
              item.status !== 'released'
                ? `<button type="button" class="btn btn-quiet btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="release">正式放下，不再内耗</button>`
                : ''
            }
            ${
              !isSealed || item.isSample
                ? `<button type="button" class="btn btn-quiet btn-delete-item" data-id="${escapeHtml(item.id)}">删除</button>`
                : ''
            }
          </div>

          ${buildWorkbenchHtml(item)}
        </article>
      `;
    })
    .join('');
}

function renderRules(rules) {
  document.getElementById('nav-rule-count').textContent = String(rules.length);
  const grid = document.getElementById('rules-grid');
  if (rules.length === 0) {
    grid.innerHTML = `<div class="empty-ledger-box"><p style="margin:0;">自查表目前是空的。在上面写一条你最常用来拖延的借口，以后立大目标前会自动弹出来提醒你。</p></div>`;
    return;
  }
  grid.innerHTML = rules
    .map(
      (r) => `
      <article class="rule-plate">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;">
          <h3>常见借口：「${escapeHtml(r.excusePattern)}」</h3>
          ${r.isSample ? '<span class="sample-tag">示例</span>' : ''}
        </div>
        <div class="rule-arrow-step"><strong>警惕迹象：</strong>${escapeHtml(r.redFlagSignal)}</div>
        <div class="rule-arrow-step is-hard"><strong>立刻打断动作：</strong>${escapeHtml(r.hardInterceptor)}</div>
        <div style="margin-top:0.9rem;display:flex;justify-content:space-between;align-items:center;">
          <span class="field-hint mono-num">记于 ${escapeHtml(r.createdAt.slice(0, 10))}</span>
          <button type="button" class="btn btn-quiet btn-delete-rule" data-rule-id="${escapeHtml(r.id)}" style="padding:0.25rem 0.65rem;font-size:0.78rem;">删除</button>
        </div>
      </article>`
    )
    .join('');
}

// ----------------------------------------------------------------------------
// P1-1: Quiet 5 / 15 / 25-Min Break-the-Ice Focus Timer + Soft Synthesized Chime
// ----------------------------------------------------------------------------

function playGentleChime() {
  if (!document.getElementById('chk-focus-sound')?.checked) return;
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
  const item = appState?.items.find((it) => it.id === previewState.itemId);
  if (!item) return null;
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
// P2-2: 5-Minute Gentle Clearing Ritual Modal
// ----------------------------------------------------------------------------

function renderRitualBody() {
  const body = document.getElementById('ritual-body');
  const prog = document.getElementById('ritual-progress-label');
  const total = ritualState.queue.length;
  if (ritualState.index >= total) {
    prog.textContent = `清理完成 · 共过目 ${total} 件`;
    body.innerHTML = `
      <h2 id="ritual-modal-title" style="font-family:var(--font-serif);margin:0 0 0.6rem;">这轮悬置清理已完成</h2>
      <p class="section-subnote">该放下的放下，该留着的留着——大脑后台不再被模糊的愧疚占满。</p>
      <button type="button" id="btn-ritual-finish" class="btn btn-primary">回到我的清单</button>
    `;
    document.getElementById('btn-ritual-finish')?.addEventListener('click', () => {
      document.getElementById('ritual-modal').classList.add('hidden');
    });
    return;
  }

  const itemId = ritualState.queue[ritualState.index];
  const item = appState?.items.find((it) => it.id === itemId);
  if (!item || item.status !== 'drifting') {
    ritualState.index++;
    renderRitualBody();
    return;
  }

  prog.textContent = `5 分钟温和清理 · 第 ${ritualState.index + 1} / ${total} 件`;
  body.innerHTML = `
    <p class="field-hint" style="margin:0 0 0.25rem;">距 ${escapeHtml(item.originDate)} 已在后台悬置 <strong style="color:var(--cinnabar);">${escapeHtml(formatDaysHuman(item.elapsedDays, item.isApproximateElapsed))}</strong></p>
    <h2 id="ritual-modal-title" style="font-family:var(--font-serif);margin:0 0 0.75rem;font-size:1.4rem;">${escapeHtml(item.title)}</h2>
    <blockquote class="origin-quote-box" style="margin-bottom:1.1rem;">${escapeHtml(item.originQuote)}</blockquote>
    ${
      ritualState.releasing
        ? `<form id="form-ritual-release" data-item-id="${escapeHtml(item.id)}">
            <div class="field-group">
              <label>写一句简短的告别理由，正式释放心理内存：</label>
              <textarea name="releaseNote" required placeholder="例如：时过境迁，这件事已经不再适合现在的我，今天正式放下。"></textarea>
            </div>
            <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
              <button type="submit" class="btn btn-primary">确认放下并看下一件</button>
              <button type="button" id="btn-ritual-cancel-rel" class="btn btn-quiet">返回选择</button>
            </div>
          </form>`
        : `<div style="display:flex;flex-wrap:wrap;gap:0.6rem;">
            <button type="button" id="btn-ritual-act" class="btn btn-primary" data-id="${escapeHtml(item.id)}">今天就干 5 分钟第一步</button>
            <button type="button" id="btn-ritual-keep" class="btn">先留着，看下一件</button>
            <button type="button" id="btn-ritual-release-step" class="btn btn-quiet">正式放下，卸载负担</button>
          </div>`
    }
  `;

  document.getElementById('btn-ritual-keep')?.addEventListener('click', () => {
    ritualState.index++;
    ritualState.releasing = false;
    renderRitualBody();
  });
  document.getElementById('btn-ritual-release-step')?.addEventListener('click', () => {
    ritualState.releasing = true;
    renderRitualBody();
  });
  document.getElementById('btn-ritual-cancel-rel')?.addEventListener('click', () => {
    ritualState.releasing = false;
    renderRitualBody();
  });
  document.getElementById('btn-ritual-act')?.addEventListener('click', (e) => {
    const id = e.currentTarget.dataset.id;
    document.getElementById('ritual-modal').classList.add('hidden');
    switchWorkspace('pane-ledger');
    activeWorkbench = { itemId: id, mode: 'spark' };
    renderLedger(appState.items);
    document.getElementById(`item-card-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  document.getElementById('form-ritual-release')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = e.currentTarget.dataset.itemId;
    const note = e.currentTarget.elements.namedItem('releaseNote').value.trim();
    try {
      const nextState = await apiRequest(`/api/items/${encodeURIComponent(id)}/release`, {
        method: 'POST',
        body: { releaseNote: note },
      });
      applyState(nextState);
      ritualState.index++;
      ritualState.releasing = false;
      renderRitualBody();
      showToast('已正式放下并归档。');
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

// ----------------------------------------------------------------------------
// State Orchestration & Event Wiring
// ----------------------------------------------------------------------------

function applyState(nextState) {
  appState = nextState;
  syncMachineYearOptions(appState.serverToday);
  renderObservatory(appState.profile, appState.computation, appState.items);
  renderTopReminders(appState.items, appState.serverToday);
  renderSavedPeek(appState.items);
  renderSlotPickerDrawer();
  renderLedger(appState.items);
  renderRules(appState.rules);
  if (activeReceipt?.id) {
    const fresh = appState.items.find((it) => it.id === activeReceipt.id);
    if (fresh && fresh.status !== 'released') {
      activeReceipt = buildReceiptFromItem(fresh);
    }
  }
}

function switchWorkspace(paneId) {
  document.querySelectorAll('.workspace-tab').forEach((tab) => {
    const active = tab.dataset.pane === paneId;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('.workspace-pane').forEach((pane) => {
    pane.classList.toggle('is-active', pane.id === paneId);
  });
}

function openSalvageDrawer() {
  activeSlotPicker = null;
  renderSlotPickerDrawer();
  switchWorkspace('pane-ledger');
  const drawer = document.getElementById('salvage-drawer');
  drawer.classList.remove('hidden');
  drawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  document.getElementById('salvage-title')?.focus();
}

function scheduleProfileSave(draftProfile) {
  const preview = computePreviewLocally(draftProfile, appState.computation.occupiedSlots);
  renderObservatory(draftProfile, preview, appState.items);
  if (profileSaveTimer) clearTimeout(profileSaveTimer);
  profileSaveTimer = setTimeout(async () => {
    try {
      const updated = await apiRequest('/api/profile', { method: 'PUT', body: draftProfile });
      applyState(updated);
    } catch (err) {
      showToast(err.message, true);
      applyState(appState);
    }
  }, 260);
}

function readDraftProfileFromDom() {
  let sleep = Number(document.getElementById('input-sleep').value);
  let obligation = Number(document.getElementById('input-obligation').value);
  if (sleep + obligation > 23.5) obligation = Math.max(0, 23.5 - sleep);
  return {
    ...appState.profile,
    horizonYears: Number(document.getElementById('input-horizon').value),
    sleepAndSurvivalHoursPerDay: sleep,
    obligationHoursPerDay: obligation,
    fragmentationTaxPercent: Number(document.getElementById('input-frag').value),
    blocksPerOpus: Number(document.getElementById('input-opus-cost').value),
  };
}

function setSalvageDateYearsAgo(yearsAgo) {
  const todayStr = appState?.serverToday || new Date().toISOString().slice(0, 10);
  const [y, m] = todayStr.split('-').map(Number);
  const dateInput = document.getElementById('salvage-date');
  if (!dateInput) return;
  dateInput.value = yearsAgo === 0 ? todayStr : `${Math.max(1950, y - yearsAgo)}-${String(m).padStart(2, '0')}`;
  document.getElementById('salvage-date-preview').textContent = previewOriginDateGap(dateInput.value);
}

function selectSalvageEmotion(key) {
  const hidden = document.getElementById('salvage-emotion');
  const nextVal = hidden.value === key ? '' : key;
  hidden.value = nextVal;
  document.querySelectorAll('#salvage-emotion-pills .emotion-pill').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.emotion === nextVal);
  });
  document.getElementById('salvage-emotion-tip').textContent = nextVal && EMOTION_META[nextVal] ? EMOTION_META[nextVal].tip : '';
}

function bindEvents() {
  // Global live anti-slogan & confidence slider listener
  document.addEventListener('input', (e) => {
    const target = e.target;
    if (target instanceof HTMLElement && target.dataset.concreteCheck === '1') {
      const tip = target.closest('.field-group, .rcpt-field')?.querySelector('.live-slogan-tip');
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

  // ==========================================================================
  // Front Door: 《改天》实体欠条机 Events
  // ==========================================================================

  document.getElementById('btn-brand-home')?.addEventListener('click', () => openMachineView(true));
  document.getElementById('btn-toggle-drawer')?.addEventListener('click', () => openDrawerView('pane-ledger'));
  document.getElementById('btn-back-to-machine')?.addEventListener('click', () => openMachineView(false));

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

    const quote = document.getElementById('machine-quote-input').value.trim();
    if (!quote) {
      errEl.textContent = '先写一句你一直拖到今天的「改天」，或者直接点下面的现成例子试试。';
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

    runFlipRevealAndPrint({
      id: null,
      isSaved: false,
      isPresetDemo: false,
      title: quote,
      originQuote: quote,
      originDate: parsed.dateStr,
      category: guessCategoryFromText(quote),
      elapsedDays: parsed.elapsedDays,
      isApprox: parsed.isApprox,
      status: 'drifting',
      presentDate: null,
      presentNote: null,
      firstStepAction: null,
      sealHash: null,
    });
  });

  // 4 instant starter chips for 1-click stranger tryout
  document.querySelectorAll('.instant-chip[data-try-title]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const todayStr = appState?.serverToday || new Date().toISOString().slice(0, 10);
      const parsed = parseMachineOriginDate(chip.dataset.tryDate, todayStr);
      runFlipRevealAndPrint({
        id: null,
        isSaved: false,
        isPresetDemo: true,
        title: chip.dataset.tryTitle,
        originQuote: chip.dataset.tryQuote || chip.dataset.tryTitle,
        originDate: chip.dataset.tryDate,
        category: chip.dataset.tryCat || 'self',
        elapsedDays: parsed.ok ? parsed.elapsedDays : 0,
        isApprox: parsed.ok ? parsed.isApprox : true,
        status: 'drifting',
        presentDate: null,
        presentNote: null,
        firstStepAction: null,
        sealHash: null,
      });
    });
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

  // Receipt Action: Save vertical thermal receipt PNG
  document.getElementById('btn-rcpt-save-png')?.addEventListener('click', () => {
    if (activeReceipt) exportReceiptPng(activeReceipt);
  });

  // Receipt Action: Store into drawer / jump to drawer if already stored
  document.getElementById('btn-rcpt-store')?.addEventListener('click', async () => {
    if (!activeReceipt) return;
    if (activeReceipt.id) {
      const targetId = activeReceipt.id;
      openDrawerView('pane-ledger');
      currentFilter = 'all';
      document.querySelectorAll('.filter-pill[data-filter]').forEach((p) => p.classList.toggle('is-active', p.dataset.filter === 'all'));
      if (appState) renderLedger(appState.items);
      document.getElementById(`item-card-${targetId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
        },
      });
      const created = nextState.items[nextState.items.length - 1];
      applyState(nextState);
      if (created) {
        activeReceipt = buildReceiptFromItem(created);
        document.getElementById('btn-rcpt-store').textContent = '已存在「我的抽屉」中 · 去查看';
      }
      showToast('已收进你的本地抽屉，随时可回来兑现或归档。');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Receipt Action: Switch to new receipt
  document.getElementById('btn-rcpt-new')?.addEventListener('click', () => {
    document.getElementById('machine-quote-input').value = '';
    showMachineStage('stage-compose');
    document.getElementById('machine-quote-input')?.focus();
  });

  document.getElementById('btn-after-tear-new')?.addEventListener('click', () => {
    document.getElementById('machine-quote-input').value = '';
    showMachineStage('stage-compose');
    document.getElementById('machine-quote-input')?.focus();
  });

  document.getElementById('btn-after-tear-drawer')?.addEventListener('click', () => openDrawerView('pane-ledger'));

  // Receipt Action: Diptych PNG preview directly from studio desk
  document.getElementById('btn-rcpt-diptych')?.addEventListener('click', async () => {
    if (activeReceipt?.id) await openDiptychPreview(activeReceipt.id);
  });

  // Receipt Action: Fulfill panel toggle & submit
  document.getElementById('btn-rcpt-fulfill')?.addEventListener('click', () => {
    if (!activeReceipt) return;
    document.getElementById('rcpt-tear-panel')?.classList.add('hidden');
    const panel = document.getElementById('rcpt-fulfill-panel');
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    if (willOpen) {
      const actionInput = document.getElementById('rcpt-fulfill-action');
      const noteInput = document.getElementById('rcpt-fulfill-note');
      const pastPhotoField = document.getElementById('rcpt-fulfill-past-photo')?.closest('.rcpt-field');
      const existingItem = activeReceipt.id ? appState?.items.find((it) => it.id === activeReceipt.id) : null;
      const canAttachOriginPhoto = !existingItem || (existingItem.status === 'drifting' && !existingItem.sealHash && !existingItem.presentDate);
      pastPhotoField?.classList.toggle('hidden', !canAttachOriginPhoto);
      actionInput.readOnly = Boolean(existingItem?.sealHash);
      if (activeReceipt.firstStepAction && !actionInput.value) actionInput.value = activeReceipt.firstStepAction;
      if (activeReceipt.presentNote && !noteInput.value) noteInput.value = activeReceipt.presentNote;
      document.getElementById('rcpt-fulfill-error')?.classList.add('hidden');
      panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      (actionInput.readOnly ? noteInput : actionInput)?.focus();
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

      applyState(nextState);
      const updatedItem = nextState.items.find((it) => it.id === itemId);
      if (updatedItem) {
        activeReceipt = buildReceiptFromItem(updatedItem);
        renderReceiptCard(activeReceipt);
        playStampSound();
        if (launchTimer) {
          openFocusTimer(updatedItem, 15, true);
        } else {
          showToast('已盖上「已兑现」印章！现在可保存欠条或生成前后对比图。');
        }
      }
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  // Receipt Action: Tear panel toggle, presets & physical rip ceremony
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
  document.querySelectorAll('.tear-preset-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const input = document.getElementById('rcpt-tear-reason');
      if (input) input.value = chip.dataset.tearReason || '';
    });
  });

  document.getElementById('form-rcpt-tear')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeReceipt) return;
    const errBox = document.getElementById('rcpt-tear-error');
    errBox.classList.add('hidden');
    const releaseNote = document.getElementById('rcpt-tear-reason').value.trim();
    if (!releaseNote) {
      errBox.textContent = '写一句简短的告别理由，再亲手把它撕掉吧。';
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
      triggerTearCeremony(snapshot, persisted);
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  // Due & Anniversary banner jumps
  document.getElementById('due-reminder-banner').addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-jump-due');
    if (!btn) return;
    currentFilter = 'all';
    document.querySelectorAll('.filter-pill[data-filter]').forEach((p) => p.classList.toggle('is-active', p.dataset.filter === 'all'));
    activeWorkbench = { itemId: btn.dataset.id, mode: btn.dataset.mode || 'verdict' };
    renderLedger(appState.items);
    document.getElementById(`item-card-${btn.dataset.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  document.getElementById('anniversary-banner').addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-jump-card');
    if (!btn) return;
    currentFilter = 'all';
    document.querySelectorAll('.filter-pill[data-filter]').forEach((p) => p.classList.toggle('is-active', p.dataset.filter === 'all'));
    renderLedger(appState.items);
    document.getElementById(`item-card-${btn.dataset.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  // 5-Min Clearing Ritual open/close
  document.getElementById('btn-open-ritual').addEventListener('click', () => {
    if (!appState) return;
    const queue = appState.items.filter((it) => it.status === 'drifting').map((it) => it.id);
    if (queue.length === 0) return;
    ritualState = { queue, index: 0, releasing: false };
    renderRitualBody();
    document.getElementById('ritual-modal').classList.remove('hidden');
  });
  document.getElementById('btn-close-ritual').addEventListener('click', () => {
    document.getElementById('ritual-modal').classList.add('hidden');
  });

  // Collapsible sliders
  document.getElementById('btn-toggle-sieve')?.addEventListener('click', (e) => {
    const box = document.getElementById('sieve-sliders-box');
    const expanded = box.classList.contains('hidden');
    box.classList.toggle('hidden', !expanded);
    e.currentTarget.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    e.currentTarget.textContent = expanded ? '收起作息微调' : '按我的真实作息微调参数';
  });

  // Workspace tabs
  document.querySelectorAll('.workspace-tab').forEach((tab) => {
    tab.addEventListener('click', () => switchWorkspace(tab.dataset.pane));
  });

  // Horizon presets & sliders
  document.querySelectorAll('.preset-btn[data-horizon]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!appState) return;
      document.getElementById('input-horizon').value = btn.dataset.horizon;
      scheduleProfileSave(readDraftProfileFromDom());
    });
  });
  ['input-horizon', 'input-sleep', 'input-obligation', 'input-frag', 'input-opus-cost'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', () => {
      if (!appState) return;
      scheduleProfileSave(readDraftProfileFromDom());
    });
  });

  // Monolith grid clicks (P0-4 dual choice for empty slot!)
  document.getElementById('monolith-grid').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || !appState) return;
    if (btn.dataset.jumpItem) {
      switchWorkspace('pane-ledger');
      currentFilter = 'all';
      document.querySelectorAll('.filter-pill[data-filter]').forEach((p) => p.classList.toggle('is-active', p.dataset.filter === 'all'));
      renderLedger(appState.items);
      document.getElementById(`item-card-${btn.dataset.jumpItem}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (btn.dataset.claimSlot) {
      const slotNum = Number(btn.dataset.claimSlot);
      switchWorkspace('pane-ledger');
      document.getElementById('salvage-drawer').classList.add('hidden');
      const hasCandidates = appState.items.some((it) => !it.sealHash && (it.status === 'drifting' || it.status === 'sparked'));
      activeSlotPicker = { slotIndex: slotNum, tab: hasCandidates ? 'existing' : 'create' };
      renderSlotPickerDrawer();
      document.getElementById('slot-picker-drawer')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });

  // Slot picker drawer interactions
  const slotPickerEl = document.getElementById('slot-picker-drawer');
  slotPickerEl.addEventListener('click', (e) => {
    if (e.target.closest('.btn-close-slot-picker')) {
      activeSlotPicker = null;
      renderSlotPickerDrawer();
      return;
    }
    const tabBtn = e.target.closest('[data-slot-tab]');
    if (tabBtn && activeSlotPicker) {
      activeSlotPicker.tab = tabBtn.dataset.slotTab;
      renderSlotPickerDrawer();
      return;
    }
    const pickBtn = e.target.closest('[data-pick-existing]');
    if (pickBtn) {
      const itemId = pickBtn.dataset.pickExisting;
      const targetSlot = Number(pickBtn.dataset.targetSlot);
      activeSlotPicker = null;
      renderSlotPickerDrawer();
      currentFilter = 'all';
      document.querySelectorAll('.filter-pill[data-filter]').forEach((p) => p.classList.toggle('is-active', p.dataset.filter === 'all'));
      activeWorkbench = { itemId, mode: 'slot', preferredSlot: targetSlot };
      renderLedger(appState.items);
      document.getElementById(`item-card-${itemId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  slotPickerEl.addEventListener('submit', async (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement) || form.id !== 'form-create-and-slot') return;
    e.preventDefault();
    const errBox = form.querySelector('.wb-error');
    if (errBox) errBox.classList.add('hidden');
    try {
      const ackBoxes = form.querySelectorAll('input[name="ackRule"]:checked');
      const acknowledgedRuleIds = Array.from(ackBoxes).map((cb) => cb.value);
      const rawKillCriteria = form.elements.namedItem('killCriteria')?.value?.trim() || '';
      const rawConf = form.elements.namedItem('confidencePercent')?.value;
      const confEnabled = Boolean(form.elements.namedItem('enableConfidence')?.checked);

      const nextState = await apiRequest('/api/items/create-and-slot', {
        method: 'POST',
        body: {
          title: form.elements.namedItem('title').value.trim(),
          category: form.elements.namedItem('category').value,
          originDate: form.elements.namedItem('originDate').value.trim(),
          originQuote: form.elements.namedItem('originQuote').value.trim(),
          slotIndex: Number(form.dataset.targetSlot),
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
      activeSlotPicker = null;
      applyState(nextState);
      showToast(`已一步创建并占入第 #${String(form.dataset.targetSlot).padStart(2, '0')} 号名额！`);
    } catch (err) {
      if (errBox) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      } else showToast(err.message, true);
    }
  });

  // Salvage drawer toggles, emotion pills, inspiration chips & submit
  document.getElementById('btn-toggle-salvage').addEventListener('click', () => {
    const drawer = document.getElementById('salvage-drawer');
    if (drawer.classList.contains('hidden')) openSalvageDrawer();
    else drawer.classList.add('hidden');
  });
  document.getElementById('btn-cancel-salvage').addEventListener('click', () => document.getElementById('salvage-drawer').classList.add('hidden'));
  document.getElementById('btn-cancel-salvage-bottom')?.addEventListener('click', () => document.getElementById('salvage-drawer').classList.add('hidden'));

  document.getElementById('salvage-emotion-pills')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-emotion]');
    if (btn) selectSalvageEmotion(btn.dataset.emotion);
  });

  document.querySelectorAll('.chip-btn[data-preset]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const preset = INSPIRATION_PRESETS[chip.dataset.preset];
      if (!preset) return;
      document.getElementById('salvage-category').value = preset.category;
      document.getElementById('salvage-title').value = preset.title;
      document.getElementById('salvage-quote').value = preset.quote;
      setSalvageDateYearsAgo(preset.yearsAgo);
      document.getElementById('salvage-emotion').value = '';
      if (preset.emotion) selectSalvageEmotion(preset.emotion);
      document.getElementById('salvage-title').focus();
    });
  });

  document.querySelectorAll('.mini-chip[data-years-ago]').forEach((chip) => {
    chip.addEventListener('click', () => setSalvageDateYearsAgo(Number(chip.dataset.yearsAgo)));
  });
  document.getElementById('salvage-date')?.addEventListener('input', (e) => {
    document.getElementById('salvage-date-preview').textContent = previewOriginDateGap(e.target.value);
  });

  document.getElementById('form-salvage').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('salvage-error');
    errBox.classList.add('hidden');
    try {
      const photoFile = document.getElementById('salvage-photo').files?.[0] || null;
      const originMediaDataUrl = await readFileAsDataUrl(photoFile);
      const emotionTag = document.getElementById('salvage-emotion').value || null;
      const nextState = await apiRequest('/api/items', {
        method: 'POST',
        body: {
          title: document.getElementById('salvage-title').value.trim(),
          category: document.getElementById('salvage-category').value,
          originDate: document.getElementById('salvage-date').value.trim(),
          originQuote: document.getElementById('salvage-quote').value.trim(),
          ...(emotionTag ? { emotionTag } : {}),
          ...(originMediaDataUrl ? { originMediaDataUrl } : {}),
        },
      });
      e.target.reset();
      document.getElementById('salvage-emotion').value = '';
      document.querySelectorAll('#salvage-emotion-pills .emotion-pill').forEach((b) => b.classList.remove('is-selected'));
      document.getElementById('salvage-emotion-tip').textContent = '';
      document.getElementById('salvage-date-preview').textContent = previewOriginDateGap('');
      document.getElementById('salvage-drawer').classList.add('hidden');
      currentFilter = 'all';
      document.querySelectorAll('.filter-pill[data-filter]').forEach((p) => p.classList.toggle('is-active', p.dataset.filter === 'all'));
      applyState(nextState);
      const createdItem = nextState.items[nextState.items.length - 1];
      if (createdItem) {
        showToast(`已存入清单：距今已经过去 ${formatDaysHuman(createdItem.elapsedDays, createdItem.isApproximateElapsed)}。`);
        document.getElementById(`item-card-${createdItem.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  // Clear samples (P0-2 inline 2-step confirmation)
  document.getElementById('btn-clear-samples').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!requireSecondClick(btn, '再点一次确认清空全部示例')) return;
    try {
      const nextState = await apiRequest('/api/samples', { method: 'DELETE' });
      activeWorkbench = null;
      activeSlotPicker = null;
      applyState(nextState);
      showToast('示例已全部清空，现在可以放心记录自己的事了。');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Filter pills
  document.querySelectorAll('.filter-pill[data-filter]').forEach((pill) => {
    pill.addEventListener('click', () => {
      currentFilter = pill.dataset.filter;
      document.querySelectorAll('.filter-pill[data-filter]').forEach((p) => p.classList.toggle('is-active', p === pill));
      if (appState) renderLedger(appState.items);
    });
  });

  // Ledger delegated events
  const ledgerList = document.getElementById('ledger-list');

  ledgerList.addEventListener('input', (e) => {
    if (e.target.classList.contains('diptych-curtain-range')) {
      const frame = e.target.closest('.diptych-frame');
      const presentLayer = frame?.querySelector('.diptych-present');
      if (presentLayer) presentLayer.style.clipPath = `inset(0 0 0 ${100 - Number(e.target.value)}%)`;
    }
  });

  ledgerList.addEventListener('change', (e) => {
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

  ledgerList.addEventListener('click', async (e) => {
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
      renderLedger(appState.items);
      return;
    }

    if (e.target.closest('.btn-close-wb')) {
      activeWorkbench = null;
      renderLedger(appState.items);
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
        if (activeWorkbench?.itemId === delBtn.dataset.id) activeWorkbench = null;
        applyState(nextState);
        showToast('已删除这条记录。');
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  // Ledger Workbench Form Submits
  ledgerList.addEventListener('submit', async (e) => {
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
    if (document.body.classList.contains('mode-machine') && activeReceipt?.id === id) {
      const panel = document.getElementById('rcpt-fulfill-panel');
      panel?.classList.remove('hidden');
      const actionInput = document.getElementById('rcpt-fulfill-action');
      const noteInput = document.getElementById('rcpt-fulfill-note');
      if (actionInput && item.firstStepAction) actionInput.value = item.firstStepAction;
      if (noteInput && item.presentNote) noteInput.value = item.presentNote;
      panel?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      noteInput?.focus();
      showToast('干得漂亮！补一句刚做完的感受或上传今天的新照，即可生成前后对比图。');
      return;
    }
    switchWorkspace('pane-ledger');
    activeWorkbench = { itemId: id, mode: item.presentNote ? 'milestone' : 'spark' };
    renderLedger(appState.items);
    document.getElementById(`item-card-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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

  // Rules form & 2-step delete
  document.getElementById('form-rule').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('rule-error');
    errBox.classList.add('hidden');
    try {
      const nextState = await apiRequest('/api/rules', {
        method: 'POST',
        body: {
          excusePattern: document.getElementById('rule-excuse').value.trim(),
          redFlagSignal: document.getElementById('rule-signal').value.trim(),
          hardInterceptor: document.getElementById('rule-action').value.trim(),
        },
      });
      e.target.reset();
      const tip = document.querySelector('#form-rule .live-slogan-tip');
      if (tip) tip.textContent = '';
      applyState(nextState);
      showToast('已加入拖延自查表，下次立字据前会自动提醒你打勾核对。');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  document.getElementById('rules-grid').addEventListener('click', async (e) => {
    const btn = e.target.closest('.btn-delete-rule');
    if (!btn) return;
    if (!requireSecondClick(btn, '再点一次确认删除')) return;
    try {
      const nextState = await apiRequest(`/api/rules/${encodeURIComponent(btn.dataset.ruleId)}`, { method: 'DELETE' });
      applyState(nextState);
      showToast('已从自查表移除。');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // P2-1: Export local Markdown folder (Obsidian-ready)
  document.getElementById('btn-export-md-folder').addEventListener('click', async () => {
    try {
      const res = await apiRequest('/api/export/markdown', { method: 'POST', body: {} });
      const out = document.getElementById('md-export-result');
      out.textContent = `已导出 ${res.fileCount} 个文件至：${res.exportDir}`;
      out.classList.remove('hidden');
      showToast(`已生成 Obsidian 兼容 Markdown 文件夹（共 ${res.fileCount} 个文件）。`);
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
        activeWorkbench = null;
        activeSlotPicker = null;
        applyState(nextState);
        switchWorkspace('pane-ledger');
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
  bindEvents();
  try {
    const initial = await apiRequest('/api/state');
    applyState(initial);
  } catch (err) {
    showToast(`连接本地服务失败：${err.message}`, true);
  }
}

boot();
