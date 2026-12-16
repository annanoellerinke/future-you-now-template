"use client";
import { useEffect, useState } from "react";
import type { Occurrence } from "@/lib/types";
import { matchesNotionTracker } from "@/lib/notion-tracker";
import { SignInButton } from "./account-access";
import {
  addDays,
  changeMonth,
  isFlexibleWeeklyOccurrence,
  monthDays,
  occurrencesForDate,
  photoIdsForDate,
  setOccurrence,
  previousIntention,
  reviewMonth,
  setWeeklyOccurrence,
  weeklyProgressForDate,
} from "@/lib/domain";
import {
  Check,
  Circle,
  Empty,
  GoalSelect,
  Nav,
  PhotoImage,
  monthLabel,
  parseDate,
  shortDate,
  type Planner,
  type View,
} from "./planner-ui";

export function MonthView({
  planner,
  month,
  setMonth,
  today,
  onDay,
  onView,
}: {
  planner: Planner;
  month: string;
  setMonth: (month: string) => void;
  today: string;
  onDay: (date: string) => void;
  onView: (view: View) => void;
}) {
  const { state } = planner;
  return (
    <div className="month-page">
      <header className="month-heading">
        <p className="month-year">{month.slice(0, 4)}</p>
        <h1>{monthLabel(month)}</h1>
        <p className="calendar-label">Calendar</p>
      </header>
      <div className="month-navigation">
        <button
          className="text-button"
          onClick={() => setMonth(changeMonth(month, -1))}
          aria-label="Previous month"
        >
          {monthLabel(changeMonth(month, -1))}
        </button>
        <button
          className="text-button"
          onClick={() => setMonth(changeMonth(month, 1))}
          aria-label="Next month"
        >
          {monthLabel(changeMonth(month, 1))}
        </button>
      </div>
      <div
        className="calendar"
        aria-label={`${monthLabel(month)} ${month.slice(0, 4)}`}
      >
        <div className="weekday-row">
          {[
            "Sunday",
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday",
            "Saturday",
          ].map((day, i) => (
            <span
              key={day}
              aria-label={day}
              className={i === 0 ? "sunday" : i === 6 ? "saturday" : ""}
            >
              {day[0]}
            </span>
          ))}
        </div>
        <div className="calendar-grid">
          {monthDays(month).map((date, i) => {
            if (!date)
              return (
                <span
                  className="blank-day"
                  key={`blank-${i}`}
                  aria-hidden="true"
                />
              );
            const rows = occurrencesForDate(state, date);
            const done = rows.filter((r) => r.status === "done").length;
            const isToday = date === today;
            const weekday = parseDate(date).getDay();
            return (
              <button
                key={date}
                type="button"
                className={`calendar-day ${weekday === 0 ? "sunday" : weekday === 6 ? "saturday" : ""} ${isToday ? "is-today" : ""}`}
                onClick={() => onDay(date)}
                aria-current={isToday ? "date" : undefined}
                aria-label={`${shortDate(date)}, ${date.slice(0, 4)}${isToday ? ", today" : ""}${rows.length ? `, ${done} of ${rows.length} habits complete` : ""}`}
              >
                <span className="day-number">
                  {Number(date.slice(-2))}
                  {isToday ? <Circle /> : null}
                </span>
                {done > 0 ? (
                  <span
                    className="calendar-check"
                    title={`${done} habits complete`}
                  >
                    <Check />
                  </span>
                ) : null}
                {isToday ? <span className="today-word">today</span> : null}
              </button>
            );
          })}
        </div>
      </div>
      <p className="calendar-invitation">Choose a day to see your habits.</p>
      <MonthIntention key={month} planner={planner} month={month} today={today} onView={onView} />
      <Nav view="month" onView={onView} />
      <div className="calendar-jump">
        <button
          className="text-button"
          onClick={() => {
            setMonth(today.slice(0, 7));
            onDay(today);
          }}
        >
          Today
        </button>
        <label>
          Go to month{" "}
          <input
            type="month"
            aria-label="Go to month"
            value={month}
            onChange={(e) => {
              if (/^\d{4}-\d{2}$/.test(e.target.value))
                setMonth(e.target.value);
            }}
          />
        </label>
      </div>
    </div>
  );
}

function MonthIntention({ planner, month, today, onView }: {
  planner: Planner; month: string; today: string; onView: (view: View) => void;
}) {
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");
  const intention = planner.state.intentions[month]?.trim();
  const prior = previousIntention(planner.state, month);
  const needsReview = !intention && planner.state.profile.onboarded &&
    month === today.slice(0, 7) && !planner.state.profile.reviewedMonths?.includes(month);
  return <section className="month-intention" aria-label="This month's intention">
    <p>This month</p>
    {intention ? <button className="intention-value text-button" onClick={() => onView("reflection")}>{intention}</button> :
      needsReview ? <>
        <p className="fine-print">A new month. Keep an earlier intention, write one, or leave it open.</p>
        {prior ? <p className="fine-print">Your last intention: {prior}</p> : null}
        {writing ? <form className="inline-form" onSubmit={(event) => {
          event.preventDefault();
          if (draft.trim()) planner.update((state) => reviewMonth(state, month, "write", draft));
        }}>
          <label>Your intention<input autoFocus required maxLength={120} value={draft} onChange={(event) => setDraft(event.target.value)} /></label>
          <button className="outline-button" type="submit">Save intention</button>
        </form> : null}
        <div className="button-row">
          {prior ? <button className="text-button" onClick={() => planner.update((state) => reviewMonth(state, month, "keep"))}>Keep this intention</button> : null}
          {!writing ? <button className="text-button" onClick={() => setWriting(true)}>Write a new one</button> : null}
          <button className="text-button" onClick={() => planner.update((state) => reviewMonth(state, month, "skip"))}>Skip for now</button>
        </div>
      </> : <button className="intention-value text-button" onClick={() => onView("reflection")}>Add an intention, if you like</button>}
  </section>;
}

export function DayView({
  planner,
  date,
  setDate,
  today,
  onView,
}: {
  planner: Planner;
  date: string;
  setDate: (date: string) => void;
  today: string;
  onView: (view: View) => void;
}) {
  const { state, update } = planner;
  const weekly = weeklyProgressForDate(state, date);
  const rows = occurrencesForDate(state, date).filter((row) =>
    !isFlexibleWeeklyOccurrence(row) || !weekly.some((progress) => progress.habit.id === row.habitId));
  const [swapping, setSwapping] = useState(false);
  const ids = photoIdsForDate(state, date);
  const selected = ids
    .map((id) => state.photos.find((p) => p.id === id))
    .filter((p) => !!p);
  const pinned = state.dailyPhotoIds[date];
  const photoKey = ids.join("|");
  useEffect(() => {
    if (!pinned && ids.length)
      update((d) => {
        if (!d.dailyPhotoIds[date]) d.dailyPhotoIds[date] = ids;
      });
  }, [date, pinned, photoKey, update]);
  useEffect(() => {
    setSwapping(false);
  }, [date]);
  const fullDate = parseDate(date);
  const done = rows.filter((r) => r.status === "done").length;
  const small = rows.filter((r) => r.status === "small").length;
  const emptyBrowserCalendar = !planner.user && planner.cloudConfigured &&
    !state.habits.length && !Object.keys(state.occurrences).length;
  const groups = (
    [
      ["daily", "Daily habits"],
      ["weekly", "This week"],
      ["monthly", "This month"],
    ] as const
  ).map(([frequency, label]) => ({
    frequency,
    label,
    rows: rows.filter((r) => r.frequency === frequency),
  }));
  return (
    <div className="daily-page">
      <header className="date-heading">
        <p className="eyebrow">{date.slice(0, 4)}</p>
        <h1>
          {fullDate.toLocaleDateString("en-US", { weekday: "long" })},{" "}
          {fullDate.toLocaleDateString("en-US", { month: "long" })}{" "}
          <span className="date-number">
            {Number(date.slice(-2))}
            {date === today ? <Circle /> : null}
          </span>
        </h1>
      </header>
      <div className="day-navigation">
        <button
          className="text-button"
          onClick={() => setDate(addDays(date, -1))}
        >
          {shortDate(addDays(date, -1))}
        </button>
        {date !== today ? (
          <button
            className="text-button go-today"
            onClick={() => setDate(today)}
          >
            Today
          </button>
        ) : (
          <span className="today-label">today</span>
        )}
        <button
          className="text-button"
          onClick={() => setDate(addDays(date, 1))}
        >
          {shortDate(addDays(date, 1))}
        </button>
      </div>
      <div className="daily-content">
        <div className="daily-writing">
          <p className="day-progress" aria-live="polite">
            {rows.length ? `${done} of ${rows.length} scheduled habits complete` : weekly.length ? "Choose the days that work this week." : emptyBrowserCalendar ? "You’re viewing your browser-only calendar." : "No habits scheduled for this date."}
            {small
              ? ` · ${small} smaller ${small === 1 ? "version" : "versions"}`
              : ""}
          </p>
          {!rows.length && !weekly.length ? (
            <Empty>
              {emptyBrowserCalendar ? <>
                <p>Looking for your saved habits?</p>
                <p>Sign in with the same account to open your cloud calendar, including its habits, photos, and progress.</p>
                <div className="empty-calendar-actions">
                  <SignInButton planner={planner} label="Sign in with GitHub" />
                  <button className="text-button" onClick={() => onView("goals")}>
                    Add habits to this browser
                  </button>
                </div>
                <p className="browser-calendar-note">You can also track here without an account.</p>
              </> : <>
                <p>A little room in your day.</p>
                <p>No habits are scheduled for this date.</p>
              <button
                className="outline-button"
                onClick={() => onView("goals")}
              >
                Choose your habits
              </button>
              </>}
            </Empty>
          ) : (
            groups
              .filter((g) => g.rows.length)
              .map((group) => (
                <section className="habit-section" key={group.frequency}>
                  <h2>{group.label}</h2>
                  <ul className="habits">
                    {group.rows.map((row) => (
                      <li key={row.id}>
                        <div className="habit-main">
                          <label className="habit-label">
                            <input
                              type="checkbox"
                              checked={row.status === "done"}
                              onChange={() =>
                                update((d) =>
                                  setOccurrence(
                                    d,
                                    date,
                                    row.id,
                                    row.status === "done" ? "todo" : "done",
                                  ),
                                )
                              }
                            />
                            <span className="drawn-checkbox" aria-hidden="true">
                              {row.status === "done" ? (
                                <Check />
                              ) : row.status === "small" ? (
                                <span className="small-mark">·</span>
                              ) : null}
                            </span>
                            <span>{row.title}</span>
                          </label>
                          {row.notionPageId ? (
                            <span
                              className={`row-sync ${row.notionSync === "error" ? "error-text" : ""}`}
                              title={!planner.connections.notion || !matchesNotionTracker(planner.notionTrackerLink, row)
                                ? "Add the tracker link, connect Notion, and import that tracker in Setup to sync this task."
                                : row.notionError || "Connected to Notion"}
                            >
                              {!planner.connections.notion || !matchesNotionTracker(planner.notionTrackerLink, row)
                                ? "Notion: paused"
                                : row.notionSync === "pending"
                                ? "Notion: waiting"
                                : row.notionSync === "error"
                                  ? "Notion: retry needed"
                                  : row.notionSync === "synced"
                                    ? "✓ Notion"
                                    : ""}
                            </span>
                          ) : null}
                        </div>
                        {row.cue ? <p className="fine-print">{row.cue}</p> : null}
                        {row.smallVersion ? (
                          <details
                            className="small-version"
                            open={row.status === "small" || undefined}
                          >
                            <summary>
                              {row.status === "small"
                                ? "Smaller version complete"
                                : "A smaller version"}
                            </summary>
                            <p>{row.smallVersion}</p>
                            <button
                              className="text-button"
                              onClick={() =>
                                update((d) =>
                                  setOccurrence(
                                    d,
                                    date,
                                    row.id,
                                    row.status === "small" ? "todo" : "small",
                                  ),
                                )
                              }
                            >
                              {row.status === "small"
                                ? "Undo smaller version"
                                : "Mark smaller version complete"}
                            </button>
                            {row.notionPageId ? (
                              <p className="fine-print">
                                Recorded here as partial progress. When syncing
                                is active, the full Notion task is left unchecked.
                              </p>
                            ) : null}
                          </details>
                        ) : null}
                        {row.notionPageId ? (
                          <ImportedHabitOptions
                            key={row.id}
                            planner={planner}
                            row={row}
                          />
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ))
          )}
          {weekly.length ? <section className="habit-section" aria-label="Flexible weekly habits">
            <h2>Any day this week</h2>
            <p className="fine-print">Sunday–Saturday. Each checked day counts once.</p>
            <ul className="habits">
              {weekly.map((progress) => <li key={progress.habit.id}>
                <label className="habit-label">
                  <input type="checkbox" checked={progress.todayStatus === "done"}
                    aria-label={`Log ${progress.habit.title} for ${shortDate(date)}`}
                    onChange={() => update((draft) => setWeeklyOccurrence(draft, date, progress.habit.id, progress.todayStatus === "done" ? "todo" : "done"))} />
                  <span className="drawn-checkbox" aria-hidden="true">{progress.todayStatus === "done" ? <Check /> : progress.todayStatus === "small" ? <span className="small-mark">·</span> : null}</span>
                  <span>{progress.habit.title}</span>
                </label>
                <p className="fine-print" aria-live="polite">{progress.done} / {progress.target} days this week{progress.done >= progress.target ? " · Weekly target met" : ""}{progress.small ? ` · ${progress.small} smaller ${progress.small === 1 ? "version" : "versions"}` : ""}</p>
                {progress.habit.cue ? <p className="fine-print">{progress.habit.cue}</p> : null}
                {progress.dates.length ? <p className="fine-print">Recorded: {progress.dates.map(shortDate).join(", ")}</p> : null}
                {progress.habit.smallVersion ? <details className="small-version" open={progress.todayStatus === "small" || undefined}>
                  <summary>{progress.todayStatus === "small" ? "Smaller version complete for this day" : "A smaller version"}</summary>
                  <p>{progress.habit.smallVersion}</p>
                  <button className="text-button" onClick={() => update((draft) => setWeeklyOccurrence(draft, date, progress.habit.id, progress.todayStatus === "small" ? "todo" : "small"))}>{progress.todayStatus === "small" ? "Undo smaller version" : "Record smaller version for this day"}</button>
                  <p className="fine-print">Partial progress is saved separately from your weekly target.</p>
                </details> : null}
              </li>)}
            </ul>
          </section> : null}
          {state.milestones.some((milestone) => milestone.targetDate === date) ? <section className="habit-section">
            <h2>Milestones for this day</h2>
            <ul className="habits">{state.milestones.filter((milestone) => milestone.targetDate === date).map((milestone) => <li key={milestone.id}>
              <label className="habit-label"><input type="checkbox" checked={milestone.done} onChange={() => update((draft) => {
                const target = draft.milestones.find((item) => item.id === milestone.id);
                if (target) target.done = !target.done;
              })} /><span className="drawn-checkbox" aria-hidden="true">{milestone.done ? <Check /> : null}</span><span>{milestone.title}</span></label>
            </li>)}</ul>
          </section> : null}
          <section className="daily-notes">
            <label htmlFor="day-notes">
              Notes for {date === today ? "today" : "this day"}
            </label>
            <textarea
              id="day-notes"
              value={state.notes[date] || ""}
              onChange={(e) =>
                update((d) => {
                  d.notes[date] = e.target.value;
                })
              }
              placeholder="A thought to keep…"
              rows={3}
            />
          </section>
        </div>
        <aside className="daily-photos" aria-label="Your daily inspiration">
          {selected.length ? (
            <>
              <div className={`daily-gallery photo-count-${selected.length}`}>
                {selected.map((photo) => (
                  <PhotoImage
                    key={photo.id}
                    photo={photo}
                    src={planner.photoUrl(photo)}
                  />
                ))}
              </div>
              <button
                className="text-button photo-edit"
                onClick={() => setSwapping(!swapping)}
                aria-expanded={swapping}
              >
                {swapping ? "Done choosing" : "Change photos"}
              </button>
            </>
          ) : (
            <Empty>
              <p>Add a few photos that feel like the life you’re building.</p>
              <button
                className="outline-button"
                onClick={() => onView("vision")}
              >
                Add your images
              </button>
            </Empty>
          )}
          {swapping ? (
            <div className="photo-picker">
              <p className="fine-print">
                Choose up to {state.profile.photoCount} photos for this day.
                Keep at least two when available.
              </p>
              <div className="photo-picker-grid">
                {state.photos.map((photo) => (
                  <button
                    type="button"
                    key={photo.id}
                    className={`photo-choice ${ids.includes(photo.id) ? "selected" : ""}`}
                    aria-pressed={ids.includes(photo.id)}
                    disabled={
                      ids.includes(photo.id) &&
                      ids.length <= Math.min(2, state.photos.length)
                    }
                    aria-label={`${ids.includes(photo.id) ? "Remove" : "Choose"} ${photo.alt || "photo"}`}
                    onClick={() =>
                      update((d) => {
                        const current = d.dailyPhotoIds[date] || ids;
                        d.dailyPhotoIds[date] = current.includes(photo.id)
                          ? current.filter((id) => id !== photo.id)
                          : [
                              ...current.slice(-(d.profile.photoCount - 1)),
                              photo.id,
                            ];
                      })
                    }
                  >
                    <PhotoImage photo={photo} src={planner.photoUrl(photo)} />
                    {ids.includes(photo.id) ? (
                      <span aria-hidden="true">✓</span>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </aside>
      </div>
      <Nav view="day" onView={onView} />
    </div>
  );
}

function ImportedHabitOptions({
  planner,
  row,
}: {
  planner: Planner;
  row: Occurrence;
}) {
  const [small, setSmall] = useState(row.smallVersion || "");
  const [goal, setGoal] = useState(row.goalId || "");
  const [saved, setSaved] = useState(false);
  return (
    <details className="imported-options">
      <summary>Personalize this date</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          planner.update((d) => {
            d.occurrences[row.id] = {
              ...(d.occurrences[row.id] || row),
              smallVersion: small.trim() || undefined,
              goalId: goal || undefined,
            };
          });
          setSaved(true);
        }}
      >
        <label>
          Connected goal
          <GoalSelect
            id={`imported-goal-${row.id}`}
            value={goal}
            onChange={(value) => {
              setGoal(value);
              setSaved(false);
            }}
            planner={planner}
          />
        </label>
        <label>
          Optional smaller version
          <input
            maxLength={180}
            required={row.status === "small"}
            value={small}
            onChange={(e) => {
              setSmall(e.target.value);
              setSaved(false);
            }}
            placeholder="A manageable version you choose"
          />
        </label>
        <p className="fine-print">
          For this dated task only. A smaller version records partial progress
          here. When syncing is active, the full Notion task is left unchecked.
        </p>
        <button className="text-button" type="submit">
          {saved ? "Saved" : "Save for this date"}
        </button>
      </form>
    </details>
  );
}
