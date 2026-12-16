import { z } from "zod";
import { providerConfig, type Provider } from "./config.ts";
import { encrypt, decrypt } from "./crypto.ts";
import { adminDatabase, databaseError } from "./database.ts";
import { ApiError, providerError, providerFetch } from "./http.ts";
import { notionTrackerId } from "../notion-tracker.ts";

const tokensSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().optional(),
  expiresAt: z.number().optional(),
  scope: z.string().optional(),
});
export type ProviderTokens = z.infer<typeof tokensSchema>;

const oauthResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().optional(),
  expires_in: z.number().positive().optional(),
  scope: z.string().optional(),
});

export function parseTokens(
  payload: unknown,
  previous?: ProviderTokens,
): ProviderTokens {
  const result = oauthResponseSchema.safeParse(payload);
  if (!result.success)
    throw new ApiError(
      502,
      "invalid_provider_response",
      "The service returned an incomplete connection. Please try connecting again.",
    );
  return {
    accessToken: result.data.access_token,
    refreshToken: result.data.refresh_token ?? previous?.refreshToken,
    expiresAt: result.data.expires_in
      ? Date.now() + result.data.expires_in * 1000
      : undefined,
    scope: result.data.scope ?? previous?.scope,
  };
}

export async function exchangeTokens(
  provider: Provider,
  fields: Record<string, string>,
  previous?: ProviderTokens,
): Promise<ProviderTokens> {
  const { clientId, clientSecret } = providerConfig(provider);
  const response = await providerFetch(
    provider === "notion"
      ? "https://api.notion.com/v1/oauth/token"
      : "https://api.pinterest.com/v5/oauth/token",
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
        "Content-Type":
          provider === "notion"
            ? "application/json"
            : "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body:
        provider === "notion"
          ? JSON.stringify(fields)
          : new URLSearchParams(fields).toString(),
    },
  );
  if (!response.ok)
    throw providerError(
      response,
      provider === "notion" ? "Notion" : "Pinterest",
    );
  return parseTokens(await response.json(), previous);
}

const connectionSchema = z.object({
  token_ciphertext: z.string(),
  token_version: z.number(),
  needs_reconnect: z.boolean(),
});

async function connectionRow(userId: string, provider: Provider) {
  const { data, error } = await adminDatabase()
    .from("provider_connections")
    .select("token_ciphertext,token_version,needs_reconnect")
    .eq("user_id", userId)
    .eq("provider", provider)
    .maybeSingle();
  if (error) throw databaseError();
  if (!data)
    throw new ApiError(
      409,
      "connection_required",
      `Connect ${provider === "notion" ? "Notion" : "Pinterest"} first.`,
    );
  const row = connectionSchema.safeParse(data);
  if (!row.success) throw databaseError();
  return row.data;
}

function decodeTokens(
  ciphertext: string,
  userId: string,
  provider: Provider,
): ProviderTokens {
  try {
    return tokensSchema.parse(
      decrypt(ciphertext, `tokens:${userId}:${provider}`),
    );
  } catch {
    throw new ApiError(
      409,
      "reconnect_required",
      "This connection could not be opened. Please reconnect it.",
    );
  }
}

export async function saveConnection(
  userId: string,
  provider: Provider,
  tokens: ProviderTokens,
) {
  const db = adminDatabase();
  // The RPC atomically replaces credentials and removes old Notion mappings.
  const { error } = await db.rpc("save_provider_connection", {
    p_user_id: userId,
    p_provider: provider,
    p_token_ciphertext: encrypt(tokens, `tokens:${userId}:${provider}`),
  });
  if (error) throw databaseError();
}

export async function accessToken(
  userId: string,
  provider: Provider,
  forceRefresh = false,
): Promise<string> {
  const row = await connectionRow(userId, provider);
  if (row.needs_reconnect)
    throw new ApiError(
      409,
      "reconnect_required",
      "Please reconnect this service to continue.",
    );
  const tokens = decodeTokens(row.token_ciphertext, userId, provider);
  if (
    !forceRefresh &&
    (!tokens.expiresAt || tokens.expiresAt > Date.now() + 60_000)
  )
    return tokens.accessToken;
  if (!tokens.refreshToken) {
    await adminDatabase()
      .from("provider_connections")
      .update({ needs_reconnect: true })
      .eq("user_id", userId)
      .eq("provider", provider)
      .eq("token_version", row.token_version);
    throw new ApiError(
      409,
      "reconnect_required",
      "This connection has expired. Please reconnect it.",
    );
  }
  // A database lease prevents two server instances from rotating the same
  // refresh token at the same time. No provider data is cached in memory.
  const db = adminDatabase();
  const { data: acquired, error: lockError } = await db.rpc(
    "claim_provider_refresh",
    {
      p_user_id: userId,
      p_provider: provider,
      p_token_version: row.token_version,
    },
  );
  if (lockError) throw databaseError();
  if (!acquired) {
    const latest = await connectionRow(userId, provider);
    if (latest.token_version !== row.token_version && !latest.needs_reconnect)
      return decodeTokens(latest.token_ciphertext, userId, provider)
        .accessToken;
    throw new ApiError(
      503,
      "connection_refreshing",
      "This connection is refreshing. Please try again in a moment.",
      2,
    );
  }
  try {
    const fresh = await exchangeTokens(
      provider,
      { grant_type: "refresh_token", refresh_token: tokens.refreshToken },
      tokens,
    );
    const { data, error } = await db
      .from("provider_connections")
      .update({
        token_ciphertext: encrypt(fresh, `tokens:${userId}:${provider}`),
        token_version: row.token_version + 1,
        refresh_lock_until: null,
        needs_reconnect: false,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("provider", provider)
      .eq("token_version", row.token_version)
      .select("provider")
      .maybeSingle();
    if (error || !data) throw databaseError();
    return fresh.accessToken;
  } catch (error) {
    const reconnect =
      error instanceof ApiError && [400, 401, 403].includes(error.status);
    await db
      .from("provider_connections")
      .update({
        refresh_lock_until: null,
        ...(reconnect ? { needs_reconnect: true } : {}),
      })
      .eq("user_id", userId)
      .eq("provider", provider)
      .eq("token_version", row.token_version);
    if (reconnect)
      throw new ApiError(
        409,
        "reconnect_required",
        "This connection has expired. Please reconnect it.",
      );
    throw error;
  }
}

export async function connectedFetch(
  userId: string,
  provider: Provider,
  path: string,
  init: RequestInit = {},
) {
  const base =
    provider === "notion"
      ? "https://api.notion.com/v1"
      : "https://api.pinterest.com/v5";
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("://"))
    throw new Error("Invalid provider API path");
  async function send(token: string) {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("Accept", "application/json");
    if (provider === "notion") headers.set("Notion-Version", "2026-12-01");
    return providerFetch(`${base}${path}`, { ...init, headers });
  }
  let response = await send(await accessToken(userId, provider));
  // Only an explicit auth rejection is retried. An uncertain write is surfaced
  // to the app, which can retry the same desired checkbox value safely.
  if (response.status === 401)
    response = await send(await accessToken(userId, provider, true));
  if (!response.ok)
    throw providerError(
      response,
      provider === "notion" ? "Notion" : "Pinterest",
    );
  return response;
}

export async function disconnect(userId: string, provider: Provider, trackerUrl?: string) {
  let tokens: ProviderTokens | undefined;
  try {
    const row = await connectionRow(userId, provider);
    tokens = decodeTokens(row.token_ciphertext, userId, provider);
  } catch (error) {
    if (
      !(error instanceof ApiError) ||
      !["connection_required", "reconnect_required"].includes(error.code)
    )
      throw error;
  }
  const db = adminDatabase();
  // Delete locally first so a failed or slow remote revocation cannot leave the
  // app connected after the user chooses Disconnect.
  const { error } = await db
    .from("provider_connections")
    .delete()
    .eq("user_id", userId)
    .eq("provider", provider);
  if (error) throw databaseError();
  if (provider === "notion") {
    const { error: mappingError } = await db
      .from("notion_occurrence_links")
      .delete()
      .eq("user_id", userId);
    if (mappingError) throw databaseError();
  }
  let revoked = !tokens;
  if (tokens && (provider !== "notion" || notionTrackerId(trackerUrl))) {
    try {
      const { clientId, clientSecret } = providerConfig(provider);
      const results = await Promise.all(
        [tokens.refreshToken, tokens.accessToken]
          .filter((token): token is string => Boolean(token))
          .map(async (token) => {
            const response = await providerFetch(
              provider === "notion"
                ? "https://api.notion.com/v1/oauth/revoke"
                : "https://api.pinterest.com/v5/oauth/token/revoke",
              {
                method: "POST",
                headers: {
                  Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
                  "Content-Type":
                    provider === "notion"
                      ? "application/json"
                      : "application/x-www-form-urlencoded",
                },
                body:
                  provider === "notion"
                    ? JSON.stringify({ token })
                    : new URLSearchParams({ token }).toString(),
              },
            );
            return response.ok;
          }),
      );
      revoked = results.every(Boolean);
    } catch {
      revoked = false;
    }
  }
  return {
    disconnected: true,
    revocationRequested: revoked,
    ...(!revoked
      ? {
          message:
            "Disconnected from this calendar. To finish revoking access, remove this app in the service’s connection settings.",
        }
      : {}),
  };
}
