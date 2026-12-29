import type { Goal, Habit, Photo, PlannerState } from './types.ts';
import { firstPlannedDate, isFlexibleWeeklyOccurrence, localDate, occurrencesForDate, parseDate, photoIdsForDate, uid, weeklyProgressForDate } from './domain.ts';
import { notionTrackerId } from './notion-tracker.ts';
import { isDraftNotionImport, prepareNotionDraftMerge, selectedNotionOccurrences, type DraftNotionImport } from './onboarding-notion.ts';

export type OnboardingStep = 'welcome' | 'path' | 'assets' | 'day' | 'goals' | 'habits' | 'review' | 'photos' | 'month' | 'save';
export type Palette = { accent: string; red: string; ink: string; paper: string };
const originalPalette: Palette = { accent: '#10399B', red: '#9E2423', ink: '#3E2A1E', paper: '#F5EDDF' };
export const defaultPalette: Palette = { accent: '#191815', ink: '#191815', red: '#BC392C', paper: '#F7F4ED' };
/** Display the new defaults without rewriting stored palettes or overriding a single custom swatch. */
export function displayPalette(saved?: Palette): Palette {
  const original = !saved || (Object.keys(originalPalette) as (keyof Palette)[]).every(
    key => saved[key].toUpperCase() === originalPalette[key],
  );
  return original ? { ...defaultPalette } : { ...saved };
}
export interface DraftHabit extends Omit<Habit, 'frequency' | 'startDate'> {
  frequency: Habit['frequency'] | '';
  startDate?: string;
  enabled: boolean;
}
export interface OnboardingDraft {
  version: 1;
  id: string;
  step: OnboardingStep;
  path: 'completed' | 'mini' | null;
  day: string;
  goals: Goal[];
  habits: DraftHabit[];
  photos: Photo[];
  documents: Array<{ id: string; name: string; text: string }>;
  warnings: string[];
  intakeTab?: 'text' | 'notion' | 'pinterest';
  pendingNotes?: string;
  references: { notion: string; pinterest: string };
  /** Read-only Notion results stay in the draft until the user confirms the plan. */
  notionImport?: DraftNotionImport;
  /** Explicit acknowledgement that a supplied link has not imported its tasks. */
  notionImportSkipped?: boolean;
  photoCount: 2 | 3 | 4;
  palette: Palette;
  month: string;
  startDate: string;
  timezone: string;
  intention: string;
  milestone: { enabled: boolean; title: string; goalId: string; targetDate: string };
  saving: 'browser' | 'cloud';
  completed?: boolean;
}
export const steps: OnboardingStep[] = ['welcome', 'path', 'assets', 'day', 'goals', 'habits', 'review', 'photos', 'month', 'save'];
export function createDraftHabit(goalId?: string): DraftHabit {
  return { id: uid(), title: '', goalId, frequency: '', weekdays: [], monthDay: 1, enabled: true };
}
export function createOnboardingDraft(today = localDate()): OnboardingDraft {
  return {
    version: 1, id: uid(), step: 'welcome', path: null, day: '', goals: [], habits: [], photos: [], documents: [], warnings: [],
    references: { notion: '', pinterest: '' }, photoCount: 3, palette: { ...defaultPalette }, month: today.slice(0, 7), startDate: today,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', intention: '',
    milestone: { enabled: false, title: '', goalId: '', targetDate: '' }, saving: 'browser',
  };
}
const isDate = (v: string) => { try { parseDate(v); return true; } catch { return false; } };
const hex = /^#[0-9a-f]{6}$/i;
function luminance(color: string) {
  const c = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
}
export function contrastRatio(a: string, b: string) {
  if (!hex.test(a) || !hex.test(b)) return 0;
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}
export function paletteErrors(p: Palette): string[] {
  if (!Object.values(p).every(v => hex.test(v))) return ['Choose a valid six-digit color for each swatch.'];
  if (['accent', 'red', 'ink'].some(key => contrastRatio(p[key as keyof Palette], p.paper) < 4.5))
    return ['Choose darker text colors or a lighter paper color so all text stays readable.'];
  return [];
}
export function safeReference(value: string, provider: 'notion' | 'pinterest') {
  if (!value.trim()) return true;
  try {
    const u = new URL(value.trim());
    return u.protocol === 'https:' && !u.username && !u.password && (provider === 'notion'
      ? !!notionTrackerId(value)
      : /(^|\.)(pinterest\.(com|co\.uk|com\.au|ca|fr|de|es|it|jp)|pin\.it)$/.test(u.hostname));
  } catch { return false; }
}
export function validateDraftStep(d: OnboardingDraft, step: OnboardingStep): string[] {
  const errors: string[] = [];
  if (step === 'day' && !d.day.trim()) errors.push('Describe a little of your ordinary day to continue. A few sentences are enough.');
  if (step === 'goals' || step === 'review' || step === 'save') {
    if (!d.goals.some(g => g.title.trim()) && !selectedNotionOccurrences(d).length) {
      if (step === 'goals') errors.push('Add at least one goal to begin.');
      else if (!d.habits.some(h => h.enabled)) errors.push('Add a habit or a goal to begin.');
    }
    if (d.goals.filter(g => g.title.trim()).length > 100) errors.push('Keep up to 100 goals in this plan.');
  }
  if (['habits', 'review', 'save'].includes(step)) {
    const goals = new Set(d.goals.filter(g => g.title.trim()).map(g => g.id));
    for (const h of d.habits.filter(h => h.enabled)) {
      if (!h.title.trim()) { errors.push('Write an action for each included habit, or leave that habit out for now.'); continue; }
      if (h.goalId && !goals.has(h.goalId)) errors.push(`Choose a goal for “${h.title}”, or leave it unassigned.`);
      if (!h.frequency) errors.push(`Choose how often to do “${h.title}”, or leave it out for now.`);
      if (h.frequency === 'weekly' && !h.weeklyTarget && !h.weekdays.length) errors.push(`Choose days for “${h.title}”.`);
      if (h.weeklyTarget !== undefined && (h.frequency !== 'weekly' || !Number.isInteger(h.weeklyTarget) || h.weeklyTarget < 1 || h.weeklyTarget > 7 || h.weekdays.length > 0)) errors.push(`Choose 1–7 days per week for “${h.title}”.`);
      if (h.frequency === 'monthly' && (!Number.isInteger(h.monthDay) || h.monthDay < 1 || h.monthDay > 31)) errors.push(`Choose a monthly date for “${h.title}”.`);
      if (h.weekdays.some(n => !Number.isInteger(n) || n < 0 || n > 6)) errors.push(`Choose valid weekdays for “${h.title}”.`);
    }
  }
  if (['assets', 'review', 'save'].includes(step) && d.pendingNotes?.trim())
    errors.push('Open Paste text and add your notes or clear them to continue.');
  if (step === 'assets' || step === 'photos' || step === 'save') {
    if (!safeReference(d.references.notion, 'notion')) errors.push('Use the copied https Notion tracker link, including its page or database ID.');
    if (!safeReference(d.references.pinterest, 'pinterest')) errors.push('Use an https Pinterest or pin.it link.');
  }
  if ((step === 'assets' || step === 'save') && notionTrackerId(d.references.notion) &&
    !selectedNotionOccurrences(d).length && !d.notionImportSkipped)
    errors.push('Import your Notion tracker, or choose to continue without importing it.');
  if (step === 'photos' || step === 'save') errors.push(...paletteErrors(d.palette));
  if (step === 'month' || step === 'save') {
    if (!isDate(d.startDate)) errors.push('Choose a real start date.');
    if (!isDate(`${d.month}-01`) || d.startDate.slice(0, 7) !== d.month) errors.push('Your first month must contain your start date.');
    try { new Intl.DateTimeFormat('en-US', { timeZone: d.timezone }).format(); } catch { errors.push('Choose a valid time zone.'); }
    if (d.milestone.enabled) {
      if (!d.milestone.title.trim()) errors.push('Describe your milestone, or remove it for now.');
      if (!d.goals.some(g => g.id === d.milestone.goalId && g.title.trim())) errors.push('Link your milestone to a goal.');
      if (!isDate(d.milestone.targetDate) || d.milestone.targetDate.slice(0, 7) !== d.month || d.milestone.targetDate < d.startDate) errors.push('Choose a milestone date within your first month, on or after your start date.');
    }
  }
  return [...new Set(errors)];
}

function scheduledHabits(d: OnboardingDraft): Habit[] {
  return d.habits.filter(h => h.enabled && h.title.trim() && h.frequency).map(({ enabled: _enabled, ...h }) => ({
    ...h, title: h.title.trim(), frequency: h.frequency as Habit['frequency'], startDate: d.startDate,
    monthDay: h.frequency !== 'monthly' && (!Number.isInteger(h.monthDay) || h.monthDay < 1 || h.monthDay > 31) ? 1 : h.monthDay,
  }));
}

export function firstDraftDate(d: OnboardingDraft) {
  const dates = scheduledHabits(d).map(h => firstPlannedDate(h));
  for (const row of selectedNotionOccurrences(d)) if (row.date >= d.startDate) dates.push(row.date);
  return dates.filter((date): date is string => !!date).sort()[0];
}

export function openingDate(d: OnboardingDraft, today = localDate(new Date(), d.timezone)) {
  return d.startDate > today ? firstDraftDate(d) || d.startDate : today;
}

/** Use the calendar's own scheduling and photo selection without writing the draft
 * or fingerprinting every full-size image on every change to the preview. */
export function onboardingPreview(state: PlannerState, d: OnboardingDraft, today?: string) {
  const date = openingDate(d, today);
  parseDate(date);
  const previous = state.onboardingBatches?.[d.id];
  function project<T extends { id: string }>(saved: T[], proposed: T[], owned: string[] = []) {
    const ids = new Set(owned);
    const result = new Map(saved.filter(row => !ids.has(row.id)).map(row => [row.id, row]));
    for (const item of proposed) if (!result.has(item.id)) result.set(item.id, item);
    return [...result.values()];
  }
  const preview = {
    ...state,
    profile: { ...state.profile, photoCount: d.photoCount },
    habits: project(state.habits, scheduledHabits(d), previous?.habitIds),
    photos: project(state.photos, d.photos, previous?.photoIds),
    occurrences: prepareNotionDraftMerge(state, d, d.goals.filter(g => g.title.trim())).occurrences,
  };
  const photos = new Map(preview.photos.map(photo => [photo.id, photo]));
  return {
    date,
    habits: occurrencesForDate(preview, date).filter(row => !isFlexibleWeeklyOccurrence(row)),
    flexible: weeklyProgressForDate(preview, date),
    photos: photoIdsForDate(preview, date).map(id => photos.get(id)!),
  };
}

// A draft may be retried after its device save succeeded but its cloud save failed.
// Persist ownership so retries can revise this batch without claiming older records.
export function applyOnboardingDraft(state: PlannerState, d: OnboardingDraft): void {
  if (!isOnboardingDraft(d)) throw new Error('This planning draft could not be read. Your calendar has not changed.');
  const errors = validateDraftStep(d, 'save');
  if (errors.length) throw new Error(errors[0]);
  const previous = state.onboardingBatches && Object.hasOwn(state.onboardingBatches, d.id)
    ? state.onboardingBatches[d.id] : undefined;
  if (previous?.notionOccurrenceIds?.some(id => !Object.hasOwn(state.occurrences, id)))
    throw new Error('An imported Notion task was deleted after this draft was applied. This older draft cannot restore it. Start a new import if you want to add it again.');
  const ownedGoals = new Set(previous?.goalIds || []);
  const ownedHabits = new Set(previous?.habitIds || []);
  const ownedPhotos = new Set(previous?.photoIds || []);
  const ownedMilestones = new Set(previous?.milestoneIds || []);
  const recorded = Object.values(state.occurrences);
  const protectedHabits = new Set(recorded.flatMap(o => o.habitId ? [o.habitId] : []));
  const protectedGoals = new Set(recorded.flatMap(o => o.goalId ? [o.goalId] : []));
  const protectedPhotos = new Set(Object.values(state.dailyPhotoIds).flat());
  for (const h of state.habits) if (!ownedHabits.has(h.id) && h.goalId) protectedGoals.add(h.goalId);
  for (const p of state.photos) if (!ownedPhotos.has(p.id) && p.goalId) protectedGoals.add(p.goalId);
  for (const m of state.milestones) if (!ownedMilestones.has(m.id) || m.done) {
    protectedGoals.add(m.goalId);
    m.habitIds.forEach(id => protectedHabits.add(id));
  }
  const canonical = (value: unknown) => JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().filter(key => item[key] !== undefined).map(key => [key, item[key]]))
      : item);
  type RecordKind = 'goals' | 'habits' | 'photos' | 'milestones';
  function recordFingerprint(kind: RecordKind, item: { id: string }, photoSources: Record<string, string>) {
    if (kind !== 'photos') return fingerprint(canonical(item));
    const photo = item as Photo;
    const source = photo.src.startsWith('asset:') ? state.assets?.[photo.src.slice(6)] || photo.src : photo.src;
    // Uploading replaces data bytes with a private storage location. Compare the
    // original image fingerprint so that transport-only change is not an edit.
    const sourceIdentity = source.startsWith('data:') ? fingerprint(source) : photoSources[photo.id] || source;
    return fingerprint(canonical({ ...photo, src: sourceIdentity }));
  }
  function reconcile<T extends { id: string }>(
    kind: RecordKind, current: T[], desired: T[], owned: Set<string>, protectedIds = new Set<string>(),
  ): { records: T[]; ids: string[] } {
    const wanted = new Map(desired.map(item => [item.id, item]));
    const existing = new Set(current.map(item => item.id));
    const records: T[] = [];
    const ids: string[] = [];
    const actual = new Map(current.map(item => [item.id, item]));
    for (const id of owned) {
      const item = actual.get(id);
      const expected = previous?.lastApplied?.[kind][id];
      const unchanged = item && (expected
        ? recordFingerprint(kind, item, previous?.photoSources || {}) === expected
        : canonical(item) === canonical(wanted.get(id)));
      if (!unchanged) throw new Error('Your saved plan changed after this draft was applied. This older draft cannot overwrite or restore those items. Keep your saved plan and start a new draft for additional changes.');
    }
    for (const item of current) {
      if (!owned.has(item.id)) { records.push(item); continue; }
      const replacement = wanted.get(item.id);
      if (protectedIds.has(item.id) && canonical(item) !== canonical(replacement)) {
        throw new Error('This draft already has recorded progress or is used elsewhere in your plan. Keep those items unchanged and edit the saved plan to preserve its history.');
      }
      if (replacement) { records.push(replacement); ids.push(item.id); }
    }
    for (const item of desired) if (!existing.has(item.id)) {
      records.push(item); ids.push(item.id);
    }
    return { records, ids };
  }
  // This is an equality fingerprint, not a security or authentication primitive.
  // It lets an unchanged draft retain a photo's uploaded private-storage reference.
  function fingerprint(source: string) {
    let a = 2166136261, b = 2246822519;
    for (let i = 0; i < source.length; i++) {
      a = Math.imul(a ^ source.charCodeAt(i), 16777619);
      b = Math.imul(b ^ source.charCodeAt(i), 3266489917);
    }
    return `${source.length}:${(a >>> 0).toString(16)}:${(b >>> 0).toString(16)}`;
  }
  const notionMerge = prepareNotionDraftMerge(state, d, d.goals.filter(g => g.title.trim()).map(g => ({
    ...g, title: g.title.trim(), why: g.why || d.day,
  })));
  const wantedGoals = notionMerge.goals;
  const notionOccurrenceIds = [...new Set([
    ...(previous?.notionOccurrenceIds || []),
    ...Object.keys(notionMerge.occurrences).filter(id => !Object.hasOwn(state.occurrences, id)),
  ])];
  const wantedHabits = scheduledHabits(d);
  const photoSources = Object.fromEntries(d.photos.map(p => [p.id, fingerprint(p.src)]));
  const wantedPhotos = d.photos.map(photo => {
    const current = state.photos.find(p => p.id === photo.id);
    const preserveUpload = ownedPhotos.has(photo.id) && current &&
      previous?.photoSources[photo.id] === photoSources[photo.id] &&
      (current.src.startsWith('storage:') || current.src.startsWith('asset:'));
    return { ...photo, src: preserveUpload ? current.src : photo.src };
  });
  const milestoneId = `milestone-${d.id}`;
  const wantedMilestones = d.milestone.enabled ? [{
    id: milestoneId, goalId: d.milestone.goalId, month: d.month,
    title: d.milestone.title.trim(),
    done: ownedMilestones.has(milestoneId) ? state.milestones.find(m => m.id === milestoneId)?.done || false : false,
    targetDate: d.milestone.targetDate,
    habitIds: wantedHabits.filter(h => h.goalId === d.milestone.goalId).map(h => h.id),
  }] : [];
  const goals = reconcile('goals', state.goals, wantedGoals, ownedGoals, protectedGoals);
  const habits = reconcile('habits', state.habits, wantedHabits, ownedHabits, protectedHabits);
  const photos = reconcile('photos', state.photos, wantedPhotos, ownedPhotos, protectedPhotos);
  const milestones = reconcile('milestones', state.milestones, wantedMilestones, ownedMilestones,
    new Set(state.milestones.filter(m => m.done).map(m => m.id)));
  if (goals.records.length > 100 || habits.records.length > 2000 || photos.records.length > 150 || milestones.records.length > 1000 || notionOccurrenceIds.length > 20_000)
    throw new Error('This draft would exceed your calendar’s item limit. Remove some draft items before trying again.');
  const intentions = { ...state.intentions };
  if (previous?.intention && intentions[previous.intention.month] === previous.intention.value)
    delete intentions[previous.intention.month];
  const intention = d.intention.trim() && !intentions[d.month]?.trim()
    ? { month: d.month, value: d.intention.trim() } : undefined;
  if (intention) intentions[intention.month] = intention.value;
  const profile = { ...state.profile, referenceLinks: { ...state.profile.referenceLinks } };
  const seeded: NonNullable<NonNullable<PlannerState['onboardingBatches']>[string]['profile']> = {};
  for (const [field, value] of [
    ['startDate', d.startDate], ['firstMonth', d.month], ['idealDay', d.day],
  ] as const) {
    if (!profile[field]?.trim() || (previous?.profile?.[field] !== undefined && profile[field] === previous.profile[field])) {
      profile[field] = value || undefined;
      if (value) seeded[field] = value;
    }
  }
  for (const provider of ['notion', 'pinterest'] as const) {
    const value = d.references[provider].trim();
    if (!profile.referenceLinks[provider]?.trim() ||
      (previous?.profile?.[provider] !== undefined && profile.referenceLinks[provider] === previous.profile[provider])) {
      profile.referenceLinks[provider] = value || undefined;
      if (value) seeded[provider] = value;
    }
  }
  // Confirming imported tasks is an explicit choice of tracker. Older rows keep
  // their prior binding, so changing this link cannot send them to the new one.
  if (selectedNotionOccurrences(d).length) {
    profile.referenceLinks.notion = d.references.notion.trim();
    seeded.notion = profile.referenceLinks.notion;
  }
  profile.onboarded = true;
  profile.photoCount = d.photoCount;
  profile.palette = { ...d.palette };
  profile.timezone = d.timezone;
  profile.reviewedMonths = [...new Set([...(profile.reviewedMonths || []), d.month])];
  const fingerprints = (kind: RecordKind, items: { id: string }[], ids: string[]) => {
    const owned = new Set(ids);
    return Object.fromEntries(items.filter(item => owned.has(item.id)).map(item => [item.id, recordFingerprint(kind, item, photoSources)]));
  };
  // Commit after every check, so a rejected retry leaves the supplied state intact.
  state.goals = goals.records;
  state.habits = habits.records;
  state.occurrences = notionMerge.occurrences;
  state.photos = photos.records;
  state.milestones = milestones.records;
  state.intentions = intentions;
  state.profile = profile;
  state.onboardingBatches = { ...state.onboardingBatches, [d.id]: {
    goalIds: goals.ids, habitIds: habits.ids, photoIds: photos.ids, milestoneIds: milestones.ids,
    ...(notionOccurrenceIds.length ? { notionOccurrenceIds } : {}),
    photoSources: Object.fromEntries(photos.ids.map(id => [id, photoSources[id]])),
    lastApplied: {
      goals: fingerprints('goals', goals.records, goals.ids),
      habits: fingerprints('habits', habits.records, habits.ids),
      photos: fingerprints('photos', photos.records, photos.ids),
      milestones: fingerprints('milestones', milestones.records, milestones.ids),
    },
    intention, profile: seeded,
  } };
}

export function isOnboardingDraft(value: unknown): value is OnboardingDraft {
  const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  const text = (v: unknown, max = 20000): v is string => typeof v === 'string' && v.length <= max;
  const identifier = (v: unknown): v is string => text(v, 200) && v.length > 0 && !['__proto__', 'constructor', 'prototype'].includes(v);
  const optional = (v: unknown, check: (x: unknown) => boolean) => v === undefined || check(v);
  const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const unique = (items: unknown[]) => new Set(items.map(item => (item as { id: string }).id)).size === items.length;
  const source = (v: unknown) => text(v, 4_000_000) && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v);
  const link = (v: unknown) => {
    if (!text(v, 2000)) return false;
    try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; }
  };
  const crop = (v: unknown) => record(v) &&
    ['x', 'y', 'width', 'height', 'sourceWidth', 'sourceHeight'].every(key => finite(v[key])) &&
    (v.x as number) >= 0 && (v.y as number) >= 0 &&
    (v.width as number) > 0 && (v.height as number) > 0 &&
    (v.sourceWidth as number) > 0 && (v.sourceHeight as number) > 0 &&
    (v.x as number) + (v.width as number) <= (v.sourceWidth as number) + 0.01 &&
    (v.y as number) + (v.height as number) <= (v.sourceHeight as number) + 0.01;
  try {
    if (!record(value)) return false;
    const d = value;
    const palette = record(d.palette) ? d.palette : undefined;
    return d.version === 1 && identifier(d.id) && typeof d.step === 'string' && steps.includes(d.step as OnboardingStep) &&
      (d.path === null || d.path === 'completed' || d.path === 'mini') && text(d.day) &&
      Array.isArray(d.goals) && d.goals.length <= 100 && d.goals.every(g => record(g) && identifier(g.id) && text(g.title) && text(g.why)) && unique(d.goals) &&
      Array.isArray(d.habits) && d.habits.length <= 2000 && d.habits.every(h => record(h) && identifier(h.id) && text(h.title) &&
        typeof h.enabled === 'boolean' && typeof h.frequency === 'string' && ['', 'daily', 'weekly', 'monthly'].includes(h.frequency) &&
        Array.isArray(h.weekdays) && h.weekdays.length <= 7 && h.weekdays.every(n => finite(n) && Number.isInteger(n) && n >= 0 && n <= 6) &&
        finite(h.monthDay) && optional(h.goalId, identifier) && optional(h.startDate, v => text(v, 10)) && optional(h.endDate, v => text(v, 10)) &&
        optional(h.smallVersion, text) && optional(h.cue, text) && optional(h.weeklyTarget, finite)) && unique(d.habits) &&
      Array.isArray(d.photos) && d.photos.length <= 150 && d.photos.every(p => record(p) && identifier(p.id) && source(p.src) && text(p.alt) &&
        typeof p.favorite === 'boolean' && optional(p.goalId, identifier) && optional(p.sourceUrl, link) && optional(p.crop, crop)) && unique(d.photos) &&
      Array.isArray(d.documents) && d.documents.length <= 200 && d.documents.every(doc => record(doc) && identifier(doc.id) && text(doc.name, 1000) && text(doc.text, 500_000)) && unique(d.documents) &&
      Array.isArray(d.warnings) && d.warnings.length <= 2000 && d.warnings.every(w => text(w)) &&
      record(d.references) && text(d.references.notion, 2000) && text(d.references.pinterest, 2000) &&
      optional(d.intakeTab, v => v === 'text' || v === 'notion' || v === 'pinterest') &&
      optional(d.pendingNotes, v => text(v, 500_000)) &&
      optional(d.notionImport, isDraftNotionImport) &&
      optional(d.notionImportSkipped, v => typeof v === 'boolean') &&
      !!palette && Object.keys(palette).length === 4 && ['accent', 'red', 'ink', 'paper'].every(key => text(palette[key], 7) && hex.test(palette[key] as string)) &&
      (d.photoCount === 2 || d.photoCount === 3 || d.photoCount === 4) && text(d.month, 7) && text(d.startDate, 10) && text(d.timezone, 100) &&
      text(d.intention) && record(d.milestone) && typeof d.milestone.enabled === 'boolean' && text(d.milestone.title) && text(d.milestone.goalId, 200) && text(d.milestone.targetDate, 10) &&
      (d.saving === 'browser' || d.saving === 'cloud') && optional(d.completed, v => typeof v === 'boolean');
  } catch { return false; }
}
