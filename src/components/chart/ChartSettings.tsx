"use client";
import {
  startTransition,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { IconAdjustmentsHorizontal, IconStar, IconStarFilled, IconX } from "@tabler/icons-react";
import { COST_BASES, type CostBasis } from "@/data/subscription";
import { SPEED_TIERS } from "@/data/speed-tiers";
import type { TaskMetricSource } from "@/data/task-metrics";
import { useDragSelect } from "@/lib/useDragSelect";
import { useLightDismiss } from "@/lib/useLightDismiss";
import { useMedia } from "../builder-size";
import {
  PinButton,
  SettingsColumn,
  columnOpen,
  pinSettings,
  pinTab,
  unpinSettings,
  usePinned,
  pinnedTab,
} from "./settings-pin";
import { EFFORT_CHOICES } from "@/engine";
import { isHighlighted, toggleModel, useHighlight } from "./highlight";
import { readChart } from "./chart-reading";
import type { ScatterView } from "./scatter-option";
import { labelScale } from "./label-size";
import { chartLinkUrl } from "@/lib/highlight-link";
import { FormulaEditor, type FormulaSettings } from "./formula-chart";
import { PlanReadingSwitch, PlanSection, PlanTiers, type PlanOptions } from "./PlanPicker";
import { ChartComposer, type ChartChanges } from "./ChartComposer";
import { setPlanAdjustments, usePlanAdjustments } from "@/lib/subscription-plans-pref";
import { useChartPalette } from "./palette-context";
import { setChartGridPref, useChartGrid } from "@/lib/chart-grid-pref";
import { track } from "@/lib/analytics";
import styles from "./ChartSettings.module.css";
import { keptNames, useChartNames } from "./chart-names";
import { nameDensity, nameShare } from "./scatter-option";

const EFFORT_LABELS: Record<string, string> = {
  none: "none",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "xhigh",
  max: "max",
  persistent: "persistent",
};

const nameCount = (n: number) => (n === 0 ? "No names" : n === 1 ? "1 name" : `${n} names`);

/** "Model names": all the names that fit at the right end (the default); sliding left keeps fewer, best score first. Until
 * the chart has counted the names that fit (or on a time axis, which does not), a share of the models. */
function NamesSlider({
  id,
  label,
  fit,
  view,
  onView,
}: {
  id: string;
  label: string;
  fit?: number;
  view: ScatterView;
  onView: (v: ScatterView) => void;
}) {
  const share = nameShare(view.density),
    counted = fit != null && fit > 0;
  const value = counted ? (share >= 1 ? fit : keptNames(share, fit)) : Math.round(share * 100);
  const readout = share >= 1 ? "All that fit" : counted ? nameCount(value) : share === 0 ? "No names" : `${value}%`;
  return (
    <div className={styles.labels}>
      <div>
        <label htmlFor={id}>Model names</label>
        <span>{readout}</span>
      </div>
      <input
        aria-label={`${label} model names`}
        id={id}
        type="range"
        min={0}
        max={counted ? fit : 100}
        step={counted ? 1 : 5}
        value={value}
        onChange={(e) => {
          const v = +e.target.value;
          onView({ ...view, density: nameDensity(counted ? v / fit : v / 100) });
        }}
      />
    </div>
  );
}

type Pricing = {
  /** Subscription pricing: price models free today at nothing, or on their paid plans. Shown in the plans section. */
  freeTiers?: {
    value: "generous" | "limited" | "off";
    onChange: (value: "generous" | "limited" | "off") => void;
    generous: number;
    limited: number;
  };
  /** Two readings of a model's plan rate (Fable 5.2), from `planReadingSettings`. */
  planReading?: {
    models: { name: string }[];
    options: { id: string; name: string; note: string }[];
    value: string;
    onChange: (id: string) => void;
  };
  /** Cost charts: price tasks at API list prices or at each lab's subscription plan. */
  costBasis?: { value: CostBasis; onChange: (basis: CostBasis) => void };
  /** Subscription pricing: count limit resets (what each lab gave its subscribers in the last 30 days). Shown in the plans section. */
  planResets?: {
    value: boolean;
    onChange: (on: boolean) => void;
    note?: string;
    rows?: { lab: string; text: string }[];
    fable?: { value: number; onChange: (n: number) => void };
  };
  /** Subscription pricing: the plan each lab's models are priced at (`planPicker`). Unpicked labs use each model's default plan (its best common plan, `src/data/plan-defaults.ts`), which `median` names. Listed on every cost chart, under API pricing too, where it says how to turn it on. */
  subscriptionPlans: PlanOptions;
};

export function ChartSettings({
  pricing,
  speedTiers,
  label,
  mode,
  onChange,
  efforts,
  releasedAfter,
  onChangeReleased,
  models = [],
  excluded,
  onToggleModel,
  onShowAllModels,
  onHideAllModels,
  onShowOnly,
  view,
  onView,
  dataSource: source,
  defaultScale,
  anchor,
  formula,
  minUsers,
  taskColumns,
  indexNotes,
}: {
  /** The index behind the scores in words, with the efforts it leaves out and why (`mix-efforts.ts`). Read only when someone asks the chart agent. */
  indexNotes?: () => string;
  /** The leaderboard: whether its rows also show cost per task and time per task. */
  taskColumns?: { value: boolean; onChange: (on: boolean) => void };
  /** Data tab: a custom formula for this chart's metric. Omitted where a chart has no formula support. */
  formula?: FormulaSettings;
  /** Collect pricing data only for an open cost menu. */
  pricing?: () => Pricing;
  /** Cost, time and speed charts: which speed tiers to draw, and one line per tier on what it costs and how it is billed. */
  speedTiers?: {
    value: string[];
    onChange: (tiers: string[] | undefined) => void;
    rows: { tier: string; name: string; text: string }[];
  };
  anchor?: string;
  /** Default metric scale, when the chart supports switching to linear. */
  defaultScale?: "log" | "linear";
  /** Real-use data (T3 Code): hide points resting on fewer users. `floor` is the least the data publishes. */
  minUsers?: { value?: number; floor: number; onChange: (value: number | undefined) => void };
  dataSource?: {
    value: TaskMetricSource;
    options: () => { id: TaskMetricSource; name: string; modelCount: number }[];
    onChange: (source: TaskMetricSource) => void;
  };
  label: string;
  mode: "all" | "best";
  onChange: (mode: "all" | "best") => void;
  /** Cost, time and speed charts: pick which reasoning efforts show, one by one, instead of the all/best dropdown. */
  efforts?: {
    value: string[];
    onChange: (efforts: string[]) => void;
    /** Also show the best-or-all dropdown (the ranking list, which has both). */ withMode?: boolean;
  };
  /** Model-age filter: ISO date cutoff; "" means all time. */
  releasedAfter?: string;
  onChangeReleased?: (value: string) => void;
  /** Model picker: ranked-order list + the index's excluded set. */
  models?: {
    id: string;
    name: string;
    color?: string;
    /** weights are downloadable; undefined when unknown */ open?: boolean;
    /** Lab name: gives the picker a checkbox per lab. */ lab?: string;
  }[];
  excluded?: Set<string>;
  onToggleModel?: (id: string) => void;
  onShowAllModels?: () => void;
  onHideAllModels?: () => void;
  /** Show only these models (the open-weights and closed-weights shortcuts). */
  onShowOnly?: (ids: string[]) => void;
  /** Scatter display: label density, frontier line, reasoning-effort lines. */
  view?: ScatterView;
  onView?: (view: ScatterView, persist?: boolean) => void;
}) {
  const id = useId(),
    root = useRef<HTMLDetailsElement>(null),
    trigger = useRef<HTMLElement>(null);
  const [popped, setOpen] = useState(false),
    [tab, setTab] = useState<"models" | "data" | "display">(
      () => pinnedTab(anchor ? "chart" : "ranking") ?? (models.length && onToggleModel ? "models" : "data"),
    ),
    [query, setQuery] = useState(""),
    [formulaOpen, setFormulaOpen] = useState(false);
  // Pinned, the same panel stands in a column on the right (`settings-pin.tsx`) instead of hanging from its button. Narrower windows have no room for one.
  const roomy = useMedia("(min-width: 1024px)"),
    pinnedIn = usePinned(anchor ? "chart" : "ranking", id, root),
    column = roomy ? pinnedIn : null,
    open = popped || !!column;
  const [inDialog, setInDialog] = useState(false);
  useEffect(() => {
    if (column) pinTab(tab);
  }, [column, tab]);
  const pal = useChartPalette(),
    gridOn = useChartGrid(pal),
    namesFit = useChartNames(anchor);
  const adjustments = usePlanAdjustments();
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    if (open) {
      setFullscreen(!!root.current?.closest(".chart-expanded"));
      setInDialog(!!root.current?.closest("dialog"));
    }
  }, [open]);
  const [placement, setPlacement] = useState({ height: 620, above: false });
  const position = useCallback((button: HTMLElement | null) => {
    const rect = button?.getBoundingClientRect();
    if (!rect) return;
    const below = innerHeight - rect.bottom - 16,
      above = rect.top - 16;
    const flip = innerWidth >= 640 && below < 240 && above > below;
    const height = Math.max(120, flip ? above : below);
    setPlacement((old) => (old.height === height && old.above === flip ? old : { height, above: flip }));
  }, []);
  useEffect(() => {
    if (!open) return;
    const reposition = () => position(trigger.current);
    addEventListener("resize", reposition);
    addEventListener("scroll", reposition, true);
    return () => {
      removeEventListener("resize", reposition);
      removeEventListener("scroll", reposition, true);
    };
  }, [open, position]);
  const hl = useHighlight();
  const dismiss = useCallback((reason: "outside" | "escape") => {
    setOpen(false);
    if (reason === "escape") trigger.current?.focus();
  }, []);
  useLightDismiss(root, dismiss);
  const releaseDate = (months: number) => {
    const d = new Date();
    d.setMonth(d.getMonth() - months);
    return d.toISOString().slice(0, 10);
  };
  const releaseValue =
    releasedAfter === ""
      ? "all"
      : releasedAfter === undefined
        ? "6"
        : ([6, 12, 24]
            .find((m) => Math.abs(Date.parse(releasedAfter) - Date.parse(releaseDate(m))) < 45 * 86400000)
            ?.toString() ?? "custom");
  // Rows keep the order they had when the menu opened, so a model you untick stays under your cursor instead of jumping to the bottom.
  // Opening puts the models on the chart first, so none hides below a run of unticked ones.
  const order = () =>
    [...models.filter((m) => !excluded?.has(m.id)), ...models.filter((m) => excluded?.has(m.id))].map((m) => m.id);
  const [openOrder, setOpenOrder] = useState<string[]>(order);
  const place = useMemo(() => new Map(openOrder.map((id, i) => [id, i])), [openOrder]);
  const filtered = useMemo(
    () =>
      !open || tab !== "models"
        ? []
        : models
            .filter((m) => `${m.name} ${m.lab ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()))
            .sort((a, b) => (place.get(a.id) ?? 1e9) - (place.get(b.id) ?? 1e9))
            .sort(
              (a, b) => Number(!!hl && isHighlighted(hl.items, b.id)) - Number(!!hl && isHighlighted(hl.items, a.id)),
            ),
    [open, tab, models, query, hl, place],
  );
  const hasModels = !!onToggleModel && models.length > 0;
  // Ticking a box redraws every chart: the box answers now and the charts follow when they are ready.
  const [ticked, tick] = useOptimistic(excluded, (now, { ids, show }: { ids: string[]; show: boolean }) => {
    const next = new Set(now);
    for (const id of ids)
      if (show) next.delete(id);
      else next.add(id);
    return next;
  });
  const toggleTick = (id: string) =>
    startTransition(() => {
      tick({ ids: [id], show: !!ticked?.has(id) });
      onToggleModel?.(id);
    });
  const labRows = useMemo(() => {
    const by = new Map<string, { lab: string; color?: string; ids: string[] }>();
    for (const m of models)
      if (m.lab) {
        const row = by.get(m.lab) ?? by.set(m.lab, { lab: m.lab, color: m.color, ids: [] }).get(m.lab)!;
        row.ids.push(m.id);
      }
    return [...by.values()];
  }, [models]);
  const setModels = (ids: string[], on: boolean) => {
    const shown = new Set(models.map((m) => m.id).filter((id) => !ticked?.has(id)));
    for (const id of ids)
      if (on) shown.add(id);
      else shown.delete(id);
    startTransition(() => {
      tick({ ids, show: on });
      onShowOnly?.([...shown]);
    });
  };
  /** A setting someone chose by hand (never per keystroke or slider step). */
  const note = (setting: string, value: unknown) => track("chart_setting_changed", { chart: label, setting, value });
  const drag = useDragSelect(
    (id) => !ticked?.has(id),
    (ids, on) => {
      if (onShowOnly) setModels(ids, on);
      else
        startTransition(() => {
          tick({ ids, show: on });
          for (const id of ids) onToggleModel?.(id);
        });
      note("models", "drag");
    },
  );
  const labOn = (ids: string[]) => ids.filter(drag.on).length;
  const dragLabs = useDragSelect(
    (lab) => {
      const ids = labRows.find((r) => r.lab === lab)!.ids;
      return labOn(ids) === ids.length;
    },
    (labs, on) => {
      setModels(
        labRows.filter((r) => labs.includes(r.lab)).flatMap((r) => r.ids),
        on,
      );
      note("models", "drag");
    },
  );
  /** Moves the column here, from another chart too: a second panel beside it would only cover the plot. */
  const takePin = (el: Element) => {
    setOpen(false);
    pinSettings(anchor ? "chart" : "ranking", id, tab, el);
  };
  const picker = (menu?: ReactNode) => (
    <details ref={root} open={popped} className={styles.picker} name="chart-settings">
      <summary
        ref={trigger}
        aria-label={`${label} settings`}
        title={`${label} settings`}
        data-pinned={!!column || undefined}
        onClick={(e) => {
          e.preventDefault();
          if (!roomy && !popped && !e.currentTarget.closest("dialog")) unpinSettings();
          if (column) {
            unpinSettings();
            return;
          }
          if (!open) {
            position(e.currentTarget);
            setTab(hasModels ? "models" : "data");
            setOpenOrder(order());
          }
          if (roomy && columnOpen() && !e.currentTarget.closest("dialog")) takePin(e.currentTarget);
          else setOpen(!popped);
        }}
      >
        <IconAdjustmentsHorizontal size={16} stroke={1.5} aria-hidden="true" />
      </summary>
      {menu}
    </details>
  );
  // Every tab can submit a composer request. Resolve its inputs together
  // on first use and reuse them on later opens until the chart changes.
  const readData = useMemo(() => {
    const build = () => ({ ...pricing?.(), dataSource: source && { ...source, options: source.options() } });
    let cached: ReturnType<typeof build> | undefined;
    return () => (cached ??= build());
  }, [pricing, source]);
  // The composer's changes, one a render: a page builds its next settings from the ones it last drew, so a second change in the same
  // render would undo the first. The models come last, because the data page sets them in a transition.
  const [changes, setChanges] = useState<ChartChanges[]>([]);
  const applyAgent = ({ settings, plans, highlight, models: picks, dataOverrides, ...look }: ChartChanges) => {
    const back =
      highlight?.mode === "set" || highlight?.mode === "add"
        ? (highlight.models ?? []).map((it) => it.split("@")[0])
        : [];
    setChanges((queue) => [
      ...queue,
      look,
      ...Object.entries(settings ?? {}).map(([key, value]) => ({ settings: { [key]: value } })),
      ...(plans ?? []).map((p) => ({ plans: [p] })),
      { dataOverrides },
      { highlight },
      // A highlighted model that is hidden comes back, as starring it in the Models list does.
      { models: { ...picks, show: [...(picks?.show ?? []), ...back] } },
    ]);
  };
  const applyChange = (c: ChartChanges) => {
    const { dataSource, freeTiers, planReading, costBasis, planResets, subscriptionPlans } = readData();
    if (c.view && view && onView) {
      const clamp = (v: number | undefined, lo: number, hi: number) =>
        v == null ? undefined : Math.min(hi, Math.max(lo, v));
      const { formula: f, ...rest } = c.view,
        next = { ...view, ...rest };
      // A formula applies only when this chart offers one and it checks out; "" clears it.
      const formulaOk = f !== undefined && formula && (f.trim() === "" || !("error" in formula.check(f.trim())));
      onView({
        ...next,
        ...(formulaOk ? { formula: f!.trim() } : {}),
        labelScale: clamp(next.labelScale, 0.75, 3),
        dotScale: clamp(next.dotScale, 0.5, 3),
        lineScale: clamp(next.lineScale, 0.5, 3),
        density: next.density == null ? view.density : nameDensity(next.density),
        ...(c.view.frontier !== undefined ? { frontierChosen: true } : {}),
        ...(c.view.kind ? { kindChosen: true } : {}),
      });
    }
    if (c.grid !== undefined && c.grid !== gridOn) setChartGridPref(c.grid, pal);
    const st = c.settings ?? {};
    if (st.costBasis && costBasis) costBasis.onChange(st.costBasis);
    if (st.efforts && efforts) efforts.onChange(EFFORT_CHOICES.filter((e) => st.efforts!.includes(e)));
    if (st.mode) onChange(st.mode);
    if (st.releasedAfter !== undefined && onChangeReleased) onChangeReleased(st.releasedAfter);
    if (st.dataSource && dataSource?.options.some((o) => o.id === st.dataSource))
      dataSource.onChange(st.dataSource as TaskMetricSource);
    if (st.freeTiers && freeTiers) freeTiers.onChange(st.freeTiers);
    if (st.planResets !== undefined && planResets) planResets.onChange(st.planResets);
    if (st.planReading && planReading?.options.some((o) => o.id === st.planReading))
      planReading.onChange(st.planReading);
    if (st.minUsers !== undefined && minUsers)
      minUsers.onChange(st.minUsers == null || st.minUsers <= minUsers.floor ? undefined : Math.round(st.minUsers));
    if (st.speedTiers !== undefined && speedTiers) {
      const ok = (st.speedTiers ?? []).filter((t) => t === "standard" || speedTiers.rows.some((r) => r.tier === t));
      speedTiers.onChange(!ok.length || (ok.length === 1 && ok[0] === "standard") ? undefined : ok);
    }
    for (const p of c.plans ?? []) subscriptionPlans?.onChange(p.lab, p.plan ?? undefined);
    if (c.dataOverrides?.length) setPlanAdjustments([...adjustments, ...c.dataOverrides]);
    if (c.models) {
      const { showOnly, hide = [], show = [] } = c.models,
        on = new Set(showOnly?.length ? showOnly : models.map((m) => m.id).filter((m) => !excluded?.has(m)));
      for (const m of hide) on.delete(m);
      for (const m of show) on.add(m);
      const changed = models.filter((m) => on.has(m.id) === !!excluded?.has(m.id));
      if (changed.length) {
        if (onShowOnly) onShowOnly(models.map((m) => m.id).filter((m) => on.has(m)));
        else for (const m of changed) onToggleModel?.(m.id);
      }
    }
    if (c.highlight && hl) {
      const items = (c.highlight.models ?? []).filter(Boolean),
        has = (it: string) => hl.items.includes(it);
      const next =
        c.highlight.mode === "clear"
          ? []
          : c.highlight.mode === "set"
            ? items
            : c.highlight.mode === "add"
              ? [...hl.items, ...items.filter((it) => !has(it))]
              : hl.items.filter((it) => !items.includes(it) && !items.includes(it.split("@")[0]));
      hl.set(next);
    }
  };
  useEffect(() => {
    if (!changes.length) return;
    applyChange(changes[0]);
    setChanges((queue) => queue.slice(1)); // eslint-disable-line react-hooks/set-state-in-effect -- the next change needs the render this one causes
  }, [changes]); // eslint-disable-line react-hooks/exhaustive-deps -- each change runs once, with the handlers of the render it lands in
  if (!open) return picker();
  const { dataSource, freeTiers, planReading, costBasis, planResets, subscriptionPlans } = readData();
  // The bulk buttons tick every box at once, then the charts follow: called directly they froze the menu while every chart redrew (Dec 2026: over 1,100 rageclicks on None and the boxes).
  const bulk = (preset: "all" | "none" | "open" | "closed" | "only", show: string[], apply: () => void) => {
    const on = new Set(show),
      ids = models.map((m) => m.id);
    startTransition(() => {
      tick({ ids: ids.filter((id) => on.has(id)), show: true });
      tick({ ids: ids.filter((id) => !on.has(id)), show: false });
      apply();
    });
    note("models", preset);
  };
  const ofWeights = (open: boolean) => models.filter((m) => m.open === open).map((m) => m.id);
  const modelPanel = tab === "models" && hasModels && (
    <>
      <div className={styles.modelCount}>
        <span>
          {models.filter((m) => drag.on(m.id)).length} of {models.length} selected
        </span>
        {onShowAllModels && (
          <button
            type="button"
            onClick={() =>
              bulk(
                "all",
                models.map((m) => m.id),
                onShowAllModels,
              )
            }
          >
            All
          </button>
        )}
        {onHideAllModels && (
          <button type="button" onClick={() => bulk("none", [], onHideAllModels)}>
            None
          </button>
        )}
        {onShowOnly && models.some((m) => m.open !== undefined) && (
          <>
            <button
              type="button"
              onClick={() => bulk("open", ofWeights(true), () => onShowOnly(ofWeights(true)))}
              title="Show only models whose weights can be downloaded"
            >
              Open
            </button>
            <button
              type="button"
              onClick={() => bulk("closed", ofWeights(false), () => onShowOnly(ofWeights(false)))}
              title="Show only models with closed weights"
            >
              Closed
            </button>
          </>
        )}
      </div>
      {onShowOnly && labRows.length > 1 && (
        <details className={`${styles.sub} ${styles.labs}`}>
          <summary>
            Labs
            <span>
              {labRows.filter(({ ids }) => labOn(ids) > 0).length} of {labRows.length} labs
            </span>
          </summary>
          <div className={styles.labRows} role="group" aria-label="Models by lab" {...dragLabs.list}>
            {labRows.map(({ lab, color, ids }) => {
              const on = labOn(ids),
                row = dragLabs.row(lab),
                dragged = row["data-drag-over"] !== undefined,
                all = dragged ? dragLabs.on(lab) : on === ids.length;
              return (
                <label key={lab} {...row}>
                  <span className={styles.box} data-drag-box>
                    <input
                      type="checkbox"
                      checked={all}
                      ref={(el) => {
                        if (el) el.indeterminate = !dragged && on > 0 && on < ids.length;
                      }}
                      onChange={() => setModels(ids, on !== ids.length)}
                    />
                  </span>
                  {color && <i aria-hidden="true" style={{ background: color }} />}
                  <span>{lab}</span>
                </label>
              );
            })}
          </div>
        </details>
      )}
      <input
        type="search"
        className={styles.search}
        aria-label="Search models"
        placeholder="Search models"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className={styles.modelList} {...drag.list}>
        {filtered.map((m) => {
          const star = !!hl && isHighlighted(hl.items, m.id);
          return (
            <div key={m.id} className={styles.model} {...drag.row(m.id)}>
              <label>
                <span className={styles.box} data-drag-box>
                  <input type="checkbox" checked={drag.on(m.id)} onChange={() => toggleTick(m.id)} />
                </span>
                {m.color && <i aria-hidden="true" style={{ background: m.color }} />}
                <span>{m.name}</span>
              </label>
              {onShowOnly && (
                <button
                  type="button"
                  className={styles.only}
                  aria-label={`Show only ${m.name}`}
                  title={`Show only ${m.name}`}
                  onClick={() => bulk("only", [m.id], () => onShowOnly([m.id]))}
                >
                  Only
                </button>
              )}
              {hl && (
                <button
                  type="button"
                  className={star ? styles.starred : undefined}
                  aria-label={`${star ? "Unstar" : "Star"} ${m.name}`}
                  aria-pressed={star}
                  onClick={() => {
                    hl.set(toggleModel(hl.items, m.id));
                    /* The star first: the data page saves it with the model list it last drew. */ if (
                      !star &&
                      excluded?.has(m.id)
                    )
                      onToggleModel?.(m.id);
                  }}
                >
                  {star ? (
                    <IconStarFilled size={15} aria-hidden="true" />
                  ) : (
                    <IconStar size={15} stroke={1.5} aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          );
        })}
        {!filtered.length && <p>No matching models.</p>}
      </div>
    </>
  );
  const resets = costBasis?.value === "subscription" ? planResets : undefined;
  const plans = costBasis && subscriptionPlans?.labs.length ? subscriptionPlans : undefined;
  const check = (text: string, on: boolean, change: (on: boolean) => void, title?: string) => (
    <label title={title}>
      <span>{text}</span>
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          note(text, e.target.checked);
          change(e.target.checked);
        }}
      />
    </label>
  );
  const scatter = view && onView && view.kind !== "bars" ? { view, onView } : undefined;
  const resetsRow = resets && (
    <div className={styles.checks}>
      {check("Count limit resets", resets.value, resets.onChange, resets.note)}
      {resets.value && resets.rows?.length ? (
        <dl className={styles.resetRows}>
          {resets.rows.map((r) => (
            <div key={r.lab}>
              <dt>{r.lab}</dt>
              <dd>{r.text}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className={styles.resetNote}>Credits plans for the extra usage labs gave subscribers in the last 30 days.</p>
      )}
      {resets.value && resets.fable && (
        <div className={styles.row}>
          <label
            htmlFor={`${id}-fable-resets`}
            title="Claude's Fable 5.2 reset grant: Max and Ultra accounts got 1 under 6 months of paid use, 2 at 6 to 12 months, 3 past a year; Pro and standard Team got 1. Priors assumes 1."
          >
            Fable resets you hold
          </label>
          <select
            id={`${id}-fable-resets`}
            value={resets.fable.value}
            onChange={(e) => resets.fable!.onChange(Number(e.target.value))}
          >
            {[0, 1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n === 1 ? "1 (assumed)" : n}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
  const free = costBasis?.value === "subscription" ? freeTiers : undefined;
  const FREE_CHOICES = [
    { id: "generous", name: "Generous" },
    { id: "limited", name: "Plus rate-limited" },
    { id: "off", name: "None" },
  ] as const;
  const freeRow = free && (
    <div className={styles.checks}>
      <div className={`${styles.row} ${styles.stack}`}>
        <span id={`${id}-free-label`}>Free tiers</span>
        <div className={styles.choice} role="group" aria-labelledby={`${id}-free-label`}>
          {FREE_CHOICES.filter((c) => c.id !== "limited" || free.limited > 0).map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={free.value === c.id}
              onClick={() => {
                if (free.value !== c.id) note("free_tiers", c.id);
                free.onChange(c.id);
              }}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>
      <p className={styles.resetNote}>
        {free.value === "off"
          ? "Free models use their paid plans, or API price with none."
          : free.value === "limited"
            ? `${free.generous + free.limited} models cost nothing here, ${free.limited} of them on rate-limited free tiers (OpenRouter, Gemini API).`
            : `${free.generous} models are free in real volume today and cost nothing here.${free.limited ? ` ${free.limited} more are free only rate-limited, too little to count by default.` : ""}`}
      </p>
    </div>
  );
  const reading = costBasis?.value === "subscription" ? planReading : undefined,
    readingDefault = reading && reading.value === reading.options[0].id;
  const readingRow = reading && <PlanReadingSwitch reading={reading} />;
  const tracked = plans &&
    costBasis && {
      plans: {
        ...plans,
        onChange: (lab: string, plan?: string) => {
          note("plan", `${lab}:${plan ?? "default"}`);
          plans.onChange(lab, plan);
        },
        onReset: () => {
          note("plan", "reset");
          plans.onReset();
        },
        onTier: (tier: number) => {
          note("plan", `tier:${tier}`);
          plans.onTier(tier);
        },
      },
      basis: {
        ...costBasis,
        onChange: (b: CostBasis) => {
          if (b !== costBasis.value) note("pricing", b);
          costBasis.onChange(b);
        },
      },
    };
  const planSection = tracked && (
    <PlanSection
      id={id}
      plans={tracked.plans}
      basis={tracked.basis}
      reading={reading}
      extra={
        [
          resets?.value && "resets on",
          free && free.value === "off" && "no free tiers",
          free && free.value === "limited" && "rate-limited free tiers",
          reading && !readingDefault && reading.options.find((r) => r.id === reading.value)?.name.toLowerCase(),
        ]
          .filter(Boolean)
          .join(", ") || undefined
      }
    >
      {freeRow}
      {resetsRow}
    </PlanSection>
  );
  const formulaSection = formula && view && onView && (
    <details className={styles.sub} open={formulaOpen} onToggle={(e) => setFormulaOpen(e.currentTarget.open)}>
      <summary className="disclosure">
        Custom formula
        <span className={view.formula?.trim() ? styles.formulaOn : undefined}>{view.formula?.trim() || "Off"}</span>
      </summary>
      {formulaOpen && <FormulaEditor id={id} label={label} formula={formula} view={view} onView={onView} />}
    </details>
  );
  const tierOn = speedTiers && speedTiers.value.some((t) => t !== "standard");
  const tierSection = speedTiers && (
    <details className={styles.sub} open={tierOn || undefined}>
      <summary className="disclosure">
        Speed tiers
        <span>
          {SPEED_TIERS.filter((t) => speedTiers.value.includes(t.id))
            .map((t) => t.name)
            .join(", ")}
        </span>
      </summary>
      <div className={styles.effortRow} role="group" aria-label={`${label} speed tiers`}>
        <div>
          {SPEED_TIERS.filter((t) => t.id === "standard" || speedTiers.rows.some((r) => r.tier === t.id)).map((t) => {
            const on = speedTiers.value.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  const next = SPEED_TIERS.map((x) => x.id).filter((x) =>
                    x === t.id ? !on : speedTiers.value.includes(x),
                  );
                  speedTiers.onChange(!next.length || (next.length === 1 && next[0] === "standard") ? undefined : next);
                }}
              >
                {t.name}
              </button>
            );
          })}
        </div>
      </div>
      <dl className={styles.resetRows}>
        {speedTiers.rows.map((r) => (
          <div key={r.tier}>
            <dt>{r.name}</dt>
            <dd>{r.text}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.resetNote}>
        A tier replaces standard where a model has it. Keep Standard on to compare both.
      </p>
    </details>
  );
  const USER_STEPS = [25, 100, 500, 1000];
  const usersSection = minUsers && (
    <details className={styles.sub} open={minUsers.value ? true : undefined}>
      <summary className="disclosure">
        Minimum users
        <span>{minUsers.value ? `${minUsers.value.toLocaleString("en-US")}+` : `Any (${minUsers.floor}+)`}</span>
      </summary>
      <div className={styles.row}>
        <label htmlFor={`${id}-min-users`}>Users behind each point</label>
        <select
          aria-label={`${label} minimum users`}
          id={`${id}-min-users`}
          value={minUsers.value ?? ""}
          onChange={(e) => minUsers.onChange(e.target.value ? +e.target.value : undefined)}
        >
          <option value="">Any ({minUsers.floor}+)</option>
          {USER_STEPS.map((n) => (
            <option key={n} value={n}>
              {n.toLocaleString("en-US")}+
            </option>
          ))}
        </select>
      </div>
      <p className={styles.resetNote}>
        T3 Code times come from real sessions. A model or effort few people use rests on a small sample and can be off
        by a lot.
      </p>
    </details>
  );
  const dataPanel = (
    <>
      {(dataSource || onChangeReleased) && (
        <div className={styles.dataControls}>
          {dataSource && (
            <div className={styles.dataField}>
              <label htmlFor={`${id}-source`}>Data source</label>
              <select
                aria-label={`${label} data source`}
                id={`${id}-source`}
                value={dataSource.value}
                onChange={(e) => dataSource.onChange(e.target.value as TaskMetricSource)}
              >
                {dataSource.options.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.modelCount} models)
                  </option>
                ))}
              </select>
            </div>
          )}
          {onChangeReleased && (
            <div className={styles.dataField}>
              <label htmlFor={`${id}-release`}>Released</label>
              <select
                aria-label={`${label} release window`}
                id={`${id}-release`}
                value={releaseValue}
                onChange={(e) => onChangeReleased?.(e.target.value === "all" ? "" : releaseDate(+e.target.value))}
              >
                <option value="6">Last 6 months</option>
                <option value="12">Last year</option>
                <option value="24">Last 2 years</option>
                <option value="all">All time</option>
                {releaseValue === "custom" && (
                  <option value="custom" disabled>
                    Custom
                  </option>
                )}
              </select>
            </div>
          )}
        </div>
      )}
      {costBasis && (
        <div className={styles.row}>
          <span id={`${id}-basis-label`}>Pricing</span>
          <div className={styles.choice} role="group" aria-labelledby={`${id}-basis-label`}>
            {COST_BASES.map((b) => (
              <button
                key={b.id}
                type="button"
                aria-pressed={costBasis.value === b.id}
                onClick={() => {
                  if (costBasis.value !== b.id) note("pricing", b.id);
                  costBasis.onChange(b.id);
                }}
              >
                {b.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {tracked && costBasis?.value === "subscription" && tracked.plans.tiers.length > 0 && (
        <PlanTiers id={id} plans={tracked.plans} />
      )}
      {efforts && (
        <div className={styles.effortRow}>
          <span id={`${id}-efforts-label`}>Reasoning effort</span>
          <div role="group" aria-labelledby={`${id}-efforts-label`}>
            {EFFORT_CHOICES.map((e) => {
              const on = efforts.value.includes(e);
              return (
                <button
                  key={e}
                  type="button"
                  aria-pressed={on}
                  data-effort={e}
                  title={e === "none" ? "Models run with no reasoning" : undefined}
                  onClick={() => {
                    const next = EFFORT_CHOICES.filter((x) => (x === e ? !on : efforts.value.includes(x)));
                    note("efforts", next.join(",") || "none");
                    efforts.onChange(next);
                  }}
                >
                  {EFFORT_LABELS[e]}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {(!efforts || efforts.withMode) && (
        <div className={styles.row}>
          <label htmlFor={`${id}-effort`}>{efforts ? "Show" : "Reasoning efforts"}</label>
          <select
            aria-label={`${label} reasoning efforts`}
            id={`${id}-effort`}
            value={mode}
            onChange={(e) => {
              note("mode", e.target.value);
              onChange(e.target.value as "all" | "best");
            }}
          >
            <option value="all">All efforts</option>
            <option value="best">Best per model</option>
          </select>
        </div>
      )}
      {taskColumns && (
        <div className={styles.checks}>
          {check(
            "Cost and time per task",
            taskColumns.value,
            taskColumns.onChange,
            "Adds each row's cost per task and time per task beside its score",
          )}
        </div>
      )}
      {scatter && (
        <div className={styles.checks}>
          {check(
            "Include older models",
            !!scatter.view.allModels,
            (on) => scatter.onView({ ...scatter.view, allModels: on }),
            "The default keeps frontier models, the top model from each of the three leading labs and starred models, then the next best scores up to 12 models.",
          )}
          {check(
            "Only Pareto-optimal models",
            !!scatter.view.paretoOnly,
            (on) => scatter.onView({ ...scatter.view, paretoOnly: on || undefined }),
            "Hides every point off the Pareto frontier, including lab leaders. The frontier is worked out at the chart's pricing, so switching between API and subscription pricing can change which models stay.",
          )}
        </div>
      )}
      {!plans && readingRow}
      {!plans && freeRow}
      {!plans && resetsRow}
      {(tierSection || planSection || formulaSection || usersSection) && (
        <div className={styles.sections}>
          {tierSection}
          {usersSection}
          {planSection}
          {formulaSection}
        </div>
      )}
    </>
  );
  const displayPanel = view && onView && (
    <>
      {defaultScale && scatter && (
        <div className={styles.row}>
          <span id={`${id}-scale-label`}>Scale</span>
          <div className={styles.choice} role="group" aria-labelledby={`${id}-scale-label`}>
            {(["log", "linear"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={(scatter.view.scale ?? defaultScale) === value}
                onClick={() => {
                  if ((scatter.view.scale ?? defaultScale) !== value) note("scale", value);
                  scatter.onView({ ...scatter.view, scale: value });
                }}
              >
                {value === "log" ? "Log" : "Linear"}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className={styles.checks}>
        {scatter &&
          check("Pareto frontier", scatter.view.frontier, (on) =>
            scatter.onView({ ...scatter.view, frontier: on, frontierChosen: true }),
          )}
        {scatter &&
          check("Lines between efforts", scatter.view.links, (on) => scatter.onView({ ...scatter.view, links: on }))}
        {scatter &&
          !!hl?.items.length &&
          check("Highlight guides", scatter.view.guides !== false, (on) =>
            scatter.onView({ ...scatter.view, guides: on }),
          )}
        {check("Background grid", gridOn, (on) => setChartGridPref(on, pal))}
      </div>
      {scatter && (
        <NamesSlider id={`${id}-density`} label={label} fit={namesFit} view={scatter.view} onView={scatter.onView} />
      )}
      <div className={styles.labels}>
        <div>
          <label htmlFor={`${id}-label-size`}>Name size</label>
          <span>{Math.round(labelScale(view.labelScale) * 100)}%</span>
        </div>
        <input
          aria-label={`${label} label size`}
          id={`${id}-label-size`}
          type="range"
          min={75}
          max={fullscreen ? 300 : 200}
          step={5}
          value={Math.round(labelScale(view.labelScale) * 100)}
          onChange={(e) => {
            const ls = +e.target.value;
            onView({ ...view, labelScale: ls / 100 });
            if (anchor) {
              const url = chartLinkUrl(
                window.location.href,
                anchor,
                { cv: view.kind, cm: mode, cs: view.kind !== "bars" ? (view.scale ?? defaultScale) : undefined, ls },
                hl ?? undefined,
              );
              window.history.replaceState(null, "", url.toString()); // null: Next.js records the address (see persistVisibility)
            }
          }}
        />
      </div>
      {scatter &&
        (
          [
            ["dotScale", "Dot size", `${label} dot size`],
            ["lineScale", "Line width", `${label} line width`],
          ] as const
        ).map(([key, name, aria]) => {
          const v = Math.round((scatter.view[key] ?? 1) * 100);
          return (
            <div key={key} className={styles.labels}>
              <div>
                <label htmlFor={`${id}-${key}`}>{name}</label>
                <span>{v}%</span>
              </div>
              <input
                aria-label={aria}
                id={`${id}-${key}`}
                type="range"
                min={50}
                max={fullscreen ? 300 : 200}
                step={10}
                value={v}
                onChange={(e) => scatter.onView({ ...scatter.view, [key]: +e.target.value / 100 })}
              />
            </div>
          );
        })}
    </>
  );
  /** The composer's view of this chart: what it draws right now (read from the page), every setting, and the data it can change. */
  const agentContext = async () => {
    const lines = [`Chart: ${label}${fullscreen ? " (full screen)" : ""}`, await readChart(root.current)];
    if (view)
      lines.push(
        `View: ${JSON.stringify({ kind: view.kind ?? "scatter", labelScale: view.labelScale ?? 1, dotScale: view.dotScale ?? 1, lineScale: view.lineScale ?? 1, density: view.density, frontier: view.frontier, links: view.links, guides: view.guides !== false, scale: view.scale ?? defaultScale, allModels: !!view.allModels, paretoOnly: !!view.paretoOnly, formula: view.formula || "", formulaBetter: view.formulaBetter ?? "higher" })}; background grid: ${gridOn ? "on" : "off"}`,
      );
    lines.push(
      `Showing: ${mode === "all" ? "all efforts" : "best effort per model"}${efforts ? `; efforts on: ${efforts.value.join(", ") || "none"} (of ${EFFORT_CHOICES.join(", ")})` : ""}${releasedAfter !== undefined ? `; released after: ${releasedAfter || "all time"}` : onChangeReleased ? "; released: last 6 months (default)" : ""}`,
    );
    if (indexNotes) lines.push(indexNotes());
    if (costBasis) lines.push(`Pricing: ${costBasis.value}`);
    if (dataSource)
      lines.push(
        `Data source: ${dataSource.value} (options: ${dataSource.options.map((o) => `${o.id} = ${o.name}, ${o.modelCount} models`).join("; ")})`,
      );
    if (minUsers)
      lines.push(`Minimum T3 Code users per point: ${minUsers.value ?? `any (data floor ${minUsers.floor})`}`);
    if (speedTiers)
      lines.push(
        `Speed tiers on: ${speedTiers.value.join(", ")} (available: ${speedTiers.rows.map((r) => `${r.tier} = ${r.name}: ${r.text}`).join("; ")})`,
      );
    if (freeTiers)
      lines.push(
        `Free tiers: ${freeTiers.value} (${freeTiers.generous} models free in real volume, ${freeTiers.limited} more only rate-limited)`,
      );
    if (planResets)
      lines.push(
        `Limit resets counted: ${planResets.value}${planResets.rows?.length ? ` (${planResets.rows.map((r) => `${r.lab}: ${r.text}`).join("; ")})` : ""}`,
      );
    if (planReading)
      lines.push(
        `Plan reading for ${planReading.models.map((m) => m.name).join(", ")}: ${planReading.value} (options: ${planReading.options.map((o) => `${o.id} = ${o.name}: ${o.note}`).join("; ")})`,
      );
    if (subscriptionPlans)
      lines.push(
        "Plans by lab (id: plan · fee · API value per dollar ≈ API value a month; * = picked):",
        ...subscriptionPlans.labs.map(
          (l) =>
            `- ${l.labId} (${l.name}), now ${subscriptionPlans.value[l.labId] ? `${subscriptionPlans.value[l.labId]}*` : l.median.map((m) => m.plan).join(" / ") || "none"}: ${l.plans
              .map((p) => {
                const m = p.multiple;
                return `${p.plan}${p.feeUsd ? ` · $${p.feeUsd}/mo` : ""}${m ? ` · ${m.toFixed(1)}x ≈ $${Math.round(m * (p.feeUsd ?? 0)).toLocaleString("en-US")}/mo` : ""}`;
              })
              .join("; ")}`,
        ),
      );
    if (formula) {
      try {
        lines.push(`Formula variables: ${JSON.stringify(formula.variables()).slice(0, 3000)}`);
      } catch {
        /* no variables */
      }
    }
    if (hl) lines.push(`Highlighted: ${hl.items.length ? hl.items.join(", ") : "none"}`);
    if (models.length)
      lines.push(
        `Models in the Models list (id | name | lab | shown or hidden): ${models.map((m) => `${m.id} | ${m.name} | ${m.lab ?? ""} | ${excluded?.has(m.id) ? "hidden" : "shown"}`).join("; ")}`,
      );
    if (adjustments.length) lines.push(`Data adjustments already on: ${JSON.stringify(adjustments)}`);
    return lines.filter(Boolean).join("\n");
  };
  const tabs = [
    hasModels && { id: "models" as const, name: "Models" },
    { id: "data" as const, name: "Data" },
    displayPanel && { id: "display" as const, name: "Display" },
  ].filter((t): t is { id: "models" | "data" | "display"; name: string } => !!t);
  const tabKey = (event: KeyboardEvent, current: number) => {
    const next =
      event.key === "ArrowRight"
        ? (current + 1) % tabs.length
        : event.key === "ArrowLeft"
          ? (current - 1 + tabs.length) % tabs.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? tabs.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    setTab(tabs[next].id);
    document.getElementById(`${id}-${tabs[next].id}-tab`)?.focus();
  };
  const togglePin = () => {
    note("pinned", !column);
    if (column) {
      unpinSettings();
      position(trigger.current);
      setOpen(true);
    } else takePin(root.current!);
  };
  const name = column ? `${label === "Pareto" ? "Cost chart" : label} settings` : "Chart settings";
  const contents = (
    <>
      <div className={styles.heading}>
        <span>{name}</span>
        <span>
          {roomy && !inDialog && <PinButton pinned={!!column} toggle={togglePin} />}
          <button
            type="button"
            aria-label="Close chart settings"
            onClick={() => {
              if (column) {
                unpinSettings();
                trigger.current?.focus({ preventScroll: true });
              } else dismiss("escape");
            }}
          >
            <IconX size={16} stroke={1.5} aria-hidden="true" />
          </button>
        </span>
      </div>
      {tabs.length > 1 && (
        <div className={styles.tabs} role="tablist" aria-label={`${label} settings sections`}>
          {tabs.map((t, i) => (
            <button
              key={t.id}
              id={`${id}-${t.id}-tab`}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              aria-controls={`${id}-${t.id}-panel`}
              tabIndex={tab === t.id ? 0 : -1}
              onKeyDown={(e) => tabKey(e, i)}
              onClick={() => setTab(t.id)}
            >
              {t.name}
            </button>
          ))}
        </div>
      )}
      <div
        className={styles.body}
        role={tabs.length > 1 ? "tabpanel" : "region"}
        id={`${id}-${tab}-panel`}
        aria-labelledby={tabs.length > 1 ? `${id}-${tab}-tab` : undefined}
        aria-label={tabs.length > 1 ? undefined : `${label} settings`}
      >
        {tab === "models" && hasModels ? modelPanel : tab === "display" && displayPanel ? displayPanel : dataPanel}
      </div>
      <ChartComposer label={label} context={agentContext} apply={applyAgent} />
    </>
  );
  if (column)
    return (
      <>
        {picker()}
        {createPortal(<SettingsColumn label={name}>{contents}</SettingsColumn>, column)}
      </>
    );
  return picker(
    <div
      className={`${styles.menu} chart-settings-menu`}
      data-above={placement.above}
      style={{ "--picker-space": `${placement.height}px` } as CSSProperties}
    >
      {contents}
    </div>,
  );
}
