import { z } from "zod";
import { connectedFetch } from "./connections.ts";
import { adminDatabase, databaseError } from "./database.ts";
import { ApiError } from "./http.ts";
import { notionTrackerId } from "../notion-tracker.ts";

export function requireNotionTrackerLink(value: unknown): string {
  const id = notionTrackerId(value);
  if (!id) throw new ApiError(
    400,
    "notion_link_required",
    "Add your Notion tracker link before connecting or syncing Notion.",
  );
  return id;
}

const propertySchema = z
  .object({ id: z.string(), type: z.string(), name: z.string().optional() })
  .passthrough();
const sourceSchema = z.object({
  id: z.string(),
  properties: z.record(z.string(), propertySchema),
});
const pageSchema = z.object({
  object: z.literal("page"),
  id: z.string(),
  parent: z
    .object({ type: z.string(), data_source_id: z.string().optional() })
    .passthrough(),
  properties: z.record(z.string(), propertySchema),
  archived: z.boolean().optional(),
  is_archived: z.boolean().optional(),
  in_trash: z.boolean().optional(),
});
type NotionProperty = z.infer<typeof propertySchema>;
type NotionPage = z.infer<typeof pageSchema>;
export interface NotionFieldMap {
  title: string;
  date: string;
  done: string;
  frequency?: string;
  goal?: string;
}
export interface ImportedOccurrence {
  id: string;
  title: string;
  date: string;
  done: boolean;
  frequency: "daily" | "weekly" | "monthly";
  goal?: string;
  pageId: string;
  dataSourceId: string;
}

export function normalizeNotionId(value: string): string {
  let candidate = value.trim();
  if (candidate.startsWith("collection://"))
    candidate = candidate.slice("collection://".length);
  if (candidate.startsWith("https://")) {
    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      throw new ApiError(
        400,
        "invalid_notion_id",
        "Paste a Notion database link or data source ID.",
      );
    }
    if (!(
      url.hostname === "notion.so" ||
      url.hostname.endsWith(".notion.so") ||
      url.hostname === "notion.com" ||
      url.hostname.endsWith(".notion.com") ||
      url.hostname.endsWith(".notion.site")
    )) {
      throw new ApiError(
        400,
        "invalid_notion_id",
        "Use a Notion database link or data source ID.",
      );
    }
    candidate =
      url.pathname.match(
        /([a-f\d]{32}|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})(?:\/|$)/i,
      )?.[1] ?? "";
  }
  const compact = candidate.replaceAll("-", "");
  if (!/^[a-f\d]{32}$/i.test(compact))
    throw new ApiError(
      400,
      "invalid_notion_id",
      "Paste a Notion database link or data source ID.",
    );
  return `${compact.slice(0, 8)}-${compact.slice(8, 12)}-${compact.slice(12, 16)}-${compact.slice(16, 20)}-${compact.slice(20)}`.toLowerCase();
}

function sameId(a: string, b: string): boolean {
  return (
    a.replaceAll("-", "").toLowerCase() === b.replaceAll("-", "").toLowerCase()
  );
}
function normalizedName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function resolveNotionFields(
  properties: Record<string, NotionProperty>,
): NotionFieldMap {
  const entries = Object.entries(properties);
  function choose(
    type: string,
    names: string[],
    required: boolean,
  ): string | undefined {
    const matches = entries.filter(([, property]) => property.type === type);
    const preferred = matches.filter(([name]) =>
      names.includes(normalizedName(name)),
    );
    if (preferred.length === 1) return preferred[0][1].id;
    if (matches.length === 1 && required) return matches[0][1].id;
    if (!required) return undefined;
    throw new ApiError(
      422,
      "notion_schema_unsupported",
      `This tracker needs an unambiguous ${names[0]} field of type ${type}. Use HABIT (title), DATE (date), and DONE? (checkbox).`,
    );
  }
  const title = choose("title", ["habit", "name", "title"], true)!;
  const date = choose("date", ["date", "day"], true)!;
  const done = choose("checkbox", ["done", "completed", "complete"], true)!;
  const frequency = entries.find(
    ([name, property]) =>
      normalizedName(name) === "frequency" &&
      ["select", "rich_text", "multi_select"].includes(property.type),
  )?.[1].id;
  const goal = entries.find(
    ([name, property]) =>
      ["goal", "goals"].includes(normalizedName(name)) &&
      ["rich_text", "title", "select"].includes(property.type),
  )?.[1].id;
  return { title, date, done, frequency, goal };
}

function propertyById(
  properties: Record<string, NotionProperty>,
  id?: string,
): NotionProperty | undefined {
  if (!id) return undefined;
  function decoded(value: string) {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return Object.values(properties).find(
    (property) => decoded(property.id) === decoded(id),
  );
}

function textValue(property?: NotionProperty): string {
  if (!property) return "";
  const raw = property[property.type];
  if (
    property.type === "select" &&
    raw &&
    typeof raw === "object" &&
    "name" in raw
  )
    return String(raw.name ?? "").trim();
  if (!Array.isArray(raw)) return "";
  return raw
    .map((part: unknown) => {
      if (!part || typeof part !== "object") return "";
      if ("plain_text" in part && typeof part.plain_text === "string")
        return part.plain_text;
      if (
        "text" in part &&
        part.text &&
        typeof part.text === "object" &&
        "content" in part.text &&
        typeof part.text.content === "string"
      )
        return part.text.content;
      if ("name" in part && typeof part.name === "string") return part.name;
      return "";
    })
    .join("")
    .trim();
}

function dateValue(property?: NotionProperty): string | undefined {
  const raw = property?.date;
  if (
    !raw ||
    typeof raw !== "object" ||
    !("start" in raw) ||
    typeof raw.start !== "string"
  )
    return undefined;
  const date = raw.start.slice(0, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(`${date}T00:00:00Z`)) ||
    new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date
  )
    return undefined;
  return date;
}

export const notionOccurrenceIdentitySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value =>
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value,
  ),
  dataSourceId: z.string().uuid(),
});

export function parseNotionOccurrence(
  raw: unknown,
  fields: NotionFieldMap,
  dataSourceId: string,
): ImportedOccurrence | undefined {
  const parsed = pageSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const page = parsed.data;
  if (
    page.archived ||
    page.is_archived ||
    page.in_trash ||
    page.parent.type !== "data_source_id" ||
    !page.parent.data_source_id ||
    !sameId(page.parent.data_source_id, dataSourceId)
  )
    return undefined;
  const title = textValue(propertyById(page.properties, fields.title));
  const date = dateValue(propertyById(page.properties, fields.date));
  const checkbox = propertyById(page.properties, fields.done);
  if (
    !title ||
    !date ||
    checkbox?.type !== "checkbox" ||
    typeof checkbox.checkbox !== "boolean"
  )
    return undefined;
  const frequencyText = textValue(
    propertyById(page.properties, fields.frequency),
  ).toLowerCase();
  if (frequencyText && !["daily", "weekly", "monthly"].includes(frequencyText))
    return undefined;
  const frequency = (frequencyText ||
    "daily") as ImportedOccurrence["frequency"];
  const goal = textValue(propertyById(page.properties, fields.goal));
  const pageId = normalizeNotionId(page.id);
  return {
    id: `notion:${pageId}`,
    title,
    date,
    done: checkbox.checkbox,
    frequency,
    ...(goal ? { goal } : {}),
    pageId,
    dataSourceId,
  };
}

async function loadDataSource(userId: string, input: string) {
  let id = normalizeNotionId(input);
  let raw: unknown;
  try {
    raw = await (
      await connectedFetch(userId, "notion", `/data_sources/${id}`)
    ).json();
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "provider_access_denied")
      throw error;
    const database = z
      .object({ data_sources: z.array(z.object({ id: z.string() })) })
      .safeParse(
        await (
          await connectedFetch(userId, "notion", `/databases/${id}`)
        ).json(),
      );
    if (!database.success || database.data.data_sources.length !== 1) {
      throw new ApiError(
        422,
        "select_data_source",
        "This database has more than one data source. Use a link to the specific habit-tracking data source.",
      );
    }
    id = normalizeNotionId(database.data.data_sources[0].id);
    raw = await (
      await connectedFetch(userId, "notion", `/data_sources/${id}`)
    ).json();
  }
  const source = sourceSchema.safeParse(raw);
  if (!source.success)
    throw new ApiError(
      502,
      "invalid_provider_response",
      "Notion returned an incomplete data source.",
    );
  return {
    id: normalizeNotionId(source.data.id),
    fields: resolveNotionFields(source.data.properties),
  };
}

export async function importNotion(
  userId: string,
  input: string,
  cursor?: string,
  trackerUrl?: string,
) {
  const trackerId = requireNotionTrackerLink(trackerUrl);
  const inputId = normalizeNotionId(input);
  // Resolve the supplied tracker link, never a second arbitrary source ID.
  const { id: dataSourceId, fields } = await loadDataSource(userId, trackerId);
  if (!sameId(inputId, trackerId) && !sameId(inputId, dataSourceId)) {
    throw new ApiError(
      403,
      "notion_tracker_mismatch",
      "Import the tracker from your supplied Notion link. Update that link to use a different tracker.",
    );
  }
  const occurrences: ImportedOccurrence[] = [];
  // Since Notion 2026-12-01, list queries return only the title by default.
  // Request the exact resolved fields this importer reads on every page.
  const query = new URLSearchParams();
  for (const propertyId of new Set(Object.values(fields).filter(
    (value): value is string => typeof value === "string",
  ))) query.append("filter_properties", propertyId);
  let nextCursor = cursor;
  let hasMore = false;
  let skipped = 0;
  for (let pageNumber = 0; pageNumber < 5; pageNumber++) {
    const response = await connectedFetch(
      userId,
      "notion",
      `/data_sources/${dataSourceId}/query?${query.toString()}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page_size: 100,
          ...(nextCursor ? { start_cursor: nextCursor } : {}),
          sorts: [{ property: fields.date, direction: "ascending" }],
        }),
      },
    );
    const parsed = z
      .object({
        results: z.array(z.unknown()),
        has_more: z.boolean(),
        next_cursor: z.string().nullable().optional(),
      })
      .safeParse(await response.json());
    if (!parsed.success)
      throw new ApiError(
        502,
        "invalid_provider_response",
        "Notion returned an incomplete page of habits.",
      );
    for (const row of parsed.data.results) {
      const occurrence = parseNotionOccurrence(row, fields, dataSourceId);
      if (occurrence) occurrences.push(occurrence);
      else skipped++;
    }
    hasMore = parsed.data.has_more;
    const following = parsed.data.next_cursor ?? undefined;
    if (hasMore && (!following || following === nextCursor))
      throw new ApiError(
        502,
        "invalid_provider_response",
        "Notion could not continue this import. Please try again.",
      );
    nextCursor = following;
    if (!hasMore) break;
  }
  if (occurrences.length) {
    const { error } = await adminDatabase()
      .from("notion_occurrence_links")
      .upsert(
        occurrences.map((row) => ({
          user_id: userId,
          page_id: row.pageId,
          data_source_id: dataSourceId,
          checkbox_property_id: fields.done,
          date_property_id: fields.date,
          occurrence_date: row.date,
        })),
        { onConflict: "user_id,page_id" },
      );
    if (error) throw databaseError();
  }
  return {
    dataSourceId,
    occurrences,
    hasMore,
    ...(hasMore && nextCursor ? { nextCursor } : {}),
    warnings: skipped
      ? [
          `Skipped ${skipped} rows without a valid title, date, checkbox, or supported Daily/Weekly/Monthly frequency.`,
        ]
      : [],
  };
}

export async function completeNotion(
  userId: string,
  inputPageId: string,
  done: boolean,
  trackerUrl: string | undefined,
  expected: { date: string; dataSourceId: string },
) {
  const trackerId = requireNotionTrackerLink(trackerUrl);
  const identity = notionOccurrenceIdentitySchema.safeParse(expected);
  if (!identity.success) throw new ApiError(
    400,
    "invalid_occurrence_identity",
    "This task needs its imported date and tracker source before it can sync. Import the tracker again.",
  );
  const pageId = normalizeNotionId(inputPageId);
  const { data, error } = await adminDatabase()
    .from("notion_occurrence_links")
    .select(
      "data_source_id,checkbox_property_id,date_property_id,occurrence_date",
    )
    .eq("user_id", userId)
    .eq("page_id", pageId)
    .maybeSingle();
  if (error) throw databaseError();
  const link = z
    .object({
      data_source_id: z.string(),
      checkbox_property_id: z.string(),
      date_property_id: z.string(),
      occurrence_date: z.string(),
    })
    .safeParse(data);
  if (!link.success)
    throw new ApiError(
      403,
      "habit_not_imported",
      "Import this dated habit from your own Notion connection before syncing it.",
    );
  // A preview may refresh this server mapping before the user confirms its new
  // dates. An older local occurrence must not check off that refreshed row.
  if (
    identity.data.date !== link.data.occurrence_date ||
    !sameId(identity.data.dataSourceId, link.data.data_source_id)
  ) throw new ApiError(
    409,
    "habit_changed",
    "This Notion task no longer matches the date or source in your calendar. Review the tracker before syncing.",
  );
  const dataSourceId = sameId(trackerId, link.data.data_source_id)
    ? trackerId
    : (await loadDataSource(userId, trackerId)).id;
  if (!sameId(dataSourceId, link.data.data_source_id)) {
    throw new ApiError(
      403,
      "notion_tracker_mismatch",
      "This habit belongs to a different Notion tracker. Import the tracker from your current link before syncing.",
    );
  }
  const fetched = pageSchema.safeParse(
    await (await connectedFetch(userId, "notion", `/pages/${pageId}`)).json(),
  );
  if (!fetched.success)
    throw new ApiError(
      502,
      "invalid_provider_response",
      "Notion returned an incomplete habit.",
    );
  const page: NotionPage = fetched.data;
  if (
    page.archived ||
    page.is_archived ||
    page.in_trash ||
    page.parent.type !== "data_source_id" ||
    !page.parent.data_source_id ||
    !sameId(page.parent.data_source_id, link.data.data_source_id)
  ) {
    throw new ApiError(
      409,
      "habit_changed",
      "This Notion habit moved or was archived. Import the tracker again before syncing.",
    );
  }
  const property = propertyById(
    page.properties,
    link.data.checkbox_property_id,
  );
  if (
    property?.type !== "checkbox" ||
    dateValue(propertyById(page.properties, link.data.date_property_id)) !==
      link.data.occurrence_date
  ) {
    throw new ApiError(
      409,
      "habit_changed",
      "This habit’s Notion date or checkbox changed. Import the tracker again before syncing.",
    );
  }
  if (property.checkbox !== done) {
    await connectedFetch(userId, "notion", `/pages/${pageId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        properties: { [link.data.checkbox_property_id]: { checkbox: done } },
      }),
    });
  }
  return { pageId, done, synced: true };
}
