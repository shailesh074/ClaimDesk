import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { InputError } from "./database";
import { run } from "./commands";
import { configured, publicKey as key, supabaseUrl as url } from "./config";

export async function execute(command: string, body: Record<string, unknown>) {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key || !configured()) throw new InputError("Supabase configuration is incomplete.");
  const store = await cookies();
  const auth = createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (changes) =>
        changes.forEach(({ name, value, options }) =>
          store.set(name, value, {
            ...options,
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.VERCEL === "1" || options.secure === true,
          }),
        ),
    },
  }).auth;
  if (command === "signin" || command === "signup") {
    const credentials = z.object({ email: z.email(), password: z.string().min(8).max(200) }).parse(body);
    const result =
      command === "signin" ? await auth.signInWithPassword(credentials) : await auth.signUp(credentials);
    if (result.error)
      throw new InputError(
        command === "signin"
          ? "Check your email, password and email confirmation."
          : "Could not create account. Check the email and password requirements.",
      );
    return { confirm: !result.data.session };
  }
  if (command === "signout") {
    const { error } = await auth.signOut({ scope: "local" });
    if (error) throw error;
    return { signedOut: true };
  }
  const {
    data: { user },
  } = await auth.getUser();
  if (!user || user.is_anonymous || !user.email) {
    if (command === "load") return { state: "guest" };
    throw new InputError("Sign in to continue.");
  }

  if (secret) {
    const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    return run(db, user, command, body);
  }
  const {
    data: { session },
  } = await auth.getSession();
  if (!session) throw new InputError("Sign in to continue.");
  const response = await fetch(url + "/functions/v1/claimdesk", {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + session.access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...body, command }),
    cache: "no-store",
  });
  const result = await response.json();
  if (!response.ok) throw new InputError(result.error || "Could not reach the organization service.");
  return result;
}
