import { Demo } from "@/components/demo";
import { Account } from "@/components/portal";

export const dynamic = "force-dynamic";

export default function Home() {
  const configured = process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return configured ? <Account /> : <Demo setup />;
}
