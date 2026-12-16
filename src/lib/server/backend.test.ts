import test, { afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { encrypt, decrypt } from "./crypto.ts";
import { appOrigin, requireSameOrigin } from "./config.ts";
import { startOAuth, finishOAuth, validateOAuthState } from "./oauth.ts";
import {
  normalizeNotionId,
  resolveNotionFields,
  parseNotionOccurrence,
  completeNotion,
  importNotion,
} from "./notion.ts";
import { disconnect } from "./connections.ts";
import { pinterestImage, pinterestPins } from "./pinterest.ts";
import { ApiError } from "./http.ts";

const userId = "11111111-1111-4111-8111-111111111111";
const sourceId = "22222222-2222-4222-8222-222222222222";
const pageId = "33333333-3333-4333-8333-333333333333";
const otherPageId = "44444444-4444-4444-8444-444444444444";
const trackerUrl = `https://www.notion.so/${sourceId.replaceAll("-", "")}`;
const expectedOccurrence = { date: "2027-01-08", dataSourceId: sourceId };
const fields = {
  title: "title",
  date: "date-field",
  done: "done-field",
  frequency: "frequency-field",
  goal: "goal-field",
};
const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;

beforeEach(() => {
  process.env.INTEGRATION_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.APP_URL = "https://calendar.example.com";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://database.example.com";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only-key";
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of Object.keys(process.env))
    if (!(key in originalEnv)) delete process.env[key];
  Object.assign(process.env, originalEnv);
});

function notionPage(
  options: {
    id?: string;
    date?: string;
    done?: boolean;
    frequency?: string;
    parent?: string;
    archived?: boolean;
  } = {},
) {
  return {
    object: "page",
    id: options.id ?? pageId,
    parent: {
      type: "data_source_id",
      data_source_id: options.parent ?? sourceId,
    },
    archived: options.archived ?? false,
    properties: {
      HABIT: {
        id: "title",
        type: "title",
        title: [{ plain_text: "Read ten pages" }],
      },
      DATE: {
        id: "date-field",
        type: "date",
        date: { start: options.date ?? "2027-01-08" },
      },
      "DONE?": {
        id: "done-field",
        type: "checkbox",
        checkbox: options.done ?? false,
      },
      FREQUENCY: {
        id: "frequency-field",
        type: "select",
        select: { name: options.frequency ?? "Daily" },
      },
      Goal: {
        id: "goal-field",
        type: "rich_text",
        rich_text: [{ plain_text: "Make time for books" }],
      },
    },
  };
}

test("encrypted tokens have random IVs and cannot move between users or contexts", () => {
  const value = { accessToken: "private-provider-token" };
  const cipher = encrypt(value, `tokens:${userId}:notion`);
  assert.notEqual(cipher, encrypt(value, `tokens:${userId}:notion`));
  assert.deepEqual(decrypt(cipher, `tokens:${userId}:notion`), value);
  assert.throws(() => decrypt(cipher, "tokens:another-user:notion"));
  assert.throws(() => decrypt(cipher, "oauth:notion"));
  const bits = cipher.split(".");
  const data = Buffer.from(bits[3], "base64url");
  data[0] ^= 1;
  bits[3] = data.toString("base64url");
  assert.throws(() => decrypt(bits.join("."), `tokens:${userId}:notion`));
});

test("OAuth state is user-bound, provider-bound, expiring, and requires the matching cookie", () => {
  const nonce = "a".repeat(43);
  function request(
    expiresAt: number,
    query = nonce,
    cookieProvider = "notion",
  ) {
    const cookie = encrypt(
      { userId, provider: "notion", nonce, expiresAt, trackerUrl },
      "oauth:notion",
    );
    return new Request(
      `https://calendar.example.com/api/connections/notion/callback?state=${query}`,
      { headers: { Cookie: `fyn_oauth_${cookieProvider}=${cookie}` } },
    );
  }
  assert.equal(
    validateOAuthState(request(Date.now() + 60_000), "notion"),
    userId,
  );
  assert.throws(() => validateOAuthState(request(Date.now() - 1), "notion"));
  assert.throws(() =>
    validateOAuthState(request(Date.now() + 60_000, "wrong"), "notion"),
  );
  assert.throws(() =>
    validateOAuthState(request(Date.now() + 60_000), "pinterest"),
  );
  assert.throws(() =>
    validateOAuthState(
      request(Date.now() + 60_000, nonce, "pinterest"),
      "notion",
    ),
  );
});

test("mutating requests require the exact configured origin", () => {
  assert.doesNotThrow(() =>
    requireSameOrigin(
      new Request("https://calendar.example.com/api/notion/complete", {
        headers: {
          Origin: "https://calendar.example.com",
          "Sec-Fetch-Site": "same-origin",
        },
      }),
    ),
  );
  for (const origin of [
    "https://evil.example.com",
    "https://calendar.example.com.evil.test",
    "null",
    "",
  ]) {
    assert.throws(() =>
      requireSameOrigin(
        new Request("https://calendar.example.com/api/notion/complete", {
          headers: { Origin: origin },
        }),
      ),
    );
  }
  process.env.APP_URL = "https://calendar.example.com/somewhere";
  assert.throws(() => appOrigin());
  process.env.APP_URL = "http://example.com";
  assert.throws(() => appOrigin());
  process.env.APP_URL = "http://127.0.0.1:3000";
  assert.equal(appOrigin(), "http://127.0.0.1:3000");
});

test("Notion ID parsing ignores view IDs and rejects unrelated hosts", () => {
  assert.equal(
    normalizeNotionId(
      `https://app.notion.com/p/${sourceId.replaceAll("-", "")}?v=${otherPageId.replaceAll("-", "")}`,
    ),
    sourceId,
  );
  assert.equal(normalizeNotionId(`collection://${sourceId}`), sourceId);
  assert.throws(() =>
    normalizeNotionId(`https://notion.so.evil.test/${sourceId}`),
  );
  assert.throws(() => normalizeNotionId("not-a-notion-id"));
});

test("schema selection rejects an ambiguous checkbox instead of guessing", () => {
  const properties = notionPage().properties;
  assert.deepEqual(resolveNotionFields(properties), fields);
  const { "DONE?": first, ...rest } = properties;
  assert.throws(() =>
    resolveNotionFields({
      ...rest,
      First: first,
      Second: { ...first, id: "another-checkbox" },
    }),
  );
});

test("same habit on two dates preserves distinct page IDs and completion", () => {
  const first = parseNotionOccurrence(notionPage(), fields, sourceId)!;
  const second = parseNotionOccurrence(
    notionPage({ id: otherPageId, date: "2027-01-09", done: true }),
    fields,
    sourceId,
  )!;
  assert.equal(first.title, second.title);
  assert.notEqual(first.id, second.id);
  assert.equal(first.date, "2027-01-08");
  assert.equal(second.date, "2027-01-09");
  assert.equal(first.done, false);
  assert.equal(second.done, true);
  assert.equal(first.goal, "Make time for books");
});

test("invalid, archived, unsupported, or foreign-source Notion rows are not imported", () => {
  for (const options of [
    { date: "2027-02-31" },
    { archived: true },
    { frequency: "Someday" },
    { parent: otherPageId },
  ]) {
    assert.equal(
      parseNotionOccurrence(notionPage(options), fields, sourceId),
      undefined,
    );
  }
});

test("Pinterest images allow only HTTPS Pinterest media and keep their source Pin link", () => {
  const base = {
    id: "123456",
    title: "Morning light",
    media: {
      images: {
        small: { url: "https://i.pinimg.com/small.jpg", width: 200 },
        large: { url: "https://i.pinimg.com/large.jpg", width: 1200 },
      },
    },
  };
  assert.deepEqual(pinterestImage(base), {
    id: "123456",
    url: "https://www.pinterest.com/pin/123456/",
    imageUrl: "https://i.pinimg.com/large.jpg",
    alt: "Morning light",
  });
  assert.equal(
    pinterestImage({
      ...base,
      media: { images: { bad: { url: "javascript:alert(1)" } } },
    }),
    undefined,
  );
  assert.equal(
    pinterestImage({
      ...base,
      media: {
        images: { bad: { url: "https://i.pinimg.com.evil.test/photo.jpg" } },
      },
    }),
    undefined,
  );
});

function mockNotion(linkPresent = true, page = notionPage()) {
  const writes: unknown[] = [];
  const requests: string[] = [];
  let importedLink = {
    data_source_id: sourceId,
    checkbox_property_id: "done-field",
    date_property_id: "date-field",
    occurrence_date: "2027-01-08",
  };
  const cipher = encrypt(
    { accessToken: "test-notion-token" },
    `tokens:${userId}:notion`,
  );
  globalThis.fetch = async (input, init) => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url,
    );
    requests.push(url.toString());
    if (
      url.hostname === "database.example.com" &&
      url.pathname === "/rest/v1/notion_occurrence_links"
    ) {
      if (init?.method === "POST") {
        const rows = JSON.parse(String(init.body));
        importedLink = rows[0];
        return new Response(null, {status: 204});
      }
      if (init?.method === "DELETE") return new Response(null, {status: 204});
      assert.equal(url.searchParams.get("user_id"), `eq.${userId}`);
      assert.equal(url.searchParams.get("page_id"), `eq.${pageId}`);
      return Response.json(
        linkPresent
          ? [
              importedLink,
            ]
          : [],
      );
    }
    if (
      url.hostname === "database.example.com" &&
      url.pathname === "/rest/v1/provider_connections"
    ) {
      assert.equal(url.searchParams.get("user_id"), `eq.${userId}`);
      if (init?.method === "DELETE") return new Response(null, {status: 204});
      return Response.json([
        { token_ciphertext: cipher, token_version: 1, needs_reconnect: false },
      ]);
    }
    if (url.hostname === "api.notion.com" && url.pathname.startsWith('/v1/data_sources/')) {
      if (url.pathname.endsWith('/query')) {
        // Match Notion 2026-12-01: omitted filter_properties returns title only.
        const requested = url.searchParams.getAll('filter_properties');
        const included = requested.length ? requested : ['title'];
        const projected = Object.fromEntries(Object.entries(page.properties)
          .filter(([name, property]) => included.includes(name) || included.includes(property.id)));
        return Response.json({results: [{ ...page, properties: projected }], has_more: false});
      }
      return Response.json({id: url.pathname.split('/').at(-1), properties: page.properties});
    }
    if (url.hostname === "api.notion.com" && url.pathname === '/v1/oauth/revoke') return Response.json({});
    if (
      url.hostname === "api.notion.com" &&
      url.pathname === `/v1/pages/${pageId}`
    ) {
      assert.equal(
        new Headers(init?.headers).get("authorization"),
        "Bearer test-notion-token",
      );
      if (init?.method === "PATCH") writes.push(JSON.parse(String(init.body)));
      return Response.json(page);
    }
    throw new Error(`Unexpected mocked request: ${url.origin}${url.pathname}`);
  };
  return { writes, requests };
}

test("completion and undo update only the exact imported checkbox property", async () => {
  let mocked = mockNotion();
  assert.deepEqual(await completeNotion(userId, pageId, true, trackerUrl, expectedOccurrence), {
    pageId,
    done: true,
    synced: true,
  });
  assert.deepEqual(mocked.writes, [
    { properties: { "done-field": { checkbox: true } } },
  ]);
  mocked = mockNotion(true, notionPage({ done: true }));
  await completeNotion(userId, pageId, false, trackerUrl, expectedOccurrence);
  assert.deepEqual(mocked.writes, [
    { properties: { "done-field": { checkbox: false } } },
  ]);
});

test("an unimported page is rejected without making any Notion request", async () => {
  const mocked = mockNotion(false);
  await assert.rejects(
    () => completeNotion(userId, pageId, true, trackerUrl, expectedOccurrence),
    (error: unknown) =>
      error instanceof ApiError && error.code === "habit_not_imported",
  );
  assert.equal(
    mocked.requests.some((url) => url.startsWith("https://api.notion.com/")),
    false,
  );
  assert.equal(mocked.writes.length, 0);
});

test("a moved or redated Notion row is never checked off by a stale app occurrence", async () => {
  for (const page of [
    notionPage({ parent: otherPageId }),
    notionPage({ date: "2027-01-09" }),
    notionPage({ archived: true }),
  ]) {
    const mocked = mockNotion(true, page);
    await assert.rejects(
      () => completeNotion(userId, pageId, true, trackerUrl, expectedOccurrence),
      (error: unknown) =>
        error instanceof ApiError && error.code === "habit_changed",
    );
    assert.equal(mocked.writes.length, 0);
  }
});

test("previewing a changed date cannot let an older calendar occurrence update that task", async () => {
  const mocked = mockNotion(true, notionPage({ date: "2027-01-09" }));
  // The read-only preview refreshes the server mapping, but the user has not
  // accepted the new date into their calendar.
  const preview = await importNotion(userId, trackerUrl, undefined, trackerUrl);
  assert.equal(preview.occurrences[0].date, "2027-01-09");
  const before = mocked.requests.length;
  await assert.rejects(
    () => completeNotion(userId, pageId, true, trackerUrl, expectedOccurrence),
    (error: unknown) => error instanceof ApiError && error.code === "habit_changed",
  );
  assert.equal(mocked.writes.length, 0);
  assert.equal(mocked.requests.slice(before).some(url => url.startsWith("https://api.notion.com/")), false);
  // After accepting the new occurrence, its matching identity can sync normally.
  await completeNotion(userId, pageId, true, trackerUrl, { date: "2027-01-09", dataSourceId: sourceId });
  assert.deepEqual(mocked.writes, [{ properties: { "done-field": { checkbox: true } } }]);
});

test("a stale source and missing or invalid occurrence identity cannot write to Notion", async () => {
  let mocked = mockNotion();
  await assert.rejects(
    () => completeNotion(userId, pageId, true, trackerUrl, { ...expectedOccurrence, dataSourceId: otherPageId }),
    (error: unknown) => error instanceof ApiError && error.code === "habit_changed",
  );
  assert.equal(mocked.requests.some(url => url.startsWith("https://api.notion.com/")), false);
  assert.deepEqual(mocked.writes, []);
  for (const expected of [undefined, {}, { date: "2027-02-31", dataSourceId: sourceId }, { date: "2027-01-08", dataSourceId: "wrong" }]) {
    mocked = mockNotion();
    await assert.rejects(
      () => completeNotion(userId, pageId, true, trackerUrl, expected as typeof expectedOccurrence),
      (error: unknown) => error instanceof ApiError && error.code === "invalid_occurrence_identity",
    );
    assert.deepEqual(mocked.requests, []);
    assert.deepEqual(mocked.writes, []);
  }
});

test('missing or invalid tracker links block import and completion before any request, even with saved credentials', async () => {
  for (const link of [undefined, '', sourceId, `https://example.com/${sourceId}`, `https://www.notion.so/?v=${sourceId}`]) {
    const mocked = mockNotion();
    const rejected = (error: unknown) => error instanceof ApiError && error.code === 'notion_link_required';
    await assert.rejects(() => importNotion(userId, sourceId, undefined, link), rejected);
    await assert.rejects(() => completeNotion(userId, pageId, true, link, expectedOccurrence), rejected);
    assert.deepEqual(mocked.requests, []);
    assert.deepEqual(mocked.writes, []);
  }
});

test('a supplied tracker imports its own dated rows and rejects unrelated source IDs', async () => {
  let mocked = mockNotion();
  const result = await importNotion(userId, trackerUrl, undefined, trackerUrl);
  assert.equal(result.dataSourceId, sourceId);
  assert.equal(result.occurrences.length, 1);
  assert.equal(result.occurrences[0].pageId, pageId);
  assert.ok(mocked.requests.some(url => new URL(url).pathname.endsWith(`/data_sources/${sourceId}/query`)));
  mocked = mockNotion();
  await assert.rejects(() => importNotion(userId, otherPageId, undefined, trackerUrl),
    (error: unknown) => error instanceof ApiError && error.code === 'notion_tracker_mismatch');
  assert.equal(mocked.requests.some(url => new URL(url).pathname.endsWith('/query')), false);
  assert.equal(mocked.requests.some(url => url.includes(`/data_sources/${otherPageId}`)), false);
});

test('Notion 2026 list queries request the dated habit fields instead of accepting the title-only default', async () => {
  const mocked = mockNotion(true, notionPage({ done: true, frequency: 'Weekly' }));
  const result = await importNotion(userId, trackerUrl, undefined, trackerUrl);
  const query = new URL(mocked.requests.find(value => new URL(value).pathname.endsWith('/query'))!);
  assert.deepEqual(query.searchParams.getAll('filter_properties'), Object.values(fields));
  assert.equal(result.occurrences.length, 1);
  assert.equal(result.occurrences[0].date, '2027-01-08');
  assert.equal(result.occurrences[0].done, true);
  assert.equal(result.occurrences[0].frequency, 'weekly');
  assert.equal(result.occurrences[0].goal, 'Make time for books');
  assert.deepEqual(result.warnings, []);
});

test('Notion property filters preserve encoded IDs without duplicate values across query pages', async () => {
  const page = notionPage();
  page.properties.DATE.id = 'date%3A%5B';
  page.properties['DONE?'].id = 'done%3F%2F';
  page.properties.FREQUENCY.id = 'freq%3E';
  page.properties.Goal.id = 'goal%20id';
  const mocked = mockNotion(true, page);
  const providerFetch = globalThis.fetch;
  let queryCount = 0;
  globalThis.fetch = async (input, init) => {
    const response = await providerFetch(input, init);
    const url = new URL(String(input));
    if (!url.pathname.endsWith('/query')) return response;
    queryCount++;
    const body = JSON.parse(String(init?.body));
    assert.equal(body.start_cursor, queryCount === 1 ? undefined : 'next-page');
    const payload = await response.json();
    return Response.json({
      ...payload,
      results: payload.results.map((row: object) => ({ ...row, id: queryCount === 1 ? pageId : otherPageId })),
      has_more: queryCount === 1,
      next_cursor: queryCount === 1 ? 'next-page' : null,
    });
  };
  const result = await importNotion(userId, trackerUrl, undefined, trackerUrl);
  const queries = mocked.requests.map(value => new URL(value)).filter(url => url.pathname.endsWith('/query'));
  assert.equal(queries.length, 2);
  for (const query of queries) {
    const actual = query.searchParams.getAll('filter_properties');
    assert.deepEqual(actual, Object.values(resolveNotionFields(page.properties)));
    assert.equal(new Set(actual).size, actual.length);
  }
  assert.equal(result.occurrences.length, 2);
  assert.deepEqual(result.warnings, []);
});

test('changing the supplied tracker never updates an occurrence imported from another source', async () => {
  const mocked = mockNotion();
  await assert.rejects(() => completeNotion(userId, pageId, true, `https://www.notion.so/${otherPageId}`, expectedOccurrence),
    (error: unknown) => error instanceof ApiError && error.code === 'notion_tracker_mismatch');
  assert.equal(mocked.requests.some(url => url.includes('/v1/pages/')), false);
  assert.deepEqual(mocked.writes, []);
});

test('Notion OAuth requires a supplied tracker link and binds it into protected state', async () => {
  process.env.NOTION_CLIENT_ID = 'test-client';
  process.env.NOTION_CLIENT_SECRET = 'test-client-secret';
  const requests: string[] = [];
  globalThis.fetch = async input => {
    requests.push(String(input));
    assert.equal(String(input), 'https://database.example.com/auth/v1/user');
    return Response.json({id: userId, aud: 'authenticated', role: 'authenticated'});
  };
  const request = (body: unknown) => new Request('https://calendar.example.com/api/connections/notion/start', {
    method: 'POST', headers: {Origin: 'https://calendar.example.com', Authorization: 'Bearer test-session', 'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });
  for (const body of [{}, {trackerUrl: ''}, {trackerUrl: sourceId}, {trackerUrl: 'https://evil.example.com'}]) {
    await assert.rejects(() => startOAuth(request(body), 'notion'),
      (error: unknown) => error instanceof ApiError && error.code === 'notion_link_required');
  }
  assert.deepEqual(requests, []);
  const response = await startOAuth(request({trackerUrl}), 'notion');
  const {url} = await response.json();
  const cookie = response.headers.get('set-cookie')!.split(';')[0];
  const stored = decrypt(cookie.slice('fyn_oauth_notion='.length), 'oauth:notion') as {trackerUrl: string};
  assert.equal(stored.trackerUrl, trackerUrl);
  assert.equal(validateOAuthState(new Request(`https://calendar.example.com/api/connections/notion/callback?state=${new URL(url).searchParams.get('state')}`, {headers:{Cookie:cookie}}), 'notion'), userId);
  assert.equal(requests.length, 1);
});

test('a callback from an old or invalid no-link OAuth state cannot exchange a Notion token', async () => {
  const requests: string[] = [];
  globalThis.fetch = async input => { requests.push(String(input)); throw new Error('No request is expected'); };
  const nonce = 'n'.repeat(43);
  for (const link of [undefined, '', 'https://example.com/notion']) {
    const cookie = encrypt({userId, provider:'notion', nonce, expiresAt:Date.now()+60_000, trackerUrl:link}, 'oauth:notion');
    const response = await finishOAuth(new Request(`https://calendar.example.com/api/connections/notion/callback?state=${nonce}&code=test-code`, {headers:{Cookie:`fyn_oauth_notion=${cookie}`}}), 'notion');
    assert.equal(response.status, 303);
    assert.equal(new URL(response.headers.get('location')!).searchParams.get('reason'), 'invalid_oauth_state');
  }
  assert.deepEqual(requests, []);
});

test('disconnect without a supplied tracker only removes local credentials and makes no Notion request', async () => {
  let mocked = mockNotion();
  const result = await disconnect(userId, 'notion');
  assert.equal(result.disconnected, true);
  assert.equal(result.revocationRequested, false);
  assert.equal(mocked.requests.some(url => url.startsWith('https://api.notion.com/')), false);
  process.env.NOTION_CLIENT_ID = 'test-client';
  process.env.NOTION_CLIENT_SECRET = 'test-client-secret';
  mocked = mockNotion();
  assert.equal((await disconnect(userId, 'notion', trackerUrl)).revocationRequested, true);
  assert.ok(mocked.requests.some(url => url.endsWith('/oauth/revoke')));
});

test('Pinterest OAuth requests only required read scopes and sets a protected state cookie', async () => {
  process.env.PINTEREST_CLIENT_ID = 'test-client';
  process.env.PINTEREST_CLIENT_SECRET = 'test-client-secret';
  globalThis.fetch = async (input) => {
    assert.equal(String(input), 'https://database.example.com/auth/v1/user');
    return Response.json({ id: userId, aud: 'authenticated', role: 'authenticated' });
  };
  const response = await startOAuth(new Request('https://calendar.example.com/api/connections/pinterest/start', {
    method: 'POST', headers: { Origin: 'https://calendar.example.com', Authorization: 'Bearer test-session' },
  }), 'pinterest');
  const result = await response.json();
  const url = new URL(result.url);
  assert.equal(url.origin, 'https://www.pinterest.com');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://calendar.example.com/api/connections/pinterest/callback');
  assert.equal(url.searchParams.get('scope'), 'user_accounts:read,boards:read,pins:read,boards:read_secret,pins:read_secret');
  assert.match(response.headers.get('set-cookie') ?? '', /HttpOnly; SameSite=Lax; Max-Age=600; Secure/);
  assert.equal(url.toString().includes('test-client-secret'), false);
  assert.equal(url.toString().includes(userId), false);
});

test('Pinterest verifies ownership before loading images and forwards pagination without storing Pins', async () => {
  let owner = 'someone-else';
  const pinRequests: string[] = [];
  const cipher = encrypt({ accessToken: 'test-pinterest-token' }, `tokens:${userId}:pinterest`);
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(init?.method ?? 'GET', 'GET');
    if (url.hostname === 'database.example.com' && url.pathname === '/rest/v1/provider_connections') {
      return Response.json([{ token_ciphertext: cipher, token_version: 1, needs_reconnect: false }]);
    }
    assert.equal(url.hostname, 'api.pinterest.com');
    if (url.pathname === '/v5/user_account') return Response.json({ username: 'calendar-owner' });
    if (url.pathname === '/v5/boards/12345') return Response.json({ id: '12345', name: 'Vision', owner: { username: owner } });
    if (url.pathname === '/v5/boards/12345/pins') {
      pinRequests.push(url.toString());
      return Response.json({ items: [{ id: '99887', title: 'Blue sky', media: { images: { large: { url: 'https://i.pinimg.com/sky.jpg', width: 600 } } } }], bookmark: 'next-page' });
    }
    throw new Error('Unexpected mocked Pinterest request');
  };
  await assert.rejects(() => pinterestPins(userId, '12345'), (error: unknown) => error instanceof ApiError && error.code === 'board_not_owned');
  assert.equal(pinRequests.length, 0);
  owner = 'calendar-owner';
  const result = await pinterestPins(userId, '12345', 'previous-page');
  assert.equal(result.items.length, 1);
  assert.equal(result.bookmark, 'next-page');
  assert.equal(new URL(pinRequests[0]).searchParams.get('bookmark'), 'previous-page');
});
