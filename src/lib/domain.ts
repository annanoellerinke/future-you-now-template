import type { PlannerState, Habit, Occurrence, Completion } from "./types.ts";
export function uid() {
  return crypto.randomUUID();
}
export function localDate(d = new Date(), timezone?: string) {
  if (timezone) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(d);
    const part = (type: string) => parts.find((p) => p.type === type)!.value;
    return `${part("year").padStart(4, "0")}-${part("month")}-${part("day")}`;
  }
  return `${String(d.getFullYear()).padStart(4, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function parseDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Use a valid date.");
  const [y, m, d] = date.split("-").map(Number);
  const result = new Date(y, m - 1, d, 12);
  if (localDate(result) !== date) throw new Error("Use a valid date.");
  return result;
}
export function addDays(date: string, amount: number) {
  const d = parseDate(date);
  d.setDate(d.getDate() + amount);
  return localDate(d);
}
export function changeMonth(month: string, delta: number) {
  const d = parseDate(`${month}-01`);
  d.setMonth(d.getMonth() + delta);
  if (d.getFullYear() < 100 || d.getFullYear() > 9999) return month;
  return localDate(d).slice(0, 7);
}
export function monthDays(month: string): (string | null)[] {
  const start = parseDate(`${month}-01`);
  const days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  return [
    ...Array(start.getDay()).fill(null),
    ...Array.from(
      { length: days },
      (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
    ),
  ];
}
export function emptyState(): PlannerState {
  return {
    version: 1,
    profile: { name: "", onboarded: false, photoCount: 3 },
    intentions: {},
    goals: [],
    habits: [],
    occurrences: {},
    notes: {},
    reflections: {},
    milestones: [],
    photos: [],
    dailyPhotoIds: {},
  };
}
// A schedule can change without changing the identity of the work. In old
// calendars there is no edit lineage, so never infer a link from names or dates.
function series(h: Habit) {
  return h.seriesId ?? h.id;
}
function entryId(h: Habit, date: string) {
  return `${series(h)}:${date}`;
}
function covers(h: Habit, date: string) {
  return date >= h.startDate && (!h.endDate || date <= h.endDate);
}
export function pausedThrough(h: Habit, date: string) {
  return h.pauses?.find((p) => p.from <= date && date <= p.through)?.through;
}
export function habitDue(h: Habit, date: string) {
  if (!covers(h, date) || pausedThrough(h, date)) return false;
  const d = parseDate(date);
  if (h.frequency === "daily")
    return h.weekdays.length === 0 || h.weekdays.includes(d.getDay());
  if (h.frequency === "weekly")
    return !h.weeklyTarget && h.weekdays.includes(d.getDay());
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return d.getDate() === Math.min(h.monthDay, last);
}
/** For a flexible target the first available date is the first planned date. */
export function firstPlannedDate(habit: Habit, from = habit.startDate): string | undefined {
  let date = from > habit.startDate ? from : habit.startDate;
  if (!date || !habit.startDate) return;
  // The editor also calls this while the user is clearing a date or weekday.
  try { parseDate(date); } catch { return; }
  if (habit.frequency === "weekly" && !habit.weeklyTarget && !habit.weekdays.length) return;
  if (habit.frequency === "monthly" && !(habit.monthDay >= 1 && habit.monthDay <= 31)) return;
  // A valid schedule recurs within 31 consecutive days outside a break.
  for (let attempt = 0; attempt < 32 && covers(habit, date);) {
    const through = pausedThrough(habit, date);
    if (through) {
      if (through === "9999-12-31") return;
      date = addDays(through, 1);
      attempt = 0;
      continue;
    }
    if (habit.weeklyTarget !== undefined || habitDue(habit, date)) return date;
    if (date === "9999-12-31") return;
    date = addDays(date, 1);
    attempt++;
  }
}
function scheduledEntry(h: Habit, date: string): Occurrence {
  return {
    id: entryId(h, date), habitId: h.id, date,
    title: h.title, frequency: h.frequency, cue: h.cue,
    smallVersion: h.smallVersion, goalId: h.goalId,
    weeklyTarget: h.weeklyTarget, status: "todo", updatedAt: "",
  };
}
/** A saved local log can have an older storage key. Use its explicit habit
 * link, never its title, to find the schedule. Leave source keys untouched. */
function recordedEntries(state: PlannerState, from: string, through: string) {
  const habits = new Map(state.habits.map((h) => [h.id, h]));
  const local = new Map<string, Occurrence>();
  const dated: Occurrence[] = [];
  for (const row of Object.values(state.occurrences)) {
    if (row.date < from || row.date > through) continue;
    const habit = !row.notionPageId && row.habitId && habits.get(row.habitId);
    if (!habit) {
      dated.push(row);
      continue;
    }
    const key = entryId(habit, row.date);
    const previous = local.get(key);
    if (!previous || row.updatedAt > previous.updatedAt) local.set(key, row);
  }
  return { local, dated };
}
export function occurrencesForDate(
  state: PlannerState,
  date: string,
): Occurrence[] {
  const result: Occurrence[] = [];
  const { local, dated } = recordedEntries(state, date, date);
  for (const habit of state.habits) {
    if (!habitDue(habit, date)) continue;
    const id = entryId(habit, date);
    result.push(local.get(id) ?? scheduledEntry(habit, date));
    local.delete(id);
  }
  // Toggling a box off must not create an obligation on a paused or ended
  // date. Keep any actual effort, and keep unchecked dated imports.
  for (const row of local.values()) if (row.status !== "todo") result.push(row);
  for (const row of dated) if (row.status !== "todo" || !isFlexibleWeeklyOccurrence(row)) result.push(row);
  return result;
}
export function weekStart(date: string) {
  return addDays(date, -parseDate(date).getDay());
}
export function isFlexibleWeeklyOccurrence(o: Occurrence) {
  return o.frequency === "weekly" && o.weeklyTarget !== undefined;
}
export function weeklyProgressForDate(state: PlannerState, date: string) {
  const start = weekStart(date);
  const end = addDays(start, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const { local } = recordedEntries(state, start, end);
  const versions = new Map<string, Habit[]>();
  for (const h of state.habits) {
    const group = versions.get(series(h)) ?? [];
    group.push(h);
    versions.set(series(h), group);
  }
  return state.habits.flatMap((habit) => {
    const target = habit.weeklyTarget;
    if (habit.frequency !== "weekly" || target === undefined) return [];
    const entry = local.get(entryId(habit, date));
    const recorded = entry?.habitId === habit.id && entry.status !== "todo";
    if (!recorded && (!covers(habit, date) || pausedThrough(habit, date))) return [];
    // Walk the same target across renames and breaks. An explicit change to
    // the weekly target starts a new tally without changing the previous one.
    const group = versions.get(series(habit))!;
    const sameTarget = (day: string) => {
      const log = local.get(entryId(habit, day));
      return (log?.weeklyTarget === target && log.status !== "todo") ||
        group.some((h) => covers(h, day) && h.weeklyTarget === target);
    };
    const index = days.indexOf(date);
    let first = index, last = index;
    while (first > 0 && sameTarget(days[first - 1])) first--;
    while (last < 6 && sameTarget(days[last + 1])) last++;
    const dates: string[] = [], smallDates: string[] = [];
    for (const day of days.slice(first, last + 1)) {
      const row = local.get(entryId(habit, day));
      if (!row || row.weeklyTarget !== target) continue;
      if (row.status === "done") dates.push(day);
      if (row.status === "small") smallDates.push(day);
    }
    const todayStatus: Completion = dates.includes(date) ? "done" : smallDates.includes(date) ? "small" : "todo";
    return [{ habit, weekStart: start, weekEnd: end, done: dates.length,
      small: smallDates.length, target, dates, smallDates, todayStatus }];
  });
}
export function setWeeklyOccurrence(
  state: PlannerState, date: string, habitId: string, status: Completion,
) {
  const h = state.habits.find((item) => item.id === habitId);
  if (!h || h.weeklyTarget === undefined) throw new Error("This weekly habit is not available for this date.");
  const saved = recordedEntries(state, date, date).local.get(entryId(h, date));
  const id = saved?.id ?? entryId(h, date);
  if (state.occurrences[id]?.notionPageId || (saved && saved.habitId !== h.id) ||
      (!saved && (!covers(h, date) || pausedThrough(h, date))))
    throw new Error("This weekly habit is not available for this date.");
  if (status === "small" && !(saved?.smallVersion || h.smallVersion)) throw new Error("Add a smaller version first.");
  state.occurrences[id] = {
    ...(saved ?? scheduledEntry(h, date)),
    status, updatedAt: new Date().toISOString(),
  };
}
export function previousIntention(state: PlannerState, month: string) {
  const previous = Object.keys(state.intentions)
    .filter((key) => key < month && state.intentions[key].trim())
    .sort().at(-1);
  return previous ? state.intentions[previous] : undefined;
}
export function reviewMonth(
  state: PlannerState, month: string, choice: "keep" | "write" | "skip", intention?: string,
) {
  parseDate(`${month}-01`);
  if (choice === "keep") {
    const previous = previousIntention(state, month);
    if (!previous) throw new Error("There is no earlier intention to keep.");
    state.intentions[month] = previous;
  } else if (choice === "write") {
    const text = intention?.trim();
    if (!text) throw new Error("Write an intention or skip for now.");
    state.intentions[month] = text;
  }
  state.profile.reviewedMonths = [...new Set([...(state.profile.reviewedMonths || []), month])];
}
export function setOccurrence(
  state: PlannerState,
  date: string,
  id: string,
  status: Completion,
) {
  const stored = state.occurrences[id];
  // A log kept on a later-paused day can still be undone, then restored.
  const o = stored?.date === date ? stored : occurrencesForDate(state, date).find((o) => o.id === id);
  if (!o) throw new Error("This habit is no longer available.");
  if (status === "small" && !o.smallVersion)
    throw new Error("Add a smaller version first.");
  state.occurrences[id] = {
    ...o,
    status,
    updatedAt: new Date().toISOString(),
    ...(o.notionPageId
      ? { notionSync: "pending" as const, notionError: undefined }
      : {}),
  };
}
function requireHabit(state: PlannerState, id: string) {
  const h = state.habits.find((item) => item.id === id);
  if (!h) throw new Error("Habit not found.");
  return h;
}
function todayFor(state: PlannerState) {
  return localDate(new Date(), state.profile.timezone);
}
export function habitLogged(state: PlannerState, id: string, date: string) {
  const h = state.habits.find((item) => item.id === id);
  const log = h && recordedEntries(state, date, date).local.get(entryId(h, date));
  return !!log && log.status !== "todo";
}
export function scheduleChanged(a: Habit, b: Habit) {
  if (a.frequency !== b.frequency || a.weeklyTarget !== b.weeklyTarget) return true;
  if (a.frequency === "monthly") return a.monthDay !== b.monthDay;
  return [...a.weekdays].sort().join() !== [...b.weekdays].sort().join();
}
/** One row per routine, including paused routines and those that start later. */
export function managedHabits(state: PlannerState, today = todayFor(state)) {
  const active = new Map<string, Habit>();
  for (const h of state.habits) {
    if (h.endDate && (h.endDate < today || h.endDate < h.startDate)) continue;
    const previous = active.get(series(h));
    if (!previous || h.startDate < previous.startDate) active.set(series(h), h);
  }
  return [...active.values()];
}
export function upcomingHabit(state: PlannerState, id: string, today = todayFor(state)) {
  const habit = requireHabit(state, id);
  return state.habits.filter((h) => series(h) === series(habit) &&
    h.startDate > today && h.startDate > habit.startDate && covers(h, h.startDate))
    .sort((a, b) => a.startDate.localeCompare(b.startDate)).at(0);
}
export function moveHabit(state: PlannerState, id: string, direction: -1 | 1) {
  const active = managedHabits(state).map(series);
  const index = active.indexOf(series(requireHabit(state, id)));
  const other = index + direction;
  if (index < 0 || other < 0 || other >= active.length) return;
  [active[index], active[other]] = [active[other], active[index]];
  const order = new Map(active.map((key, i) => [key, i]));
  state.habits.sort((a, b) => (order.get(series(a)) ?? active.length) - (order.get(series(b)) ?? active.length));
}
function adjustBreak(state: PlannerState, id: string, through: string) {
  const today = todayFor(state);
  const key = series(requireHabit(state, id));
  for (const h of state.habits) {
    if (series(h) !== key || (h.endDate && h.endDate < today)) continue;
    // Keep completed breaks, trimming only the future part of the current one.
    const past = (h.pauses ?? []).filter((p) => p.through < today);
    const from = h.pauses?.find((p) => p.from <= today && p.through >= today)?.from ?? today;
    if (from <= through) past.push({ from, through });
    if (past.length) h.pauses = past;
    else delete h.pauses;
  }
}
export function pauseHabit(state: PlannerState, id: string, through: string) {
  parseDate(through);
  if (through < todayFor(state)) throw new Error("Choose a pause through today or later.");
  adjustBreak(state, id, through);
}
export function resumeHabit(state: PlannerState, id: string, startDate: string) {
  parseDate(startDate);
  if (startDate < todayFor(state)) throw new Error("Resume today or later to preserve your history.");
  adjustBreak(state, id, addDays(startDate, -1));
}
export function endHabit(state: PlannerState, id: string) {
  const yesterday = addDays(todayFor(state), -1);
  const key = series(requireHabit(state, id));
  for (const h of state.habits) {
    if (series(h) === key && (!h.endDate || h.endDate > yesterday)) h.endDate = yesterday;
  }
}
export function replaceHabit(
  state: PlannerState,
  id: string,
  next: Habit,
  effectiveDate: string,
) {
  parseDate(effectiveDate);
  const today = todayFor(state);
  if (effectiveDate < today)
    throw new Error(
      "Routine changes begin today or later to preserve your history.",
    );
  const old = requireHabit(state, id);
  if (old.endDate && effectiveDate > old.endDate)
    throw new Error("This change would overlap another schedule. Edit that schedule instead.");
  const key = series(old);
  const previousEnd = addDays(old.startDate, -1);
  const previous = state.habits.find((h) => h.id !== old.id && series(h) === key && h.endDate === previousEnd);
  const split = old.startDate < effectiveDate && (!previous || old.startDate <= today);
  const updated: Habit = {
    ...next, id: split ? uid() : old.id, startDate: effectiveDate, endDate: old.endDate,
    seriesId: key, pauses: old.pauses,
  };
  const index = state.habits.indexOf(old);
  if (split) {
    old.endDate = addDays(effectiveDate, -1);
    state.habits.splice(index + 1, 0, updated);
  } else {
    // A future version is a plan, not history. Moving it also moves the
    // boundary of the previous version. Never overlap another planned change.
    if (previous && previous.startDate >= effectiveDate)
      throw new Error("Choose a date after the previous change.");
    if (previous) previous.endDate = addDays(effectiveDate, -1);
    state.habits[index] = updated;
  }
  // Today's credit stays on its original key, even after repeated edits. No
  // past entries, imported links or unrelated same-title habits are touched.
  const versions = state.habits.filter((h) => series(h) === key);
  const versionIds = new Set(versions.map((h) => h.id));
  const firstAffected = !split && old.startDate < effectiveDate ? old.startDate : effectiveDate;
  for (const row of Object.values(state.occurrences)) {
    if (row.date < firstAffected || (updated.endDate && row.date > updated.endDate)) continue;
    if (row.notionPageId || !row.habitId || !versionIds.has(row.habitId)) continue;
    const version = versions.find((h) => covers(h, row.date));
    if (!version) continue;
    const priorSmall = row.smallVersion;
    Object.assign(row, {
      habitId: version.id, title: version.title, frequency: version.frequency, weeklyTarget: version.weeklyTarget,
      cue: version.cue, goalId: version.goalId,
      smallVersion: row.status === "small" ? priorSmall || version.smallVersion : version.smallVersion,
    });
  }
}
function hash(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function photoIdsForDate(state: PlannerState, date: string): string[] {
  const available = new Set(state.photos.map((p) => p.id));
  const pinned = state.dailyPhotoIds[date]?.filter((id) => available.has(id));
  if (pinned?.length) return pinned;
  const goals = new Set(
    occurrencesForDate(state, date)
      .map((o) => o.goalId)
      .filter(Boolean),
  );
  return [...state.photos]
    .sort((a, b) => {
      const aw =
        (a.goalId && goals.has(a.goalId) ? 2 : 0) + (a.favorite ? 1 : 0);
      const bw =
        (b.goalId && goals.has(b.goalId) ? 2 : 0) + (b.favorite ? 1 : 0);
      return bw - aw || hash(`${date}${a.id}`) - hash(`${date}${b.id}`);
    })
    .slice(0, state.profile.photoCount)
    .map((p) => p.id);
}
export function completionSummary(state: PlannerState, date: string) {
  const { total, done, small } = dayProgress(state, date);
  return { total, done, small };
}

export type DayMark = "full" | "partial" | "flexible" | "blank";

/** Shared by the daily list, week strip and the month, including verbal labels. */
export function dayProgress(state: PlannerState, date: string) {
  const rows: Occurrence[] = [];
  let done = 0, small = 0, flexibleDone = 0, flexibleSmall = 0;
  for (const row of occurrencesForDate(state, date)) {
    if (isFlexibleWeeklyOccurrence(row)) {
      if (row.status === "done") flexibleDone++;
      if (row.status === "small") flexibleSmall++;
    } else {
      rows.push(row);
      if (row.status === "done") done++;
      if (row.status === "small") small++;
    }
  }
  const total = rows.length;
  const mark: DayMark = total && done === total ? "full"
    : done || small ? "partial"
    : flexibleDone || flexibleSmall ? "flexible" : "blank";
  return { total, done, small, flexibleDone, flexibleSmall, mark, rows };
}
/** Read large imported histories once per calendar grid, never once per cell. */
export function progressForDates(state: PlannerState, dates: readonly (string | null)[]) {
  const buckets = new Map<string, PlannerState["occurrences"]>();
  for (const date of dates) if (date) buckets.set(date, Object.create(null));
  for (const row of Object.values(state.occurrences)) {
    const bucket = buckets.get(row.date);
    if (bucket) bucket[row.id] = row;
  }
  const progress = new Map<string, ReturnType<typeof dayProgress>>();
  for (const [date, occurrences] of buckets) {
    progress.set(date, dayProgress({ ...state, occurrences }, date));
  }
  return progress;
}
export function dayProgressLabel(state: PlannerState, date: string, progress = dayProgress(state, date)) {
  const { total, done, small, flexibleDone, flexibleSmall } = progress;
  const parts = [total
    ? `${done} of ${total} scheduled ${total === 1 ? "habit" : "habits"} complete`
    : "No scheduled habits"];
  if (small) parts.push(`${small} smaller ${small === 1 ? "version" : "versions"}`);
  if (flexibleDone) parts.push(`${flexibleDone} flexible ${flexibleDone === 1 ? "habit" : "habits"} complete`);
  if (flexibleSmall) parts.push(`${flexibleSmall} smaller flexible ${flexibleSmall === 1 ? "version" : "versions"}`);
  return parts.join(", ");
}

/**
 * Count visits to a goal separately from actions. Two actions on one date
 * earn one day. A full action takes precedence over a smaller one that day.
 * The range is inclusive so an unfinished month can stop at the planner's today.
 */
export function periodProgress(state: PlannerState, from: string, through: string, goalId?: string) {
  const full = new Set<string>(), smaller = new Set<string>();
  let done = 0, small = 0;
  const { local, dated } = recordedEntries(state, from, through);
  for (const row of [...local.values(), ...dated]) {
    if (goalId !== undefined && row.goalId !== goalId) continue;
    if (row.status === "done") {
      done++;
      full.add(row.date);
    } else if (row.status === "small") {
      small++;
      smaller.add(row.date);
    }
  }
  const fullDates = [...full].sort();
  const smallDates = [...smaller].filter((day) => !full.has(day)).sort();
  return { dates: [...fullDates, ...smallDates].sort(), fullDates, smallDates, done, small };
}
