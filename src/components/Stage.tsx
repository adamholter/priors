import Link from "next/link";
import type { ReactNode } from "react";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import type { SiteId } from "./site-places";
import "./stage.css";

/** The small pages' layout: one task, front and center. A centered title, then one large surface to act on. */
export function Stage({
  title,
  lead,
  back,
  current,
  wide,
  account,
  footer = true,
  children,
}: {
  title: string;
  lead?: ReactNode;
  /** The page this one came from. */ back?: { href: "/tools"; label: string };
  current?: SiteId;
  wide?: boolean;
  account?: boolean;
  footer?: boolean;
  children: ReactNode;
}) {
  return (
    <main className="stg min-h-screen">
      <SiteHeader current={current} account={account} />
      <div className={`stg-wrap${wide ? " is-wide" : ""}`}>
        <header className="stg-head">
          {back && (
            <Link href={back.href} transitionTypes={["nav-back"]} className="tools-back stg-back">
              ← {back.label}
            </Link>
          )}
          <h1>{title}</h1>
          {lead && <p>{lead}</p>}
        </header>
        {children}
      </div>
      {footer && <SiteFooter />}
    </main>
  );
}
