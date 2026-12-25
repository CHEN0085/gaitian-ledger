import { createHash } from 'node:crypto';
import type {
  ConcreteValidationResult, DatePrecision, QuotaComputation, QuotaProfile,
  RemainderItem, VerdictEntry,
} from './types.ts';

export class LedgerError extends Error {
  statusCode: number;
  code: string;
  flaggedPhrases?: string[];

  constructor(statusCode: number, code: string, message: string, flaggedPhrases?: string[]) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.flaggedPhrases = flaggedPhrases;
  }
}

export function computeQuota(profile: QuotaProfile, occupiedSlots: number): QuotaComputation {
  const { horizonYears, sleepAndSurvivalHoursPerDay: sleep, obligationHoursPerDay: obligations,
    fragmentationTaxPercent: tax, blockHours, blocksPerOpus } = profile;
  if (![horizonYears, sleep, obligations, tax, blockHours, blocksPerOpus].every(Number.isFinite)
      || horizonYears < 0 || sleep < 0 || sleep > 24 || obligations < 0 || obligations > 24
      || tax < 0 || tax > 100 || blockHours <= 0 || blockHours > 24 || blocksPerOpus < 1
      || !Number.isSafeInteger(occupiedSlots) || occupiedSlots < 0) {
    throw new LedgerError(422, 'INVALID_QUOTA', '请检查年限、每日时数、碎片税和每件作品的时间块数。');
  }
  const rawRemainingHoursPerDay = Math.max(0, 24 - sleep - obligations);
  const sovereignHoursPerDay = rawRemainingHoursPerDay * (1 - tax / 100);
  const sovereignBlocksPerWeek = sovereignHoursPerDay * 7 / blockHours;
  const totalSovereignBlocks = Math.max(0, Math.floor(sovereignBlocksPerWeek * 52.1775 * horizonYears));
  const totalOpusSlots = Math.max(1, Math.floor(totalSovereignBlocks / blocksPerOpus));
  const secondsPerBlock = Math.round(blockHours * 3600);
  const secondsPerOpus = Math.round(blocksPerOpus * blockHours * 3600);
  if (secondsPerBlock < 1 || ![totalSovereignBlocks, secondsPerOpus].every(Number.isSafeInteger)) {
    throw new LedgerError(422, 'INVALID_QUOTA', '时间块或总额度超出可计算范围。');
  }
  return { rawRemainingHoursPerDay, sovereignHoursPerDay, sovereignBlocksPerWeek,
    totalSovereignBlocks, totalOpusSlots, occupiedSlots, freeSlots: Math.max(0, totalOpusSlots - occupiedSlots),
    secondsPerBlock, secondsPerOpus };
}

function invalidDate(): never {
  throw new LedgerError(422, 'INVALID_DATE', '请输入真实的日历日期，回忆和现实记录不能晚于今天。');
}

function midnight(ymd: string): number {
  if (typeof ymd !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) invalidDate();
  const [year, month, day] = ymd.split('-').map(Number);
  // setUTCFullYear also handles years 0001–0099 without Date.UTC's 1900 offset.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (!year || date.toISOString().slice(0, 10) !== ymd) invalidDate();
  return date.getTime();
}

export function parseOriginDateAndElapsed(originDate: string, todayYmd: string): {
  normalizedDate: string; precision: DatePrecision; elapsedDays: number; isApproximateElapsed: boolean;
} {
  const today = midnight(todayYmd);
  if (typeof originDate !== 'string' || !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(originDate)) invalidDate();
  const precision = originDate.length === 4 ? 'year' : originDate.length === 7 ? 'month' : 'day';
  let normalizedDate = originDate + (precision === 'year' ? '-07-01' : precision === 'month' ? '-15' : '');
  if (precision !== 'day' && todayYmd.startsWith(originDate) && normalizedDate > todayYmd) {
    normalizedDate = todayYmd;
  }
  const elapsedDays = (today - midnight(normalizedDate)) / 86_400_000;
  if (elapsedDays < 0) invalidDate();
  return { normalizedDate, precision, elapsedDays, isApproximateElapsed: precision !== 'day' };
}

const vaguePhrases = ['改天', '下次再', '以后多', '以后要', '多努力', '更努力', '更专注', '注意心态',
  '调整心态', '尽量坚持', '好好努力', '顺其自然', '看情况吧', '有空再'];

export function validateConcreteText(text: string, fieldLabel: string, minLen = 6): ConcreteValidationResult {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  const flaggedPhrases = vaguePhrases.filter(phrase => trimmed.includes(phrase));
  if (flaggedPhrases.length || [...trimmed].length < minLen) {
    const problem = flaggedPhrases.length ? '含有空泛承诺「' + flaggedPhrases.join('、') + '」' : '至少需要 ' + minLen + ' 个字';
    return { ok: false, flaggedPhrases, reason: fieldLabel + problem +
      '。没有可核对的行动，口号很快又会落回 waste。请写明时间、对象和能观察到的具体动作。' };
  }
  return { ok: true };
}

// These three pure functions are also embedded verbatim in the offline verifier.
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(v => canonicalJson(v) ?? 'null').join(',') + ']';
  const record = value as Record<string, unknown>;
  return '{' + Object.keys(record).sort().filter(k => record[k] !== undefined)
    .map(k => JSON.stringify(k) + ':' + canonicalJson(record[k])).join(',') + '}';
}

type Commitment = Pick<RemainderItem, 'id' | 'title' | 'originDate' | 'originQuote' | 'firstStepAction'
  | 'killList' | 'fearTruth' | 'falsifiableMilestone' | 'reviewDueDate' | 'sealedAt'>
  & Partial<Pick<RemainderItem, 'confidencePercent' | 'killCriteria'>>;
type Verdict = Pick<VerdictEntry, 'itemId' | 'createdAt' | 'outcome' | 'reflection' | 'prevHash'>;

export function sealPayload(item: Commitment) {
  const { id, title, originDate, originQuote, firstStepAction, killList, fearTruth,
    falsifiableMilestone, reviewDueDate, sealedAt } = item;
  return { id, title, originDate, originQuote, firstStepAction, killList, fearTruth,
    falsifiableMilestone, reviewDueDate, sealedAt,
    ...(item.confidencePercent != null ? { confidencePercent: item.confidencePercent } : {}),
    ...(item.killCriteria != null ? { killCriteria: item.killCriteria } : {}) };
}

export function verdictPayload(entry: Verdict) {
  const { itemId, createdAt, outcome, reflection, prevHash } = entry;
  return { itemId, createdAt, outcome, reflection, prevHash };
}

export function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

export function computeItemSealHash(item: Commitment): string {
  return sha256(canonicalJson(sealPayload(item)));
}

export function computeVerdictHash(entry: Verdict): string {
  return sha256(canonicalJson(verdictPayload(entry)));
}

function escapeIcs(text: string): string {
  return text.replace(/[\\,;]/g, '\\$&').replace(/\r\n?|\n/g, '\\n');
}

function foldIcs(line: string): string {
  let bytes = 0;
  let result = '';
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) {
      result += '\r\n ';
      bytes = 1;
    }
    result += char;
    bytes += size;
  }
  return result;
}

export function buildWakeupIcs(item: RemainderItem): string {
  if (!item.reviewDueDate) throw new LedgerError(422, 'NO_REVIEW_DATE', '请先设定复盘日期。');
  midnight(item.reviewDueDate);
  const stamp = new Date(item.sealedAt ?? item.updatedAt).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const description = ['当年的话：' + item.originQuote, '恐惧：' + (item.fearTruth ?? ''),
    '证伪标准：' + (item.falsifiableMilestone ?? ''), 'SHA-256: ' + (item.sealHash ?? 'UNSEALED')].join('\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Remainder//Wakeup//ZH', 'BEGIN:VEVENT',
    'UID:' + escapeIcs(item.id) + '@remainder.local', 'DTSTAMP:' + stamp,
    'DTSTART;VALUE=DATE:' + item.reviewDueDate.replaceAll('-', ''),
    'SUMMARY:' + escapeIcs('【余生账本唤醒】' + item.title), 'DESCRIPTION:' + escapeIcs(description),
    'END:VEVENT', 'END:VCALENDAR', ''].map(foldIcs).join('\r\n');
}
