import { parseDate } from './domain.ts';
import { notionTrackerId } from './notion-tracker.ts';
import type { Frequency, Goal, Occurrence, PlannerState } from './types.ts';

/** Shared wire shape; this module never imports server credentials or services. */
export interface NotionImportOccurrence {
  id: string;
  title: string;
  date: string;
  done: boolean;
  frequency: Frequency;
  goal?: string;
  pageId: string;
  dataSourceId: string;
}
export interface DraftNotionOccurrence extends NotionImportOccurrence { enabled: boolean }
export interface DraftNotionImport {
  trackerId: string;
  importedAt: string;
  occurrences: DraftNotionOccurrence[];
  warnings: string[];
}
type NotionDraft = { references: { notion: string }; notionImport?: DraftNotionImport };
export const MAX_NOTION_DRAFT_OCCURRENCES = 20_000;
const normalizedTitle = (title: string) => title.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max = 20_000): value is string => typeof value === 'string' && value.length <= max;
const compactId = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return;
  const compact = value.replaceAll('-', '').toLowerCase();
  return /^[a-f0-9]{32}$/.test(compact) ? compact : undefined;
};
const canonicalId = (value: string) => {
  const id = compactId(value)!;
  return `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
};
const validDate = (value: unknown): value is string => {
  if (!text(value, 10)) return false;
  try { parseDate(value); return true; } catch { return false; }
};
const validTimestamp = (value: unknown): value is string => text(value, 50) &&
  /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
function isImportOccurrence(value: unknown): value is NotionImportOccurrence {
  return record(value) && !!compactId(value.pageId) && !!compactId(value.dataSourceId) &&
    text(value.id, 200) && value.id === `notion:${value.pageId}` &&
    text(value.title) && !!value.title.trim() && validDate(value.date) &&
    typeof value.done === 'boolean' && ['daily', 'weekly', 'monthly'].includes(value.frequency as string) &&
    (value.goal === undefined || text(value.goal));
}
export function isDraftNotionImport(value: unknown): value is DraftNotionImport {
  if (!record(value) || !text(value.trackerId, 32) || !/^[a-f0-9]{32}$/.test(value.trackerId) ||
    !validTimestamp(value.importedAt) || !Array.isArray(value.occurrences) ||
    value.occurrences.length > MAX_NOTION_DRAFT_OCCURRENCES ||
    !value.occurrences.every(row => isImportOccurrence(row) && record(row) && typeof row.enabled === 'boolean') ||
    !Array.isArray(value.warnings) || value.warnings.length > 2_000 || !value.warnings.every(w => text(w))) return false;
  return new Set(value.occurrences.map(row => compactId(row.pageId))).size === value.occurrences.length;
}

/** Stage a read-only preview. Re-reading the same tracker preserves explicit exclusions. */
export function stageNotionImport(
  trackerUrl: string, rows: readonly NotionImportOccurrence[], warnings: readonly string[] = [],
  previous?: DraftNotionImport, importedAt = new Date().toISOString(),
): DraftNotionImport {
  const trackerId = notionTrackerId(trackerUrl);
  if (!trackerId) throw new Error('Add your copied Notion tracker link before importing.');
  if (!validTimestamp(importedAt) || !Array.isArray(rows) || rows.length > MAX_NOTION_DRAFT_OCCURRENCES)
    throw new Error(`Import up to ${MAX_NOTION_DRAFT_OCCURRENCES.toLocaleString()} dated Notion tasks at a time.`);
  if (warnings.length > 2_000 || !warnings.every(w => text(w))) throw new Error('The Notion import returned an invalid warning. Please try again.');
  const selected = new Map(previous?.trackerId === trackerId
    ? previous.occurrences.map(row => [compactId(row.pageId), row.enabled]) : []);
  const unique = new Map<string, DraftNotionOccurrence>();
  for (const row of rows) {
    if (!isImportOccurrence(row)) throw new Error('Notion returned an incomplete habit. Re-import the tracker before continuing.');
    const pageId = canonicalId(row.pageId);
    unique.set(pageId, {
      id: `notion:${pageId}`, pageId, dataSourceId: canonicalId(row.dataSourceId),
      title: row.title.trim(), date: row.date, done: row.done, frequency: row.frequency,
      ...(row.goal?.trim() ? { goal: row.goal.trim() } : {}),
      enabled: selected.get(compactId(pageId)) ?? true,
    });
  }
  return { trackerId, importedAt, occurrences: [...unique.values()], warnings: [...new Set(warnings)] };
}
export function currentNotionImport(draft: NotionDraft): DraftNotionImport | undefined {
  const imported = draft.notionImport;
  return imported && notionTrackerId(draft.references.notion) === imported.trackerId ? imported : undefined;
}
export function selectedNotionOccurrences(draft: NotionDraft): DraftNotionOccurrence[] {
  return currentNotionImport(draft)?.occurrences.filter(row => row.enabled) || [];
}

/** Prepare an atomic merge; confirming dated rows never invents a repeating habit. */
export function prepareNotionDraftMerge(
  state: PlannerState, draft: NotionDraft, desiredGoals: Goal[],
): { goals: Goal[]; occurrences: Record<string, Occurrence> } {
  const imported = currentNotionImport(draft);
  const goals = [...desiredGoals];
  const occurrences = { ...state.occurrences };
  if (!imported) return { goals, occurrences };
  // A retry may exclude an already-saved task. Its history still owns its goal.
  for (const prior of Object.values(occurrences)) if (prior.notionPageId && prior.goalId) {
    const goal = state.goals.find(item => item.id === prior.goalId);
    if (goal && !goals.some(item => item.id === goal.id)) goals.push(goal);
  }
  const existingPages = new Map(Object.values(occurrences).filter(o => o.notionPageId).map(o => [compactId(o.notionPageId), o]));
  function goalFor(title?: string): string | undefined {
    if (!title?.trim()) return;
    const name = normalizedTitle(title);
    const matching = goals.find(goal => normalizedTitle(goal.title) === name) || state.goals.find(goal => normalizedTitle(goal.title) === name);
    if (matching) {
      if (!goals.some(goal => goal.id === matching.id)) goals.push(matching);
      return matching.id;
    }
    // Stable identifiers let a failed final save be retried without duplicate goals.
    let a = 2166136261, b = 2246822519;
    for (let index = 0; index < name.length; index++) {
      a = Math.imul(a ^ name.charCodeAt(index), 16777619);
      b = Math.imul(b ^ name.charCodeAt(index), 3266489917);
    }
    const base = `notion-goal:${(a >>> 0).toString(16)}:${(b >>> 0).toString(16)}`;
    let id = base, suffix = 0;
    while ([...state.goals, ...goals].some(goal => goal.id === id)) id = `${base}:${++suffix}`;
    goals.push({ id, title: title.trim(), why: '' });
    return id;
  }
  for (const row of imported.occurrences.filter(row => row.enabled)) {
    const prior = existingPages.get(compactId(row.pageId));
    if (prior && (compactId(prior.notionDataSourceId) !== compactId(row.dataSourceId) || prior.date !== row.date))
      throw new Error('A Notion task moved or changed dates after an earlier import. Review that task in your saved calendar before importing it again.');
    if (prior && (prior.notionSync === 'pending' || prior.notionSync === 'error' || Date.parse(prior.updatedAt) > Date.parse(imported.importedAt))) {
      occurrences[prior.id] = { ...prior, notionTrackerId: imported.trackerId };
      continue;
    }
    const id = prior?.id || row.id;
    if (!prior && Object.hasOwn(occurrences, id)) throw new Error('This Notion task conflicts with an existing calendar item. Your saved calendar has not changed.');
    const goalId = prior?.goalId || goalFor(row.goal);
    occurrences[id] = {
      id, title: row.title, date: row.date, frequency: row.frequency,
      status: prior?.status === 'small' && !row.done ? 'small' : row.done ? 'done' : 'todo',
      updatedAt: imported.importedAt, notionPageId: row.pageId,
      notionDataSourceId: row.dataSourceId, notionTrackerId: imported.trackerId, notionSync: 'synced',
      ...(prior?.smallVersion ? { smallVersion: prior.smallVersion } : {}),
      ...(prior?.cue ? { cue: prior.cue } : {}),
      ...(goalId ? { goalId } : {}),
    };
  }
  return { goals, occurrences };
}
