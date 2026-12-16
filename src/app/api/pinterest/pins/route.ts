import { authenticatedUser } from "../../../../lib/server/database";
import { ApiError, handleApi, json } from "../../../../lib/server/http";
import { pinterestPins } from "../../../../lib/server/pinterest";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function GET(request: Request) {
  return handleApi(async () => {
    const userId = await authenticatedUser(request);
    const query = new URL(request.url).searchParams;
    const boardId = query.get("boardId");
    const bookmark = query.get("bookmark") || undefined;
    if (!boardId || (bookmark && bookmark.length > 2048))
      throw new ApiError(
        400,
        "invalid_request",
        "Choose a Pinterest board before opening its images.",
      );
    return json(await pinterestPins(userId, boardId, bookmark));
  });
}
