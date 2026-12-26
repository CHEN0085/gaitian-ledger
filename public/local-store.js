// ============================================================================
// 改天 · 清账本 — Browser Local-First Storage Engine (Hardened IndexedDB)
// - Atomic serialized mutations with cross-tab revision conflict protection
// - Strict no-silent-data-loss error handling (never swallows quota/write errors)
// - 100% schema & SHA-256 compatible BackupBundle with desktop SQLite store
// ============================================================================
(function (globalScope) {
  'use strict';

  const DB_NAME = 'gaitian_ledger_db_v1';
  const DB_VERSION = 2;
  const STORE_META = 'meta';
  const STORE_ITEMS = 'items';
  const STORE_RULES = 'rules';
  const STORE_MEDIA = 'media';
  const STORE_TASKS = 'daily_tasks';
  const STORE_NOTES = 'notes';
  const FALLBACK_KEY = 'gaitian_ledger_fallback_v1';
  const MAX_DAILY_PRIORITY = 3;

  const MEDIA_PREFIX = '/api/media/';
  const MEDIA_FILENAME_RE = /^([a-f0-9]{64})\.(png|jpg|webp|gif|svg)$/;
  const ID_RE = /^[a-zA-Z0-9_-]+$/;
  const MAX_SINGLE_MEDIA_BYTES = 8 * 1024 * 1024;
  const MAX_TOTAL_MEDIA_BYTES = 96 * 1024 * 1024;
  const MAX_LEDGER_JSON_BYTES = 16 * 1024 * 1024;

  const VALID_CATEGORIES = ['kinship', 'opus', 'self', 'bond'];
  const VALID_STATUSES = ['drifting', 'sparked', 'slotted', 'released'];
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

  function isQuotaError(err) {
    if (!err) return false;
    const name = String(err.name || '');
    const msg = String(err.message || '');
    return (
      name === 'QuotaExceededError' ||
      name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err.code === 22 ||
      err.code === 1014 ||
      /quota/i.test(msg)
    );
  }

  function wrapStorageError(err, actionLabel) {
    if (err && typeof err.status === 'number' && err.code) return err;
    if (isQuotaError(err)) {
      return makeError(
        `${actionLabel}失败：当前浏览器存储空间已满。请先在「设置与备份」导出备份，再清理部分旧照片或无用记录。`,
        413,
        'STORAGE_QUOTA_EXCEEDED'
      );
    }
    return makeError(
      `${actionLabel}失败：无法访问浏览器本地存储（可能是无痕模式限制或存储权限受限）。你的输入内容已保留，请勿关闭页面。`,
      500,
      'STORAGE_ERROR'
    );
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

  function parseOriginDateAndElapsed(raw, referenceYmd) {
    if (typeof raw !== 'string' || !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(raw)) {
      throw makeError('日期请填年份、年月或完整日期（如 2021、2022-06 或 2019-12-25）。', 422, 'INVALID_DATE');
    }
    const precision = raw.length === 4 ? 'year' : raw.length === 7 ? 'month' : 'day';
    let norm = raw + (precision === 'year' ? '-07-01' : precision === 'month' ? '-15' : '');
    if (precision !== 'day' && referenceYmd.startsWith(raw) && norm > referenceYmd) norm = referenceYmd;
    const [y, m, d] = norm.split('-').map(Number);
    const check = new Date(0);
    check.setUTCFullYear(y, m - 1, d);
    if (!y || check.toISOString().slice(0, 10) !== norm) {
      throw makeError('这个日期在日历上不存在，请检查月份和天数。', 422, 'INVALID_DATE');
    }
    const diff = Math.round((utcMidnightMs(referenceYmd) - check.getTime()) / 86400000);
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

  function validateFullDate(raw, latestYmd = '9999-12-31') {
    if (typeof raw !== 'string' || parseOriginDateAndElapsed(raw, latestYmd).precision !== 'day') {
      throw makeError('请填写完整的年月日（例如 2026-12-25）。', 422, 'INVALID_DATE');
    }
    return raw;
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

  function utf8ByteLength(str) {
    return new TextEncoder().encode(String(str)).length;
  }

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
    if (typeof b64 !== 'string' || !b64.length) {
      throw makeError('图片编码内容为空或已损坏。', 422, 'INVALID_MEDIA');
    }
    try {
      if (typeof atob === 'function') {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
      }
      if (typeof Buffer !== 'undefined') {
        return new Uint8Array(Buffer.from(b64, 'base64'));
      }
    } catch {
      throw makeError('图片数据格式已损坏，无法读取。', 422, 'INVALID_MEDIA');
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
    if (!bytes.length) throw makeError('图片内容为空。', 422, 'INVALID_MEDIA');
    if (bytes.length > MAX_SINGLE_MEDIA_BYTES) {
      throw makeError('单张图片超过 8 MB 限制，请开启自动压缩后再试。', 413, 'INVALID_MEDIA');
    }
    const hash = await sha256Hex(bytes);
    const filename = `${hash}.${ext}`;
    return {
      filename,
      mimeType,
      base64,
      byteLength: bytes.length,
      dataUrl: `data:${mimeType};base64,${base64}`,
      refUrl: MEDIA_PREFIX + filename,
    };
  }

  function estimateBase64Bytes(b64) {
    if (typeof b64 !== 'string' || !b64.length) return 0;
    const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
  }

  function makeStarterSvgDataUrl(caption, drawing, color) {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">' +
      '<rect width="800" height="500" fill="' + color + '"/><g fill="none" stroke="#fae7bf" stroke-width="4">' +
      '<rect x="32" y="32" width="736" height="436" stroke-width="1"/>' + drawing +
      '</g><text x="66" y="424" fill="#fae7bf" font-family="serif" font-size="27">' + caption + '</text></svg>';
    return 'data:image/svg+xml;base64,' + encodeUtf8ToBase64(svg);
  }

  function isIsoTimestamp(value) {
    return typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
  }

  function isNonEmptyString(value) {
    return typeof value === 'string' && value.trim().length > 0;
  }

  function extractNoteTags(content) {
    const seen = new Set();
    const re = /(?:^|[\s(（[【「])#([^\s#.,!?;:，。！？；：、()（）【】[\]「」"'<>\/]{1,24})/g;
    for (const match of String(content || '').matchAll(re)) {
      const tag = match[1].trim();
      if (tag && !seen.has(tag)) {
        seen.add(tag);
        if (seen.size >= 12) break;
      }
    }
    return Array.from(seen);
  }

  function collectReferencedMediaFilenames(items, notes = []) {
    const files = new Set();
    for (const item of items) {
      const urls = [item.originMediaUrl, item.presentMediaUrl, ...(item.milestones || []).map((m) => m.mediaUrl)];
      for (const u of urls) {
        if (u == null) continue;
        if (typeof u !== 'string' || !u.startsWith(MEDIA_PREFIX)) {
          throw makeError('备份中的图片引用格式无效。', 422, 'INVALID_BACKUP');
        }
        const name = u.slice(MEDIA_PREFIX.length);
        if (!MEDIA_FILENAME_RE.test(name)) {
          throw makeError('备份中的图片指纹文件名无效。', 422, 'INVALID_BACKUP');
        }
        files.add(name);
      }
    }
    for (const note of notes || []) {
      const u = note.mediaUrl;
      if (u == null) continue;
      if (typeof u !== 'string' || !u.startsWith(MEDIA_PREFIX)) {
        throw makeError('备份中的闪念图片引用格式无效。', 422, 'INVALID_BACKUP');
      }
      const name = u.slice(MEDIA_PREFIX.length);
      if (!MEDIA_FILENAME_RE.test(name)) {
        throw makeError('备份中的闪念图片指纹文件名无效。', 422, 'INVALID_BACKUP');
      }
      files.add(name);
    }
    return files;
  }

  function budgetJsonBytes(profile, items, rules, dailyTasks = [], notes = []) {
    // Matches desktop src/db.ts budgetJsonBytes exactly: excludes _seq and null/empty v1 optional fields
    const compactItems = (items || []).map((item) => {
      const copy = { ...item };
      delete copy._seq;
      if (copy.emotionTag === null) delete copy.emotionTag;
      if (copy.confidencePercent === null) delete copy.confidencePercent;
      if (copy.killCriteria === null) delete copy.killCriteria;
      if (Array.isArray(copy.milestones) && copy.milestones.length === 0) delete copy.milestones;
      return copy;
    });
    const cleanTasks = (dailyTasks || []).map((t) => {
      const c = { ...t };
      delete c._seq;
      return c;
    });
    const cleanNotes = (notes || []).map((n) => {
      const c = { ...n };
      delete c._seq;
      return c;
    });
    const payload = { profile, items: compactItems, rules };
    if (cleanTasks.length > 0) payload.dailyTasks = cleanTasks;
    if (cleanNotes.length > 0) payload.notes = cleanNotes;
    return utf8ByteLength(JSON.stringify(payload));
  }

  function assertLedgerBudgets(snapshot) {
    const mediaMap = snapshot.media || {};
    const used = new Set();
    for (const it of snapshot.items || []) {
      const urls = [it.originMediaUrl, it.presentMediaUrl, ...(it.milestones || []).map((m) => m.mediaUrl)];
      for (const u of urls) {
        if (typeof u === 'string' && u.startsWith(MEDIA_PREFIX)) used.add(u.slice(MEDIA_PREFIX.length));
      }
    }
    for (const n of snapshot.notes || []) {
      if (typeof n.mediaUrl === 'string' && n.mediaUrl.startsWith(MEDIA_PREFIX)) {
        used.add(n.mediaUrl.slice(MEDIA_PREFIX.length));
      }
    }
    let totalMediaBytes = 0;
    for (const name of used) {
      const asset = mediaMap[name];
      if (asset) totalMediaBytes += typeof asset.byteLength === 'number' ? asset.byteLength : estimateBase64Bytes(asset.base64);
    }
    if (totalMediaBytes > MAX_TOTAL_MEDIA_BYTES) {
      throw makeError('本地照片总容量超出 96 MB 上限，请开启压缩或清理旧图后再存入。', 413, 'MEDIA_QUOTA_EXCEEDED');
    }
    const textBytes = budgetJsonBytes(
      snapshot.meta?.profile || DEFAULT_QUOTA_PROFILE,
      snapshot.items || [],
      snapshot.rules || [],
      snapshot.dailyTasks || [],
      snapshot.notes || []
    );
    if (textBytes > MAX_LEDGER_JSON_BYTES) {
      throw makeError('账本文本总容量超出 16 MB 上限，请精简超长文本。', 413, 'LEDGER_QUOTA_EXCEEDED');
    }
    return totalMediaBytes;
  }

  // --------------------------------------------------------------------------
  // Strict Persistence Adapter (IndexedDB primary — NEVER silently degrades!)
  // --------------------------------------------------------------------------
  function createPersistence() {
    let memData = {
      meta: { seeded: false, rev: 0, profile: null, lastBackupAt: null },
      items: [],
      rules: [],
      dailyTasks: [],
      notes: [],
      media: {},
    };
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
              if (!db.objectStoreNames.contains(STORE_TASKS)) db.createObjectStore(STORE_TASKS, { keyPath: 'id' });
              if (!db.objectStoreNames.contains(STORE_NOTES)) db.createObjectStore(STORE_NOTES, { keyPath: 'id' });
            };
            req.onsuccess = () => {
              const db = req.result;
              db.onversionchange = () => {
                db.close();
                dbPromise = null;
              };
              resolve(db);
            };
            req.onerror = () => {
              dbPromise = null;
              reject(req.error || new Error('IndexedDB open failed'));
            };
            req.onblocked = () => {
              dbPromise = null;
              reject(new Error('IndexedDB open blocked by another tab'));
            };
          } catch (err) {
            dbPromise = null;
            reject(err);
          }
        });
      }
      return dbPromise;
    }

    function cloneSnapshot(snap) {
      return JSON.parse(JSON.stringify(snap));
    }

    function getSafeLocalStorage() {
      try {
        return globalScope.localStorage || null;
      } catch {
        return null;
      }
    }

    function loadFallbackStrict() {
      const ls = getSafeLocalStorage();
      if (ls) {
        let raw = null;
        try {
          raw = ls.getItem(FALLBACK_KEY);
        } catch (err) {
          throw wrapStorageError(err, '读取本地账本');
        }
        if (raw) {
          const parsed = JSON.parse(raw);
          parsed.meta = { seeded: false, rev: 0, profile: null, lastBackupAt: null, ...(parsed.meta || {}) };
          parsed.dailyTasks = Array.isArray(parsed.dailyTasks) ? parsed.dailyTasks : [];
          parsed.notes = Array.isArray(parsed.notes) ? parsed.notes : [];
          return parsed;
        }
      } else if (typeof window !== 'undefined' && !hasIdb()) {
        throw makeError(
          '当前浏览器禁用了本地存储（例如无痕模式限制），无法安全读写记录。请关闭无痕限制或换用常规浏览器窗口。',
          503,
          'STORAGE_UNAVAILABLE'
        );
      }
      return cloneSnapshot(memData);
    }

    function saveFallbackStrict(snapshot) {
      const next = cloneSnapshot(snapshot);
      const ls = getSafeLocalStorage();
      if (ls) {
        try {
          ls.setItem(FALLBACK_KEY, JSON.stringify(next));
        } catch (err) {
          throw wrapStorageError(err, '保存记录');
        }
      } else if (typeof window !== 'undefined' && !hasIdb()) {
        throw makeError(
          '当前浏览器禁用了本地存储（例如无痕模式限制），无法安全保存记录。请关闭无痕限制或换用常规浏览器窗口。',
          503,
          'STORAGE_UNAVAILABLE'
        );
      }
      memData = next;
    }

    async function readAll() {
      if (!hasIdb()) return loadFallbackStrict();
      try {
        const db = await openDb();
        return await new Promise((resolve, reject) => {
          const tx = db.transaction([STORE_META, STORE_ITEMS, STORE_RULES, STORE_MEDIA, STORE_TASKS, STORE_NOTES], 'readonly');
          const metaStore = tx.objectStore(STORE_META);
          const seededReq = metaStore.get('seeded');
          const profileReq = metaStore.get('profile');
          const revReq = metaStore.get('rev');
          const lastBackupReq = metaStore.get('lastBackupAt');
          const itemsReq = tx.objectStore(STORE_ITEMS).getAll();
          const rulesReq = tx.objectStore(STORE_RULES).getAll();
          const mediaReq = tx.objectStore(STORE_MEDIA).getAll();
          const tasksReq = tx.objectStore(STORE_TASKS).getAll();
          const notesReq = tx.objectStore(STORE_NOTES).getAll();
          tx.oncomplete = () => {
            const media = {};
            for (const m of mediaReq.result || []) media[m.filename] = m;
            resolve({
              meta: {
                seeded: Boolean(seededReq.result),
                profile: profileReq.result || null,
                rev: Number(revReq.result || 0),
                lastBackupAt: lastBackupReq.result || null,
              },
              items: (itemsReq.result || []).sort((a, b) => (a._seq || 0) - (b._seq || 0)),
              rules: rulesReq.result || [],
              dailyTasks: (tasksReq.result || []).sort((a, b) => (a._seq || 0) - (b._seq || 0)),
              notes: (notesReq.result || []).sort((a, b) => (a._seq || 0) - (b._seq || 0)),
              media,
            });
          };
          tx.onerror = () => reject(tx.error || new Error('IndexedDB read failed'));
          tx.onabort = () => reject(tx.error || new Error('IndexedDB read aborted'));
        });
      } catch (err) {
        throw wrapStorageError(err, '读取本地账本');
      }
    }

    // Atomic commit with revision conflict detection + incremental writes where possible
    async function commit(
      snapshot,
      {
        expectedRev = null,
        fullReplace = false,
        upsertItems = null,
        deleteItemIds = null,
        upsertTasks = null,
        deleteTaskIds = null,
        upsertNotes = null,
        deleteNoteIds = null,
        upsertMedia = null,
        deleteMediaNames = null,
      } = {}
    ) {
      const nextRev = Number(snapshot.meta.rev || 0) + 1;
      snapshot.meta.rev = nextRev;

      if (!hasIdb()) {
        const current = loadFallbackStrict();
        if (expectedRev !== null && Number(current.meta?.rev || 0) !== expectedRev) {
          throw makeError('检测到其他页面刚刚修改了账本，请刷新后重试，以免覆盖数据。', 409, 'WRITE_CONFLICT');
        }
        saveFallbackStrict(snapshot);
        return;
      }

      try {
        const db = await openDb();
        await new Promise((resolve, reject) => {
          const tx = db.transaction([STORE_META, STORE_ITEMS, STORE_RULES, STORE_MEDIA, STORE_TASKS, STORE_NOTES], 'readwrite');
          let rejected = false;
          const fail = (err) => {
            if (rejected) return;
            rejected = true;
            try { tx.abort(); } catch { /* ignore */ }
            reject(err);
          };

          const metaStore = tx.objectStore(STORE_META);
          const checkRevReq = metaStore.get('rev');
          checkRevReq.onsuccess = () => {
            const liveRev = Number(checkRevReq.result || 0);
            if (expectedRev !== null && liveRev !== expectedRev) {
              fail(makeError('检测到另一个标签页刚刚更新了账本，已阻止覆盖。请刷新后再操作。', 409, 'WRITE_CONFLICT'));
              return;
            }
            try {
              metaStore.put(Boolean(snapshot.meta.seeded), 'seeded');
              if (snapshot.meta.profile) metaStore.put(snapshot.meta.profile, 'profile');
              metaStore.put(nextRev, 'rev');
              if (snapshot.meta.lastBackupAt !== undefined) {
                metaStore.put(snapshot.meta.lastBackupAt, 'lastBackupAt');
              }

              const itemStore = tx.objectStore(STORE_ITEMS);
              const ruleStore = tx.objectStore(STORE_RULES);
              const mediaStore = tx.objectStore(STORE_MEDIA);
              const taskStore = tx.objectStore(STORE_TASKS);
              const noteStore = tx.objectStore(STORE_NOTES);

              const hasIncremental = Boolean(
                upsertItems || deleteItemIds || upsertTasks || deleteTaskIds || upsertNotes || deleteNoteIds || upsertMedia || deleteMediaNames
              );
              if (fullReplace || !hasIncremental) {
                itemStore.clear();
                (snapshot.items || []).forEach((it, idx) => itemStore.put({ ...it, _seq: it._seq || idx + 1 }));
                ruleStore.clear();
                (snapshot.rules || []).forEach((r) => ruleStore.put(r));
                taskStore.clear();
                (snapshot.dailyTasks || []).forEach((t, idx) => taskStore.put({ ...t, _seq: t._seq || idx + 1 }));
                noteStore.clear();
                (snapshot.notes || []).forEach((n, idx) => noteStore.put({ ...n, _seq: n._seq || idx + 1 }));
                mediaStore.clear();
                Object.values(snapshot.media || {}).forEach((m) => mediaStore.put(m));
              } else {
                if (Array.isArray(upsertItems)) for (const it of upsertItems) itemStore.put(it);
                if (Array.isArray(deleteItemIds)) for (const id of deleteItemIds) itemStore.delete(id);
                if (Array.isArray(upsertTasks)) for (const t of upsertTasks) taskStore.put(t);
                if (Array.isArray(deleteTaskIds)) for (const id of deleteTaskIds) taskStore.delete(id);
                if (Array.isArray(upsertNotes)) for (const n of upsertNotes) noteStore.put(n);
                if (Array.isArray(deleteNoteIds)) for (const id of deleteNoteIds) noteStore.delete(id);
                if (Array.isArray(upsertMedia)) for (const m of upsertMedia) mediaStore.put(m);
                if (Array.isArray(deleteMediaNames)) for (const name of deleteMediaNames) mediaStore.delete(name);
              }
            } catch (innerErr) {
              fail(innerErr);
            }
          };
          checkRevReq.onerror = () => fail(checkRevReq.error || new Error('IndexedDB rev check failed'));

          tx.oncomplete = () => { if (!rejected) resolve(); };
          tx.onerror = (ev) => fail(ev?.target?.error || tx.error || new Error('IndexedDB write failed'));
          tx.onabort = (ev) => fail(ev?.target?.error || tx.error || new Error('IndexedDB write aborted'));
        });
      } catch (err) {
        throw wrapStorageError(err, '保存记录');
      }
    }

    return { readAll, commit, isIndexedDb: hasIdb };
  }

  // --------------------------------------------------------------------------
  // Core Store Engine (Serialized Mutation Queue + Full Desktop Parity)
  // --------------------------------------------------------------------------
  function createLocalStore(options = {}) {
    const clock = typeof options.clock === 'function' ? options.clock : () => new Date();
    const persistence = options.persistence || createPersistence();
    let mutationChain = Promise.resolve();

    function enqueueMutation(fn) {
      const next = mutationChain.then(fn, fn);
      mutationChain = next.catch(() => {});
      return next;
    }

    async function commitSafe(snap, opts) {
      try {
        await persistence.commit(snap, opts);
      } catch (err) {
        throw wrapStorageError(err, '保存记录');
      }
    }

    function nextSeq(items) {
      let max = 0;
      for (const it of items) {
        if (typeof it._seq === 'number' && it._seq > max) max = it._seq;
      }
      return max + 1;
    }

    async function ensureSeededInternal() {
      const data = await persistence.readAll();
      if (!Array.isArray(data.dailyTasks)) data.dailyTasks = [];
      if (!Array.isArray(data.notes)) data.notes = [];
      if (data.meta && data.meta.seeded && data.meta.profile) return data;

      const expectedRev = Number(data.meta?.rev || 0);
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

      const makeBaseItem = (seq, category, title, originDate, originQuote, mediaRef) => {
        const parsed = parseOriginDateAndElapsed(originDate, today);
        return {
          _seq: seq,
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
        1,
        'kinship',
        '「妈，下次回家教我做那道红烧带鱼」',
        '2019-12-25',
        '那年冬天电话里随口答应了一句“下次回家一定学”，一晃已经拖了好几年。',
        fishAsset.refUrl
      );
      samplePending.emotionTag = 'waiting_perfect_time';

      const sampleInProgress = makeBaseItem(
        2,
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
        3,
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
          rev: expectedRev,
          profile: { ...DEFAULT_QUOTA_PROFILE, updatedAt: stamp },
          lastBackupAt: null,
        },
        items: [samplePending, sampleInProgress, sampleCompleted],
        rules: [],
        dailyTasks: [],
        notes: [],
        media,
      };
      await commitSafe(seededSnapshot, { expectedRev, fullReplace: true });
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

    function stripInternalFields(item) {
      const copy = { ...item };
      delete copy._seq;
      return copy;
    }

    function buildStateResponse(snapshot) {
      const today = formatLocalYmd(clock());
      const mediaMap = snapshot.media || {};
      const items = (snapshot.items || []).map((raw) => {
        const clean = stripInternalFields(raw);
        const parsed = parseOriginDateAndElapsed(clean.originDate, today);
        return {
          ...clean,
          originMediaUrl: resolveMediaUrl(clean.originMediaUrl, mediaMap),
          presentMediaUrl: resolveMediaUrl(clean.presentMediaUrl, mediaMap),
          milestones: Array.isArray(clean.milestones)
            ? clean.milestones.map((m) => ({ ...m, mediaUrl: resolveMediaUrl(m.mediaUrl, mediaMap) }))
            : [],
          elapsedDays: parsed.elapsedDays,
          isApproximateElapsed: parsed.isApproximateElapsed,
        };
      });
      const occupied = items.filter((i) => i.status === 'slotted').length;
      const profile = snapshot.meta.profile || { ...DEFAULT_QUOTA_PROFILE, updatedAt: clock().toISOString() };
      const dailyTasks = (snapshot.dailyTasks || []).map((t) => {
        const clean = stripInternalFields(t);
        return {
          ...clean,
          scheduledDate: clean.scheduledDate ?? null,
          isPriority: Boolean(clean.isPriority),
          completedAt: clean.completedAt ?? null,
          completedDate: clean.completedDate ?? null,
          focusMinutes: Number.isInteger(clean.focusMinutes) && clean.focusMinutes >= 0 ? clean.focusMinutes : 0,
          sourceItemId: clean.sourceItemId ?? null,
          sourceNoteId: clean.sourceNoteId ?? null,
        };
      });
      const notes = (snapshot.notes || []).map((n) => {
        const clean = stripInternalFields(n);
        return {
          ...clean,
          content: typeof clean.content === 'string' ? clean.content : '',
          tags: Array.isArray(clean.tags) ? clean.tags : [],
          mediaUrl: resolveMediaUrl(clean.mediaUrl, mediaMap),
          pinned: Boolean(clean.pinned),
        };
      });
      return {
        serverToday: today,
        profile,
        computation: computeQuota(profile, occupied),
        items,
        rules: snapshot.rules || [],
        dailyTasks,
        notes,
      };
    }

    function computeUnusedMediaNames(snapshot) {
      const used = new Set();
      const collect = (ref) => {
        if (typeof ref === 'string' && ref.startsWith(MEDIA_PREFIX)) used.add(ref.slice(MEDIA_PREFIX.length));
      };
      for (const it of snapshot.items || []) {
        collect(it.originMediaUrl);
        collect(it.presentMediaUrl);
        for (const m of it.milestones || []) collect(m.mediaUrl);
      }
      for (const n of snapshot.notes || []) {
        collect(n.mediaUrl);
      }
      const removed = [];
      for (const name of Object.keys(snapshot.media || {})) {
        if (!used.has(name)) {
          removed.push(name);
          delete snapshot.media[name];
        }
      }
      return removed;
    }

    async function getState() {
      const snap = await enqueueMutation(() => ensureSeededInternal());
      return buildStateResponse(snap);
    }

    async function createItem(input) {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
        const now = clock();
        const today = formatLocalYmd(now);
        const stamp = now.toISOString();
        const category = VALID_CATEGORIES.includes(input.category) ? input.category : 'self';
        const title = String(input.title || '').trim();
        if (!title) throw makeError('请填写标题。');
        const originQuote = String(input.originQuote || '').trim() || title;
        const parsed = parseOriginDateAndElapsed(String(input.originDate || '').trim(), today);
        const emotionTag = input.emotionTag && VALID_EMOTIONS.includes(input.emotionTag) ? input.emotionTag : null;

        const upsertMedia = [];
        let originMediaUrl = null;
        if (input.originMediaDataUrl) {
          const asset = await decodeDataUrlToAsset(input.originMediaDataUrl);
          snap.media[asset.filename] = asset;
          upsertMedia.push(asset);
          originMediaUrl = asset.refUrl;
        }

        const item = {
          _seq: nextSeq(snap.items),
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
        };
        snap.items.push(item);
        assertLedgerBudgets(snap);

        await commitSafe(snap, {
          expectedRev,
          upsertItems: [item],
          upsertMedia,
        });
        return buildStateResponse(snap);
      });
    }

    async function updateDraft(id, input) {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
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
        const upsertMedia = [];
        if (input.originMediaDataUrl !== undefined) {
          if (input.originMediaDataUrl === null) {
            item.originMediaUrl = null;
          } else {
            const asset = await decodeDataUrlToAsset(input.originMediaDataUrl);
            snap.media[asset.filename] = asset;
            upsertMedia.push(asset);
            item.originMediaUrl = asset.refUrl;
          }
        }
        item.isSample = false;
        item.updatedAt = now.toISOString();
        const deleteMediaNames = computeUnusedMediaNames(snap);
        assertLedgerBudgets(snap);

        await commitSafe(snap, {
          expectedRev,
          upsertItems: [item],
          upsertMedia,
          deleteMediaNames,
        });
        return buildStateResponse(snap);
      });
    }

    async function spark(id, input) {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
        const item = snap.items.find((it) => it.id === id);
        if (!item) throw makeError('没有这条记录。', 404, 'NOT_FOUND');
        if (item.status === 'released') throw makeError('已经放下的记录不能再打卡。', 409, 'ITEM_RELEASED');
        if (input.intent !== undefined && input.intent !== 'plan' && input.intent !== 'complete') {
          throw makeError('无效的操作类型。', 422, 'INVALID_INPUT');
        }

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

        const upsertMedia = [];
        if (input.intent === 'plan') {
          if (item.presentNote || item.presentMediaUrl || (Array.isArray(item.milestones) && item.milestones.length > 0)) {
            throw makeError('这件事已经打卡做完了，不能再用旧计划覆盖。', 409, 'ALREADY_COMPLETED');
          }
          if (Object.prototype.hasOwnProperty.call(input, 'reviewDueDate') && input.reviewDueDate !== undefined) {
            if (item.sealHash && input.reviewDueDate !== item.reviewDueDate) {
              throw makeError('已锁定字据不能修改计划日期。', 409, 'IMMUTABLE');
            }
            if (input.reviewDueDate === null || input.reviewDueDate === '') {
              if (item.status === 'slotted') {
                throw makeError('已占名额的计划必须保留完整的复盘日期，不能清空。', 422, 'INVALID_DATE');
              }
              item.reviewDueDate = null;
            } else {
              item.reviewDueDate = validateFullDate(String(input.reviewDueDate));
            }
          }
          if (item.status === 'drifting') item.status = 'sparked';
          item.isSample = false;
          item.updatedAt = now.toISOString();
          assertLedgerBudgets(snap);
          await commitSafe(snap, { expectedRev, upsertItems: [item] });
          return buildStateResponse(snap);
        }

        if (input.presentNote !== undefined) {
          if (input.presentNote === null) {
            item.presentNote = null;
          } else {
            item.presentNote = String(input.presentNote).trim() || null;
          }
        }

        if (input.presentDate !== undefined && input.presentDate !== null) {
          const nextDate = validateFullDate(String(input.presentDate), today);
          if (item.presentDate && item.presentDate !== nextDate) {
            throw makeError(`完成日期已固定为 ${item.presentDate}，不可改写。`, 409, 'PRESENT_DATE_LOCKED');
          }
          parseOriginDateAndElapsed(item.originDate, nextDate);
          item.presentDate = nextDate;
        }

        if (input.presentMediaDataUrl !== undefined) {
          if (input.presentMediaDataUrl === null) {
            item.presentMediaUrl = null;
          } else {
            const asset = await decodeDataUrlToAsset(input.presentMediaDataUrl);
            snap.media[asset.filename] = asset;
            upsertMedia.push(asset);
            item.presentMediaUrl = asset.refUrl;
          }
        }

        if (input.intent === 'complete' && !item.presentNote && !item.presentMediaUrl) {
          throw makeError('请写一句做完后的真实感受，或者上传一张照片。', 422, 'INVALID_INPUT');
        }

        if ((item.presentNote || item.presentMediaUrl || input.intent === 'complete') && !item.presentDate) {
          parseOriginDateAndElapsed(item.originDate, today);
          item.presentDate = today;
        }

        if (item.status === 'drifting') item.status = 'sparked';
        item.isSample = false;
        item.updatedAt = now.toISOString();
        const deleteMediaNames = computeUnusedMediaNames(snap);
        assertLedgerBudgets(snap);

        await commitSafe(snap, {
          expectedRev,
          upsertItems: [item],
          upsertMedia,
          deleteMediaNames,
        });
        return buildStateResponse(snap);
      });
    }

    async function addMilestone(id, input) {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
        const item = snap.items.find((it) => it.id === id);
        if (!item) throw makeError('没有这条记录。', 404, 'NOT_FOUND');
        if (item.status === 'released') throw makeError('已放下的记录不能继续补记。', 409, 'ITEM_RELEASED');

        const now = clock();
        const today = formatLocalYmd(now);
        const dateStr = validateFullDate(String(input.date || today).trim(), today);
        parseOriginDateAndElapsed(item.originDate, dateStr);
        const note = String(input.note || '').trim();
        if (!note) throw makeError('请填写后续进展或感受。');

        const upsertMedia = [];
        let mediaUrl = null;
        if (input.mediaDataUrl) {
          const asset = await decodeDataUrlToAsset(input.mediaDataUrl);
          snap.media[asset.filename] = asset;
          upsertMedia.push(asset);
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
        assertLedgerBudgets(snap);

        await commitSafe(snap, {
          expectedRev,
          upsertItems: [item],
          upsertMedia,
        });
        return buildStateResponse(snap);
      });
    }

    async function release(id, input) {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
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
        assertLedgerBudgets(snap);

        await commitSafe(snap, { expectedRev, upsertItems: [item] });
        return buildStateResponse(snap);
      });
    }

    async function deleteItem(id) {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
        const idx = snap.items.findIndex((it) => it.id === id);
        if (idx < 0) throw makeError('没有这条记录。', 404, 'NOT_FOUND');
        if (snap.items[idx].sealHash && !snap.items[idx].isSample) {
          throw makeError('已锁定的字据不能删除。', 409, 'IMMUTABLE');
        }
        snap.items.splice(idx, 1);
        const deleteMediaNames = computeUnusedMediaNames(snap);

        await commitSafe(snap, {
          expectedRev,
          deleteItemIds: [id],
          deleteMediaNames,
        });
        return buildStateResponse(snap);
      });
    }

    async function deleteSamples() {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
        snap.items = snap.items.filter((it) => !it.isSample);
        snap.rules = (snap.rules || []).filter((r) => !r.isSample);
        computeUnusedMediaNames(snap);

        await commitSafe(snap, { expectedRev, fullReplace: true });
        return buildStateResponse(snap);
      });
    }

    // Strict backup validation (shared by previewBackupImport & importBackup)
    async function validateBackupBundle(bundle) {
      if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
        throw makeError('备份文件格式无效，请选择「改天 · 清账本」导出的 .json 文件。', 422, 'INVALID_BACKUP');
      }
      if (bundle.schemaVersion !== 1 || !isNonEmptyString(bundle.bundleHash)) {
        throw makeError('备份缺少完整指纹或版本不兼容，已拒绝恢复以防数据损坏。', 422, 'INVALID_BACKUP');
      }
      const { bundleHash, ...payload } = bundle;
      const expectedHash = await sha256Hex(canonicalJson(payload));
      if (expectedHash !== bundleHash) {
        throw makeError('备份整体指纹校验未通过，文件可能已损坏或被改写。', 422, 'INVALID_BACKUP');
      }
      if (
        !bundle.profile ||
        typeof bundle.profile !== 'object' ||
        Array.isArray(bundle.profile) ||
        !isIsoTimestamp(bundle.profile.updatedAt) ||
        !isIsoTimestamp(bundle.exportedAt) ||
        !Array.isArray(bundle.items) ||
        !Array.isArray(bundle.rules) ||
        !bundle.mediaBlobs ||
        typeof bundle.mediaBlobs !== 'object' ||
        Array.isArray(bundle.mediaBlobs)
      ) {
        throw makeError('备份结构不完整，请确认文件未被截断。', 422, 'INVALID_BACKUP');
      }
      // Strict profile numeric bounds (matches src/engine.ts computeQuota)
      const prof = bundle.profile;
      const validProfile =
        typeof prof.horizonYears === 'number' && Number.isFinite(prof.horizonYears) && prof.horizonYears > 0 && prof.horizonYears <= 80 &&
        typeof prof.sleepAndSurvivalHoursPerDay === 'number' && Number.isFinite(prof.sleepAndSurvivalHoursPerDay) && prof.sleepAndSurvivalHoursPerDay >= 0 && prof.sleepAndSurvivalHoursPerDay <= 24 &&
        typeof prof.obligationHoursPerDay === 'number' && Number.isFinite(prof.obligationHoursPerDay) && prof.obligationHoursPerDay >= 0 && prof.obligationHoursPerDay <= 24 &&
        typeof prof.fragmentationTaxPercent === 'number' && Number.isFinite(prof.fragmentationTaxPercent) && prof.fragmentationTaxPercent >= 0 && prof.fragmentationTaxPercent <= 100 &&
        typeof prof.blockHours === 'number' && Number.isFinite(prof.blockHours) && prof.blockHours > 0 && prof.blockHours <= 24 &&
        typeof prof.blocksPerOpus === 'number' && Number.isFinite(prof.blocksPerOpus) && prof.blocksPerOpus > 0;
      if (!validProfile) {
        throw makeError('备份中的时间配置数值无效。', 422, 'INVALID_BACKUP');
      }

      const today = formatLocalYmd(clock());
      const seenIds = new Set();
      for (const r of bundle.rules) {
        if (
          !r ||
          typeof r !== 'object' ||
          typeof r.isSample !== 'boolean' ||
          !isIsoTimestamp(r.createdAt) ||
          !isNonEmptyString(r.excusePattern) ||
          !isNonEmptyString(r.redFlagSignal) ||
          !isNonEmptyString(r.hardInterceptor) ||
          typeof r.id !== 'string' ||
          !ID_RE.test(r.id) ||
          seenIds.has(r.id)
        ) {
          throw makeError('备份中包含格式错误的规则条目。', 422, 'INVALID_BACKUP');
        }
        seenIds.add(r.id);
      }

      const nextItems = [];
      for (let idx = 0; idx < bundle.items.length; idx++) {
        const raw = bundle.items[idx];
        if (
          !raw ||
          typeof raw !== 'object' ||
          typeof raw.isSample !== 'boolean' ||
          !VALID_CATEGORIES.includes(raw.category) ||
          !VALID_STATUSES.includes(raw.status) ||
          !isNonEmptyString(raw.title) ||
          !isNonEmptyString(raw.originQuote) ||
          !isIsoTimestamp(raw.createdAt) ||
          !isIsoTimestamp(raw.updatedAt) ||
          !Array.isArray(raw.verdicts) ||
          typeof raw.id !== 'string' ||
          !ID_RE.test(raw.id) ||
          seenIds.has(raw.id)
        ) {
          throw makeError('备份中存在无效或编号重复的记录条目。', 422, 'INVALID_BACKUP');
        }
        seenIds.add(raw.id);

        if (typeof raw.originDate !== 'string') {
          throw makeError(`记录「${raw.title}」的起始日期类型无效（必须为字符串）。`, 422, 'INVALID_BACKUP');
        }
        const parsedOrigin = parseOriginDateAndElapsed(raw.originDate, today);
        if (typeof raw.originDatePrecision !== 'string' || raw.originDatePrecision !== parsedOrigin.precision) {
          throw makeError(`记录「${raw.title}」的日期精度与日期不匹配。`, 422, 'INVALID_BACKUP');
        }
        if (raw.presentDate !== null && raw.presentDate !== undefined) {
          if (typeof raw.presentDate !== 'string') {
            throw makeError(`记录「${raw.title}」的完成日期类型无效。`, 422, 'INVALID_BACKUP');
          }
          validateFullDate(raw.presentDate, today);
          parseOriginDateAndElapsed(raw.originDate, raw.presentDate);
        }
        const milestones = raw.milestones === undefined ? [] : raw.milestones;
        if (!Array.isArray(milestones)) {
          throw makeError('备份中的后续记录格式无效。', 422, 'INVALID_BACKUP');
        }
        for (const m of milestones) {
          if (
            !m ||
            typeof m !== 'object' ||
            typeof m.date !== 'string' ||
            !isNonEmptyString(m.note) ||
            !isIsoTimestamp(m.createdAt) ||
            typeof m.id !== 'string' ||
            !ID_RE.test(m.id) ||
            seenIds.has(m.id)
          ) {
            throw makeError('备份中的后续进展记录无效或编号重复。', 422, 'INVALID_BACKUP');
          }
          seenIds.add(m.id);
          validateFullDate(m.date, today);
          parseOriginDateAndElapsed(raw.originDate, m.date);
        }

        if (raw.status === 'released' && (!isIsoTimestamp(raw.releasedAt) || !isNonEmptyString(raw.releaseNote))) {
          throw makeError(`记录「${raw.title}」的放下信息不完整。`, 422, 'INVALID_BACKUP');
        }
        if (raw.status !== 'released' && (raw.releasedAt != null || raw.releaseNote != null)) {
          throw makeError(`记录「${raw.title}」的放下状态不一致。`, 422, 'INVALID_BACKUP');
        }
        // Strict field type parity with desktop src/db.ts validateStoredItem
        if (raw.emotionTag != null && (typeof raw.emotionTag !== 'string' || !VALID_EMOTIONS.includes(raw.emotionTag))) {
          throw makeError(`记录「${raw.title}」的情绪标签无效。`, 422, 'INVALID_BACKUP');
        }
        if (raw.confidencePercent != null && (!Number.isInteger(raw.confidencePercent) || raw.confidencePercent < 0 || raw.confidencePercent > 100)) {
          throw makeError(`记录「${raw.title}」的把握度数值无效。`, 422, 'INVALID_BACKUP');
        }
        if (raw.killCriteria != null && !isNonEmptyString(raw.killCriteria)) {
          throw makeError(`记录「${raw.title}」的止损条件格式无效。`, 422, 'INVALID_BACKUP');
        }
        const optionalTextFields = [
          raw.firstStepAction, raw.presentNote, raw.releaseNote,
          raw.killList, raw.fearTruth, raw.falsifiableMilestone, raw.reviewDueDate,
        ];
        if (!optionalTextFields.every((v) => v === null || v === undefined || isNonEmptyString(v))) {
          throw makeError(`记录「${raw.title}」包含非字符串或空文本字段。`, 422, 'INVALID_BACKUP');
        }
        if (raw.reviewDueDate != null) validateFullDate(raw.reviewDueDate);
        if (raw.status === 'sparked' && !isNonEmptyString(raw.firstStepAction)) {
          throw makeError(`记录「${raw.title}」缺少行动计划或第一步。`, 422, 'INVALID_BACKUP');
        }
        if (raw.status !== 'slotted' && raw.slotIndex != null) {
          throw makeError(`记录「${raw.title}」的名额编号状态不一致。`, 422, 'INVALID_BACKUP');
        }
        if (raw.status === 'slotted') {
          if (typeof raw.slotIndex !== 'number' || !Number.isSafeInteger(raw.slotIndex) || raw.slotIndex < 1) {
            throw makeError(`记录「${raw.title}」的名额编号无效。`, 422, 'INVALID_BACKUP');
          }
        }
        if (raw.status === 'slotted' || raw.sealHash != null) {
          if (![raw.firstStepAction, raw.killList, raw.fearTruth, raw.falsifiableMilestone, raw.reviewDueDate].every(isNonEmptyString)) {
            throw makeError(`已占名额或已封印记录「${raw.title}」缺少完整的复盘日期或关键字段。`, 422, 'INVALID_BACKUP');
          }
        }
        if (raw.sealHash != null) {
          if (!['slotted', 'released'].includes(raw.status) || typeof raw.sealHash !== 'string' || !isIsoTimestamp(raw.sealedAt)) {
            throw makeError(`记录「${raw.title}」的封印状态或字段无效。`, 422, 'INVALID_BACKUP');
          }
          const sealObj = {
            id: raw.id,
            title: raw.title,
            originDate: raw.originDate,
            originQuote: raw.originQuote,
            firstStepAction: raw.firstStepAction ?? null,
            killList: raw.killList ?? null,
            fearTruth: raw.fearTruth ?? null,
            falsifiableMilestone: raw.falsifiableMilestone ?? null,
            reviewDueDate: raw.reviewDueDate ?? null,
            sealedAt: raw.sealedAt,
            ...(raw.confidencePercent != null ? { confidencePercent: raw.confidencePercent } : {}),
            ...(raw.killCriteria != null ? { killCriteria: raw.killCriteria } : {}),
          };
          const expectedSeal = await sha256Hex(canonicalJson(sealObj));
          if (raw.sealHash !== expectedSeal) {
            throw makeError(`记录「${raw.title}」的封印内容与 SHA-256 指纹不一致，已拒绝恢复。`, 422, 'INVALID_BACKUP');
          }
        }
        if (raw.sealHash == null && (raw.sealedAt != null || raw.verdicts.length > 0)) {
          throw makeError(`记录「${raw.title}」的裁决链状态不一致。`, 422, 'INVALID_BACKUP');
        }
        if (raw.status === 'drifting' && milestones.length > 0) {
          throw makeError(`记录「${raw.title}」未开始前不应包含后续里程碑。`, 422, 'INVALID_BACKUP');
        }
        let prevVerdictHash = raw.sealHash;
        for (const v of raw.verdicts) {
          if (
            !v ||
            typeof v !== 'object' ||
            typeof v.id !== 'string' ||
            !ID_RE.test(v.id) ||
            seenIds.has(v.id) ||
            v.itemId !== raw.id ||
            !isIsoTimestamp(v.createdAt) ||
            !['fulfilled', 'pivoted', 'honest_miss'].includes(v.outcome) ||
            !isNonEmptyString(v.reflection) ||
            typeof v.prevHash !== 'string' ||
            typeof v.entryHash !== 'string' ||
            v.prevHash !== prevVerdictHash
          ) {
            throw makeError(`记录「${raw.title}」包含格式错误或断裂的复盘裁决。`, 422, 'INVALID_BACKUP');
          }
          const expectedEntryHash = await sha256Hex(
            canonicalJson({
              itemId: v.itemId,
              createdAt: v.createdAt,
              outcome: v.outcome,
              reflection: v.reflection,
              prevHash: v.prevHash,
            })
          );
          if (v.entryHash !== expectedEntryHash) {
            throw makeError(`记录「${raw.title}」的复盘裁决指纹校验未通过，已拒绝恢复。`, 422, 'INVALID_BACKUP');
          }
          seenIds.add(v.id);
          prevVerdictHash = v.entryHash;
        }

        nextItems.push({
          _seq: idx + 1,
          ...raw,
          originDate: raw.originDate,
          originDatePrecision: parsedOrigin.precision,
          presentDate: raw.presentDate ?? null,
          emotionTag: raw.emotionTag ?? null,
          confidencePercent: raw.confidencePercent ?? null,
          killCriteria: raw.killCriteria ?? null,
          milestones,
        });
      }

      const slottedIndices = nextItems.filter((i) => i.status === 'slotted').map((i) => i.slotIndex);
      const importQuota = computeQuota(bundle.profile, slottedIndices.length);
      if (
        slottedIndices.length > importQuota.totalOpusSlots ||
        slottedIndices.some((s) => !Number.isSafeInteger(s) || s < 1 || s > importQuota.totalOpusSlots) ||
        new Set(slottedIndices).size !== slottedIndices.length
      ) {
        throw makeError('备份中的席位编号重复或超出余生额度上限，已拒绝恢复。', 409, 'SLOT_CONFLICT');
      }

      if (bundle.dailyTasks !== undefined && !Array.isArray(bundle.dailyTasks)) {
        throw makeError('备份中的今日任务字段格式错误。', 422, 'INVALID_BACKUP');
      }
      if (bundle.notes !== undefined && !Array.isArray(bundle.notes)) {
        throw makeError('备份中的闪念字段格式错误。', 422, 'INVALID_BACKUP');
      }

      const nextTasks = [];
      for (let idx = 0; idx < (bundle.dailyTasks || []).length; idx++) {
        const t = bundle.dailyTasks[idx];
        if (
          !t ||
          typeof t !== 'object' ||
          typeof t.id !== 'string' ||
          !ID_RE.test(t.id) ||
          seenIds.has(t.id) ||
          !isNonEmptyString(t.title) ||
          t.title.trim().length > 200 ||
          typeof t.isPriority !== 'boolean' ||
          !Number.isInteger(t.focusMinutes ?? 0) ||
          (t.focusMinutes ?? 0) < 0 ||
          !isIsoTimestamp(t.createdAt) ||
          !isIsoTimestamp(t.updatedAt) ||
          (t.sourceItemId != null && !isNonEmptyString(t.sourceItemId)) ||
          (t.sourceNoteId != null && !isNonEmptyString(t.sourceNoteId))
        ) {
          throw makeError('备份中的今日任务格式无效。', 422, 'INVALID_BACKUP');
        }
        if (t.scheduledDate != null) validateFullDate(t.scheduledDate);
        if (t.completedAt != null || t.completedDate != null) {
          if (!isIsoTimestamp(t.completedAt) || typeof t.completedDate !== 'string') {
            throw makeError('备份中的今日任务完成时间无效。', 422, 'INVALID_BACKUP');
          }
          validateFullDate(t.completedDate, today);
        }
        seenIds.add(t.id);
        nextTasks.push({
          _seq: idx + 1,
          id: t.id,
          title: t.title.trim(),
          scheduledDate: t.scheduledDate ?? null,
          isPriority: Boolean(t.isPriority),
          completedAt: t.completedAt ?? null,
          completedDate: t.completedDate ?? null,
          focusMinutes: t.focusMinutes ?? 0,
          sourceItemId: t.sourceItemId ?? null,
          sourceNoteId: t.sourceNoteId ?? null,
          createdAt: t.createdAt,
          updatedAt: t.updatedAt,
        });
      }

      const nextNotes = [];
      for (let idx = 0; idx < (bundle.notes || []).length; idx++) {
        const n = bundle.notes[idx];
        if (
          !n ||
          typeof n !== 'object' ||
          typeof n.id !== 'string' ||
          !ID_RE.test(n.id) ||
          seenIds.has(n.id) ||
          typeof n.content !== 'string' ||
          n.content.length > 5000 ||
          (!isNonEmptyString(n.content) && n.mediaUrl == null) ||
          !Array.isArray(n.tags) ||
          !n.tags.every(isNonEmptyString) ||
          typeof n.pinned !== 'boolean' ||
          !isIsoTimestamp(n.createdAt) ||
          !isIsoTimestamp(n.updatedAt)
        ) {
          throw makeError('备份中的闪念记录格式无效。', 422, 'INVALID_BACKUP');
        }
        validateFullDate(n.date, today);
        seenIds.add(n.id);
        nextNotes.push({
          _seq: idx + 1,
          id: n.id,
          content: n.content,
          tags: [...n.tags],
          mediaUrl: n.mediaUrl ?? null,
          pinned: Boolean(n.pinned),
          date: n.date,
          createdAt: n.createdAt,
          updatedAt: n.updatedAt,
        });
      }

      const referencedFiles = collectReferencedMediaFilenames(nextItems, nextNotes);
      const blobKeys = Object.keys(bundle.mediaBlobs);
      if (referencedFiles.size !== blobKeys.length) {
        throw makeError('备份中的照片清单与记录引用数量不一致，可能缺图或损坏。', 422, 'INVALID_BACKUP');
      }

      const nextMedia = {};
      let totalMediaBytes = 0;
      for (const filename of referencedFiles) {
        const blob = bundle.mediaBlobs[filename];
        const ext = filename.split('.')[1];
        if (!blob || typeof blob !== 'object' || !isNonEmptyString(blob.base64) || blob.mimeType !== MEDIA_MIME_BY_EXT[ext]) {
          throw makeError(`备份缺少或损坏了照片文件：${filename}`, 422, 'INVALID_BACKUP');
        }
        const asset = await decodeDataUrlToAsset(`data:${blob.mimeType};base64,${blob.base64}`);
        if (asset.filename !== filename) {
          throw makeError('备份中的照片内容与 SHA-256 指纹不匹配，已拒绝恢复。', 422, 'INVALID_BACKUP');
        }
        totalMediaBytes += asset.byteLength;
        nextMedia[filename] = asset;
      }

      if (totalMediaBytes > MAX_TOTAL_MEDIA_BYTES) {
        throw makeError('备份中的照片总容量超出 96 MB 上限。', 413, 'MEDIA_QUOTA_EXCEEDED');
      }
      const textBytes = budgetJsonBytes(bundle.profile, nextItems, bundle.rules, nextTasks, nextNotes);
      if (textBytes > MAX_LEDGER_JSON_BYTES) {
        throw makeError('备份中的文本总容量超出 16 MB 上限。', 413, 'LEDGER_QUOTA_EXCEEDED');
      }

      return { nextItems, nextTasks, nextNotes, nextMedia, totalMediaBytes, profile: bundle.profile, rules: bundle.rules };
    }

    function analyzeBackupDiff(existingItems, incomingItems) {
      const currentById = new Map(existingItems.map((it) => [it.id, it]));
      const incomingById = new Map(incomingItems.map((it) => [it.id, it]));

      let addedCount = 0;
      let updatedCount = 0;
      for (const it of incomingItems) {
        if (currentById.has(it.id)) updatedCount++;
        else addedCount++;
      }

      let removedCount = 0;
      let removedPersonalCount = 0;
      const blockedItems = [];
      const regressedItems = [];

      const stripReleasedMutable = (it) => {
        const clean = stripInternalFields(it);
        return { ...clean, verdicts: undefined, updatedAt: undefined };
      };

      for (const existing of existingItems) {
        const replacement = incomingById.get(existing.id);
        if (!replacement) {
          removedCount++;
          if (!existing.isSample) removedPersonalCount++;
        }
        if (existing.isSample) continue;

        if (replacement && replacement.isSample) {
          blockedItems.push({ id: existing.id, title: existing.title, reason: '备份试图将个人记录降级为示范' });
          continue;
        }

        const existingMilestones = Array.isArray(existing.milestones) ? existing.milestones : [];
        const existingVerdicts = Array.isArray(existing.verdicts) ? existing.verdicts : [];
        const hasProtectedMemory = Boolean(
          existing.sealHash ||
          existing.presentDate !== null ||
          existing.presentNote ||
          existing.presentMediaUrl ||
          existing.status === 'released' ||
          existingMilestones.length > 0
        );

        if (hasProtectedMemory) {
          let blockReason = null;
          if (!replacement) blockReason = '备份中缺少这条已完成/已放下的个人回忆';
          else if (existing.presentDate !== null && replacement.presentDate !== existing.presentDate) blockReason = '会回退或改写已完成日期';
          else if (existing.presentNote && replacement.presentNote !== existing.presentNote) blockReason = '会覆盖或抹掉已完成后的真实感受';
          else if (existing.presentMediaUrl && replacement.presentMediaUrl !== existing.presentMediaUrl) blockReason = '会替换或丢失已完成的纪念照片';
          else if ((replacement.milestones || []).length < existingMilestones.length ||
            existingMilestones.some((m, k) => canonicalJson(m) !== canonicalJson((replacement.milestones || [])[k]))) {
            blockReason = '会丢失已记录的后续回忆';
          } else if (existing.sealHash && replacement.sealHash !== existing.sealHash) {
            blockReason = '会破坏已锁定字据的封印';
          } else if (existing.status === 'released' && canonicalJson(stripReleasedMutable(replacement)) !== canonicalJson(stripReleasedMutable(existing))) {
            blockReason = '会撤销或篡改已放下的记录';
          } else if ((replacement.verdicts || []).length < existingVerdicts.length ||
            existingVerdicts.some((v, idx) => (replacement.verdicts || [])[idx]?.entryHash !== v.entryHash)) {
            blockReason = '会破坏已留存的复盘记录';
          }
          if (blockReason) {
            blockedItems.push({ id: existing.id, title: existing.title, reason: blockReason });
          }
          continue;
        }

        // Uncompleted personal record: warn explicitly if same-ID backup would drop photos, plans, or planned dates
        if (replacement) {
          const reasons = [];
          if (existing.firstStepAction && !replacement.firstStepAction) reasons.push('退回未定计划状态');
          if (existing.reviewDueDate && replacement.reviewDueDate !== existing.reviewDueDate) reasons.push('丢失或变更计划日期');
          if (existing.originMediaUrl && replacement.originMediaUrl !== existing.originMediaUrl) reasons.push('丢失或替换当年旧照');
          if (reasons.length > 0) {
            regressedItems.push({ id: existing.id, title: existing.title, reason: reasons.join('、') });
          }
        }
      }

      return {
        addedCount,
        updatedCount,
        removedCount,
        removedPersonalCount,
        blockedItems,
        regressedItems,
      };
    }

    async function previewBackupImport(bundle) {
      const validated = await validateBackupBundle(bundle);
      const current = await ensureSeededInternal();
      const diff = analyzeBackupDiff(current.items, validated.nextItems);
      return {
        ok: true,
        expectedRev: Number(current.meta.rev || 0),
        incomingCount: validated.nextItems.length,
        incomingTaskCount: validated.nextTasks.length,
        incomingNoteCount: validated.nextNotes.length,
        addedCount: diff.addedCount,
        updatedCount: diff.updatedCount,
        removedCount: diff.removedCount,
        removedPersonalCount: diff.removedPersonalCount,
        blockedCount: diff.blockedItems.length,
        blockedTitles: diff.blockedItems.slice(0, 3).map((b) => `${b.title}（${b.reason}）`),
        regressedCount: diff.regressedItems.length,
        regressedTitles: diff.regressedItems.slice(0, 3).map((r) => `${r.title}（${r.reason}）`),
        mediaCount: Object.keys(validated.nextMedia).length,
        totalMediaBytes: validated.totalMediaBytes,
      };
    }

    async function exportBackup() {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
        const mediaBlobs = {};
        const mediaMap = snap.media || {};

        const normalizeMediaRef = async (ref) => {
          if (!ref) return null;
          if (ref.startsWith(MEDIA_PREFIX)) {
            const filename = ref.slice(MEDIA_PREFIX.length);
            const asset = mediaMap[filename];
            if (!asset) throw makeError(`导出失败：本地缺失引用的照片 ${filename}。`, 409, 'MEDIA_MISSING');
            mediaBlobs[filename] = { mimeType: asset.mimeType, base64: asset.base64 };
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

        const cleanTasks = (snap.dailyTasks || []).map((t) => ({
          id: t.id,
          title: t.title,
          scheduledDate: t.scheduledDate ?? null,
          isPriority: Boolean(t.isPriority),
          completedAt: t.completedAt ?? null,
          completedDate: t.completedDate ?? null,
          focusMinutes: Number.isInteger(t.focusMinutes) && t.focusMinutes >= 0 ? t.focusMinutes : 0,
          sourceItemId: t.sourceItemId ?? null,
          sourceNoteId: t.sourceNoteId ?? null,
          createdAt: t.createdAt,
          updatedAt: t.updatedAt,
        }));

        const cleanNotes = [];
        for (const n of snap.notes || []) {
          cleanNotes.push({
            id: n.id,
            content: typeof n.content === 'string' ? n.content : '',
            tags: Array.isArray(n.tags) ? n.tags : [],
            mediaUrl: await normalizeMediaRef(n.mediaUrl),
            pinned: Boolean(n.pinned),
            date: n.date,
            createdAt: n.createdAt,
            updatedAt: n.updatedAt,
          });
        }

        const exportedAt = clock().toISOString();
        const payload = {
          schemaVersion: 1,
          exportedAt,
          profile: snap.meta.profile || { ...DEFAULT_QUOTA_PROFILE, updatedAt: exportedAt },
          items: cleanItems,
          rules: Array.isArray(snap.rules) ? snap.rules : [],
          ...(cleanTasks.length > 0 ? { dailyTasks: cleanTasks } : {}),
          ...(cleanNotes.length > 0 ? { notes: cleanNotes } : {}),
          mediaBlobs,
        };
        const bundleHash = await sha256Hex(canonicalJson(payload));

        // Record lastBackupAt in meta cleanly
        snap.meta.lastBackupAt = exportedAt;
        try {
          await commitSafe(snap, { expectedRev, upsertItems: [] });
        } catch { /* non-blocking if rev moved */ }

        return { ...payload, bundleHash };
      });
    }

    async function importBackup(bundle, importOpts = {}) {
      return enqueueMutation(async () => {
        const validated = await validateBackupBundle(bundle);
        const current = await ensureSeededInternal();
        const liveRev = Number(current.meta.rev || 0);
        const expectedRev =
          typeof importOpts.expectedRev === 'number' ? importOpts.expectedRev : liveRev;
        if (expectedRev !== liveRev) {
          throw makeError('预览期间账本发生了新改动，已阻止恢复以免误删新记录。请重新选择备份文件确认影响。', 409, 'WRITE_CONFLICT');
        }
        const diff = analyzeBackupDiff(current.items, validated.nextItems);
        if (diff.blockedItems.length > 0) {
          const sampleMsg = diff.blockedItems.slice(0, 2).map((b) => `「${b.title}」${b.reason}`).join('；');
          throw makeError(`为保护已留存的回忆，已阻止用旧备份覆盖：${sampleMsg}。`, 409, 'SEAL_IMMUTABLE');
        }

        const nextSnap = {
          meta: {
            seeded: true,
            rev: expectedRev,
            profile: validated.profile,
            lastBackupAt: current.meta.lastBackupAt || null,
          },
          items: validated.nextItems,
          rules: validated.rules,
          dailyTasks: validated.nextTasks,
          notes: validated.nextNotes,
          media: validated.nextMedia,
        };
        computeUnusedMediaNames(nextSnap);
        // Pre-validate full state construction BEFORE committing to persistence!
        const nextState = buildStateResponse(nextSnap);
        await commitSafe(nextSnap, { expectedRev, fullReplace: true });
        return nextState;
      });
    }

    async function createTask(input) {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
        const title = String(input?.title || '').trim();
        if (!title) throw makeError('请填写待办内容。', 422, 'INVALID_INPUT');
        if (title.length > 200) throw makeError('待办内容请控制在 200 字以内。', 422, 'INVALID_INPUT');
        const now = clock();
        const today = formatLocalYmd(now);
        const scheduledDate =
          input.scheduledDate === undefined
            ? today
            : input.scheduledDate === null || input.scheduledDate === ''
              ? null
              : validateFullDate(String(input.scheduledDate));
        const isPriority = Boolean(input.isPriority && scheduledDate !== null);
        if (isPriority) {
          const openPriorities = (snap.dailyTasks || []).filter(
            (t) => !t.completedAt && t.isPriority && t.scheduledDate === scheduledDate
          );
          if (openPriorities.length >= MAX_DAILY_PRIORITY) {
            throw makeError('今天最重要的事最多放 3 件，先完成或移出 1 件吧。', 409, 'DAILY_PRIORITY_FULL');
          }
        }
        const stamp = now.toISOString();
        const task = {
          _seq: nextSeq(snap.dailyTasks || []),
          id: randomId(),
          title,
          scheduledDate,
          isPriority,
          completedAt: null,
          completedDate: null,
          focusMinutes: 0,
          sourceItemId: typeof input.sourceItemId === 'string' && input.sourceItemId.trim() ? input.sourceItemId.trim() : null,
          sourceNoteId: typeof input.sourceNoteId === 'string' && input.sourceNoteId.trim() ? input.sourceNoteId.trim() : null,
          createdAt: stamp,
          updatedAt: stamp,
        };
        snap.dailyTasks.push(task);
        assertLedgerBudgets(snap);
        await commitSafe(snap, { expectedRev, upsertTasks: [task] });
        return buildStateResponse(snap);
      });
    }

    async function updateTask(id, input) {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
        const task = (snap.dailyTasks || []).find((t) => t.id === id);
        if (!task) throw makeError('没有这条待办。', 404, 'NOT_FOUND');
        const now = clock();
        const today = formatLocalYmd(now);
        if (input.title !== undefined) {
          const nextTitle = String(input.title || '').trim();
          if (!nextTitle) throw makeError('请填写待办内容。', 422, 'INVALID_INPUT');
          if (nextTitle.length > 200) throw makeError('待办内容请控制在 200 字以内。', 422, 'INVALID_INPUT');
          task.title = nextTitle;
        }
        if (input.scheduledDate !== undefined) {
          task.scheduledDate =
            input.scheduledDate === null || input.scheduledDate === '' ? null : validateFullDate(String(input.scheduledDate));
          if (task.scheduledDate === null) task.isPriority = false;
        }
        if (input.completed !== undefined) {
          if (input.completed) {
            task.completedAt = task.completedAt || now.toISOString();
            task.completedDate = task.completedDate || today;
          } else {
            task.completedAt = null;
            task.completedDate = null;
          }
        }
        if (input.isPriority !== undefined) {
          const nextPrio = Boolean(input.isPriority);
          if (nextPrio && !task.scheduledDate) task.scheduledDate = today;
          if (nextPrio && !task.completedAt) {
            const openPriorities = (snap.dailyTasks || []).filter(
              (t) => t.id !== id && !t.completedAt && t.isPriority && t.scheduledDate === task.scheduledDate
            );
            if (openPriorities.length >= MAX_DAILY_PRIORITY) {
              throw makeError('今天最重要的事最多放 3 件，先完成或移出 1 件吧。', 409, 'DAILY_PRIORITY_FULL');
            }
          }
          task.isPriority = nextPrio;
        }
        if (input.addFocusMinutes !== undefined) {
          const mins = Number(input.addFocusMinutes);
          if (!Number.isInteger(mins) || mins < 1 || mins > 240) {
            throw makeError('专注时长须为 1 到 240 的整数分钟。', 422, 'INVALID_INPUT');
          }
          task.focusMinutes = Math.min(99999, (task.focusMinutes || 0) + mins);
        }
        task.updatedAt = now.toISOString();
        assertLedgerBudgets(snap);
        await commitSafe(snap, { expectedRev, upsertTasks: [task] });
        return buildStateResponse(snap);
      });
    }

    async function deleteTask(id) {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
        const idx = (snap.dailyTasks || []).findIndex((t) => t.id === id);
        if (idx < 0) throw makeError('没有这条待办。', 404, 'NOT_FOUND');
        snap.dailyTasks.splice(idx, 1);
        await commitSafe(snap, { expectedRev, deleteTaskIds: [id] });
        return buildStateResponse(snap);
      });
    }

    async function rolloverTasks(input) {
      return enqueueMutation(async () => {
        if (!input || (input.action !== 'today' && input.action !== 'inbox')) {
          throw makeError('请选择有效的顺延方式。', 422, 'INVALID_INPUT');
        }
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
        const now = clock();
        const today = formatLocalYmd(now);
        const stamp = now.toISOString();
        let todayPrioCount = (snap.dailyTasks || []).filter(
          (t) => !t.completedAt && t.isPriority && t.scheduledDate === today
        ).length;
        const touched = [];
        for (const task of snap.dailyTasks || []) {
          if (task.completedAt || !task.scheduledDate || task.scheduledDate >= today) continue;
          if (input.action === 'today') {
            task.scheduledDate = today;
            if (task.isPriority) {
              if (todayPrioCount < MAX_DAILY_PRIORITY) todayPrioCount++;
              else task.isPriority = false;
            }
          } else {
            task.scheduledDate = null;
            task.isPriority = false;
          }
          task.updatedAt = stamp;
          touched.push(task);
        }
        if (touched.length > 0) {
          assertLedgerBudgets(snap);
          await commitSafe(snap, { expectedRev, upsertTasks: touched });
        }
        return buildStateResponse(snap);
      });
    }

    async function createNote(input) {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
        const content = typeof input?.content === 'string' ? input.content.trim() : '';
        if (content.length > 5000) throw makeError('单条闪念请控制在 5000 字以内。', 422, 'INVALID_INPUT');
        const now = clock();
        const today = formatLocalYmd(now);
        const date = input?.date ? validateFullDate(String(input.date), today) : today;
        const upsertMedia = [];
        let mediaUrl = null;
        if (input?.mediaDataUrl) {
          const asset = await decodeDataUrlToAsset(input.mediaDataUrl);
          snap.media[asset.filename] = asset;
          upsertMedia.push(asset);
          mediaUrl = asset.refUrl;
        }
        if (!content && !mediaUrl) throw makeError('写一句话或附一张图片再存下吧。', 422, 'INVALID_INPUT');
        const stamp = now.toISOString();
        const note = {
          _seq: nextSeq(snap.notes || []),
          id: randomId(),
          content,
          tags: extractNoteTags(content),
          mediaUrl,
          pinned: Boolean(input?.pinned),
          date,
          createdAt: stamp,
          updatedAt: stamp,
        };
        snap.notes.push(note);
        assertLedgerBudgets(snap);
        await commitSafe(snap, { expectedRev, upsertNotes: [note], upsertMedia });
        return buildStateResponse(snap);
      });
    }

    async function updateNote(id, input) {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
        const note = (snap.notes || []).find((n) => n.id === id);
        if (!note) throw makeError('没有这条闪念。', 404, 'NOT_FOUND');
        const upsertMedia = [];
        if (input.content !== undefined) {
          const nextContent = typeof input.content === 'string' ? input.content.trim() : '';
          if (nextContent.length > 5000) throw makeError('单条闪念请控制在 5000 字以内。', 422, 'INVALID_INPUT');
          note.content = nextContent;
          note.tags = extractNoteTags(nextContent);
        }
        if (input.pinned !== undefined) note.pinned = Boolean(input.pinned);
        if (input.mediaDataUrl !== undefined) {
          if (input.mediaDataUrl === null) {
            note.mediaUrl = null;
          } else {
            const asset = await decodeDataUrlToAsset(input.mediaDataUrl);
            snap.media[asset.filename] = asset;
            upsertMedia.push(asset);
            note.mediaUrl = asset.refUrl;
          }
        }
        if (!note.content && !note.mediaUrl) throw makeError('闪念内容和配图不能同时为空。', 422, 'INVALID_INPUT');
        note.updatedAt = clock().toISOString();
        const deleteMediaNames = computeUnusedMediaNames(snap);
        assertLedgerBudgets(snap);
        await commitSafe(snap, { expectedRev, upsertNotes: [note], upsertMedia, deleteMediaNames });
        return buildStateResponse(snap);
      });
    }

    async function deleteNote(id) {
      return enqueueMutation(async () => {
        const snap = await ensureSeededInternal();
        const expectedRev = Number(snap.meta.rev || 0);
        const idx = (snap.notes || []).findIndex((n) => n.id === id);
        if (idx < 0) throw makeError('没有这条闪念。', 404, 'NOT_FOUND');
        snap.notes.splice(idx, 1);
        const deleteMediaNames = computeUnusedMediaNames(snap);
        await commitSafe(snap, { expectedRev, deleteNoteIds: [id], deleteMediaNames });
        return buildStateResponse(snap);
      });
    }

    async function getStorageStats() {
      const snap = await ensureSeededInternal();
      const mediaValues = Object.values(snap.media || {});
      const mediaBytes = mediaValues.reduce(
        (sum, m) => sum + (typeof m.byteLength === 'number' ? m.byteLength : estimateBase64Bytes(m.base64)),
        0
      );
      let persisted = null;
      let browserUsageBytes = null;
      let browserQuotaBytes = null;
      try {
        if (globalScope.navigator?.storage?.persisted) {
          persisted = await globalScope.navigator.storage.persisted();
        }
        if (globalScope.navigator?.storage?.estimate) {
          const est = await globalScope.navigator.storage.estimate();
          if (typeof est.usage === 'number') browserUsageBytes = est.usage;
          if (typeof est.quota === 'number') browserQuotaBytes = est.quota;
        }
      } catch { /* optional */ }
      return {
        backend: persistence.isIndexedDb() ? 'IndexedDB' : 'localStorage',
        itemCount: snap.items.length,
        personalCount: snap.items.filter((i) => !i.isSample).length,
        taskCount: (snap.dailyTasks || []).length,
        noteCount: (snap.notes || []).length,
        mediaCount: mediaValues.length,
        mediaBytes,
        lastBackupAt: snap.meta.lastBackupAt || null,
        persisted,
        browserUsageBytes,
        browserQuotaBytes,
      };
    }

    async function requestPersistentStorage() {
      try {
        if (globalScope.navigator?.storage?.persist) {
          return await globalScope.navigator.storage.persist();
        }
      } catch { /* ignore */ }
      return false;
    }

    function formatLocalDateFromIso(isoStr) {
      if (!isoStr || typeof isoStr !== 'string') return null;
      const dt = new Date(isoStr);
      if (Number.isNaN(dt.getTime())) return null;
      return formatLocalYmd(dt);
    }

    function computeFrozenSpan(it, todayStr) {
      const isCompleted = Boolean(it.presentNote || it.presentMediaUrl || (it.milestones && it.milestones.length > 0));
      let endDate = todayStr;
      if (it.status === 'released' && it.releasedAt) {
        endDate = formatLocalDateFromIso(it.releasedAt) || todayStr;
      } else if (isCompleted) {
        if (it.presentDate && /^\d{4}-\d{2}-\d{2}$/.test(it.presentDate)) {
          endDate = it.presentDate;
        } else if (Array.isArray(it.milestones) && it.milestones.length > 0) {
          const sortedDates = it.milestones
            .map((m) => m?.date)
            .filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
            .sort();
          if (sortedDates.length > 0) endDate = sortedDates[0];
        }
      }
      try {
        const parsed = parseOriginDateAndElapsed(it.originDate, endDate);
        return { days: parsed.elapsedDays, isApprox: parsed.isApproximateElapsed };
      } catch {
        return { days: it.elapsedDays || 0, isApprox: Boolean(it.isApproximateElapsed) };
      }
    }

    function softenSampleItem(it) {
      if (it.isSample && String(it.title || '').includes('waste')) {
        return {
          ...it,
          title: '把那个一直想做的个人小作品做出第一版',
          originQuote: '总说等资料看全、等放假有整块时间再开始，一晃两年过去了，第一版还没动笔。',
        };
      }
      return it;
    }

    async function exportSingleMarkdown() {
      const state = await getState();
      const stageLabel = (it) => {
        if (it.status === 'released') return '已撕掉放下';
        if (it.presentNote || it.presentMediaUrl || (it.milestones && it.milestones.length > 0)) return '已做到';
        if (it.status === 'sparked' || it.status === 'slotted' || it.firstStepAction) return '进行中 · 已定计划';
        return '还没开始';
      };
      const lines = [
        '# 今日台 · 本地记录导出',
        '',
        `- 导出日期：${state.serverToday}`,
        `- 改天记录：${state.items.length} 条`,
        ...((state.notes || []).length > 0 ? [`- 日常闪念：${state.notes.length} 条`] : []),
        ...((state.dailyTasks || []).length > 0 ? [`- 今日/日常待办：${state.dailyTasks.length} 条`] : []),
        '',
        '---',
        '',
      ];
      if ((state.notes || []).length > 0) {
        lines.push('## 日常闪念与回声', '');
        for (const n of [...state.notes].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))) {
          const tagStr = n.tags?.length ? ` [${n.tags.map((t) => '#' + t).join(' ')}]` : '';
          lines.push(`- **${n.date}**${n.pinned ? ' 📌' : ''}${tagStr}：${n.content || '（配图闪念）'}`);
        }
        lines.push('', '---', '');
      }
      const doneDaily = (state.dailyTasks || []).filter((t) => Boolean(t.completedAt));
      if (doneDaily.length > 0) {
        lines.push('## 每日完成成就', '');
        for (const t of doneDaily) {
          lines.push(`- [x] **${t.completedDate || state.serverToday}** ${t.title}${t.focusMinutes > 0 ? `（专注 ${t.focusMinutes} 分钟）` : ''}`);
        }
        lines.push('', '---', '');
      }
      state.items.forEach((raw, idx) => {
        const it = softenSampleItem(raw);
        const span = computeFrozenSpan(it, state.serverToday);
        lines.push(`## ${idx + 1}. ${it.title}`);
        lines.push(`- 状态：${stageLabel(it)}`);
        lines.push(`- 起于：${it.originDate}（历经 ${span.isApprox ? '约 ' : ''}${span.days} 天）`);
        if (it.originQuote && it.originQuote !== it.title) lines.push(`- 当时备注：${it.originQuote}`);
        if (it.firstStepAction) lines.push(`- 计划/第一步${it.reviewDueDate ? `（${it.reviewDueDate}）` : ''}：${it.firstStepAction}`);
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

      // Deduplicate media data URLs so shared photos are stored ONCE (avoiding Nx file bloat!)
      const assetKeyByUrl = new Map();
      const mediaAssets = {};
      const registerAsset = (url) => {
        if (!url || typeof url !== 'string') return null;
        if (assetKeyByUrl.has(url)) return assetKeyByUrl.get(url);
        const key = `m${assetKeyByUrl.size}`;
        assetKeyByUrl.set(url, key);
        mediaAssets[key] = url;
        return key;
      };

      const stageCounts = { completed: 0, in_progress: 0, pending: 0, released: 0, notes: (state.notes || []).length };
      const noteCards = [...(state.notes || [])]
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .map((n) => {
          const imgKey = registerAsset(n.mediaUrl);
          const tagText = (n.tags || []).map((t) => `#${t}`).join(' ');
          const searchHay = `${n.content} ${tagText} ${n.date}`.toLowerCase();
          return `
            <article class="card" data-stage="notes" data-search="${esc(searchHay)}">
              <div class="meta"><span class="pill is-completed">日常闪念${n.pinned ? ' · 📌' : ''}</span><span>${esc(n.date)}</span></div>
              ${n.content ? `<p style="white-space:pre-wrap;margin:.25rem 0 .45rem;">${esc(n.content)}</p>` : ''}
              ${imgKey ? `<div class="photos"><figure><img data-asset="${esc(imgKey)}" alt="闪念配图" /></figure></div>` : ''}
            </article>`;
        })
        .join('\n');
      const cards = state.items
        .map((raw) => {
          const it = softenSampleItem(raw);
          const span = computeFrozenSpan(it, state.serverToday);
          const isCompleted = Boolean(it.presentNote || it.presentMediaUrl || (it.milestones && it.milestones.length > 0));
          const stageKey =
            it.status === 'released'
              ? 'released'
              : isCompleted
                ? 'completed'
                : it.firstStepAction || it.status !== 'drifting'
                  ? 'in_progress'
                  : 'pending';
          stageCounts[stageKey]++;
          const st =
            stageKey === 'released'
              ? `已撕掉放下 · 曾挂念 ${span.isApprox ? '约 ' : ''}${span.days} 天`
              : stageKey === 'completed'
                ? `已做到${it.presentDate ? ' · ' + it.presentDate : ''} · 跨越 ${span.isApprox ? '约 ' : ''}${span.days} 天`
                : stageKey === 'in_progress'
                  ? it.reviewDueDate ? `进行中 · 计划 ${it.reviewDueDate}` : '进行中 · 已定计划'
                  : `还没开始 · 已过 ${span.isApprox ? '约 ' : ''}${span.days} 天`;
          const origKey = registerAsset(it.originMediaUrl);
          const presKey = registerAsset(it.presentMediaUrl);
          const imgs = [
            origKey ? `<figure><img data-asset="${esc(origKey)}" alt="当年照片" /><figcaption>起于 ${esc(it.originDate)}</figcaption></figure>` : '',
            presKey ? `<figure><img data-asset="${esc(presKey)}" alt="做到照片" /><figcaption>做到于 ${esc(it.presentDate || state.serverToday)}</figcaption></figure>` : '',
          ]
            .filter(Boolean)
            .join('');
          const ms = (it.milestones || [])
            .map((m) => {
              const mKey = registerAsset(m.mediaUrl);
              return `<div class="ms"><strong>${esc(m.date)}</strong> ${esc(m.note)}${
                mKey ? `<img data-asset="${esc(mKey)}" alt="后续照片" />` : ''
              }</div>`;
            })
            .join('');
          const searchHaystack = [
            it.title,
            it.originQuote,
            it.firstStepAction,
            it.presentNote,
            it.releaseNote,
            ...(it.milestones || []).map((m) => m.note),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return `
            <article class="card" data-stage="${esc(stageKey)}" data-search="${esc(searchHaystack)}">
              <div class="meta"><span class="pill is-${esc(stageKey)}">${esc(st)}</span><span>起于 ${esc(it.originDate)}</span></div>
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

      const assetsPayload = JSON.stringify(mediaAssets).replaceAll('<', '\\u003c');
      return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>改天 · 离线回忆存档（${esc(state.serverToday)}）</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;padding:2rem 1rem 4rem;background:#f6f2ea;color:#231f1b;font-family:"Noto Serif SC",Georgia,serif;line-height:1.7;overflow-wrap:anywhere}
    main{max-width:780px;margin:0 auto}
    header{border-bottom:2px solid #231f1b;padding-bottom:1rem;margin-bottom:1.35rem}
    h1{margin:0 0 .35rem;font-size:1.85rem}
    .sub{margin:0;color:#675e54;font-family:system-ui,sans-serif;font-size:.88rem}
    .stats{display:flex;flex-wrap:wrap;gap:.55rem 1.2rem;margin-top:.75rem;font-family:system-ui,sans-serif;font-size:.82rem;color:#4d453d}
    .toolbar{display:flex;flex-wrap:wrap;gap:.55rem;align-items:center;justify-content:space-between;margin-bottom:1.25rem;font-family:system-ui,sans-serif}
    .pills{display:flex;flex-wrap:wrap;gap:.35rem}
    .fbtn{background:#fffdf9;border:1px solid #d2c7b7;color:#4d453d;border-radius:999px;padding:.3rem .78rem;font-size:.8rem;cursor:pointer}
    .fbtn.is-active{background:#231f1b;border-color:#231f1b;color:#fffdf9;font-weight:600}
    .tools-right{display:flex;flex-wrap:wrap;gap:.45rem;align-items:center}
    .search{background:#fffdf9;border:1px solid #d2c7b7;border-radius:8px;padding:.36rem .7rem;font-size:.84rem;min-width:170px}
    .pbtn{background:#1f6349;border:1px solid #1f6349;color:#fff;border-radius:8px;padding:.36rem .78rem;font-size:.8rem;cursor:pointer}
    .card{background:#fffdf9;border:1px solid #e5ddd0;border-radius:12px;padding:1.35rem 1.5rem;margin-bottom:1.1rem;break-inside:avoid}
    .card.is-hidden{display:none}
    .meta{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.5rem;font-family:system-ui,sans-serif;font-size:.78rem;color:#675e54;margin-bottom:.45rem}
    .pill{padding:.12rem .52rem;border-radius:999px;font-weight:600}
    .pill.is-completed{background:#e7f3ee;color:#1f6349}
    .pill.is-in_progress{background:#f4ecdc;color:#7a581d}
    .pill.is-pending{background:#faecea;color:#b4322a}
    .pill.is-released{background:#f1ece2;color:#675e54}
    .card h2{margin:.2rem 0 .6rem;font-size:1.25rem}
    blockquote{margin:.5rem 0 .85rem;padding:.5rem .9rem;border-left:3px solid #9b7432;background:#f4ecdc;color:#4d453d}
    .done{color:#1f6349}.rel{color:#675e54}
    .photos{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:.75rem;margin-top:.8rem}
    figure{margin:0}img{max-width:100%;max-height:360px;object-fit:contain;border-radius:8px;display:block;background:#f1ece2}
    figcaption{font-family:system-ui,sans-serif;font-size:.76rem;color:#675e54;margin-top:.25rem}
    .ms-list{margin-top:.8rem;padding-left:.85rem;border-left:2px solid #9b7432}
    .ms{font-size:.9rem;margin-bottom:.5rem}
    .empty{text-align:center;color:#675e54;padding:2rem 1rem;font-family:system-ui,sans-serif}
    @media print{.toolbar{display:none!important}body{background:#fff;padding:0}.card{border-color:#d5cfc3}}
  </style>
</head>
<body>
  <main>
    <header>
      <h1>改天 · 离线回忆存档</h1>
      <p class="sub">导出日期：${esc(state.serverToday)} · 共收录 ${state.items.length} 条记录 · 无需联网，随时双击浏览器即可翻看</p>
      <div class="stats">
        <span>已做到：<strong>${stageCounts.completed}</strong></span>
        <span>进行中：<strong>${stageCounts.in_progress}</strong></span>
        <span>还没开始：<strong>${stageCounts.pending}</strong></span>
        <span>已撕掉：<strong>${stageCounts.released}</strong></span>
      </div>
    </header>
    <div class="toolbar">
      <div class="pills" role="group" aria-label="按进度筛选">
        <button type="button" class="fbtn is-active" data-filter="all" aria-pressed="true">全部 (${state.items.length + stageCounts.notes})</button>
        ${stageCounts.notes > 0 ? `<button type="button" class="fbtn" data-filter="notes" aria-pressed="false">日常闪念 (${stageCounts.notes})</button>` : ''}
        <button type="button" class="fbtn" data-filter="completed" aria-pressed="false">已做到 (${stageCounts.completed})</button>
        <button type="button" class="fbtn" data-filter="in_progress" aria-pressed="false">进行中 (${stageCounts.in_progress})</button>
        <button type="button" class="fbtn" data-filter="pending" aria-pressed="false">还没开始 (${stageCounts.pending})</button>
        <button type="button" class="fbtn" data-filter="released" aria-pressed="false">已撕掉 (${stageCounts.released})</button>
      </div>
      <div class="tools-right">
        <input id="capsule-search" class="search" type="search" placeholder="搜索离线回忆…" aria-label="搜索离线回忆" />
        <button type="button" id="capsule-print" class="pbtn">打印 / 存 PDF</button>
      </div>
    </div>
    <div id="capsule-list">${[noteCards, cards].filter(Boolean).join('\n') || '<p class="empty">暂无记录。</p>'}</div>
    <p id="capsule-empty" class="empty" style="display:none;">当前筛选条件下没有匹配的记录。</p>
  </main>
  <script type="application/json" id="capsule-assets">${assetsPayload}</script>
  <script>
    (function () {
      try {
        var assets = JSON.parse(document.getElementById('capsule-assets').textContent || '{}');
        document.querySelectorAll('img[data-asset]').forEach(function (img) {
          var src = assets[img.getAttribute('data-asset')];
          if (src) img.setAttribute('src', src);
        });
      } catch (e) {}
      var activeFilter = 'all';
      var query = '';
      var cards = Array.prototype.slice.call(document.querySelectorAll('#capsule-list .card'));
      var emptyEl = document.getElementById('capsule-empty');
      function apply() {
        var visible = 0;
        cards.forEach(function (c) {
          var stageOk = activeFilter === 'all' || c.getAttribute('data-stage') === activeFilter;
          var qOk = !query || (c.getAttribute('data-search') || '').indexOf(query) !== -1;
          var show = stageOk && qOk;
          c.classList.toggle('is-hidden', !show);
          if (show) visible++;
        });
        if (emptyEl) emptyEl.style.display = cards.length > 0 && visible === 0 ? 'block' : 'none';
      }
      document.querySelectorAll('.fbtn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeFilter = btn.getAttribute('data-filter') || 'all';
          document.querySelectorAll('.fbtn').forEach(function (b) {
            var active = b === btn;
            b.classList.toggle('is-active', active);
            b.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
          apply();
        });
      });
      var searchEl = document.getElementById('capsule-search');
      if (searchEl) searchEl.addEventListener('input', function (e) { query = String(e.target.value || '').trim().toLowerCase(); apply(); });
      var printBtn = document.getElementById('capsule-print');
      if (printBtn) printBtn.addEventListener('click', function () { window.print(); });
    })();
  </script>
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
      if (method === 'POST' && path === '/api/tasks') return createTask(body);
      if (method === 'POST' && path === '/api/tasks/rollover') return rolloverTasks(body);
      if (method === 'POST' && path === '/api/notes') return createNote(body);
      if (method === 'DELETE' && path === '/api/samples') return deleteSamples();
      if (method === 'POST' && path === '/api/import/backup') {
        return importBackup(body, { expectedRev: options.expectedRev });
      }

      const taskMatch = /^\/api\/tasks\/([^/]+)$/.exec(path);
      if (taskMatch) {
        const id = decodeURIComponent(taskMatch[1]);
        if (method === 'PATCH') return updateTask(id, body);
        if (method === 'DELETE') return deleteTask(id);
      }

      const noteMatch = /^\/api\/notes\/([^/]+)$/.exec(path);
      if (noteMatch) {
        const id = decodeURIComponent(noteMatch[1]);
        if (method === 'PATCH') return updateNote(id, body);
        if (method === 'DELETE') return deleteNote(id);
      }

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
      previewBackupImport,
      getStorageStats,
      requestPersistentStorage,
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
