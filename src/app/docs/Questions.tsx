"use client";
import { IconPlus } from "@tabler/icons-react";
import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { DATASET, endpoint, TOPIC_NAMES } from "./content";
import { Connect } from "./clients";
import { Answer, Code, useCall, useHook, useLive } from "./parts";
import { topicPath } from "./topics";

const More = ({ to, children }: { to: string; children: ReactNode }) => (
  <p className="dx-links">
    <Link href={topicPath(to)}>{children}</Link>
  </p>
);
/** A call with its live answer as a table, and a few values to try. */
function Recipe({ id, pick }: { id: string; pick?: { name: string; of: string[] } }) {
  const e = endpoint(id)!,
    call = useCall(e),
    live = useLive(call.path);
  return (
    <>
      {pick && (
        <div className="dx-chips" role="group" aria-label={pick.name}>
          {pick.of.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={call.values[pick.name] === v}
              onClick={() => call.set(pick.name, v)}
            >
              {v}
            </button>
          ))}
        </div>
      )}
      <div className="dx-live" aria-busy={live.busy} tabIndex={0} role="region" aria-label="Answer">
        <Answer e={e} live={live} view="table" />
      </div>
      <Code of={call.code} />
      <More to={id}>Every setting and field</More>
    </>
  );
}
function Tell() {
  const { form, code } = useHook();
  return (
    <>
      {form}
      <Code of={code} />
      <More to="webhooks">How webhooks work</More>
    </>
  );
}
const ASKS: [string, string, () => ReactNode][] = [
  ["model", "Which model should I use?", () => <Recipe id="top" pick={{ name: "topic", of: TOPIC_NAMES }} />],
  ["plan", "Which subscription is worth it?", () => <Recipe id="subsidies" />],
  ["tell", "Can it tell me when something changes?", () => <Tell />],
  [
    "agent",
    "How do I use it from my agent?",
    () => (
      <>
        <Connect />
        <More to="tools">Everything your agent can do with it</More>
      </>
    ),
  ],
  [
    "scores",
    "How did every model score on a benchmark?",
    () => <Recipe id="benchmarks" pick={{ name: "id", of: ["simplebench", "arc-agi-3", "terminal-bench-4"] }} />,
  ],
  [
    "one",
    "What did one model score on everything?",
    () => <Recipe id="models" pick={{ name: "id", of: ["claude-opus-5.6", "gpt-6.3-astra", "gemini-4-neon"] }} />,
  ],
  [
    "copy",
    "Can I keep a copy of all of it?",
    () => (
      <>
        <Code of={DATASET} />
        <More to="dataset">What is in the file</More>
      </>
    ),
  ],
];
const LINKS: [string, string][] = [
  ["terminal", "Is there a command for the terminal?"],
  ["import", "Can I add my own benchmark?"],
];

const onHash = (cb: () => void) => {
  addEventListener("hashchange", cb);
  return () => removeEventListener("hashchange", cb);
};
/** Starts from what somebody came to do. One question open at a time, and `/docs#plan` opens on that one. */
export function Questions() {
  const hash = useSyncExternalStore(
      onHash,
      () => location.hash.slice(1),
      () => "",
    ),
    [picked, setPicked] = useState<string | null>(),
    open = picked === undefined ? (ASKS.some(([id]) => id === hash) ? hash : "model") : picked;
  const pick = (id: string) => {
    setPicked(open === id ? null : id);
    history.replaceState(history.state, "", open === id ? "/docs" : `#${id}`);
  };
  return (
    <>
      {ASKS.map(([id, ask, body]) => (
        <section key={id} id={id} data-open={open === id || undefined}>
          <h2>
            <button type="button" aria-expanded={open === id} onClick={() => pick(id)}>
              {ask}
              <IconPlus size={22} stroke={1.5} aria-hidden="true" />
            </button>
          </h2>
          {open === id && <div className="dx-stack">{body()}</div>}
        </section>
      ))}
      {LINKS.map(([to, ask]) => (
        <section key={to}>
          <h2>
            <Link href={topicPath(to)}>
              {ask}
              <span aria-hidden="true">→</span>
            </Link>
          </h2>
        </section>
      ))}
    </>
  );
}
