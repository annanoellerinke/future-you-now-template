import { ApiError } from "./http.ts";

export type Provider = "notion" | "pinterest";

export function parseProvider(value: string): Provider {
  if (value === "notion" || value === "pinterest") return value;
  throw new ApiError(
    404,
    "unknown_connection",
    "This connection is not available.",
  );
}

export function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value)
    throw new ApiError(
      503,
      "setup_required",
      "Cloud connections have not been configured for this calendar yet.",
    );
  return value;
}

export function appOrigin(): string {
  let url: URL;
  try {
    url = new URL(requiredEnv("APP_URL"));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      503,
      "setup_required",
      "The calendar address has not been configured correctly.",
    );
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== "/" && url.pathname !== "")
  ) {
    throw new ApiError(
      503,
      "setup_required",
      "APP_URL must be the calendar’s exact HTTPS origin (or localhost during development).",
    );
  }
  return url.origin;
}

export function requireSameOrigin(request: Request): void {
  if (request.headers.get("origin") !== appOrigin()) {
    throw new ApiError(
      403,
      "origin_not_allowed",
      "Open this calendar at its configured address before connecting a service.",
    );
  }
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    throw new ApiError(
      403,
      "origin_not_allowed",
      "This request must come from your calendar.",
    );
  }
}

export function callbackUrl(provider: Provider): string {
  return `${appOrigin()}/api/connections/${provider}/callback`;
}

export function providerConfig(provider: Provider) {
  const prefix = provider.toUpperCase();
  return {
    clientId: requiredEnv(`${prefix}_CLIENT_ID`),
    clientSecret: requiredEnv(`${prefix}_CLIENT_SECRET`),
  };
}

export function serverConfigured(): boolean {
  return [
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "APP_URL",
    "INTEGRATION_ENCRYPTION_KEY",
  ].every((name) => Boolean(process.env[name]?.trim()));
}

export function providerConfigured(provider: Provider): boolean {
  try {
    appOrigin();
    providerConfig(provider);
    return serverConfigured();
  } catch {
    return false;
  }
}
