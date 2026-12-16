import {
  parseProvider,
  requireSameOrigin,
} from "../../../../lib/server/config";
import { authenticatedUser } from "../../../../lib/server/database";
import { disconnect } from "../../../../lib/server/connections";
import { handleApi, json, readJson } from "../../../../lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function DELETE(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  return handleApi(async () => {
    requireSameOrigin(request);
    const userId = await authenticatedUser(request);
    const provider = parseProvider((await context.params).provider);
    let trackerUrl: string | undefined;
    if (provider === "notion" && request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
      const body = await readJson(request);
      if (body && typeof body === "object" && "trackerUrl" in body && typeof body.trackerUrl === "string") trackerUrl = body.trackerUrl;
    }
    return json(
      await disconnect(userId, provider, trackerUrl),
    );
  });
}
