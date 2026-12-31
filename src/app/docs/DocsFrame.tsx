"use client";
import { IconMenu2, IconX } from "@tabler/icons-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Lang } from "./parts";
import { GROUPS, OLD_SECTIONS, TOPICS, topicPath } from "./topics";

const START = { path: "/docs" as Route, name: "Start here" };
const PAGES = [START, ...TOPICS.map((t) => ({ path: topicPath(t.id), name: t.name }))];

/** The side menu, and the language picked for snippets, which both hold from page to page. */
export function DocsFrame({ children }: { children: ReactNode }) {
  const path = usePathname(),
    router = useRouter(),
    lang = useState("curl"),
    [menu, setMenu] = useState(false),
    at = Math.max(
      0,
      PAGES.findIndex((p) => p.path === path),
    ),
    before = PAGES[at - 1],
    after = PAGES[at + 1];
  useEffect(() => {
    const to = OLD_SECTIONS[location.hash.slice(1)];
    if (to) router.replace(topicPath(to));
  }, [router]);
  const link = (p: { path: Route; name: string }) => (
    <Link
      key={p.path}
      href={p.path}
      aria-current={p.path === PAGES[at].path ? "page" : undefined}
      onClick={() => setMenu(false)}
    >
      {p.name}
    </Link>
  );
  return (
    <Lang.Provider value={lang}>
      <div className="dx-ref">
        <button type="button" className="dx-menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          {menu ? <IconX size={18} aria-hidden="true" /> : <IconMenu2 size={18} aria-hidden="true" />}
          {PAGES[at].name}
        </button>
        <nav className="dx-nav" data-open={menu || undefined} aria-label="Docs">
          <div>{link(START)}</div>
          {GROUPS.map((g) => (
            <div key={g.name}>
              <h2>{g.name}</h2>
              {g.topics.map((t) => link({ path: topicPath(t.id), name: t.name }))}
            </div>
          ))}
        </nav>
        <div className="dx-body">
          {children}
          <div className="dx-next">
            {before ? <Link href={before.path}>← {before.name}</Link> : <span />}
            {after && <Link href={after.path}>{after.name} →</Link>}
          </div>
        </div>
      </div>
    </Lang.Provider>
  );
}
