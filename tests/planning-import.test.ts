import assert from 'node:assert/strict';
import test from 'node:test';
import { extractPlanningFile, parsePlanningText, planningImportLimits } from '../src/lib/planning-import.ts';
import { checkDocxArchive } from '../src/lib/planning-docx.ts';

test('an ordinary-day reflection is preserved as source text, never invented goals', async () => {
  const original = 'I wake up by the sea. I have time to read, see my friends, and make things.';
  const file = await extractPlanningFile(new File([original], 'my-day.txt'));
  assert.equal(file.text, original);
  const result = parsePlanningText(file.text);
  assert.deepEqual(result.goals, []);
  assert.deepEqual(result.habits, []);
  assert.match(result.warnings.join(' '), /No explicit goal or habit lists/);
});

test('explicit goal and habit lists preserve wording without inventing a relationship', () => {
  const result = parsePlanningText(`# My 2027 Goals
- Finish a personal essay
- Feel more energetic

## Habits
- Write for 15 minutes
- Take a walk — daily

## My ordinary day
- I have a quiet morning and see my friends.`);
  assert.deepEqual(result.goals.map(g => [g.title, g.why]), [['Finish a personal essay', ''], ['Feel more energetic', '']]);
  assert.deepEqual(result.habits.map(h => [h.title, h.frequency, h.goalId]), [['Write for 15 minutes', '', undefined], ['Take a walk', 'daily', undefined]]);
  assert.match(result.warnings.join(' '), /Choose a schedule for “Write for 15 minutes”/);
});

test('annual worksheet goal titles survive categories and prose without importing metrics or instructions', () => {
  const result = parsePlanningText(`03 / GET SPECIFIC
My 2027 goals.
Paste the goals you have actually chosen.
MY 2027 CATEGORIES
● HOME
● LEARNING
MY 2027 GOALS
HOME
01. Make our apartment a welcoming home.
I want room to gather and a place to rest.
● Target budget: $2,000.
02. Host a birthday dinner.
Invite the people we love.
LEARNING
03. Learn to bind a notebook.
Try a class without turning it into a business.
04 / VISUALIZE
01. Insert a collage here.
05 / TRACK
Use your tracker for daily practice.
RETURN TO IT / MONTHLY REFLECTION
01. What would I like to change?`);
  assert.deepEqual(result.goals.map(g => [g.title, g.why]), [
    ['Make our apartment a welcoming home.', ''],
    ['Host a birthday dinner.', ''],
    ['Learn to bind a notebook.', ''],
  ]);
  assert.deepEqual(result.habits, []);
});

test('annual numbered goal parsing stops at another heading and preserves a separate habits list', () => {
  const result = parsePlanningText(`## Our 2028 goals
LEARNING
1. Read something unfamiliar.
A paragraph about why this matters.
2. Learn a new recipe.
## Daily habits
- Read one page
## Notes
3. A numbered note is not a goal.`);
  assert.deepEqual(result.goals.map(g => g.title), ['Read something unfamiliar.', 'Learn a new recipe.']);
  assert.deepEqual(result.habits.map(h => [h.title, h.frequency, h.goalId]), [['Read one page', 'daily', undefined]]);
});

test('ambiguous annual numbering stays for manual review rather than absorbing unrelated lists', () => {
  const result = parsePlanningText(`MY 2027 GOALS
01. Learn a language.
A description.
03. An item after a missing number.
04. Another item.`);
  assert.deepEqual(result.goals.map(g => g.title), ['Learn a language.']);
  assert.match(result.warnings.join(' '), /gap or restarted numbering/);
});

test('explicit goal, why, cue, and smaller-version labels stay attached to the right record', () => {
  const result = parsePlanningText(`Goal: Finish a personal essay
Why: I want to make room for my own writing.
Habit: Write for 15 minutes
Frequency: Monday, Wednesday, Friday
Cue: After morning coffee
Smaller version: Write for five minutes

Goal: Feel more energetic`);
  assert.equal(result.goals.length, 2);
  assert.equal(result.goals[0].why, 'I want to make room for my own writing.');
  assert.equal(result.habits.length, 1);
  assert.equal(result.habits[0].goalId, result.goals[0].id);
  assert.deepEqual(result.habits[0].weekdays, [1, 3, 5]);
  assert.equal(result.habits[0].cue, 'After morning coffee');
  assert.equal(result.habits[0].smallVersion, 'Write for five minutes');
  assert.equal(result.goals[1].why, '');
});

test('CSV quoted commas, escaped quotes, and multiline cells survive as literal user wording', () => {
  const result = parsePlanningText('\uFEFFGoal,Habit,Frequency,Cue,Small version\r\n"Write, for myself","Write a \"\"messy\"\" paragraph",3x/week,"After coffee\r\nat home",One sentence\r\n"Write, for myself",Read a page,Daily,,');
  assert.equal(result.goals.length, 1);
  assert.equal(result.goals[0].title, 'Write, for myself');
  assert.equal(result.habits[0].title, 'Write a "messy" paragraph');
  assert.equal(result.habits[0].cue, 'After coffee\nat home');
  assert.equal(result.habits[0].weeklyTarget, 3);
  assert.deepEqual(result.habits[0].weekdays, []);
  assert.equal(result.habits[1].goalId, result.goals[0].id);
});

test('a Markdown table accepts familiar aliases without importing checkbox history', () => {
  const result = parsePlanningText(`| Goal | Task | How often | Days of week | Done? |
| --- | --- | --- | --- | --- |
| Keep learning | Read a chapter | Weekly | Tue / Thu | true |
| Keep learning | Take notes | Daily | | false |`);
  assert.equal(result.habits.length, 2);
  assert.deepEqual(result.habits[0].weekdays, [2, 4]);
  assert.equal(result.habits[1].frequency, 'daily');
  assert.equal(Object.hasOwn(result.habits[0], 'done'), false);
});

test('flexible weekly targets and chosen weekdays represent different schedules', () => {
  const result = parsePlanningText(`Habit,Frequency,Weekdays,Weekly target
Read,twice per week,,
Walk,Weekly,Mon-Fri,
Call family,Weekly,,1
Draw,every Sunday,,
Rest,weekends,,`);
  assert.deepEqual(result.habits.map(h => [h.frequency, h.weekdays, h.weeklyTarget]), [
    ['weekly', [], 2], ['weekly', [1, 2, 3, 4, 5], undefined], ['weekly', [], 1],
    ['weekly', [0], undefined], ['weekly', [0, 6], undefined],
  ]);
});

test('monthly dates stay explicit and a missing date remains unresolved', () => {
  const result = parsePlanningText(`Habit,Frequency,Monthly date
Review goals,Monthly on the 31st,
Make a plan,Monthly,
Check budget,Monthly,15
Archive notes,Every month on the 2nd,
Pick a book,Monthly,32`);
  assert.deepEqual(result.habits.map(h => [h.frequency, h.monthDay]), [['monthly', 31], ['monthly', 0], ['monthly', 15], ['monthly', 2], ['monthly', 0]]);
  assert.match(result.warnings.join(' '), /Choose a day of the month for “Make a plan”/);
  assert.match(result.warnings.join(' '), /Choose a day of the month for “Pick a book”/);
});

test('unsupported or conflicting schedules never become a silently different habit', () => {
  const result = parsePlanningText(`Habit,Frequency,Weekdays,Weekly target
Read,Every other day,,
Walk,Daily,Monday,
Write,Weekly,Monday,3
Practice,8x/week,,
Rest,As needed,,
Stretch,Weekly,Funday,
Call,Every first Monday of the month,,`);
  assert.equal(result.habits.length, 7);
  assert.ok(result.habits.every(h => h.frequency === ''));
});

test('contradictory dates, weekday columns, and target columns remain unresolved', () => {
  const result = parsePlanningText(`Habit,Frequency,Weekdays,Weekly target,Month day
Write,Monday,Tuesday,,
Read,3x/week,,2,
Review,Monthly on the 15th,,,20`);
  assert.equal(result.habits.length, 3);
  assert.ok(result.habits.every(h => h.frequency === ''));
});

test('bold Markdown field labels do not hide explicitly supplied records', () => {
  const result = parsePlanningText('**Goal:** Make time to read\n**Habit:** Read a page\n**Frequency:** Daily');
  assert.equal(result.goals[0].title, 'Make time to read');
  assert.equal(result.habits[0].frequency, 'daily');
  assert.equal(result.habits[0].goalId, result.goals[0].id);
});

test('daily section headings and labeled metadata work without turning narrative into habits', () => {
  const result = parsePlanningText(`## Daily habits
- Read a page; Cue: After breakfast
- Make a note; Small version: One word

I want these to feel peaceful.
- A sentence about my life.
## Weekly habits
- Call a friend`);
  assert.deepEqual(result.habits.map(h => [h.title, h.frequency]), [['Read a page', 'daily'], ['Make a note', 'daily'], ['Call a friend', 'weekly']]);
  assert.equal(result.habits[0].cue, 'After breakfast');
  assert.match(result.warnings.join(' '), /Choose specific days or a weekly target/);
});

test('malformed CSV stays available for manual review without creating partial guesses', () => {
  const result = parsePlanningText('Habit,Frequency\n"Read,Daily');
  assert.equal(result.habits.length, 0);
  assert.match(result.warnings.join(' '), /unclosed or invalid quoted cell/);
  const mismatched = parsePlanningText('Habit,Frequency\nWrite,Weekly,Monday\nRead,Daily');
  assert.deepEqual(mismatched.habits.map(h => h.title), ['Read']);
  assert.match(mismatched.warnings.join(' '), /different number of cells/);
});

test('repeated table headers are rejected instead of overriding a conflicting value', () => {
  const result = parsePlanningText('Habit,Frequency,Schedule\nRead,Daily,Monthly');
  assert.equal(result.habits.length, 0);
  assert.match(result.warnings.join(' '), /repeated column names/);
});

test('file contents cannot execute script, fetch links, or spreadsheet formulas', async () => {
  const text = 'Goals\n- <script>globalThis.importExecuted = true</script>\n- =HYPERLINK("https://example.test", "title")';
  const result = parsePlanningText((await extractPlanningFile(new File([text], 'notes.md'))).text);
  assert.equal(result.goals[0].title, '<script>globalThis.importExecuted = true</script>');
  assert.equal(result.goals[1].title, '=HYPERLINK("https://example.test", "title")');
  assert.equal(Object.hasOwn(globalThis, 'importExecuted'), false);
});

test('dated Notion-style rows stay distinct drafts and never imply completed tasks', () => {
  const result = parsePlanningText('HABIT,DATE,FREQUENCY,DONE?\nRead,2027-01-01,Daily,Yes\nRead,2027-01-02,Daily,No');
  assert.equal(result.habits.length, 2);
  assert.notEqual(result.habits[0].id, result.habits[1].id);
  assert.match(result.warnings.join(' '), /Review duplicates/);
  assert.deepEqual(result, parsePlanningText('HABIT,DATE,FREQUENCY,DONE?\nRead,2027-01-01,Daily,Yes\nRead,2027-01-02,Daily,No'));
});

test('local text extraction enforces file format, file size, and text limits', async () => {
  await assert.rejects(extractPlanningFile(new File(['old Word document'], 'plan.doc')), /DOCX/);
  await assert.rejects(extractPlanningFile(new File([], 'empty.txt')), /empty/);
  await assert.rejects(extractPlanningFile(new File([new Uint8Array(planningImportLimits.fileBytes + 1)], 'big.pdf')), /20 MB/);
  assert.throws(() => parsePlanningText('a'.repeat(planningImportLimits.textCharacters + 1)), /500,000/);
});

test('invalid or encrypted Word archives are rejected before document extraction', async () => {
  assert.throws(() => checkDocxArchive(new ArrayBuffer(2)), /not readable/);
  await assert.rejects(extractPlanningFile(new File(['not a zip'], 'bad.docx')), /not readable/);
});
