"use client";

import { useState } from "react";
import {
  changeMonth,
  localDate,
  managedHabits,
  monthDays,
  moveHabit,
  pausedThrough,
  periodProgress,
  previousIntention,
  reviewMonth,
  uid,
  upcomingHabit,
} from "@/lib/domain";
import type { Goal, Habit, PlannerState } from "@/lib/types";
import { monthLabel, parseDate, PhotoImage, shortDate, type Planner, type View } from "./planner-ui";
import { AddHabit, HabitMenu, dateLabel, EditorDialog, scheduleLabel } from "./habit-controls";
import styles from "./plan.module.css";

export { AddHabit, HabitMenu };

type MonthProps = {
  month: string;
  setMonth: (month: string) => void;
};
type ViewProps = MonthProps & {
  planner: Planner;
  onView: (view: View) => void;
  onDay: (date: string) => void;
};
type MonthContext = {
  planner: Planner;
  month: string;
  today: string;
};
type Evidence = ReturnType<typeof periodProgress>;

function monthProgress(state: PlannerState, month: string, today: string, goalId?: string) {
  const end = monthDays(month).at(-1)!;
  return periodProgress(state, month + "-01", end < today ? end : today, goalId);
}

function monthTitle(month: string) {
  return monthLabel(month) + " " + month.slice(0, 4);
}

function count(n: number, unit: string, plural = unit + "s") {
  return n + " " + (n === 1 ? unit : plural);
}

function MonthPicker({ month, setMonth }: MonthProps) {
  return (
    <div className={styles.picker}>
      <button
        className={styles.link}
        aria-label="Previous month"
        disabled={month <= "1000-01"}
        onClick={() => setMonth(changeMonth(month, -1))}
      >
        ←
      </button>
      <label>
        {monthTitle(month)}
        <input
          type="month"
          value={month}
          aria-label="Choose month"
          min="1000-01"
          max="9999-12"
          onChange={(event) => {
            const next = event.target.value;
            if (/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(next)) setMonth(next);
          }}
        />
      </label>
      <button
        className={styles.link}
        aria-label="Next month"
        disabled={month >= "9999-12"}
        onClick={() => setMonth(changeMonth(month, 1))}
      >
        →
      </button>
    </div>
  );
}

function GoalEditor({
  planner,
  goal,
  onClose,
  onSaved,
}: {
  planner: Planner;
  goal?: Goal;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [title, setTitle] = useState(goal?.title || "");
  const [why, setWhy] = useState(goal?.why || "");
  const [failed, setFailed] = useState(false);
  return (
    <EditorDialog title={goal ? "Edit goal" : "Add goal"} onCancel={onClose}>
      <form
        className={styles.editor}
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          const next = { id: goal?.id || uid(), title: title.trim(), why: why.trim() };
          if (
            planner.update((d) => {
              const index = d.goals.findIndex((g) => g.id === next.id);
              if (index >= 0) d.goals[index] = next;
              else d.goals.push(next);
            })
          )
            onSaved(next.id);
          else setFailed(true);
        }}
      >
        <label>
          Your goal
          <input
            autoFocus
            required
            maxLength={180}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Publish my first essay"
          />
        </label>
        <label>
          Why it matters (optional)
          <textarea
            rows={3}
            maxLength={20000}
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            placeholder="What would this make possible in your everyday life?"
          />
        </label>
        {failed && <p role="alert">{planner.notice || "Couldn’t save this goal. Please try again."}</p>}
        <button type="submit" className={styles.save} disabled={!title.trim()}>
          Save goal
        </button>
      </form>
    </EditorDialog>
  );
}

function MilestoneEditor({
  planner,
  month,
  today,
  initialGoal,
  onClose,
  setMonth,
}: MonthContext &
  MonthProps & {
    initialGoal?: string;
    onClose: () => void;
  }) {
  const [title, setTitle] = useState("");
  const [goalId, setGoalId] = useState(initialGoal || planner.state.goals[0]?.id || "");
  const [targetMonth, setTargetMonth] = useState(month);
  const [targetDate, setTargetDate] = useState("");
  const [habitIds, setHabitIds] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const habits = managedHabits(planner.state, today);
  const validMonth = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(targetMonth);
  return (
    <EditorDialog title="Add milestone" onCancel={onClose}>
      <form
        className={styles.editor}
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim() || !goalId || !validMonth) return;
          const saved = planner.update((d) =>
            d.milestones.push({
              id: uid(),
              title: title.trim(),
              goalId,
              month: targetMonth,
              targetDate: targetDate || undefined,
              habitIds,
              done: false,
            }),
          );
          if (saved) {
            if (targetMonth !== month) setMonth(targetMonth);
            onClose();
          } else setFailed(true);
        }}
      >
        <label>
          A milestone you choose
          <input
            required
            autoFocus
            maxLength={180}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Send the first draft"
          />
        </label>
        <label>
          For this goal
          <select required value={goalId} onChange={(e) => setGoalId(e.target.value)}>
            {planner.state.goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Month
          <input
            required
            type="month"
            min="1000-01"
            max="9999-12"
            value={targetMonth}
            onChange={(e) => {
              setTargetMonth(e.target.value);
              setTargetDate("");
            }}
          />
        </label>
        <label>
          Target date (optional)
          <input
            type="date"
            min={validMonth ? targetMonth + "-01" : undefined}
            max={validMonth ? monthDays(targetMonth).at(-1) || undefined : undefined}
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
          />
        </label>
        {!!habits.length && (
          <details>
            <summary>Habits that support it</summary>
            {habits.map((h) => (
              <label className={styles.check} key={h.id}>
                <input
                  type="checkbox"
                  checked={habitIds.includes(h.id)}
                  onChange={() =>
                    setHabitIds((ids) =>
                      ids.includes(h.id) ? ids.filter((id) => id !== h.id) : [...ids, h.id],
                    )
                  }
                />
                {h.title}
              </label>
            ))}
          </details>
        )}
        {failed && <p role="alert">{planner.notice || "Couldn’t save this milestone. Please try again."}</p>}
        <button type="submit" className={styles.save} disabled={!title.trim() || !validMonth}>
          Add milestone
        </button>
      </form>
    </EditorDialog>
  );
}

function Milestones({
  planner,
  month,
  today,
  goalId,
  setMonth,
}: MonthContext & MonthProps & { goalId?: string }) {
  const [adding, setAdding] = useState(false);
  const milestones = planner.state.milestones.filter(
    (m) => m.month === month && (!goalId || m.goalId === goalId),
  );
  if (!planner.state.goals.length && !milestones.length) return null;
  return (
    <section className={styles.section}>
      <div className={styles.heading}>
        <h2>Milestones</h2>
        {!!planner.state.goals.length && (
          <button className={styles.link} onClick={() => setAdding(true)}>
            + Add milestone
          </button>
        )}
      </div>
      {adding && (
        <MilestoneEditor
          planner={planner}
          month={month}
          today={today}
          setMonth={setMonth}
          initialGoal={goalId}
          onClose={() => setAdding(false)}
        />
      )}
      {milestones.map((m) => (
        <div key={m.id} className={styles.row}>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={m.done}
              onChange={() =>
                planner.update((d) => {
                  const target = d.milestones.find((x) => x.id === m.id);
                  if (target) target.done = !target.done;
                })
              }
            />
            <span>
              {m.title}
              <small>
                {[
                  !goalId && planner.state.goals.find((g) => g.id === m.goalId)?.title,
                  m.targetDate && shortDate(m.targetDate),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
          </label>
          <button
            className={styles.link}
            aria-label={`Remove milestone ${m.title}`}
            onClick={() => {
              if (window.confirm(`Remove “${m.title}” from your milestones?`))
                planner.update((d) => {
                  d.milestones = d.milestones.filter((x) => x.id !== m.id);
                });
            }}
          >
            Remove
          </button>
        </div>
      ))}
    </section>
  );
}

function HabitSummary({
  habit,
  planner,
  today,
  showGoal,
}: {
  habit: Habit;
  planner: Planner;
  today: string;
  showGoal: boolean;
}) {
  const paused = pausedThrough(habit, habit.startDate > today ? habit.startDate : today);
  const goal = showGoal && planner.state.goals.find((g) => g.id === habit.goalId);
  return (
    <>
      {habit.startDate > today && <small>From {dateLabel(habit.startDate)}</small>}
      {habit.title}
      <small>
        {scheduleLabel(habit)}
        {goal && " · " + goal.title}
      </small>
      {paused && <small className={styles.accent}>Paused through {dateLabel(paused)}</small>}
      {habit.cue && <small>{habit.cue}</small>}
      {habit.smallVersion && <small>Smaller version · {habit.smallVersion}</small>}
    </>
  );
}

function HabitList({
  planner,
  today,
  goalId,
}: Pick<MonthContext, "planner" | "today"> & { goalId?: string }) {
  const [ordering, setOrdering] = useState(false);
  const habits = managedHabits(planner.state, today).filter((h) => !goalId || h.goalId === goalId);
  return (
    <section className={styles.section}>
      <div className={styles.heading}>
        <h2>{goalId ? "Linked habits" : "My habits"}</h2>
        <div>
          {!goalId && habits.length > 1 && (
            <button type="button" className={styles.link} onClick={() => setOrdering(!ordering)}>
              {ordering ? "Done" : "Reorder"}
            </button>
          )}
          {!ordering && <AddHabit planner={planner} goalId={goalId} />}
        </div>
      </div>
      {habits.map((habit, index) => {
        const next = upcomingHabit(planner.state, habit.id, today);
        return (
          <div key={habit.id}>
            <div className={styles.row}>
              <div>
                <HabitSummary planner={planner} habit={habit} today={today} showGoal={!goalId} />
              </div>
              {ordering ? (
                <div className={styles.move}>
                  <button
                    className={styles.link}
                    disabled={!index}
                    aria-label={`Move ${habit.title} up`}
                    onClick={() => planner.update((d) => moveHabit(d, habit.id, -1))}
                  >
                    ↑
                  </button>
                  <button
                    className={styles.link}
                    disabled={index === habits.length - 1}
                    aria-label={`Move ${habit.title} down`}
                    onClick={() => planner.update((d) => moveHabit(d, habit.id, 1))}
                  >
                    ↓
                  </button>
                </div>
              ) : (
                <HabitMenu planner={planner} habit={habit} />
              )}
            </div>
            {next && !ordering && (
              <div className={styles.row}>
                <div>
                  <HabitSummary planner={planner} habit={next} today={today} showGoal />
                </div>
                <HabitMenu planner={planner} habit={next} />
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

function EvidenceRow({
  label,
  evidence,
  onDay,
}: {
  label: string;
  evidence: Evidence;
  onDay: ViewProps["onDay"];
}) {
  const { dates, fullDates, smallDates } = evidence;
  if (!dates.length) return <p className={styles.noLog}>{label} · No entries</p>;
  return (
    <details className={styles.record}>
      <summary>
        <span>{label}</span>
        <span aria-hidden="true" className={styles.tally}>
          {dates.map((date) => (
            <i key={date} className={smallDates.includes(date) ? styles.partial : undefined} />
          ))}
        </span>
        <span>
          {fullDates.length} full · {smallDates.length} smaller
        </span>
      </summary>
      <div className={styles.dates}>
        {dates.map((date) => (
          <button key={date} className={styles.link} onClick={() => onDay(date)}>
            {shortDate(date)} · {fullDates.includes(date) ? "Full" : "Smaller"} →
          </button>
        ))}
      </div>
    </details>
  );
}

function Memory({ planner, dates, onDay }: { planner: Planner; dates: string[]; onDay: ViewProps["onDay"] }) {
  const date = [...dates].reverse().find((d) => planner.state.notes[d]?.trim());
  if (!date) return null;
  return (
    <blockquote className={styles.memory}>
      <button className={styles.link} onClick={() => onDay(date)}>
        Your note · {shortDate(date)} →
      </button>
      <p>{planner.state.notes[date]}</p>
    </blockquote>
  );
}

function GoalHistory({
  planner,
  month,
  today,
  goal,
  onDay,
  onView,
  onEdit,
  setMonth,
}: MonthContext & ViewProps & { goal: Goal; onEdit: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const { state } = planner;
  const current = monthProgress(state, month, today, goal.id);
  const recentMonths = [changeMonth(month, -2), changeMonth(month, -1), month].filter((m) => m.length === 7);
  const earlier = [
    ...new Set(
      Object.values(state.occurrences)
        .filter(
          (o) =>
            o.status !== "todo" &&
            o.goalId === goal.id &&
            o.date <= today &&
            o.date.slice(0, 7) < recentMonths[0],
        )
        .map((o) => o.date.slice(0, 7)),
    ),
  ].sort();
  const photos = state.photos
    .filter((p) => p.goalId === goal.id)
    .sort((a, b) => Number(b.favorite) - Number(a.favorite))
    .slice(0, state.profile.photoCount);
  return (
    <div className={styles.journal}>
      <div>
        {!!photos.length && (
          <div className={styles.photos}>
            {photos.map((photo) => (
              <div className="frame" key={photo.id}>
                <PhotoImage photo={photo} src={planner.photoUrl(photo)} fillFrame />
              </div>
            ))}
          </div>
        )}
        {goal.why && <p className={styles.reason}>{goal.why}</p>}
        <div className={styles.heading}>
          <button className={styles.link} onClick={onEdit}>
            Edit goal
          </button>
          <button className={styles.link} onClick={() => onView("vision")}>
            {photos.length ? "Vision Board →" : "Link photos on your Vision Board →"}
          </button>
        </div>
        <Milestones planner={planner} month={month} today={today} setMonth={setMonth} goalId={goal.id} />
      </div>
      <section>
        <h2>
          {month > today.slice(0, 7)
            ? monthTitle(month) + " is ahead."
            : current.dates.length
              ? `${count(current.dates.length, "day")} toward this goal in ${monthLabel(month)}.`
              : `No entries in ${monthLabel(month)}.`}
        </h2>
        <div className={styles.heading}>
          <span className={styles.kicker}>Days logged</span>
          {!!earlier.length && (
            <button className={styles.link} onClick={() => setExpanded(!expanded)}>
              {expanded ? "Recent months" : "All months"}
            </button>
          )}
        </div>
        {[...(expanded ? earlier : []), ...recentMonths]
          .filter((m) => m <= today.slice(0, 7))
          .map((m) => (
            <EvidenceRow
              key={m}
              label={parseDate(m + "-01").toLocaleDateString("en-US", { month: "short", year: "numeric" })}
              evidence={m === month ? current : monthProgress(state, m, today, goal.id)}
              onDay={onDay}
            />
          ))}
        <small>
          {month === today.slice(0, 7) && "Through " + shortDate(today) + ". "}Each day counts once. A full
          action takes priority over a smaller one.
        </small>
        <Memory planner={planner} dates={current.dates} onDay={onDay} />
        <button className={styles.link} onClick={() => onView("reflection")}>
          Reflect on {monthLabel(month)} →
        </button>
      </section>
    </div>
  );
}

export function GoalsView({
  planner,
  month,
  onView,
  onDay,
  setMonth,
  initialGoalId,
  onGoal,
}: ViewProps & { initialGoalId?: string; onGoal: (id: string) => void }) {
  const [editing, setEditing] = useState<Goal | "new">();
  const { state } = planner;
  const today = localDate(new Date(), state.profile.timezone);
  const goal = state.goals.find((g) => g.id === initialGoalId);
  const show = (id?: string) => {
    setEditing(undefined);
    if (id) onGoal(id);
    else onView("goals");
  };
  return (
    <div className={styles.page}>
      <header className={styles.title}>
        {goal && (
          <button className={styles.link} onClick={() => show()}>
            ← All goals &amp; habits
          </button>
        )}
        <h1>{goal ? goal.title : "My goals"}</h1>
        <MonthPicker month={month} setMonth={setMonth} />
      </header>
      {editing && (
        <GoalEditor
          planner={planner}
          goal={editing === "new" ? undefined : editing}
          onClose={() => setEditing(undefined)}
          onSaved={show}
        />
      )}
      {goal ? (
        <GoalHistory
          planner={planner}
          goal={goal}
          month={month}
          today={today}
          setMonth={setMonth}
          onDay={onDay}
          onView={onView}
          onEdit={() => setEditing(goal)}
        />
      ) : (
        <section className={styles.section}>
          <div className={styles.heading}>
            <h2>Days by goal</h2>
            <button className={styles.link} onClick={() => setEditing("new")}>
              + Add goal
            </button>
          </div>
          {state.goals.map((g) => {
            const days = monthProgress(state, month, today, g.id).dates.length;
            return (
              <button className={styles.goalLink} key={g.id} onClick={() => show(g.id)}>
                <span>{g.title}</span>
                <small>{days ? count(days, "day") : "View"} →</small>
              </button>
            );
          })}
          {!state.goals.length && (
            <p className={styles.hint}>Give a habit a purpose, or keep it on its own.</p>
          )}
        </section>
      )}
      <HabitList planner={planner} today={today} goalId={goal?.id} />
      {!goal && <Milestones planner={planner} month={month} today={today} setMonth={setMonth} />}
    </div>
  );
}

function Intention({ planner, month }: { planner: Planner; month: string }) {
  const next = changeMonth(month, 1);
  const current = planner.state.intentions[month] || "";
  const saved = planner.state.intentions[next]?.trim();
  const reviewed = planner.state.profile.reviewedMonths?.includes(next);
  const previous = previousIntention(planner.state, next);
  const [draft, setDraft] = useState<string>();
  return (
    <section className={styles.section}>
      <label className={styles.prompt}>
        {monthLabel(month)} intention
        <input
          id="month-intention"
          maxLength={120}
          placeholder="This month, I’m making room for…"
          value={current}
          onChange={(e) =>
            planner.update((d) => {
              d.intentions[month] = e.target.value;
              d.profile.reviewedMonths = [...new Set([...(d.profile.reviewedMonths || []), month])];
            })
          }
        />
      </label>
      <h2>Looking ahead to {monthLabel(next)}</h2>
      {draft !== undefined ? (
        <form
          className={styles.editor}
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim() && planner.update((d) => reviewMonth(d, next, "write", draft)))
              setDraft(undefined);
          }}
        >
          <label>
            {monthLabel(next)} intention
            <input required maxLength={120} value={draft} onChange={(e) => setDraft(e.target.value)} />
          </label>
          <div className={styles.heading}>
            <button className={styles.save} type="submit" disabled={!draft.trim()}>
              Save intention
            </button>
            <button className={styles.link} type="button" onClick={() => setDraft(undefined)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          {saved && <p>{saved}</p>}
          {!saved && reviewed && <p className={styles.hint}>You left this month open.</p>}
          {!saved && !reviewed && previous && !current.trim() && <p>Last intention · {previous}</p>}
          <div className={styles.actions}>
            {!saved && !reviewed && previous && (
              <button
                className={styles.link}
                onClick={() => planner.update((d) => reviewMonth(d, next, "keep"))}
              >
                Keep this intention
              </button>
            )}
            <button className={styles.link} onClick={() => setDraft(saved || previous || "")}>
              {saved || previous ? "Revise" : "Write an intention"}
            </button>
            {!saved && !reviewed && (
              <button
                className={styles.link}
                onClick={() => planner.update((d) => reviewMonth(d, next, "skip"))}
              >
                Skip for now
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

const prompts = [
  ["progress", "What moved forward?", "Something you tried, learned, or made space for."],
  ["enjoyed", "What did you enjoy?", "The people, places, routines, or moments you want more of."],
  ["adjust", "What would you like to adjust?", "What would you keep or change?"],
] as const;

export function ReflectionView({ planner, month, today, setMonth, onDay }: ViewProps & { today: string }) {
  const { state } = planner;
  const entries = monthProgress(state, month, today);
  const milestones = state.milestones.filter((m) => m.month === month && m.done).length;
  const notes = Object.keys(state.notes)
    .filter((date) => date.startsWith(month + "-") && date <= today && state.notes[date]?.trim())
    .sort();
  const photo = state.photos.find((p) => p.favorite) || state.photos[0];
  const prompt = ([key, label, placeholder]: (typeof prompts)[number]) => (
    <label key={key} className={styles.prompt}>
      {label}
      <textarea
        rows={3}
        maxLength={20000}
        value={state.reflections[month]?.[key] || ""}
        placeholder={placeholder}
        onChange={(event) =>
          planner.update((d) => {
            const reflection = (d.reflections[month] ??= { enjoyed: "", progress: "", adjust: "" });
            reflection[key] = event.target.value;
          })
        }
      />
    </label>
  );
  return (
    <div className={styles.page}>
      <header className={styles.title}>
        <h1>Reflection</h1>
        <MonthPicker month={month} setMonth={setMonth} />
      </header>
      <div className={styles.journal} key={month}>
        <section>
          <h2>{count(entries.dates.length, "day")} logged</h2>
          <p className={styles.hint}>
            {count(entries.done, "full entry", "full entries")} · {count(entries.small, "smaller version")} ·{" "}
            {count(milestones, "milestone")} reached
          </p>
          {month === today.slice(0, 7) && <small>Through {shortDate(today)}</small>}
          {month > today.slice(0, 7) && <small>This month hasn’t started yet.</small>}
          {!!entries.dates.length && <EvidenceRow label="All habits" evidence={entries} onDay={onDay} />}
          {state.goals.map((goal) => {
            const progress = monthProgress(state, month, today, goal.id);
            return progress.dates.length ? (
              <EvidenceRow key={goal.id} label={goal.title} evidence={progress} onDay={onDay} />
            ) : null;
          })}
          {!!entries.dates.length && (
            <small>
              Open a line to see the dates. Each day counts once. A full action takes priority over a smaller
              one.
            </small>
          )}
          {!!notes.length ? (
            <Memory planner={planner} dates={notes} onDay={onDay} />
          ) : (
            photo && (
              <div className={styles.photos}>
                <div className="frame">
                  <PhotoImage photo={photo} src={planner.photoUrl(photo)} fillFrame />
                </div>
              </div>
            )
          )}
        </section>
        <section>
          {prompt(prompts[0])}
          <details>
            <summary>More reflection prompts</summary>
            {prompts.slice(1).map(prompt)}
          </details>
          <Intention planner={planner} month={month} />
        </section>
      </div>
    </div>
  );
}
