import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchNotionPreview } from '../src/lib/notion-import.ts';

const trackerUrl = 'https://www.notion.so/11111111222243338444555555555555';
const row = { id: 'notion:aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', pageId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', dataSourceId: '11111111-2222-4333-8444-555555555555', title: 'Read', date: '2026-12-16', done: true, frequency: 'daily' };

test('without a valid supplied link no import request is made', async () => {
  for (const link of ['', 'https://example.com/notion', '11111111222243338444555555555555']) {
    let calls = 0;
    await assert.rejects(fetchNotionPreview(link, async () => { calls++; }), /tracker link/);
    assert.equal(calls, 0);
  }
});
test('preview reads every page, deduplicates rows and retains skip warnings', async () => {
  const requests: unknown[] = [];
  const result = await fetchNotionPreview(trackerUrl, async body => {
    requests.push(body);
    return { occurrences: [row], hasMore: !body.cursor, ...(body.cursor ? {} : { nextCursor: 'page2' }), warnings: ['One row had no date.'] };
  });
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1], { trackerUrl, dataSourceId: trackerUrl, cursor: 'page2' });
  assert.equal(result.occurrences.length, 1);
  assert.equal(result.occurrences[0].done, true);
  assert.deepEqual(result.warnings, ['One row had no date.']);
});
test('partial imports are not returned after pagination errors', async () => {
  let calls = 0;
  await assert.rejects(fetchNotionPreview(trackerUrl, async () => {
    calls++;
    return { occurrences: [row], hasMore: true, nextCursor: 'repeated' };
  }), /continue this import/);
  assert.equal(calls, 2);
  await assert.rejects(fetchNotionPreview(trackerUrl, async () => ({ occurrences: [row], hasMore: true })), /continue this import/);
});
test('a changed account or link discards the pending preview before requesting another page', async () => {
  let current = true, calls = 0;
  await assert.rejects(fetchNotionPreview(trackerUrl, async () => {
    calls++; current = false;
    return { occurrences: [row], hasMore: true, nextCursor: 'page2' };
  }, () => { if (!current) throw new Error('Account changed'); }), /Account changed/);
  assert.equal(calls, 1);
});
test('invalid responses and mixed sources cannot become an import preview', async () => {
  await assert.rejects(fetchNotionPreview(trackerUrl, async () => ({ occurrences: [{ ...row, done: 'yes' }], hasMore: false })), /incomplete habit/);
  await assert.rejects(fetchNotionPreview(trackerUrl, async () => ({ occurrences: [row, { ...row, dataSourceId: 'ffffffff-2222-4333-8444-555555555555' }], hasMore: false })), /tracker changed/);
});
