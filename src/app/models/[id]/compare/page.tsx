import { notFound, redirect } from "next/navigation";
import { modelAlias } from "@/lib/model-slug";
import type { Metadata } from "next";
import { ModelCompare } from "@/components/model/ModelCompare";
import { loadSnapshot } from "@/data/load";
import type { Snapshot } from "@/data/types";
import { defaultConfig } from "@/engine";
import { compareView, defaultPreset, presetConfig } from "@/lib/model-view";
import { pageCard, pageMeta } from "@/lib/site-meta";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

function pair(snapshot: Snapshot, id: string, asked: unknown) {
  const mix = presetConfig(snapshot, defaultPreset(snapshot, id)),
    known = (m: unknown): m is string => typeof m === "string" && m !== id && snapshot.models.some((x) => x.id === m);
  return { mix, other: known(asked) ? asked : undefined };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ id }, { with: asked }, snapshot] = await Promise.all([params, searchParams, loadSnapshot()]);
  const a = snapshot?.models.find((m) => m.id === id);
  if (!snapshot || !a) return { title: "Page not found" };
  const { other } = pair(snapshot, id, asked),
    b = snapshot.models.find((m) => m.id === other);
  return pageMeta({
    title: b ? `${a.name} vs ${b.name}` : `Compare ${a.name}`,
    description: b
      ? `Compare ${a.name} vs ${b.name} on Priors: benchmark scores, category strengths, subscription cost per task, and speed.`
      : `Compare ${a.name} head to head with another AI model on Priors across benchmarks, cost per task, and speed.`,
    path: `/models/${encodeURIComponent(id)}/compare${b ? `?with=${encodeURIComponent(b.id)}` : ""}`,
    ...(b
      ? {
          image: pageCard(
            "model-compare",
            `${a.name} and ${b.name} side by side on Priors`,
            `?a=${encodeURIComponent(a.id)}&b=${encodeURIComponent(b.id)}`,
          ),
        }
      : {}),
  });
}

export default async function Page({ params, searchParams }: Props) {
  const [{ id }, { with: asked }, snapshot] = await Promise.all([params, searchParams, loadSnapshot()]);
  // An error is never stored. A 404 would be, and the CDN would keep it.
  if (!snapshot) throw new Error("No model data");
  if (!snapshot.models.some((m) => m.id === id)) {
    const alias = modelAlias(snapshot.models, id);
    if (!alias) notFound();
    redirect(
      `/models/${encodeURIComponent(alias)}/compare${typeof asked === "string" ? `?with=${encodeURIComponent(asked)}` : ""}` as "/",
    );
  }
  const { mix, other } = pair(snapshot, id, asked);
  return (
    <ModelCompare key={`${id}|${other ?? ""}`} view={compareView(snapshot, id, other, mix, defaultConfig(snapshot))} />
  );
}
