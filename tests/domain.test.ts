import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays,
  changeMonth,
  completionSummary,
  emptyState,
  habitDue,
  localDate,
  monthDays,
  occurrencesForDate,
  parseDate,
  photoIdsForDate,
  replaceHabit,
  setOccurrence,
  setWeeklyOccurrence,
  weeklyProgressForDate,
  weekStart,
  previousIntention,
  reviewMonth,
} from "../src/lib/domain.ts";
import { validateState } from "../src/lib/validate.ts";
import type { Habit, Photo } from "../src/lib/types.ts";

process.env.TZ = "America/Chicago";

function habit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "creative",
    title: "Creative work for 30 min",
    frequency: "daily",
    weekdays: [],
    monthDay: 1,
    startDate: "2027-01-01",
    smallVersion: "Create for five minutes",
    ...overrides,
  };
}
function photos(): Photo[] {
  return ["table", "notebooks", "home", "garden", "coffee"].map((id) => ({
    id,
    src: "data:image/jpeg;base64,AA==",
    alt: id,
    favorite: false,
  }));
}

test("January 2027 places January 1 on Friday and January 31 on Sunday", () => {
  const cells = monthDays("2027-01");
  assert.deepEqual(cells.slice(0, 5), [null, null, null, null, null]);
  assert.equal(cells[5], "2027-01-01");
  assert.equal(cells[6], "2027-01-02");
  assert.equal(cells[35], "2027-01-31");
  assert.equal(cells.filter(Boolean).length, 31);
  assert.equal(new Set(cells.filter(Boolean)).size, 31);
});

test("late evening uses the local calendar date instead of the UTC date", () => {
  assert.equal(localDate(new Date("2027-01-01T02:00:00Z")), "2026-12-31");
  assert.equal(localDate(new Date("2027-01-01T06:00:00Z")), "2027-01-01");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(changeMonth("2026-12", 1), "2027-01");
  assert.equal(changeMonth("2027-01", -1), "2026-12");
});

test("day navigation and Sunday habits remain correct across both Chicago DST changes", () => {
  assert.equal(addDays("2027-03-13", 1), "2027-03-14");
  assert.equal(addDays("2027-03-14", 1), "2027-03-15");
  assert.equal(addDays("2027-11-06", 1), "2027-11-07");
  assert.equal(addDays("2027-11-07", 1), "2027-11-08");
  assert.equal(
    (parseDate("2027-03-14").getTime() - parseDate("2027-03-13").getTime()) /
      3_600_000,
    23,
  );
  assert.equal(
    (parseDate("2027-11-07").getTime() - parseDate("2027-11-06").getTime()) /
      3_600_000,
    25,
  );
  const weekly = habit({ frequency: "weekly", weekdays: [0] });
  assert.equal(habitDue(weekly, "2027-03-14"), true);
  assert.equal(habitDue(weekly, "2027-03-15"), false);
  assert.equal(habitDue(weekly, "2027-11-07"), true);
});

test("a monthly day-31 commitment occurs exactly once in short and leap months", () => {
  const monthly = habit({ frequency: "monthly", monthDay: 31 });
  for (const [month, expected] of [
    ["2027-02", "2027-02-28"],
    ["2027-04", "2027-04-30"],
    ["2028-02", "2028-02-29"],
    ["2027-03", "2027-03-31"],
  ]) {
    const scheduled = monthDays(month)
      .filter((date): date is string => date !== null)
      .filter((date) => habitDue(monthly, date));
    assert.deepEqual(scheduled, [expected]);
  }
});

test("start dates, end dates, and agreed weekly days prevent manufactured obligations", () => {
  const daily = habit({ startDate: "2027-01-15", endDate: "2027-01-20" });
  assert.equal(habitDue(daily, "2027-01-14"), false);
  for (const date of [
    "2027-01-15",
    "2027-01-16",
    "2027-01-17",
    "2027-01-18",
    "2027-01-19",
    "2027-01-20",
  ])
    assert.equal(habitDue(daily, date), true);
  assert.equal(habitDue(daily, "2027-01-21"), false);
  const weekly = habit({ frequency: "weekly", weekdays: [1, 3] });
  assert.deepEqual(
    monthDays("2027-01")
      .filter((date): date is string => !!date)
      .filter((date) => habitDue(weekly, date)),
    [
      "2027-01-04",
      "2027-01-06",
      "2027-01-11",
      "2027-01-13",
      "2027-01-18",
      "2027-01-20",
      "2027-01-25",
      "2027-01-27",
    ],
  );
});

test("invalid dates never roll into an unintended calendar day", () => {
  for (const date of [
    "2027-02-29",
    "2027-04-31",
    "2027-13-01",
    "2027-00-10",
    "2027-01-00",
    "2027-1-1",
    "2027-01-15T12:00:00Z",
  ])
    assert.throws(() => parseDate(date));
  assert.equal(localDate(parseDate("2028-02-29")), "2028-02-29");
});

test("editing a future routine preserves earlier completed and unrecorded days", (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: new Date("2026-12-15T18:00:00Z"),
  });
  const state = emptyState();
  state.habits = [habit()];
  state.notes["2027-01-15"] = "Enjoyed drawing at the kitchen table.";
  setOccurrence(state, "2027-01-15", "creative:2027-01-15", "done");
  const completed = structuredClone(state.occurrences["creative:2027-01-15"]);
  replaceHabit(
    state,
    "creative",
    habit({
      title: "Write for 20 minutes",
      frequency: "weekly",
      weekdays: [1],
      smallVersion: "Write one paragraph",
    }),
    "2027-01-18",
  );
  assert.deepEqual(state.occurrences["creative:2027-01-15"], completed);
  assert.equal(occurrencesForDate(state, "2027-01-15")[0].status, "done");
  assert.equal(
    occurrencesForDate(state, "2027-01-17")[0].title,
    "Creative work for 30 min",
  );
  assert.deepEqual(
    occurrencesForDate(state, "2027-01-18").map((o) => o.title),
    ["Write for 20 minutes"],
  );
  assert.deepEqual(occurrencesForDate(state, "2027-01-19"), []);
  assert.equal(
    state.notes["2027-01-15"],
    "Enjoyed drawing at the kitchen table.",
  );
  assert.equal(state.habits[0].endDate, "2027-01-17");
  assert.notEqual(state.habits[1].id, "creative");
});

test("routine edits cannot rewrite a past day", (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: new Date("2027-01-15T18:00:00Z"),
  });
  const state = emptyState();
  state.habits = [habit()];
  const original = structuredClone(state);
  assert.throws(
    () =>
      replaceHabit(
        state,
        "creative",
        habit({ title: "A changed habit" }),
        "2027-01-14",
      ),
    /today or later/,
  );
  assert.deepEqual(state, original);
});

test("smaller creative work is partial, and meals have no inferred smaller version", () => {
  const state = emptyState();
  state.habits = [
    habit(),
    habit({
      id: "breakfast",
      title: "Breakfast w/ supplements",
      smallVersion: undefined,
    }),
  ];
  setOccurrence(state, "2027-01-15", "creative:2027-01-15", "small");
  assert.deepEqual(completionSummary(state, "2027-01-15"), {
    total: 2,
    done: 0,
    small: 1,
  });
  assert.throws(
    () => setOccurrence(state, "2027-01-15", "breakfast:2027-01-15", "small"),
    /smaller version/,
  );
  assert.equal(
    occurrencesForDate(state, "2027-01-15").find(
      (o) => o.habitId === "breakfast",
    )?.status,
    "todo",
  );
  setOccurrence(state, "2027-01-15", "creative:2027-01-15", "done");
  assert.deepEqual(completionSummary(state, "2027-01-15"), {
    total: 2,
    done: 1,
    small: 0,
  });
  setOccurrence(state, "2027-01-15", "creative:2027-01-15", "todo");
  assert.deepEqual(completionSummary(state, "2027-01-15"), {
    total: 2,
    done: 0,
    small: 0,
  });
});

test("partial progress on a linked Notion row remains incomplete and queues synchronization", () => {
  const state = emptyState();
  state.occurrences["notion-creative"] = {
    id: "notion-creative",
    title: "Creative work for 30 min",
    date: "2027-01-15",
    frequency: "daily",
    smallVersion: "Create for five minutes",
    status: "todo",
    updatedAt: "",
    notionPageId: "page-creative",
    notionSync: "synced",
  };
  setOccurrence(state, "2027-01-15", "notion-creative", "small");
  assert.equal(state.occurrences["notion-creative"].status === "done", false);
  assert.equal(state.occurrences["notion-creative"].notionSync, "pending");
  assert.equal(completionSummary(state, "2027-01-15").done, 0);
});

test("different same-title local and Notion tasks are not silently merged", () => {
  const state = emptyState();
  state.habits = [habit({ id: "local-walk", title: "Walk" })];
  state.occurrences["notion-walk"] = {
    id: "notion-walk",
    title: "Walk",
    date: "2027-01-15",
    frequency: "daily",
    status: "done",
    updatedAt: "",
    notionPageId: "separate-walk-page",
    notionSync: "synced",
  };
  const rows = occurrencesForDate(state, "2027-01-15");
  assert.equal(
    rows.length,
    2,
    "A title is not an explicit mapping between two tasks.",
  );
  assert.deepEqual(
    new Set(rows.map((o) => o.id)),
    new Set(["local-walk:2027-01-15", "notion-walk"]),
  );
});

test("saved daily photos survive favorites, new uploads, and habit changes", () => {
  const state = emptyState();
  state.photos = photos();
  state.profile.photoCount = 3;
  const date = "2027-01-15";
  const chosen = photoIdsForDate(state, date);
  state.dailyPhotoIds[date] = chosen;
  state.photos.reverse();
  state.photos.push({
    id: "new-favorite",
    src: "data:image/jpeg;base64,AA==",
    alt: "A new photo",
    favorite: true,
    goalId: "new-goal",
  });
  for (const photo of state.photos) photo.favorite = !chosen.includes(photo.id);
  state.habits = [habit({ goalId: "new-goal" })];
  assert.deepEqual(photoIdsForDate(state, date), chosen);
  assert.equal(new Set(chosen).size, 3);
});

test("choosing a replacement changes only that day’s saved photos", () => {
  const state = emptyState();
  state.photos = photos();
  state.profile.photoCount = 2;
  state.dailyPhotoIds["2027-01-15"] = ["table", "notebooks"];
  state.dailyPhotoIds["2027-01-16"] = ["home", "garden"];
  state.dailyPhotoIds["2027-01-15"] = ["table", "coffee"];
  assert.deepEqual(photoIdsForDate(state, "2027-01-15"), ["table", "coffee"]);
  assert.deepEqual(photoIdsForDate(state, "2027-01-16"), ["home", "garden"]);
  assert.deepEqual(
    photoIdsForDate(state, "2027-01-17"),
    photoIdsForDate(structuredClone(state), "2027-01-17"),
  );
});

test("a selected timezone determines today without moving stored calendar dates", (t) => {
  const instant = new Date("2027-01-16T01:30:00Z");
  assert.equal(localDate(instant, "America/Los_Angeles"), "2027-01-15");
  assert.equal(localDate(instant, "Asia/Tokyo"), "2027-01-16");
  assert.equal(localDate(new Date("2027-03-14T07:30:00Z"), "America/Chicago"), "2027-03-14");
  assert.equal(localDate(new Date("2027-03-14T08:30:00Z"), "America/Chicago"), "2027-03-14");
  t.mock.timers.enable({ apis: ["Date"], now: instant });
  const state = emptyState();
  state.profile.timezone = "Asia/Tokyo";
  state.habits = [habit()];
  assert.throws(() => replaceHabit(state, "creative", habit(), "2027-01-15"), /today or later/);
  assert.equal(state.habits[0].startDate, "2027-01-01");
});

test("flexible weekly habits create no forced weekdays or phantom daily obligations", () => {
  const state = emptyState();
  const flexible = habit({ frequency: "weekly", weeklyTarget: 3, weekdays: [] });
  state.habits = [flexible];
  for (let day = 3; day <= 9; day++) {
    const date = `2027-01-0${day}`;
    assert.equal(habitDue(flexible, date), false);
    assert.deepEqual(occurrencesForDate(state, date), []);
    assert.deepEqual(completionSummary(state, date), { total: 0, done: 0, small: 0 });
    assert.equal(weeklyProgressForDate(state, date)[0].target, 3);
    assert.equal(weeklyProgressForDate(state, date)[0].done, 0);
  }
});

test("weekly progress shares distinct-day totals, separates partials, supports undo and resets Sunday", () => {
  const state = emptyState();
  state.habits = [habit({ frequency: "weekly", weeklyTarget: 3, weekdays: [], cue: "After coffee" })];
  assert.equal(weekStart("2027-01-09"), "2027-01-03");
  setWeeklyOccurrence(state, "2027-01-04", "creative", "done");
  setWeeklyOccurrence(state, "2027-01-04", "creative", "done");
  setWeeklyOccurrence(state, "2027-01-06", "creative", "small");
  for (const date of ["2027-01-03", "2027-01-05", "2027-01-09"]) {
    const progress = weeklyProgressForDate(state, date)[0];
    assert.equal(progress.done, 1);
    assert.equal(progress.small, 1);
    assert.deepEqual(progress.dates, ["2027-01-04"]);
  }
  assert.equal(weeklyProgressForDate(state, "2027-01-06")[0].todayStatus, "small");
  assert.equal(weeklyProgressForDate(state, "2027-01-10")[0].done, 0);
  assert.equal(occurrencesForDate(state, "2027-01-04")[0].cue, "After coffee");
  assert.equal(occurrencesForDate(state, "2027-01-04")[0].weeklyTarget, 3);
  assert.deepEqual(completionSummary(state, "2027-01-04"), { total: 0, done: 0, small: 0 });
  setWeeklyOccurrence(state, "2027-01-06", "creative", "done");
  assert.equal(weeklyProgressForDate(state, "2027-01-09")[0].done, 2);
  assert.equal(weeklyProgressForDate(state, "2027-01-09")[0].small, 0);
  setWeeklyOccurrence(state, "2027-01-04", "creative", "todo");
  assert.equal(weeklyProgressForDate(state, "2027-01-09")[0].done, 1);
  assert.deepEqual(occurrencesForDate(state, "2027-01-04"), []);
  assert.equal(state.occurrences["creative:2027-01-06"].status, "done");
});

test("flexible weekly edits preserve old targets, cues and completed dates", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-06T18:00:00Z") });
  const state = emptyState();
  state.habits = [habit({ frequency: "weekly", weeklyTarget: 3, weekdays: [], cue: "After coffee" })];
  setWeeklyOccurrence(state, "2027-01-04", "creative", "done");
  const before = structuredClone(state.occurrences);
  replaceHabit(state, "creative", habit({ title: "Write outside", frequency: "weekly", weeklyTarget: 2, weekdays: [], cue: "After lunch" }), "2027-01-06");
  assert.deepEqual(state.occurrences, before);
  assert.equal(weeklyProgressForDate(state, "2027-01-04")[0].target, 3);
  assert.equal(weeklyProgressForDate(state, "2027-01-04")[0].done, 1);
  assert.equal(weeklyProgressForDate(state, "2027-01-06")[0].target, 2);
  assert.equal(weeklyProgressForDate(state, "2027-01-06")[0].done, 0);
  assert.equal(occurrencesForDate(state, "2027-01-04")[0].title, "Creative work for 30 min");
  assert.throws(() => setWeeklyOccurrence(state, "2027-01-06", "creative", "done"), /not available/);
  assert.deepEqual(state.occurrences, before);
});

test("month intentions only change after an explicit keep, write or skip choice", () => {
  const state = emptyState();
  assert.deepEqual(state.intentions, {});
  reviewMonth(state, "2027-01", "skip");
  assert.deepEqual(state.intentions, {});
  assert.deepEqual(state.profile.reviewedMonths, ["2027-01"]);
  assert.throws(() => reviewMonth(state, "2027-02", "keep"), /no earlier intention/);
  reviewMonth(state, "2027-02", "write", "  More time outside  ");
  state.intentions["2027-12"] = "A future intention";
  assert.equal(previousIntention(state, "2027-03"), "More time outside");
  reviewMonth(state, "2027-03", "keep");
  reviewMonth(state, "2027-03", "skip");
  assert.equal(state.intentions["2027-02"], "More time outside");
  assert.equal(state.intentions["2027-03"], "More time outside");
  assert.equal(state.profile.reviewedMonths?.filter((month) => month === "2027-03").length, 1);
  assert.throws(() => reviewMonth(state, "2027-04", "write", "  "), /Write an intention/);
});

test("old backups remain valid and new planning fields survive validation", () => {
  const original = emptyState();
  original.habits = [habit()];
  assert.deepEqual(validateState(original), original);
  const state = structuredClone(original);
  state.profile = { ...state.profile, timezone: "America/Chicago", startDate: "2027-01-01", firstMonth: "2027-01",
    idealDay: "A slow morning, time outside, and a creative evening.",
    palette: { accent: "#103e66", red: "#a22d31", ink: "#332a25", paper: "#f3eddf" },
    referenceLinks: { notion: "https://www.notion.so/example", pinterest: "https://pin.it/example" }, reviewedMonths: ["2027-01"] };
  state.habits = [habit({ frequency: "weekly", weeklyTarget: 3, weekdays: [], cue: "After breakfast" })];
  state.milestones = [{ id: "first-project", goalId: "creative-goal", title: "Finish a project", month: "2027-01", targetDate: "2027-01-25", habitIds: ["creative"], done: false }];
  setWeeklyOccurrence(state, "2027-01-04", "creative", "done");
  assert.deepEqual(validateState(state), state);
});

test("backup validation rejects unsafe settings and impossible recurrence without mutating input", () => {
  const invalidChanges = [
    (state: ReturnType<typeof emptyState>) => { state.profile.timezone = "Invented/Zone"; },
    (state: ReturnType<typeof emptyState>) => { state.profile.firstMonth = "2027-13"; },
    (state: ReturnType<typeof emptyState>) => { state.profile.startDate = "2027-02-29"; },
    (state: ReturnType<typeof emptyState>) => { state.profile.palette = { accent: "url(https://example.com)", red: "#000000", ink: "#000000", paper: "#ffffff" }; },
    (state: ReturnType<typeof emptyState>) => { state.profile.referenceLinks = { notion: "javascript:alert(1)" }; },
    (state: ReturnType<typeof emptyState>) => { state.profile.referenceLinks = { pinterest: "https://user:password@example.com" }; },
    (state: ReturnType<typeof emptyState>) => { state.habits = [habit({ frequency: "weekly", weeklyTarget: 8 })]; },
    (state: ReturnType<typeof emptyState>) => { state.habits = [habit({ frequency: "weekly", weeklyTarget: 3, weekdays: [1] })]; },
    (state: ReturnType<typeof emptyState>) => { state.habits = [habit({ frequency: "daily", weeklyTarget: 3 })]; },
    (state: ReturnType<typeof emptyState>) => { state.milestones = [{ id: "m", goalId: "g", month: "2027-01", targetDate: "2027-02-01", title: "Finish", done: false, habitIds: [] }]; },
  ];
  for (const change of invalidChanges) {
    const state = emptyState(); change(state);
    const before = structuredClone(state);
    assert.throws(() => validateState(state), /not a valid/);
    assert.deepEqual(state, before);
  }
});
