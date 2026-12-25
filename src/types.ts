export type DatePrecision = 'day' | 'month' | 'year';

export type ItemCategory = 'kinship' | 'opus' | 'self' | 'bond';

export type ItemStatus = 'drifting' | 'sparked' | 'slotted' | 'released';

export type VerdictOutcome = 'fulfilled' | 'pivoted' | 'honest_miss';

export interface QuotaProfile {
  horizonYears: number;
  sleepAndSurvivalHoursPerDay: number;
  obligationHoursPerDay: number;
  fragmentationTaxPercent: number;
  blockHours: number;
  blocksPerOpus: number;
  updatedAt: string;
}

export interface QuotaComputation {
  rawRemainingHoursPerDay: number;
  sovereignHoursPerDay: number;
  sovereignBlocksPerWeek: number;
  totalSovereignBlocks: number;
  totalOpusSlots: number;
  occupiedSlots: number;
  freeSlots: number;
  secondsPerBlock: number;
  secondsPerOpus: number;
}

export interface VerdictEntry {
  id: string;
  itemId: string;
  createdAt: string;
  outcome: VerdictOutcome;
  reflection: string;
  prevHash: string;
  entryHash: string;
}

export interface RemainderItem {
  id: string;
  isSample: boolean;
  category: ItemCategory;
  title: string;
  originDate: string;
  originDatePrecision: DatePrecision;
  originQuote: string;
  originMediaUrl: string | null;
  status: ItemStatus;
  slotIndex: number | null;
  firstStepAction: string | null;
  presentNote: string | null;
  presentDate: string | null;
  presentMediaUrl: string | null;
  killList: string | null;
  fearTruth: string | null;
  falsifiableMilestone: string | null;
  reviewDueDate: string | null;
  releaseNote: string | null;
  releasedAt: string | null;
  sealHash: string | null;
  sealedAt: string | null;
  createdAt: string;
  updatedAt: string;
  elapsedDays: number;
  isApproximateElapsed: boolean;
  verdicts: VerdictEntry[];
}

export interface AntiDeceptionRule {
  id: string;
  isSample: boolean;
  excusePattern: string;
  redFlagSignal: string;
  hardInterceptor: string;
  createdAt: string;
}

export interface ConcreteValidationResult {
  ok: boolean;
  reason?: string;
  flaggedPhrases?: string[];
}

export interface LedgerStateResponse {
  serverToday: string;
  profile: QuotaProfile;
  computation: QuotaComputation;
  items: RemainderItem[];
  rules: AntiDeceptionRule[];
}

export interface CreateItemInput {
  category: ItemCategory;
  title: string;
  originDate: string;
  originQuote: string;
  originMediaDataUrl?: string | null;
}

export interface SparkItemInput {
  firstStepAction: string;
  presentNote?: string | null;
  presentDate?: string | null;
  presentMediaDataUrl?: string | null;
}

export interface SlotItemInput {
  slotIndex?: number;
  firstStepAction: string;
  killList: string;
  fearTruth: string;
  falsifiableMilestone: string;
  reviewDueDate: string;
  acknowledgedRuleIds: string[];
  sealNow?: boolean;
}

export interface ReleaseItemInput {
  releaseNote: string;
}

export interface CreateVerdictInput {
  outcome: VerdictOutcome;
  reflection: string;
}

export interface CreateRuleInput {
  excusePattern: string;
  redFlagSignal: string;
  hardInterceptor: string;
}

export interface BackupBundle {
  schemaVersion: 1;
  exportedAt: string;
  bundleHash: string;
  profile: QuotaProfile;
  items: Array<Omit<RemainderItem, 'elapsedDays' | 'isApproximateElapsed'>>;
  rules: AntiDeceptionRule[];
  mediaBlobs: Record<string, { mimeType: string; base64: string }>;
}

export const DEFAULT_QUOTA_PROFILE: Omit<QuotaProfile, 'updatedAt'> = {
  horizonYears: 15,
  sleepAndSurvivalHoursPerDay: 11.5,
  obligationHoursPerDay: 7.5,
  fragmentationTaxPercent: 65,
  blockHours: 2.5,
  blocksPerOpus: 220,
};
