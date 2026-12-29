"use client";

import { useEffect, useRef, useState } from "react";
import type { Completion, Occurrence, PlannerState } from "@/lib/types";
import { matchesNotionTracker } from "@/lib/notion-tracker";
import { SignInButton } from "./account-access";
import { AddHabit, HabitMenu } from "./plan-views";
import {
  addDays,
  managedHabits,
  progressForDates,
  dayProgress,
  dayProgressLabel,
  monthDays,
  changeMonth,
  weekStart,
  weeklyProgressForDate,
  setWeeklyOccurrence,
  setOccurrence,
  photoIdsForDate,
  previousIntention,
  reviewMonth,
  periodProgress,
  isFlexibleWeeklyOccurrence,
  occurrencesForDate,
} from "@/lib/domain";
import {
  Check,
  Circle,
  GoalSelect,
  PageArrows,
  PhotoImage,
  monthLabel,
  parseDate,
  shortDate,
  type Planner,
  type View,
} from "./planner-ui";

const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
type Mark = ReturnType<typeof dayProgress>["mark"];

function Ink({ mark }: { mark: Mark }) {
  if (mark === "blank") return null;
  return (
    <span aria-hidden="true" className={"ink-mark " + mark}>
      {mark === "full" ? (
        <Check />
      ) : mark === "partial" ? (
        <svg viewBox="0 0 19 19">
          <path
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="1.6"
            d="M12 2Q4.7.2 2.3 7.4Q.5 15 7.6 17Q15 19 17 11Q19 2 9 1.6"
          />
          <path fill="currentColor" d="M10 1.6Q1 2 2 10Q2 16 9 17Z" />
        </svg>
      ) : null}
    </span>
  );
}

function DateCell({
  date,
  today,
  selected,
  progress,
  state,
  onDay,
  week = false,
  finish = false,
}: {
  progress: ReturnType<typeof dayProgress>;
  date: string;
  today: string;
  selected?: string;
  state: PlannerState;
  onDay: (date: string) => void;
  week?: boolean;
  finish?: boolean;
}) {
  const dow = parseDate(date).getDay();
  const current = date === today;
  const chosen = date === selected;
  const description = dayProgressLabel(state, date, progress);
  return (
    <button
      type="button"
      onClick={() => onDay(date)}
      aria-label={
        weekdays[dow] +
        ", " +
        shortDate(date) +
        ", " +
        date.slice(0, 4) +
        (current ? ", today" : "") +
        (chosen && !current ? ", selected" : "") +
        ", " +
        description
      }
      aria-current={current ? "date" : undefined}
      title={description}
      className={
        "date-cell" +
        (dow === 0 ? " sun" : "") +
        (chosen && !current ? " selected-day" : "") +
        (finish ? " finished" : "")
      }
    >
      {week && <span className="dow">{weekdays[dow][0]}</span>}
      <span className="figure">
        <span>{Number(date.slice(-2))}</span>
        {current && <Circle />}
      </span>
      <Ink mark={progress.mark} />
    </button>
  );
}

type CalendarProps = {
  planner: Planner;
  today: string;
  onView: (view: View) => void;
};
export function MonthView({
  planner,
  month,
  setMonth,
  today,
  pinned,
  onDay,
  onView,
}: CalendarProps & {
  month: string;
  setMonth: (month: string) => void;
  pinned?: string;
  onDay: (date: string) => void;
}) {
  const { state } = planner;
  const days = monthDays(month);
  const counts = { full: 0, partial: 0, flexible: 0, blank: 0 };
  const calendar = progressForDates(state, days);
  for (const result of calendar.values()) counts[result.mark]++;
  while (days.length % 7) days.push(null);
  const jump = useRef<HTMLDialogElement>(null);
  const title = monthLabel(month);
  return (
    <section className="wall">
      <PageArrows
        unit="month"
        onMove={(n) => setMonth(changeMonth(month, n))}
      />
      <div className="printed-month">
        <h1>
          <button
            className={"month-name" + (title.length > 7 ? " long-month" : "")}
            aria-label={title + " " + month.slice(0, 4) + ", go to month"}
            aria-haspopup="dialog"
            onClick={() => jump.current?.showModal()}
          >
            <span>{month.slice(0, 4)}</span>
            <strong>{title}</strong>
            <span>{month.slice(0, 4)}</span>
          </button>
        </h1>
        <dialog className="jump" ref={jump}>
          <form
            method="dialog"
            key={month}
            onSubmit={(event) => {
              const value = new FormData(event.currentTarget).get("month");
              if (typeof value !== "string" || !/^\d{4}-\d{2}$/.test(value)) {
                event.preventDefault();
                return;
              }
              setMonth(value);
            }}
          >
            <label>
              Go to month
              <input
                name="month"
                type="month"
                min="0100-01"
                max="9999-12"
                pattern="[0-9]{4}-(0[1-9]|1[0-2])"
                defaultValue={month}
                required
              />
            </label>
            <div className="button-row">
              <button type="submit" className="outline-button">
                Go
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => jump.current?.close()}
              >
                Cancel
              </button>
            </div>
          </form>
        </dialog>
        <div className="month-grid">
          {weekdays.map((day) => (
            <span
              aria-hidden="true"
              key={day}
              className={"dow" + (day === "Sunday" ? " sun" : "")}
            >
              {day.slice(0, 3)}
            </span>
          ))}
          {days.map((d, i) =>
            d ? (
              <DateCell
                key={d}
                date={d}
                today={today}
                selected={pinned}
                progress={calendar.get(d)!}
                state={state}
                onDay={onDay}
              />
            ) : (
              <span key={i} aria-hidden="true" />
            ),
          )}
        </div>
      </div>
      <div className="wall-bottom">
        <div className="legend">
          {(["full", "partial", "flexible"] as const).map((mark) =>
            mark === "flexible" && !counts.flexible ? null : (
              <span key={mark}>
                <Ink mark={mark} />
                {counts[mark]} {mark === "flexible" ? "flexible-only" : mark}{" "}
                {counts[mark] === 1 ? "day" : "days"}
              </span>
            ),
          )}
        </div>
        <MonthIntention
          key={month}
          planner={planner}
          month={month}
          today={today}
          onView={onView}
        />
      </div>
    </section>
  );
}

function MonthIntention({
  planner,
  month,
  today,
  onView,
}: {
  planner: Planner;
  month: string;
  today: string;
  onView: (view: View) => void;
}) {
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");
  const intention = planner.state.intentions[month]?.trim();
  const prior = previousIntention(planner.state, month);
  const needsReview =
    !intention &&
    planner.state.profile.onboarded &&
    month === today.slice(0, 7) &&
    !planner.state.profile.reviewedMonths?.includes(month);
  return (
    <section className="month-intention" aria-label="This month's intention">
      <p>This month</p>
      {intention ? (
        <button
          className="intention-value text-button"
          onClick={() => onView("reflection")}
        >
          {intention}
        </button>
      ) : needsReview ? (
        <>
          <p className="fine-print">
            A new month. Keep an earlier intention, write one, or leave it open.
          </p>
          {prior ? (
            <p className="fine-print">Your last intention: {prior}</p>
          ) : null}
          {writing ? (
            <form
              className="inline-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (draft.trim())
                  planner.update((state) =>
                    reviewMonth(state, month, "write", draft),
                  );
              }}
            >
              <label>
                Your intention
                <input
                  autoFocus
                  required
                  maxLength={120}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                />
              </label>
              <button className="outline-button" type="submit">
                Save intention
              </button>
            </form>
          ) : null}
          <div className="button-row">
            {prior ? (
              <button
                className="text-button"
                onClick={() =>
                  planner.update((state) => reviewMonth(state, month, "keep"))
                }
              >
                Keep this intention
              </button>
            ) : null}
            {!writing ? (
              <button className="text-button" onClick={() => setWriting(true)}>
                Write a new one
              </button>
            ) : null}
            <button
              className="text-button"
              onClick={() =>
                planner.update((state) => reviewMonth(state, month, "skip"))
              }
            >
              Skip for now
            </button>
          </div>
        </>
      ) : (
        <button
          className="intention-value text-button"
          onClick={() => onView("reflection")}
        >
          Add an intention, if you like
        </button>
      )}
    </section>
  );
}

type Row = Pick<
  Occurrence,
  "id" | "title" | "status" | "smallVersion" | "cue" | "goalId" | "habitId"
> & {
  weekly?: ReturnType<typeof weeklyProgressForDate>[number];
  source?: Occurrence;
  milestone?: boolean;
};
type Change = { row: Row; next: Completion; finish: boolean; count: string };

function saveRow(
  draft: PlannerState,
  date: string,
  row: Row,
  status: Completion,
) {
  if (row.milestone) {
    const target = draft.milestones.find((m) => m.id === row.id);
    if (target) target.done = status === "done";
  } else if (row.weekly) {
    setWeeklyOccurrence(draft, date, row.weekly.habit.id, status);
  } else {
    setOccurrence(draft, date, row.id, status);
  }
}

function DayRow({
  row,
  planner,
  edit,
  change,
  onGoal,
  retry,
  animate,
}: {
  row: Row;
  planner: Planner;
  edit: boolean;
  change: (r: Row, status: Completion) => void;
  onGoal: (id: string) => void;
  retry: boolean;
  animate: boolean;
}) {
  const { state } = planner;
  const full = row.status === "done",
    small = row.status === "small";
  const goal = state.goals.find((g) => g.id === row.goalId);
  const original = edit && state.habits.find((h) => h.id === row.habitId);
  const habit =
    original &&
    managedHabits(state).find(
      (h) => (h.seriesId ?? h.id) === (original.seriesId ?? original.id),
    );
  const imported = row.source?.notionPageId ? row.source : undefined;
  const sync =
    imported &&
    (!planner.connections.notion ||
    !matchesNotionTracker(planner.notionTrackerLink, imported)
      ? "paused"
      : imported.notionSync);
  const week = row.weekly;
  return (
    <li className={"day-item" + (animate ? " drawing" : "")}>
      <div className="line-one">
        <button
          type="button"
          role="checkbox"
          aria-checked={small ? "mixed" : full}
          className="tick-line"
          onClick={() => change(row, full ? "todo" : "done")}
        >
          <span className="tick-box" aria-hidden="true">
            <Ink mark={full ? "full" : small ? "partial" : "blank"} />
          </span>
          <span>{row.title}</span>
        </button>
        {edit && habit && !imported && (
          <HabitMenu planner={planner} habit={habit} />
        )}
      </div>
      {row.cue && <div className="subline cue">{row.cue}</div>}
      {(goal || row.smallVersion) && (
        <div className="subline row-context">
          {goal && (
            <button
              className="text-button goal-context"
              onClick={() => onGoal(goal.id)}
            >
              {goal.title}
            </button>
          )}
          {goal && row.smallVersion && <span aria-hidden="true">·</span>}
          {row.smallVersion && (
            <button
              className="text-button small-action"
              title={
                full
                  ? "Replace full completion with a smaller entry"
                  : undefined
              }
              aria-pressed={small}
              onClick={() => change(row, small ? "todo" : "small")}
            >
              {small ? "Undo " : full ? "Switch to " : "Log "}
              {row.smallVersion}
            </button>
          )}
        </div>
      )}
      {week && (
        <div className="subline details-line">
          {week.done} of {week.target} days
          {week.dates.length > 0
            ? " · " + week.dates.map(shortDate).join(", ")
            : ""}
          {week.small > 0 && (
            <div>
              {week.small} smaller · {week.smallDates.map(shortDate).join(", ")}
            </div>
          )}
        </div>
      )}
      {imported && (
        <>
          {(edit || sync === "pending" || sync === "error") && (
            <div className="subline details-line">
              {sync === "error" ? (
                <>
                  <span>{imported.notionError || "Notion update failed."}</span>{" "}
                  <button
                    className="text-button"
                    onClick={() => planner.syncNotion()}
                  >
                    Retry Notion
                  </button>
                </>
              ) : sync === "paused" ? (
                "Notion sync paused · Check the tracker in Setup"
              ) : sync === "synced" ? (
                "Synced with Notion"
              ) : sync === "pending" ? (
                "Waiting for Notion"
              ) : (
                "Imported from Notion"
              )}
            </div>
          )}
          {edit && <ImportedHabitOptions row={imported} planner={planner} />}
        </>
      )}
      {retry && (
        <div className="subline details-line" role="alert">
          {planner.saveStatus}{" "}
          <button className="text-button" onClick={planner.retrySave}>
            Retry
          </button>
        </div>
      )}
    </li>
  );
}

function returnLine(state: PlannerState, date: string, rows: Row[]) {
  if (dayProgress(state, date).mark !== "blank") return null;
  const yesterday = addDays(date, -1);
  const prev = dayProgress(state, yesterday);
  if (!prev.total || prev.mark !== "blank") return null;
  for (const row of rows)
    if (row.goalId) {
      const goal = state.goals.find((g) => g.id === row.goalId);
      if (!goal) continue;
      const count = periodProgress(
        state,
        date.slice(0, 7) + "-01",
        yesterday,
        row.goalId,
      ).dates.length;
      if (count)
        return (
          goal.title +
          " · " +
          count +
          (count === 1 ? " day" : " days") +
          " this month"
        );
    }
  return null;
}

export function DayView({
  planner,
  date,
  setDate,
  today,
  onView,
  onGoal,
}: CalendarProps & {
  date: string;
  setDate: (date: string) => void;
  onGoal: (id: string) => void;
}) {
  const { state, update } = planner;
  const [editing, setEditing] = useState(false);
  const [notes, setNotes] = useState(false);
  const [last, setLast] = useState<Change>();
  const [touched, setTouched] = useState<string[]>([]);
  const noteField = useRef<HTMLTextAreaElement>(null);
  const start = weekStart(date);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const weekMap = progressForDates(state, dates);
  const progress = weekMap.get(date)!;
  const weekly = weeklyProgressForDate(state, date);
  const fixed: Row[] = progress.rows.map((o) => ({ ...o, source: o }));
  const flex: Row[] = weekly.map((w) => ({
    ...w.habit,
    habitId: w.habit.id,
    weekly: w,
    status: w.todayStatus,
  }));
  for (const o of occurrencesForDate(state, date)) {
    if (
      isFlexibleWeeklyOccurrence(o) &&
      !weekly.some((w) => w.habit.id === o.habitId)
    )
      flex.push({ ...o, source: o });
  }
  const milestones: Row[] = state.milestones
    .filter((m) => m.targetDate === date)
    .map((m) => ({ ...m, milestone: true, status: m.done ? "done" : "todo" }));
  const ids = photoIdsForDate(state, date);
  const hasPhotos = ids.length > 0;
  const dateObj = parseDate(date);
  const dayName = weekdays[dateObj.getDay()];

  const showNotes = notes || !hasPhotos;
  const count = (p: ReturnType<typeof dayProgress>) =>
    p.total
      ? p.done +
        " of " +
        p.total +
        " done" +
        (p.small ? " · " + p.small + " smaller" : "")
      : flex.length
        ? "No fixed habits"
        : "No habits scheduled";
  const past =
    date === today ? returnLine(state, date, [...fixed, ...flex]) : null;
  const hasEditableRows = fixed.length + flex.length > 0;
  const change = (row: Row, next: Completion) => {
    let finish = false,
      message = "";
    const ok = update((draft) => {
      saveRow(draft, date, row, next);
      const after = dayProgress(draft, date);
      finish = progress.mark !== "full" && after.mark === "full";
      message = row.weekly
        ? (() => {
            const w = weeklyProgressForDate(draft, date).find(
              (w) => w.habit.id === row.habitId,
            );
            return w
              ? w.done + " of " + w.target + " days, " + w.small + " smaller"
              : "";
          })()
        : row.milestone
          ? ""
          : count(after);
      if (hasPhotos && !draft.dailyPhotoIds[date])
        draft.dailyPhotoIds[date] = ids;
    });
    if (ok) {
      setLast({ row, next, finish, count: message });
      setTouched((array) => [...new Set([...array, row.id])]);
    }
  };
  useEffect(() => {
    if (!last) return;
    const timer = window.setTimeout(() => setLast(undefined), 6500);
    return () => window.clearTimeout(timer);
  }, [last]);
  useEffect(() => {
    if (
      planner.saveStatus.startsWith("Saved") &&
      !planner.saveFailed &&
      !planner.saveStatus.includes("pending")
    )
      setTouched([]);
  }, [planner.saveStatus, planner.saveFailed]);
  const current =
    last &&
    [...fixed, ...flex, ...milestones].find(
      (r) => r.id === last.row.id && r.status === last.next,
    );
  const recent = current ? last : undefined;
  const undo = () => {
    if (!recent || !current) return;
    if (update((draft) => saveRow(draft, date, current, recent.row.status)))
      setLast(undefined);
  };
  const list = (rows: Row[]) => (
    <ul className="journal-list">
      {rows.map((row) => (
        <DayRow
          key={row.id}
          row={row}
          planner={planner}
          edit={editing}
          change={change}
          onGoal={onGoal}
          retry={
            planner.saveFailed && !planner.conflict && touched.includes(row.id)
          }
          animate={current?.id === row.id}
        />
      ))}
    </ul>
  );
  const guestCloud =
    !planner.user &&
    planner.cloudConfigured &&
    !state.habits.length &&
    !Object.keys(state.occurrences).length;
  const openNotes = () => {
    if (hasPhotos && notes) {
      setNotes(false);
      return;
    }
    setNotes(true);
    requestAnimationFrame(() => {
      noteField.current?.focus({ preventScroll: true });
      noteField.current?.scrollIntoView({ block: "nearest" });
    });
  };
  return (
    <div className={"journal" + (!hasPhotos ? " without-photos" : "")}>
      <section className="journal-copy">
        <div className="date-bar">
          <h1
            aria-label={
              dayName + ", " + shortDate(date) + ", " + date.slice(0, 4)
            }
            className={"day-head day-" + dayName.length} data-weekday={dateObj.getDay()}
          >
            <span className="big-day">{dateObj.getDate()}</span>
            <span className="day-type">
              <strong>{dayName}</strong>
              <span>
                {monthLabel(date.slice(0, 7))} {date.slice(0, 4)}
              </span>
            </span>
          </h1>
          <PageArrows unit="day" onMove={(n) => setDate(addDays(date, n))} />
        </div>
        <div className="week" role="group" aria-label="Week of selected date">
          {dates.map((d) => (
            <DateCell
              progress={weekMap.get(d)!}
              key={d}
              date={d}
              selected={date}
              state={state}
              today={today}
              onDay={setDate}
              week
              finish={d === date && recent?.finish}
            />
          ))}
        </div>
        <div className="journal-info">
          <span>{count(progress)}</span>
          {hasEditableRows && (
            <button
              className="text-button"
              aria-pressed={editing}
              onClick={() => setEditing(!editing)}
            >
              {editing ? "Done editing" : "Edit"}
            </button>
          )}
        </div>
        {guestCloud && (
          <div className="cloud-invite">
            <p>
              This browser’s calendar is empty. Sign in to open a saved
              calendar.
            </p>
            <SignInButton planner={planner} label="Sign in with GitHub" />
          </div>
        )}
        {list(fixed)}
        {flex.length > 0 && (
          <section>
            <h2>Any day this week</h2>
            {list(flex)}
          </section>
        )}
        {milestones.length > 0 && (
          <section>
            <h2>Milestones</h2>
            {list(milestones)}
          </section>
        )}
        <div className="journal-actions">
          <AddHabit planner={planner} />
          <button
            className="text-button"
            aria-expanded={showNotes}
            aria-controls="day-notes"
            onClick={openNotes}
          >
            {notes && hasPhotos ? "Close notes" : "Notes"}{" "}
            {state.notes[date]?.trim() ? " · " : ""}
            <span aria-hidden="true">→</span>
          </button>
        </div>
        {past && <p className="evidence">{past}</p>}
        {editing && (
          <button
            className="text-button manage-all"
            onClick={() => onView("goals")}
          >
            Manage all habits →
          </button>
        )}
      </section>
      {hasPhotos && (
        <DayPhotos planner={planner} date={date} ids={ids} onView={onView} />
      )}
      <section className="page-note" hidden={!showNotes}>
        <label htmlFor="day-notes">
          Notes for {date === today ? "today" : shortDate(date)}
        </label>
        <textarea
          id="day-notes"
          ref={noteField}
          value={state.notes[date] || ""}
          maxLength={20000}
          onChange={(e) =>
            update((d) => {
              d.notes[date] = e.target.value;
            })
          }
          rows={5}
        />
      </section>
      <div
        className="ink-announcement visually-hidden"
        role="status"
        aria-atomic="true"
      >
        {recent &&
          recent.row.title +
            ", " +
            (recent.next === "small"
              ? "smaller version logged"
              : recent.next === "done"
                ? "complete"
                : "unchecked") +
            ". " +
            recent.count +
            (recent.finish ? ". " + shortDate(date) + " is complete" : "")}
      </div>
      {recent && !planner.notice && !planner.saveFailed && (
        <div className="undo-slip">
          <span>
            {recent.finish
              ? shortDate(date) + " is complete"
              : recent.next === "small"
                ? "Logged " + recent.row.smallVersion
                : recent.next === "done"
                  ? "Checked " + recent.row.title
                  : "Undid " + recent.row.title}
          </span>
          <button className="text-button" onClick={undo}>
            Undo
          </button>
        </div>
      )}
    </div>
  );
}

function DayPhotos({
  planner,
  date,
  ids,
  onView,
}: {
  planner: Planner;
  date: string;
  ids: string[];
  onView: (view: View) => void;
}) {
  const { state, update } = planner;
  const selected = ids.flatMap((id) =>
    state.photos.filter((photo) => photo.id === id),
  );
  const [swapping, setSwapping] = useState(false);
  return (
    <aside className="journal-photos" aria-label="Your daily inspiration">
      <button
        type="button"
        className={"picture-page pictures-" + selected.length}
        aria-label="Change photos"
        aria-expanded={swapping}
        onClick={() => setSwapping(!swapping)}
      >
        {selected.map((p) => (
          <span className="frame" key={p.id}>
            <PhotoImage photo={p} src={planner.photoUrl(p)} fillFrame />
          </span>
        ))}
        <span className="change-pictures">
          {swapping ? "Done choosing" : "Change photos"}
        </span>
      </button>
      {swapping && (
        <div className="photo-picker">
          <div className="button-row">
            <button
              type="button"
              className="text-button"
              onClick={() => onView("vision")}
            >
              Organize photos
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => setSwapping(false)}
            >
              Done choosing
            </button>
          </div>
          <p className="fine-print">
            Choose up to {state.profile.photoCount} photos. Keep at least two
            when available.
          </p>
          <div className="photo-picker-grid">
            {state.photos.map((photo) => (
              <button
                type="button"
                key={photo.id}
                className={
                  "photo-choice" + (ids.includes(photo.id) ? " selected" : "")
                }
                aria-pressed={ids.includes(photo.id)}
                disabled={
                  ids.includes(photo.id) &&
                  ids.length <= Math.min(2, state.photos.length)
                }
                aria-label={
                  (ids.includes(photo.id) ? "Remove " : "Choose ") +
                  (photo.alt || "photo")
                }
                onClick={() =>
                  update((d) => {
                    d.dailyPhotoIds[date] = ids.includes(photo.id)
                      ? ids.filter((id) => id !== photo.id)
                      : [...ids.slice(-(d.profile.photoCount - 1)), photo.id];
                  })
                }
              >
                <PhotoImage photo={photo} src={planner.photoUrl(photo)} />
                {ids.includes(photo.id) && <span aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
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
