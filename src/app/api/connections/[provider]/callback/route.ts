import { parseProvider } from "../../../../../lib/server/config";
import { handleApi } from "../../../../../lib/server/http";
import { finishOAuth } from "../../../../../lib/server/oauth";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function GET(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  return handleApi(async () =>
    finishOAuth(request, parseProvider((await context.params).provider)),
  );
}
