import { parseProvider } from "../../../../../lib/server/config";
import { handleApi } from "../../../../../lib/server/http";
import { startOAuth } from "../../../../../lib/server/oauth";

export const runtime = "nodejs";
export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  return handleApi(async () =>
    startOAuth(request, parseProvider((await context.params).provider)),
  );
}
