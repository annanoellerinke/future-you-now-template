export type Frequency = "daily" | "weekly" | "monthly";
export type Completion = "todo" | "small" | "done";
export interface CalendarPalette {
  accent: string;
  red: string;
  ink: string;
  paper: string;
}
export interface Goal {
  id: string;
  title: string;
  why: string;
}
export interface Habit {
  id: string;
  /** Versions share one calendar entry per date. An original habit is its own series. */
  seriesId?: string;
  /** Inclusive breaks, retained so revisiting an earlier month never creates missed days. */
  pauses?: { from: string; through: string }[];
  title: string;
  goalId?: string;
  frequency: Frequency;
  weekdays: number[];
  monthDay: number;
  startDate: string;
  endDate?: string;
  smallVersion?: string;
  cue?: string;
  /** Flexible weekly frequency, counted once per distinct day. */
  weeklyTarget?: number;
}
export interface Occurrence {
  id: string;
  habitId?: string;
  title: string;
  date: string;
  frequency: Frequency;
  smallVersion?: string;
  cue?: string;
  /** Snapshot of a flexible weekly target when this date was recorded. */
  weeklyTarget?: number;
  goalId?: string;
  status: Completion;
  updatedAt: string;
  notionPageId?: string;
  notionDataSourceId?: string;
  /** Copied tracker URL ID confirmed when this row was imported. */
  notionTrackerId?: string;
  notionSync?: "pending" | "synced" | "error";
  notionError?: string;
}
export interface Photo {
  id: string;
  src: string;
  alt: string;
  goalId?: string;
  favorite: boolean;
  sourceUrl?: string;
  crop?: {
    x: number;
    y: number;
    width: number;
    height: number;
    sourceWidth: number;
    sourceHeight: number;
  };
}
export interface Milestone {
  id: string;
  goalId: string;
  month: string;
  title: string;
  done: boolean;
  habitIds: string[];
  targetDate?: string;
}
export interface Reflection {
  enjoyed: string;
  progress: string;
  adjust: string;
}
export interface OnboardingBatch {
  goalIds: string[];
  habitIds: string[];
  photoIds: string[];
  milestoneIds: string[];
  /** Imported tasks created by this batch; an old retry cannot restore deletions. */
  notionOccurrenceIds?: string[];
  /** Fingerprints avoid copying original image bytes into bookkeeping. */
  photoSources: Record<string, string>;
  lastApplied?: {
    goals: Record<string, string>;
    habits: Record<string, string>;
    photos: Record<string, string>;
    milestones: Record<string, string>;
  };
  intention?: { month: string; value: string };
  /** Only fields that were empty before this draft may follow its retries. */
  profile?: {
    startDate?: string;
    firstMonth?: string;
    idealDay?: string;
    notion?: string;
    pinterest?: string;
  };
}
export interface PlannerState {
  version: 1;
  assets?: Record<string, string>;
  onboardingBatches?: Record<string, OnboardingBatch>;
  profile: {
    name: string;
    onboarded: boolean;
    photoCount: 2 | 3 | 4;
    palette?: CalendarPalette;
    timezone?: string;
    startDate?: string;
    firstMonth?: string;
    idealDay?: string;
    referenceLinks?: { notion?: string; pinterest?: string };
    reviewedMonths?: string[];
  };
  intentions: Record<string, string>;
  goals: Goal[];
  habits: Habit[];
  occurrences: Record<string, Occurrence>;
  notes: Record<string, string>;
  reflections: Record<string, Reflection>;
  milestones: Milestone[];
  photos: Photo[];
  dailyPhotoIds: Record<string, string[]>;
  pinterestBoardId?: string;
}
export interface PinterestPin {
  id: string;
  url: string;
  imageUrl: string;
  alt: string;
}
