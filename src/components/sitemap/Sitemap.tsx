"use client";
/** `/sitemap`: every page as a real screenshot of it, grouped by what you came to do, then every benchmark by category and every lab. */
import Link from "next/link";
import { useState } from "react";
import { LabLogo } from "@/components/LabLogo";
import { MAP_GROUPS, SHOT_SIZE, SHOT_THEMES, shotSrc } from "./pages";
import "./sitemap.css";

export interface SitemapData {
  categories: { id: string; name: string; list: { href: string; name: string }[] }[];
  labs: { id: string; name: string; color: string; href: string }[];
  benchmarks: number;
}

/** The page's own screenshot, in the theme showing (CSS picks one, so a lazy image in the other theme is never fetched). */
function Shot({ name }: { name: string }) {
  return (
    <span className="sm-shot">
      {SHOT_THEMES.map((t) => (
        <img
          key={t}
          className={`sm-${t}`}
          src={shotSrc(name, t)}
          alt=""
          width={SHOT_SIZE.w}
          height={SHOT_SIZE.h}
          loading="lazy"
          decoding="async"
        />
      ))}
    </span>
  ); // eslint-disable-line @next/next/no-img-element
}

export function Sitemap({ d }: { d: SitemapData }) {
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (id: string) => {
    const next = open === id ? null : id;
    setOpen(next);
    // The list opens under every category: on a phone that is below the fold, so bring its top into view.
    if (next)
      requestAnimationFrame(() => {
        const el = document.getElementById(`sm-cat-${next}`);
        if (el && el.getBoundingClientRect().top > innerHeight - 120)
          el.scrollIntoView({
            block: "start",
            behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
          });
      });
  };
  return (
    <div className="sm">
      <h1>Sitemap</h1>
      {MAP_GROUPS.map((g) => (
        <nav key={g.id} aria-label={g.title} className={`sm-block sm-group g-${g.id}`}>
          <h2>{g.title}</h2>
          <ul>
            {g.pages.map((p) => (
              <li key={p.href}>
                <Link href={p.href as "/"} prefetch={false} className="sm-card">
                  <Shot name={p.shot} />
                  <span className="sm-name">
                    <p.icon size={19} stroke={1.6} aria-hidden="true" />
                    {p.label}
                  </span>
                </Link>
                {p.under && (
                  <ul className="sm-under">
                    {p.under.map((u) => (
                      <li key={u.href}>
                        <Link href={u.href as "/"} prefetch={false}>
                          <u.icon size={16} stroke={1.5} aria-hidden="true" />
                          {u.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </nav>
      ))}
      <section className="sm-block" aria-labelledby="sm-benchmarks">
        <h2 id="sm-benchmarks">
          Benchmarks<small>{d.benchmarks}</small>
        </h2>
        <ul className="sm-cats">
          {d.categories.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                aria-expanded={open === c.id}
                aria-controls={`sm-cat-${c.id}`}
                onClick={() => toggle(c.id)}
              >
                <span>{c.name}</span>
                <b>{c.list.length}</b>
              </button>
            </li>
          ))}
        </ul>
        {/* Every list is in the page, so every benchmark link is in the HTML; the open one shows. */}
        {d.categories.map((c) => (
          <section key={c.id} id={`sm-cat-${c.id}`} className="sm-list" aria-label={c.name} hidden={open !== c.id}>
            <h3>{c.name}</h3>
            <ul>
              {c.list.map((b) => (
                <li key={b.href}>
                  <Link href={b.href as "/"} prefetch={false}>
                    {b.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>
      <section className="sm-block" aria-labelledby="sm-labs">
        <h2 id="sm-labs">
          Labs<small>{d.labs.length}</small>
        </h2>
        <ul className="sm-labs">
          {d.labs.map((l) => (
            <li key={l.id}>
              <Link href={l.href as "/"} prefetch={false}>
                <LabLogo lab={l.id} name={l.name} color={l.color} size={28} />
                <span>{l.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
