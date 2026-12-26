export type DatePrecision = 'day' | 'month' | 'year';

export type ItemCategory = 'kinship' | 'opus' | 'self' | 'bond';

export type ItemStatus = 'drifting' | 'sparked' | 'slotted' | 'released';

export type VerdictOutcome = 'fulfilled' | 'pivoted' | 'honest_miss';

export type EmotionTag =
  | 'perfectionism'
  | 'overwhelm'
  | 'awkwardness'
  | 'waiting_perfect_time'
  | 'low_energy';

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

export interface MilestoneEntry {
  id: string;
  date: string;
  note: string;
  mediaUrl: string | null;
  createdAt: string;
}

export interface DailyTask {
  id: string;
  title: string;
  scheduledDate: string | null;
  isPriority: boolean;
  completedAt: string | null;
  completedDate: string | null;
  focusMinutes: number;
  sourceItemId: string | null;
  sourceNoteId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FlashNote {
  id: string;
  content: string;
  tags: string[];
  mediaUrl: string | null;
  pinned: boolean;
  date: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateDailyTaskInput {
  title: string;
  scheduledDate?: string | null;
  isPriority?: boolean;
  sourceItemId?: string | null;
  sourceNoteId?: string | null;
}

export interface UpdateDailyTaskInput {
  title?: string;
  scheduledDate?: string | null;
  isPriority?: boolean;
  completed?: boolean;
  addFocusMinutes?: number;
}

export interface RolloverTasksInput {
  action: 'today' | 'inbox';
}

export interface CreateFlashNoteInput {
  content?: string;
  mediaDataUrl?: string | null;
  pinned?: boolean;
  date?: string;
}

export interface UpdateFlashNoteInput {
  content?: string;
  mediaDataUrl?: string | null;
  pinned?: boolean;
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
  emotionTag: EmotionTag | null;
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
  confidencePercent: number | null;
  killCriteria: string | null;
  releaseNote: string | null;
  releasedAt: string | null;
  sealHash: string | null;
  sealedAt: string | null;
  createdAt: string;
  updatedAt: string;
  elapsedDays: number;
  isApproximateElapsed: boolean;
  verdicts: VerdictEntry[];
  milestones: MilestoneEntry[];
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
  dailyTasks: DailyTask[];
  notes: FlashNote[];
}

export interface CreateItemInput {
  category: ItemCategory;
  title: string;
  originDate: string;
  originQuote: string;
  emotionTag?: EmotionTag | null;
  originMediaDataUrl?: string | null;
}

export interface UpdateDraftInput {
  category?: ItemCategory;
  title?: string;
  originDate?: string;
  originQuote?: string;
  emotionTag?: EmotionTag | null;
  originMediaDataUrl?: string | null;
}

export interface SparkItemInput {
  intent?: 'plan' | 'complete';
  firstStepAction?: string;
  reviewDueDate?: string | null;
  presentNote?: string | null;
  presentDate?: string;
  presentMediaDataUrl?: string | null;
  emotionTag?: EmotionTag | null;
}

export interface SlotItemInput {
  slotIndex?: number;
  firstStepAction: string;
  killList: string;
  fearTruth: string;
  falsifiableMilestone: string;
  reviewDueDate: string;
  confidencePercent?: number | null;
  killCriteria?: string | null;
  acknowledgedRuleIds: string[];
  sealNow?: boolean;
}

export interface CreateAndSlotInput extends CreateItemInput, SlotItemInput {}

export interface CreateMilestoneInput {
  date?: string;
  note: string;
  mediaDataUrl?: string | null;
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

export interface MarkdownExportResult {
  exportDir: string;
  fileCount: number;
  files: string[];
}

export interface BackupBundle {
  schemaVersion: 1;
  exportedAt: string;
  bundleHash: string;
  profile: QuotaProfile;
  items: Array<Omit<RemainderItem, 'elapsedDays' | 'isApproximateElapsed'>>;
  rules: AntiDeceptionRule[];
  dailyTasks?: DailyTask[];
  notes?: FlashNote[];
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
