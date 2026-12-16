import { createClient } from "@supabase/supabase-js";
import { requiredEnv } from "./config.ts";
import { ApiError } from "./http.ts";

// This module is imported by route handlers only. The service key is never
// returned, placed in planner state, or passed to a browser Supabase client.
export function adminDatabase() {
  return createClient(
    requiredEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}

export async function authenticatedUser(request: Request): Promise<string> {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ") || authorization.length > 16_384) {
    throw new ApiError(
      401,
      "sign_in_required",
      "Sign in to connect your calendar.",
    );
  }
  const { data, error } = await adminDatabase().auth.getUser(
    authorization.slice(7),
  );
  if (error || !data.user)
    throw new ApiError(
      401,
      "sign_in_required",
      "Your sign-in has expired. Please sign in again.",
    );
  return data.user.id;
}

export function databaseError(): ApiError {
  return new ApiError(
    503,
    "cloud_unavailable",
    "Cloud storage could not complete this request. Check the database setup and try again.",
  );
}
