import type { Metadata } from "next";
import { api } from "../../../convex/_generated/api";
import { SiteHeader } from "@/components/SiteHeader";
import { loadSnapshot } from "@/data/load";
import { adminBackend, adminState } from "@/lib/admin";
import { AdminPanel, SignInToAdmin } from "./AdminPanel";

export const dynamic = "force-dynamic";
// Adam's own page: in no menu, no sitemap, and nothing on it is sent to anyone else's browser.
export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default async function Page() {
  const who = await adminState();
  if (who !== "admin")
    return (
      <main className="min-h-screen ph-no-capture">
        <SiteHeader />
        <SignInToAdmin other={who === "other"} />
      </main>
    );
  const backend = adminBackend();
  const [data, snapshot] = await Promise.all([
    backend?.convex.query(api.claims.adminOverview, { secret: backend.secret }).catch(() => null) ?? null,
    loadSnapshot(),
  ]);
  const benchmarks = (snapshot?.benchmarks ?? [])
    .filter((b) => !b.proxy)
    .map((b) => ({ id: b.id, name: b.name, url: b.url }));
  const failing = (snapshot?.sources ?? [])
    .filter((s) => s.status === "failed")
    .map((s) => ({ id: s.sourceId, since: s.failingSince ?? null }));
  return (
    <main className="min-h-screen ph-no-capture">
      <SiteHeader />
      {data ? (
        <AdminPanel
          data={data}
          benchmarks={benchmarks}
          site={{
            benchmarks: benchmarks.length,
            models: snapshot?.models.filter((m) => m.kind === "llm").length ?? 0,
            generatedAt: snapshot?.generatedAt ?? null,
            failing,
          }}
        />
      ) : (
        <p className="max-w-[1100px] mx-auto px-4 sm:px-8 py-16 text-ink-2">
          Couldn&rsquo;t load. The backend did not answer.
        </p>
      )}
    </main>
  );
}
