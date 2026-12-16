"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { addDays, changeMonth, monthDays, parseDate } from "@/lib/domain";
import { notionTrackerId } from "@/lib/notion-tracker";
import { Heading, Optional, paletteStyle, type OnboardingFlow } from "./shared";
import type { Planner } from "../planner-ui";

function validMonth(month: string) {
  try {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return false;
    parseDate(`${month}-01`);
    return true;
  } catch {
    return false;
  }
}
function validDate(date: string) {
  try {
    parseDate(date);
    return true;
  } catch {
    return false;
  }
}
function lastDay(month: string) {
  return addDays(`${changeMonth(month, 1)}-01`, -1);
}
function dateLabel(
  value: string,
  options: Intl.DateTimeFormatOptions = { month: "long", day: "numeric" },
) {
  if (!validDate(value)) return "";
  const date = parseDate(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-US", options);
}
export function MonthPreview({ flow }: { flow: OnboardingFlow }) {
  const { draft } = flow;
  const month = validMonth(draft.month)
    ? draft.month
    : draft.startDate.slice(0, 7);
  if (!validMonth(month))
    return <p className="ob-help">Choose a month to see your calendar.</p>;
  const name = dateLabel(`${month}-01`, { month: "long" });
  return (
    <div className="ob-month-preview-wrap">
      <div className="ob-preview-label">
        <h3>Your {name} preview</h3>
        <span>Your first month</span>
      </div>
      <div className="ob-month-preview" style={paletteStyle(draft.palette)}>
        <p className="ob-preview-year">{month.slice(0, 4)}</p>
        <h3>{name}</h3>
        <p className="ob-calendar-subtitle">Calendar</p>
        <div className="ob-mini-month-navigation">
          <span>
            {dateLabel(`${changeMonth(month, -1)}-01`, { month: "long" })}
          </span>
          <span>
            {dateLabel(`${changeMonth(month, 1)}-01`, { month: "long" })}
          </span>
        </div>
        <div className="ob-mini-weekdays">
          {[
            "Sunday",
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday",
            "Saturday",
          ].map((day) => (
            <span aria-label={day} key={day}>
              {day[0]}
            </span>
          ))}
        </div>
        <div className="ob-mini-days">
          {monthDays(month).map((date, i) => (
            <span
              key={date || `blank-${i}`}
              className={`ob-mini-day ${i % 7 === 0 ? "is-sunday" : i % 7 === 6 ? "is-saturday" : ""}`}
              aria-label={
                date === draft.startDate
                  ? `${dateLabel(date)}, start date`
                  : date
                    ? dateLabel(date)
                    : undefined
              }
            >
              {date ? (
                <span className={date === draft.startDate ? "is-start" : ""}>
                  {Number(date.slice(-2))}
                </span>
              ) : null}
            </span>
          ))}
        </div>
        {draft.intention.trim() ? (
          <div className="ob-mini-intention">
            <p>This month</p>
            <strong>{draft.intention}</strong>
          </div>
        ) : null}
      </div>
      <p className="ob-start-note">
        <span aria-hidden="true" />
        Tracking begins {dateLabel(draft.startDate) || "on your chosen date"}.
      </p>
      <p className="ob-before-note">
        Earlier dates won’t count as missed days.
      </p>
    </div>
  );
}

export function MonthStep({ flow }: { flow: OnboardingFlow }) {
  const [editingTimezone, setEditingTimezone] = useState(false);
  const draft = flow.draft;
  const timezones = useMemo(() => {
    try {
      return Intl.supportedValuesOf("timeZone");
    } catch {
      return [
        "UTC",
        "America/New_York",
        "America/Chicago",
        "America/Denver",
        "America/Los_Angeles",
        "Europe/London",
        "Europe/Paris",
        "Asia/Tokyo",
        "Australia/Sydney",
      ];
    }
  }, []);
  const choices = timezones.includes(draft.timezone)
    ? timezones
    : [draft.timezone, ...timezones];
  const end = validMonth(draft.month) ? lastDay(draft.month) : undefined;
  const updateMonth = (month: string) => {
    if (!validMonth(month)) return;
    flow.setDraft((d) => {
      d.month = month;
      const day = Math.max(
        1,
        Math.min(
          Number(d.startDate.slice(-2)) || 1,
          Number(lastDay(month).slice(-2)),
        ),
      );
      d.startDate = `${month}-${String(day).padStart(2, "0")}`;
      if (
        d.milestone.enabled &&
        (d.milestone.targetDate.slice(0, 7) !== month ||
          d.milestone.targetDate < d.startDate)
      )
        d.milestone.targetDate = lastDay(month);
    });
  };
  return (
    <>
      <Heading
        title="Choose your first month."
        intro="Decide when to begin and what you’d like to make room for."
      />
      <div className="ob-month-setup">
        <section>
          <div className="ob-date-fields">
            <label>
              First month
              <input
                type="month"
                value={draft.month}
                onChange={(e) => updateMonth(e.target.value)}
              />
            </label>
            <label>
              Start date
              <input
                type="date"
                value={draft.startDate}
                onChange={(e) =>
                  flow.setDraft((d) => {
                    d.startDate = e.target.value;
                    if (validDate(e.target.value)) {
                      d.month = e.target.value.slice(0, 7);
                      if (
                        d.milestone.enabled &&
                        (d.milestone.targetDate.slice(0, 7) !== d.month ||
                          d.milestone.targetDate < d.startDate)
                      )
                        d.milestone.targetDate = lastDay(d.month);
                    }
                  })
                }
              />
            </label>
          </div>
          <div className="ob-timezone-row">
            <span>
              Time zone:{" "}
              {draft.timezone.replaceAll("_", " ").replaceAll("/", " · ")}
            </span>
            <button
              className="ob-text-button ob-underlined"
              aria-expanded={editingTimezone}
              onClick={() => setEditingTimezone(!editingTimezone)}
            >
              {editingTimezone ? "Done" : "Change"}
            </button>
          </div>
          {editingTimezone ? (
            <label className="ob-timezone-field">
              Your time zone
              <select
                value={draft.timezone}
                onChange={(e) =>
                  flow.setDraft((d) => {
                    d.timezone = e.target.value;
                  })
                }
              >
                {choices.map((zone) => (
                  <option value={zone} key={zone}>
                    {zone.replaceAll("_", " ").replaceAll("/", " · ")}
                  </option>
                ))}
              </select>
              <span className="ob-help">
                Today and your daily habits follow this time zone.
              </span>
            </label>
          ) : null}
          <section className="ob-month-form-section">
            <h2>Your intention for the month</h2>
            <p>A focus or feeling you want to carry through the month.</p>
            <label className="ob-intention-input">
              <span className="ob-visually-hidden">Your monthly intention</span>
              <input
                maxLength={120}
                placeholder="What would you like to make room for?"
                value={draft.intention}
                onChange={(e) =>
                  flow.setDraft((d) => {
                    d.intention = e.target.value;
                  })
                }
              />
            </label>
            <p className="ob-help">
              This appears beneath your calendar. You can change it anytime.
            </p>
            {draft.intention ? (
              <button
                className="ob-text-button ob-underlined"
                onClick={() =>
                  flow.setDraft((d) => {
                    d.intention = "";
                  })
                }
              >
                Skip an intention for now
              </button>
            ) : (
              <p className="ob-help">
                Optional — it’s fine to leave this blank.
              </p>
            )}
          </section>
          <section className="ob-month-form-section">
            <div className="ob-section-title">
              <h2>A milestone for the month</h2>
              <Optional />
            </div>
            <p>One specific step you’d like to finish.</p>
            {draft.milestone.enabled ? (
              <>
                <label>
                  <span className="ob-visually-hidden">Your milestone</span>
                  <input
                    maxLength={180}
                    value={draft.milestone.title}
                    placeholder="A step you choose for this month"
                    onChange={(e) =>
                      flow.setDraft((d) => {
                        d.milestone.title = e.target.value;
                      })
                    }
                  />
                </label>
                <div className="ob-milestone-details">
                  <label>
                    Related goal
                    <select
                      value={draft.milestone.goalId}
                      onChange={(e) =>
                        flow.setDraft((d) => {
                          d.milestone.goalId = e.target.value;
                        })
                      }
                    >
                      <option value="">Choose a goal</option>
                      {draft.goals
                        .filter((g) => g.title.trim())
                        .map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.title}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Aim to finish by
                    <input
                      type="date"
                      value={draft.milestone.targetDate}
                      min={draft.startDate}
                      max={end}
                      onChange={(e) =>
                        flow.setDraft((d) => {
                          d.milestone.targetDate = e.target.value;
                        })
                      }
                    />
                  </label>
                </div>
                <button
                  className="ob-text-button ob-underlined ob-remove-milestone"
                  onClick={() =>
                    flow.setDraft((d) => {
                      d.milestone.enabled = false;
                    })
                  }
                >
                  Remove milestone
                </button>
              </>
            ) : (
              <button
                className="ob-button ob-sans-button"
                onClick={() =>
                  flow.setDraft((d) => {
                    d.milestone.enabled = true;
                    d.milestone.targetDate = validMonth(d.month)
                      ? lastDay(d.month)
                      : "";
                  })
                }
              >
                + Add a milestone
              </button>
            )}
          </section>
        </section>
        <MonthPreview flow={flow} />
      </div>
    </>
  );
}

export function SaveStep({
  flow,
  planner,
  onSettings,
}: {
  flow: OnboardingFlow;
  planner: Planner;
  onSettings: () => void;
}) {
  const draft = flow.draft;
  const goalCount = draft.goals.filter((goal) => goal.title.trim()).length;
  const habitCount = draft.habits.filter(
    (habit) => habit.enabled && habit.title.trim(),
  ).length;
  const localReview = process.env.NEXT_PUBLIC_LOCAL_REVIEW === "1";
  const cloudAvailable = planner.cloudConfigured && !planner.conflict;
  const notionAvailable = flow.providers.notion;
  const hasNotionLink = !!notionTrackerId(draft.references.notion);
  const radioKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      ![
        "ArrowLeft",
        "ArrowRight",
        "ArrowUp",
        "ArrowDown",
        "Home",
        "End",
      ].includes(event.key)
    )
      return;
    event.preventDefault();
    const group = event.currentTarget;
    const value =
      event.key === "Home" || !cloudAvailable
        ? "browser"
        : event.key === "End"
          ? "cloud"
          : draft.saving === "browser"
            ? "cloud"
            : "browser";
    flow.setDraft((d) => {
      d.saving = value;
    });
    requestAnimationFrame(() =>
      group
        .querySelector<HTMLButtonElement>("[role=radio][aria-checked=true]")
        ?.focus(),
    );
  };
  const connect = async () => {
    if (!hasNotionLink) return;
    if (!(await flow.saveLater())) return;
    if (!(await flow.prepareConnection())) return;
    const trackerUrl = draft.references.notion;
    await planner.connect("notion", trackerUrl, () => flow.isCurrentNotionLink(trackerUrl));
  };
  return (
    <>
      <Heading
        title="Your calendar is ready."
        intro="Choose where to save your plan and how you’d like to track it."
      />
      {flow.existingPlan ? (
        <p className="ob-existing-plan">
          These new goals will be added to your existing calendar; your history
          stays intact.
        </p>
      ) : null}
      <div
        className="ob-save-choices"
        role="radiogroup"
        aria-label="Where to save your calendar"
        onKeyDown={radioKeys}
      >
        <button
          type="button"
          className="ob-save-card"
          role="radio"
          tabIndex={draft.saving === "browser" || !cloudAvailable ? 0 : -1}
          aria-checked={draft.saving === "browser"}
          onClick={() =>
            flow.setDraft((d) => {
              d.saving = "browser";
            })
          }
        >
          <span className="ob-radio-dot" aria-hidden="true" />
          <span>
            <span className="ob-save-card-title">This browser</span>
            <span className="ob-save-card-meta">No account needed</span>
            <span className="ob-save-card-description">
              Your goals, habits, and photos stay in this browser on this
              device.
            </span>
            <span className="ob-help">
              Export a backup before clearing browser data.
            </span>
          </span>
        </button>
        <button
          type="button"
          className="ob-save-card"
          role="radio"
          tabIndex={draft.saving === "cloud" && cloudAvailable ? 0 : -1}
          aria-checked={draft.saving === "cloud"}
          disabled={!cloudAvailable}
          onClick={() =>
            flow.setDraft((d) => {
              d.saving = "cloud";
            })
          }
        >
          <span className="ob-radio-dot" aria-hidden="true" />
          <span>
            <span className="ob-save-card-title">Across devices</span>
            <span className="ob-save-card-meta">
              {planner.user
                ? "Signed in · private cloud saving"
                : "Free GitHub sign-in"}
            </span>
            <span className="ob-save-card-description">
              Save your plan privately and open the same calendar on your phone
              or computer.
            </span>
            <span className="ob-help">
              {localReview
                ? "Cloud sign-in is disabled for this local review. You can test browser saving."
                : planner.conflict
                  ? "Resolve the newer cloud copy in Setup first."
                  : cloudAvailable
                    ? "Use your GitHub account, or create a free one."
                    : "Cloud sign-in is not available for this calendar yet. You can use this browser."}
            </span>
          </span>
        </button>
      </div>
      {cloudAvailable && !planner.user ? (
        <p className="ob-github-note">
          New to GitHub?{" "}
          <a href="https://github.com/signup" target="_blank" rel="noreferrer">
            Create a free account ↗
          </a>
        </p>
      ) : null}
      {draft.saving === "cloud" && cloudAvailable && !planner.user ? (
        <div className="ob-cloud-signin">
          <p className="ob-help">
            Your draft is saved before sign-in. You’ll return here to open your
            calendar.
          </p>
        </div>
      ) : null}
      {planner.conflict ? (
        <button className="ob-text-button ob-underlined" onClick={onSettings}>
          Review cloud saving in Setup
        </button>
      ) : null}
      {hasNotionLink ? <section className="ob-notion-option">
        <div>
          <div className="ob-section-title">
            <h2>Also track in Notion</h2>
            <Optional />
          </div>
          <p>
            Connect the tracker link you supplied to keep its imported tasks up
            to date as you check off habits here.
          </p>
          <p className="ob-help">
            {planner.connections.notion
              ? "Notion is connected. Only linked, imported tasks will sync."
              : localReview
                ? "Connections are disabled for this local review. Your calendar works here without them."
                : !notionAvailable
                  ? "Notion isn’t enabled for this calendar yet. You can add it later."
                  : !planner.user
                    ? "Sign in to connect. You can do this later."
                    : "Choose which Notion pages the calendar can access. You can import your tracker in Setup."}
          </p>
        </div>
        <div className="ob-notion-action">
          {planner.connections.notion ? (
            <span className="ob-connected">Connected ✓</span>
          ) : (
            <button
              className="ob-button ob-sans-button"
              disabled={!planner.user || !notionAvailable || !!flow.busy}
              onClick={() => void connect()}
            >
              Connect Notion
            </button>
          )}
          {!planner.user && notionAvailable ? <span>Sign in first</span> : null}
        </div>
      </section> : null}
      <section className="ob-final-summary">
        <h2>Your first month</h2>
        <p>
          {dateLabel(`${draft.month}-01`, { month: "long", year: "numeric" })} ·
          Starting {dateLabel(draft.startDate)}
        </p>
        <p>
          {goalCount} {goalCount === 1 ? "goal" : "goals"} · {habitCount}{" "}
          {habitCount === 1 ? "habit" : "habits"} · {draft.photoCount} photos
          per day
        </p>
        {draft.photos.length < draft.photoCount ? (
          <p className="ob-help">
            {draft.photos.length
              ? draft.photos.length === 1
                ? "Your photo will appear; add more whenever you’re ready."
                : "Your current photos will appear; add more whenever you’re ready."
              : "Your calendar will begin without photos. You can add them anytime."}
          </p>
        ) : null}
      </section>
    </>
  );
}
