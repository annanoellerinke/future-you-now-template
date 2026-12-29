import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import {
  changeMonth, dayProgress, dayProgressLabel, emptyState, endHabit, firstPlannedDate,
  habitLogged, managedHabits, moveHabit, occurrencesForDate, pauseHabit,
  pausedThrough, periodProgress, progressForDates, replaceHabit, resumeHabit, scheduleChanged,
  setOccurrence, setWeeklyOccurrence, upcomingHabit, weeklyProgressForDate,
} from "../src/lib/domain.ts";
import type { Habit } from "../src/lib/types.ts";
import { validateState } from "../src/lib/validate.ts";

const monday = "2027-01-11";
const today = "2027-01-13";
const tomorrow = "2027-01-14";
const friday = "2027-01-15";
const saturday = "2027-01-16";
const write: Habit = {
  id: "write", title: "Write for 30 minutes", goalId: "essay", smallVersion: "Write one line",
  frequency: "daily", startDate: "2027-01-01", weekdays: [], monthDay: 1,
};
const swim: Habit = {
  ...write, id: "swim", title: "Swim", goalId: "fitness", smallVersion: "One lap",
  frequency: "weekly", weeklyTarget: 3,
};

function calendar(t: TestContext, ...habits: Habit[]) {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(today + "T18:00:00Z") });
  const state = emptyState();
  state.profile.timezone = "America/Chicago";
  state.habits = structuredClone(habits);
  return state;
}

test("the first planned date follows chosen weekdays, short months, breaks and editor limits", () => {
  assert.equal(firstPlannedDate({ ...write, frequency: "weekly", weekdays: [5] }, today), friday);
  assert.equal(firstPlannedDate({ ...write, frequency: "weekly", weekdays: [] }), undefined);
  assert.equal(firstPlannedDate({ ...write, startDate: "" }), undefined);
  assert.equal(firstPlannedDate(swim, today), today);
  const monthly: Habit = { ...write, frequency: "monthly", monthDay: 31 };
  assert.equal(firstPlannedDate(monthly, "2028-02-01"), "2028-02-29");
  assert.equal(firstPlannedDate({
    ...monthly, pauses: [{ from: "2028-02-29", through: "2028-02-29" }],
  }, "2028-02-01"), "2028-03-31");
  assert.equal(firstPlannedDate({ ...monthly, monthDay: 10 }, "9999-12-31"), undefined);
  assert.equal(changeMonth("0100-01", -1), "0100-01");
  assert.equal(changeMonth("9999-12", 1), "9999-12");
});

test("scheduled work controls the mark and flexible work never inflates it", (t) => {
  const state = calendar(t, write, { ...write, id: "edit" }, swim);
  state.milestones.push({
    id: "draft", title: "Send draft", goalId: "essay", habitIds: ["write"],
    done: true, month: "2027-01", targetDate: today,
  });
  assert.equal(dayProgress(state, today).mark, "blank");
  setWeeklyOccurrence(state, today, "swim", "small");
  assert.equal(dayProgress(state, today).mark, "flexible");
  setWeeklyOccurrence(state, today, "swim", "done");
  assert.deepEqual(dayProgress(state, today).rows.map((r) => r.habitId), ["write", "edit"]);
  assert.equal(dayProgressLabel(state, today), "0 of 2 scheduled habits complete, 1 flexible habit complete");
  setOccurrence(state, today, "write:" + today, "small");
  assert.equal(dayProgress(state, today).mark, "partial");
  assert.match(dayProgressLabel(state, today), /1 smaller version/);
  setOccurrence(state, today, "write:" + today, "done");
  assert.equal(dayProgress(state, today).mark, "partial");
  setOccurrence(state, today, "edit:" + today, "done");
  assert.equal(dayProgress(state, today).mark, "full");
  setOccurrence(state, today, "write:" + today, "small");
  assert.equal(dayProgress(state, today).mark, "partial");
  assert.equal(dayProgress(state, today).done, 1);
  assert.equal(dayProgress(state, today).small, 1);
});

test("goals count distinct dates, while reflection retains distinct action totals", (t) => {
  const state = calendar(t, write, { ...write, id: "edit" }, swim);
  setOccurrence(state, monday, "write:" + monday, "small");
  setOccurrence(state, monday, "edit:" + monday, "done");
  setOccurrence(state, today, "write:" + today, "small");
  setWeeklyOccurrence(state, today, "swim", "done");
  setOccurrence(state, tomorrow, "write:" + tomorrow, "done");
  assert.deepEqual(periodProgress(state, monday, today, "essay"), {
    dates: [monday, today], fullDates: [monday], smallDates: [today], done: 1, small: 2,
  });
  assert.deepEqual(periodProgress(state, monday, today), {
    dates: [monday, today], fullDates: [monday, today], smallDates: [], done: 2, small: 2,
  });
  assert.deepEqual(periodProgress(state, tomorrow, today).dates, []);
  const dates = [monday, today, tomorrow, friday];
  const grid = progressForDates(state, [null, ...dates, null]);
  assert.equal(grid.size, dates.length);
  for (const date of dates) {
    assert.deepEqual(grid.get(date), dayProgress(state, date));
    assert.equal(dayProgressLabel(state, date, grid.get(date)), dayProgressLabel(state, date));
  }
});

test("same-day renames keep a single entry, its status, position and earlier names", (t) => {
  const state = calendar(t, write, { ...write, id: "other" });
  setOccurrence(state, monday, "write:" + monday, "small");
  const previous = structuredClone(state.occurrences["write:" + monday]);
  const id = "write:" + today;
  setOccurrence(state, today, id, "done");
  const renamed = { ...write, title: "Write for half an hour" };
  replaceHabit(state, write.id, renamed, today);
  const current = managedHabits(state)[0];
  assert.notEqual(current.id, write.id);
  assert.equal(habitLogged(state, current.id, today), true);
  replaceHabit(state, current.id, { ...current, cue: "After coffee" }, today);
  assert.deepEqual(state.occurrences["write:" + monday], previous);
  const restored = validateState(JSON.parse(JSON.stringify(state)));
  const rows = dayProgress(restored, today).rows;
  assert.deepEqual(rows.map((row) => row.title), [renamed.title, write.title]);
  assert.equal(rows[0].id, id);
  assert.equal(rows[0].status, "done");
  assert.equal(rows[0].cue, "After coffee");
  assert.equal(rows[0].habitId, current.id);
  assert.equal(Object.keys(restored.occurrences).length, 2);
  assert.deepEqual(restored.occurrences["write:" + monday], JSON.parse(JSON.stringify(previous)));
  assert.equal(occurrencesForDate(restored, "2027-01-12")[0].title, write.title);
  moveHabit(restored, current.id, 1);
  assert.equal(dayProgress(restored, tomorrow).rows[0].habitId, "other");
});

test("a flexible rename joins both parts of the week and respects smaller entries and undo", (t) => {
  const state = calendar(t, swim);
  setWeeklyOccurrence(state, monday, swim.id, "done");
  setWeeklyOccurrence(state, today, swim.id, "small");
  replaceHabit(state, swim.id, { ...swim, title: "Swim outside", cue: "After work" }, today);
  const h = managedHabits(state)[0];
  for (const date of [monday, today, saturday]) {
    const progress = weeklyProgressForDate(state, date);
    assert.equal(progress.length, 1);
    assert.deepEqual(progress[0].dates, [monday]);
    assert.deepEqual(progress[0].smallDates, [today]);
  }
  assert.equal(dayProgressLabel(state, today), "No scheduled habits, 1 smaller flexible version");
  setWeeklyOccurrence(state, today, h.id, "done");
  assert.deepEqual(weeklyProgressForDate(state, today)[0].dates, [monday, today]);
  setWeeklyOccurrence(state, today, h.id, "small");
  assert.equal(weeklyProgressForDate(state, today)[0].todayStatus, "small");
  assert.equal(dayProgress(state, today).mark, "flexible");
  assert.equal(dayProgress(state, tomorrow).mark, "blank");
  assert.equal(weeklyProgressForDate(state, "2027-01-17")[0].done, 0);
  assert.equal(Object.keys(state.occurrences).length, 2);
});

test("a future change stays separate, moving its start extends the previous version", (t) => {
  const state = calendar(t, write);
  const next: Habit = { ...write, frequency: "weekly", weekdays: [5, 6] };
  assert.equal(scheduleChanged(write, { ...write, title: "My draft" }), false);
  assert.ok(scheduleChanged(write, next));
  assert.equal(scheduleChanged(next, { ...next, weekdays: [6, 5] }), false);
  setOccurrence(state, today, "write:" + today, "done");
  replaceHabit(state, write.id, next, tomorrow);
  const planned = upcomingHabit(state, write.id)!;
  assert.equal(managedHabits(state).length, 1);
  assert.equal(firstPlannedDate(planned), friday);
  assert.equal(dayProgress(state, tomorrow).total, 0);
  assert.equal(dayProgress(state, today).mark, "full");
  replaceHabit(state, planned.id, planned, friday);
  assert.equal(dayProgress(state, tomorrow).total, 1);
  replaceHabit(state, write.id, { ...write, title: "A page" }, today);
  assert.equal(dayProgress(state, today).rows[0].title, "A page");
  assert.equal(dayProgress(state, today).mark, "full");
  assert.equal(dayProgress(state, friday).rows[0].title, write.title);
  assert.throws(() => replaceHabit(state, managedHabits(state)[0].id, write, friday), /overlap/);
  endHabit(state, write.id);
  assert.equal(managedHabits(state).length, 0);
  assert.equal(dayProgress(state, today).mark, "full");
  assert.equal(dayProgress(state, friday).total, 0);
});

test("a pause through a chosen date is inclusive, survives reload and leaves no retrospective obligations", (t) => {
  const state = calendar(t, write, swim);
  setOccurrence(state, today, "write:" + today, "done");
  setOccurrence(state, today, "write:" + today, "todo");
  setWeeklyOccurrence(state, today, swim.id, "done");
  pauseHabit(state, write.id, saturday);
  pauseHabit(state, swim.id, friday);
  const copy = validateState(JSON.parse(JSON.stringify(state)));
  assert.equal(pausedThrough(copy.habits[0], saturday), saturday);
  assert.equal(dayProgress(copy, today).total, 0);
  assert.equal(dayProgress(copy, today).mark, "flexible");
  assert.equal(weeklyProgressForDate(copy, today)[0].todayStatus, "done");
  assert.equal(weeklyProgressForDate(copy, friday).length, 0);
  assert.deepEqual(weeklyProgressForDate(copy, saturday)[0].dates, [today]);
  assert.equal(firstPlannedDate(copy.habits[0], today), "2027-01-17");
  t.mock.timers.tick(86400000);
  resumeHabit(copy, write.id, friday);
  assert.equal(dayProgress(copy, monday).total, 1);
  assert.equal(dayProgress(copy, today).total, 0);
  assert.equal(dayProgress(copy, tomorrow).total, 0);
  assert.equal(dayProgress(copy, friday).total, 1);
  assert.throws(() => resumeHabit(copy, write.id, today), /today or later/);
  assert.throws(() => pauseHabit(copy, write.id, today), /today or later/);
  endHabit(copy, swim.id);
  assert.equal(weeklyProgressForDate(copy, saturday).length, 0);
  assert.equal(dayProgress(copy, today).mark, "flexible");
});

test("a smaller entry and its exact imported task remain independent of routine edits", (t) => {
  const state = calendar(t, write);
  const imported = {
    id: "notion-draft", title: write.title, frequency: "daily" as const, date: today,
    status: "small" as const, smallVersion: "One line", updatedAt: "",
    notionPageId: "the-page", notionDataSourceId: "the-source", notionTrackerId: "a".repeat(32),
    notionSync: "synced" as const,
  };
  state.occurrences[imported.id] = { ...imported };
  setOccurrence(state, today, "write:" + today, "small");
  replaceHabit(state, write.id, { ...write, title: "Write my draft" }, today);
  assert.equal(dayProgress(state, today).small, 2);
  assert.deepEqual(state.occurrences[imported.id], imported);
  setOccurrence(state, today, imported.id, "done");
  setOccurrence(state, today, imported.id, "small");
  const row = state.occurrences[imported.id];
  assert.equal(row.notionSync, "pending");
  assert.equal(row.notionPageId, imported.notionPageId);
  assert.equal(row.notionDataSourceId, imported.notionDataSourceId);
  assert.equal(row.notionTrackerId, imported.notionTrackerId);
  assert.equal(row.date, today);
  assert.equal(row.status, "small");
});

test("old explicitly linked logs retain their exact backup keys", (t) => {
  const state = calendar(t, write, swim);
  for (const h of state.habits) {
    const id = "older-key-" + h.id;
    state.occurrences[id] = {
      id, habitId: h.id, title: h.title, frequency: h.frequency, date: today,
      weeklyTarget: h.weeklyTarget, status: "done", updatedAt: "",
    };
  }
  const copy = validateState(state);
  assert.deepEqual(copy, state);
  assert.equal(dayProgress(copy, today).mark, "full");
  assert.equal(dayProgress(copy, today).total, 1);
  assert.equal(weeklyProgressForDate(copy, today)[0].done, 1);
  replaceHabit(copy, write.id, { ...write, title: "Renamed" }, today);
  assert.equal(dayProgress(copy, today).rows[0].id, "older-key-write");
  setWeeklyOccurrence(copy, today, swim.id, "todo");
  assert.equal(copy.occurrences["older-key-swim"].status, "todo");
  assert.equal(Object.keys(copy.occurrences).length, 2);
});
