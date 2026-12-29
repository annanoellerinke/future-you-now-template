"use client";

import { useRef, useState } from "react";
import type { Planner } from "../planner-ui";
import { EXERCISE_URL, Heading, type OnboardingFlow } from "./shared";
import { createDraftHabit, firstDraftDate, type DraftHabit } from "@/lib/onboarding";
import { localDate, parseDate } from "@/lib/domain";
import { HabitFields } from "./planning";
import { NotionImportPanel } from "./notion-import";

export function WelcomeStep({
  flow, planner, onSettings,
}: {
  flow: OnboardingFlow;
  planner: Planner;
  onSettings: () => void;
}) {
  const { draft } = flow;
  const [firstHabit] = useState<DraftHabit>(() => ({
    ...createDraftHabit(), frequency: "daily",
  }));
  const habit = draft.habits[0] ?? firstHabit;
  // A person who backs out of a longer draft must be able to review all of it.
  // Never silently commit goals, imports or extra habits via the one-habit form.
  const expanded = !!(
    draft.goals.length || draft.day || draft.habits.length > 1 ||
    !habit.enabled || !habit.frequency || habit.goalId || habit.cue || habit.smallVersion ||
    draft.documents.length || draft.photos.length || draft.notionImport || draft.pendingNotes?.trim() ||
    draft.references.notion || draft.references.pinterest || draft.intention || draft.milestone.enabled
  );
  const timezone = flow.existingPlan ? planner.state.profile.timezone : draft.timezone;
  const today = localDate(new Date(), timezone);
  const first = !expanded && draft.startDate ? firstDraftDate(draft) : undefined;
  const firstLabel = first && parseDate(first).toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric",
  });
  const start = (path: "mini" | "completed") => {
    flow.setError("");
    flow.setDraft((d) => {
      if (!expanded && !habit.title.trim()) d.habits = [];
      if (d.pendingNotes?.trim() && path === "mini") {
        d.step = "assets";
        d.intakeTab = "text";
        flow.setError("Add or clear your pasted notes before starting the exercise.");
        return;
      }
      d.path = path;
      d.step = path === "mini" ? "day" : "assets";
    });
  };
  return (
    <div className="ob-welcome">
      <Heading
        chapter="Your first page"
        title={expanded ? "Pick up your plan." : "What’s one habit you’d like to start?"}
        intro={expanded
          ? "Your draft is here. Review what you’ve added or keep planning."
          : flow.existingPlan
            ? "This habit will be added to your existing calendar."
            : "Start with one habit. You can build the rest of your calendar as you go."}
      />
      {expanded && flow.error && <p className="ob-error" role="alert">{flow.error}</p>}
      {expanded ? (
        <button className="ob-button ob-open" onClick={() => flow.setDraft((d) => {
          d.step = d.pendingNotes?.trim() ? "assets" : d.path === "mini" && !d.goals.length ? "day" :
            d.references.notion && !d.notionImport && !d.notionImportSkipped ? "assets" : "review";
        })}>
          Continue my draft <span aria-hidden="true">→</span>
        </button>
      ) : (
        <form className="ob-quick" onSubmit={(event) => {
          event.preventDefault();
          if (!habit.title.trim()) {
            flow.setError("Write one action to begin.");
            return;
          }
          flow.setDraft((d) => {
            d.path = null;
            d.saving = planner.user ? "cloud" : "browser";
          });
          void flow.finish();
        }}>
          <fieldset disabled={!!flow.busy}>
            <HabitFields flow={flow} habit={habit} quick />
            <label className="ob-start">
              Start date
              <input
                type="date"
                required
                value={draft.startDate}
                onChange={(e) => flow.setDraft((d) => {
                  d.startDate = e.target.value;
                  d.month = d.startDate.slice(0, 7);
                })}
              />
            </label>
            {first && first > today && draft.startDate <= today && (
              <p className="ob-help">First scheduled for {firstLabel}.</p>
            )}
            <button className="ob-button ob-open" type="submit">
              {flow.busy ? "One moment…" : draft.startDate > today
                ? firstLabel ? `Open ${firstLabel}` : "Open my first day"
                : "Open today’s page"}
              <span aria-hidden="true">→</span>
            </button>
          </fieldset>
          {flow.error && <p className="ob-error" role="alert">{flow.error}</p>}
          <p className="ob-help ob-privacy">
            {planner.user ? "Saved privately to your account." : (
              <>
                Saved in this browser only. Clearing site data erases your calendar.
                {planner.cloudConfigured && (
                  <>{" "}<button type="button" className="ob-text-button ob-underlined"
                    disabled={!!flow.busy} onClick={() => void flow.signIn()}>
                    Sign in with GitHub to use it across devices
                  </button>.</>
                )}
              </>
            )}
          </p>
          {planner.conflict && <button type="button" className="ob-text-button ob-underlined"
            onClick={onSettings}>Review cloud saving in Setup</button>}
        </form>
      )}
      <nav className="ob-other-paths" aria-label="Other ways to start">
        <button disabled={!!flow.busy} onClick={() => start("completed")}>
          Bring my plan or tracker <span aria-hidden="true">→</span>
        </button>
        <button disabled={!!flow.busy} onClick={() => start("mini")}>
          Try the 15-minute exercise <span aria-hidden="true">→</span>
        </button>
        <a href={EXERCISE_URL} target="_blank" rel="noreferrer">
          Read Anna’s annual exercise <span aria-hidden="true">↗</span>
        </a>
      </nav>
    </div>
  );
}

export function PathStep({ flow }: { flow: OnboardingFlow }) {
  return (
    <>
      <Heading
        title="How would you like to begin?"
        intro="Take time for the full exercise, or make a start with a shorter guided version."
      />
      <div className="ob-path-grid">
        <section className="ob-path-card">
          <div className="ob-section-top">
            <h2>The full exercise</h2>
            <span className="ob-recommended">Recommended</span>
          </div>
          <p>
            Explore your ideal everyday life, then turn it into personal goals,
            imagery, and habits.
          </p>
          <a
            className="ob-button"
            href={EXERCISE_URL}
            target="_blank"
            rel="noreferrer"
          >
            Read Anna’s exercise <span aria-hidden="true">↗</span>
          </a>
          <p className="ob-help">
            Opens on Substack. Come back with your planning document when you’re
            ready.
          </p>
        </section>
        <section className="ob-path-card">
          <h2>The 15-minute version</h2>
          <p>
            Reflect on what matters, choose 1–3 goals, and draft a few realistic
            habits.
          </p>
          <button
            className="ob-button"
            onClick={() =>
              flow.setDraft((d) => {
                d.path = "mini";
                d.step = "day";
              })
            }
          >
            Start the mini version <span aria-hidden="true">→</span>
          </button>
          <p className="ob-help">
            About 15 minutes for planning. Add photos and set up your calendar
            afterward.
          </p>
        </section>
      </div>
      <section className="ob-partial">
        <div>
          <h2>Already started?</h2>
          <p>Use your notes or a partly completed planning document.</p>
        </div>
        <button
          className="ob-text-button"
          onClick={() =>
            flow.setDraft((d) => {
              d.path = "completed";
              d.step = "assets";
            })
          }
        >
          Bring what you’ve written →
        </button>
      </section>
    </>
  );
}

export function AssetsStep({
  flow,
  planner,
}: {
  flow: OnboardingFlow;
  planner: Planner;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const input = flow.draft.intakeTab;
  const text = flow.draft.pendingNotes || "";
  const [dragging, setDragging] = useState(false);
  const addFiles = (files: File[]) => {
    if (files.length) void flow.importFiles(files);
  };
  return (
    <>
      <Heading
        title="What do you already do or track?"
        intro="Paste a routine, bring your tracker or add the annual exercise. You’ll review everything before saving."
      />
      <p className="ob-once">
        One document can cover several items. You only need to upload it once.
      </p>
      <div className="ob-materials">
        <div>
          <ol className="ob-material-list">
            {[
              [
                "Your planning document",
                "Your notes, goals or completed annual exercise.",
                "optional",
              ],
              [
                "Your habits or tracker",
                "A Notion link, tracker export, or written list. Include the timing or frequency you’ve chosen.",
                "if you have one",
              ],
              [
                "Your vision board",
                "A collage or Pinterest board link, if it isn’t already included in your planning document.",
                "optional",
              ],
              [
                "Your photos",
                "Original images from your life or vision board that you’d like to see on your daily pages.",
                "optional",
              ],
            ].map(([title, description, optional], i) => (
              <li key={title}>
                <span className="ob-number">0{i + 1}</span>
                <div>
                  <div className="ob-item-heading">
                    <h2>{title}</h2>
                    {optional ? (
                      <span className="ob-small-label">{optional}</span>
                    ) : null}
                  </div>
                  <p>{description}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="ob-sharing-note">
            Share only what you want included. Personal journal passages can
            stay private.
          </p>
        </div>
        <div>
          <div
            className={`ob-upload-area ${dragging ? "is-dragging" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              addFiles(Array.from(e.dataTransfer.files));
            }}
          >
            <h2>
              {flow.busy ? "Reading your files…" : "Drop your files here"}
            </h2>
            <p>Add everything together, or a little at a time.</p>
            <button
              className="ob-button ob-sans-button"
              disabled={!!flow.busy}
              onClick={() => picker.current?.click()}
            >
              Choose files <span aria-hidden="true">+</span>
            </button>
            <input
              className="ob-visually-hidden"
              ref={picker}
              type="file"
              multiple
              accept=".pdf,.docx,.csv,.txt,.md,.json,image/jpeg,image/png,image/webp"
              aria-label="Choose planning documents and images"
              onChange={(e) => {
                addFiles(Array.from(e.target.files || []));
                e.target.value = "";
              }}
            />
            <p className="ob-formats">
              Documents: PDF, DOCX, CSV, text
              <br />
              Images: JPG, PNG, WebP
            </p>
          </div>
          <p className="ob-other-label">Have a link or written notes?</p>
          <div className="ob-input-tabs">
            {(["text", "notion", "pinterest"] as const).map((option) => (
              <button
                className="ob-button ob-sans-button"
                key={option}
                aria-expanded={input === option}
                onClick={() => flow.setDraft((d) => {
                  d.intakeTab = input === option ? undefined : option;
                })}
              >
                {option === "text"
                  ? "Paste text"
                  : option === "notion"
                    ? "Notion link"
                    : "Pinterest link"}
              </button>
            ))}
          </div>
          {input === "text" ? (
            <form
              className="ob-inline-entry"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) {
                  flow.importText(text, "Pasted planning notes");
                }
              }}
            >
              <label>
                Your planning notes
                <textarea
                  autoFocus
                  rows={7}
                  value={text}
                  maxLength={500000}
                  onChange={(e) => flow.setDraft((d) => {
                    d.pendingNotes = e.target.value;
                  })}
                  placeholder="Paste your own goals, habits, schedules, and any notes you want to include."
                />
              </label>
              <button
                className="ob-button ob-sans-button"
                type="submit"
                disabled={!text.trim() || !!flow.busy}
              >
                Add these notes
              </button>
            </form>
          ) : input ? (
            <div className="ob-inline-entry">
              <label>
                {input === "notion"
                  ? "Your Notion tracker link"
                  : "Your Pinterest board link"}
                <input
                  autoFocus
                  type="url"
                  placeholder={input === "notion" ? "https://www.notion.so/…" : "https://www.pinterest.com/you/board/"}
                  value={flow.draft.references[input]}
                  onChange={(e) =>
                    flow.setDraft((d) => {
                      d.references[input] = e.target.value;
                    })
                  }
                />
              </label>
              {input === "notion" ? (
                <p className="ob-help">
                  Add your link, then connect below to preview and import your existing habits.
                </p>
              ) : (
                <p className="ob-help">
                  The board link is a reference for now. Original photos can be
                  uploaded here. Live Pinterest access is optional later.
                </p>
              )}
            </div>
          ) : null}
          <p className="ob-link-note">
            Links stay private. Nothing is imported or synced until you choose to connect.
          </p>
          {flow.draft.documents.length || flow.draft.photos.length ? (
            <section
              className="ob-added-materials"
              aria-label="Your added materials"
            >
              <h3>Added so far</h3>
              {flow.draft.documents.map((doc) => (
                <details key={doc.id}>
                  <summary>{doc.name}</summary>
                  <pre>
                    {doc.text ||
                      "No readable text was found. You can paste the parts you want to include."}
                  </pre>
                  <button
                    className="ob-text-button ob-underlined"
                    disabled={!!flow.busy}
                    onClick={() => flow.importText(doc.text, doc.name, true)}
                  >
                    Read goals and habits again
                  </button>
                </details>
              ))}
              {flow.draft.photos.length ? (
                <p>
                  {flow.draft.photos.length}{" "}
                  {flow.draft.photos.length === 1 ? "image" : "images"} added ·
                  arrange {flow.draft.photos.length === 1 ? "it" : "them"} in
                  the photos step.
                </p>
              ) : null}
            </section>
          ) : null}
          <p className="ob-later">
            Add what you have. You can fill in gaps later.
          </p>

        </div>
      </div>
      <NotionImportPanel flow={flow} planner={planner} />
    </>
  );
}
