import {
  providerConfigured,
  serverConfigured,
} from "../../../../lib/server/config";
import {
  adminDatabase,
  authenticatedUser,
  databaseError,
} from "../../../../lib/server/database";
import { handleApi, json } from "../../../../lib/server/http";

export const runtime = "nodejs";
export async function GET(request: Request) {
  return handleApi(async () => {
    const providers = {
      notion: {
        configured: providerConfigured("notion"),
        connected: false,
        needsReconnect: false,
      },
      pinterest: {
        configured: providerConfigured("pinterest"),
        connected: false,
        needsReconnect: false,
      },
    };
    if (!serverConfigured()) return json({ configured: false, providers });
    const userId = await authenticatedUser(request);
    const { data, error } = await adminDatabase()
      .from("provider_connections")
      .select("provider,needs_reconnect")
      .eq("user_id", userId);
    if (error) throw databaseError();
    for (const row of data ?? []) {
      if (row.provider === "notion" || row.provider === "pinterest") {
        const provider = row.provider as "notion" | "pinterest";
        providers[provider].connected = !row.needs_reconnect;
        providers[provider].needsReconnect = Boolean(row.needs_reconnect);
      }
    }
    return json({ configured: true, providers });
  });
}
