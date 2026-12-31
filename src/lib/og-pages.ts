import type { ComponentType, ReactElement } from "react";
import {
  IconBook2,
  IconBrain,
  IconBriefcase,
  IconChartPie,
  IconChess,
  IconCode,
  IconDots,
  IconEye,
  IconFileImport,
  IconFileText,
  IconFlask,
  IconLanguage,
  IconMathFunction,
  IconMoodSmile,
  IconPalette,
  IconPlug,
  IconRobot,
  IconSearch,
  IconShieldCheck,
  IconTableExport,
  IconTerminal2,
  IconThumbUp,
  IconBolt,
  IconReceipt,
  IconRepeat,
  IconSparkles,
} from "@tabler/icons-react";
import type { Benchmark, Snapshot } from "@/data/types";
import { categoriesOf, categoryName } from "@/data/categories";
import { computeIndex, DATA_PAGE_VIEW, rankingRows } from "@/engine";
import { defaultScoreMix } from "@/onboarding/defaults";
import { defaultQuality } from "@/onboarding/quality";
import { modelDirectory } from "./model-directory";
import { labDirectory, labPage } from "./lab-page";
import { featuredCards } from "./explore-cards";
import { subsidySellers } from "./model-availability";
import { directoryItems } from "./benchmark-page";
import { modelStanding } from "./og-model";
import { loadCosts } from "@/app/support/costs";
import { readRuntimeFile } from "./runtime-files";
import {
  barRows,
  card,
  clip,
  columns,
  e,
  H,
  heading,
  K,
  labHex,
  logo,
  shortDate,
  textWidth,
  wordmark,
  wrapText,
  X0,
  X1,
  type Column,
} from "./og-kit";
import type { BoardData } from "./priorsbench-board";

type Icon = ComponentType<{ size?: number; stroke?: number; color?: string }>;
/** An element tree as SVG markup. App routes may not import react-dom/server, and an icon is a few paths. */
function markup(el: unknown): string {
  if (el == null || el === false || el === "") return "";
  if (typeof el === "string" || typeof el === "number") return e(String(el));
  if (Array.isArray(el)) return el.map(markup).join("");
  const { type, props } = el as ReactElement<Record<string, unknown>>;
  const { children, className: _c, ref: _r, ...rest } = props;
  void _c;
  void _r;
  const attrs = Object.entries(rest)
    .filter(([, v]) => v != null)
    .map(([k, v]) => ` ${k === "viewBox" ? k : k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}="${e(String(v))}"`)
    .join("");
  return `<${String(type)}${attrs}>${markup(children)}</${String(type)}>`;
}
/** A Tabler icon (the site's icon set) as SVG placed at (x, y). Its component is a forwardRef, rendered here without React DOM. */
const icon = (I: Icon, x: number, y: number, size: number, color: string = K.accent, stroke = 1.6) =>
  markup((I as unknown as { render: (p: object, r: null) => unknown }).render({ size, stroke, color }, null)).replace(
    "<svg",
    `<svg x="${x}" y="${y}"`,
  );

/** The ranking the home page opens on: the default mix and the data page's default models. */
function homeRows(snapshot: Snapshot, n = 11): (Column & { cost?: number })[] {
  const mix = defaultScoreMix(snapshot),
    colors = new Map(snapshot.labs.map((l) => [l.id, l.color]));
  return rankingRows(computeIndex(snapshot, { ...mix, variants: "all" }, DATA_PAGE_VIEW).ranked, mix)
    .slice(0, n)
    .map((r) => ({
      id: r.variant.id,
      name: r.model.name,
      labId: r.model.labId,
      color: colors.get(r.model.labId),
      value: r.score,
      cost: r.costUsd,
    }));
}

/** mypriors.com and links with no card of their own: today's top models by index score against subscription cost per task, the dashed line through the ones nothing cheaper beats. */
export async function renderSiteCard(snapshot: Snapshot): Promise<Buffer> {
  const all = homeRows(snapshot),
    r = all.filter((x): x is Column & { cost: number } => x.cost != null && x.cost > 0);
  if (r.length < 3) return renderColumnsCard(snapshot, all);
  const px0 = 120,
    px1 = X1 - 20,
    py0 = 150,
    py1 = 510,
    costs = r.map((x) => x.cost),
    scores = r.map((x) => x.value);
  const lo = Math.min(...costs) / 1.8,
    hi = Math.max(...costs) * 1.8;
  const smin = Math.floor((Math.min(...scores) - 6) / 10) * 10,
    smax = Math.ceil((Math.max(...scores) + 4) / 10) * 10;
  const sx = (v: number) => px0 + ((Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * (px1 - px0),
    sy = (v: number) => py1 - ((v - smin) / (smax - smin)) * (py1 - py0);
  const out = [
    wordmark(X0, 96, 52, "start"),
    `<text x="${X1}" y="90" text-anchor="end" font-family="Inter" font-size="21" fill="${K.ink2}">Score vs subscription cost per task</text>`,
  ];
  for (let v = smin; v <= smax; v += 10)
    out.push(
      `<line x1="${px0}" y1="${sy(v)}" x2="${px1}" y2="${sy(v)}" stroke="${K.hair}"/><text x="${px0 - 14}" y="${sy(v) + 5}" text-anchor="end" font-family="JetBrains Mono" font-size="14" fill="${K.grey}">${v}</text>`,
    );
  for (let ex = Math.floor(Math.log10(lo)); ex <= Math.ceil(Math.log10(hi)); ex++)
    for (const m of [1, 3]) {
      const t = m * 10 ** ex;
      if (t >= lo && t <= hi)
        out.push(
          `<text x="${sx(t)}" y="${py1 + 26}" text-anchor="middle" font-family="JetBrains Mono" font-size="14" fill="${K.grey}">${t < 0.01 ? `$${t.toFixed(3)}` : t < 1 ? `$${t.toFixed(2)}` : `$${t}`}</text>`,
        );
    }
  // The frontier: each model that outscores everything cheaper, joined in steps.
  let best = -Infinity;
  const front = [...r]
    .sort((a, b) => a.cost - b.cost)
    .filter((x) => (x.value > best ? ((best = x.value), true) : false));
  const steps = front.map((x, i) => {
    const nx = front[i + 1],
      p = `${sx(x.cost).toFixed(1)},${sy(x.value).toFixed(1)}`;
    return nx ? `${p} ${sx(nx.cost).toFixed(1)},${sy(x.value).toFixed(1)}` : p;
  });
  out.push(
    `<polyline points="${steps.join(" ")}" fill="none" stroke="${K.ink}" stroke-width="1.6" stroke-dasharray="5 4"/>`,
  );
  // Each label goes beside its dot, else centered under or over it, else a step down or up; never on another label or dot.
  const placed = r.map((x) => ({ x: sx(x.cost) - 11, y: sy(x.value) + 6, w: 22 })),
    labels: string[] = [];
  for (const x of [...r].sort((a, b) => b.value - a.value)) {
    const cx = sx(x.cost),
      cy = sy(x.value),
      onFront = front.includes(x),
      w = textWidth(x.name, 17),
      own = cx - 11;
    out.push(
      `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${onFront ? 10 : 8}" fill="${labHex(x.labId, x.color)}" stroke="${K.bg}" stroke-width="2"/>`,
    );
    const sides = cx + 14 + w < px1 ? [cx + 13, cx - 13 - w] : [cx - 13 - w];
    const tries = [
      ...sides.map((lx) => ({ lx, ly: cy + 6 })),
      { lx: cx - w / 2, ly: cy + 30 },
      { lx: cx - w / 2, ly: cy - 16 },
      ...sides.flatMap((lx) => [
        { lx, ly: cy + 27 },
        { lx, ly: cy - 15 },
      ]),
    ].filter((t) => t.lx > px0 && t.lx + w < px1);
    const free = (t: { lx: number; ly: number }) =>
      !placed.some((p) => p.x !== own && Math.abs(p.y - t.ly) < 19 && t.lx < p.x + p.w + 6 && p.x < t.lx + w + 6);
    const at = tries.find(free) ?? tries[0] ?? { lx: cx + 13, ly: cy + 6 };
    placed.push({ x: at.lx, y: at.ly, w });
    labels.push(
      `<rect x="${(at.lx - 4).toFixed(1)}" y="${(at.ly - 13).toFixed(1)}" width="${(w + 8).toFixed(1)}" height="16" fill="${K.bg}"/><text x="${at.lx.toFixed(1)}" y="${at.ly.toFixed(1)}" font-family="Inter" font-size="17" font-weight="${onFront ? 500 : 400}" fill="${onFront ? K.ink : K.ink2}">${e(x.name)}</text>`,
    );
  }
  out.push(
    ...labels,
    `<text x="${X1}" y="${H - 40}" text-anchor="end" font-family="JetBrains Mono" font-size="17" fill="${K.grey}">mypriors.com</text>`,
  );
  return card(out.join(""), "", { footer: false });
}

/** The site card when too few of today's top models have a cost: the data page's columns under the wordmark. */
async function renderColumnsCard(snapshot: Snapshot, rows: Column[]): Promise<Buffer> {
  const body = [
    wordmark(X0, 104, 64, "start"),
    `<text x="${X1}" y="96" text-anchor="end" font-family="JetBrains Mono" font-size="17" fill="${K.grey}">${e(`Index score · ${shortDate(snapshot.date)}`)}</text>`,
    await columns(rows, { x: X0 - 8, y: 140, w: X1 - X0 + 16, h: 410 }),
    `<text x="${X1}" y="${H - 40}" text-anchor="end" font-family="JetBrains Mono" font-size="17" fill="${K.grey}">mypriors.com</text>`,
  ];
  return card(body.join(""), "", { footer: false });
}

/** /models: the directory's first rows, as it lists them. */
export async function renderModelsCard(snapshot: Snapshot): Promise<Buffer> {
  const { items, indexName } = modelDirectory(snapshot);
  const ranked = items.filter((x) => x.rank != null && x.score != null).sort((a, b) => a.rank! - b.rank!);
  const labs = new Set(items.map((x) => x.labId)).size;
  const h = heading("Models", `${items.length} AI models from ${labs} labs, ranked on ${indexName}`);
  const rows = ranked
    .slice(0, 6)
    .map((x) => ({ id: x.id, name: x.name, labId: x.labId, color: x.labColor, value: x.score!, note: x.labName }));
  return card(
    h.svg + (await barRows(rows, { x: X0, y: h.below + 18, w: X1 - X0, row: 54 }, { nameW: 420, max: rows[0]?.value })),
    "/models",
  );
}

const CATEGORY_ICON: Partial<Record<Benchmark["category"], Icon>> = {
  coding: IconCode,
  agentic: IconRobot,
  professional: IconBriefcase,
  science: IconFlask,
  math: IconMathFunction,
  reasoning: IconBrain,
  games: IconChess,
  knowledge: IconBook2,
  vision: IconEye,
  "long-context": IconFileText,
  creative: IconPalette,
  behavior: IconMoodSmile,
  safety: IconShieldCheck,
  multilingual: IconLanguage,
  preference: IconThumbUp,
  composite: IconChartPie,
  speed: IconBolt,
  cost: IconReceipt,
  reliability: IconRepeat,
  other: IconDots,
};

/** /benchmarks: how many there are, and the categories they fall in, with the site's category icons. */
export async function renderBenchmarksCard(snapshot: Snapshot): Promise<Buffer> {
  const items = directoryItems(snapshot, new Map(defaultQuality(snapshot).map((q) => [q.id, q])), {
    stars: {},
    uses: new Map(),
  }).filter((x) => !x.variantOf && !x.superseded);
  const publishers = new Set(items.map((x) => x.host).filter(Boolean)).size;
  const by = new Map<Benchmark["category"], number>();
  for (const x of items) for (const c of categoriesOf(x)) if (c !== "other") by.set(c, (by.get(c) ?? 0) + 1);
  const cats = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
    max = cats[0]?.[1] ?? 1;
  const h = heading(
    "Benchmarks",
    `${items.length} benchmarks from ${publishers} publishers, each with its own leaderboard`,
  );
  const out = [h.svg],
    colW = (X1 - X0 - 64) / 2,
    top = h.below + 26,
    row = 82;
  cats.forEach(([c, n], i) => {
    const x = X0 + (i % 2) * (colW + 64),
      y = top + Math.floor(i / 2) * row;
    out.push(icon(CATEGORY_ICON[c] ?? IconDots, x, y, 30));
    out.push(
      `<text x="${x + 46}" y="${y + 23}" font-family="Inter" font-size="23" fill="${K.ink}">${e(categoryName(c))}</text>`,
    );
    out.push(
      `<text x="${x + colW}" y="${y + 23}" text-anchor="end" font-family="JetBrains Mono" font-weight="500" font-size="22" fill="${K.ink}">${n}</text>`,
    );
    out.push(
      `<rect x="${x + 46}" y="${y + 40}" width="${colW - 46}" height="8" fill="${K.pale}"/><rect x="${x + 46}" y="${y + 40}" width="${(((colW - 46) * n) / max).toFixed(1)}" height="8" fill="${K.accent}"/>`,
    );
  });
  return card(out.join(""), "/benchmarks");
}

/** /labs: each lab's best model, as columns with the lab's logo under them. */
export async function renderLabsCard(snapshot: Snapshot): Promise<Buffer> {
  const { labs, indexName } = labDirectory(snapshot),
    score = new Map(modelDirectory(snapshot).items.map((x) => [x.id, x.score]));
  const rows: Column[] = labs
    .filter((l) => l.best && score.get(l.best.id) != null)
    .sort((a, b) => a.best!.rank - b.best!.rank)
    .slice(0, 9)
    .map((l) => ({
      id: l.id,
      name: l.name,
      labId: l.id,
      color: l.color,
      value: score.get(l.best!.id)!,
      sub: l.best!.name,
    }));
  const h = heading("Labs", `${labs.length} AI labs, ranked by their best model on ${indexName}`);
  return card(
    h.svg +
      (await columns(
        rows,
        { x: X0 - 8, y: h.below - 4, w: X1 - X0 + 16, h: 560 - h.below },
        { rank: false, logo: 34, subs: true },
      )),
    "/labs",
  );
}

/** /labs/<id>: the lab's logo and name, what it has, and its models as columns in its color. */
export async function renderLabCard(snapshot: Snapshot, labId: string): Promise<Buffer | null> {
  const data = labPage(snapshot, labId);
  if (!data) return null;
  const { lab, items, indexName } = data;
  const scored = items.filter((x) => x.score != null && !x.superseded).sort((a, b) => b.score! - a.score!);
  const shown = (
    scored.length ? scored : items.filter((x) => x.score != null).sort((a, b) => b.score! - a.score!)
  ).slice(0, 9);
  const stats: [string, string][] = [
    [String(lab.models), `model${lab.models === 1 ? "" : "s"} on Priors`],
    ...(lab.best ? [[`#${lab.best.rank}`, `${lab.best.name} on ${indexName}`] as [string, string]] : []),
    ...(lab.leads ? [[String(lab.leads), `benchmark${lab.leads === 1 ? "" : "s"} it leads`] as [string, string]] : []),
  ];
  const nameSize = textWidth(lab.name, 60) > 470 ? 46 : 60;
  const out = [
    await logo(lab.id, X0, 58, 64, lab.name, lab.color),
    `<text x="${X0}" y="${186}" font-family="Newsreader" font-size="${nameSize}" fill="${K.ink}">${e(clip(lab.name, nameSize * 0.86, 500))}</text>`,
  ];
  stats.forEach(([v, l], i) => {
    const y = 280 + i * 84;
    out.push(
      `<text x="${X0}" y="${y}" font-family="JetBrains Mono" font-weight="500" font-size="36" fill="${i === 1 ? K.accent : K.ink}">${e(v)}</text><text x="${X0}" y="${y + 30}" font-family="Inter" font-size="19" fill="${K.grey}">${e(clip(l, 19, 470))}</text>`,
    );
  });
  if (shown.length) {
    const list = shown.slice(0, 6),
      w = Math.min(X1 - 580, Math.max(3, list.length) * 110);
    out.push(
      await columns(
        list.map((x) => ({ id: x.id, name: x.name, labId: x.labId, color: x.labColor, value: x.score! })),
        { x: X1 - w, y: 60, w, h: 490 },
        { lines: 3, max: Math.max(70, list[0].score!) },
      ),
    );
  } else {
    // Nothing ranked: where it places on the boards it is on.
    data.standings
      .slice(0, 5)
      .forEach((s, i) =>
        out.push(
          `<text x="600" y="${120 + i * 70}" font-family="JetBrains Mono" font-weight="500" font-size="24" fill="${K.accent}">#${s.place}<tspan dx="8" font-weight="400" font-size="16" fill="${K.grey}">of ${s.labs}</tspan></text><text x="720" y="${120 + i * 70}" font-family="Inter" font-size="21" fill="${K.ink}">${e(clip(s.name, 21, 410))}</text><text x="720" y="${146 + i * 70}" font-family="Inter" font-size="17" fill="${K.grey}">${e(clip(s.model.name, 17, 410))}</text>`,
        ),
      );
  }
  return card(out.join(""), `/labs/${lab.id}`);
}

/** /explore: the featured mixes after the default, as the page shows them, their top three and the mix as one bar. */
export async function renderExploreCard(snapshot: Snapshot): Promise<Buffer> {
  const all = featuredCards(snapshot),
    mixes = (all.length > 3 ? all.slice(1) : all).slice(0, 3),
    colors = new Map(snapshot.labs.map((l) => [l.id, l.color]));
  const h = heading("Explore", "Rankings people build and publish, and mixes to start from");
  const gap = 24,
    cw = (X1 - X0 - gap * (mixes.length - 1)) / Math.max(1, mixes.length),
    top = h.below + 22,
    ch = 330;
  const tones = ["#2F4FB0", "#4F6BC4", "#7088D2", "#93A6DF", "#B6C3EA"];
  const out = [h.svg];
  for (const [i, m] of mixes.entries()) {
    const x = X0 + i * (cw + gap);
    out.push(`<rect x="${x}" y="${top}" width="${cw}" height="${ch}" fill="${K.white}" stroke="${K.hair}"/>`);
    out.push(
      `<text x="${x + 24}" y="${top + 50}" font-family="Newsreader" font-size="32" fill="${K.ink}">${e(clip(m.name, 28 * 0.86, cw - 40))}</text>`,
    );
    for (const [j, p] of m.podium.slice(0, 3).entries()) {
      const y = top + 84 + j * 58;
      out.push(
        `<text x="${x + 24}" y="${y + 22}" font-family="JetBrains Mono" font-size="15" fill="${K.grey}">${j + 1}</text>`,
      );
      out.push(await logo(p.lab, x + 44, y + 3, 24, p.labName, colors.get(p.lab)));
      out.push(
        `<text x="${x + 80}" y="${y + 22}" font-family="Inter" font-size="20" fill="${K.ink}">${e(clip(p.name, 20, cw - 170))}</text><text x="${x + cw - 24}" y="${y + 22}" text-anchor="end" font-family="JetBrains Mono" font-size="20" fill="${K.ink}">${p.score.toFixed(1)}</text>`,
      );
    }
    // The mix: heaviest five in indigo tones, the rest grey, as on the page.
    const parts = [...m.mix].sort((a, b) => b.share - a.share),
      total = parts.reduce((t, p) => t + p.share, 0) || 1;
    let bx = x + 24;
    const bw = cw - 48,
      by = top + ch - 70;
    parts.forEach((p, k) => {
      const w = (p.share / total) * bw;
      out.push(
        `<rect x="${bx.toFixed(1)}" y="${by}" width="${Math.max(0.5, w - 1.5).toFixed(1)}" height="12" fill="${k < 5 ? tones[k] : "#C9C8BF"}"/>`,
      );
      bx += w;
    });
    out.push(
      `<text x="${x + 24}" y="${by + 40}" font-family="JetBrains Mono" font-size="15" fill="${K.grey}">${parts.length} benchmark${parts.length === 1 ? "" : "s"}</text>`,
    );
  }
  return card(out.join(""), "/explore");
}

/** /subsidies: each seller's plans as dots on one log scale of API value per dollar, the median on the right. */
export async function renderSubsidiesCard(snapshot: Snapshot): Promise<Buffer> {
  const colors = new Map(snapshot.labs.map((l) => [l.id, l.color]));
  const sellers = subsidySellers(snapshot)
    .map((s) => ({ ...s, top: Math.max(0, ...s.plans.map((p) => p.median)) }))
    .filter((s) => s.top > 0)
    .sort((a, b) => b.top - a.top)
    .slice(0, 7);
  const h = heading("Plan subsidies", "API value per dollar on each AI subscription plan");
  const top = h.below + 46,
    row = 50,
    x0 = X0 + 250,
    x1 = X1 - 110,
    lo = Math.log(1),
    hi = Math.log(Math.max(100, ...sellers.map((s) => s.top)) * 1.15);
  const sx = (v: number) => x0 + ((Math.log(Math.max(1, v)) - lo) / (hi - lo)) * (x1 - x0);
  const out = [h.svg];
  for (const t of [1, 3, 10, 30, 100])
    out.push(
      `<line x1="${sx(t)}" y1="${top - 16}" x2="${sx(t)}" y2="${top + sellers.length * row - 10}" stroke="${K.hair}"/><text x="${sx(t)}" y="${top - 24}" text-anchor="middle" font-family="JetBrains Mono" font-size="14" fill="${K.grey}">${t}x</text>`,
    );
  out.push(
    `<text x="${X1}" y="${top - 24}" text-anchor="end" font-family="JetBrains Mono" font-size="14" fill="${K.grey}">median</text>`,
  );
  for (const [i, s] of sellers.entries()) {
    const y = top + i * row + 14;
    out.push(await logo(s.id, X0, y - 13, 26, s.name, colors.get(s.id)));
    out.push(
      `<text x="${X0 + 40}" y="${y + 7}" font-family="Inter" font-size="21" fill="${K.ink}">${e(clip(s.name, 21, 190))}</text>`,
    );
    for (const p of s.plans)
      for (const m of p.models)
        if (m.multiple)
          out.push(
            `<circle cx="${sx(m.multiple).toFixed(1)}" cy="${y}" r="6.5" fill="${labHex(m.lab, colors.get(m.lab))}" fill-opacity="0.85"/>`,
          );
    out.push(
      `<text x="${X1}" y="${y + 7}" text-anchor="end" font-family="JetBrains Mono" font-weight="500" font-size="21" fill="${K.ink}">${s.top >= 10 ? Math.round(s.top) : s.top.toFixed(1)}x</text>`,
    );
  }
  return card(out.join(""), "/subsidies");
}

/** /priorsbench: the podium people voted for, and how many votes it rests on. */
export async function renderPriorsBenchCard(board: BoardData | null, snapshot: Snapshot): Promise<Buffer> {
  const out = [heading("PriorsBench", "The models people rank highest on Priors").svg];
  const rows = board?.views[0]?.rows ?? [],
    colors = new Map(snapshot.labs.map((l) => [l.id, l.color]));
  if (board) {
    const stats: [string, string][] = [
      [board.totals.rankings.toLocaleString("en-US"), "rankings"],
      [board.totals.votes.toLocaleString("en-US"), "head-to-head votes"],
      [String(board.totals.models), "models rated"],
    ];
    stats.forEach(([n, label], i) => {
      const y = 270 + i * 92;
      out.push(
        `<text x="${X0}" y="${y}" font-family="JetBrains Mono" font-weight="500" font-size="40" fill="${K.ink}">${e(n)}</text><text x="${X0}" y="${y + 30}" font-family="Inter" font-size="19" fill="${K.grey}">${e(label)}</text>`,
      );
    });
  }
  const podium = [rows[1], rows[0], rows[2]].filter(Boolean),
    floor = Math.min(...rows.map((r) => r.rating)) - 150;
  if (podium.length)
    out.push(
      await columns(
        podium.map((r) => ({
          id: r.id,
          name: r.name,
          labId: r.labId,
          color: r.color ?? colors.get(r.labId),
          value: r.rating - floor,
          label: Math.round(r.rating).toLocaleString("en-US"),
        })),
        { x: 560, y: 70, w: X1 - 560, h: 480 },
        { ranks: podium.map((r) => rows.indexOf(r) + 1), logo: 30, name: 19 },
      ),
    );
  return card(out.join(""), "/priorsbench");
}

/** /rank: the first matchup, two models face to face as the page opens. */
export async function renderRankCard(snapshot: Snapshot): Promise<Buffer> {
  const pair = homeRows(snapshot, 2),
    labName = new Map(snapshot.labs.map((l) => [l.id, l.name]));
  const out = [
    `<text x="${X0}" y="102" font-family="Newsreader" font-size="60" fill="${K.ink}">Which is <tspan fill="${K.accent}">better?</tspan></text>`,
  ];
  const top = 140,
    hgt = 392,
    half = (X1 - X0) / 2;
  for (const [i, r] of pair.entries()) {
    const x = X0 + i * half,
      cx = x + half / 2;
    out.push(
      `<rect x="${x}" y="${top}" width="${half}" height="${hgt}" fill="${i ? K.white : "#F3F2EC"}" stroke="${K.hair}"/>`,
    );
    out.push(await logo(r.labId, cx - 56, top + 66, 112, r.name, r.color));
    out.push(
      `<text x="${cx}" y="${top + 262}" text-anchor="middle" font-family="Newsreader" font-size="${textWidth(r.name, 50) > half - 60 ? 40 : 52}" fill="${K.ink}">${e(clip(r.name, 44, half - 50))}</text>`,
    );
    out.push(
      `<text x="${cx}" y="${top + 306}" text-anchor="middle" font-family="Inter" font-size="20" fill="${K.grey}">${e(labName.get(r.labId) ?? "")}</text>`,
    );
  }
  out.push(
    `<circle cx="${X0 + half}" cy="${top + hgt / 2}" r="26" fill="${K.bg}" stroke="${K.hair}"/><text x="${X0 + half}" y="${top + hgt / 2 + 6}" text-anchor="middle" font-family="JetBrains Mono" font-size="16" fill="${K.grey}">vs</text>`,
  );
  return card(out.join(""), "/rank");
}

/** /tools: the five ways in, and the one line that hands an agent the skill. */
export async function renderToolsCard(): Promise<Buffer> {
  const h = heading("Tools", "Use Priors from your own agent, a terminal, or plain HTTP");
  const tools: [Icon, string][] = [
    [IconSparkles, "Agent skill"],
    [IconPlug, "MCP server"],
    [IconTerminal2, "CLI"],
    [IconFileImport, "Import a benchmark"],
    [IconTableExport, "Export data"],
  ];
  const gap = 18,
    tw = (X1 - X0 - gap * 4) / 5,
    top = h.below + 26,
    th = 150,
    out = [h.svg];
  tools.forEach(([I, name], i) => {
    const x = X0 + i * (tw + gap),
      first = i === 0;
    out.push(
      `<rect x="${x}" y="${top}" width="${tw}" height="${th}" rx="6" fill="${first ? K.ink : K.white}" stroke="${first ? K.ink : K.hair}"/>`,
    );
    out.push(icon(I, x + tw / 2 - 20, top + 36, 40, first ? K.bg : K.ink, 1.5));
    out.push(
      `<text x="${x + tw / 2}" y="${top + 112}" text-anchor="middle" font-family="Inter" font-weight="500" font-size="19" fill="${first ? K.bg : K.ink}">${e(name)}</text>`,
    );
  });
  const cy = top + th + 34;
  out.push(
    `<rect x="${X0}" y="${cy}" width="${X1 - X0}" height="76" rx="6" fill="${K.ink}"/><text x="${X0 + 30}" y="${cy + 46}" font-family="JetBrains Mono" font-size="24" fill="${K.bg}"><tspan fill="#8C8B83">$ </tspan>curl -s https://mypriors.com/skill/SKILL.md</text>`,
  );
  return card(out.join(""), "/tools");
}

/** /webhooks: the command that makes one, and what comes back when a benchmark has a new leader. */
export async function renderWebhooksCard(): Promise<Buffer> {
  const h = heading("Webhooks", "Get a message when a benchmark changes. Free, no key."),
    top = h.below + 26,
    lines: [string, string][] = [
      ["$ ", "curl https://mypriors.com/api/v1/webhooks -d '{"],
      ["", '    "url": "https://your-server.com/priors",'],
      ["", '    "events": ["leader.changed"]'],
      ["", "  }'"],
    ];
  const out = [
    h.svg,
    `<rect x="${X0}" y="${top}" width="${X1 - X0}" height="${lines.length * 46 + 50}" rx="6" fill="${K.ink}"/>`,
    ...lines.map(
      ([prompt, text], i) =>
        `<text xml:space="preserve" x="${X0 + 34}" y="${top + 58 + i * 46}" font-family="JetBrains Mono" font-size="27" fill="${K.bg}"><tspan fill="#8C8B83">${prompt}</tspan>${e(text)}</text>`,
    ),
  ];
  return card(out.join(""), "/webhooks");
}

/** /benchmarks/claim: the boards a maker can claim, each with the model on top of it. */
export async function renderClaimCard(snapshot: Snapshot): Promise<Buffer> {
  const items = directoryItems(snapshot, new Map(defaultQuality(snapshot).map((q) => [q.id, q])), {
    stars: {},
    uses: new Map(),
  }).filter((x) => !x.variantOf && !x.superseded && x.leader);
  const picks = items
    .sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended) || b.quality - a.quality)
    .slice(0, 6);
  const h = heading("Claim a benchmark", "If you made it, its page on Priors is yours to edit");
  const out = [h.svg],
    top = h.below + 26;
  out.push(
    `<rect x="${X0}" y="${top}" width="${X1 - X0}" height="64" rx="6" fill="${K.white}" stroke="${K.accent}" stroke-width="2"/>`,
    icon(IconSearch, X0 + 22, top + 18, 28, K.grey),
    `<text x="${X0 + 66}" y="${top + 41}" font-family="Inter" font-size="23" fill="${K.grey}">Find your benchmark</text>`,
  );
  const colW = (X1 - X0 - 24) / 2;
  for (const [i, b] of picks.entries()) {
    const x = X0 + (i % 2) * (colW + 24),
      y = top + 92 + Math.floor(i / 2) * 64;
    out.push(`<rect x="${x}" y="${y}" width="${colW}" height="52" rx="6" fill="${K.white}" stroke="${K.hair}"/>`);
    out.push(
      `<text x="${x + 20}" y="${y + 33}" font-family="Inter" font-size="20" fill="${K.ink}">${e(clip(b.shortName ?? b.name, 20, colW - 250))}</text>`,
    );
    out.push(
      `<text x="${x + colW - 20}" y="${y + 32}" text-anchor="end" font-family="JetBrains Mono" font-size="15" fill="${K.grey}">${e(clip(b.host, 15, 200))}</text>`,
    );
  }
  return card(out.join(""), "/benchmarks/claim");
}

/** /support: this month's bill as the page draws it, a ring of what it pays for around Adam's photo. */
export async function renderSupportCard(): Promise<Buffer> {
  const costs = await loadCosts(),
    paid = costs.lines.filter((c) => c.usd > 0);
  const tone: Record<string, string> = {
    analytics: "#3F3F3B",
    hosting: "#2F4FB0",
    signin: "#A96E24",
    small: "#2E7A3C",
  };
  const out: string[] = [];
  const lines = wrapText(`Priors costs $${costs.bill} a month. Supporters cover all of it.`, 52 * 0.86, 640);
  lines.forEach((l, i) =>
    out.push(
      `<text x="${X0}" y="${120 + i * 60}" font-family="Newsreader" font-size="52" fill="${K.ink}">${e(l)}</text>`,
    ),
  );
  let y = 120 + lines.length * 60 + 36;
  for (const c of paid) {
    out.push(
      `<rect x="${X0}" y="${y - 14}" width="16" height="16" fill="${tone[c.id] ?? K.grey}"/><text x="${X0 + 30}" y="${y}" font-family="Inter" font-size="21" fill="${K.ink}">${e(c.name)}</text><text x="${X0 + 560}" y="${y}" text-anchor="end" font-family="JetBrains Mono" font-size="20" fill="${K.ink}">$${c.usd}</text>`,
    );
    y += 40;
  }
  const cx = 930,
    cy = 290,
    R = 190,
    C = 2 * Math.PI * R;
  let start = 0;
  for (const c of paid) {
    const len = (c.usd / costs.bill) * C;
    out.push(
      `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${tone[c.id] ?? K.grey}" stroke-width="26" stroke-dasharray="${Math.max(1.5, len - 3).toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-start).toFixed(1)}" transform="rotate(-90 ${cx} ${cy})"/>`,
    );
    start += len;
  }
  const photo = await readRuntimeFile("public/support/adam.jpg").catch(() => null);
  if (photo)
    out.push(
      `<defs><clipPath id="face"><circle cx="${cx}" cy="${cy}" r="${R - 26}"/></clipPath></defs><image href="data:image/jpeg;base64,${photo.toString("base64")}" x="${cx - R + 26}" y="${cy - R + 26}" width="${(R - 26) * 2}" height="${(R - 26) * 2}" clip-path="url(#face)" preserveAspectRatio="xMidYMid slice"/>`,
    );
  return card(out.join(""), "/support");
}

/** Two models side by side: score, rank, cost and time per task, and who leads where both were measured. */
export async function renderModelCompareCard(snapshot: Snapshot, aId: string, bId: string): Promise<Buffer | null> {
  const sa = modelStanding(snapshot, aId),
    sb = modelStanding(snapshot, bId);
  if (!sa || !sb) return null;
  const dir = new Map(modelDirectory(snapshot).items.map((x) => [x.id, x]));
  // Benchmarks both have a result on: each model's best value, the higher (or lower, where lower is better) wins.
  const modelOf = new Map(snapshot.variants.map((v) => [v.id, v.modelId])),
    best = new Map<string, Map<string, number>>(),
    higher = new Map(snapshot.benchmarks.map((b) => [b.id, b]));
  for (const o of snapshot.observations) {
    const m = modelOf.get(o.variantId) ?? modelOf.get(o.variantId.split("~")[0]);
    if (m !== aId && m !== bId) continue;
    const b = higher.get(o.benchmarkId);
    if (!b || b.proxy || b.variantOf) continue;
    const per = best.get(o.benchmarkId) ?? best.set(o.benchmarkId, new Map()).get(o.benchmarkId)!,
      prev = per.get(m);
    if (prev == null || (b.higherIsBetter === false ? o.value < prev : o.value > prev)) per.set(m, o.value);
  }
  let aw = 0,
    bw = 0,
    both = 0;
  for (const [id, per] of best) {
    if (per.size < 2) continue;
    both++;
    const va = per.get(aId)!,
      vb = per.get(bId)!,
      lowBetter = higher.get(id)?.higherIsBetter === false;
    if (va === vb) continue;
    if (va > vb !== lowBetter) aw++;
    else bw++;
  }
  const out: string[] = [],
    half = (X1 - X0) / 2;
  const money = (v?: number) =>
    v == null ? "–" : v < 0.01 ? `$${v.toFixed(4)}` : v < 1 ? `$${v.toFixed(3)}` : `$${v.toFixed(2)}`;
  for (const [i, s] of [sa, sb].entries()) {
    const x = X0 + i * (half + 0),
      item = dir.get(s.model.id),
      color = s.lab?.color;
    const pad = i ? 48 : 0;
    out.push(await logo(s.model.labId, x + pad, 64, 52, s.model.name, color));
    out.push(
      `<text x="${x + pad}" y="${178}" font-family="Newsreader" font-size="${textWidth(s.model.name, 54) > half - 70 ? 42 : 54}" fill="${K.ink}">${e(clip(s.model.name, 46, half - 70))}</text>`,
    );
    out.push(
      `<text x="${x + pad}" y="${214}" font-family="Inter" font-size="20" fill="${K.grey}">${e([s.lab?.name, s.effort && s.effort !== "default" ? `best at ${s.effort}` : ""].filter(Boolean).join(" · "))}</text>`,
    );
    if (s.score != null) {
      out.push(
        `<text x="${x + pad}" y="${318}" font-family="JetBrains Mono" font-weight="500" font-size="76" fill="${K.accent}">${s.score.toFixed(1)}</text>`,
      );
      out.push(
        `<text x="${x + pad}" y="${352}" font-family="Inter" font-size="20" fill="${K.ink2}">${e(`#${s.place} of ${s.of} on ${s.index}${s.estimated ? ", with estimates" : ""}`)}</text>`,
      );
    } else
      out.push(
        `<text x="${x + pad}" y="${318}" font-family="Inter" font-size="24" fill="${K.ink2}">Not ranked yet</text>`,
      );
    const facts: [string, string][] = [
      [money(item?.costUsd), "per task"],
      [`${s.measured}`, "benchmarks"],
      [`${i ? bw : aw}`, `wins of ${both} shared`],
    ];
    facts.forEach(([v, l], k) => {
      const fx = x + pad + k * 165;
      out.push(
        `<text x="${fx}" y="${428}" font-family="JetBrains Mono" font-weight="500" font-size="26" fill="${K.ink}">${e(v)}</text><text x="${fx}" y="${456}" font-family="Inter" font-size="17" fill="${K.grey}">${e(l)}</text>`,
      );
    });
  }
  out.push(`<line x1="${X0 + half + 4}" y1="60" x2="${X0 + half + 4}" y2="480" stroke="${K.hair}"/>`);
  return card(out.join(""), `/models/${aId}/compare`);
}

/** Any other page: its title and what it is for on the left, today's top of the ranking on the right. */
export async function renderPlainCard(
  snapshot: Snapshot,
  title: string,
  lead: string,
  pathText: string,
): Promise<Buffer> {
  const out: string[] = [],
    tl = wrapText(title, 60 * 0.86, 540).slice(0, 3);
  tl.forEach((l, i) =>
    out.push(
      `<text x="${X0}" y="${118 + i * 66}" font-family="Newsreader" font-size="60" fill="${K.ink}">${e(l)}</text>`,
    ),
  );
  wrapText(lead, 23, 520)
    .slice(0, 4)
    .forEach((l, i) =>
      out.push(
        `<text x="${X0}" y="${118 + tl.length * 66 + 22 + i * 34}" font-family="Inter" font-size="23" fill="${K.ink2}">${e(l)}</text>`,
      ),
    );
  out.push(await columns(homeRows(snapshot, 6), { x: 650, y: 60, w: X1 - 650, h: 450 }, { logo: 26, name: 16 }));
  return card(out.join(""), pathText);
}

/** Pages whose card is the plain one: their title, a line on what they are for, and the address. */
export const PLAIN_CARDS: Record<string, { title: string; lead: string; path: string }> = {
  compare: {
    title: "Compare rankings",
    lead: "Put any two AI model rankings side by side: who moves, who drops out, and how much they agree.",
    path: "/compare",
  },
  "3d": {
    title: "3D view",
    lead: "One ranking as a landscape: cost per task across, score as height, time per task back.",
    path: "/3d",
  },
  methodology: {
    title: "How benchmark scores work",
    lead: "The quality and recommended scores Priors calculates for every benchmark, part by part.",
    path: "/benchmarks/methodology",
  },
  scoring: {
    title: "Scoring methods",
    lead: "Weighted average, IRT ability and ECI-style: three ways to turn a mix of benchmarks into one score.",
    path: "/methods/scoring",
  },
  import: {
    title: "Import a benchmark",
    lead: "Bring your own benchmark's scores and rank them beside every public one.",
    path: "/import",
  },
  skill: {
    title: "Agent skill",
    lead: "One file your agent reads to pull Priors data, add benchmarks and edit your page.",
    path: "/skill",
  },
  cli: {
    title: "CLI and MCP server",
    lead: "Rank models, query benchmarks and manage your page from a terminal or any MCP client.",
    path: "/cli",
  },
  sitemap: {
    title: "Sitemap",
    lead: "Every page on Priors: its sections, every AI lab and every benchmark.",
    path: "/sitemap",
  },
  request: {
    title: "Report a bug or make a request",
    lead: "Something broken, a benchmark Priors is missing, or something it should do.",
    path: "/request",
  },
  privacy: {
    title: "Privacy",
    lead: "What Priors stores, what it measures, and how to have your data removed.",
    path: "/privacy",
  },
};
