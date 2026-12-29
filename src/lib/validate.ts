import { z } from "zod";
import { parseDate } from "./domain.ts";
import type { PlannerState } from "./types.ts";
const text = z.string().max(20000);
const id = z.string().min(1).max(200);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    try {
      parseDate(v);
      return true;
    } catch {
      return false;
    }
  }, "Use a real calendar date.");
const month = z.string().regex(/^\d{4}-\d{2}$/).refine((v) => {
  try { parseDate(`${v}-01`); return true; } catch { return false; }
}, "Use a real calendar month.");
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const weeklyTarget = z.number().int().min(1).max(7).optional();
const timezone = z.string().min(1).max(100).refine((value) => {
  try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; }
  catch { return false; }
}, "Choose a recognized time zone.");
const frequency = z.enum(["daily", "weekly", "monthly"]);
const photoSrc = z
  .string()
  .max(4_000_000)
  .refine(
    (v) =>
      /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ||
      /^asset:[a-zA-Z0-9_-]+$/.test(v) ||
      /^storage:[a-zA-Z0-9_/-]+\.(jpeg|jpg|png|webp)$/.test(v),
    "Use an uploaded photo.",
  );
const optionalLink = z
  .string()
  .url()
  .max(2000)
  .refine((v) => {
    try {
      const url = new URL(v);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch { return false; }
  })
  .optional();
const schema = z.object({
  version: z.literal(1),
  onboardingBatches: z.record(id, z.object({
    goalIds: z.array(id).max(100),
    habitIds: z.array(id).max(2000),
    photoIds: z.array(id).max(150),
    milestoneIds: z.array(id).max(1000),
    notionOccurrenceIds: z.array(id).max(20_000).optional(),
    photoSources: z.record(id, z.string().max(40)),
    lastApplied: z.object({
      goals: z.record(id, z.string().max(40)),
      habits: z.record(id, z.string().max(40)),
      photos: z.record(id, z.string().max(40)),
      milestones: z.record(id, z.string().max(40)),
    }).optional(),
    intention: z.object({ month, value: text }).optional(),
    profile: z.object({
      startDate: date.optional(), firstMonth: month.optional(), idealDay: text.optional(),
      notion: optionalLink, pinterest: optionalLink,
    }).optional(),
  })).refine((batches) => Object.keys(batches).length <= 1000).optional(),
  assets: z
    .record(
      id,
      photoSrc.refine((v) => !v.startsWith("asset:")),
    )
    .optional(),
  profile: z.object({
    name: text,
    onboarded: z.boolean(),
    photoCount: z.union([z.literal(2), z.literal(3), z.literal(4)]),
    palette: z.object({ accent: color, red: color, ink: color, paper: color }).optional(),
    timezone: timezone.optional(),
    startDate: date.optional(),
    firstMonth: month.optional(),
    idealDay: text.optional(),
    referenceLinks: z.object({ notion: optionalLink, pinterest: optionalLink }).optional(),
    reviewedMonths: z.array(month).max(2400).optional(),
  }),
  intentions: z.record(month, text),
  goals: z.array(z.object({ id, title: text, why: text })).max(100),
  habits: z
    .array(
      z.object({
        id,
        seriesId: id.optional(),
        pauses: z.array(z.object({ from: date, through: date })
          .refine((period) => period.from <= period.through)).optional(),
        title: text,
        goalId: id.optional(),
        frequency,
        weekdays: z.array(z.number().int().min(0).max(6)).max(7),
        monthDay: z.number().int().min(1).max(31),
        startDate: date,
        endDate: date.optional(),
        smallVersion: text.optional(),
        cue: text.optional(),
        weeklyTarget,
      }).refine((h) => h.weeklyTarget === undefined ||
        (h.frequency === "weekly" && h.weekdays.length === 0),
      "Flexible weekly habits use a target instead of chosen weekdays."),
    )
    .max(2000),
  occurrences: z.record(
    id,
    z.object({
      id,
      habitId: id.optional(),
      title: text,
      date,
      frequency,
      smallVersion: text.optional(),
      cue: text.optional(),
      weeklyTarget,
      goalId: id.optional(),
      status: z.enum(["todo", "small", "done"]),
      updatedAt: z.string().max(50),
      notionPageId: id.optional(),
      notionDataSourceId: id.optional(),
      notionTrackerId: z.string().regex(/^[a-f0-9]{32}$/).optional(),
      notionSync: z.enum(["pending", "synced", "error"]).optional(),
      notionError: text.optional(),
    }).refine((o) => o.weeklyTarget === undefined || o.frequency === "weekly"),
  ),
  notes: z.record(date, text),
  reflections: z.record(
    month,
    z.object({ enjoyed: text, progress: text, adjust: text }),
  ),
  milestones: z
    .array(
      z.object({
        id,
        goalId: id,
        month,
        title: text,
        done: z.boolean(),
        habitIds: z.array(id),
        targetDate: date.optional(),
      }).refine((m) => !m.targetDate || m.targetDate.startsWith(`${m.month}-`),
      "A milestone's target date belongs in its selected month."),
    )
    .max(1000),
  photos: z
    .array(
      z.object({
        id,
        src: photoSrc,
        alt: text,
        goalId: id.optional(),
        favorite: z.boolean(),
        sourceUrl: optionalLink,
        crop: z
          .object({
            x: z.number().nonnegative(),
            y: z.number().nonnegative(),
            width: z.number().positive(),
            height: z.number().positive(),
            sourceWidth: z.number().positive(),
            sourceHeight: z.number().positive(),
          })
          .optional(),
      }),
    )
    .max(150),
  dailyPhotoIds: z.record(date, z.array(id).max(4)),
  pinterestBoardId: z.string().regex(/^\d+$/).optional(),
});
export function validateState(value: unknown): PlannerState {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new Error(
      "This file is not a valid Future You Now backup. Your current calendar was kept.",
    );
  const result = parsed.data;
  if (
    result.photos.some(
      (p) => p.src.startsWith("asset:") && !result.assets?.[p.src.slice(6)],
    )
  )
    throw new Error(
      "This backup is missing an image. Your current calendar was kept.",
    );
  return result;
}
