"use client";

import { useState } from "react";
import { parseDate } from "@/lib/domain";
import { notionTrackerId } from "@/lib/notion-tracker";
import { currentNotionImport, selectedNotionOccurrences } from "@/lib/onboarding-notion";
import type { Planner } from "../planner-ui";
import type { OnboardingFlow } from "./shared";

const PAGE_SIZE = 20;

function dateLabel(value: string) {
  return parseDate(value).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });
}

function Pages({ page, count, onChange }: {
  page: number; count: number; onChange: (page: number) => void;
}) {
  if (count <= PAGE_SIZE) return null;
  return (
    <nav className="ob-notion-pages" aria-label="Notion entry pages">
      <button type="button" className="ob-text-button ob-underlined"
        disabled={page === 0} onClick={() => onChange(page - 1)}>Previous</button>
      <span>{page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, count)} of {count}</span>
      <button type="button" className="ob-text-button ob-underlined"
        disabled={(page + 1) * PAGE_SIZE >= count} onClick={() => onChange(page + 1)}>Next</button>
    </nav>
  );
}

function ImportPreview({ flow }: { flow: OnboardingFlow }) {
  const preview = flow.notionPreview!;
  const initialSelection = () => {
    const previous = new Map(currentNotionImport(flow.draft)?.occurrences.map(row => [row.id, row.enabled]) || []);
    return new Set(preview.occurrences.filter(row => previous.get(row.id) ?? true).map(row => row.id));
  };
  const [choice, setChoice] = useState(() => ({
    preview, selected: initialSelection(), page: 0,
  }));
  const selected = choice.preview === preview ? choice.selected : initialSelection();
  const page = choice.preview === preview ? choice.page : 0;
  const choose = (ids: Set<string>) => setChoice({ preview, selected: ids, page });
  return (
    <div className="ob-notion-preview">
      <div className="ob-section-top">
        <h3>Choose what to bring in.</h3>
        <span className="ob-help">{selected.size} selected</span>
      </div>
      <p className="ob-help">
        These are dated entries from your tracker. Their dates and checked states
        will stay the same. Importing doesn’t change anything in Notion.
      </p>
      {preview.warnings.length ? (
        <div className="ob-import-warnings" role="status">
          <h3>A few things to review</h3>
          <ul>{preview.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
        </div>
      ) : null}
      {preview.occurrences.length ? (
        <>
          <div className="ob-notion-selection">
            <button type="button" className="ob-text-button ob-underlined" disabled={!!flow.busy}
              onClick={() => choose(new Set(preview.occurrences.map(row => row.id)))}>Select all</button>
            <button type="button" className="ob-text-button ob-underlined" disabled={!!flow.busy}
              onClick={() => choose(new Set())}>Clear selection</button>
          </div>
          <fieldset disabled={!!flow.busy}>
            <legend className="ob-visually-hidden">Entries to include in your calendar</legend>
            {preview.occurrences.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(row => (
              <label className="ob-notion-entry" key={row.id}>
                <input type="checkbox" checked={selected.has(row.id)}
                  aria-label={`Include ${row.title}, ${dateLabel(row.date)}`}
                  onChange={event => {
                    const next = new Set(selected);
                    if (event.target.checked) next.add(row.id); else next.delete(row.id);
                    choose(next);
                  }} />
                <span><strong>{row.title}</strong><span className="ob-notion-entry-meta">
                  {dateLabel(row.date)} · {row.done ? "Completed in Notion" : "Not completed"}
                  {row.goal ? ` · ${row.goal}` : ""}
                </span></span>
              </label>
            ))}
          </fieldset>
          <Pages page={page} count={preview.occurrences.length}
            onChange={value => setChoice({ preview, selected, page: value })} />
          <button type="button" className="ob-button ob-sans-button"
            disabled={!selected.size || !!flow.busy}
            onClick={() => flow.confirmNotionImport([...selected])}>
            Add {selected.size} {selected.size === 1 ? "entry" : "entries"} to my plan
          </button>
        </>
      ) : (
        <p className="ob-help">No dated habits were found. Check that the linked database has a habit name, date, and completion checkbox, or upload an export.</p>
      )}
    </div>
  );
}

export function NotionImportPanel({ flow, planner }: { flow: OnboardingFlow; planner: Planner }) {
  const supplied = flow.draft.references.notion.trim();
  const trackerId = notionTrackerId(supplied);
  const staged = currentNotionImport(flow.draft);
  const selected = selectedNotionOccurrences(flow.draft);
  if (!supplied) return null;
  const preview = flow.notionPreview && notionTrackerId(flow.notionPreview.trackerUrl) === trackerId
    ? flow.notionPreview : null;
  const normalTitle = (title: string) => title.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
  const existingTitles = new Set(planner.state.habits.map(habit => normalTitle(habit.title)));
  const overlapping = preview?.occurrences.some(row => existingTitles.has(normalTitle(row.title)));
  const available = flow.providers.notion && planner.cloudConfigured;
  return (
    <section className="ob-notion-import" aria-label="Import your Notion tracker">
      <h2>Bring in your Notion habits.</h2>
      {!trackerId ? (
        <p className="ob-help">Paste the copied https link to your Notion tracker, including its page or database ID.</p>
      ) : (
        <>
          <p className="ob-help">Connect the tracker you linked, then choose which entries to include. You’ll review them before opening your calendar.</p>
          <a className="ob-text-button ob-underlined" href={supplied} target="_blank" rel="noreferrer">Open your linked tracker ↗</a>
          {!available ? (
            <p className="ob-help" role="status">
              Notion connection hasn’t been set up for this calendar yet. Your link is saved,
              but its habits haven’t been imported. You can upload a tracker export or paste
              your habit list to continue without syncing.
            </p>
          ) : !planner.user ? (
            <>
              <p className="ob-help">Sign in first so this calendar can keep your Notion connection private. Your draft will be saved before you leave.</p>
              <button type="button" className="ob-button ob-sans-button" disabled={!!flow.busy}
                onClick={() => void flow.signIn()}>Sign in to connect Notion</button>
            </>
          ) : !planner.connections.notion ? (
            <>
              <p className="ob-help">In Notion, give this calendar access to the database you linked. Only entries you import can sync when you track them here.</p>
              <button type="button" className="ob-button ob-sans-button" disabled={!!flow.busy}
                onClick={() => void flow.connectNotion()}>Connect Notion</button>
            </>
          ) : (
            <>
              <p className="ob-help ob-connected">Notion connected. Read your linked tracker to see its habits.</p>
              <button type="button" className="ob-button ob-sans-button" disabled={!!flow.busy}
                onClick={() => void flow.previewNotion()}>
                {preview || staged ? "Read tracker again" : "Read my tracker"}
              </button>
            </>
          )}
          {staged ? <p className="ob-help" role="status">{selected.length} dated {selected.length === 1 ? "entry is" : "entries are"} included in your draft. You can review them in the next step.</p> : null}
          {overlapping ? <p className="ob-help" role="status">
            Some names also appear in your existing repeating habits. Those habits will stay in your calendar.
            Leave out any Notion entries you don’t want to track separately.
          </p> : null}
          {preview ? <ImportPreview flow={flow} /> : null}
          {!selected.length ? (
            <label className="ob-notion-entry">
              <input type="checkbox" checked={flow.draft.notionImportSkipped === true}
                disabled={!!flow.busy}
                onChange={event => flow.setDraft(draft => { draft.notionImportSkipped = event.target.checked; })} />
              <span>Continue without importing from Notion
                <span className="ob-notion-entry-meta">Keep the link as a reference. No Notion habits will be added or synced.</span>
              </span>
            </label>
          ) : null}
        </>
      )}
    </section>
  );
}

export function NotionImportReview({ flow }: { flow: OnboardingFlow }) {
  const imported = currentNotionImport(flow.draft);
  const [page, setPage] = useState(0);
  if (!imported) return null;
  const count = selectedNotionOccurrences(flow.draft).length;
  const lastPage = Math.max(0, Math.ceil(imported.occurrences.length / PAGE_SIZE) - 1);
  const visiblePage = Math.min(page, lastPage);
  return (
    <section className="ob-notion-import" aria-label="Review imported Notion habits">
      <div className="ob-section-top">
        <h2>From your Notion tracker</h2>
        <span className="ob-help">{count} included</span>
      </div>
      <p className="ob-help">These entries keep their dates and completion history from Notion. They won’t create extra repeating habits. Uncheck an entry to leave it out of this plan.</p>
      {imported.warnings.length ? <div className="ob-import-warnings"><ul>{imported.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul></div> : null}
      <fieldset disabled={!!flow.busy}>
        <legend className="ob-visually-hidden">Imported Notion entries to keep</legend>
        {imported.occurrences.slice(visiblePage * PAGE_SIZE, (visiblePage + 1) * PAGE_SIZE).map(row => (
          <label className="ob-notion-entry" key={row.id}>
            <input type="checkbox" checked={row.enabled}
              aria-label={`Keep ${row.title}, ${dateLabel(row.date)}`}
              onChange={event => flow.setDraft(draft => {
                const current = currentNotionImport(draft)?.occurrences.find(entry => entry.id === row.id);
                if (current) current.enabled = event.target.checked;
              })} />
            <span><strong>{row.title}</strong><span className="ob-notion-entry-meta">
              {dateLabel(row.date)} · {row.done ? "Completed in Notion" : "Not completed"}
              {row.goal ? ` · ${row.goal}` : ""}
            </span></span>
          </label>
        ))}
      </fieldset>
      <Pages page={visiblePage} count={imported.occurrences.length} onChange={setPage} />
    </section>
  );
}
