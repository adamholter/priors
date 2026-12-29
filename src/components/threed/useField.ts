"use client";
/** `/3d`'s data: the ranking picked, the three measures, all efforts, and the address that keeps them. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { onCurrentAA } from "@/data/aa-index";
import type { IndexConfig } from "@/engine";
import { effectiveBasis } from "@/data/subscription";
import { hasSubscriptionPrices } from "@/data/task-metrics";
import { mergeImports } from "@/lib/import-merge";
import { PICKER_PRESETS, threeDUrl } from "@/lib/compare-ref";
import { formulaInputs } from "@/lib/metrics";
import { buildField, measureOf, metaFor, type Field, type Tri } from "@/lib/three-d";
import { useCoreSnapshot } from "../use-core-snapshot";
import { markColor, useChartPalette } from "../chart/echarts";
import {
  choiceFromIndex,
  choiceFromPage,
  choiceFromPreset,
  rankSide,
  type Choice,
  type Published,
} from "../compare/choice";
import { loadPage } from "../compare/load-page";
import type { Sources } from "../compare/SidePicker";
import { useMyRankings } from "../my-rankings";

export interface ThreeProps {
  initial?: Choice;
  wantMine: boolean;
  axes?: string;
  efforts?: boolean;
  radar?: boolean;
  centerBest?: boolean;
  published: Published[];
}
export interface Option {
  name: string;
  label: string;
}

const MIN_ROWS = 8;
/** Cost across, score up, time back, which reads like the site's own score and cost charts. */
const DEFAULT_AXES: Tri<string> = ["cost", "score", "time"];

export function useField({
  initial,
  wantMine,
  axes: fromLink,
  efforts,
  radar: radarLink,
  centerBest: centerLink,
  published,
}: ThreeProps) {
  const { snapshot, error, retry } = useCoreSnapshot();
  const { probe, handle, page, builder, builderReady } = useMyRankings();
  const [picked, setPicked] = useState(initial);
  const mineReady = wantMine && handle !== undefined && builderReady && (!handle || page !== undefined);
  const mine = useMemo(() => {
    const today = (i: IndexConfig) => (snapshot ? onCurrentAA(snapshot, i) : i);
    return page
      ? choiceFromPage({ ...page, indices: page.indices.map(today) }, undefined, true)
      : builder[0]
        ? choiceFromIndex(today(builder[0]), { title: "You", short: "you", mine: true })
        : undefined;
  }, [page, builder, snapshot]);
  // Everything drawn hangs off this object: a new one ranks again and rebuilds the scene, and this runs on every camera frame.
  const fallback = useMemo(() => (snapshot ? choiceFromPreset(snapshot, "aa") : undefined), [snapshot]);
  const choice = picked ?? (mineReady ? (mine ?? fallback) : undefined);
  const sources = useMemo<Sources>(
    () => ({
      page: page ?? undefined,
      builder,
      published,
      loadPage,
      presets: snapshot
        ? PICKER_PRESETS.map((id) => choiceFromPreset(snapshot, id)).filter((c): c is Choice => !!c)
        : [],
    }),
    [page, builder, published, snapshot],
  );

  const [wanted, setWanted] = useState<Tri<string>>(() => {
    const p = fromLink?.split(".") ?? [];
    return p.length === 3 ? [p[0], p[1], p[2]] : DEFAULT_AXES;
  });
  const [allEfforts, setAllEfforts] = useState(!!efforts);
  // The radar view, kept in the address (`v=radar`) like the axes and efforts. `centerBest` is @EthanBuckle10's way round, best at the
  // center (`v=ethan`), reached by typing Ethan in the console.
  const [radar, setRadar] = useState(!!radarLink);
  const [centerBest, setCenterBest] = useState(!!centerLink);

  const side = useMemo(() => (snapshot && choice ? rankSide(snapshot, choice) : undefined), [snapshot, choice]);
  const snap = useMemo(
    () => (snapshot && choice?.imports?.length ? mergeImports(snapshot, choice.imports).snapshot : snapshot),
    [snapshot, choice],
  );
  const inputs = useMemo(
    () => (snap && side ? formulaInputs(snap, side.result.ranked, side.result.timeSource) : undefined),
    [snap, side],
  );
  const subscription =
    !!snapshot && effectiveBasis(side?.result.config.costBasis, hasSubscriptionPrices(snapshot)) === "subscription";
  const options = useMemo<Option[]>(() => {
    if (!inputs || !side) return [];
    const { variables, of } = inputs.get();
    return variables
      .filter((v) => metaFor(v.name) && side.result.ranked.filter((r) => of(r)[v.name] != null).length >= MIN_ROWS)
      .map((v) => ({
        name: v.name,
        label: v.name === "cost" && subscription ? "Subscription cost per task ($)" : v.label,
      }));
  }, [inputs, side, subscription]);
  // Axes the data cannot fill fall back to the first measures it can, so the page always opens on something.
  const axes = useMemo(() => {
    const names = options.map((o) => o.name),
      want = wanted.map((a, i) => (names.includes(a) && wanted.indexOf(a) === i ? a : undefined));
    const spare = ["score", "cost", "time", "speed", "tokens", "latency", "age"].filter(
      (n) => names.includes(n) && !want.includes(n),
    );
    return want.map((a) => a ?? spare.shift() ?? names[0]) as Tri<string>;
  }, [options, wanted]);

  const pal = useChartPalette();
  const field = useMemo(() => {
    if (!inputs || !side || options.length < 3) return undefined;
    const labs = new Map((snap?.labs ?? []).map((l) => [l.id, l]));
    const measures = axes.map((a) => measureOf(a, options.find((o) => o.name === a)?.label ?? a)) as Field["measures"];
    const built = buildField(
      side.result.ranked,
      inputs,
      measures,
      allEfforts,
      (id) => markColor(labs.get(id)?.color, pal, id),
      (id) => labs.get(id)?.name ?? id,
    );
    return built.points.length >= 3 ? built : undefined;
  }, [inputs, side, options, axes, allEfforts, pal, snap]);

  // Until the measures are known the address stays as it was opened.
  const address = useMemo(() => {
    if (!choice || options.length < 3) return undefined;
    const url = new URL(threeDUrl(choice.ref), "https://mypriors.com");
    if (axes.join(".") !== DEFAULT_AXES.join(".")) url.searchParams.set("ax", axes.join("."));
    if (allEfforts) url.searchParams.set("e", "all");
    if (radar) url.searchParams.set("v", centerBest ? "ethan" : "radar");
    return url.pathname + url.search.replace(/%40/g, "@").replace(/%7E/gi, "~");
  }, [choice, axes, allEfforts, radar, centerBest, options.length]);
  useEffect(() => {
    // Write only a changed address, compared as the browser spells it: Safari throws after 100 replaceState calls in 10 seconds,
    // and an error thrown here would take the whole page down. Keeping the address is never worth that, so a refusal is dropped.
    if (!address) return;
    const next = new URL(address, location.href);
    if (next.pathname + next.search === location.pathname + location.search) return;
    try {
      history.replaceState(null, "", next);
    } catch {
      /* Safari's rate limit; the next change writes it */
    }
  }, [address]);

  const setAxis = useCallback(
    (i: number, name: string) => {
      const next = [...axes] as Tri<string>,
        j = next.indexOf(name);
      if (j >= 0) next[j] = next[i];
      next[i] = name;
      setWanted(next);
    },
    [axes],
  );
  return {
    probe,
    loading: !snapshot || (wantMine && !picked && !mineReady),
    error,
    retry,
    choice,
    pick: setPicked,
    sources,
    options,
    axes,
    setAxis,
    allEfforts,
    setAllEfforts,
    radar,
    setRadar,
    centerBest,
    setCenterBest,
    field,
  };
}
