"use client";

import { useEffect, useRef, useState } from "react";
import { createDraftHabit } from "@/lib/onboarding";
import { uid } from "@/lib/domain";
import { selectedNotionOccurrences } from "@/lib/onboarding-notion";
import { NotionImportReview } from "./notion-import";
import {
  Heading,
  Optional,
  ScheduleSummary,
  SmallAlternative,
  WEEKDAYS,
  type DraftHabit,
  type OnboardingFlow,
} from "./shared";

export function DayStep({ flow }: { flow: OnboardingFlow }) {
  return (
    <>
      <Heading
        chapter="Mini exercise · Your day · About 3 minutes"
        title="Picture an ordinary day you’d love."
        intro="What do you already do or track? Start there, then imagine the rest of your day."
      />
      <div className="ob-day-layout">
        <label className="ob-day-field">
          Your day, in your own words
          <textarea
            autoFocus
            rows={10}
            placeholder="I wake up…"
            value={flow.draft.day}
            onChange={(e) =>
              flow.setDraft((d) => {
                d.day = e.target.value;
              })
            }
          />
          <span className="ob-help">
            Fragments or a few sentences are enough.
          </span>
        </label>
        <aside className="ob-day-prompts">
          <h2>If helpful</h2>
          <p>Where are you, and who is around you?</p>
          <p>How do you spend your time?</p>
          <p>What do you make room for?</p>
          <p>How would you like to feel throughout the day?</p>
          <button className="ob-text-button ob-underlined" onClick={() => flow.setDraft((d) => {
            d.path = "completed";
            d.step = "assets";
          })}>
            Bring a plan or tracker instead →
          </button>
        </aside>
      </div>
    </>
  );
}

export function GoalsStep({ flow }: { flow: OnboardingFlow }) {
  const fields = Array.from(
    { length: Math.max(3, flow.draft.goals.length) },
    (_, i) => flow.draft.goals[i],
  );
  return (
    <>
      <Heading
        chapter="Mini exercise · Your goals · About 3 minutes"
        title="What would you like to work toward?"
        intro="Start with one goal that would bring your life closer to the day you described."
      />
      <div className="ob-goals-layout">
        <aside className="ob-day-summary">
          <div className="ob-section-top">
            <h2>Your ordinary day</h2>
            <button
              className="ob-text-button ob-underlined"
              onClick={() =>
                flow.setDraft((d) => {
                  d.step = "day";
                })
              }
            >
              Edit
            </button>
          </div>
          <blockquote>{flow.draft.day}</blockquote>
          <p>Something you’d like to change, create, or make more room for.</p>
        </aside>
        <section className="ob-goal-fields">
          <h2>Your goals</h2>
          {fields.map((goal, index) => (
            <label key={index}>
              Goal {index + 1}
              {index > 0 ? <Optional /> : null}
              <input
                maxLength={180}
                value={goal?.title || ""}
                onChange={(e) =>
                  flow.setDraft((d) => {
                    while (d.goals.length <= index)
                      d.goals.push({ id: uid(), title: "", why: "" });
                    d.goals[index].title = e.target.value;
                  })
                }
                placeholder={
                  index === 0
                    ? "What would you like to achieve?"
                    : index === 1
                      ? "Another goal you care about"
                      : "Anything else you’d like to work toward"
                }
              />
            </label>
          ))}
          <p className="ob-help">
            One goal is enough to begin. You can refine these later.
          </p>
        </section>
      </div>
    </>
  );
}

export function HabitFields({
  flow,
  habit,
  compact = false,
  quick = false,
}: {
  flow: OnboardingFlow;
  habit: DraftHabit;
  compact?: boolean;
  quick?: boolean;
}) {
  const change = (recipe: (h: DraftHabit) => void) =>
    flow.setDraft((d) => {
      if (quick && !d.habits.length) d.habits.push({ ...habit });
      const h = d.habits.find((h) => h.id === habit.id);
      if (h) recipe(h);
    });
  const frequency =
    habit.frequency === "weekly"
      ? habit.weeklyTarget
        ? "target"
        : "specific"
      : habit.frequency;
  return (
    <div
      className={`ob-habit-fields ${compact ? "ob-habit-fields-compact" : ""}`}
    >
      <label>
        {quick ? "I want to" : "What will you do?"}
        <input
          required={quick}
          maxLength={180}
          value={habit.title}
          onChange={(e) =>
            change((h) => {
              h.title = e.target.value;
            })
          }
          placeholder={quick ? "Write for 30 minutes" : "An action you can tell you’ve completed"}
        />
      </label>
      {!quick && <p className="ob-help">Be specific enough to know when you’ve done it.</p>}
      <div className="ob-habit-schedule">
        <label>
          How often?
          <select
            value={frequency}
            onChange={(e) =>
              change((h) => {
                const value = e.target.value;
                h.frequency =
                  value === "specific" || value === "target"
                    ? "weekly"
                    : (value as DraftHabit["frequency"]);
                h.weeklyTarget = value === "target" ? 3 : undefined;
                h.weekdays = [];
                h.monthDay = 1;
              })
            }
          >
            {!quick && <option value="">Choose frequency</option>}
            <option value="daily">Every day</option>
            <option value="specific">Specific days</option>
            <option value="target">Days per week</option>
            <option value="monthly">Once a month</option>
          </select>
        </label>
        {frequency === "specific" ? (
          <fieldset className="ob-weekday-field">
            <legend>On these days</legend>
            <div className="ob-weekdays">
              {WEEKDAYS.map((day) => (
                <button
                  type="button"
                  key={day.value}
                  aria-pressed={habit.weekdays.includes(day.value)}
                  aria-label={day.full}
                  onClick={() =>
                    change((h) => {
                      h.weekdays = h.weekdays.includes(day.value)
                        ? h.weekdays.filter((x) => x !== day.value)
                        : [...h.weekdays, day.value];
                    })
                  }
                >
                  {day.label}
                </button>
              ))}
            </div>
          </fieldset>
        ) : frequency === "target" ? (
          <label>
            How many days?
            <select
              value={habit.weeklyTarget || 3}
              onChange={(e) =>
                change((h) => {
                  h.weeklyTarget = Number(e.target.value);
                })
              }
            >
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "day" : "days"} each week
                </option>
              ))}
            </select>
          </label>
        ) : frequency === "monthly" ? (
          <label>
            Day of the month
            <input
              type="number"
              min={1}
              max={31}
              value={habit.monthDay}
              onChange={(e) =>
                change((h) => {
                  h.monthDay = Number(e.target.value);
                })
              }
            />
          </label>
        ) : null}
      </div>
      {frequency === "target" ? (
        <p className="ob-help">
          Choose the days as you go. Each day counts once toward your weekly
          goal.
        </p>
      ) : frequency === "monthly" ? (
        <p className="ob-help">
          For shorter months, this falls on the last available day.
        </p>
      ) : null}
      {!quick && (<>
        <label className="ob-cue-field">
          When would this fit? <Optional />
          <input
            maxLength={180}
            value={habit.cue || ""}
            onChange={(e) =>
              change((h) => {
                h.cue = e.target.value;
              })
            }
            placeholder="A time or routine that will help you remember"
          />
        </label>
        <SmallAlternative
          habit={habit}
          onChange={(value) =>
            change((h) => {
              h.smallVersion = value;
            })
          }
        />
      </>)}
      {compact || (!quick && !habit.goalId) ||
      (habit.goalId &&
        !flow.draft.goals.some(
          (g) => g.id === habit.goalId && g.title.trim(),
        )) ? (
        <label className="ob-habit-goal-field">
          Related goal
          <select
            value={habit.goalId || ""}
            onChange={(e) =>
              change((h) => {
                h.goalId = e.target.value || undefined;
              })
            }
          >
            <option value="">No specific goal</option>
            {flow.draft.goals
              .filter((g) => g.title.trim())
              .map((g) => (
                <option value={g.id} key={g.id}>
                  {g.title}
                </option>
              ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}

export function HabitsStep({ flow }: { flow: OnboardingFlow }) {
  const goals = flow.draft.goals.filter((g) => g.title.trim());
  const [selectedId, setSelectedId] = useState<string | null>(
    flow.draft.habits.find((h) => h.enabled)?.id || null,
  );
  const [editingGoal, setEditingGoal] = useState<string | null>(null);
  const initialHabit = useRef<DraftHabit | null>(null);
  if (!initialHabit.current)
    initialHabit.current = createDraftHabit(goals[0]?.id);
  const selected =
    flow.draft.habits.find((h) => h.id === selectedId) ||
    (selectedId === "none"
      ? undefined
      : flow.draft.habits.find((h) => h.enabled));
  const addHabit = (goalId?: string) => {
    const habit = createDraftHabit(goalId);
    flow.setDraft((d) => {
      d.habits.push(habit);
    });
    setSelectedId(habit.id);
  };
  useEffect(() => {
    if (flow.draft.habits.length === 0 && goals[0]) {
      const habit = initialHabit.current!;
      flow.setDraft((d) => {
        if (!d.habits.length) d.habits.push(habit);
      });
      setSelectedId(habit.id);
    }
  }, []);
  return (
    <>
      <Heading
        chapter="Mini exercise · Your habits · About 4 minutes"
        title="What could you do regularly?"
        intro="Choose a small action and a schedule that fit your actual life."
      />
      <div className="ob-habit-layout">
        <aside>
          <h2>Your goals</h2>
          {goals.map((goal, i) => {
            const habits = flow.draft.habits.filter(
              (h) => h.goalId === goal.id && h.enabled,
            );
            return (
              <div className="ob-goal-summary" key={goal.id}>
                <div className="ob-goal-title">
                  <span className="ob-number">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {editingGoal === goal.id ? (
                    <input
                      autoFocus
                      aria-label={`Edit goal ${i + 1}`}
                      value={goal.title}
                      maxLength={180}
                      onChange={(e) =>
                        flow.setDraft((d) => {
                          const g = d.goals.find((g) => g.id === goal.id);
                          if (g) g.title = e.target.value;
                        })
                      }
                    />
                  ) : (
                    <h3>{goal.title}</h3>
                  )}
                </div>
                <div className="ob-goal-meta">
                  <span>
                    {habits.length
                      ? `${habits.length} ${habits.length === 1 ? "habit" : "habits"}`
                      : "No habit yet"}
                  </span>
                  <button
                    className="ob-text-button ob-underlined"
                    onClick={() =>
                      setEditingGoal(editingGoal === goal.id ? null : goal.id)
                    }
                  >
                    {editingGoal === goal.id ? "Done" : "Edit goal"}
                  </button>
                </div>
                {habits.map((h) => (
                  <button
                    className={`ob-habit-tab ${h.id === selected?.id ? "is-selected" : ""}`}
                    key={h.id}
                    onClick={() => setSelectedId(h.id)}
                    aria-pressed={h.id === selected?.id}
                  >
                    {h.title || "Write your habit"}
                    <span>
                      {h.id === selected?.id
                        ? "Editing this habit"
                        : "Edit habit"}
                    </span>
                  </button>
                ))}
                <button
                  className="ob-text-button ob-add-goal-habit"
                  onClick={() => addHabit(goal.id)}
                >
                  + Add a habit
                </button>
              </div>
            );
          })}
          {flow.draft.habits.filter(h => h.enabled && !goals.some(g => g.id === h.goalId)).map(h => (
            <button className={`ob-habit-tab ${h.id === selected?.id ? "is-selected" : ""}`}
              key={h.id} onClick={() => setSelectedId(h.id)} aria-pressed={h.id === selected?.id}>
              {h.title || "Write your habit"}
              <span>No specific goal</span>
            </button>
          ))}
          <p className="ob-help ob-goal-note">
            You can keep a goal in your plan without adding a habit yet.
          </p>
        </aside>
        <section className="ob-habit-editor">
          {selected && selected.enabled ? (
            <>
              <h2>
                {selected.goalId
                  ? `A habit for ${flow.draft.goals.find((g) => g.id === selected.goalId)?.title || "your goal"}`
                  : "Your habit"}
              </h2>
              <HabitFields flow={flow} habit={selected} />
              <div className="ob-habit-options">
                <button
                  className="ob-text-button"
                  onClick={() => addHabit(selected.goalId)}
                >
                  + Add another habit
                </button>
                <button
                  className="ob-text-button ob-underlined"
                  onClick={() => {
                    flow.setDraft((d) => {
                      const h = d.habits.find((h) => h.id === selected.id);
                      if (h) h.enabled = false;
                    });
                    setSelectedId("none");
                  }}
                >
                  Leave this habit for later
                </button>
              </div>
            </>
          ) : (
            <div className="ob-empty-habit">
              <h2>A little room to begin.</h2>
              <p>
                Choose a goal to add an action, or continue with your goals for
                now.
              </p>
              {goals[0] ? (
                <button
                  className="ob-button"
                  onClick={() => addHabit(goals[0].id)}
                >
                  Add a habit
                </button>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

export function ReviewStep({ flow }: { flow: OnboardingFlow }) {
  const [editingGoal, setEditingGoal] = useState<string | null>(null);
  const [editingHabit, setEditingHabit] = useState<string | null>(null);
  const mini = flow.draft.path === "mini";
  const goals = flow.draft.goals;
  const enabled = flow.draft.habits.filter((h) => h.enabled);
  const importedCount = selectedNotionOccurrences(flow.draft).length;
  const missingSchedule = (h: DraftHabit) =>
    !h.frequency ||
    (h.frequency === "weekly" && !h.weeklyTarget && !h.weekdays.length) ||
    (h.frequency === "monthly" && (!Number.isInteger(h.monthDay) || h.monthDay < 1 || h.monthDay > 31));
  const missing = enabled.filter(missingSchedule).length;
  const normalized = (h: DraftHabit) => h.title.trim().toLowerCase().replace(/\s+/g, " ");
  const titles = new Map<string, number>();
  for (const h of enabled) titles.set(normalized(h), (titles.get(normalized(h)) || 0) + 1);
  const repeated = (h: DraftHabit) => !!h.title.trim() && (titles.get(normalized(h)) || 0) > 1;
  // Keep the rows stable while typing, even once a missing schedule is filled in.
  const [toCheck] = useState(() => new Set(
    enabled.filter(h => missingSchedule(h) || repeated(h) || !h.title.trim()).map(h => h.id),
  ));
  const checkFirst = flow.draft.habits.filter(h => toCheck.has(h.id));
  const settled = flow.draft.habits.filter(h => !toCheck.has(h.id));
  const addGoal = () => {
    const goal = { id: uid(), title: "", why: "" };
    flow.setDraft((d) => {
      d.goals.push(goal);
    });
    setEditingGoal(goal.id);
  };
  const addHabit = (goalId?: string) => {
    const habit = createDraftHabit(goalId);
    flow.setDraft((d) => {
      d.habits.push(habit);
    });
    setEditingHabit(habit.id);
  };
  const renderHabit = (habit: DraftHabit) => {
    const patch = (recipe: (h: DraftHabit) => void) =>
      flow.setDraft((d) => {
        const h = d.habits.find((h) => h.id === habit.id);
        if (h) recipe(h);
      });
    return (
      <div
        className={`ob-review-habit ${!habit.enabled ? "is-excluded" : ""}`}
        key={habit.id}
      >
        <div className="ob-section-top">
          <h4>{habit.title || "Your new habit"}</h4>
          <button
            aria-expanded={editingHabit === habit.id}
            className="ob-text-button ob-underlined"
            onClick={() =>
              setEditingHabit(editingHabit === habit.id ? null : habit.id)
            }
          >
            {editingHabit === habit.id ? "Done editing" : habit.enabled && missingSchedule(habit) ? "Set schedule" : "Edit habit"}
          </button>
        </div>
        {editingHabit === habit.id ? (
          <HabitFields flow={flow} habit={habit} compact />
        ) : (
          <>
            <p
              className={`ob-schedule-summary ${missingSchedule(habit) && habit.enabled ? "is-missing" : ""}`}
            >
              {toCheck.has(habit.id) && habit.goalId && <>{goals.find(g => g.id === habit.goalId)?.title} · </>}
              <ScheduleSummary habit={habit} />
              {habit.enabled && habit.cue && <> · {habit.cue}</>}
              {habit.enabled && habit.smallVersion && <> · Smaller goal: {habit.smallVersion}</>}
            </p>
            {habit.enabled && repeated(habit) && (
              <p className="ob-help">This title appears more than once. Check both schedules.</p>
            )}
          </>
        )}
        {(!habit.enabled || editingHabit === habit.id || missingSchedule(habit) || repeated(habit)) && (
          <button
            className="ob-text-button ob-underlined ob-include-habit"
            onClick={() => {
              patch((h) => { h.enabled = !h.enabled; });
              if (editingHabit === habit.id) setEditingHabit(null);
            }}
          >
            {habit.enabled ? "Leave this habit out for now" : "Include this habit"}
          </button>
        )}
      </div>
    );
  };
  return (
    <>
      <Heading
        chapter={
          mini ? "Mini exercise · Your plan · About 2 minutes" : undefined
        }
        title={mini ? "Review your plan." : "Review your goals & habits."}
        intro={
          mini
            ? "Here’s what you’ve chosen. You can edit it now or change it later."
            : "Check that this reflects your plans. You can edit every detail."
        }
      />
      <div className="ob-review-summary">
        <p>
          {goals.filter((g) => g.title.trim()).length}{" "}
          {goals.filter((g) => g.title.trim()).length === 1 ? "goal" : "goals"}{" "}
          · {enabled.length} {enabled.length === 1 ? "habit" : "habits"}
          {importedCount ? ` · ${importedCount} dated Notion ${importedCount === 1 ? "entry" : "entries"}` : ""}
        </p>
        {missing ? (
          <p className="ob-missing-count">
            {missing} {missing === 1 ? "schedule" : "schedules"} to confirm
          </p>
        ) : null}
        {mini && flow.draft.day ? (
          <details>
            <summary>View your ideal day</summary>
            <p>{flow.draft.day}</p>
          </details>
        ) : null}
      </div>
      {flow.draft.documents.length ? (
        <details className="ob-source-notes">
          <summary>Review your source notes</summary>
          {flow.draft.documents.map((document) => (
            <section key={document.id}>
              <h3>{document.name}</h3>
              <pre>{document.text}</pre>
            </section>
          ))}
        </details>
      ) : null}
      {checkFirst.length > 0 && (
        <section className="ob-review-row ob-check-first">
          <div>
            <h2>Check these first</h2>
            <p className="ob-help">Review repeated actions and any missing details.</p>
          </div>
          <div className="ob-review-habits">{checkFirst.map(renderHabit)}</div>
        </section>
      )}
      {goals.length || settled.length ? <div className="ob-review-column-headings">
        <h2>Your goals</h2>
        <h2>Habits that support them</h2>
      </div> : null}
      <div className="ob-review-table">
        {goals.map((goal, i) => {
          const habits = settled.filter((h) => h.goalId === goal.id);
          return (
            <section className="ob-review-row" key={goal.id}>
              <div className="ob-review-goal">
                <span className="ob-number">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  {editingGoal === goal.id ? (
                    <div className="ob-goal-edit-fields">
                      <label>
                        Goal
                        <input
                          autoFocus
                          maxLength={180}
                          value={goal.title}
                          onChange={(e) =>
                            flow.setDraft((d) => {
                              const g = d.goals.find((g) => g.id === goal.id);
                              if (g) g.title = e.target.value;
                            })
                          }
                        />
                      </label>
                      <label>
                        Why it matters <Optional />
                        <textarea
                          rows={2}
                          value={goal.why}
                          onChange={(e) =>
                            flow.setDraft((d) => {
                              const g = d.goals.find((g) => g.id === goal.id);
                              if (g) g.why = e.target.value;
                            })
                          }
                        />
                      </label>
                      <button
                        className="ob-text-button ob-underlined"
                        onClick={() => setEditingGoal(null)}
                      >
                        Done editing
                      </button>
                      <button
                        className="ob-text-button"
                        onClick={() => {
                          if (
                            window.confirm(
                              "Remove this goal? Its habits will stay in your draft without a goal.",
                            )
                          ) {
                            flow.setDraft((d) => {
                              d.goals = d.goals.filter((g) => g.id !== goal.id);
                              d.habits.forEach((h) => {
                                if (h.goalId === goal.id) h.goalId = undefined;
                              });
                              if (d.milestone.goalId === goal.id)
                                d.milestone.goalId = "";
                            });
                            setEditingGoal(null);
                          }
                        }}
                      >
                        Remove goal
                      </button>
                    </div>
                  ) : (
                    <>
                      <h3>{goal.title || "Write your goal"}</h3>
                      <button
                        className="ob-text-button ob-underlined"
                        onClick={() => setEditingGoal(goal.id)}
                      >
                        Edit goal
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="ob-review-habits">
                {habits.length ? (
                  habits.map(renderHabit)
                ) : checkFirst.some(h => h.goalId === goal.id) ? (
                  <p className="ob-help">See the habits above.</p>
                ) : (
                  <div className="ob-no-habit">
                    <p>No habits yet.</p>
                  </div>
                )}
                <button
                  className="ob-text-button"
                  onClick={() => addHabit(goal.id)}
                >
                  + Add a habit
                </button>
              </div>
            </section>
          );
        })}
        {settled.some((h) => !h.goalId) ? (
          <section className="ob-review-row">
            <div className="ob-review-goal">
              <div>
                <h3>Other habits</h3>
                <p className="ob-help">
                  You can connect these to a goal or keep them on their own.
                </p>
              </div>
            </div>
            <div className="ob-review-habits">
              {settled.filter((h) => !h.goalId).map(renderHabit)}
            </div>
          </section>
        ) : null}
      </div>
      <NotionImportReview flow={flow} />
      {!goals.length && !flow.draft.habits.length && !importedCount ? (
        <div className="ob-empty-review">
          <h2>Your plan starts here.</h2>
          <p>
            Add a habit or a goal in your own words. You can keep source notes open above
            as you review.
          </p>
        </div>
      ) : null}
      <div className="ob-review-add">
        <button className="ob-text-button" onClick={addGoal}>
          + Add a goal
        </button>
        <button className="ob-text-button" onClick={() => addHabit()}>
          {goals.length ? "+ Add a habit without a goal" : "+ Add a habit"}
        </button>
      </div>
      <p className="ob-review-assurance">
        {mini
          ? "Your calendar starts on the date you choose later."
          : "Nothing goes into your calendar until you confirm your plan."}
      </p>
      {missing ? (
        <p className="ob-help ob-review-warning">
          {missing === 1
            ? "Set the missing schedule or leave that habit out to continue."
            : "Set the missing schedules or leave those habits out to continue."}
        </p>
      ) : null}
    </>
  );
}
