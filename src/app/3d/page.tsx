import type { Metadata } from "next";
import { ThreeDApp } from "@/components/threed/ThreeDApp";
import { loadPublished, one, sidesFromQuery } from "@/components/compare/server";
import { fieldStart } from "@/components/threed/start";
import { loadSnapshot } from "@/data/load";
import { MINE_PARAM } from "@/lib/known-visitor";
import { pageCard, pageMeta } from "@/lib/site-meta";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMeta({ title: "3D AI model frontier and radar view", description: "Explore AI model rankings in 3D, budget map, or radar view on Priors. Balance benchmark score, subscription cost per task, and speed.", path: "/3d", image: pageCard("3d", "3D view of AI model rankings on Priors") });

export default async function Page({ searchParams }: PageProps<"/3d">) {
  const sp = await searchParams;
  const [{ a, wantMine }, published] = await Promise.all([sidesFromQuery({ a: one(sp.a) }), loadPublished()]);
  // A visitor who may have a ranking of their own waits for it rather than watch the default surface give way to it.
  const snapshot = !sp.a && !sp.ax && !sp.e && !sp[MINE_PARAM] ? await loadSnapshot() : null;
  return <ThreeDApp initial={a} wantMine={wantMine} axes={one(sp.ax)} efforts={one(sp.e) === "all"} radar={one(sp.v) === "radar" || one(sp.v) === "ethan"} centerBest={one(sp.v) === "ethan"} published={published} start={snapshot ? fieldStart(snapshot) : undefined} />;
}
