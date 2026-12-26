import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_QUOTA_PROFILE } from './types.ts';
import type {
  AntiDeceptionRule, BackupBundle, CreateAndSlotInput, CreateDailyTaskInput, CreateFlashNoteInput,
  CreateItemInput, CreateMilestoneInput, CreateRuleInput, CreateVerdictInput, DailyTask, EmotionTag,
  FlashNote, LedgerStateResponse, MarkdownExportResult, QuotaProfile, ReleaseItemInput, RolloverTasksInput,
  SlotItemInput, SparkItemInput, UpdateDailyTaskInput, UpdateDraftInput, UpdateFlashNoteInput,
} from './types.ts';
import {
  canonicalJson, computeItemSealHash, computeQuota, computeVerdictHash, LedgerError,
  parseOriginDateAndElapsed, sealPayload, sha256, validateConcreteText,
} from './engine.ts';
import { emotionLabels } from './labels.ts';
import { singleMarkdown, writeMarkdownFolder } from './markdown.ts';

type StoredItem = BackupBundle['items'][number];
const mediaTypes: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml',
};
const mediaPrefix = '/api/media/';
const mediaName = /^([a-f0-9]{64})\.(png|jpg|webp|gif|svg)$/;
const MAX_SINGLE_MEDIA_BYTES = 8 * 1024 * 1024;
export const MAX_TOTAL_MEDIA_BYTES = 96 * 1024 * 1024;
export const MAX_LEDGER_JSON_BYTES = 16 * 1024 * 1024;
const categories = ['kinship', 'opus', 'self', 'bond'];
const outcomes = ['fulfilled', 'pivoted', 'honest_miss'];
const MAX_DAILY_PRIORITY = 3;

export function extractNoteTags(content: string): string[] {
  const seen = new Set<string>();
  const re = /(?:^|[\s(（[【「])#([^\s#.,!?;:，。！？；：、()（）【】[\]「」"'<>\/]{1,24})/g;
  for (const match of String(content || '').matchAll(re)) {
    const tag = match[1].trim();
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      if (seen.size >= 12) break;
    }
  }
  return [...seen];
}

function invalid(message: string, code = 'INVALID_INPUT'): never {
  throw new LedgerError(422, code, message);
}

function check(condition: unknown, message = '备份内容不完整或格式错误。'): asserts condition {
  if (!condition) invalid(message, 'INVALID_BACKUP');
}

function required(value: string, name: string): string {
  if (typeof value !== 'string' || !value.trim()) invalid('请填写' + name + '。');
  return value.trim();
}

function concrete(value: string, label: string): string {
  const result = validateConcreteText(value, label);
  if (!result.ok) throw new LedgerError(422, 'VAGUE_TEXT', result.reason!, result.flaggedPhrases);
  return value.trim();
}

function emotion(value?: EmotionTag | null) {
  if (value != null && (typeof value !== 'string' || !Object.hasOwn(emotionLabels, value))) invalid('请选择有效的拖延原因。');
  return value ?? null;
}

function confidence(value?: number | null) {
  if (value != null && (!Number.isInteger(value) || value < 0 || value > 100)) invalid('立据把握度须为 0 到 100 的整数。');
  return value ?? null;
}

function stopCondition(value?: string | null) {
  if (value == null) return null;
  if (typeof value !== 'string') invalid('止损触发线须为文字。');
  return value.trim() ? concrete(value, '止损触发线') : null;
}

function ymd(date: Date): string {
  return [date.getFullYear().toString().padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-');
}

function fullDate(value: string, latest = '9999-12-31'): string {
  if (parseOriginDateAndElapsed(value, latest).precision !== 'day') invalid('请填写完整的年月日。', 'INVALID_DATE');
  return value;
}

function decodeMedia(url: string) {
  const match = typeof url === 'string' && /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/.exec(url);
  if (!match) invalid('仅支持 PNG、JPEG、WebP、GIF 或 SVG 图片。', 'INVALID_MEDIA');
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1] === 'svg+xml' ? 'svg' : match[1];
  const base64 = url.slice(match[0].length);
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > MAX_SINGLE_MEDIA_BYTES) throw new LedgerError(413, 'PAYLOAD_TOO_LARGE', '每张图片不能超过 8 MB。');
  if (!bytes.length || bytes.toString('base64') !== base64) invalid('图片的 Base64 编码无效。', 'INVALID_MEDIA');
  return { filename: sha256(bytes) + '.' + ext, bytes };
}

function newItem(input: CreateItemInput, now: Date, originMediaUrl: string | null): StoredItem {
  if (!categories.includes(input.category)) invalid('请选择有效的分类。');
  const { precision } = parseOriginDateAndElapsed(input.originDate, ymd(now));
  return {
    id: randomUUID(), category: input.category, isSample: false, title: required(input.title, '标题'),
    originQuote: required(input.originQuote, '当年的话'), originDate: input.originDate,
    originDatePrecision: precision, originMediaUrl, status: 'drifting', slotIndex: null,
    emotionTag: emotion(input.emotionTag), confidencePercent: null, killCriteria: null, milestones: [],
    firstStepAction: null, presentNote: null, presentDate: null, presentMediaUrl: null,
    killList: null, fearTruth: null, falsifiableMilestone: null, reviewDueDate: null,
    releaseNote: null, releasedAt: null, sealedAt: null, sealHash: null,
    createdAt: now.toISOString(), updatedAt: now.toISOString(), verdicts: [],
  };
}

function checkSlots(items: StoredItem[], profile: QuotaProfile) {
  const slots = items.filter(i => i.status === 'slotted').map(i => i.slotIndex);
  const quota = computeQuota(profile, slots.length);
  if (slots.length > quota.totalOpusSlots || slots.some(s => !Number.isSafeInteger(s) || s! < 1 || s! > quota.totalOpusSlots)
      || new Set(slots).size !== slots.length) {
    throw new LedgerError(409, 'SLOT_CONFLICT', '现有席位重复或超出额度，请先释放相应席位。');
  }
  return quota;
}

function seal(item: StoredItem, stamp: string) {
  if (item.sealHash) immutable();
  if (item.status !== 'slotted') throw new LedgerError(409, 'NOT_SLOTTED', '请先铸入席位。');
  item.sealedAt = stamp;
  item.sealHash = computeItemSealHash(item);
}

function budgetJsonBytes(
  profile: QuotaProfile,
  items: StoredItem[],
  rules: AntiDeceptionRule[],
  dailyTasks: DailyTask[] = [],
  notes: FlashNote[] = []
): number {
  const compactItems = items.map(it => {
    const copy: Record<string, unknown> = { ...it };
    if (copy.emotionTag === null) delete copy.emotionTag;
    if (copy.confidencePercent === null) delete copy.confidencePercent;
    if (copy.killCriteria === null) delete copy.killCriteria;
    if (Array.isArray(copy.milestones) && copy.milestones.length === 0) delete copy.milestones;
    return copy;
  });
  const payload: Record<string, unknown> = { profile, items: compactItems, rules };
  if (dailyTasks.length > 0) payload.dailyTasks = dailyTasks;
  if (notes.length > 0) payload.notes = notes;
  return Buffer.byteLength(JSON.stringify(payload), 'utf8');
}

function immutable(): never {
  throw new LedgerError(409, 'SEAL_IMMUTABLE', '封印后的承诺不可改写。可以补充现实记录、追加裁决或释怀。');
}

export class RemainderStore {
  private db: DatabaseSync;
  private mediaDir: string;
  private clock: () => Date;

  constructor(dataDir: string, clock: () => Date = () => new Date()) {
    this.clock = clock;
    this.mediaDir = join(dataDir, 'media');
    mkdirSync(this.mediaDir, { recursive: true });
    this.db = new DatabaseSync(join(dataDir, 'remainder.db'));
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, doc TEXT NOT NULL CHECK(json_valid(doc)));
      CREATE UNIQUE INDEX IF NOT EXISTS occupied ON items(json_extract(doc, '$.slotIndex'))
        WHERE json_extract(doc, '$.status') = 'slotted';
      CREATE TABLE IF NOT EXISTS rules (id TEXT PRIMARY KEY, doc TEXT NOT NULL CHECK(json_valid(doc)));
      CREATE TABLE IF NOT EXISTS daily_tasks (id TEXT PRIMARY KEY, doc TEXT NOT NULL CHECK(json_valid(doc)));
      CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, doc TEXT NOT NULL CHECK(json_valid(doc)));
    `);
    this.transaction(() => {
      this.seedIfEmpty();
      this.migrateModifiedSamples();
    });
  }

  private migrateModifiedSamples() {
    const starterTitles = new Set([
      '「妈，下次回家教我做那道红烧带鱼」',
      '从 waste 目录打捞余生第一件真正的主权作品',
      '把那个一直想做的个人小作品做出第一版',
      '那本买了四年一直没翻过第三十页的手稿与旧琴',
      '那本买了四年一直没翻过第三十页的旧书与旧琴',
    ]);
    for (const item of this.items()) {
      if (!item.isSample) continue;
      const modified =
        item.updatedAt !== item.createdAt ||
        item.verdicts.length > 0 ||
        item.milestones.length > 0 ||
        !starterTitles.has(item.title);
      if (modified) {
        item.isSample = false;
        this.saveItem(item, false);
      }
    }
  }

  close() { this.db.close(); }

  private transaction<T>(fn: () => T, write = true): T {
    this.db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private saveProfile(profile: QuotaProfile, checkBudget = true) {
    this.db.prepare("INSERT OR REPLACE INTO meta VALUES ('profile', ?)").run(JSON.stringify(profile));
    if (checkBudget) this.assertLedgerJsonBudget();
  }

  private profile(): QuotaProfile {
    return JSON.parse(String(this.db.prepare("SELECT value FROM meta WHERE key='profile'").get()!.value));
  }

  private assertLedgerJsonBudget() {
    if (budgetJsonBytes(this.profile(), this.items(), this.rules(), this.dailyTasks(), this.notes()) > MAX_LEDGER_JSON_BYTES) {
      throw new LedgerError(413, 'LEDGER_QUOTA_EXCEEDED', '账本文本总容量超出 16 MB 备份上限，请精简超长文本。');
    }
  }

  private saveItem(item: StoredItem, checkBudget = true) {
    const doc = { ...item, originMediaUrl: item.originMediaUrl?.slice(mediaPrefix.length) ?? null,
      presentMediaUrl: item.presentMediaUrl?.slice(mediaPrefix.length) ?? null,
      milestones: item.milestones.map(m => ({ ...m, mediaUrl: m.mediaUrl?.slice(mediaPrefix.length) ?? null })) };
    this.db.prepare('INSERT INTO items VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET doc = excluded.doc')
      .run(item.id, JSON.stringify(doc));
    if (checkBudget) this.assertLedgerJsonBudget();
  }

  private items(): StoredItem[] {
    return this.db.prepare('SELECT doc FROM items ORDER BY rowid').all().map(row => {
      const item: StoredItem = JSON.parse(String(row.doc));
      if (item.originMediaUrl) item.originMediaUrl = mediaPrefix + item.originMediaUrl;
      if (item.presentMediaUrl) item.presentMediaUrl = mediaPrefix + item.presentMediaUrl;
      item.emotionTag ??= null;
      item.confidencePercent ??= null;
      item.killCriteria ??= null;
      item.milestones = Array.isArray(item.milestones) ? item.milestones.map(m => ({
        ...m, mediaUrl: m.mediaUrl ? mediaPrefix + m.mediaUrl : null,
      })) : [];
      return item;
    });
  }

  private rules(): AntiDeceptionRule[] {
    return this.db.prepare('SELECT doc FROM rules ORDER BY rowid').all().map(row => JSON.parse(String(row.doc)));
  }

  private saveRule(rule: AntiDeceptionRule, checkBudget = true) {
    this.db.prepare('INSERT INTO rules VALUES (?, ?)').run(rule.id, JSON.stringify(rule));
    if (checkBudget) this.assertLedgerJsonBudget();
  }

  private dailyTasks(): DailyTask[] {
    return this.db.prepare('SELECT doc FROM daily_tasks ORDER BY rowid').all().map(row => {
      const task: DailyTask = JSON.parse(String(row.doc));
      task.focusMinutes = Number.isInteger(task.focusMinutes) && task.focusMinutes >= 0 ? task.focusMinutes : 0;
      task.scheduledDate ??= null;
      task.completedAt ??= null;
      task.completedDate ??= null;
      task.sourceItemId ??= null;
      task.sourceNoteId ??= null;
      task.isPriority = Boolean(task.isPriority);
      return task;
    });
  }

  private saveDailyTask(task: DailyTask, checkBudget = true) {
    this.db.prepare('INSERT INTO daily_tasks VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET doc = excluded.doc')
      .run(task.id, JSON.stringify(task));
    if (checkBudget) this.assertLedgerJsonBudget();
  }

  private notes(): FlashNote[] {
    return this.db.prepare('SELECT doc FROM notes ORDER BY rowid').all().map(row => {
      const note: FlashNote = JSON.parse(String(row.doc));
      if (note.mediaUrl) note.mediaUrl = mediaPrefix + note.mediaUrl;
      note.tags = Array.isArray(note.tags) ? note.tags : [];
      note.pinned = Boolean(note.pinned);
      return note;
    });
  }

  private saveNote(note: FlashNote, checkBudget = true) {
    const doc = { ...note, mediaUrl: note.mediaUrl ? note.mediaUrl.slice(mediaPrefix.length) : null };
    this.db.prepare('INSERT INTO notes VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET doc = excluded.doc')
      .run(note.id, JSON.stringify(doc));
    if (checkBudget) this.assertLedgerJsonBudget();
  }

  private computeLiveStateHash(): string {
    return sha256(canonicalJson({
      profile: this.profile(),
      items: this.items(),
      rules: this.rules(),
      dailyTasks: this.dailyTasks(),
      notes: this.notes(),
    }));
  }

  getStateHash(): string {
    return this.transaction(() => this.computeLiveStateHash(), false);
  }

  getState(): LedgerStateResponse {
    return this.transaction(() => {
      const serverToday = ymd(this.clock());
      const profile = this.profile();
      const items = this.items().map(item => {
        const { elapsedDays, isApproximateElapsed } = parseOriginDateAndElapsed(item.originDate, serverToday);
        return { ...item, elapsedDays, isApproximateElapsed };
      });
      return {
        serverToday,
        profile,
        computation: checkSlots(items, profile),
        items,
        rules: this.rules(),
        dailyTasks: this.dailyTasks(),
        notes: this.notes(),
      };
    }, false);
  }

  updateProfile(input: Partial<QuotaProfile>) {
    this.transaction(() => {
      const profile = this.profile();
      for (const key of Object.keys(DEFAULT_QUOTA_PROFILE) as (keyof typeof DEFAULT_QUOTA_PROFILE)[]) {
        if (Object.hasOwn(input, key)) profile[key] = input[key]!;
      }
      profile.updatedAt = this.clock().toISOString();
      checkSlots(this.items(), profile);
      this.saveProfile(profile);
    });
  }

  private enforceMediaQuota(incomingFilename: string, incomingBytes: number, excludeUrls: Array<string | null> = []) {
    const items = this.items();
    const notes = this.notes();
    const activeFiles = referencedMedia(items, notes);
    for (const ex of excludeUrls) {
      if (ex && ex.startsWith(mediaPrefix)) {
        const name = ex.slice(mediaPrefix.length);
        // Only subtract if no other field still references it
        let count = 0;
        for (const it of items) for (const url of mediaUrls(it)) if (url === ex) count++;
        for (const n of notes) if (n.mediaUrl === ex) count++;
        if (count <= 1) activeFiles.delete(name);
      }
    }
    if (activeFiles.has(incomingFilename)) return;
    let total = incomingBytes;
    for (const file of activeFiles) {
      total += this.readMedia(file).bytes.length;
    }
    if (total > MAX_TOTAL_MEDIA_BYTES) {
      throw new LedgerError(413, 'MEDIA_QUOTA_EXCEEDED', '本地媒体总容量超出 96 MB 备份上限，请压缩大图后再存入。');
    }
  }

  private writeMedia({ filename, bytes }: ReturnType<typeof decodeMedia>, checkQuota = true, excludeUrls: Array<string | null> = []): string {
    if (checkQuota) this.enforceMediaQuota(filename, bytes.length, excludeUrls);
    const path = join(this.mediaDir, filename);
    if (!existsSync(path) || !readFileSync(path).equals(bytes)) {
      const tmp = join(this.mediaDir, randomUUID() + '.tmp');
      try {
        writeFileSync(tmp, bytes, { flag: 'wx' });
        renameSync(tmp, path);
      } finally {
        rmSync(tmp, { force: true });
      }
    }
    return mediaPrefix + filename;
  }

  readMedia(filename: string) {
    const match = mediaName.exec(filename);
    if (!match || !existsSync(join(this.mediaDir, filename))) {
      throw new LedgerError(404, 'NOT_FOUND', '未找到图片。');
    }
    const bytes = readFileSync(join(this.mediaDir, filename));
    if (sha256(bytes) !== match[1]) throw new LedgerError(409, 'MEDIA_CORRUPT', '图片内容与指纹不符。');
    return { bytes, mimeType: mediaTypes[match[2]] };
  }

  createItem(input: CreateItemInput) {
    this.transaction(() => this.create(input));
  }

  createAndSlot(input: CreateAndSlotInput) {
    this.transaction(() => this.create(input, input));
  }

  private create(input: CreateItemInput, slot?: SlotItemInput) {
    const now = this.clock();
    const item = newItem(input, now, null);
    if (slot) this.claimSlot(item, slot, now, this.items());
    const image = input.originMediaDataUrl == null ? null : decodeMedia(input.originMediaDataUrl);
    if (image) {
      this.enforceMediaQuota(image.filename, image.bytes.length);
      item.originMediaUrl = mediaPrefix + image.filename;
    }
    this.saveItem(item);
    if (image) this.writeMedia(image, false);
  }

  updateDraft(id: string, input: UpdateDraftInput) {
    this.change(id, {}, (item, now) => {
      if (item.sealHash !== null) immutable();
      if (item.status !== 'drifting' || item.presentDate !== null) {
        throw new LedgerError(409, 'ITEM_LOCKED', '已迈出第一步、已占名额或已放下的记录不能修改原始底稿。');
      }
      if (input.category !== undefined) {
        if (!categories.includes(input.category)) invalid('请选择有效的分类。');
        item.category = input.category;
      }
      if (input.title !== undefined) item.title = required(input.title, '标题');
      if (input.originDate !== undefined) {
        item.originDatePrecision = parseOriginDateAndElapsed(input.originDate, ymd(now)).precision;
        item.originDate = input.originDate;
      }
      if (input.originQuote !== undefined) item.originQuote = required(input.originQuote, '当年的话');
      if (input.emotionTag !== undefined) item.emotionTag = emotion(input.emotionTag);
      if (input.originMediaDataUrl !== undefined) {
        item.originMediaUrl = input.originMediaDataUrl === null ? null
          : this.writeMedia(decodeMedia(input.originMediaDataUrl), true, [item.originMediaUrl]);
      }
      item.isSample = false;
    });
  }

  private change(id: string, input: object, fn: (item: StoredItem, now: Date, items: StoredItem[]) => void) {
    this.transaction(() => {
      const items = this.items();
      const item = items.find(i => i.id === id);
      if (!item) throw new LedgerError(404, 'NOT_FOUND', '未找到这条记录。');
      if (item.sealHash) {
        const fields = { ...sealPayload(item), sealHash: item.sealHash };
        for (const [key, value] of Object.entries(fields)) {
          if (Object.hasOwn(input, key) && Reflect.get(input, key) !== value) immutable();
        }
      }
      const now = this.clock();
      fn(item, now, items);
      item.updatedAt = now.toISOString();
      if (item.sealHash && computeItemSealHash(item) !== item.sealHash) immutable();
      this.saveItem(item);
    });
  }

  spark(id: string, input: SparkItemInput) {
    this.change(id, input, (item, now) => {
      if (item.status === 'released') throw new LedgerError(409, 'RELEASED', '已释怀的记录不能再续写破冰行动。');
      if (input.intent !== undefined && input.intent !== 'plan' && input.intent !== 'complete') {
        invalid('无效的操作类型。');
      }
      if (input.emotionTag !== undefined) {
        const tag = emotion(input.emotionTag);
        if (!item.sealHash) item.emotionTag = tag;
      }
      if (input.firstStepAction !== undefined || !item.firstStepAction) {
        item.firstStepAction = concrete(input.firstStepAction ?? '', '第一步');
      }
      if (input.intent === 'plan') {
        if (item.presentNote || item.presentMediaUrl || item.milestones.length > 0) {
          throw new LedgerError(409, 'ALREADY_COMPLETED', '这件事已经打卡做完了，不能再用旧计划覆盖。');
        }
        if (Object.hasOwn(input, 'reviewDueDate') && input.reviewDueDate !== undefined) {
          if (item.sealHash && input.reviewDueDate !== item.reviewDueDate) immutable();
          if (item.status === 'slotted' && (input.reviewDueDate === null || input.reviewDueDate === '')) {
            invalid('已占名额的计划必须保留完整的复盘日期，不能清空。', 'INVALID_DATE');
          }
          item.reviewDueDate = input.reviewDueDate === null || input.reviewDueDate === '' ? null : fullDate(input.reviewDueDate);
        }
        if (item.status === 'drifting') item.status = 'sparked';
        item.isSample = false;
        return;
      }
      if (input.presentNote !== undefined) {
        const trimmed = input.presentNote === null ? null : typeof input.presentNote === 'string' ? input.presentNote.trim() : '';
        if (input.intent === 'complete') {
          item.presentNote = trimmed ? trimmed : null;
        } else {
          item.presentNote = input.presentNote === null ? null : required(input.presentNote, '现实记录');
        }
      }
      if (Object.hasOwn(input, 'presentDate') && input.presentDate !== undefined) {
        if (typeof input.presentDate !== 'string') invalid('请填写完整的年月日。', 'INVALID_DATE');
        const nextDate = fullDate(input.presentDate, ymd(now));
        if (item.presentDate && nextDate !== item.presentDate) {
          throw new LedgerError(409, 'PRESENT_DATE_LOCKED', '首次破冰日期已固定为 ' + item.presentDate + '，不可改写。');
        }
        item.presentDate = nextDate;
      } else if (!item.presentDate) {
        item.presentDate = ymd(now);
      }
      parseOriginDateAndElapsed(item.originDate, item.presentDate);
      if (input.presentMediaDataUrl !== undefined) {
        item.presentMediaUrl =
          input.presentMediaDataUrl === null
            ? null
            : this.writeMedia(decodeMedia(input.presentMediaDataUrl), true, [item.presentMediaUrl]);
      }
      if (input.intent === 'complete' && !item.presentNote && !item.presentMediaUrl) {
        invalid('请写一句做完后的真实感受，或者上传一张照片。');
      }
      if (item.status === 'drifting') item.status = 'sparked';
      item.isSample = false;
    });
  }

  slot(id: string, input: SlotItemInput) {
    this.change(id, input, (item, now, items) => this.claimSlot(item, input, now, items));
  }

  private claimSlot(item: StoredItem, input: SlotItemInput, now: Date, items: StoredItem[]) {
    if (item.sealHash) immutable();
    if (item.status === 'released') throw new LedgerError(409, 'RELEASED', '已释怀的记录不能再占用席位。');
    if (!Array.isArray(input.acknowledgedRuleIds)
        || this.rules().some(rule => !input.acknowledgedRuleIds.includes(rule.id))) {
      throw new LedgerError(422, 'RULES_NOT_ACKNOWLEDGED', '铸入席位前，请逐条确认当前的防自欺规则。');
    }
    if (input.sealNow !== undefined && typeof input.sealNow !== 'boolean') invalid('封印选项无效。');
    const used = new Set(items.filter(i => i.id !== item.id && i.status === 'slotted').map(i => i.slotIndex));
    const { totalOpusSlots, freeSlots } = computeQuota(this.profile(), used.size);
    if (!freeSlots) throw new LedgerError(409, 'NO_FREE_SLOTS', '席位已满，请先释放一个席位。');
    let slot = input.slotIndex;
    if (slot === undefined) {
      slot = 1;
      while (used.has(slot)) slot++;
    }
    if (!Number.isSafeInteger(slot) || slot < 1 || slot > totalOpusSlots) invalid('席位编号超出范围。', 'INVALID_SLOT');
    if (used.has(slot)) throw new LedgerError(409, 'SLOT_TAKEN', '这个席位已被占用。');
    item.firstStepAction = concrete(input.firstStepAction, '第一步');
    item.killList = concrete(input.killList, '放弃清单');
    item.fearTruth = concrete(input.fearTruth, '真正的恐惧');
    item.falsifiableMilestone = concrete(input.falsifiableMilestone, '证伪标准');
    item.reviewDueDate = fullDate(input.reviewDueDate);
    item.confidencePercent = confidence(input.confidencePercent);
    item.killCriteria = stopCondition(input.killCriteria);
    item.slotIndex = slot;
    item.status = 'slotted';
    item.isSample = false;
    if (input.sealNow) seal(item, now.toISOString());
  }

  addMilestone(id: string, input: CreateMilestoneInput) {
    this.change(id, {}, (item, now) => {
      if (item.status === 'released') throw new LedgerError(409, 'RELEASED', '已放下的记录不能再追加阶段进展。');
      if (item.status === 'drifting') throw new LedgerError(409, 'NOT_STARTED', '请先迈出第一步或占入名额，再记录后续阶段进展。');
      const note = required(input.note, '阶段进展说明');
      const today = ymd(now);
      const date = input.date === undefined ? today : fullDate(input.date, today);
      parseOriginDateAndElapsed(item.originDate, date);
      const mediaUrl = input.mediaDataUrl == null ? null : this.writeMedia(decodeMedia(input.mediaDataUrl));
      item.milestones.push({ id: randomUUID(), date, note, mediaUrl, createdAt: now.toISOString() });
      item.isSample = false;
    });
  }

  sealItem(id: string, input: object) {
    this.change(id, input, (item, now) => {
      seal(item, now.toISOString());
      item.isSample = false;
    });
  }

  release(id: string, input: ReleaseItemInput) {
    this.change(id, input, (item, now) => {
      if (item.status === 'released') throw new LedgerError(409, 'RELEASED', '这条记录已释怀。');
      item.releaseNote = required(input.releaseNote, '释怀的理由');
      item.releasedAt = now.toISOString();
      item.status = 'released';
      item.slotIndex = null;
      item.isSample = false;
    });
  }

  verdict(id: string, input: CreateVerdictInput) {
    this.change(id, input, (item, now) => {
      if (!item.sealHash) throw new LedgerError(409, 'UNSEALED', '请先封印承诺。');
      if (!outcomes.includes(input.outcome)) invalid('裁决结果无效。');
      const entry = { id: randomUUID(), itemId: id, createdAt: now.toISOString(), outcome: input.outcome,
        reflection: required(input.reflection, '复盘记录'), prevHash: item.verdicts.at(-1)?.entryHash ?? item.sealHash };
      item.verdicts.push({ ...entry, entryHash: computeVerdictHash(entry) });
      item.isSample = false;
    });
  }

  createRule(input: CreateRuleInput) {
    this.transaction(() => {
      this.saveRule({ id: randomUUID(), isSample: false, createdAt: this.clock().toISOString(),
        excusePattern: required(input.excusePattern, '借口'), redFlagSignal: required(input.redFlagSignal, '危险信号'),
        hardInterceptor: concrete(input.hardInterceptor, '拦截动作') });
    });
  }

  deleteRecord(table: 'items' | 'rules', id: string) {
    this.transaction(() => {
      if (table === 'items') {
        const existing = this.items().find(i => i.id === id);
        if (!existing) throw new LedgerError(404, 'NOT_FOUND', '没有这条记录。');
        if (existing.sealHash && !existing.isSample) immutable();
      }
      const sql = table === 'items' ? 'DELETE FROM items WHERE id = ?' : 'DELETE FROM rules WHERE id = ?';
      if (!this.db.prepare(sql).run(id).changes) throw new LedgerError(404, 'NOT_FOUND', '没有这条记录。');
    });
  }

  deleteSamples() {
    this.transaction(() => this.db.exec("DELETE FROM items WHERE json_extract(doc,'$.isSample') = 1;" +
      "DELETE FROM rules WHERE json_extract(doc,'$.isSample') = 1;"));
  }

  createTask(input: CreateDailyTaskInput) {
    this.transaction(() => {
      const title = required(input.title, '待办内容');
      if (title.length > 200) invalid('待办内容请控制在 200 字以内。');
      const now = this.clock();
      const today = ymd(now);
      const scheduledDate = input.scheduledDate === undefined
        ? today
        : input.scheduledDate === null || input.scheduledDate === ''
          ? null
          : fullDate(String(input.scheduledDate));
      const isPriority = Boolean(input.isPriority && scheduledDate !== null);
      if (isPriority) {
        const openPriorities = this.dailyTasks().filter(t => !t.completedAt && t.isPriority && t.scheduledDate === scheduledDate);
        if (openPriorities.length >= MAX_DAILY_PRIORITY) {
          throw new LedgerError(409, 'DAILY_PRIORITY_FULL', '今天最重要的事最多放 3 件，先完成或移出 1 件吧。');
        }
      }
      const stamp = now.toISOString();
      const sourceItemId = typeof input.sourceItemId === 'string' && input.sourceItemId.trim() ? input.sourceItemId.trim() : null;
      const sourceNoteId = typeof input.sourceNoteId === 'string' && input.sourceNoteId.trim() ? input.sourceNoteId.trim() : null;
      this.saveDailyTask({
        id: randomUUID(),
        title,
        scheduledDate,
        isPriority,
        completedAt: null,
        completedDate: null,
        focusMinutes: 0,
        sourceItemId,
        sourceNoteId,
        createdAt: stamp,
        updatedAt: stamp,
      });
    });
  }

  updateTask(id: string, input: UpdateDailyTaskInput) {
    this.transaction(() => {
      const tasks = this.dailyTasks();
      const task = tasks.find(t => t.id === id);
      if (!task) throw new LedgerError(404, 'NOT_FOUND', '没有这条待办。');
      const now = this.clock();
      const today = ymd(now);
      if (input.title !== undefined) {
        const nextTitle = required(input.title, '待办内容');
        if (nextTitle.length > 200) invalid('待办内容请控制在 200 字以内。');
        task.title = nextTitle;
      }
      if (input.scheduledDate !== undefined) {
        task.scheduledDate = input.scheduledDate === null || input.scheduledDate === '' ? null : fullDate(String(input.scheduledDate));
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
          const openPriorities = tasks.filter(t => t.id !== id && !t.completedAt && t.isPriority && t.scheduledDate === task.scheduledDate);
          if (openPriorities.length >= MAX_DAILY_PRIORITY) {
            throw new LedgerError(409, 'DAILY_PRIORITY_FULL', '今天最重要的事最多放 3 件，先完成或移出 1 件吧。');
          }
        }
        task.isPriority = nextPrio;
      }
      if (input.addFocusMinutes !== undefined) {
        const mins = Number(input.addFocusMinutes);
        if (!Number.isInteger(mins) || mins < 1 || mins > 240) invalid('专注时长须为 1 到 240 的整数分钟。');
        task.focusMinutes = Math.min(99999, task.focusMinutes + mins);
      }
      task.updatedAt = now.toISOString();
      this.saveDailyTask(task);
    });
  }

  deleteTask(id: string) {
    this.transaction(() => {
      if (!this.db.prepare('DELETE FROM daily_tasks WHERE id = ?').run(id).changes) {
        throw new LedgerError(404, 'NOT_FOUND', '没有这条待办。');
      }
    });
  }

  rolloverTasks(input: RolloverTasksInput) {
    if (!input || (input.action !== 'today' && input.action !== 'inbox')) invalid('请选择有效的顺延方式。');
    this.transaction(() => {
      const now = this.clock();
      const today = ymd(now);
      const stamp = now.toISOString();
      const tasks = this.dailyTasks();
      let todayPrioCount = tasks.filter(t => !t.completedAt && t.isPriority && t.scheduledDate === today).length;
      for (const task of tasks) {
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
        this.saveDailyTask(task, false);
      }
      this.assertLedgerJsonBudget();
    });
  }

  createNote(input: CreateFlashNoteInput) {
    this.transaction(() => {
      const content = typeof input.content === 'string' ? input.content.trim() : '';
      if (content.length > 5000) invalid('单条闪念请控制在 5000 字以内。');
      const now = this.clock();
      const today = ymd(now);
      const date = input.date ? fullDate(String(input.date), today) : today;
      const mediaUrl = input.mediaDataUrl ? this.writeMedia(decodeMedia(input.mediaDataUrl)) : null;
      if (!content && !mediaUrl) invalid('写一句话或附一张图片再存下吧。');
      const stamp = now.toISOString();
      this.saveNote({
        id: randomUUID(),
        content,
        tags: extractNoteTags(content),
        mediaUrl,
        pinned: Boolean(input.pinned),
        date,
        createdAt: stamp,
        updatedAt: stamp,
      });
    });
  }

  updateNote(id: string, input: UpdateFlashNoteInput) {
    this.transaction(() => {
      const note = this.notes().find(n => n.id === id);
      if (!note) throw new LedgerError(404, 'NOT_FOUND', '没有这条闪念。');
      if (input.content !== undefined) {
        const nextContent = typeof input.content === 'string' ? input.content.trim() : '';
        if (nextContent.length > 5000) invalid('单条闪念请控制在 5000 字以内。');
        note.content = nextContent;
        note.tags = extractNoteTags(nextContent);
      }
      if (input.pinned !== undefined) note.pinned = Boolean(input.pinned);
      if (input.mediaDataUrl !== undefined) {
        note.mediaUrl = input.mediaDataUrl === null
          ? null
          : this.writeMedia(decodeMedia(input.mediaDataUrl), true, [note.mediaUrl]);
      }
      if (!note.content && !note.mediaUrl) invalid('闪念内容和配图不能同时为空。');
      note.updatedAt = this.clock().toISOString();
      this.saveNote(note);
    });
  }

  deleteNote(id: string) {
    this.transaction(() => {
      if (!this.db.prepare('DELETE FROM notes WHERE id = ?').run(id).changes) {
        throw new LedgerError(404, 'NOT_FOUND', '没有这条闪念。');
      }
    });
  }

  buildSingleMarkdown(): string {
    return singleMarkdown(this.getState());
  }

  exportMarkdownFolder(exportBaseDir: string): MarkdownExportResult {
    const state = this.getState();
    return writeMarkdownFolder(exportBaseDir, this.clock(), state, referencedMedia(state.items, state.notes),
      filename => this.readMedia(filename).bytes);
  }

  exportBackup(): BackupBundle {
    return this.transaction(() => {
      const items = this.items();
      const dailyTasks = this.dailyTasks();
      const notes = this.notes();
      const mediaBlobs: BackupBundle['mediaBlobs'] = {};
      for (const filename of referencedMedia(items, notes)) {
        const { mimeType, bytes } = this.readMedia(filename);
        mediaBlobs[filename] = { mimeType, base64: bytes.toString('base64') };
      }
      const payload = {
        schemaVersion: 1 as const,
        exportedAt: this.clock().toISOString(),
        profile: this.profile(),
        items,
        rules: this.rules(),
        ...(dailyTasks.length > 0 ? { dailyTasks } : {}),
        ...(notes.length > 0 ? { notes } : {}),
        mediaBlobs,
      };
      return { ...payload, bundleHash: sha256(canonicalJson(payload)) };
    }, false);
  }

  importBackup(bundle: BackupBundle, expectedStateHash?: string) {
    const { bundleHash, ...payload } = bundle;
    check(bundle.schemaVersion === 1 && bundleHash === sha256(canonicalJson(payload)), '备份版本或整体指纹不匹配。');
    const { profile, rules, mediaBlobs } = bundle;
    check(isRecord(profile) && timestamp(profile.updatedAt) && timestamp(bundle.exportedAt)
      && Array.isArray(bundle.items) && Array.isArray(rules) && isRecord(mediaBlobs));
    check(bundle.dailyTasks === undefined || Array.isArray(bundle.dailyTasks));
    check(bundle.notes === undefined || Array.isArray(bundle.notes));
    // Older v1 bundles signed the exact object without these optional fields.
    const items = bundle.items.map(item => {
      check(isRecord(item));
      return { ...item, emotionTag: item.emotionTag ?? null, confidencePercent: item.confidencePercent ?? null,
        killCriteria: item.killCriteria ?? null, milestones: item.milestones === undefined ? [] : item.milestones };
    });
    const dailyTasks: DailyTask[] = (bundle.dailyTasks ?? []).map(t => {
      check(isRecord(t));
      return {
        ...t,
        scheduledDate: t.scheduledDate ?? null,
        isPriority: Boolean(t.isPriority),
        completedAt: t.completedAt ?? null,
        completedDate: t.completedDate ?? null,
        focusMinutes: typeof t.focusMinutes === 'number' ? t.focusMinutes : 0,
        sourceItemId: t.sourceItemId ?? null,
        sourceNoteId: t.sourceNoteId ?? null,
      };
    });
    const notes: FlashNote[] = (bundle.notes ?? []).map(n => {
      check(isRecord(n));
      return {
        ...n,
        content: typeof n.content === 'string' ? n.content : '',
        tags: Array.isArray(n.tags) ? n.tags : [],
        mediaUrl: n.mediaUrl ?? null,
        pinned: Boolean(n.pinned),
      };
    });
    const today = ymd(this.clock());
    const ids = new Set<string>();
    for (const rule of rules) {
      check(isRecord(rule) && typeof rule.isSample === 'boolean' && timestamp(rule.createdAt)
        && [rule.excusePattern, rule.redFlagSignal, rule.hardInterceptor].every(nonempty));
      uniqueId(rule.id, ids);
    }
    for (const item of items) validateStoredItem(item, today, ids);
    for (const t of dailyTasks) {
      uniqueId(t.id, ids);
      check(nonempty(t.title) && t.title.trim().length <= 200
        && typeof t.isPriority === 'boolean'
        && Number.isInteger(t.focusMinutes) && t.focusMinutes >= 0
        && timestamp(t.createdAt) && timestamp(t.updatedAt)
        && (t.sourceItemId === null || nonempty(t.sourceItemId))
        && (t.sourceNoteId === null || nonempty(t.sourceNoteId)));
      if (t.scheduledDate !== null) fullDate(t.scheduledDate);
      if (t.completedAt !== null || t.completedDate !== null) {
        check(timestamp(t.completedAt) && typeof t.completedDate === 'string');
        fullDate(t.completedDate, today);
      }
    }
    for (const n of notes) {
      uniqueId(n.id, ids);
      check(typeof n.content === 'string' && n.content.length <= 5000
        && (nonempty(n.content) || n.mediaUrl !== null)
        && Array.isArray(n.tags) && n.tags.every(nonempty)
        && typeof n.pinned === 'boolean'
        && timestamp(n.createdAt) && timestamp(n.updatedAt));
      fullDate(n.date, today);
    }
    checkSlots(items, profile);
    const files = referencedMedia(items, notes);
    check(files.size === Object.keys(mediaBlobs).length, '媒体清单不匹配。');
    let totalImportedMediaBytes = 0;
    const media = [...files].map(filename => {
      const blob = mediaBlobs[filename];
      check(isRecord(blob) && nonempty(blob.base64) && blob.mimeType === mediaTypes[filename.split('.')[1]]);
      const image = decodeMedia('data:' + blob.mimeType + ';base64,' + blob.base64);
      check(image.filename === filename, '图片指纹不匹配。');
      totalImportedMediaBytes += image.bytes.length;
      return image;
    });
    if (totalImportedMediaBytes > MAX_TOTAL_MEDIA_BYTES) {
      throw new LedgerError(413, 'MEDIA_QUOTA_EXCEEDED', '备份中的媒体总容量超出 96 MB 上限。');
    }
    if (budgetJsonBytes(profile, items, rules, dailyTasks, notes) > MAX_LEDGER_JSON_BYTES) {
      throw new LedgerError(413, 'LEDGER_QUOTA_EXCEEDED', '备份中的文本总容量超出 16 MB 上限。');
    }
    this.transaction(() => {
      if (expectedStateHash !== undefined) {
        const liveHash = this.computeLiveStateHash();
        if (liveHash !== expectedStateHash) {
          throw new LedgerError(409, 'WRITE_CONFLICT', '预览期间账本（记录、规则或配置）发生了新改动，已阻止恢复以免覆盖。请重新选择备份文件确认影响。');
        }
      }
      const incoming = new Map(items.map(item => [item.id, item]));
      for (const existing of this.items()) {
        if (existing.isSample) continue;
        const replacement = incoming.get(existing.id);
        if (replacement && replacement.isSample) immutable();
        const hasProtectedMemory = Boolean(
          existing.sealHash ||
          existing.presentDate !== null ||
          existing.presentNote ||
          existing.presentMediaUrl ||
          existing.status === 'released' ||
          existing.milestones.length > 0
        );
        if (!hasProtectedMemory) continue;
        if (!replacement) immutable();
        if (existing.presentDate !== null && replacement.presentDate !== existing.presentDate) immutable();
        if (existing.presentNote && replacement.presentNote !== existing.presentNote) immutable();
        if (existing.presentMediaUrl && replacement.presentMediaUrl !== existing.presentMediaUrl) immutable();
        if (replacement.milestones.length < existing.milestones.length ||
            existing.milestones.some((m, k) => canonicalJson(m) !== canonicalJson(replacement.milestones[k]))) immutable();
        if (existing.sealHash && replacement.sealHash !== existing.sealHash) immutable();
        if (existing.status === 'released') {
          const stripMutable = (it: StoredItem) => ({ ...it, verdicts: undefined, updatedAt: undefined });
          if (canonicalJson(stripMutable(replacement)) !== canonicalJson(stripMutable(existing))) {
            immutable();
          }
        }
        if (replacement.verdicts.length < existing.verdicts.length) immutable();
        for (let idx = 0; idx < existing.verdicts.length; idx++) {
          if (replacement.verdicts[idx]?.entryHash !== existing.verdicts[idx].entryHash) immutable();
        }
      }
      for (const image of media) this.writeMedia(image, false);
      this.db.exec('DELETE FROM items; DELETE FROM rules; DELETE FROM daily_tasks; DELETE FROM notes;');
      this.saveProfile(profile, false);
      for (const item of items) this.saveItem(item, false);
      for (const rule of rules) this.saveRule(rule, false);
      for (const t of dailyTasks) this.saveDailyTask(t, false);
      for (const n of notes) this.saveNote(n, false);
    });
  }

  private seedIfEmpty() {
    if (this.db.prepare("SELECT value FROM meta WHERE key='seeded'").get()) return;
    const now = this.clock();
    const today = ymd(now);
    const stamp = now.toISOString();
    this.saveProfile({ ...DEFAULT_QUOTA_PROFILE, updatedAt: stamp }, false);
    const card = (caption: string, drawing: string, color: string) => {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">' +
        '<rect width="800" height="500" fill="' + color + '"/><g fill="none" stroke="#fae7bf" stroke-width="4">' +
        '<rect x="32" y="32" width="736" height="436" stroke-width="1"/>' + drawing +
        '</g><text x="66" y="424" fill="#fae7bf" font-family="serif" font-size="27">' + caption + '</text></svg>';
      return this.writeMedia(decodeMedia('data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')));
    };
    const sample = (category: StoredItem['category'], title: string, originDate: string, originQuote: string,
      media: string): StoredItem => ({
      ...newItem({ category, title, originDate: originDate > today ? today : originDate, originQuote }, now, media),
      isSample: true,
    });
    const kin = sample('kinship', '「妈，下次回家教我做那道红烧带鱼」', '2019-12-25',
      '那年冬至刚过，电话里随口说了一句“下次回来一定跟您学”，挂掉电话后以为下次就是下个月。',
      card('2019.12.25   /   冬至后的那通电话',
        '<path d="M200 214 Q400 310 600 214 Q565 360 400 360 Q235 360 200 214Z M330 191q-30-35 0-65t0-54 M400 191q-30-35 0-65t0-54 M470 191q-30-35 0-65t0-54"/>', '#764332'));
    const opus = sample('opus', '从 waste 目录打捞余生第一件真正的主权作品', '2026-12-25',
      '把原本准备随手花掉的剩余额度，变成不再用“准备充分”逃避核心检验的起点。',
      card('2026.12.25   /   第一件作品',
        '<path d="M210 312V114H347L388 154H590V312Z M242 205H460 M242 245H540 M242 285H380"/>', '#374945'));
    Object.assign(opus, { status: 'slotted', slotIndex: 1,
      firstStepAction: '今晚关机前写下最怕被证伪的核心命题与 14 天最小验证动作',
      killList: '停止同时维护两条退路式的备选支线，砍掉无证伪标准的伪忙基建',
      fearTruth: '害怕全力以赴做出来之后发现它没有想象中惊艳，于是躲在“还在准备”的安全区里',
      falsifiableMilestone: '2027-01-08 前交付可独立运行的第一个真实版本并接受外部检验', reviewDueDate: '2027-01-08' });
    seal(opus, stamp);
    const keys = '<path d="M170 150H630V330H170Z M216 150V330 M262 150V330 M308 150V330 M354 150V330 M400 150V330 M446 150V330 M492 150V330 M538 150V330 M584 150V330"/>';
    const self = sample('self', '那本买了四年一直没翻过第三十页的手稿与旧琴', '2022-04',
      '当时说“等这阵子忙完，改天一定重新捡起来”。',
      card('2022.04   /   停在第三十页', keys + '<path fill="#494440" d="M300 116L485 94L511 270L326 292Z"/>', '#494440'));
    self.status = 'sparked';
    self.firstStepAction = '今晚关掉手机通知，只弹完第一段最初级的十六小节并录下声音';
    self.presentDate = today < '2026-12-25' ? today : '2026-12-25';
    self.presentNote = '生疏得像第一次碰它，指尖发紧，但停滞了一千七百多天的时针终于重新走了一格。';
    self.presentMediaUrl = card('2026.12.25   /   重新响起的十六小节', keys +
      '<path d="M305 125V65L370 52V112 M446 151V330H492V151Z" fill="#e0ad69"/><circle cx="293" cy="125" r="12"/><circle cx="358" cy="112" r="12"/>', '#895938');
    for (const item of [kin, opus, self]) this.saveItem(item);
    for (const [excusePattern, redFlagSignal, hardInterceptor] of [
      ['先把工具链和周边基建打磨完美再碰核心问题', '连续 3 天产出全是配置/整理而没有任何可能失败的核心验证',
        '立即冻结周边整理，24 小时内直接运行最残酷的最小证伪测试'],
      ['等忙完这一阵再给家里打电话', '连续两周只转发消息，没有听到彼此的声音',
        '今晚饭后拨通电话，问清那道菜的第一步并写进手稿'],
    ]) this.saveRule({ id: randomUUID(), isSample: true, createdAt: stamp, excusePattern, redFlagSignal, hardInterceptor });
    this.db.exec("INSERT INTO meta VALUES ('seeded', '1')");
  }
}

function mediaUrls(item: StoredItem) {
  return [item.originMediaUrl, item.presentMediaUrl, ...item.milestones.map(m => m.mediaUrl)];
}

function referencedMedia(items: StoredItem[], notes: FlashNote[] = []) {
  const files = new Set<string>();
  for (const item of items) {
    for (const url of mediaUrls(item)) {
      if (url === null) continue;
      check(typeof url === 'string' && url.startsWith(mediaPrefix) && mediaName.test(url.slice(mediaPrefix.length)));
      files.add(url.slice(mediaPrefix.length));
    }
  }
  for (const note of notes) {
    if (note.mediaUrl === null) continue;
    check(typeof note.mediaUrl === 'string' && note.mediaUrl.startsWith(mediaPrefix) && mediaName.test(note.mediaUrl.slice(mediaPrefix.length)));
    files.add(note.mediaUrl.slice(mediaPrefix.length));
  }
  return files;
}

function isRecord(value: unknown) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function nonempty(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0;
}

function timestamp(value: unknown) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function uniqueId(id: string, seen: Set<string>) {
  check(typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id) && !seen.has(id), '备份中存在无效或重复的编号。');
  seen.add(id);
}

function validateStoredItem(item: StoredItem, today: string, ids: Set<string>) {
  check(isRecord(item) && typeof item.isSample === 'boolean' && categories.includes(item.category)
    && nonempty(item.title) && nonempty(item.originQuote) && timestamp(item.createdAt) && timestamp(item.updatedAt)
    && ['drifting', 'sparked', 'slotted', 'released'].includes(item.status) && Array.isArray(item.verdicts));
  uniqueId(item.id, ids);
  check(parseOriginDateAndElapsed(item.originDate, today).precision === item.originDatePrecision);
  emotion(item.emotionTag);
  confidence(item.confidencePercent);
  check(stopCondition(item.killCriteria) === item.killCriteria);
  check(Array.isArray(item.milestones) && (item.status !== 'drifting' || !item.milestones.length));
  for (const m of item.milestones) {
    check(isRecord(m) && nonempty(m.note) && timestamp(m.createdAt));
    uniqueId(m.id, ids);
    fullDate(m.date, today);
    parseOriginDateAndElapsed(item.originDate, m.date);
  }
  const commitment = [item.killList, item.fearTruth, item.falsifiableMilestone, item.reviewDueDate];
  check([...commitment, item.firstStepAction, item.presentNote, item.releaseNote].every(v => v === null || nonempty(v)));
  if (item.presentDate !== null) {
    fullDate(item.presentDate, today);
    parseOriginDateAndElapsed(item.originDate, item.presentDate);
  }
  if (item.reviewDueDate !== null) fullDate(item.reviewDueDate);
  if (item.status === 'sparked') check(nonempty(item.firstStepAction));
  if (item.status !== 'slotted') check(item.slotIndex === null);
  if (item.status === 'slotted' || item.sealHash !== null) {
    check(nonempty(item.firstStepAction) && commitment.every(nonempty));
  }
  if (item.status === 'released') check(timestamp(item.releasedAt) && nonempty(item.releaseNote));
  else check(item.releasedAt === null && item.releaseNote === null);
  if (item.sealHash === null) {
    check(item.sealedAt === null && !item.verdicts.length);
    return;
  }
  check(['slotted', 'released'].includes(item.status) && timestamp(item.sealedAt)
    && computeItemSealHash(item) === item.sealHash, '承诺的封印指纹不匹配。');
  let previous = item.sealHash;
  for (const entry of item.verdicts) {
    check(isRecord(entry) && timestamp(entry.createdAt) && outcomes.includes(entry.outcome) && nonempty(entry.reflection)
      && entry.itemId === item.id && entry.prevHash === previous && entry.entryHash === computeVerdictHash(entry),
    '裁决链不完整或指纹不匹配。');
    uniqueId(entry.id, ids);
    previous = entry.entryHash;
  }
}
