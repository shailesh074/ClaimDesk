import { z } from "zod";
import { execute } from "@/lib/server/auth";
import { InputError } from "@/lib/server/database";
export const maxDuration = 60;
const text = z.string().min(1);
export async function POST(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const origin = request.headers.get("origin");
  if (
    !request.headers.get("content-type")?.startsWith("application/json") ||
    !origin ||
    !URL.canParse(origin) ||
    new URL(origin).host !== request.headers.get("host") ||
    !/^https?:\/\//.test(origin)
  )
    return new Response(null, { status: 403 });
  try {
    const { command, ...body } = z.looseObject({ command: text }).parse(await request.json());
    return Response.json(await execute(command, body), { headers });
  } catch (error) {
    const message =
      error instanceof InputError
        ? error.message
        : error instanceof z.ZodError
          ? "Check the entered fields, dates and receipt confirmations."
          : "Could not complete the request. Check the connection and Supabase setup.";
    return Response.json({ error: message }, { status: 400, headers });
  }
}
