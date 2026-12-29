import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, occurrencesForDate } from '../src/lib/domain.ts';
import { applyOnboardingDraft, createDraftHabit, createOnboardingDraft, isOnboardingDraft, onboardingPreview, validateDraftStep } from '../src/lib/onboarding.ts';
import { currentNotionImport, isDraftNotionImport, selectedNotionOccurrences, stageNotionImport, type NotionImportOccurrence } from '../src/lib/onboarding-notion.ts';
import { validateState } from '../src/lib/validate.ts';

const trackerId = '11111111222243338444555555555555';
const trackerUrl = `https://app.notion.com/p/${trackerId}`;
const sourceId = '22222222-3333-4444-8555-666666666666';
const pageId = '33333333-4444-4555-8666-777777777777';
const anotherPageId = '44444444-5555-4666-8777-888888888888';
const importedAt = '2026-12-16T13:00:00.000Z';
function row(overrides: Partial<NotionImportOccurrence> = {}): NotionImportOccurrence {
  const page = overrides.pageId || pageId;
  return { id: `notion:${page}`, title: 'Share creative work', date: '2026-12-16', done: false, frequency: 'daily', pageId: page, dataSourceId: sourceId, ...overrides };
}
function draft(rows = [row()]) {
  const d = createOnboardingDraft('2026-12-16');
  d.references.notion = trackerUrl;
  d.notionImport = stageNotionImport(trackerUrl, rows, [], undefined, importedAt);
  return d;
}

test('a Notion-only draft becomes dated tasks without fabricating daily recurrence', () => {
  const d = draft([row({ done: true }), row({ pageId: anotherPageId, title: 'Call family (1 of 2)', frequency: 'weekly' })]);
  assert.equal(isOnboardingDraft(d), true);
  assert.deepEqual(validateDraftStep(d, 'review'), []);
  assert.deepEqual(validateDraftStep(d, 'save'), []);
  const state = emptyState();
  applyOnboardingDraft(state, d);
  const saved = validateState(state);
  assert.equal(saved.habits.length, 0);
  assert.equal(occurrencesForDate(saved, '2026-12-16').length, 2);
  assert.equal(occurrencesForDate(saved, '2026-12-17').length, 0);
  assert.deepEqual(saved.occurrences[`notion:${pageId}`], {
    id: `notion:${pageId}`, title: 'Share creative work', date: '2026-12-16', frequency: 'daily', status: 'done',
    updatedAt: importedAt, notionPageId: pageId, notionDataSourceId: sourceId,
    notionTrackerId: trackerId, notionSync: 'synced',
  });
});
test('preview selection and duplicate pages are preserved when the tracker is read again', () => {
  const first = stageNotionImport(trackerUrl, [row(), row()], ['One task had no date.', 'One task had no date.'], undefined, importedAt);
  assert.equal(first.occurrences.length, 1);
  assert.equal(first.warnings.length, 1);
  first.occurrences[0].enabled = false;
  const compactPage = pageId.replaceAll('-', '').toUpperCase();
  const second = stageNotionImport(trackerUrl, [row({ pageId: compactPage }), row({ pageId: anotherPageId })], [], first, importedAt);
  assert.equal(second.occurrences.length, 2);
  assert.equal(second.occurrences[0].pageId, pageId);
  assert.equal(second.occurrences[0].enabled, false);
  assert.equal(second.occurrences[1].enabled, true);
});
test('only selected staged rows are saved', () => {
  const d = draft([row(), row({ pageId: anotherPageId })]);
  d.notionImport!.occurrences[0].enabled = false;
  const state = emptyState();
  applyOnboardingDraft(state, d);
  assert.equal(Object.keys(state.occurrences).length, 1);
  assert.equal(state.occurrences[`notion:${pageId}`], undefined);
});
test('removing or changing the link cannot apply a preview from the previous tracker', () => {
  for (const link of ['', `https://www.notion.so/${'a'.repeat(32)}`]) {
    const d = draft();
    d.goals = [{ id: 'own-goal', title: 'Enjoy the day', why: '' }];
    d.references.notion = link;
    d.notionImportSkipped = true;
    assert.equal(currentNotionImport(d), undefined);
    assert.deepEqual(selectedNotionOccurrences(d), []);
    const state = emptyState();
    applyOnboardingDraft(state, d);
    assert.deepEqual(state.occurrences, {});
  }
  assert.throws(() => stageNotionImport('', [row()]), /tracker link/);
});
test('repeat final saves are idempotent and reuse a goal by title', () => {
  const d = draft([row({ goal: 'Create consistently' }), row({ pageId: anotherPageId, goal: ' Create consistently ' })]);
  const state = emptyState();
  applyOnboardingDraft(state, d);
  const goalId = state.goals[0].id;
  applyOnboardingDraft(state, d);
  assert.equal(state.goals.length, 1);
  assert.equal(state.goals[0].id, goalId);
  assert.equal(Object.keys(state.occurrences).length, 2);
  assert.equal(state.occurrences[`notion:${pageId}`].goalId, goalId);
  const retry = validateState(state);
  applyOnboardingDraft(retry, d);
  assert.equal(retry.goals.length, 1);
});
test('new import preserves an existing plan, completion history, and matching goal', () => {
  const state = emptyState();
  state.goals = [{ id: 'creative', title: 'Create consistently', why: 'My own reason' }];
  state.habits = [{ ...createDraftHabit('creative'), id: 'write', title: 'Write for ten minutes', frequency: 'daily', startDate: '2026-12-01' }];
  state.notes['2026-12-15'] = 'Existing note';
  const d = draft([row({ goal: 'create consistently' })]);
  applyOnboardingDraft(state, d);
  assert.equal(state.goals.length, 1);
  assert.equal(state.goals[0].why, 'My own reason');
  assert.equal(state.habits.length, 1);
  assert.equal(state.notes['2026-12-15'], 'Existing note');
  assert.equal(state.occurrences[`notion:${pageId}`].goalId, 'creative');
});
test('a retry never replaces a completion made after the preview or an unsynced edit', () => {
  for (const sync of ['pending', 'error', 'synced'] as const) {
    const d = draft([row({ goal: 'Create consistently' })]);
    const state = emptyState();
    applyOnboardingDraft(state, d);
    const previous = state.occurrences[`notion:${pageId}`];
    previous.status = 'done'; previous.notionSync = sync;
    previous.updatedAt = '2026-12-16T14:00:00.000Z';
    applyOnboardingDraft(state, d);
    assert.equal(state.occurrences[previous.id].status, 'done');
    assert.equal(state.occurrences[previous.id].notionSync, sync);
  }
});
test('fresh Notion results retain a locally completed smaller version', () => {
  const d = draft(); const state = emptyState();
  applyOnboardingDraft(state, d);
  state.occurrences[`notion:${pageId}`].status = 'small';
  state.occurrences[`notion:${pageId}`].smallVersion = 'Write a caption';
  d.notionImport!.importedAt = '2026-12-16T15:00:00.000Z';
  applyOnboardingDraft(state, d);
  assert.equal(state.occurrences[`notion:${pageId}`].status, 'small');
  assert.equal(state.occurrences[`notion:${pageId}`].smallVersion, 'Write a caption');
});
test('a moved task fails atomically and cannot redirect its pending completion', () => {
  const d = draft(); const state = emptyState();
  applyOnboardingDraft(state, d);
  state.occurrences[`notion:${pageId}`].notionSync = 'pending';
  const before = structuredClone(state);
  d.notionImport!.occurrences[0].date = '2026-12-17';
  assert.throws(() => applyOnboardingDraft(state, d), /moved or changed dates/);
  assert.deepEqual(state, before);
});
test('confirming a supplied tracker changes only the active link, not older task bindings', () => {
  const state = emptyState();
  const oldLink = `https://www.notion.so/${'b'.repeat(32)}`;
  state.profile.referenceLinks = { notion: oldLink };
  const d = draft();
  applyOnboardingDraft(state, d);
  assert.equal(state.profile.referenceLinks?.notion, trackerUrl);
  assert.equal(state.occurrences[`notion:${pageId}`].notionTrackerId, trackerId);
});
test('staged imports reject corrupt dates, identities, duplicated persisted rows and limits', () => {
  assert.throws(() => stageNotionImport(trackerUrl, [row({ date: '2026-02-30' })]), /incomplete habit/);
  assert.throws(() => stageNotionImport(trackerUrl, [row({ id: '__proto__' })]), /incomplete habit/);
  const d = draft();
  assert.equal(isDraftNotionImport(d.notionImport), true);
  d.notionImport!.occurrences.push(d.notionImport!.occurrences[0]);
  assert.equal(isOnboardingDraft(d), false);
  assert.throws(() => stageNotionImport(trackerUrl, Array(20_001).fill(row())), /20,000/);
});
test('imported goals obey the existing limit without partially mutating the plan', () => {
  const state = emptyState();
  state.goals = Array.from({ length: 100 }, (_, i) => ({ id: `existing-${i}`, title: `Goal ${i}`, why: '' }));
  const before = structuredClone(state);
  assert.throws(() => applyOnboardingDraft(state, draft([row({ goal: 'A new goal' })])), /item limit/);
  assert.deepEqual(state, before);
});
test('a supplied Notion link needs a confirmed import or an explicit decision to skip', () => {
  const d = createOnboardingDraft('2026-12-16');
  d.goals = [{ id: 'creative', title: 'Create consistently', why: '' }];
  assert.deepEqual(validateDraftStep(d, 'assets'), []);
  assert.deepEqual(validateDraftStep(d, 'save'), []);
  d.references.notion = trackerUrl;
  const message = 'Import your Notion tracker, or choose to continue without importing it.';
  assert.deepEqual(validateDraftStep(d, 'assets'), [message]);
  assert.deepEqual(validateDraftStep(d, 'save'), [message]);
  d.notionImportSkipped = true;
  assert.deepEqual(validateDraftStep(d, 'assets'), []);
  assert.deepEqual(validateDraftStep(d, 'save'), []);
  assert.equal(isOnboardingDraft(d), true);
  assert.equal(isOnboardingDraft({ ...d, notionImportSkipped: 'true' }), false);
  d.notionImportSkipped = false;
  d.notionImport = stageNotionImport(trackerUrl, [row()], [], undefined, importedAt);
  assert.deepEqual(validateDraftStep(d, 'assets'), []);
  assert.deepEqual(validateDraftStep(d, 'save'), []);
  d.notionImport.occurrences[0].enabled = false;
  assert.deepEqual(validateDraftStep(d, 'save'), [message]);
});
test('an older applied draft cannot restore a deleted imported task after a storage round trip', () => {
  const d = draft([row({ goal: 'Create consistently' })]);
  let state = emptyState();
  applyOnboardingDraft(state, d);
  state = validateState(state);
  assert.deepEqual(state.onboardingBatches?.[d.id].notionOccurrenceIds, [`notion:${pageId}`]);
  delete state.occurrences[`notion:${pageId}`];
  const before = structuredClone(state);
  assert.throws(() => applyOnboardingDraft(state, d), /older draft cannot restore/);
  assert.deepEqual(state, before);
});
test('batch ownership does not claim older imported tasks and allows newer Notion progress', () => {
  const first = draft([row({ goal: 'Create consistently' })]);
  const state = emptyState();
  applyOnboardingDraft(state, first);
  const next = draft([row({ goal: 'Create consistently', done: true })]);
  next.notionImport!.importedAt = '2026-12-16T15:00:00.000Z';
  applyOnboardingDraft(state, next);
  assert.equal(state.onboardingBatches?.[next.id].notionOccurrenceIds, undefined);
  assert.equal(state.occurrences[`notion:${pageId}`].status, 'done');
  applyOnboardingDraft(state, first);
  assert.equal(state.occurrences[`notion:${pageId}`].status, 'done');
  assert.equal(state.goals.length, 1);
});

test('first page includes dated Notion entries without inventing recurrence or writing to the calendar', () => {
  const d = draft([row({ date: '2026-12-18', done: true }), row({ pageId: anotherPageId, date: '2026-12-15' })]);
  const s = emptyState();
  const preview = onboardingPreview(s, d, '2026-12-01');
  assert.equal(preview.date, '2026-12-18');
  assert.equal(preview.habits.length, 1);
  assert.equal(preview.habits[0].status, 'done');
  assert.deepEqual(s.occurrences, {});
  applyOnboardingDraft(s, d);
  assert.deepEqual(occurrencesForDate(s, preview.date), preview.habits);
});
