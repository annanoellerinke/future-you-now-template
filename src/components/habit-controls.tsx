"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  addDays,
  endHabit,
  firstPlannedDate,
  habitLogged,
  localDate,
  pauseHabit,
  pausedThrough,
  replaceHabit,
  resumeHabit,
  scheduleChanged,
  uid,
  upcomingHabit,
} from "@/lib/domain";
import type { Habit } from "@/lib/types";
import { parseDate, type Planner } from "./planner-ui";
import styles from "./plan.module.css";

const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function scheduleLabel(habit: Habit) {
  if (habit.weeklyTarget)
    return `${habit.weeklyTarget} ${habit.weeklyTarget === 1 ? "day" : "days"} a week · flexible`;
  if (habit.frequency === "monthly") return `Monthly · day ${habit.monthDay}`;
  if (habit.weekdays.length)
    return [...habit.weekdays]
      .sort()
      .map((i) => days[i])
      .join(", ");
  return "Every day";
}

export function dateLabel(date: string) {
  return parseDate(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function EditorDialog({
  title,
  onCancel,
  children,
}: {
  title: string;
  onCancel: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <div className={styles.heading}>
        <h2 id={heading}>{title}</h2>
        <button type="button" className={styles.link} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {children}
    </dialog>
  );
}

type EditorProps = {
  planner: Planner;
  habit?: Habit;
  goalId?: string;
  onClose: () => void;
};

export function AddHabit({ planner, goalId }: Pick<EditorProps, "planner" | "goalId">) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <button className={styles.link} type="button" onClick={() => setAdding(true)}>
        <i aria-hidden="true" className={styles.plus}>
          +
        </i>{" "}
        Add habit
      </button>
      {adding && <HabitEditor planner={planner} goalId={goalId} onClose={() => setAdding(false)} />}
    </>
  );
}

export function HabitMenu({ planner, habit }: { planner: Planner; habit: Habit }) {
  const [editing, setEditing] = useState(false);
  const today = localDate(new Date(), planner.state.profile.timezone);
  // Historical entries remain checkable. Only a current or future schedule can change.
  if (habit.endDate && habit.endDate < today) return null;
  return (
    <>
      <button
        className={styles.link}
        type="button"
        aria-label={`Edit habit ${habit.title}`}
        onClick={() => setEditing(true)}
      >
        Edit
      </button>
      {editing && <HabitEditor planner={planner} habit={habit} onClose={() => setEditing(false)} />}
    </>
  );
}

type Action = "Pause" | "Resume" | "End";

function HabitChange({
  planner,
  habit,
  action,
  today,
  onClose,
  onBack,
}: {
  planner: Planner;
  habit: Habit;
  action: Action;
  today: string;
  onClose: () => void;
  onBack: () => void;
}) {
  const earliest = habit.startDate > today ? habit.startDate : today;
  const [date, setDate] = useState(earliest);
  const [failed, setFailed] = useState(false);
  return (
    <EditorDialog title={action + " habit"} onCancel={onBack}>
      <form
        className={styles.editor}
        onSubmit={(event) => {
          event.preventDefault();
          const saved = planner.update((state) => {
            if (action === "Pause") pauseHabit(state, habit.id, date);
            else if (action === "Resume") resumeHabit(state, habit.id, date);
            else endHabit(state, habit.id);
          });
          if (saved) onClose();
          else setFailed(true);
        }}
      >
        <p>{habit.title}</p>
        {action !== "End" && (
          <label>
            {action === "Pause" ? "Pause through" : "Resume on"}
            <input
              type="date"
              required
              min={earliest}
              max="9999-12-30"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
        )}
        <p className={styles.hint} aria-live="polite">
          {action === "End"
            ? "This removes the habit from your schedule starting today."
            : action === "Pause"
              ? date &&
                date.length === 10 &&
                date >= earliest &&
                date < "9999-12-31" &&
                `Your schedule resumes on ${dateLabel(addDays(date, 1))}.`
              : "Your usual schedule will apply from this date."}{" "}
          All recorded entries stay in your calendar.
        </p>
        {failed && <p role="alert">{planner.notice || "Couldn’t save this change. Please try again."}</p>}
        <button className={styles.save} type="submit">
          {action} habit
        </button>
      </form>
    </EditorDialog>
  );
}

function HabitEditor({ planner, habit, goalId: linkedGoal, onClose }: EditorProps) {
  const { state } = planner;
  const today = localDate(new Date(), state.profile.timezone);
  const [action, setAction] = useState<Action>();
  const [title, setTitle] = useState(habit?.title || "");
  const [repeat, setRepeat] = useState<Habit["frequency"] | "flexible">(
    habit?.weeklyTarget
      ? "flexible"
      : habit?.frequency === "daily" && habit.weekdays.length
        ? "weekly"
        : habit?.frequency || "daily",
  );
  const [weekdays, setWeekdays] = useState(habit?.weekdays || []);
  const [monthDay, setMonthDay] = useState(String(habit?.monthDay || 1));
  const [target, setTarget] = useState(String(habit?.weeklyTarget || 3));
  const [goalId, setGoalId] = useState(habit?.goalId || linkedGoal || "");
  const [goalTitle, setGoalTitle] = useState("");
  const newGoal = useId();
  const [smallVersion, setSmallVersion] = useState(habit?.smallVersion || "");
  const [cue, setCue] = useState(habit?.cue || "");
  const [chosenDate, setChosenDate] = useState<string>();
  const [failed, setFailed] = useState(false);

  const draft: Habit = {
    ...habit,
    id: habit?.id || "",
    startDate: today,
    title: title.trim(),
    frequency:
      repeat === "flexible"
        ? "weekly"
        : repeat === "weekly" && habit?.frequency === "daily" && habit.weekdays.length
          ? "daily"
          : repeat,
    weekdays: repeat === "weekly" ? [...weekdays].sort() : [],
    weeklyTarget: repeat === "flexible" ? Number(target) : undefined,
    monthDay: repeat === "monthly" ? Number(monthDay) : habit?.monthDay || 1,
    goalId: goalId || undefined,
    smallVersion: smallVersion.trim() || undefined,
    cue: cue.trim() || undefined,
  };
  const changed = habit && scheduleChanged(habit, draft);
  const logged = habit && habitLogged(state, habit.id, today);
  const scheduled = habit && upcomingHabit(state, habit.id, today);
  const previous =
    habit &&
    habit.startDate > today &&
    state.habits.find(
      (h) =>
        (h.seriesId ?? h.id) === (habit.seriesId ?? habit.id) && h.endDate === addDays(habit.startDate, -1),
    );
  const min = previous && previous.startDate >= today ? addDays(previous.startDate, 1) : today;
  const defaultStart =
    habit && habit.startDate > today ? habit.startDate : changed && logged ? addDays(today, 1) : today;
  const effective = chosenDate ?? defaultStart;
  const max = scheduled ? addDays(scheduled.startDate, -1) : "9999-12-31";
  const paused = habit && pausedThrough(habit, habit.startDate > today ? habit.startDate : today);
  const missingDays = repeat === "weekly" && !weekdays.length;
  const first =
    effective.length === 10 &&
    effective >= min &&
    effective <= max &&
    !missingDays &&
    firstPlannedDate({ ...draft, startDate: effective });
  if (action && habit)
    return (
      <HabitChange
        action={action}
        habit={habit}
        planner={planner}
        today={today}
        onBack={() => setAction(undefined)}
        onClose={onClose}
      />
    );

  return (
    <EditorDialog title={habit ? "Edit habit" : "Add habit"} onCancel={onClose}>
      <form
        className={styles.editor}
        onSubmit={(event) => {
          event.preventDefault();
          if (!draft.title || missingDays || (goalId === newGoal && !goalTitle.trim())) return;
          const saved = planner.update((data) => {
            const next = { ...draft, id: habit?.id || uid(), startDate: effective };
            if (goalId === newGoal) {
              next.goalId = uid();
              data.goals.push({ id: next.goalId, title: goalTitle.trim(), why: "" });
            }
            if (!habit) data.habits.push(next);
            else if (
              changed ||
              next.title !== habit.title ||
              next.cue !== habit.cue ||
              next.goalId !== habit.goalId ||
              next.smallVersion !== habit.smallVersion ||
              (habit.startDate > today && effective !== habit.startDate)
            ) {
              replaceHabit(data, habit.id, next, effective);
            }
          });
          if (saved) onClose();
          else setFailed(true);
        }}
      >
        <label>
          What will you do?
          <input
            required
            autoFocus={!habit}
            maxLength={180}
            value={title}
            placeholder="Write for 30 minutes"
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Repeat
          <select value={repeat} onChange={(e) => setRepeat(e.target.value as typeof repeat)}>
            <option value="daily">Every day</option>
            <option value="weekly">On chosen weekdays</option>
            <option value="flexible">A few days per week</option>
            <option value="monthly">Once a month</option>
          </select>
        </label>
        {repeat === "weekly" && (
          <fieldset className={styles.weekdays}>
            <legend>Choose the days</legend>
            {days.map((day, i) => (
              <label key={day}>
                <input
                  type="checkbox"
                  checked={weekdays.includes(i)}
                  onChange={() =>
                    setWeekdays((values) =>
                      values.includes(i) ? values.filter((n) => n !== i) : [...values, i],
                    )
                  }
                />
                {day}
              </label>
            ))}
            {missingDays && <span className={styles.hint}>Choose at least one day.</span>}
          </fieldset>
        )}
        {repeat === "flexible" && (
          <label>
            Days per week
            <input
              type="number"
              required
              min={1}
              max={7}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
            <span className={styles.hint}>
              Choose as you go. Each day counts once, Sunday through Saturday.
            </span>
          </label>
        )}
        {repeat === "monthly" && (
          <label>
            Day of the month
            <input
              type="number"
              required
              min={1}
              max={31}
              value={monthDay}
              onChange={(e) => setMonthDay(e.target.value)}
            />
            <span className={styles.hint}>Shorter months use the last available day.</span>
          </label>
        )}
        <label>
          {habit ? (changed ? "New schedule begins" : "Apply changes from") : "Start on"}
          <input
            type="date"
            required
            min={min}
            max={max}
            value={effective}
            onChange={(e) => setChosenDate(e.target.value)}
          />
        </label>
        <div className={styles.preview} aria-live="polite">
          {scheduled && (
            <p>Another change starts {dateLabel(scheduled.startDate)}. Edit that schedule in Goals.</p>
          )}
          {logged && <p>Today’s entry stays in place.</p>}
          {habit && !previous && habit.startDate > today && effective > habit.startDate && (
            <p>Your original schedule runs from {dateLabel(habit.startDate)} until the change.</p>
          )}
          {paused && <p>Paused through {dateLabel(paused)}.</p>}
          {first && (!habit || changed || effective > today) && (
            <p>
              {draft.weeklyTarget ? "Available" : "First scheduled day"} · {dateLabel(first)}
            </p>
          )}
          {habit && !logged && !paused && <p>Earlier entries stay in place.</p>}
        </div>
        <details open={!!linkedGoal}>
          <summary>Goal, cue &amp; smaller version</summary>
          <div className={styles.fields}>
            <label>
              Connected goal
              <select value={goalId} onChange={(e) => setGoalId(e.target.value)}>
                <option value="">No specific goal</option>
                {state.goals.map((g) => (
                  <option value={g.id} key={g.id}>
                    {g.title}
                  </option>
                ))}
                <option value={newGoal}>+ Add goal</option>
              </select>
            </label>
            {goalId === newGoal && (
              <label>
                Your goal
                <input
                  required
                  maxLength={180}
                  value={goalTitle}
                  placeholder="Publish my first essay"
                  onChange={(event) => setGoalTitle(event.target.value)}
                />
              </label>
            )}
            <label>
              Cue
              <input
                maxLength={240}
                value={cue}
                placeholder="After my coffee"
                onChange={(e) => setCue(e.target.value)}
              />
            </label>
            <label>
              Smaller version
              <input
                maxLength={180}
                value={smallVersion}
                placeholder="Write one sentence"
                onChange={(e) => setSmallVersion(e.target.value)}
              />
              <span className={styles.hint}>
                This earns a partial mark. You can finish the full habit later.
              </span>
            </label>
          </div>
        </details>
        {failed && <p role="alert">{planner.notice || "Couldn’t save this change. Please try again."}</p>}
        <button
          type="submit"
          className={styles.save}
          disabled={
            !title.trim() ||
            missingDays ||
            effective > max ||
            effective < min ||
            (goalId === newGoal && !goalTitle.trim())
          }
        >
          {habit ? "Save changes" : "Save habit"}
        </button>
        {habit && (
          <div className={styles.heading}>
            <button
              type="button"
              className={styles.link}
              onClick={() => setAction(paused ? "Resume" : "Pause")}
            >
              {paused ? "Resume" : "Pause"} habit
            </button>
            <button type="button" className={styles.danger} onClick={() => setAction("End")}>
              End habit
            </button>
          </div>
        )}
      </form>
    </EditorDialog>
  );
}
