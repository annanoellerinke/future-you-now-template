import { z } from "zod";
import { requireSameOrigin } from "../../../../lib/server/config";
import { authenticatedUser } from "../../../../lib/server/database";
import {
  ApiError,
  handleApi,
  json,
  readJson,
} from "../../../../lib/server/http";
import { completeNotion, notionOccurrenceIdentitySchema } from "../../../../lib/server/notion";

export const runtime = "nodejs";
export const maxDuration = 60;
const bodySchema = notionOccurrenceIdentitySchema.extend({
  trackerUrl: z.string().min(1).max(2048),
  pageId: z.string().min(1).max(80),
  done: z.boolean(),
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
        "Choose an imported habit with its tracker link, date, source, and completion state.",
      );
    return json(await completeNotion(userId, body.data.pageId, body.data.done, body.data.trackerUrl, {
      date: body.data.date, dataSourceId: body.data.dataSourceId,
    }));
  });
}
