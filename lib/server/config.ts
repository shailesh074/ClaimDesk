import "server-only";

export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
export const publicKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

export function configured() {
  return !!supabaseUrl && URL.canParse(supabaseUrl) && !!publicKey && !publicKey.startsWith("sb_secret_");
}
