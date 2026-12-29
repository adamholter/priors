/** What both methodology pages share: the switch between them (they read as one set), the page title, and the fold that keeps detail closed. */
import { IconArrowRight } from "@tabler/icons-react";
import Link from "next/link";
import type { ReactNode } from "react";
import "./scoring-figures.css";
import "./methodology.css";

export type PageId = "scoring" | "benchmarks";
const PAGES: { id: PageId; name: string; href: "/methods/scoring" | "/benchmarks/methodology" }[] = [
  { id: "scoring", name: "Scoring methods", href: "/methods/scoring" },
  { id: "benchmarks", name: "Benchmark scores", href: "/benchmarks/methodology" },
];

export function Head({ page, title, children }: { page: PageId; title: string; children?: ReactNode }) {
  return (
    <header className="mth-head">
      <div className="mth-top">
        <nav className="mth-switch" aria-label="Methodology pages">
          {PAGES.map((p) => (
            <Link key={p.id} href={p.href} prefetch={false} aria-current={p.id === page ? "page" : undefined}>
              {p.name}
            </Link>
          ))}
        </nav>
        <Link href={page === "scoring" ? "/builder" : "/benchmarks"} prefetch={false} className="mth-back">
          {page === "scoring" ? "Rankings" : "Benchmarks"}
          <IconArrowRight size={16} stroke={1.6} aria-hidden="true" />
        </Link>
      </div>
      <h1>{title}</h1>
      {children}
    </header>
  );
}

export function Fold({
  title,
  children,
  open,
  id,
}: {
  title: ReactNode;
  children: ReactNode;
  open?: boolean;
  id?: string;
}) {
  return (
    <details className="mth-fold" open={open} id={id}>
      <summary className="disclosure">{title}</summary>
      <div className="mth-fold-body">{children}</div>
    </details>
  );
}
export const Folds = ({ children }: { children: ReactNode }) => <div className="mth-folds">{children}</div>;
