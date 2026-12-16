export class ApiError extends Error {
  status: number;
  code: string;
  retryAfter?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export function json(data: unknown, status = 200, headers?: HeadersInit) {
  const result = new Headers(headers);
  result.set("Cache-Control", "private, no-store, max-age=0");
  result.set("Vary", "Authorization");
  result.set("X-Content-Type-Options", "nosniff");
  return Response.json(data, { status, headers: result });
}

export async function handleApi(
  action: () => Promise<Response>,
): Promise<Response> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof ApiError) {
      return json(
        { error: error.message, code: error.code },
        error.status,
        error.retryAfter
          ? { "Retry-After": String(error.retryAfter) }
          : undefined,
      );
    }
    // Never return provider response bodies, database details, or credentials.
    return json(
      {
        error: "This request could not be completed. Please try again.",
        code: "request_failed",
      },
      500,
    );
  }
}

export async function readJson(request: Request): Promise<unknown> {
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  ) {
    throw new ApiError(415, "json_required", "Send this request as JSON.");
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > 32_768) {
    throw new ApiError(413, "request_too_large", "This request is too large.");
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new ApiError(400, "invalid_json", "The request is not valid JSON.");
  }
}

export async function providerFetch(
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ApiError(
      502,
      "provider_unavailable",
      "The connected service could not be reached. Your calendar is still saved.",
    );
  }
}

export function providerError(response: Response, provider: string): ApiError {
  if (response.status === 401)
    return new ApiError(
      401,
      "reconnect_required",
      `Please reconnect ${provider}.`,
    );
  if (response.status === 403 || response.status === 404) {
    return new ApiError(
      403,
      "provider_access_denied",
      `${provider} did not grant access to this item. Check the connection and sharing permissions.`,
    );
  }
  if (response.status === 429 || response.status === 529) {
    const seconds = Number(response.headers.get("retry-after"));
    return new ApiError(
      429,
      "provider_rate_limited",
      `${provider} is temporarily limiting requests. Please try again shortly.`,
      Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 60,
    );
  }
  if (response.status >= 500)
    return new ApiError(
      502,
      "provider_unavailable",
      `${provider} is temporarily unavailable. Please try again.`,
    );
  return new ApiError(
    400,
    "provider_request_rejected",
    `${provider} could not accept this request. Check the selected item and try again.`,
  );
}
