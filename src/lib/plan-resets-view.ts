import { livePlanPromos, promoEnd } from "@/data/plan-resets";
import type { PlanResetEvent, Snapshot } from "@/data/types";

const DAY = 86_400_000,
  utcDay = (iso: string) => Math.floor(Date.parse(iso) / DAY);
export type ResetEvent = Pick<PlanResetEvent, "kind" | "scope" | "url" | "refills">;
/** A day a lab reset limits. `ago` counts days back from the snapshot's own day (0). */
export interface ResetDay {
  ago: number;
  date: string;
  events: ResetEvent[];
}
export interface ResetRow {
  lab: string;
  name: string;
  plan: string;
  url: string;
  days: ResetDay[];
  count: number;
  recent: number;
  /** Stretches when usage went further, in days back from today (`from` is the older end). */ promos: {
    from: number;
    to: number;
    text: string;
    url: string;
  }[];
}
/** `span` days ending on the snapshot's day; `short` is the window a phone has room for. Months and weeks are where the axis ticks go. */
export interface ResetView {
  span: number;
  short: number;
  rows: ResetRow[];
  months: { ago: number; name: string }[];
  weeks: number[];
}

/** Promotions running as of the snapshot: whose plans, how far usage goes, and the last day. */
export function livePromos(
  snapshot: Snapshot,
): { lab: string; plan: string; multiple: number; until: string; url: string }[] {
  return livePlanPromos(snapshot).map(({ labId, plan, promo: p }) => ({
    lab: labId,
    plan,
    multiple: p.multiple,
    until: promoEnd(p, "long"),
    url: p.url,
  }));
}

/** Each lab's limit resets over the last `span` days, the lab with the most first. Labs with none in the window are left out. */
export function resetView(snapshot: Snapshot, span = 90, short = 60): ResetView {
  const end = utcDay(snapshot.generatedAt),
    names = new Map(snapshot.labs.map((l) => [l.id, l.name]));
  const rows = (snapshot.planResets ?? [])
    .flatMap((r): ResetRow[] => {
      const byDay = new Map<number, ResetEvent[]>();
      for (const e of [...r.events].sort((a, b) => a.at.localeCompare(b.at))) {
        const ago = end - utcDay(e.at);
        if (ago < 0 || ago >= span) continue;
        (byDay.get(ago) ?? byDay.set(ago, []).get(ago)!).push({
          kind: e.kind,
          ...(e.scope ? { scope: e.scope } : {}),
          ...(e.url ? { url: e.url } : {}),
          ...(e.refills ? { refills: e.refills } : {}),
        });
      }
      const promos = (r.promos ?? [])
        .map((p) => ({
          from: Math.min(span - 1, end - utcDay(p.from)),
          to: Math.max(0, end - utcDay(new Date(Date.parse(p.until) - 1).toISOString())),
          text: `${p.multiple}x usage, to ${promoEnd(p)}`,
          url: p.url,
        }))
        .filter((p) => p.from >= 0 && p.to < span);
      if (!byDay.size && !promos.length) return [];
      const days = [...byDay]
        .sort((a, b) => b[0] - a[0])
        .map(([ago, events]) => ({ ago, date: new Date((end - ago) * DAY).toISOString().slice(0, 10), events }));
      const count = (within: number) => days.reduce((n, d) => n + (d.ago < within ? d.events.length : 0), 0);
      return [
        {
          lab: r.labId,
          name: names.get(r.labId) ?? r.labId,
          plan: r.plan,
          url: r.url,
          days,
          count: count(span),
          recent: count(short),
          promos,
        },
      ];
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const months: ResetView["months"] = [],
    weeks: number[] = [];
  for (let ago = span - 1; ago >= 0; ago--) {
    const d = new Date((end - ago) * DAY);
    if (d.getUTCDate() === 1)
      months.push({ ago, name: d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) });
    if (d.getUTCDay() === 1) weeks.push(ago);
  }
  return { span, short, rows, months, weeks };
}
