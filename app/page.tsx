import { Demo } from "@/components/demo";
import { Account } from "@/components/portal";
import { configured } from "@/lib/server/config";

export const dynamic = "force-dynamic";

export default function Home() {
  if (configured()) return <Account />;
  if (process.env.NODE_ENV === "development") return <Demo setup />;
  return (
    <main className="account">
      <section className="panel block-panel">
        <h1>ClaimDesk setup required</h1>
        <p role="alert">The organization workspace needs a Supabase URL and public key.</p>
        <a href="/demo">Explore sample claims</a>
      </section>
    </main>
  );
}
