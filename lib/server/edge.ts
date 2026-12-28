import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { InputError } from "./database";
import { run } from "./commands";

declare const Deno: {
  serve: (handler: (req: Request) => Promise<Response>) => void;
  env: { get: (key: string) => string | undefined };
};

Deno.serve(async (request) => {
  const reply = (value: unknown, status = 200) =>
    Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
  if (request.method !== "POST") return reply({ error: "POST required." }, 405);
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return reply({ error: "Sign in to continue." }, 401);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const secret =
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
      JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default;
    if (!url || !secret) throw new Error("Missing Supabase configuration");
    const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const {
      data: { user },
      error,
    } = await db.auth.getUser(token);
    if (error || !user || user.is_anonymous || !user.email)
      return reply({ error: "Sign in to continue." }, 401);
    const { command, ...body } = z.looseObject({ command: z.string() }).parse(await request.json());
    return reply(await run(db, user, command, body));
  } catch (error) {
    if (error instanceof InputError) return reply({ error: error.message }, 400);
    if (error instanceof z.ZodError)
      return reply({ error: "Check the entered fields, dates and receipt confirmations." }, 400);
    return reply({ error: "Could not complete the organization request." }, 500);
  }
});
