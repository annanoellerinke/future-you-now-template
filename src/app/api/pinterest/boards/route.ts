import { authenticatedUser } from "../../../../lib/server/database";
import { ApiError, handleApi, json } from "../../../../lib/server/http";
import { pinterestBoards } from "../../../../lib/server/pinterest";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function GET(request: Request) {
  return handleApi(async () => {
    const userId = await authenticatedUser(request);
    const bookmark =
      new URL(request.url).searchParams.get("bookmark") || undefined;
    if (bookmark && bookmark.length > 2048)
      throw new ApiError(
        400,
        "invalid_bookmark",
        "Refresh the board list and try again.",
      );
    return json(await pinterestBoards(userId, bookmark));
  });
}
