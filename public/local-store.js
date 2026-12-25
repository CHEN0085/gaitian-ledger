// ============================================================================
// 改天 · 清账本 — Browser Local-First Storage Engine (IndexedDB + Fallback)
// Runs 100% offline/private on static hosts (GitHub Pages / Vercel / PWA)
// Produces and imports 100% schema-compatible BackupBundle JSON with desktop app
// ============================================================================
(function (globalScope) {
  'use strict';

  const DB_NAME = 'gaitian_ledger_db_v1';
  const DB_VERSION = 1;
  const STORE_META = 'meta';
  const STORE_ITEMS = 'items';
  const STORE_RULES = 'rules';
  const STORE_MEDIA = 'media';
  const FALLBACK_KEY = 'gaitian_ledger_fallback_v1';

  const MEDIA_PREFIX = '/api/media/';
  const VALID_CATEGORIES = ['kinship', 'opus', 'self', 'bond'];
  const VALID_EMOTIONS = ['perfectionism', 'overwhelm', 'awkwardness', 'waiting_perfect_time', 'low_energy'];
  const VAGUE_PHRASES = [
    '改天', '下次再', '以后多', '以后要', '多努力', '更努力', '更专注',
    '注意心态', '调整心态', '尽量坚持', '好好努力', '顺其自然', '看情况吧', '有空再',
  ];
  const MEDIA_MIME_BY_EXT = {
    png: 'image/png',
    jpg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
  };
  const DEFAULT_QUOTA_PROFILE = {
    horizonYears: 15,
    sleepAndSurvivalHoursPerDay: 9,
    obligationHoursPerDay: 10,
    fragmentationTaxPercent: 65,
    blockHours: 2.5,
    blocksPerOpus: 220,
  };

  function makeError(message, status = 422, code = 'INVALID_INPUT') {
    const err = new Error(message);
    err.status = status;
    err.code = code;
    return err;
  }

  function formatLocalYmd(date) {
    const d = date instanceof Date ? date : new Date();
    return [
      String(d.getFullYear()).padStart(4, '0'),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-');
  }

  function utcMidnightMs(ymd) {
    const [y, m, d] = String(ymd).split('-').map(Number);
    const dt = new Date(0);
    dt.setUTCFullYear(y, m - 1, d);
    return dt.getTime();
  }

  function parseOriginDateAndElapsed(raw, todayYmd) {
    if (typeof raw !== 'string' || !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(raw)) {
      throw makeError('日期请填年份、年月或完整日期（如 2021、2022-06 或 2019-12-25）。', 422, 'INVALID_DATE');
    }
    const precision = raw.length === 4 ? 'year' : raw.length === 7 ? 'month' : 'day';
    let norm = raw + (precision === 'year' ? '-07-01' : precision === 'month' ? '-15' : '');
    if (precision !== 'day' && todayYmd.startsWith(raw) && norm > todayYmd) norm = todayYmd;
    const [y, m, d] = norm.split('-').map(Number);
    const check = new Date(0);
    check.setUTCFullYear(y, m - 1, d);
    if (!y || check.toISOString().slice(0, 10) !== norm) {
      throw makeError('这个日期在日历上不存在，请检查月份和天数。', 422, 'INVALID_DATE');
    }
    const diff = Math.round((utcMidnightMs(todayYmd) - check.getTime()) / 86400000);
    if (diff < 0) {
      throw makeError('日期不能晚于今天，请填过去说起这件事的时间。', 422, 'INVALID_DATE');
    }
    return {
      normalizedDate: norm,
      precision,
      elapsedDays: diff,
      isApproximateElapsed: precision !== 'day',
    };
  }

  function validateConcreteText(raw, label) {
    const text = String(raw || '').trim();
    if (!text) throw makeError(`请填写${label}。`, 422, 'VAGUE_TEXT');
    const flagged = VAGUE_PHRASES.filter((p) => text.includes(p));
    if (flagged.length > 0) {
      throw makeError(`${label}里不要写「${flagged.join('、')}」，直接写具体哪天做什么小事。`, 422, 'VAGUE_TEXT');
    }
    if ([...text].length < 6) {
      throw makeError(`${label}再具体一点（至少 6 个字）。`, 422, 'VAGUE_TEXT');
    }
    return text;
  }

  function computeQuota(profile, occupiedSlots) {
    const rawRemainingHoursPerDay = Math.max(0, 24 - profile.sleepAndSurvivalHoursPerDay - profile.obligationHoursPerDay);
    const sovereignHoursPerDay = Number((rawRemainingHoursPerDay * (1 - profile.fragmentationTaxPercent / 100)).toFixed(4));
    const sovereignBlocksPerWeek = Number(((sovereignHoursPerDay * 7) / profile.blockHours).toFixed(4));
    const totalSovereignBlocks = Math.floor((sovereignHoursPerDay * 365.2425 * profile.horizonYears) / profile.blockHours);
    const totalOpusSlots = Math.max(1, Math.floor(totalSovereignBlocks / profile.blocksPerOpus));
    return {
      rawRemainingHoursPerDay,
      sovereignHoursPerDay,
      sovereignBlocksPerWeek,
      totalSovereignBlocks,
      totalOpusSlots,
      occupiedSlots,
      freeSlots: Math.max(0, totalOpusSlots - occupiedSlots),
      secondsPerBlock: Math.round(profile.blockHours * 3600),
      secondsPerOpus: Math.round(profile.blockHours * profile.blocksPerOpus * 3600),
    };
  }

  function canonicalJson(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
    const keys = Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  }

  // Pure-JS SHA-256 fallback (for non-secure contexts or Node vm without WebCrypto)
  function sha256PureJs(bytes) {
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const len = bytes.length;
    const bitLenHi = Math.floor((len * 8) / 0x100000000);
    const bitLenLo = (len * 8) >>> 0;
    const padLen = ((len + 9 + 63) & ~63);
    const buf = new Uint8Array(padLen);
    buf.set(bytes);
    buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(padLen - 8, bitLenHi, false);
    dv.setUint32(padLen - 4, bitLenLo, false);
    const w = new Uint32Array(64);
    for (let off = 0; off < padLen; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, '0')).join('');
  }

  async function sha256Hex(input) {
    const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
    try {
      if (globalScope.crypto?.subtle?.digest) {
        const digest = await globalScope.crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      }
    } catch { /* fallback to pure JS */ }
    return sha256PureJs(bytes);
  }

  function decodeBase64ToBytes(b64) {
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(b64, 'base64'));
    }
    throw makeError('当前环境不支持图片解码。', 500, 'NO_BASE64');
  }

  function encodeUtf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    if (typeof btoa === 'function') {
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(bytes).toString('base64');
    }
    return '';
  }

  function randomId() {
    if (globalScope.crypto?.randomUUID) return globalScope.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  async function decodeDataUrlToAsset(dataUrl) {
    const match = typeof dataUrl === 'string' && /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,(.+)$/.exec(dataUrl);
    if (!match) throw makeError('仅支持 PNG、JPEG、WebP、GIF 或 SVG 图片。', 422, 'INVALID_MEDIA');
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1] === 'svg+xml' ? 'svg' : match[1];
    const mimeType = MEDIA_MIME_BY_EXT[ext];
    const base64 = match[2].replace(/\s+/g, '');
    const bytes = decodeBase64ToBytes(base64);
    if (!bytes.length || bytes.length > 8 * 1024 * 1024) {
      throw makeError('图片超过 8 MB 限制，请压缩后再试。', 422, 'INVALID_MEDIA');
    }
    const hash = await sha256Hex(bytes);
    const filename = `${hash}.${ext}`;
    return {
      filename,
      mimeType,
      base64,
      dataUrl: `data:${mimeType};base64,${base64}`,
      refUrl: MEDIA_PREFIX + filename,
    };
  }

  function makeStarterSvgDataUrl(caption, drawing, color) {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">' +
      '<rect width="800" height="500" fill="' + color + '"/><g fill="none" stroke="#fae7bf" stroke-width="4">' +
      '<rect x="32" y="32" width="736" height="436" stroke-width="1"/>' + drawing +
      '</g><text x="66" y="424" fill="#fae7bf" font-family="serif" font-size="27">' + caption + '</text></svg>';
    return 'data:image/svg+xml;base64,' + encodeUtf8ToBase64(svg);
  }

  // --------------------------------------------------------------------------
  // Persistence Adapter (IndexedDB primary, localStorage/memory fallback)
  // --------------------------------------------------------------------------
  function createPersistence() {
    let memData = { meta: {}, items: [], rules: [], media: {} };
    let dbPromise = null;

    function hasIdb() {
      try {
        return typeof globalScope.indexedDB !== 'undefined' && globalScope.indexedDB !== null;
      } catch {
        return false;
      }
    }

    function openDb() {
      if (!dbPromise) {
        dbPromise = new Promise((resolve, reject) => {
          try {
            const req = globalScope.indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = (e) => {
              const db = e.target.result;
              if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META);
              if (!db.objectStoreNames.contains(STORE_ITEMS)) db.createObjectStore(STORE_ITEMS, { keyPath: 'id' });
              if (!db.objectStoreNames.contains(STORE_RULES)) db.createObjectStore(STORE_RULES, { keyPath: 'id' });
              if (!db.objectStoreNames.contains(STORE_MEDIA)) db.createObjectStore(STORE_MEDIA, { keyPath: 'filename' });
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
          } catch (err) {
            reject(err);
          }
        });
      }
      return dbPromise;
    }

    function loadFallback() {
      try {
        if (globalScope.localStorage) {
          const raw = globalScope.localStorage.getItem(FALLBACK_KEY);
          if (raw) return JSON.parse(raw);
        }
      } catch { /* use memory */ }
      return memData;
    }

    function saveFallback(data) {
      memData = data;
      try {
        if (globalScope.localStorage) {
          globalScope.localStorage.setItem(FALLBACK_KEY, JSON.stringify(data));
        }
      } catch { /* ignore quota in fallback */ }
    }

    async function readAll() {
      if (!hasIdb()) return loadFallback();
      try {
        const db = await openDb();
        return await new Promise((resolve, reject) => {
          const tx = db.transaction([STORE_META, STORE_ITEMS, STORE_RULES, STORE_MEDIA], 'readonly');
          const out = { meta: {}, items: [], rules: [], media: {} };
          const metaStore = tx.objectStore(STORE_META);
          const seededReq = metaStore.get('seeded');
          const profileReq = metaStore.get('profile');
          const itemsReq = tx.objectStore(STORE_ITEMS).getAll();
          const rulesReq = tx.objectStore(STORE_RULES).getAll();
          const mediaReq = tx.objectStore(STORE_MEDIA).getAll();
          tx.oncomplete = () => {
            out.meta.seeded = seededReq.result || false;
            out.meta.profile = profileReq.result || null;
            out.items = (itemsReq.result || []).sort((a, b) => (a._seq || 0) - (b._seq || 0));
            out.rules = rulesReq.result || [];
            for (const m of mediaReq.result || []) out.media[m.filename] = m;
            resolve(out);
          };
          tx.onerror = () => reject(tx.error);
        });
      } catch {
        return loadFallback();
      }
    }

    async function writeAll(snapshot) {
      if (!hasIdb()) {
        saveFallback(snapshot);
        return;
      }
      try {
        const db = await openDb();
        await new Promise((resolve, reject) => {
          const tx = db.transaction([STORE_META, STORE_ITEMS, STORE_RULES, STORE_MEDIA], 'readwrite');
          const metaStore = tx.objectStore(STORE_META);
          metaStore.put(Boolean(snapshot.meta.seeded), 'seeded');
          if (snapshot.meta.profile) metaStore.put(snapshot.meta.profile, 'profile');

          const itemStore = tx.objectStore(STORE_ITEMS);
          itemStore.clear();
          snapshot.items.forEach((it, idx) => itemStore.put({ ...it, _seq: idx + 1 }));

          const ruleStore = tx.objectStore(STORE_RULES);
          ruleStore.clear();
          snapshot.rules.forEach((r) => ruleStore.put(r));

          const mediaStore = tx.objectStore(STORE_MEDIA);
          mediaStore.clear();
          Object.values(snapshot.media || {}).forEach((m) => mediaStore.put(m));

          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch {
        saveFallback(snapshot);
      }
    }

    return { readAll, writeAll };
  }

  // --------------------------------------------------------------------------
  // Core Store Engine (mirrors desktop RemainderStore contract cleanly)
  // --------------------------------------------------------------------------
  function createLocalStore(options = {}) {
    const clock = typeof options.clock === 'function' ? options.clock : () => new Date();
    const persistence = options.persistence || createPersistence();

    async function ensureSeeded() {
      const data = await persistence.readAll();
      if (data.meta && data.meta.seeded && data.meta.profile) return data;

      const now = clock();
      const today = formatLocalYmd(now);
      const stamp = now.toISOString();

      const fishAsset = await decodeDataUrlToAsset(
        makeStarterSvgDataUrl(
          '示范底片 · 妈妈教我做红烧带鱼',
          '<path d="M180 280 C280 200, 520 200, 620 280 C520 360, 280 360, 180 280 Z"/><line x1="250" y1="280" x2="550" y2="280"/>',
          '#472c22'
        )
      );
      const workAsset = await decodeDataUrlToAsset(
        makeStarterSvgDataUrl(
          '示范底片 · 把个人小作品做出第一版',
          '<rect x="190" y="130" width="420" height="230"/><line x1="240" y1="190" x2="560" y2="190"/><line x1="240" y1="240" x2="480" y2="240"/>',
          '#1b2a2d'
        )
      );
      const bookPastAsset = await decodeDataUrlToAsset(
        makeStarterSvgDataUrl(
          '示范底片 · 落灰的旧书与旧琴',
          '<rect x="210" y="135" width="380" height="230"/><line x1="400" y1="135" x2="400" y2="365"/>',
          '#2f2822'
        )
      );
      const bookNowAsset = await decodeDataUrlToAsset(
        makeStarterSvgDataUrl(
          '示范回响 · 终于翻开第三十一页',
          '<circle cx="400" cy="240" r="95"/><path d="M350 245 L385 280 L460 205"/>',
          '#1c3c2f'
        )
      );

      const media = {
        [fishAsset.filename]: fishAsset,
        [workAsset.filename]: workAsset,
        [bookPastAsset.filename]: bookPastAsset,
        [bookNowAsset.filename]: bookNowAsset,
      };

      const makeBaseItem = (category, title, originDate, originQuote, mediaRef) => {
        const parsed = parseOriginDateAndElapsed(originDate, today);
        return {
          id: randomId(),
          isSample: true,
          category,
          title,
          originDate,
          originDatePrecision: parsed.precision,
          originQuote,
          originMediaUrl: mediaRef,
          emotionTag: null,
          status: 'drifting',
          slotIndex: null,
          firstStepAction: null,
          presentNote: null,
          presentDate: null,
          presentMediaUrl: null,
          killList: null,
          fearTruth: null,
          falsifiableMilestone: null,
          reviewDueDate: null,
          confidencePercent: null,
          killCriteria: null,
          releaseNote: null,
          releasedAt: null,
          sealHash: null,
          sealedAt: null,
          createdAt: stamp,
          updatedAt: stamp,
          verdicts: [],
          milestones: [],
        };
      };

      const samplePending = makeBaseItem(
        'kinship',
        '「妈，下次回家教我做那道红烧带鱼」',
        '2019-12-25',
        '那年冬天电话里随口答应了一句“下次回家一定学”，一晃已经拖了好几年。',
        fishAsset.refUrl
      );
      samplePending.emotionTag = 'waiting_perfect_time';

      const sampleInProgress = makeBaseItem(
        'opus',
        '把那个一直想做的个人小作品做出第一版',
        '2024-06',
        '总说等资料看全、等放假有整块时间再开始，一晃两年过去了，第一版还没动笔。',
        workAsset.refUrl
      );
      sampleInProgress.status = 'sparked';
      sampleInProgress.firstStepAction = '本周末关掉参考网页，花 15 分钟写下第一版草稿并保存';
      sampleInProgress.presentNote = null;
      sampleInProgress.presentDate = null;
      sampleInProgress.emotionTag = 'perfectionism';

      const sampleCompleted = makeBaseItem(
        'self',
        '那本买了四年一直没翻过第三十页的旧书与旧琴',
        '2022-04',
        '买了之后一直说等周末清净下来再好好读，落灰了整整四年。',
        bookPastAsset.refUrl
      );
      sampleCompleted.status = 'sparked';
      sampleCompleted.firstStepAction = '今晚睡前把手机放去客厅，认真翻开第三十一页读二十分钟';
      sampleCompleted.presentNote = '原来最难的只是翻开第一页，一旦坐下来读，久违的安静感一下子就回来了。';
      sampleCompleted.presentDate = today;
      sampleCompleted.presentMediaUrl = bookNowAsset.refUrl;
      sampleCompleted.emotionTag = 'low_energy';

      const seededSnapshot = {
        meta: {
          seeded: true,
          profile: { ...DEFAULT_QUOTA_PROFILE, updatedAt: stamp },
        },
        items: [samplePending, sampleInProgress, sampleCompleted],
        rules: [],
        media,
      };
      await persistence.writeAll(seededSnapshot);
      return seededSnapshot;
    }

    function resolveMediaUrl(refUrl, mediaMap) {
      if (!refUrl) return null;
      if (refUrl.startsWith('data:')) return refUrl;
      if (refUrl.startsWith(MEDIA_PREFIX)) {
        const filename = refUrl.slice(MEDIA_PREFIX.length);
        const asset = mediaMap[filename];
        if (asset?.dataUrl) return asset.dataUrl;
      }
      return refUrl;
    }

    function buildStateResponse(snapshot) {
      const today = formatLocalYmd(clock());
      const mediaMap = snapshot.media || {};
      const items = (snapshot.items || []).map((raw) => {
        const parsed = parseOriginDateAndElapsed(raw.originDate, today);
        return {
          ...raw,
          originMediaUrl: resolveMediaUrl(raw.originMediaUrl, mediaMap),
          presentMediaUrl: resolveMediaUrl(raw.presentMediaUrl, mediaMap),
          milestones: Array.isArray(raw.milestones)
            ? raw.milestones.map((m) => ({ ...m, mediaUrl: resolveMediaUrl(m.mediaUrl, mediaMap) }))
            : [],
          elapsedDays: parsed.elapsedDays,
          isApproximateElapsed: parsed.isApproximateElapsed,
        };
      });
      const occupied = items.filter((i) => i.status === 'slotted').length;
      const profile = snapshot.meta.profile || { ...DEFAULT_QUOTA_PROFILE, updatedAt: clock().toISOString() };
      return {
        serverToday: today,
        profile,
        computation: computeQuota(profile, occupied),
        items,
        rules: snapshot.rules || [],
      };
    }

    function pruneUnusedMedia(snapshot) {
      const used = new Set();
      const collect = (ref) => {
        if (typeof ref === 'string' && ref.startsWith(MEDIA_PREFIX)) used.add(ref.slice(MEDIA_PREFIX.length));
      };
      for (const it of snapshot.items) {
        collect(it.originMediaUrl);
        collect(it.presentMediaUrl);
        for (const m of it.milestones || []) collect(m.mediaUrl);
      }
      const nextMedia = {};
      for (const name of used) {
        if (snapshot.media[name]) nextMedia[name] = snapshot.media[name];
      }
      snapshot.media = nextMedia;
    }

    async function getState() {
      const snap = await ensureSeeded();
      return buildStateResponse(snap);
    }

    async function createItem(input) {
      const snap = await ensureSeeded();
      const now = clock();
      const today = formatLocalYmd(now);
      const stamp = now.toISOString();
      const category = VALID_CATEGORIES.includes(input.category) ? input.category : 'self';
      const title = String(input.title || '').trim();
      if (!title) throw makeError('请填写标题。');
      const originQuote = String(input.originQuote || '').trim() || title;
      const parsed = parseOriginDateAndElapsed(String(input.originDate || '').trim(), today);
      const emotionTag = input.emotionTag && VALID_EMOTIONS.includes(input.emotionTag) ? input.emotionTag : null;

      let originMediaUrl = null;
      if (input.originMediaDataUrl) {
        const asset = await decodeDataUrlToAsset(input.originMediaDataUrl);
        snap.media[asset.filename] = asset;
        originMediaUrl = asset.refUrl;
      }

      snap.items.push({
        id: randomId(),
        isSample: false,
        category,
        title,
        originDate: String(input.originDate).trim(),
        originDatePrecision: parsed.precision,
        originQuote,
        originMediaUrl,
        emotionTag,
        status: 'drifting',
        slotIndex: null,
        firstStepAction: null,
        presentNote: null,
        presentDate: null,
        presentMediaUrl: null,
        killList: null,
        fearTruth: null,
        falsifiableMilestone: null,
        reviewDueDate: null,
        confidencePercent: null,
        killCriteria: null,
        releaseNote: null,
        releasedAt: null,
        sealHash: null,
        sealedAt: null,
        createdAt: stamp,
        updatedAt: stamp,
        verdicts: [],
        milestones: [],
      });

      await persistence.writeAll(snap);
      return buildStateResponse(snap);
    }

    async function updateDraft(id, input) {
      const snap = await ensureSeeded();
      const item = snap.items.find((it) => it.id === id);
      if (!item) throw makeError('没有这条记录。', 404, 'NOT_FOUND');
      if (item.sealHash) throw makeError('已锁定的字据不能修改原始底稿。', 409, 'IMMUTABLE');
      if (item.status !== 'drifting' || item.presentDate !== null) {
        throw makeError('已开始推进或已了结的记录不能修改原始底稿。', 409, 'ITEM_LOCKED');
      }
      const now = clock();
      const today = formatLocalYmd(now);
      if (input.category !== undefined) {
        if (!VALID_CATEGORIES.includes(input.category)) throw makeError('请选择有效的分类。');
        item.category = input.category;
      }
      if (input.title !== undefined) {
        const t = String(input.title || '').trim();
        if (!t) throw makeError('请填写标题。');
        item.title = t;
      }
      if (input.originDate !== undefined) {
        const rawDate = String(input.originDate || '').trim();
        item.originDatePrecision = parseOriginDateAndElapsed(rawDate, today).precision;
        item.originDate = rawDate;
      }
      if (input.originQuote !== undefined) {
        const q = String(input.originQuote || '').trim();
        if (!q) throw makeError('请填写当时的原话或备注。');
        item.originQuote = q;
      }
      if (input.emotionTag !== undefined) {
        item.emotionTag = input.emotionTag && VALID_EMOTIONS.includes(input.emotionTag) ? input.emotionTag : null;
      }
      if (input.originMediaDataUrl !== undefined) {
        if (input.originMediaDataUrl === null) {
          item.originMediaUrl = null;
        } else {
          const asset = await decodeDataUrlToAsset(input.originMediaDataUrl);
          snap.media[asset.filename] = asset;
          item.originMediaUrl = asset.refUrl;
        }
      }
      item.isSample = false;
      item.updatedAt = now.toISOString();
      pruneUnusedMedia(snap);
      await persistence.writeAll(snap);
      return buildStateResponse(snap);
    }

    async function spark(id, input) {
      const snap = await ensureSeeded();
      const item = snap.items.find((it) => it.id === id);
      if (!item) throw makeError('没有这条记录。', 404, 'NOT_FOUND');
      if (item.status === 'released') throw makeError('已经放下的记录不能再打卡。', 409, 'ITEM_RELEASED');

      const now = clock();
      const today = formatLocalYmd(now);

      if (input.firstStepAction !== undefined) {
        if (item.sealHash && input.firstStepAction !== item.firstStepAction) {
          throw makeError('已锁定字据不能修改第一步。', 409, 'IMMUTABLE');
        }
        item.firstStepAction = validateConcreteText(input.firstStepAction, '计划或第一步');
      }
      if (!item.firstStepAction) {
        throw makeError('请写下打算什么时候、做哪一小步。', 422, 'INVALID_INPUT');
      }

      if (input.presentNote !== undefined) {
        if (input.presentNote === null) {
          item.presentNote = null;
        } else {
          item.presentNote = String(input.presentNote).trim() || null;
        }
      }

      if (input.presentDate !== undefined && input.presentDate !== null) {
        const parsed = parseOriginDateAndElapsed(String(input.presentDate), today);
        if (parsed.precision !== 'day') throw makeError('请填写完整的年月日。', 422, 'INVALID_DATE');
        if (item.presentDate && item.presentDate !== input.presentDate) {
          throw makeError('初始完成日期已锁定。', 409, 'IMMUTABLE');
        }
        const origParsed = parseOriginDateAndElapsed(item.originDate, today);
        if (String(input.presentDate) < origParsed.normalizedDate) {
          throw makeError('完成日期不能早于说起这件事的日期。', 422, 'INVALID_DATE');
        }
        item.presentDate = String(input.presentDate);
      }

      if (input.presentMediaDataUrl !== undefined) {
        if (input.presentMediaDataUrl === null) {
          item.presentMediaUrl = null;
        } else {
          const asset = await decodeDataUrlToAsset(input.presentMediaDataUrl);
          snap.media[asset.filename] = asset;
          item.presentMediaUrl = asset.refUrl;
        }
      }

      if ((item.presentNote || item.presentMediaUrl) && !item.presentDate) {
        item.presentDate = today;
      }

      if (item.status === 'drifting') item.status = 'sparked';
      item.isSample = false;
      item.updatedAt = now.toISOString();
      pruneUnusedMedia(snap);
      await persistence.writeAll(snap);
      return buildStateResponse(snap);
    }

    async function addMilestone(id, input) {
      const snap = await ensureSeeded();
      const item = snap.items.find((it) => it.id === id);
      if (!item) throw makeError('没有这条记录。', 404, 'NOT_FOUND');
      if (item.status === 'released') throw makeError('已放下的记录不能继续补记。', 409, 'ITEM_RELEASED');

      const now = clock();
      const today = formatLocalYmd(now);
      const dateStr = String(input.date || today).trim();
      const parsed = parseOriginDateAndElapsed(dateStr, today);
      if (parsed.precision !== 'day') throw makeError('请填写完整的年月日。', 422, 'INVALID_DATE');
      const note = String(input.note || '').trim();
      if (!note) throw makeError('请填写后续进展或感受。');

      let mediaUrl = null;
      if (input.mediaDataUrl) {
        const asset = await decodeDataUrlToAsset(input.mediaDataUrl);
        snap.media[asset.filename] = asset;
        mediaUrl = asset.refUrl;
      }

      if (!Array.isArray(item.milestones)) item.milestones = [];
      item.milestones.push({
        id: randomId(),
        date: dateStr,
        note,
        mediaUrl,
        createdAt: now.toISOString(),
      });
      item.isSample = false;
      item.updatedAt = now.toISOString();
      await persistence.writeAll(snap);
      return buildStateResponse(snap);
    }

    async function release(id, input) {
      const snap = await ensureSeeded();
      const item = snap.items.find((it) => it.id === id);
      if (!item) throw makeError('没有这条记录。', 404, 'NOT_FOUND');
      const note = String(input.releaseNote || '').trim();
      if (!note) throw makeError('请写一句告别的话。');
      const now = clock();
      item.status = 'released';
      item.slotIndex = null;
      item.releaseNote = note;
      item.releasedAt = now.toISOString();
      item.isSample = false;
      item.updatedAt = now.toISOString();
      await persistence.writeAll(snap);
      return buildStateResponse(snap);
    }

    async function deleteItem(id) {
      const snap = await ensureSeeded();
      const idx = snap.items.findIndex((it) => it.id === id);
      if (idx < 0) throw makeError('没有这条记录。', 404, 'NOT_FOUND');
      if (snap.items[idx].sealHash && !snap.items[idx].isSample) {
        throw makeError('已锁定的字据不能删除。', 409, 'IMMUTABLE');
      }
      snap.items.splice(idx, 1);
      pruneUnusedMedia(snap);
      await persistence.writeAll(snap);
      return buildStateResponse(snap);
    }

    async function deleteSamples() {
      const snap = await ensureSeeded();
      snap.items = snap.items.filter((it) => !it.isSample);
      snap.rules = (snap.rules || []).filter((r) => !r.isSample);
      pruneUnusedMedia(snap);
      await persistence.writeAll(snap);
      return buildStateResponse(snap);
    }

    async function exportBackup() {
      const snap = await ensureSeeded();
      const mediaBlobs = {};
      const mediaMap = snap.media || {};

      const normalizeMediaRef = async (ref) => {
        if (!ref) return null;
        if (ref.startsWith(MEDIA_PREFIX)) {
          const filename = ref.slice(MEDIA_PREFIX.length);
          const asset = mediaMap[filename];
          if (asset) mediaBlobs[filename] = { mimeType: asset.mimeType, base64: asset.base64 };
          return ref;
        }
        if (ref.startsWith('data:')) {
          const asset = await decodeDataUrlToAsset(ref);
          mediaBlobs[asset.filename] = { mimeType: asset.mimeType, base64: asset.base64 };
          return asset.refUrl;
        }
        return ref;
      };

      const cleanItems = [];
      for (const raw of snap.items) {
        const cleanMilestones = [];
        for (const m of raw.milestones || []) {
          cleanMilestones.push({
            id: m.id,
            date: m.date,
            note: m.note,
            mediaUrl: await normalizeMediaRef(m.mediaUrl),
            createdAt: m.createdAt,
          });
        }
        // Keep exact StoredItem keys matching desktop RemainderStore export schema
        cleanItems.push({
          id: raw.id,
          isSample: Boolean(raw.isSample),
          category: raw.category,
          title: raw.title,
          originDate: raw.originDate,
          originDatePrecision: raw.originDatePrecision,
          originQuote: raw.originQuote,
          originMediaUrl: await normalizeMediaRef(raw.originMediaUrl),
          emotionTag: raw.emotionTag ?? null,
          status: raw.status,
          slotIndex: raw.slotIndex ?? null,
          firstStepAction: raw.firstStepAction ?? null,
          presentNote: raw.presentNote ?? null,
          presentDate: raw.presentDate ?? null,
          presentMediaUrl: await normalizeMediaRef(raw.presentMediaUrl),
          killList: raw.killList ?? null,
          fearTruth: raw.fearTruth ?? null,
          falsifiableMilestone: raw.falsifiableMilestone ?? null,
          reviewDueDate: raw.reviewDueDate ?? null,
          confidencePercent: raw.confidencePercent ?? null,
          killCriteria: raw.killCriteria ?? null,
          releaseNote: raw.releaseNote ?? null,
          releasedAt: raw.releasedAt ?? null,
          sealHash: raw.sealHash ?? null,
          sealedAt: raw.sealedAt ?? null,
          createdAt: raw.createdAt,
          updatedAt: raw.updatedAt,
          verdicts: Array.isArray(raw.verdicts) ? raw.verdicts : [],
          milestones: cleanMilestones,
        });
      }

      const payload = {
        schemaVersion: 1,
        exportedAt: clock().toISOString(),
        profile: snap.meta.profile || { ...DEFAULT_QUOTA_PROFILE, updatedAt: clock().toISOString() },
        items: cleanItems,
        rules: Array.isArray(snap.rules) ? snap.rules : [],
        mediaBlobs,
      };
      const bundleHash = await sha256Hex(canonicalJson(payload));
      return { ...payload, bundleHash };
    }

    async function importBackup(bundle) {
      if (!bundle || typeof bundle !== 'object' || bundle.schemaVersion !== 1 || !Array.isArray(bundle.items)) {
        throw makeError('备份文件格式不正确，请确认是「改天 · 清账本」导出的 .json 文件。', 422, 'INVALID_BACKUP');
      }
      const { bundleHash, ...payload } = bundle;
      if (bundleHash) {
        const expected = await sha256Hex(canonicalJson(payload));
        if (expected !== bundleHash) {
          throw makeError('备份指纹校验未通过，文件可能已损坏。', 422, 'INVALID_BACKUP');
        }
      }
      const nextMedia = {};
      const blobs = bundle.mediaBlobs && typeof bundle.mediaBlobs === 'object' ? bundle.mediaBlobs : {};
      for (const [filename, blob] of Object.entries(blobs)) {
        if (!blob || typeof blob.base64 !== 'string' || typeof blob.mimeType !== 'string') continue;
        nextMedia[filename] = {
          filename,
          mimeType: blob.mimeType,
          base64: blob.base64,
          dataUrl: `data:${blob.mimeType};base64,${blob.base64}`,
          refUrl: MEDIA_PREFIX + filename,
        };
      }

      const today = formatLocalYmd(clock());
      const nextItems = [];
      for (const raw of bundle.items) {
        if (!raw || typeof raw !== 'object' || !raw.id || !raw.title || !raw.originDate) {
          throw makeError('备份中存在不完整的记录条目。', 422, 'INVALID_BACKUP');
        }
        const parsed = parseOriginDateAndElapsed(String(raw.originDate), today);
        const normRef = async (u) => {
          if (!u) return null;
          if (typeof u === 'string' && u.startsWith('data:')) {
            const asset = await decodeDataUrlToAsset(u);
            nextMedia[asset.filename] = asset;
            return asset.refUrl;
          }
          return u;
        };
        const ms = [];
        for (const m of Array.isArray(raw.milestones) ? raw.milestones : []) {
          ms.push({ ...m, mediaUrl: await normRef(m.mediaUrl) });
        }
        nextItems.push({
          ...raw,
          originDatePrecision: raw.originDatePrecision || parsed.precision,
          originMediaUrl: await normRef(raw.originMediaUrl),
          presentMediaUrl: await normRef(raw.presentMediaUrl),
          emotionTag: raw.emotionTag ?? null,
          confidencePercent: raw.confidencePercent ?? null,
          killCriteria: raw.killCriteria ?? null,
          verdicts: Array.isArray(raw.verdicts) ? raw.verdicts : [],
          milestones: ms,
        });
      }

      const nextSnap = {
        meta: {
          seeded: true,
          profile: bundle.profile || { ...DEFAULT_QUOTA_PROFILE, updatedAt: clock().toISOString() },
        },
        items: nextItems,
        rules: Array.isArray(bundle.rules) ? bundle.rules : [],
        media: nextMedia,
      };
      pruneUnusedMedia(nextSnap);
      await persistence.writeAll(nextSnap);
      return buildStateResponse(nextSnap);
    }

    async function exportSingleMarkdown() {
      const state = await getState();
      const stageLabel = (it) => {
        if (it.status === 'released') return '已撕掉放下';
        if (it.presentNote || it.presentMediaUrl || (it.milestones && it.milestones.length > 0)) return '已做到';
        if (it.status === 'sparked' || it.status === 'slotted' || it.firstStepAction) return '进行中 · 已定计划';
        return '一直拖着';
      };
      const lines = [
        `# 改天 · 清账本导出`,
        ``,
        `- 导出日期：${state.serverToday}`,
        `- 记录总数：${state.items.length} 条`,
        ``,
        `---`,
        ``,
      ];
      state.items.forEach((it, idx) => {
        lines.push(`## ${idx + 1}. ${it.title}`);
        lines.push(`- 状态：${stageLabel(it)}`);
        lines.push(`- 起于：${it.originDate}（距今 ${it.isApproximateElapsed ? '约 ' : ''}${it.elapsedDays} 天）`);
        if (it.originQuote && it.originQuote !== it.title) lines.push(`- 当时备注：${it.originQuote}`);
        if (it.firstStepAction) lines.push(`- 计划/第一步：${it.firstStepAction}`);
        if (it.presentNote) lines.push(`- 做到后感受（${it.presentDate || state.serverToday}）：${it.presentNote}`);
        if (it.releaseNote) lines.push(`- 放下理由：${it.releaseNote}`);
        for (const m of it.milestones || []) {
          lines.push(`- 后续记录（${m.date}）：${m.note}`);
        }
        lines.push('');
      });
      return lines.join('\n');
    }

    async function exportCapsuleHtml() {
      const state = await getState();
      const esc = (s) =>
        String(s ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      const cards = state.items
        .map((it) => {
          const st =
            it.status === 'released'
              ? '已撕掉放下'
              : it.presentNote || it.presentMediaUrl || (it.milestones && it.milestones.length > 0)
                ? `已做到${it.presentDate ? ' · ' + it.presentDate : ''}`
                : it.firstStepAction || it.status !== 'drifting'
                  ? '进行中 · 已定计划'
                  : `一直拖着 · ${it.isApproximateElapsed ? '约 ' : ''}${it.elapsedDays} 天`;
          const imgs = [
            it.originMediaUrl ? `<figure><img src="${esc(it.originMediaUrl)}" alt="当年照片" /><figcaption>起于 ${esc(it.originDate)}</figcaption></figure>` : '',
            it.presentMediaUrl ? `<figure><img src="${esc(it.presentMediaUrl)}" alt="做到照片" /><figcaption>做到于 ${esc(it.presentDate || state.serverToday)}</figcaption></figure>` : '',
          ]
            .filter(Boolean)
            .join('');
          const ms = (it.milestones || [])
            .map(
              (m) =>
                `<div class="ms"><strong>${esc(m.date)}</strong> ${esc(m.note)}${
                  m.mediaUrl ? `<img src="${esc(m.mediaUrl)}" alt="后续照片" />` : ''
                }</div>`
            )
            .join('');
          return `
            <article class="card">
              <div class="meta"><span>${esc(st)}</span><span>起于 ${esc(it.originDate)}</span></div>
              <h2>${esc(it.title)}</h2>
              ${it.originQuote && it.originQuote !== it.title ? `<blockquote>「${esc(it.originQuote)}」</blockquote>` : ''}
              ${it.firstStepAction ? `<p><strong>计划：</strong>${esc(it.firstStepAction)}</p>` : ''}
              ${it.presentNote ? `<p class="done"><strong>做到后的感受：</strong>${esc(it.presentNote)}</p>` : ''}
              ${it.releaseNote ? `<p class="rel"><strong>放下理由：</strong>${esc(it.releaseNote)}</p>` : ''}
              ${imgs ? `<div class="photos">${imgs}</div>` : ''}
              ${ms ? `<div class="ms-list">${ms}</div>` : ''}
            </article>`;
        })
        .join('\n');

      return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>改天 · 离线回忆存档（${esc(state.serverToday)}）</title>
  <style>
    body{margin:0;padding:2rem 1rem 4rem;background:#f6f2ea;color:#231f1b;font-family:"Noto Serif SC",Georgia,serif;line-height:1.7}
    main{max-width:760px;margin:0 auto}
    header{border-bottom:2px solid #231f1b;padding-bottom:1rem;margin-bottom:2rem}
    h1{margin:0 0 .35rem;font-size:1.9rem}
    .sub{margin:0;color:#7b7166;font-family:sans-serif;font-size:.9rem}
    .card{background:#fffdf9;border:1px solid #e5ddd0;border-radius:12px;padding:1.35rem 1.5rem;margin-bottom:1.15rem}
    .meta{display:flex;justify-content:space-between;font-family:sans-serif;font-size:.8rem;color:#7b7166;margin-bottom:.4rem}
    .card h2{margin:.2rem 0 .6rem;font-size:1.25rem}
    blockquote{margin:.5rem 0 .85rem;padding:.5rem .9rem;border-left:3px solid #9b7432;background:#f4ecdc;color:#4d453d}
    .done{color:#1f6349}.rel{color:#7b7166}
    .photos{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:.75rem;margin-top:.8rem}
    figure{margin:0}img{max-width:100%;border-radius:8px;display:block}
    figcaption{font-family:sans-serif;font-size:.76rem;color:#7b7166;margin-top:.25rem}
    .ms-list{margin-top:.8rem;padding-left:.85rem;border-left:2px solid #9b7432}
    .ms{font-size:.9rem;margin-bottom:.5rem}
  </style>
</head>
<body>
  <main>
    <header>
      <h1>改天 · 离线回忆存档</h1>
      <p class="sub">导出日期：${esc(state.serverToday)} · 共收录 ${state.items.length} 条记录 · 无需联网，随时双击浏览器即可翻看</p>
    </header>
    ${cards || '<p>暂无记录。</p>'}
  </main>
</body>
</html>`;
    }

    async function handleApi(path, options = {}) {
      const method = String(options.method || 'GET').toUpperCase();
      const body =
        typeof options.body === 'string'
          ? options.body.trim()
            ? JSON.parse(options.body)
            : {}
          : options.body || {};

      if (method === 'GET' && path === '/api/state') return getState();
      if (method === 'POST' && path === '/api/items') return createItem(body);
      if (method === 'DELETE' && path === '/api/samples') return deleteSamples();
      if (method === 'POST' && path === '/api/import/backup') return importBackup(body);

      const itemMatch = /^\/api\/items\/([^/]+)$/.exec(path);
      if (itemMatch) {
        const id = decodeURIComponent(itemMatch[1]);
        if (method === 'PATCH') return updateDraft(id, body);
        if (method === 'DELETE') return deleteItem(id);
      }

      const actionMatch = /^\/api\/items\/([^/]+)\/(spark|milestones|release)$/.exec(path);
      if (actionMatch && method === 'POST') {
        const id = decodeURIComponent(actionMatch[1]);
        const verb = actionMatch[2];
        if (verb === 'spark') return spark(id, body);
        if (verb === 'milestones') return addMilestone(id, body);
        if (verb === 'release') return release(id, body);
      }

      throw makeError('当前浏览器本地模式不支持该接口操作。', 404, 'NOT_FOUND');
    }

    return {
      getState,
      handleApi,
      exportBackup,
      importBackup,
      exportSingleMarkdown,
      exportCapsuleHtml,
      canonicalJson,
      sha256Hex,
    };
  }

  globalScope.GaitianLocalStore = {
    createLocalStore,
    defaultStore: createLocalStore(),
  };
})(typeof window !== 'undefined' ? window : globalThis);
