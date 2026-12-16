import { z } from "zod";
import { requireSameOrigin } from "../../../../lib/server/config";
import { authenticatedUser } from "../../../../lib/server/database";
import {
  ApiError,
  handleApi,
  json,
  readJson,
} from "../../../../lib/server/http";
import { importNotion } from "../../../../lib/server/notion";

export const runtime = "nodejs";
export const maxDuration = 60;
const bodySchema = z.object({
  trackerUrl: z.string().min(1).max(2048),
  dataSourceId: z.string().min(1).max(2048),
  cursor: z.string().min(1).max(2048).optional(),
});
export async function POST(request: Request) {
  return handleApi(async () => {
    requireSameOrigin(request);
    const userId = await authenticatedUser(request);
    const body = bodySchema.safeParse(await readJson(request));
    if (!body.success)
      throw new ApiError(
        400,
        "invalid_request",
        "Add your Notion tracker link and select its data source.",
      );
    return json(
      await importNotion(userId, body.data.dataSourceId, body.data.cursor, body.data.trackerUrl),
    );
  });
}
