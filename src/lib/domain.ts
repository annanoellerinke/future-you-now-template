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
    return `${part("year")}-${part("month")}-${part("day")}`;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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
export function habitDue(h: Habit, date: string) {
  if (date < h.startDate || (h.endDate && date > h.endDate)) return false;
  const d = parseDate(date);
  if (h.frequency === "daily")
    return h.weekdays.length === 0 || h.weekdays.includes(d.getDay());
  if (h.frequency === "weekly")
    return !h.weeklyTarget && h.weekdays.includes(d.getDay());
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return d.getDate() === Math.min(h.monthDay, last);
}
export function occurrencesForDate(
  state: PlannerState,
  date: string,
): Occurrence[] {
  const stored = Object.values(state.occurrences).filter(
    (o) => o.date === date && !(isFlexibleWeeklyOccurrence(o) && o.status === "todo"),
  );
  const generated = state.habits
    .filter((h) => habitDue(h, date))
    .map((h) => ({
      id: `${h.id}:${date}`,
      habitId: h.id,
      title: h.title,
      date,
      frequency: h.frequency,
      smallVersion: h.smallVersion,
      cue: h.cue,
      goalId: h.goalId,
      status: "todo" as const,
      updatedAt: "",
    }));
  const result = generated.map((o) => stored.find((s) => s.id === o.id) || o);
  for (const o of stored)
    if (!result.some((r) => r.id === o.id)) result.push(o);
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
  return state.habits
    .filter((h) => h.frequency === "weekly" && h.weeklyTarget !== undefined &&
      date >= h.startDate && (!h.endDate || date <= h.endDate))
    .map((habit) => {
      const records = Object.values(state.occurrences).filter((o) =>
        o.habitId === habit.id && o.date >= start && o.date <= end &&
        o.date >= habit.startDate && (!habit.endDate || o.date <= habit.endDate));
      const dates = [...new Set(records.filter((o) => o.status === "done").map((o) => o.date))].sort();
      const smallDates = [...new Set(records.filter((o) => o.status === "small" && !dates.includes(o.date)).map((o) => o.date))].sort();
      const todayStatus: Completion = dates.includes(date) ? "done" : smallDates.includes(date) ? "small" : "todo";
      return { habit, weekStart: start, weekEnd: end, done: dates.length,
        small: smallDates.length, target: habit.weeklyTarget!, dates, smallDates, todayStatus };
    });
}
export function setWeeklyOccurrence(
  state: PlannerState, date: string, habitId: string, status: Completion,
) {
  const progress = weeklyProgressForDate(state, date).find((p) => p.habit.id === habitId);
  if (!progress) throw new Error("This weekly habit is not available for this date.");
  const h = progress.habit;
  if (status === "small" && !h.smallVersion) throw new Error("Add a smaller version first.");
  const id = `${h.id}:${date}`;
  state.occurrences[id] = {
    ...(state.occurrences[id] || {
      id, habitId: h.id, title: h.title, date, frequency: "weekly" as const,
      goalId: h.goalId, smallVersion: h.smallVersion, cue: h.cue,
      weeklyTarget: h.weeklyTarget,
    }),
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
  const o = occurrencesForDate(state, date).find((o) => o.id === id);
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
export function replaceHabit(
  state: PlannerState,
  id: string,
  next: Habit,
  effectiveDate: string,
) {
  parseDate(effectiveDate);
  if (effectiveDate < localDate(new Date(), state.profile.timezone))
    throw new Error(
      "Routine changes begin today or later to preserve your history.",
    );
  const old = state.habits.find((h) => h.id === id);
  if (!old) throw new Error("Habit not found.");
  old.endDate = addDays(effectiveDate, -1);
  state.habits.push({
    ...next,
    id: uid(),
    startDate: effectiveDate,
    endDate: undefined,
  });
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
  const all = occurrencesForDate(state, date).filter((o) => !isFlexibleWeeklyOccurrence(o));
  return {
    total: all.length,
    done: all.filter((o) => o.status === "done").length,
    small: all.filter((o) => o.status === "small").length,
  };
}
