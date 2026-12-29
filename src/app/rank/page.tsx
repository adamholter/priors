import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../convex/_generated/api";
import { mergeImports } from "@/lib/import";
import type { Profile } from "@/components/page/IndexPage";
import { encodeIndex, encodeIndices, prettyQuery } from "@/lib/url";
import { cookies } from "next/headers";
import { loadMixLibrary, loadSnapshot } from "@/data/load";
import { rankingEvidence } from "@/onboarding/evidence";
import { Onboarding } from "@/onboarding/Onboarding";
import { PageTransition } from "@/components/PageTransition";
import { defined, onboardingSnapshot } from "@/data/client-snapshot";
import { defaultScoreMix, defaultLineup, PRIORS_MIX_COOKIE, savedMix } from "@/onboarding/defaults";
import { defaultQuality } from "@/onboarding/quality";
import { defaultConfig } from "@/engine";
import { pageCard, pageMeta, RANK_DESCRIPTION } from "@/lib/site-meta";
import { modelDirectory } from "@/lib/model-directory";
import { idsByScore } from "@/lib/model-list";
export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  title: "Rank AI models: build your own index",
  description: RANK_DESCRIPTION,
  path: "/rank",
  image: pageCard("rank", "Rank AI models head to head on Priors"),
});

/** The ranking onboarding: how a visitor makes their own index. `/` is the data. */
export default async function Rank() {
  let snapshot = await loadSnapshot();
  if (!snapshot) return <main className="p-10">No benchmark snapshot available.</main>;
  let mix = savedMix((await cookies()).get(PRIORS_MIX_COOKIE)?.value, snapshot);
  // A returning account may have no saved browser cookie on this device.
  if (
    !mix &&
    process.env.NEXT_PUBLIC_CONVEX_URL &&
    process.env.CLERK_SECRET_KEY &&
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  ) {
    try {
      const { userId, getToken } = await auth();
      const token = userId ? await getToken({ template: "convex" }) : null;
      if (token) {
        const client = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL);
        client.setAuth(token);
        const profile = (await client.query(api.profiles.mine, {})) as Profile | null;
        if (profile?.indices[0]) {
          snapshot = mergeImports(snapshot, profile.imports ?? []).snapshot;
          mix = savedMix(encodeURIComponent(encodeIndex(profile.indices[0])), snapshot);
        }
      }
    } catch {
      /* Cookie or AA default remains available when account lookup fails. */
    }
  }
  const lineup = defaultLineup(snapshot, 16, mix ?? undefined);
  // Indexes are not tests the search can weigh, so they carry no recommendation here.
  const quality = defaultQuality(snapshot),
    indexes = new Set(snapshot.benchmarks.filter((b) => b.category === "composite").map((b) => b.id));
  const library = await loadMixLibrary(snapshot.date);
  const evidence = rankingEvidence(snapshot, library, lineup);
  const variantModels = new Map(snapshot.variants.map((v) => [v.id, v.modelId]));
  // Skipping the ranking opens the default score view.
  const skipHref = `/builder?${prettyQuery(encodeIndices([defaultScoreMix(snapshot)]))}`;
  // Best first, as /models lists them: the order "Choose models" offers them in.
  const observedModelIds = idsByScore(
    [...new Set(snapshot.observations.map((o) => variantModels.get(o.variantId)).filter((id): id is string => !!id))],
    modelDirectory(snapshot).items,
  );
  const introWeights = Object.entries(defaultConfig(snapshot).weights)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const introTotal = introWeights.reduce((sum, [, v]) => sum + v, 0);
  const introMix = introWeights.map(([id, v]) => {
    const b = snapshot.benchmarks.find((x) => x.id === id);
    return { name: b?.shortName ?? b?.name ?? id, share: v / introTotal };
  });
  // The lineup dialog offers observed models; the saved order it restores is checked against the same list.
  return (
    <PageTransition>
      <Onboarding
        introMix={introMix}
        snapshot={onboardingSnapshot(snapshot, [...observedModelIds, ...lineup])}
        lineup={lineup}
        quality={quality.map(
          ({ id, score, recency, saturation, objectivity, preferred, releaseDate, dateConfidence, sourceUrl }) =>
            defined({
              id,
              score,
              recency: Math.round(recency * 10) / 10,
              saturation: Math.round(saturation * 10) / 10,
              objectivity: Math.round(objectivity * 10) / 10,
              ...(preferred && !indexes.has(id) ? { preferred: true as const } : {}),
              releaseDate,
              ...(dateConfidence === "unknown" ? { dateUnknown: true as const } : {}),
              sourceUrl,
            }),
        )}
        observedModelIds={observedModelIds}
        hasSavedMix={!!mix}
        seeds={lineup}
        evidence={evidence}
        skipHref={skipHref}
      />
    </PageTransition>
  );
}
