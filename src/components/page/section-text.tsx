"use client";
import { createContext, useContext, useState } from "react";
import type { Snapshot } from "@/data/types";
import type { Section } from "../../../convex/validators";
import { BenchmarkTable } from "./BenchmarkTable";
import { InlineText } from "./PageEdit";

/** One section, whether its owner is editing it, and how an edit is saved. */
export interface SectionProps {
  section: Section;
  editing: boolean;
  patchSection: (id: string, patch: Partial<Section>) => void;
}

/** The page's sections as they are now, for the title field inside a section that keeps its last drawing. */
export const SectionsContext = createContext<Section[]>([]);
function SectionTitle({
  id,
  placeholder,
  onChange,
}: {
  id: string;
  placeholder: string;
  onChange: (v: string) => void;
}) {
  return (
    <InlineText
      editing
      label="Section title"
      value={useContext(SectionsContext).find((s) => s.id === id)?.title ?? ""}
      placeholder={placeholder}
      onChange={onChange}
    />
  );
}

/** A section's title: the owner's own, or `title`. */
export function Heading({
  section,
  editing,
  patchSection,
  title,
  className,
}: SectionProps & { title: string; className: string }) {
  return (
    <h2 className={className}>
      {editing ? (
        <SectionTitle
          id={section.id}
          placeholder={title}
          onChange={(title) => patchSection(section.id, { title: title || undefined })}
        />
      ) : (
        (section.title ?? title)
      )}
    </h2>
  );
}

export function TextSection(head: SectionProps) {
  const { section: s, editing, patchSection } = head;
  return (
    <section className="max-w-[68ch]">
      {(s.title || editing) && (
        <Heading {...head} title="Title (optional)" className="text-[21px] sm:text-[24px] mb-3" />
      )}
      {editing ? (
        <InlineText
          editing
          multiline
          label="Text"
          value={s.body ?? ""}
          placeholder="Write something."
          className="text-[15.5px] leading-[1.7] w-full"
          onChange={(body) => patchSection(s.id, { body })}
        />
      ) : (
        <p className="text-[15.5px] leading-[1.7] text-ink-2 whitespace-pre-wrap">{s.body}</p>
      )}
    </section>
  );
}

export function LinksSection({ accent, title, ...props }: SectionProps & { accent: string; title: string }) {
  const { section: s, editing, patchSection } = props,
    head = { ...props, title };
  return (
    <section>
      <Heading {...head} className="text-[21px] sm:text-[24px] mb-3" />
      {editing ? (
        <LinksField links={s.links ?? []} onChange={(links) => patchSection(s.id, { links })} />
      ) : (
        <ul className="grid gap-1.5 text-[14px]">
          {s.links?.map((l) => (
            <li key={l.url}>
              <a href={l.url} target="_blank" rel="noreferrer" style={{ color: accent }}>
                {l.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function BenchmarkSection({ snapshot, title, ...props }: SectionProps & { snapshot: Snapshot; title: string }) {
  const { section: s, editing, patchSection } = props,
    head = { ...props, title };
  return (
    <section className="chart-panel min-w-0 max-w-[1100px]">
      <Heading {...head} className="text-[21px] sm:text-[24px] mb-3" />
      {editing && (
        <select
          className="inp mb-3"
          aria-label="Benchmark"
          value={s.benchmarkId ?? ""}
          onChange={(e) => patchSection(s.id, { benchmarkId: e.target.value || undefined })}
        >
          <option value="">Choose a benchmark</option>
          {snapshot.benchmarks.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      )}
      {s.benchmarkId && <BenchmarkTable snapshot={snapshot} benchmarkId={s.benchmarkId} />}
    </section>
  );
}

const linkLines = (links: { label: string; url: string }[]) => links.map((l) => `${l.label} ${l.url}`).join("\n");
/** The links as text. What was typed stays as typed while it still reads as these links; anything else (an undo) shows the links themselves. */
function LinksField({
  links,
  onChange,
}: {
  links: { label: string; url: string }[];
  onChange: (links: { label: string; url: string }[]) => void;
}) {
  const [typed, setTyped] = useState(""),
    saved = linkLines(links);
  return (
    <InlineText
      editing
      multiline
      label="Links, one per line: label then URL"
      value={linkLines(parseLinks(typed)) === saved ? typed : saved}
      placeholder="My blog https://example.com"
      className="text-[14px] w-full"
      onChange={(v) => {
        setTyped(v);
        onChange(parseLinks(v));
      }}
    />
  );
}

/** "Label URL" per line; a bare URL is its own label. */
function parseLinks(text: string) {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/\s+/);
      const url = parts.pop()!;
      return { label: parts.join(" ") || url, url };
    });
}
