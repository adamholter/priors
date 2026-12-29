"use client";
import Link from "next/link";
import { useState } from "react";
import { IconArrowUpRight, IconInfoCircle, IconPlus, IconRosetteDiscountCheckFilled } from "@tabler/icons-react";
import { categoriesOf, categoryName } from "@/data/categories";
import { QUALITY_FACTORS, RECOMMENDED_NAME, RECOMMENDED_TIP, type QualityFactorId } from "@/onboarding/quality";
import { boardText, dateWords } from "@/lib/ask-answers";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { benchmarkOf, type Catalog } from "@/lib/search-catalog";
import type { BoardFact } from "@/lib/search-facts";
import { LabLogo } from "@/components/LabLogo";
import { useCatalog } from "@/components/ask/catalog-load";
import { useLabColor } from "@/components/chart/echarts";
import { BenchmarkStar } from "./BenchmarkStar";
import type { DirectoryItem } from "./BenchmarkDirectory";

const TOP = 5;
const TEST_SET_NAME: Record<DirectoryItem["testSet"], string> = {
  private: "Private",
  partial: "Partial",
  public: "Public",
  unknown: "Unknown",
};

/** A quality part in the fewest words: the fact where it has one (the date, the wait for a new model), else its score. */
export function part(x: DirectoryItem, id: QualityFactorId): string {
  if (id === "testSet") return TEST_SET_NAME[x.testSet];
  if (id === "recency" && x.released) return dateWords(x.released);
  if (id === "frontier" && x.addDays != null)
    return x.addDays === 0 ? "0 days" : `${x.addDays} day${x.addDays === 1 ? "" : "s"}`;
  return x.factors[id] == null ? "Unknown" : String(x.factors[id]);
}

const LOCAL_FAVICON: Record<string, string> = {
  "kodasdream.github.io": "/logos/gamefeel.png",
};

function Favicon({ host, sourceId }: { host: string; sourceId?: string }) {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  const src =
    sourceId === "gamefeel" || host in LOCAL_FAVICON
      ? (LOCAL_FAVICON[host] ?? "/logos/gamefeel.png")
      : `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`;
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img className="bench-fav" src={src} alt="" width={14} height={14} loading="lazy" onError={() => setOk(false)} />
  );
}

/** The best models, older ones included, as on the benchmark's own page. The first is always the one its row names: that model wins a tie, and is put in where the search data leaves it out. */
function topOf(c: Catalog, b: BoardFact, leader: DirectoryItem["leader"]) {
  const rows = c.models.flatMap((m) => {
    const value = c.result(b, m.id);
    return value == null ? [] : [{ name: m.name, labId: m.labId, value, rank: m.rank ?? Infinity }];
  });
  if (leader && !rows.some((r) => r.name === leader.name)) rows.push({ ...leader, rank: 0 });
  const first = (r: { name: string }) => Number(r.name === leader?.name);
  return rows
    .sort((x, y) => (b.lower ? x.value - y.value : y.value - x.value) || first(y) - first(x) || x.rank - y.rank)
    .slice(0, TOP);
}

/** Everything about the benchmark last pointed at, beside the directory: what it is, who leads it, how good it is and why, and the ways out to its page and its own site. */
export function BenchmarkCard({
  x,
  onAdd,
}: {
  x: DirectoryItem;
  /** Puts it in the visitor's mix; absent where it cannot be weighted. */ onAdd?: () => void;
}) {
  return (
    <article className="bench-card" data-benchmark-card={x.id}>
      <header>
        <h2>
          <Link href={benchmarkPath(x.id) as "/"}>{x.name}</Link>
        </h2>
        <BenchmarkStar key={x.id} id={x.id} name={x.name} count={x.stars} />
      </header>
      <p className="bench-meta">
        {x.url && (
          <a href={x.url} target="_blank" rel="noreferrer" title={x.url}>
            <Favicon key={x.host} host={x.host} sourceId={x.sourceId} />
            {x.host}
            <IconArrowUpRight size={13} stroke={1.6} aria-hidden />
          </a>
        )}
        <span>{categoriesOf(x).slice(0, 2).map(categoryName).join(", ")}</span>
      </p>
      <p className="bench-about">{x.description}</p>
      <TopModels x={x} />
      <section aria-label="Quality">
        <h3>
          Quality <b>{Math.round(x.quality)}</b>
          {x.recommended && (
            <span title={RECOMMENDED_TIP}>
              <IconRosetteDiscountCheckFilled size={15} aria-hidden />
              {RECOMMENDED_NAME}
            </span>
          )}
          <Link href="/benchmarks/methodology" aria-label="How quality works" title="How quality works">
            <IconInfoCircle size={16} stroke={1.6} aria-hidden />
          </Link>
        </h3>
        <dl>
          {QUALITY_FACTORS.map((f) => (
            <div key={f.id} title={`${f.ask} ${x.factors[f.id] ?? 50} of 100.`}>
              <dt>{f.name}</dt>
              <dd>{part(x, f.id)}</dd>
            </div>
          ))}
        </dl>
      </section>
      <footer>
        <Link href={benchmarkPath(x.id) as "/"} className="rank-btn">
          Full leaderboard
        </Link>
        {onAdd && (
          <button type="button" className="btn-quiet" onClick={onAdd}>
            <IconPlus size={15} stroke={1.8} aria-hidden />
            Add to mix
          </button>
        )}
      </footer>
    </article>
  );
}

/** The best on it, from the same numbers the search bar answers with, so the page itself carries none of them. */
function TopModels({ x }: { x: DirectoryItem }) {
  const { catalog, failed } = useCatalog(),
    color = useLabColor(),
    board = catalog && benchmarkOf(catalog, x.id)?.board;
  if (!x.leader) return null;
  const rows = catalog && board ? topOf(catalog, board, x.leader) : [],
    max = Math.max(...rows.map((r) => r.value), 1e-9),
    full = board?.unit === "percent" && !board.lower ? Math.max(100, max) : max;
  const hue = (lab: string) => catalog?.colors.get(lab),
    facts = [
      `${x.models} model${x.models === 1 ? "" : "s"}`,
      ...(x.uses ? [`in ${x.uses} published ${x.uses === 1 ? "mix" : "mixes"}`] : []),
      ...(x.lastUpdated ? [`updated ${dateWords(x.lastUpdated)}`] : []),
    ];
  return (
    <section aria-label="Top models" aria-busy={(!catalog && !failed) || undefined}>
      <ol className="bench-best">
        {board ? (
          rows.map((r) => (
            <li key={r.name}>
              <LabLogo lab={r.labId} name={r.name} color={hue(r.labId)} size={16} />
              <span>{r.name}</span>
              <i aria-hidden="true">
                <b
                  style={{ width: `${Math.max(1, (r.value / full) * 100)}%`, background: color(r.labId, hue(r.labId)) }}
                />
              </i>
              <b>{boardText(board, r.value)}</b>
            </li>
          ))
        ) : catalog || failed ? (
          <li>
            <LabLogo lab={x.leader.labId} name={x.leader.name} color={x.leader.color} size={16} />
            <span>{x.leader.name}</span>
          </li>
        ) : (
          Array.from({ length: Math.min(TOP, x.models) }, (_, i) => <li key={i} className="load-bar" />)
        )}
      </ol>
      <p>{facts.join(", ")}</p>
    </section>
  );
}
