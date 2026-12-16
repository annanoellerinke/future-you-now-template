import { z } from "zod";
import { connectedFetch } from "./connections.ts";
import { ApiError } from "./http.ts";

const boardSchema = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.object({ username: z.string() }),
});
const pinSchema = z.object({
  id: z.string().regex(/^\d+$/),
  title: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  alt_text: z.string().nullable().optional(),
  media: z
    .object({
      images: z
        .record(
          z.string(),
          z.object({
            url: z.string(),
            width: z.number().optional(),
            height: z.number().optional(),
          }),
        )
        .optional(),
    })
    .nullable()
    .optional(),
});

async function pinterestUsername(userId: string): Promise<string> {
  const response = z
    .object({ username: z.string().min(1) })
    .safeParse(
      await (await connectedFetch(userId, "pinterest", "/user_account")).json(),
    );
  if (!response.success)
    throw new ApiError(
      502,
      "invalid_provider_response",
      "Pinterest could not identify the connected account.",
    );
  return response.data.username;
}

function listQuery(bookmark?: string) {
  const query = new URLSearchParams({ page_size: "100" });
  if (bookmark) query.set("bookmark", bookmark);
  return query;
}

function pageResult(raw: unknown) {
  const result = z
    .object({
      items: z.array(z.unknown()),
      bookmark: z.string().nullable().optional(),
    })
    .safeParse(raw);
  if (!result.success)
    throw new ApiError(
      502,
      "invalid_provider_response",
      "Pinterest returned an incomplete board. Please try again.",
    );
  return result.data;
}

export async function pinterestBoards(userId: string, bookmark?: string) {
  const username = await pinterestUsername(userId);
  const page = pageResult(
    await (
      await connectedFetch(
        userId,
        "pinterest",
        `/boards?${listQuery(bookmark)}`,
      )
    ).json(),
  );
  const items = page.items.flatMap((value) => {
    const board = boardSchema.safeParse(value);
    return board.success &&
      board.data.owner.username.toLowerCase() === username.toLowerCase()
      ? [{ id: board.data.id, name: board.data.name }]
      : [];
  });
  return { items, ...(page.bookmark ? { bookmark: page.bookmark } : {}) };
}

export function pinterestImage(
  value: unknown,
): { id: string; url: string; imageUrl: string; alt: string } | undefined {
  const result = pinSchema.safeParse(value);
  if (!result.success) return undefined;
  const pin = result.data;
  const images = Object.values(pin.media?.images ?? {}).sort(
    (a, b) => (b.width ?? 0) - (a.width ?? 0),
  );
  const image = images.find((candidate) => {
    try {
      const url = new URL(candidate.url);
      return (
        url.protocol === "https:" &&
        (url.hostname === "i.pinimg.com" ||
          url.hostname.endsWith(".pinimg.com")) &&
        !url.username &&
        !url.password
      );
    } catch {
      return false;
    }
  });
  if (!image) return undefined;
  return {
    id: pin.id,
    url: `https://www.pinterest.com/pin/${pin.id}/`,
    imageUrl: image.url,
    alt: (
      pin.alt_text ||
      pin.title ||
      pin.description ||
      "Pinterest inspiration"
    ).slice(0, 500),
  };
}

export async function pinterestPins(
  userId: string,
  boardId: string,
  bookmark?: string,
) {
  if (!/^\d{1,30}$/.test(boardId))
    throw new ApiError(
      400,
      "invalid_board",
      "Choose a board from your connected Pinterest account.",
    );
  const username = await pinterestUsername(userId);
  // Verify ownership on every request, including every page of pagination.
  // Neither a guessed board ID nor a stolen bookmark grants access.
  const board = boardSchema.safeParse(
    await (
      await connectedFetch(userId, "pinterest", `/boards/${boardId}`)
    ).json(),
  );
  if (
    !board.success ||
    board.data.owner.username.toLowerCase() !== username.toLowerCase()
  ) {
    throw new ApiError(
      403,
      "board_not_owned",
      "Choose a board owned by your connected Pinterest account.",
    );
  }
  const page = pageResult(
    await (
      await connectedFetch(
        userId,
        "pinterest",
        `/boards/${boardId}/pins?${listQuery(bookmark)}`,
      )
    ).json(),
  );
  // These are live display data only. Do not put Pins, media URLs, board names,
  // or this response into planner_states, object storage, or a shared cache.
  const items = page.items.flatMap((value) => {
    const item = pinterestImage(value);
    return item ? [item] : [];
  });
  return { items, ...(page.bookmark ? { bookmark: page.bookmark } : {}) };
}
