/** A copied tracker URL is required; a bare ID or a view-query ID is not a link. */
export function notionTrackerId(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 2000) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/(^|\.)(notion\.so|notion\.site|notion\.com)$/.test(url.hostname)) return null;
    const tail = decodeURIComponent(url.pathname).split('/').filter(Boolean).at(-1) || '';
    const id = tail.match(/(?:^|-)([a-f\d]{32}|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i)?.[1];
    return id ? id.replaceAll('-', '').toLowerCase() : null;
  } catch { return null; }
}

/** Exact tracker binding prevents an old queue from syncing into a newly supplied tracker. */
export function matchesNotionTracker(link: unknown, occurrence: { notionPageId?: string; notionTrackerId?: string }): boolean {
  const id = notionTrackerId(link);
  return !!id && !!occurrence.notionPageId && occurrence.notionTrackerId === id;
}
