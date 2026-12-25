// ============================================================================
// 剩下的额度 · REMAINDER — Frontend Controller (Plain-Language Guided UX)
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

const INSPIRATION_PRESETS = {
  kinship: {
    category: 'kinship',
    title: '答应爸妈一直没兑现的那顿饭或那趟旅行',
    yearsAgo: 3,
    quote: '每次打电话都说“等这阵子忙完、下次放假一定回去”，结果一年又一年过去了。',
  },
  opus: {
    category: 'opus',
    title: '一直说“等准备充分就动手”的个人作品',
    yearsAgo: 2,
    quote: '总觉得还得再看点资料、再打磨一下工具，其实一直没敢真正交出第一版。',
  },
  bond: {
    category: 'bond',
    title: '说过“改天一定聚”却好久没联系的老朋友',
    yearsAgo: 4,
    quote: '上次分开时说“回头有空约顿饭”，后来连朋友圈都很少点开问候一句。',
  },
};

const GUIDE_STORAGE_KEY = 'remainder_quickstart_dismissed_v1';

let appState = null;
let currentFilter = 'all';
let activeWorkbench = null; // { itemId: string, mode: 'spark' | 'slot' | 'release' | 'verdict', preferredSlot?: number }
let profileSaveTimer = null;
const sessionOpenedAt = Date.now();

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

function resolveDiptychDates(item) {
  const presentDateStr =
    item.presentDate && /^\d{4}-\d{2}-\d{2}$/.test(item.presentDate)
      ? item.presentDate
      : item.updatedAt && /^\d{4}-\d{2}-\d{2}/.test(item.updatedAt)
        ? item.updatedAt.slice(0, 10)
        : appState.serverToday;

  const rawOrigin = String(item.originDate || '');
  if (!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(rawOrigin) || !/^\d{4}-\d{2}-\d{2}$/.test(presentDateStr)) {
    return { presentDateStr, spanDays: item.elapsedDays };
  }
  const precision = rawOrigin.length === 4 ? 'year' : rawOrigin.length === 7 ? 'month' : 'day';
  let normalizedOrigin = rawOrigin + (precision === 'year' ? '-07-01' : precision === 'month' ? '-15' : '');
  if (precision !== 'day' && presentDateStr.startsWith(rawOrigin) && normalizedOrigin > presentDateStr) {
    normalizedOrigin = presentDateStr;
  }
  const diff = Math.round((utcMidnightMs(presentDateStr) - utcMidnightMs(normalizedOrigin)) / 86400000);
  return { presentDateStr, spanDays: Math.max(0, diff) };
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
  if (!trimmed) {
    return '只记得年份或年月也没关系，系统会标注“约多少天”';
  }
  if (!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(trimmed)) {
    return '格式示例：2021、2021-06 或 2019-12-25';
  }
  const precision = trimmed.length === 4 ? 'year' : trimmed.length === 7 ? 'month' : 'day';
  let norm = trimmed + (precision === 'year' ? '-07-01' : precision === 'month' ? '-15' : '');
  if (precision !== 'day' && todayStr.startsWith(trimmed) && norm > todayStr) {
    norm = todayStr;
  }
  const [y, m, d] = norm.split('-').map(Number);
  const checkDt = new Date(0);
  checkDt.setUTCFullYear(y, m - 1, d);
  if (!y || checkDt.toISOString().slice(0, 10) !== norm) {
    return '这个日期在日历上不存在，请检查月份和天数';
  }
  const diff = Math.round((utcMidnightMs(todayStr) - checkDt.getTime()) / 86400000);
  if (diff < 0) {
    return '不能晚于今天，请填过去已经发生或开始拖延的日期';
  }
  return `→ 算了一下：这件事距今已经过去 ${formatDaysHuman(diff, precision !== 'day')}`;
}

function defaultDueDatePlusDays(days = 14) {
  const base = appState?.serverToday ? new Date(`${appState.serverToday}T00:00:00`) : new Date();
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

let toastTimeout = null;
function showToast(message, isError = false) {
  const el = document.getElementById('toast-banner');
  if (!el) return;
  el.textContent = message;
  el.classList.toggle('is-error', Boolean(isError));
  el.classList.remove('hidden');
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    el.classList.add('hidden');
  }, 4600);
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

// ----------------------------------------------------------------------------
// Live Session Chronometer
// ----------------------------------------------------------------------------

function startLiveChronometer() {
  const clockEl = document.getElementById('live-elapsed-clock');
  const opusPctEl = document.getElementById('live-opus-pct');

  const tick = () => {
    const elapsedSec = Math.max(0, (Date.now() - sessionOpenedAt) / 1000);
    const hrs = String(Math.floor(elapsedSec / 3600)).padStart(2, '0');
    const mins = String(Math.floor((elapsedSec % 3600) / 60)).padStart(2, '0');
    const secs = String(Math.floor(elapsedSec % 60)).padStart(2, '0');
    if (clockEl) clockEl.textContent = `${hrs}:${mins}:${secs}`;

    const secPerOpus = appState?.computation?.secondsPerOpus || 1980000;
    if (opusPctEl) opusPctEl.textContent = `${((elapsedSec / secPerOpus) * 100).toFixed(4)}%`;
  };

  tick();
  setInterval(tick, 1000);
}

// ----------------------------------------------------------------------------
// Render Observatory Hero (Summary + Collapsible Sliders + Finite Slot Grid)
// ----------------------------------------------------------------------------

function computePreviewLocally(profile, occupiedSlots) {
  const rawRemainingHoursPerDay = Math.max(
    0,
    24 - profile.sleepAndSurvivalHoursPerDay - profile.obligationHoursPerDay
  );
  const sovereignHoursPerDay = rawRemainingHoursPerDay * (1 - profile.fragmentationTaxPercent / 100);
  const sovereignBlocksPerWeek = (sovereignHoursPerDay * 7) / profile.blockHours;
  const totalSovereignBlocks = Math.max(
    0,
    Math.floor(sovereignBlocksPerWeek * 52.1775 * profile.horizonYears)
  );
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
  const horizonInput = document.getElementById('input-horizon');
  const sleepInput = document.getElementById('input-sleep');
  const obligationInput = document.getElementById('input-obligation');
  const fragInput = document.getElementById('input-frag');
  const opusCostInput = document.getElementById('input-opus-cost');

  if (horizonInput) horizonInput.value = String(profile.horizonYears);
  if (sleepInput) sleepInput.value = String(profile.sleepAndSurvivalHoursPerDay);
  if (obligationInput) obligationInput.value = String(profile.obligationHoursPerDay);
  if (fragInput) fragInput.value = String(profile.fragmentationTaxPercent);
  if (opusCostInput) opusCostInput.value = String(profile.blocksPerOpus);

  document.getElementById('val-horizon').textContent = `${profile.horizonYears} 年`;
  document.getElementById('val-sleep').textContent = `${profile.sleepAndSurvivalHoursPerDay} 小时/天`;
  document.getElementById('val-obligation').textContent = `${profile.obligationHoursPerDay} 小时/天`;
  document.getElementById('val-frag').textContent = `${profile.fragmentationTaxPercent}%`;
  document.getElementById('val-opus-cost').textContent = `${profile.blocksPerOpus} 个`;

  document.getElementById('summary-sleep').textContent = `${profile.sleepAndSurvivalHoursPerDay}h`;
  document.getElementById('summary-obligation').textContent = `${profile.obligationHoursPerDay}h`;
  document.getElementById('summary-frag').textContent = `${profile.fragmentationTaxPercent}%`;
  document.getElementById('summary-opus-cost').textContent = String(profile.blocksPerOpus);

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.dataset.horizon) === Number(profile.horizonYears));
  });

  // Update 24-hour bar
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
  document.getElementById('truth-years').textContent = String(profile.horizonYears);
  document.getElementById('truth-slots').textContent = String(computation.totalOpusSlots);

  // Render slot grid (render 1..48 plus any occupied slots > 48)
  const gridEl = document.getElementById('monolith-grid');
  const slottedByIndex = new Map();
  for (const item of items) {
    if (item.status === 'slotted' && item.slotIndex) {
      slottedByIndex.set(item.slotIndex, item);
    }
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

// ----------------------------------------------------------------------------
// Render Ledger Items & Plain-Language Workbenches
// ----------------------------------------------------------------------------

function buildWorkbenchHtml(item) {
  if (!activeWorkbench || activeWorkbench.itemId !== item.id) return '';
  const mode = activeWorkbench.mode;
  const isSealed = Boolean(item.sealHash);
  if (item.status === 'released' && !(isSealed && mode === 'verdict')) return '';
  if (isSealed && mode === 'slot') return '';
  if (!isSealed && mode === 'verdict') return '';

  if (mode === 'spark') {
    const todayVal = item.presentDate || appState.serverToday;
    const lockedFirstStep = Boolean(item.sealHash);
    const lockedPresentDate = Boolean(item.presentDate);
    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.45rem;font-family:var(--font-serif);">今天就做第一步 · 打破拖延</h4>
        <p class="field-hint" style="margin:0 0 0.85rem;">
          只写一个<strong>今天 15 分钟内就能干完的具体动作</strong>（如果写“以后多努力、改天再弄”这类空话会被系统拦住）。干完后再回来写几句感受或传一张今天的图，就能生成前后对比图。
        </p>
        <form class="form-workbench-spark" data-item-id="${escapeHtml(item.id)}" data-sealed="${lockedFirstStep ? '1' : '0'}" data-date-locked="${lockedPresentDate ? '1' : '0'}">
          <div class="field-group">
            <label>今天 15 分钟内能完成的具体第一步${lockedFirstStep ? '（已随字据锁定）' : ''}</label>
            <input name="firstStepAction" type="text" ${lockedFirstStep ? 'readonly style="background:#eef1f5;color:#4a5970;"' : 'required'} value="${escapeHtml(item.firstStepAction || '')}" placeholder="例如：今晚 8 点打 5 分钟视频问清楚第一道步骤" />
          </div>
          <div class="form-grid">
            <div class="field-group">
              <label>做完后的感受或进展（可选，做完随时回来补写）</label>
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
            <button type="submit" class="btn btn-primary">保存进展并生成前后对比</button>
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
    const slotTitleNote = defaultSlot
      ? `正在为第 #${String(defaultSlot).padStart(2, '0')} 号名额立字据`
      : `将占用未来 ${appState.computation.totalOpusSlots} 个有限名额中的一个`;

    const rulesChecklist =
      rules.length === 0
        ? `<p class="field-hint" style="margin:0;">你的「拖延自查表」目前是空的，可以直接提交。</p>`
        : rules
            .map(
              (r) => `
            <label class="preflight-check-item">
              <input type="checkbox" name="ackRule" value="${escapeHtml(r.id)}" required />
              <span>
                <strong>我已留意旧借口「${escapeHtml(r.excusePattern)}」</strong> —— 如果发现 <em>${escapeHtml(r.redFlagSignal)}</em>，就立刻执行：${escapeHtml(r.hardInterceptor)}
              </span>
            </label>
          `
            )
            .join('');

    return `
      <div class="action-workbench" data-workbench-for="${escapeHtml(item.id)}">
        <h4 style="margin:0 0 0.45rem;font-family:var(--font-serif);">占一个大事名额 · 立下不可改口的字据</h4>
        <p class="field-hint" style="margin:0 0 0.85rem;">
          ${escapeHtml(slotTitleNote)}。提交后会生成防篡改指纹锁定这份字据，以后不能偷偷改口，到期只能回来写复盘结果。
        </p>
        <form class="form-workbench-slot" data-item-id="${escapeHtml(item.id)}">
          <div class="preflight-box">
            <strong style="font-size:0.84rem;display:block;margin-bottom:0.35rem;">开干前先打勾自查（来自你的「拖延自查表」）：</strong>
            ${rulesChecklist}
          </div>

          <div class="form-grid">
            <div class="field-group">
              <label>今天立刻动手的第一步是什么？</label>
              <input name="firstStepAction" type="text" required value="${escapeHtml(item.firstStepAction || '')}" placeholder="写一个今晚就能干完的具体动作" />
            </div>
            <div class="field-group">
              <label>放进第几个名额？（1 ~ ${appState.computation.totalOpusSlots}，留空自动分配）</label>
              <input name="slotIndex" type="text" value="${escapeHtml(defaultSlot)}" placeholder="留空自动选第一个空名额" />
            </div>
          </div>

          <div class="field-group">
            <label>为了腾出时间做它，我明确暂停或放弃哪件不重要的事？</label>
            <input name="killList" type="text" required value="${escapeHtml(item.killList || '')}" placeholder="例如：停掉可有可无的支线任务，睡前两小时不再刷短视频" />
          </div>

          <div class="field-group">
            <label>说句真话：我之前一直拖着它，心里到底在怕什么？</label>
            <input name="fearTruth" type="text" required value="${escapeHtml(item.fearTruth || '')}" placeholder="例如：怕认真做完后发现结果一般，所以一直躲在“还没准备好”后面" />
          </div>

          <div class="form-grid">
            <div class="field-group">
              <label>怎么算做成？（写一个到期看得见的验收标准）</label>
              <input name="falsifiableMilestone" type="text" required value="${escapeHtml(item.falsifiableMilestone || '')}" placeholder="例如：14 天内做出能跑通的第一个版本并拿给别人试用" />
            </div>
            <div class="field-group">
              <label>哪天回来验收？（保存后可导出手机日历提醒）</label>
              <input name="reviewDueDate" type="date" required value="${escapeHtml(dueVal)}" />
            </div>
          </div>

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
  const showDiptych =
    item.status === 'sparked' ||
    Boolean(item.presentNote) ||
    Boolean(item.presentMediaUrl) ||
    Boolean(item.originMediaUrl);
  if (!showDiptych) return '';

  const pastBgStyle = item.originMediaUrl
    ? `background-image: url('${escapeHtml(item.originMediaUrl)}');`
    : '';
  const presentBgStyle = item.presentMediaUrl
    ? `background-image: url('${escapeHtml(item.presentMediaUrl)}');`
    : '';

  const hasPresentSide = Boolean(item.presentNote || item.presentMediaUrl || item.status === 'sparked');

  if (!hasPresentSide) {
    return `
      <div class="diptych-frame">
        <div class="diptych-header">
          <span>当年的记录底片 · ${escapeHtml(item.originDate)}</span>
          <span>点下方「今天就做第一步」并补上今天的进展后，可生成前后对比图</span>
        </div>
        <div class="diptych-stage" style="height:200px;">
          <div class="diptych-layer diptych-past" style="${pastBgStyle}">
            <div class="diptych-overlay-scrim"></div>
            <span class="diptych-stamp">当年 · ${escapeHtml(item.originDate)}</span>
            <div class="diptych-layer-content">
              <p class="diptych-caption">${escapeHtml(item.originQuote)}</p>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  const presentText = item.presentNote || item.firstStepAction || '今天终于迈出了推迟已久的第一步。';
  const { presentDateStr, spanDays: diptychDays } = resolveDiptychDates(item);

  return `
    <div class="diptych-frame" data-diptych-id="${escapeHtml(item.id)}">
      <div class="diptych-header">
        <span>前后对比 · 相隔 <strong class="mono-num" style="color:var(--brass-bright);">${item.isApproximateElapsed ? '约 ' : ''}${diptychDays.toLocaleString('zh-CN')}</strong> 天</span>
        <button type="button" class="btn btn-brass btn-print-diptych" style="padding:0.25rem 0.7rem;font-size:0.78rem;" data-print-id="${escapeHtml(item.id)}">
          保存前后对比图 (.PNG)
        </button>
      </div>
      <div class="diptych-stage">
        <div class="diptych-layer diptych-past" style="${pastBgStyle}">
          <div class="diptych-overlay-scrim"></div>
          <span class="diptych-stamp">当年 · ${escapeHtml(item.originDate)}</span>
          <div class="diptych-layer-content">
            <p class="diptych-caption">「${escapeHtml(item.originQuote)}」</p>
          </div>
        </div>
        <div class="diptych-layer diptych-present" style="${presentBgStyle} clip-path: inset(0 0 0 48%);">
          <div class="diptych-overlay-scrim" style="background:linear-gradient(180deg, rgba(14,35,31,0.48) 0%, rgba(11,26,23,0.86) 100%);"></div>
          <span class="diptych-stamp" style="align-self:flex-end;">现在 · ${escapeHtml(presentDateStr)}</span>
          <div class="diptych-layer-content" style="align-self:flex-end;text-align:right;">
            <p class="diptych-caption">${escapeHtml(presentText)}</p>
          </div>
        </div>
      </div>
      <div class="diptych-slider-row">
        <span>← 往左拖看当年</span>
        <input type="range" class="diptych-curtain-range" min="0" max="100" value="52" aria-label="拖动对比当年与现在" />
        <span>往右拖看现在 →</span>
      </div>
    </div>
  `;
}

function renderLedger(items) {
  const sampleBanner = document.getElementById('sample-banner');
  const hasSamples = items.some((it) => it.isSample) || (appState?.rules || []).some((r) => r.isSample);
  sampleBanner.classList.toggle('hidden', !hasSamples);

  const filtered = currentFilter === 'all' ? items : items.filter((it) => it.status === currentFilter);
  document.getElementById('ledger-stats-summary').textContent =
    `共 ${items.length} 条记录 · 当前显示 ${filtered.length} 条`;

  const listEl = document.getElementById('ledger-list');
  if (filtered.length === 0) {
    listEl.innerHTML = `
      <div class="empty-ledger-box">
        <p style="font-family:var(--font-serif);font-size:1.15rem;margin:0 0 0.5rem;">这里还是空的</p>
        <p class="field-hint" style="margin:0 0 1rem;">把脑海里那件老说“改天再做”的事写下来，看看它其实已经悬着多少天了。</p>
        <button type="button" class="btn btn-primary" id="btn-empty-salvage">+ 记第一件拖延的事</button>
      </div>
    `;
    const emptyBtn = document.getElementById('btn-empty-salvage');
    if (emptyBtn) {
      emptyBtn.addEventListener('click', () => openSalvageDrawer());
    }
    return;
  }

  listEl.innerHTML = filtered
    .map((item) => {
      const tagClass = `tag-${item.status}`;
      const slotBadge =
        item.status === 'slotted' && item.slotIndex
          ? `<span class="status-tag tag-slotted mono-num">占名额 #${String(item.slotIndex).padStart(2, '0')}</span>`
          : '';
      const sampleBadge = item.isSample ? `<span class="sample-tag">示例</span>` : '';

      const covenantCells = [];
      if (item.firstStepAction) {
        covenantCells.push(`
          <div class="covenant-cell">
            <strong>第一步具体行动</strong>
            <span>${escapeHtml(item.firstStepAction)}</span>
          </div>
        `);
      }
      if (item.killList) {
        covenantCells.push(`
          <div class="covenant-cell">
            <strong>为了做它，明确放弃/暂停</strong>
            <span>${escapeHtml(item.killList)}</span>
          </div>
        `);
      }
      if (item.fearTruth) {
        covenantCells.push(`
          <div class="covenant-cell">
            <strong>心里真正害怕的事</strong>
            <span>${escapeHtml(item.fearTruth)}</span>
          </div>
        `);
      }
      if (item.falsifiableMilestone) {
        covenantCells.push(`
          <div class="covenant-cell">
            <strong>验收标准${item.reviewDueDate ? `（验收日 ${escapeHtml(item.reviewDueDate)}）` : ''}</strong>
            <span>${escapeHtml(item.falsifiableMilestone)}</span>
          </div>
        `);
      }
      if (item.status === 'released' && item.releaseNote) {
        covenantCells.push(`
          <div class="covenant-cell">
            <strong>放下理由${item.releasedAt ? ` · ${escapeHtml(item.releasedAt.slice(0, 10))}` : ''}</strong>
            <span>${escapeHtml(item.releaseNote)}</span>
          </div>
        `);
      }

      const sealBarHtml = item.sealHash
        ? `
          <div class="seal-stamp-bar">
            <span class="seal-wax-mark">字据已锁定 · 原文不可偷改</span>
            <span class="seal-hash-code">防篡改指纹 SHA-256: ${escapeHtml(item.sealHash)}</span>
          </div>
        `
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
                  </div>
                `
                )
                .join('')}
            </div>
          `
          : '';

      const isSealed = Boolean(item.sealHash);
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

          ${sealBarHtml}
          ${verdictsHtml}

          ${nextStepHint ? `<p class="sheet-next-hint">${nextStepHint}</p>` : ''}

          <div class="sheet-actions" style="${nextStepHint ? 'margin-top:0.35rem;border-top:none;padding-top:0;' : ''}">
            ${
              item.status !== 'released'
                ? `<button type="button" class="btn btn-primary btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="spark">
                    ${item.status === 'sparked' ? '补充今天的进展与照片' : '今天就做第一步'}
                  </button>`
                : ''
            }
            ${
              !isSealed && item.status !== 'released'
                ? `<button type="button" class="btn btn-brass btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="slot">
                    占一个名额 · 立字据
                  </button>`
                : isSealed
                  ? `<button type="button" class="btn btn-brass btn-open-wb" data-id="${escapeHtml(item.id)}" data-mode="verdict">
                      到期对照复盘
                    </button>`
                  : ''
            }
            ${
              item.reviewDueDate || isSealed
                ? `<a class="btn" href="/api/items/${encodeURIComponent(item.id)}/wakeup.ics" download>导出日历提醒 (.ics)</a>`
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

// ----------------------------------------------------------------------------
// Render Rules (我的拖延自查表)
// ----------------------------------------------------------------------------

function renderRules(rules) {
  document.getElementById('nav-rule-count').textContent = String(rules.length);
  const grid = document.getElementById('rules-grid');

  if (rules.length === 0) {
    grid.innerHTML = `
      <div class="empty-ledger-box">
        <p style="margin:0;">自查表目前是空的。在上面写一条你最常用来拖延的借口，以后立大目标前会自动弹出来提醒你。</p>
      </div>
    `;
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
        <div class="rule-arrow-step">
          <strong>警惕迹象：</strong>${escapeHtml(r.redFlagSignal)}
        </div>
        <div class="rule-arrow-step is-hard">
          <strong>立刻打断动作：</strong>${escapeHtml(r.hardInterceptor)}
        </div>
        <div style="margin-top:0.9rem;display:flex;justify-content:space-between;align-items:center;">
          <span class="field-hint mono-num">记于 ${escapeHtml(r.createdAt.slice(0, 10))}</span>
          <button type="button" class="btn btn-quiet btn-delete-rule" data-rule-id="${escapeHtml(r.id)}" style="padding:0.25rem 0.65rem;font-size:0.78rem;">删除</button>
        </div>
      </article>
    `
    )
    .join('');
}

// ----------------------------------------------------------------------------
// High-DPI Dual-Time Diptych Canvas Printer (1600 x 1000 PNG)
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

async function printDiptychPng(item) {
  const canvas = document.getElementById('diptych-print-canvas');
  const ctx = canvas.getContext('2d');
  const W = 1600;
  const H = 1000;
  canvas.width = W;
  canvas.height = H;

  ctx.fillStyle = '#0f1828';
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = '#a67c2e';
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 32, W - 64, H - 64);

  ctx.fillStyle = '#d4a953';
  ctx.font = '600 24px Consolas, monospace';
  ctx.fillText('REMAINDER // 跨时空前后对比纪念卡', 68, 92);

  ctx.fillStyle = '#eef2f7';
  ctx.font = '700 42px "Noto Serif SC", "Songti SC", Georgia, serif';
  drawWrappedText(ctx, item.title, 68, 152, W - 136, 54, 2);

  const panelY = 225;
  const panelH = 640;
  const panelW = 706;
  const leftX = 68;
  const rightX = 826;

  const [pastImg, presentImg] = await Promise.all([
    loadImageElement(item.originMediaUrl),
    loadImageElement(item.presentMediaUrl),
  ]);

  ctx.fillStyle = '#182338';
  ctx.fillRect(leftX, panelY, panelW, panelH);
  if (pastImg) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(leftX, panelY, panelW, panelH);
    ctx.clip();
    drawCoverImage(ctx, pastImg, leftX, panelY, panelW, panelH);
    ctx.fillStyle = 'rgba(12, 18, 30, 0.68)';
    ctx.fillRect(leftX, panelY, panelW, panelH);
    ctx.restore();
  }
  ctx.strokeStyle = '#314566';
  ctx.lineWidth = 2;
  ctx.strokeRect(leftX, panelY, panelW, panelH);

  ctx.fillStyle = '#d4a953';
  ctx.font = '600 22px Consolas, monospace';
  ctx.fillText(`当年 · ${item.originDate}`, leftX + 36, panelY + 52);

  ctx.fillStyle = '#e5ebf5';
  ctx.font = '400 30px "Noto Serif SC", "Songti SC", Georgia, serif';
  drawWrappedText(ctx, `「${item.originQuote}」`, leftX + 36, panelY + 410, panelW - 72, 46, 5);

  ctx.fillStyle = '#142b27';
  ctx.fillRect(rightX, panelY, panelW, panelH);
  if (presentImg) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(rightX, panelY, panelW, panelH);
    ctx.clip();
    drawCoverImage(ctx, presentImg, rightX, panelY, panelW, panelH);
    ctx.fillStyle = 'rgba(11, 27, 24, 0.66)';
    ctx.fillRect(rightX, panelY, panelW, panelH);
    ctx.restore();
  }
  ctx.strokeStyle = '#d4a953';
  ctx.lineWidth = 2;
  ctx.strokeRect(rightX, panelY, panelW, panelH);

  const { presentDateStr, spanDays } = resolveDiptychDates(item);
  ctx.fillStyle = '#d4a953';
  ctx.font = '600 22px Consolas, monospace';
  ctx.fillText(`现在 · ${presentDateStr}`, rightX + 36, panelY + 52);

  const presentBody = item.presentNote || item.firstStepAction || '那句推迟已久的改天，在今天终于开始了。';
  ctx.fillStyle = '#f5fbf9';
  ctx.font = '400 30px "Noto Serif SC", "Songti SC", Georgia, serif';
  drawWrappedText(ctx, presentBody, rightX + 36, panelY + 410, panelW - 72, 46, 5);

  const bridgeW = 230;
  const bridgeH = 84;
  const bridgeX = (W - bridgeW) / 2;
  const bridgeY = panelY + panelH / 2 - bridgeH / 2;
  ctx.fillStyle = '#0f1828';
  ctx.fillRect(bridgeX, bridgeY, bridgeW, bridgeH);
  ctx.strokeStyle = '#d4a953';
  ctx.lineWidth = 2;
  ctx.strokeRect(bridgeX, bridgeY, bridgeW, bridgeH);

  ctx.fillStyle = '#9fb0c9';
  ctx.font = '500 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('跨 越 时 间 差', W / 2, bridgeY + 30);
  ctx.fillStyle = '#d4a953';
  ctx.font = '700 28px Consolas, monospace';
  ctx.fillText(`${item.isApproximateElapsed ? '约 ' : ''}${spanDays.toLocaleString('zh-CN')} 天`, W / 2, bridgeY + 66);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#9fb0c9';
  ctx.font = '400 20px Consolas, monospace';
  const sealFooter = item.sealHash
    ? `SHA-256 SEAL: ${item.sealHash.slice(0, 32)}…`
    : `ARCHIVE ID: ${item.id}`;
  ctx.fillText(sealFooter, 68, 926);
  ctx.fillText(`保存于 ${appState.serverToday} · 剩下的额度 REMAINDER`, 980, 926);

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `REMAINDER-前后对比-${item.originDate}-至-${presentDateStr}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast('前后对比图 (.PNG) 已保存。');
}

// ----------------------------------------------------------------------------
// State & Events
// ----------------------------------------------------------------------------

function applyState(nextState) {
  appState = nextState;
  renderObservatory(appState.profile, appState.computation, appState.items);
  renderLedger(appState.items);
  renderRules(appState.rules);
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
      const updated = await apiRequest('/api/profile', {
        method: 'PUT',
        body: draftProfile,
      });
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
  if (sleep + obligation > 23.5) {
    obligation = Math.max(0, 23.5 - sleep);
  }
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
  const [y, m, d] = todayStr.split('-').map(Number);
  const dateInput = document.getElementById('salvage-date');
  if (!dateInput) return;
  if (yearsAgo === 0) {
    dateInput.value = todayStr;
  } else {
    const targetYear = Math.max(1950, y - yearsAgo);
    dateInput.value = `${targetYear}-${String(m).padStart(2, '0')}`;
  }
  document.getElementById('salvage-date-preview').textContent = previewOriginDateGap(dateInput.value);
}

function bindEvents() {
  // Quickstart guide restore & dismiss
  const guideEl = document.getElementById('quickstart-guide');
  try {
    if (localStorage.getItem(GUIDE_STORAGE_KEY) === '1') {
      guideEl?.classList.add('hidden');
    }
  } catch { /* ignore private mode */ }

  document.getElementById('btn-dismiss-guide')?.addEventListener('click', () => {
    guideEl?.classList.add('hidden');
    try {
      localStorage.setItem(GUIDE_STORAGE_KEY, '1');
    } catch { /* ignore */ }
  });

  // 3 Quickstart cards direct jumps
  document.getElementById('qstep-add')?.addEventListener('click', () => openSalvageDrawer());
  document.getElementById('qstep-choose')?.addEventListener('click', () => {
    switchWorkspace('pane-ledger');
    const firstCard = document.querySelector('.ledger-sheet');
    if (firstCard) {
      firstCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast('每条记录底部都有 3 个按钮：今天就做第一步 / 占名额立字据 / 正式放下。');
    } else {
      openSalvageDrawer();
    }
  });
  document.getElementById('qstep-archive')?.addEventListener('click', () => {
    switchWorkspace('pane-vault');
  });

  // Collapsible作息滑块 toggle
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

  // Horizon presets
  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!appState) return;
      document.getElementById('input-horizon').value = btn.dataset.horizon;
      scheduleProfileSave(readDraftProfileFromDom());
    });
  });

  // Sieve sliders
  ['input-horizon', 'input-sleep', 'input-obligation', 'input-frag', 'input-opus-cost'].forEach((id) => {
    const el = document.getElementById(id);
    el?.addEventListener('input', () => {
      if (!appState) return;
      scheduleProfileSave(readDraftProfileFromDom());
    });
  });

  // Monolith slab clicks
  document.getElementById('monolith-grid').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || !appState) return;

    if (btn.dataset.jumpItem) {
      switchWorkspace('pane-ledger');
      currentFilter = 'all';
      document.querySelectorAll('.filter-pill').forEach((p) =>
        p.classList.toggle('is-active', p.dataset.filter === 'all')
      );
      renderLedger(appState.items);
      const card = document.getElementById(`item-card-${btn.dataset.jumpItem}`);
      card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (btn.dataset.claimSlot) {
      const slotNum = Number(btn.dataset.claimSlot);
      switchWorkspace('pane-ledger');
      const candidate = appState.items.find((it) => it.status === 'drifting' || it.status === 'sparked');
      if (candidate) {
        currentFilter = 'all';
        document.querySelectorAll('.filter-pill').forEach((p) =>
          p.classList.toggle('is-active', p.dataset.filter === 'all')
        );
        activeWorkbench = { itemId: candidate.id, mode: 'slot', preferredSlot: slotNum };
        renderLedger(appState.items);
        document.getElementById(`item-card-${candidate.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        showToast(`已打开第 #${String(slotNum).padStart(2, '0')} 号名额立字据窗口。`);
      } else {
        openSalvageDrawer();
        showToast(`先记下这件大事，再把它放进第 #${String(slotNum).padStart(2, '0')} 号名额。`);
      }
    }
  });

  // Salvage drawer toggles & presets
  document.getElementById('btn-toggle-salvage').addEventListener('click', () => {
    const drawer = document.getElementById('salvage-drawer');
    if (drawer.classList.contains('hidden')) {
      openSalvageDrawer();
    } else {
      drawer.classList.add('hidden');
    }
  });
  document.getElementById('btn-cancel-salvage').addEventListener('click', () => {
    document.getElementById('salvage-drawer').classList.add('hidden');
  });
  document.getElementById('btn-cancel-salvage-bottom')?.addEventListener('click', () => {
    document.getElementById('salvage-drawer').classList.add('hidden');
  });

  // Inspiration chips
  document.querySelectorAll('.chip-btn[data-preset]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const preset = INSPIRATION_PRESETS[chip.dataset.preset];
      if (!preset) return;
      document.getElementById('salvage-category').value = preset.category;
      document.getElementById('salvage-title').value = preset.title;
      document.getElementById('salvage-quote').value = preset.quote;
      setSalvageDateYearsAgo(preset.yearsAgo);
      document.getElementById('salvage-title').focus();
    });
  });

  // Date quick chips + live date-gap preview
  document.querySelectorAll('.mini-chip[data-years-ago]').forEach((chip) => {
    chip.addEventListener('click', () => setSalvageDateYearsAgo(Number(chip.dataset.yearsAgo)));
  });
  document.getElementById('salvage-date')?.addEventListener('input', (e) => {
    document.getElementById('salvage-date-preview').textContent = previewOriginDateGap(e.target.value);
  });

  // Salvage form submit
  document.getElementById('form-salvage').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('salvage-error');
    errBox.classList.add('hidden');
    try {
      const photoFile = document.getElementById('salvage-photo').files?.[0] || null;
      const originMediaDataUrl = await readFileAsDataUrl(photoFile);
      const nextState = await apiRequest('/api/items', {
        method: 'POST',
        body: {
          title: document.getElementById('salvage-title').value.trim(),
          category: document.getElementById('salvage-category').value,
          originDate: document.getElementById('salvage-date').value.trim(),
          originQuote: document.getElementById('salvage-quote').value.trim(),
          ...(originMediaDataUrl ? { originMediaDataUrl } : {}),
        },
      });
      e.target.reset();
      document.getElementById('salvage-date-preview').textContent = previewOriginDateGap('');
      document.getElementById('salvage-drawer').classList.add('hidden');
      currentFilter = 'all';
      document.querySelectorAll('.filter-pill').forEach((p) =>
        p.classList.toggle('is-active', p.dataset.filter === 'all')
      );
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

  // Clear sample entries
  document.getElementById('btn-clear-samples').addEventListener('click', async () => {
    try {
      const nextState = await apiRequest('/api/samples', { method: 'DELETE' });
      activeWorkbench = null;
      applyState(nextState);
      showToast('示例已全部清空，现在可以放心记录自己的事了。');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Filter pills
  document.querySelectorAll('.filter-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      currentFilter = pill.dataset.filter;
      document.querySelectorAll('.filter-pill').forEach((p) => p.classList.toggle('is-active', p === pill));
      if (appState) renderLedger(appState.items);
    });
  });

  // Delegated events inside ledger list
  const ledgerList = document.getElementById('ledger-list');

  ledgerList.addEventListener('input', (e) => {
    if (e.target.classList.contains('diptych-curtain-range')) {
      const frame = e.target.closest('.diptych-frame');
      const presentLayer = frame?.querySelector('.diptych-present');
      if (presentLayer) {
        const val = 100 - Number(e.target.value);
        presentLayer.style.clipPath = `inset(0 0 0 ${val}%)`;
      }
    }
  });

  ledgerList.addEventListener('click', async (e) => {
    const openBtn = e.target.closest('.btn-open-wb');
    if (openBtn) {
      const itemId = openBtn.dataset.id;
      const mode = openBtn.dataset.mode;
      if (activeWorkbench && activeWorkbench.itemId === itemId && activeWorkbench.mode === mode) {
        activeWorkbench = null;
      } else {
        activeWorkbench = { itemId, mode };
      }
      renderLedger(appState.items);
      return;
    }

    if (e.target.closest('.btn-close-wb')) {
      activeWorkbench = null;
      renderLedger(appState.items);
      return;
    }

    const printBtn = e.target.closest('.btn-print-diptych');
    if (printBtn) {
      const item = appState.items.find((it) => it.id === printBtn.dataset.printId);
      if (item) await printDiptychPng(item);
      return;
    }

    const delBtn = e.target.closest('.btn-delete-item');
    if (delBtn) {
      try {
        const nextState = await apiRequest(`/api/items/${encodeURIComponent(delBtn.dataset.id)}`, {
          method: 'DELETE',
        });
        if (activeWorkbench?.itemId === delBtn.dataset.id) activeWorkbench = null;
        applyState(nextState);
        showToast('已删除这条记录。');
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  // Workbench Form Submissions
  ledgerList.addEventListener('submit', async (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    e.preventDefault();
    const errBox = form.querySelector('.wb-error');
    if (errBox) errBox.classList.add('hidden');
    const itemId = form.dataset.itemId;

    try {
      if (form.classList.contains('form-workbench-spark')) {
        const photoInput = form.elements.namedItem('presentPhoto');
        const file = photoInput?.files?.[0] || null;
        const presentMediaDataUrl = await readFileAsDataUrl(file);
        const isSealed = form.dataset.sealed === '1';
        const isDateLocked = form.dataset.dateLocked === '1';
        const rawDate = form.elements.namedItem('presentDate').value;
        const sparkBody = {
          ...(isSealed ? {} : { firstStepAction: form.elements.namedItem('firstStepAction').value.trim() }),
          presentNote: form.elements.namedItem('presentNote').value.trim() || null,
          ...(!isDateLocked && rawDate ? { presentDate: rawDate } : {}),
          ...(presentMediaDataUrl ? { presentMediaDataUrl } : {}),
        };
        const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}/spark`, {
          method: 'POST',
          body: sparkBody,
        });
        activeWorkbench = null;
        applyState(nextState);
        showToast('第一步已记录，前后对比区域已更新。');
        return;
      }

      if (form.classList.contains('form-workbench-slot')) {
        const ackBoxes = form.querySelectorAll('input[name="ackRule"]:checked');
        const acknowledgedRuleIds = Array.from(ackBoxes).map((cb) => cb.value);
        const rawSlot = form.elements.namedItem('slotIndex').value.trim();
        const slotIndex = rawSlot ? Number(rawSlot) : undefined;

        const nextState = await apiRequest(`/api/items/${encodeURIComponent(itemId)}/slot`, {
          method: 'POST',
          body: {
            slotIndex,
            firstStepAction: form.elements.namedItem('firstStepAction').value.trim(),
            killList: form.elements.namedItem('killList').value.trim(),
            fearTruth: form.elements.namedItem('fearTruth').value.trim(),
            falsifiableMilestone: form.elements.namedItem('falsifiableMilestone').value.trim(),
            reviewDueDate: form.elements.namedItem('reviewDueDate').value,
            acknowledgedRuleIds,
            sealNow: true,
          },
        });
        activeWorkbench = null;
        applyState(nextState);
        const slottedItem = nextState.items.find((it) => it.id === itemId);
        const slotStr = String(slottedItem?.slotIndex ?? '').padStart(2, '0');
        showToast(`已占入第 #${slotStr} 号大事名额并锁定字据。`);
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
          body: {
            releaseNote: form.elements.namedItem('releaseNote').value.trim(),
          },
        });
        activeWorkbench = null;
        applyState(nextState);
        showToast('已正式放下并归档，心力和名额已腾出。');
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

  // Rule form submit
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
      applyState(nextState);
      showToast('已加入拖延自查表，下次立字据前会自动提醒你打勾核对。');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  // Delete rule
  document.getElementById('rules-grid').addEventListener('click', async (e) => {
    const btn = e.target.closest('.btn-delete-rule');
    if (!btn) return;
    try {
      const nextState = await apiRequest(`/api/rules/${encodeURIComponent(btn.dataset.ruleId)}`, {
        method: 'DELETE',
      });
      applyState(nextState);
      showToast('已从自查表移除。');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Restore JSON backup
  document.getElementById('input-restore-backup').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rawText = await file.text();
      const bundle = JSON.parse(rawText);
      const nextState = await apiRequest('/api/import/backup', {
        method: 'POST',
        body: bundle,
      });
      activeWorkbench = null;
      applyState(nextState);
      switchWorkspace('pane-ledger');
      showToast('备份校验通过，全部记录和原图已恢复。');
    } catch (err) {
      showToast(`恢复备份失败：${err.message}`, true);
    } finally {
      e.target.value = '';
    }
  });
}

// ----------------------------------------------------------------------------
// Boot
// ----------------------------------------------------------------------------

async function boot() {
  startLiveChronometer();
  bindEvents();
  try {
    const initial = await apiRequest('/api/state');
    applyState(initial);
  } catch (err) {
    showToast(`连接本地服务失败：${err.message}`, true);
  }
}

boot();
