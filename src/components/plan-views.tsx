"use client";
import { useState } from "react";
import {
  addDays,
  localDate,
  monthDays,
  occurrencesForDate,
  replaceHabit,
  uid,
} from "@/lib/domain";
import type { Goal, Habit } from "@/lib/types";
import {
  Empty,
  GoalSelect,
  Nav,
  PageHeading,
  monthLabel,
  type Planner,
  type View,
} from "./planner-ui";

function GoalEditor({
  goal,
  onSave,
  onCancel,
}: {
  goal?: Goal;
  onSave: (goal: Goal) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(goal?.title || "");
  const [why, setWhy] = useState(goal?.why || "");
  return (
    <form
      className="editor-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim())
          onSave({
            id: goal?.id || uid(),
            title: title.trim(),
            why: why.trim(),
          });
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
          placeholder="Make room for creative work"
        />
      </label>
      <label>
        Why it matters
        <textarea
          rows={2}
          value={why}
          onChange={(e) => setWhy(e.target.value)}
          placeholder="What would this make possible in your everyday life?"
        />
      </label>
      <div className="button-row">
        <button className="outline-button" type="submit">
          Save goal
        </button>
        <button className="text-button" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function HabitEditor({
  planner,
  habit,
  onSave,
  onCancel,
}: {
  planner: Planner;
  habit?: Habit;
  onSave: (habit: Habit, effective: string) => void;
  onCancel: () => void;
}) {
  const today = localDate(new Date(), planner.state.profile.timezone);
  const [title, setTitle] = useState(habit?.title || "");
  const [frequency, setFrequency] = useState<Habit["frequency"]>(
    habit?.frequency || "daily",
  );
  const [weekdays, setWeekdays] = useState(habit?.weekdays || [1]);
  const [monthDay, setMonthDay] = useState(habit?.monthDay || 1);
  const [goalId, setGoalId] = useState(habit?.goalId || "");
  const [smallVersion, setSmallVersion] = useState(habit?.smallVersion || "");
  const [cue, setCue] = useState(habit?.cue || "");
  const [flexible, setFlexible] = useState(habit?.weeklyTarget !== undefined);
  const [weeklyTarget, setWeeklyTarget] = useState(habit?.weeklyTarget || 3);
  const [effective, setEffective] = useState(habit ? today : today);
  return (
    <form
      className="editor-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || (frequency === "weekly" && !flexible && !weekdays.length))
          return;
        onSave(
          {
            id: habit?.id || uid(),
            title: title.trim(),
            frequency,
            weekdays: frequency === "weekly" && !flexible ? weekdays : [],
            weeklyTarget: frequency === "weekly" && flexible ? weeklyTarget : undefined,
            monthDay,
            goalId: goalId || undefined,
            smallVersion: smallVersion.trim() || undefined,
            cue: cue.trim() || undefined,
            startDate: effective,
          },
          effective,
        );
      }}
    >
      <label>
        What will you do?
        <input
          required
          autoFocus
          maxLength={180}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Write for 30 minutes"
        />
      </label>
      <div className="form-columns">
        <label>
          How often?
          <select
            value={frequency === "weekly" && flexible ? "flexible" : frequency}
            onChange={(e) => {
              setFlexible(e.target.value === "flexible");
              setFrequency(e.target.value === "flexible" ? "weekly" : e.target.value as Habit["frequency"]);
            }}
          >
            <option value="daily">Every day</option>
            <option value="weekly">On chosen weekdays</option>
            <option value="flexible">A few days per week</option>
            <option value="monthly">Once a month</option>
          </select>
        </label>
        <label>
          {habit ? "Apply changes from" : "Start on"}
          <input
            required
            type="date"
            min={today}
            value={effective}
            onChange={(e) => setEffective(e.target.value)}
          />
        </label>
      </div>
      {frequency === "weekly" && flexible ? <label>
        Days per week
        <input required type="number" min={1} max={7} value={weeklyTarget} onChange={(e) => setWeeklyTarget(Number(e.target.value))} />
        <span className="fine-print">Choose the days as you go. Each day counts once, Sunday–Saturday.</span>
      </label> : null}
      {frequency === "weekly" && !flexible ? (
        <fieldset className="weekday-options">
          <legend>Choose the days</legend>
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => (
            <label key={day}>
              <input
                type="checkbox"
                checked={weekdays.includes(i)}
                onChange={() =>
                  setWeekdays((v) =>
                    v.includes(i) ? v.filter((x) => x !== i) : [...v, i],
                  )
                }
              />
              {day}
            </label>
          ))}
          {!weekdays.length ? (
            <span className="error-text">Choose at least one day.</span>
          ) : null}
        </fieldset>
      ) : null}
      {frequency === "monthly" ? (
        <label>
          Day of the month
          <input
            required
            type="number"
            min={1}
            max={31}
            value={monthDay}
            onChange={(e) => setMonthDay(Number(e.target.value))}
          />
          <span className="fine-print">
            For shorter months, use the last day available.
          </span>
        </label>
      ) : null}
      <label htmlFor="habit-goal">
        Connected goal
        <GoalSelect
          id="habit-goal"
          value={goalId}
          onChange={setGoalId}
          planner={planner}
        />
      </label>
      <label>
        A cue to help you begin <span className="optional">optional</span>
        <input maxLength={240} value={cue} onChange={(e) => setCue(e.target.value)} placeholder="After I make my morning coffee" />
      </label>
      <label>
        A smaller version, if it helps{" "}
        <span className="optional">optional</span>
        <input
          maxLength={180}
          value={smallVersion}
          onChange={(e) => setSmallVersion(e.target.value)}
          placeholder="Write for 5 minutes"
        />
        <span className="fine-print">
          You choose what is appropriate. This records partial progress, not a
          completed full habit.
        </span>
      </label>
      {habit ? (
        <p className="fine-print">
          Earlier dates keep the habit and schedule they already had.
        </p>
      ) : null}
      <div className="button-row">
        <button type="submit" className="outline-button">
          Save habit
        </button>
        <button type="button" className="text-button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function MilestoneEditor({
  planner,
  month,
  onClose,
}: {
  planner: Planner;
  month: string;
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [goalId, setGoalId] = useState(planner.state.goals[0]?.id || "");
  const [targetMonth, setTargetMonth] = useState(month);
  const [targetDate, setTargetDate] = useState("");
  const [habitIds, setHabitIds] = useState<string[]>([]);
  return (
    <form
      className="editor-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || !goalId) return;
        planner.update((d) =>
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
        onClose();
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
          placeholder="Finish one small creative project"
        />
      </label>
      <div className="form-columns">
        <label>
          For this goal
          <select
            required
            value={goalId}
            onChange={(e) => setGoalId(e.target.value)}
          >
            <option value="" disabled>
              Choose a goal
            </option>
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
            value={targetMonth}
            onChange={(e) => { setTargetMonth(e.target.value); setTargetDate(""); }}
          />
        </label>
      </div>
      <label>
        Target date <span className="optional">optional</span>
        <input type="date" min={targetMonth ? `${targetMonth}-01` : undefined} max={targetMonth ? monthDays(targetMonth).filter(Boolean).at(-1) || undefined : undefined} value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
      </label>
      {planner.state.habits.length ? (
        <fieldset>
          <legend>Habits that support it</legend>
          <div className="check-options">
            {planner.state.habits
              .filter((h) => !h.endDate || h.endDate >= localDate(new Date(), planner.state.profile.timezone))
              .map((h) => (
                <label key={h.id}>
                  <input
                    type="checkbox"
                    checked={habitIds.includes(h.id)}
                    onChange={() =>
                      setHabitIds((ids) =>
                        ids.includes(h.id)
                          ? ids.filter((id) => id !== h.id)
                          : [...ids, h.id],
                      )
                    }
                  />
                  {h.title}
                </label>
              ))}
          </div>
        </fieldset>
      ) : null}
      <div className="button-row">
        <button className="outline-button" type="submit">
          Add milestone
        </button>
        <button className="text-button" type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function GoalsView({
  planner,
  month,
  onView,
}: {
  planner: Planner;
  month: string;
  onView: (view: View) => void;
}) {
  const [goalEditor, setGoalEditor] = useState<Goal | "new" | null>(null);
  const [habitEditor, setHabitEditor] = useState<Habit | "new" | null>(null);
  const [newMilestone, setNewMilestone] = useState(false);
  const today = localDate(new Date(), planner.state.profile.timezone);
  const activeHabits = planner.state.habits.filter(
    (h) => !h.endDate || h.endDate >= today,
  );
  const milestones = planner.state.milestones.filter((m) => m.month === month);
  const saveGoal = (goal: Goal) => {
    planner.update((d) => {
      const index = d.goals.findIndex((g) => g.id === goal.id);
      if (index >= 0) d.goals[index] = goal;
      else d.goals.push(goal);
    });
    setGoalEditor(null);
  };
  const saveHabit = (habit: Habit, effective: string) => {
    planner.update((d) => {
      if (habitEditor !== "new" && habitEditor)
        replaceHabit(d, habitEditor.id, habit, effective);
      else d.habits.push(habit);
    });
    setHabitEditor(null);
  };
  return (
    <div className="standard-page">
      <PageHeading eyebrow="The life you’re making room for" title="My Goals" />
      <section className="plan-section">
        <div className="section-title-row">
          <h2>Your direction</h2>
          <button className="text-button" onClick={() => setGoalEditor("new")}>
            + Add a goal
          </button>
        </div>
        {goalEditor ? (
          <GoalEditor
            key={typeof goalEditor === "string" ? "new" : goalEditor.id}
            goal={goalEditor === "new" ? undefined : goalEditor}
            onSave={saveGoal}
            onCancel={() => setGoalEditor(null)}
          />
        ) : null}
        {!planner.state.goals.length && !goalEditor ? (
          <Empty>
            <p>Start with something you want more of in your ordinary life.</p>
            <button
              className="outline-button"
              onClick={() => setGoalEditor("new")}
            >
              Choose your first goal
            </button>
          </Empty>
        ) : (
          <div className="goal-list">
            {planner.state.goals.map((goal, i) => (
              <article className="goal-row" key={goal.id}>
                <span className="goal-number">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3>{goal.title}</h3>
                  {goal.why ? <p>{goal.why}</p> : null}
                </div>
                <button
                  className="text-button"
                  onClick={() => setGoalEditor(goal)}
                  aria-label={`Edit goal ${goal.title}`}
                >
                  Edit
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
      <section className="plan-section">
        <div className="section-title-row">
          <h2>The everyday part</h2>
          <button className="text-button" onClick={() => setHabitEditor("new")}>
            + Add a habit
          </button>
        </div>
        <p className="section-description">
          Small, specific actions that fit your life.
        </p>
        {habitEditor ? (
          <HabitEditor
            key={typeof habitEditor === "string" ? "new" : habitEditor.id}
            planner={planner}
            habit={habitEditor === "new" ? undefined : habitEditor}
            onSave={saveHabit}
            onCancel={() => setHabitEditor(null)}
          />
        ) : null}
        {activeHabits.length ? (
          <ul className="routine-list">
            {activeHabits.map((habit) => (
              <li key={habit.id}>
                <div>
                  <h3>{habit.title}</h3>
                  <p>
                    {habit.frequency === "daily"
                      ? "Every day"
                      : habit.frequency === "weekly"
                        ? habit.weeklyTarget ? `${habit.weeklyTarget} days per week · choose as you go` : habit.weekdays
                            .map(
                              (i) =>
                                [
                                  "Sun",
                                  "Mon",
                                  "Tue",
                                  "Wed",
                                  "Thu",
                                  "Fri",
                                  "Sat",
                                ][i],
                            )
                            .join(", ")
                        : `Monthly · day ${habit.monthDay}`}
                    {habit.goalId
                      ? ` · ${planner.state.goals.find((g) => g.id === habit.goalId)?.title || ""}`
                      : ""}
                    {habit.startDate > today
                      ? ` · starts ${habit.startDate}`
                      : ""}
                  </p>
                  {habit.cue ? <p className="fine-print">Cue: {habit.cue}</p> : null}
                  {habit.smallVersion ? (
                    <p className="fine-print">
                      Smaller version: {habit.smallVersion}
                    </p>
                  ) : null}
                </div>
                <div className="row-actions">
                  <button
                    className="text-button"
                    onClick={() => setHabitEditor(habit)}
                    aria-label={`Edit habit ${habit.title}`}
                  >
                    Edit
                  </button>
                  <button
                    className="text-button"
                    onClick={() => {
                      if (
                        window.confirm(
                          `End “${habit.title}” from today? Previous dates will stay as they are.`,
                        )
                      )
                        planner.update((d) => {
                          const h = d.habits.find((v) => v.id === habit.id);
                          if (h) h.endDate = addDays(today, -1);
                        });
                    }}
                    aria-label={`End habit ${habit.title}`}
                  >
                    End
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : !habitEditor ? (
          <p className="muted">
            No recurring habits yet. Add one here or import your Notion tracker
            in Setup.
          </p>
        ) : null}
      </section>
      <section className="plan-section">
        <div className="section-title-row">
          <h2>{monthLabel(month)} milestones</h2>
          <button
            className="text-button"
            disabled={!planner.state.goals.length}
            onClick={() => setNewMilestone(true)}
          >
            + Add a milestone
          </button>
        </div>
        <p className="section-description">
          A meaningful step you decide to take this month.
        </p>
        {newMilestone ? (
          <MilestoneEditor
            planner={planner}
            month={month}
            onClose={() => setNewMilestone(false)}
          />
        ) : null}
        {milestones.length ? (
          <ul className="milestone-list">
            {milestones.map((m) => (
              <li key={m.id}>
                <label>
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
                      {
                        planner.state.goals.find((g) => g.id === m.goalId)
                          ?.title
                      }
                      {m.targetDate ? ` · Target: ${m.targetDate}` : ""}
                    </small>
                  </span>
                </label>
                <button
                  className="text-button"
                  aria-label={`Remove milestone ${m.title}`}
                  onClick={() =>
                    planner.update((d) => {
                      d.milestones = d.milestones.filter((x) => x.id !== m.id);
                    })
                  }
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">
            {planner.state.goals.length
              ? "Nothing chosen yet. Leave some room, or add a step you’re ready for."
              : "Add a goal first, then choose a milestone if you’d like."}
          </p>
        )}
      </section>
      <Nav view="goals" onView={onView} />
    </div>
  );
}

export function ReflectionView({
  planner,
  month,
  setMonth,
  today,
  onView,
}: {
  planner: Planner;
  month: string;
  setMonth: (month: string) => void;
  today: string;
  onView: (view: View) => void;
}) {
  const reflection = planner.state.reflections[month] || {
    enjoyed: "",
    progress: "",
    adjust: "",
  };
  const rows = monthDays(month)
    .filter((d): d is string => !!d && d <= today)
    .flatMap((d) => occurrencesForDate(planner.state, d));
  const full = rows.filter((r) => r.status === "done").length;
  const small = rows.filter((r) => r.status === "small").length;
  return (
    <div className="standard-page reflection-page">
      <PageHeading
        eyebrow={`${monthLabel(month)} ${month.slice(0, 4)}`}
        title="Monthly Reflection"
      >
        <p>A little space to notice what’s working.</p>
      </PageHeading>
      <label className="month-select">
        Reflect on{" "}
        <input
          type="month"
          value={month}
          onChange={(e) => {
            if (e.target.value) setMonth(e.target.value);
          }}
        />
      </label>
      <section className="reflection-intention">
        <label htmlFor="month-intention">This month, I’m making room for</label>
        <input
          id="month-intention"
          maxLength={120}
          placeholder="Make room for creativity."
          value={planner.state.intentions[month] || ""}
          onChange={(e) =>
            planner.update((d) => {
              d.intentions[month] = e.target.value;
              d.profile.reviewedMonths = [...new Set([...(d.profile.reviewedMonths || []), month])];
            })
          }
        />
      </section>
      <div className="reflection-numbers">
        <span>
          <strong>{full}</strong> habits completed
        </span>
        <span>
          <strong>{small}</strong> smaller versions
        </span>
        <span>
          <strong>
            {
              planner.state.milestones.filter(
                (m) => m.month === month && m.done,
              ).length
            }
          </strong>{" "}
          milestones reached
        </span>
      </div>
      <p className="fine-print reflection-caption">
        Recorded through{" "}
        {month < today.slice(0, 7)
          ? "the end of this month"
          : month === today.slice(0, 7)
            ? "today"
            : "the start of this month"}
        . Your notes matter just as much as the numbers.
      </p>
      <div className="reflection-prompts">
        {(
          [
            [
              "enjoyed",
              "What did you enjoy?",
              "The people, places, routines, or moments you want more of.",
            ],
            [
              "progress",
              "What moved forward?",
              "Something you tried, learned, or made space for.",
            ],
            [
              "adjust",
              "What would you like to adjust?",
              "Keep what helps. Give yourself permission to change the rest.",
            ],
          ] as const
        ).map(([key, label, placeholder], i) => (
          <label key={key}>
            <span className="prompt-number">0{i + 1}</span>
            <span>{label}</span>
            <textarea
              rows={4}
              value={reflection[key]}
              placeholder={placeholder}
              onChange={(e) =>
                planner.update((d) => {
                  d.reflections[month] = {
                    ...reflection,
                    [key]: e.target.value,
                  };
                })
              }
            />
          </label>
        ))}
      </div>
      <Nav view="reflection" onView={onView} />
    </div>
  );
}
