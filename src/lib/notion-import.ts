import { z } from 'zod';
import { notionTrackerId } from './notion-tracker.ts';
import type { NotionImportOccurrence } from './onboarding-notion.ts';

const pageSchema = z.object({
  occurrences: z.array(z.object({
    id: z.string().min(1), title: z.string().trim().min(1).max(1000),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), done: z.boolean(),
    frequency: z.enum(['daily', 'weekly', 'monthly']),
    pageId: z.string().uuid(), dataSourceId: z.string().uuid(), goal: z.string().max(1000).optional(),
  })),
  hasMore: z.boolean(), nextCursor: z.string().min(1).optional(),
  warnings: z.array(z.string()).optional(),
});

export interface NotionPreview {
  trackerUrl: string;
  occurrences: NotionImportOccurrence[];
  warnings: string[];
}

/** Reads all pages before exposing a preview. Never changes the calendar or Notion checkboxes. */
export async function fetchNotionPreview(
  trackerUrl: string,
  requestPage: (body: { trackerUrl: string; dataSourceId: string; cursor?: string }) => Promise<unknown>,
  check: () => void = () => {},
): Promise<NotionPreview> {
  if (!notionTrackerId(trackerUrl)) throw new Error('Add your Notion tracker link before importing.');
  const occurrences = new Map<string, NotionImportOccurrence>();
  const warnings = new Set<string>();
  const cursors = new Set<string>();
  let cursor: string | undefined;
  let source: string | undefined;
  do {
    check();
    const result = pageSchema.safeParse(await requestPage({ trackerUrl, dataSourceId: trackerUrl, cursor }));
    check();
    if (!result.success) throw new Error('The tracker returned incomplete habit data. Please retry the import.');
    for (const row of result.data.occurrences) {
      const id = row.pageId.toLowerCase();
      if (source && source !== row.dataSourceId.toLowerCase()) throw new Error('The tracker changed during import. Please read it again.');
      source = row.dataSourceId.toLowerCase();
      occurrences.set(id, { ...row, id: `notion:${id}`, pageId: id });
    }
    if (occurrences.size > 20_000) throw new Error('This tracker has more than 20,000 dated tasks. Use a smaller tracker to import.');
    result.data.warnings?.forEach(warning => warnings.add(warning));
    cursor = result.data.hasMore ? result.data.nextCursor : undefined;
    if (result.data.hasMore && (!cursor || cursors.has(cursor))) throw new Error('Notion could not continue this import. Please retry.');
    if (cursor) cursors.add(cursor);
    if (cursors.size > 200) throw new Error('This import is too large. Use a smaller tracker to import.');
  } while (cursor);
  check();
  return { trackerUrl, occurrences: [...occurrences.values()].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title)), warnings: [...warnings] };
}
