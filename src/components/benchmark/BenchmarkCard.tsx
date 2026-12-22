"use client";
import Link from "next/link";
import { IconArrowUpRight, IconPlus, IconRosetteDiscountCheck, IconTrophy } from "@tabler/icons-react";
import { categoriesOf, categoryName } from "@/data/categories";
import { QUALITY_FACTORS, RECOMMENDED_NAME, RECOMMENDED_TIP, type QualityFactorId } from "@/onboarding/quality";
import { boardText, dateWords, leadersOf } from "@/lib/ask-answers";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { benchmarkOf } from "@/lib/search-catalog";
import { LabLogo } from "@/components/LabLogo";
import { useCatalog } from "@/components/ask/catalog-load";
import { useLabColor } from "@/components/chart/echarts";
import { BenchmarkStar } from "./BenchmarkStar";
import { Favicon, Quality, TEST_SET_NAME, type DirectoryItem } from "./BenchmarkDirectory";

const TOP = 5;

/** A quality part in the fewest words: the fact where it has one (the date, the wait for a new model), else its score. */
function part(x: DirectoryItem, id: QualityFactorId): string {
  if (id === "testSet") return TEST_SET_NAME[x.testSet];
  if (id === "recency" && x.released) return dateWords(x.released);
  if (id === "frontier" && x.addDays != null) return x.addDays === 0 ? "0 days" : `${x.addDays} day${x.addDays === 1 ? "" : "s"}`;
  return x.factors[id] == null ? "Unknown" : String(x.factors[id]);
}

/** Everything about the benchmark last pointed at, beside the directory: what it is, how good it is and why, today's leaders, and the ways out to its page and its own site. */
export function BenchmarkCard({ x, onAdd }: { x: DirectoryItem; /** Puts it in the visitor's mix; absent where it cannot be weighted. */ onAdd?: (x: DirectoryItem) => void }) {
  return <article className="bench-card" data-benchmark-card={x.id}>
    <header>
      <h2><Link href={benchmarkPath(x.id) as "/"}>{x.name}</Link></h2>
      <BenchmarkStar key={x.id} id={x.id} name={x.name} count={x.stars} />
    </header>
    <p className="bench-card-meta cap"><span>{categoriesOf(x).slice(0, 3).map(categoryName).join(", ")}</span>{x.recommended && <span className="bench-card-rec" title={RECOMMENDED_TIP}><IconRosetteDiscountCheck size={14} stroke={1.6} aria-hidden="true" />{RECOMMENDED_NAME}</span>}{x.superseded && <span>Older version</span>}</p>
    <p className="bench-card-about">{x.description}</p>
    <div className="bench-card-links">
      <Link href={benchmarkPath(x.id) as "/"} className="rank-btn">Open on Priors</Link>
      {x.url && <a href={x.url} target="_blank" rel="noreferrer" className="btn-quiet" title={x.url}><Favicon key={x.host} host={x.host} sourceId={x.sourceId} /><span>{x.host}</span><IconArrowUpRight size={14} stroke={1.6} aria-hidden="true" /></a>}
    </div>
    <section aria-label="Quality">
      <h3><span>Quality</span><Quality v={x.quality} /></h3>
      <dl className="bench-card-parts">{QUALITY_FACTORS.map((f) => <div key={f.id} title={`${f.ask} ${x.factors[f.id] ?? 50} of 100.`}><dt>{f.name}</dt><dd>{part(x, f.id)}</dd><i aria-hidden="true"><b style={{ width: `${x.factors[f.id] ?? 0}%` }} /></i></div>)}</dl>
    </section>
    <Leaders x={x} />
    <footer className="cap"><span>{x.models} models measured{x.uses > 0 && `, in ${x.uses} published ${x.uses === 1 ? "mix" : "mixes"}`}{x.lastUpdated && <><br />Updated {dateWords(x.lastUpdated)}</>}</span>
      {onAdd && <button type="button" className="btn-quiet" onClick={() => onAdd(x)}><IconPlus size={14} stroke={1.8} aria-hidden="true" />Add to mix</button>}</footer>
  </article>;
}

/** Today's best on it, from the same numbers the search bar answers with, so the page itself carries none of them. */
function Leaders({ x }: { x: DirectoryItem }) {
  const { catalog, failed } = useCatalog(), color = useLabColor(), b = catalog && benchmarkOf(catalog, x.id), board = b?.board;
  const rows = catalog && board ? leadersOf(catalog, board) : [], max = Math.max(...rows.map((r) => r.value), 1e-9), full = board?.unit === "percent" && !board.lower ? Math.max(100, max) : max;
  if ((catalog || failed) && !rows.length) return x.leader ? <section aria-label="Top model"><h3><span>Top model</span></h3><p className="bench-card-none"><LabLogo lab={x.leader.labId} name={x.leader.name} color={x.leader.color} size={16} />{x.leader.name}</p></section> : null;
  return <section aria-label="Top models" aria-busy={!catalog || undefined}>
    <h3><span>Top models</span><IconTrophy size={14} stroke={1.6} aria-hidden="true" /></h3>
    <ol className="bench-card-top">{catalog ? rows.slice(0, TOP).map(({ model: m, value }) => <li key={m.id}>
      <LabLogo lab={m.labId} name={m.lab} color={catalog.colors.get(m.labId)} size={16} /><span>{m.name}</span><b className="num">{boardText(board!, value)}</b>
      <i aria-hidden="true"><b style={{ width: `${Math.max(1, (value / full) * 100)}%`, background: color(m.labId, catalog.colors.get(m.labId)) }} /></i>
    </li>) : Array.from({ length: TOP }, (_, i) => <li key={i} className="load-bar" />)}</ol>
  </section>;
}
