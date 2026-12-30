import Link from "next/link";
import { LabLogo } from "@/components/LabLogo";
import { benchmarkPath } from "@/lib/benchmark-slug";
import type { RelatedBenchmark } from "@/lib/related-benchmarks";
import "./related-benchmarks.css";

/** The next boards to open from this one: the same kind of test, with who leads it. */
export function RelatedBenchmarks({ items, category }: { items: RelatedBenchmark[]; category: string }) {
  if (!items.length) return null;
  return (
    <section className="related-boards">
      <h2 className="text-[22px] sm:text-[26px]">More in {category}</h2>
      <ul>
        {items.map((x) => (
          <li key={x.id}>
            <Link href={benchmarkPath(x.id) as "/"} prefetch={false}>
              <span className="related-name">{x.name}</span>
              <span className="related-leader">
                <LabLogo lab={x.leader.labId} name="" color={x.leader.color} size={16} />
                <span>{x.leader.name}</span>
                <span className="num">{x.leader.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
