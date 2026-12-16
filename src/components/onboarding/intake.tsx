"use client";

import { useRef, useState } from "react";
import type { Planner } from "../planner-ui";
import { EXERCISE_URL, Heading, type OnboardingFlow } from "./shared";

export function WelcomeStep({ flow }: { flow: OnboardingFlow }) {
  return (
    <div className="ob-welcome">
      <Heading
        title={
          <>
            Have you completed the
            <br className="ob-desktop-break" /> annual planning exercise?
          </>
        }
        intro="We’ll use your goals, habits, and images to create your calendar."
      />
      <div className="ob-choice-grid">
        <button
          className="ob-choice"
          onClick={() =>
            flow.setDraft((d) => {
              d.path = "completed";
              d.step = "assets";
            })
          }
        >
          <span className="ob-choice-title">
            Yes, I’ve completed it <span aria-hidden="true">→</span>
          </span>
          <span className="ob-choice-description">
            Bring your planning document <br />
            and any habits or images you have.
          </span>
        </button>
        <button
          className="ob-choice"
          onClick={() =>
            flow.setDraft((d) => {
              d.step = "path";
            })
          }
        >
          <span className="ob-choice-title">
            Not yet <span aria-hidden="true">→</span>
          </span>
          <span className="ob-choice-description">
            Start with the full exercise or <br />a 15-minute mini version.
          </span>
        </button>
      </div>
      <div className="ob-exercise">
        <p>For a thoughtful starting point, try the full exercise.</p>
        <a href={EXERCISE_URL} target="_blank" rel="noreferrer">
          The Annual Planning Exercise That Changed My Life{" "}
          <span aria-hidden="true">↗</span>
        </a>
      </div>
      <p className="ob-computer-hint">
        Gathering documents and photos is easiest on a computer.
        <br />
        You can continue on your phone, too.
      </p>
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
  const [input, setInput] = useState<"text" | "notion" | "pinterest" | null>(
    null,
  );
  const [text, setText] = useState("");
  const [dragging, setDragging] = useState(false);
  const addFiles = (files: File[]) => {
    if (files.length) void flow.importFiles(files);
  };
  return (
    <>
      <Heading
        title="Bring your plans with you."
        intro="Add your completed exercise and the materials you’d like in your calendar."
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
                "Your completed Future You Now document, including your vision, categories, and goals.",
                "",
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
                onClick={() => setInput(input === option ? null : option)}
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
                  setText("");
                  setInput(null);
                }
              }}
            >
              <label>
                Your planning notes
                <textarea
                  autoFocus
                  rows={7}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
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
                  placeholder="https://…"
                  value={flow.draft.references[input]}
                  onChange={(e) =>
                    flow.setDraft((d) => {
                      d.references[input] = e.target.value;
                    })
                  }
                />
              </label>
              {input === "notion" ? (
                <>
                  <p className="ob-help">
                    The link is saved as a reference. To review habits now, add
                    a tracker export or paste your written list.
                  </p>
                  {planner.connections.notion ? (
                    <p className="ob-help">
                      Your existing Notion connection is available in Setup.
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="ob-help">
                  The board link is a reference for now. Original photos can be
                  uploaded here; live Pinterest access is optional later.
                </p>
              )}
            </div>
          ) : null}
          <p className="ob-link-note">
            Adding a link doesn’t turn on syncing.
            <br />
            You can choose whether to connect an account later.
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
          <button
            className="ob-text-button"
            onClick={() =>
              flow.setDraft((d) => {
                d.step = "review";
              })
            }
          >
            I don’t have these materials yet
          </button>
        </div>
      </div>
    </>
  );
}
