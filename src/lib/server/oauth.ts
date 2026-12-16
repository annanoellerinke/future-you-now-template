import { randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  appOrigin,
  callbackUrl,
  providerConfig,
  requireSameOrigin,
  type Provider,
} from "./config.ts";
import { encrypt, decrypt } from "./crypto.ts";
import { authenticatedUser } from "./database.ts";
import { ApiError, json, readJson } from "./http.ts";
import { exchangeTokens, saveConnection } from "./connections.ts";
import { notionTrackerId } from "../notion-tracker.ts";
import { requireNotionTrackerLink } from "./notion.ts";

const oauthStateSchema = z.object({
  userId: z.string().uuid(),
  provider: z.enum(["notion", "pinterest"]),
  nonce: z.string(),
  expiresAt: z.number(),
  trackerUrl: z.string().max(2048).optional(),
});
const cookieName = (provider: Provider) => `fyn_oauth_${provider}`;
const cookiePath = (provider: Provider) =>
  `/api/connections/${provider}/callback`;

function stateCookie(
  provider: Provider,
  value: string,
  maxAge: number,
): string {
  return `${cookieName(provider)}=${value}; Path=${cookiePath(provider)}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${appOrigin().startsWith("https:") ? "; Secure" : ""}`;
}

export function validateOAuthState(
  request: Request,
  provider: Provider,
): string {
  try {
    const state = new URL(request.url).searchParams.get("state");
    const value = request.headers
      .get("cookie")
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${cookieName(provider)}=`))
      ?.slice(cookieName(provider).length + 1);
    if (!state || !value || state.length > 128 || value.length > 4096)
      throw new Error("Missing state");
    const stored = oauthStateSchema.parse(decrypt(value, `oauth:${provider}`));
    const actual = Buffer.from(state);
    const expected = Buffer.from(stored.nonce);
    if (
      stored.provider !== provider ||
      (provider === "notion" && !notionTrackerId(stored.trackerUrl)) ||
      stored.expiresAt <= Date.now() ||
      stored.expiresAt > Date.now() + 11 * 60_000 ||
      actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)
    )
      throw new Error("Invalid state");
    return stored.userId;
  } catch {
    throw new ApiError(
      400,
      "invalid_oauth_state",
      "This connection link expired or could not be verified. Start again from your calendar.",
    );
  }
}

export async function startOAuth(
  request: Request,
  provider: Provider,
): Promise<Response> {
  requireSameOrigin(request);
  let trackerUrl: string | undefined;
  if (provider === "notion") {
    const body = await readJson(request);
    const supplied = body && typeof body === "object" && "trackerUrl" in body ? body.trackerUrl : undefined;
    requireNotionTrackerLink(supplied);
    trackerUrl = (supplied as string).trim();
  }
  const userId = await authenticatedUser(request);
  const { clientId } = providerConfig(provider);
  const nonce = randomBytes(32).toString("base64url");
  const cookie = encrypt(
    { userId, provider, nonce, expiresAt: Date.now() + 10 * 60_000, ...(trackerUrl ? { trackerUrl } : {}) },
    `oauth:${provider}`,
  );
  const url = new URL(
    provider === "notion"
      ? "https://api.notion.com/v1/oauth/authorize"
      : "https://www.pinterest.com/oauth/",
  );
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", callbackUrl(provider));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", nonce);
  if (provider === "notion") url.searchParams.set("owner", "user");
  else
    url.searchParams.set(
      "scope",
      "user_accounts:read,boards:read,pins:read,boards:read_secret,pins:read_secret",
    );
  return json({ url: url.toString() }, 200, {
    "Set-Cookie": stateCookie(provider, cookie, 600),
  });
}

export async function finishOAuth(
  request: Request,
  provider: Provider,
): Promise<Response> {
  // Redirect destinations are fixed by APP_URL, never a user-supplied returnTo.
  const destination = new URL("/", appOrigin());
  destination.searchParams.set("connection", provider);
  try {
    const userId = validateOAuthState(request, provider);
    const query = new URL(request.url).searchParams;
    if (query.has("error"))
      throw new ApiError(400, "connection_cancelled", "Connection cancelled.");
    const code = query.get("code");
    if (!code || code.length > 4096)
      throw new ApiError(
        400,
        "invalid_oauth_code",
        "The connection could not be verified.",
      );
    const tokens = await exchangeTokens(provider, {
      grant_type: "authorization_code",
      code,
      redirect_uri: callbackUrl(provider),
    });
    await saveConnection(userId, provider, tokens);
    destination.searchParams.set("status", "connected");
  } catch (error) {
    destination.searchParams.set("status", "error");
    destination.searchParams.set(
      "reason",
      error instanceof ApiError ? error.code : "connection_failed",
    );
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: destination.toString(),
      "Set-Cookie": stateCookie(provider, "", 0),
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
