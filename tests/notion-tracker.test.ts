import test from 'node:test';
import assert from 'node:assert/strict';
import { notionTrackerId, matchesNotionTracker } from '../src/lib/notion-tracker.ts';
import { emptyState } from '../src/lib/domain.ts';
import { validateState } from '../src/lib/validate.ts';
import { createOnboardingDraft, safeReference, validateDraftStep } from '../src/lib/onboarding.ts';

const id = '11111111222243338444555555555555';
const other = 'aaaaaaaa222243338444555555555555';
const link = `https://app.notion.com/p/${id}?v=${other}`;

test('only a copied HTTPS Notion page/database link enables the integration', () => {
  for (const value of [undefined, null, '', ' ', id, 'not a link', 'javascript:alert(1)',
    `http://notion.so/${id}`, `https://notion.so.attacker.test/${id}`, `https://notion.so@attacker.test/${id}`,
    `https://user:password@notion.so/${id}`, `https://notion.so:444/${id}`, `https://notion.so/?v=${id}`,
    `https://notion.so/help#${id}`, `https://notion.so/${id}/unrelated`]) assert.equal(notionTrackerId(value), null);
  assert.equal(notionTrackerId(link), id);
  assert.equal(notionTrackerId('https://workspace.notion.site/Tracker-11111111-2222-4333-8444-555555555555'), id);
  assert.equal(notionTrackerId(` https://www.notion.so/Tracker-${id}/ `), id);
  assert.equal(notionTrackerId(link.replace(id, id.toUpperCase())), id);
});

test('removing or replacing the tracker link cannot sync its previous task queue', () => {
  const task = { notionPageId: other, notionTrackerId: id };
  assert.equal(matchesNotionTracker(link, task), true);
  assert.equal(matchesNotionTracker('', task), false);
  assert.equal(matchesNotionTracker(undefined, task), false);
  assert.equal(matchesNotionTracker(`https://notion.so/${other}`, task), false);
  assert.equal(matchesNotionTracker(link, { notionPageId: other }), false, 'legacy tasks must be reimported to confirm their tracker');
  assert.equal(matchesNotionTracker(link, {}), false, 'a local habit never becomes a Notion task because a URL exists');
  assert.equal(matchesNotionTracker(`https://notion.so/My-tracker-${id}?v=another-view`, task), true);
});

test('onboarding can omit Notion entirely but rejects unusable nonempty references', () => {
  const draft = createOnboardingDraft('2026-12-16');
  assert.deepEqual(validateDraftStep(draft, 'assets'), []);
  assert.equal(safeReference(link, 'notion'), true);
  draft.references.notion = `https://notion.so/?v=${id}`;
  assert.ok(validateDraftStep(draft, 'assets').some(e => e.includes('tracker link')));
});

test('backups preserve exact tracker bindings and old standalone plans still load', () => {
  const state = emptyState();
  assert.deepEqual(validateState(state).occurrences, {});
  state.occurrences.task = {
    id: 'task', title: 'An imported action', frequency: 'daily', date: '2026-12-16', status: 'todo',
    updatedAt: '2026-12-16T12:00:00Z', notionPageId: other, notionTrackerId: id,
  };
  assert.equal(validateState(state).occurrences.task.notionTrackerId, id);
  state.occurrences.task.notionTrackerId = 'untrusted';
  assert.throws(() => validateState(state));
});
