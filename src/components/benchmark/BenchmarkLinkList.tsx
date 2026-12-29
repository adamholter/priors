import { categoryName, categoryOrder } from "@/data/categories";
import { primaryBenchmark } from "@/lib/benchmark-seo";
import { benchmarkPath } from "@/lib/benchmark-slug";
import type { DirectoryItem } from "./BenchmarkDirectory";

/** The directory as a search engine gets it: every benchmark it lists, with its link, leader and description, and no controls. */
export function BenchmarkLinkList({ items }: { items: DirectoryItem[] }) {
  const groups = Map.groupBy(
    items.filter((x) => primaryBenchmark(items, x) === x),
    (x) => x.category,
  );
  return (
    <div className="mx-auto max-w-[1100px] px-5 sm:px-8 py-10">
      <h1>Benchmarks</h1>
      {[...groups]
        .sort(([a], [b]) => categoryOrder(a) - categoryOrder(b))
        .map(([category, list]) => (
          <section key={category}>
            <h2>{categoryName(category)}</h2>
            <ul>
              {list.map((x) => (
                <li key={x.id}>
                  <a href={benchmarkPath(x.id)}>{x.name}</a>
                  {x.leader ? ` ${x.leader.name} leads ${x.models} model${x.models === 1 ? "" : "s"}. ` : " "}
                  {x.description}
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}
