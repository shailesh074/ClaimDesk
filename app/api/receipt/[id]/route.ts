import { execute } from "@/lib/server/auth";
import { z } from "zod";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const result = await execute("preview", { id: z.uuid().parse((await params).id) });
    if (result.url)
      return new Response(null, {
        status: 302,
        headers: {
          Location: result.url,
          "Cache-Control": "private, no-store",
          "Referrer-Policy": "no-referrer",
        },
      });
  } catch {
    /* Use the same response for missing and inaccessible documents. */
  }
  return new Response("Receipt unavailable", { status: 404 });
}
