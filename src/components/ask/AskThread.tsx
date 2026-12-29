"use client";
import { useEffect, useRef } from "react";
import {
  IconAdjustmentsHorizontal,
  IconChartBar,
  IconCheck,
  IconEye,
  IconListDetails,
  IconPalette,
  IconPhoto,
  IconScale,
  IconSearch,
  IconSparkles,
  IconStar,
  IconTable,
  IconZoomQuestion,
} from "@tabler/icons-react";
import { readAsk } from "@/lib/ask-read";
import type { Catalog } from "@/lib/search-catalog";
import { AssistantAnswer } from "../AssistantAnswer";
import { InlineAnswer } from "./answers";
import type { Assistant, MixView } from "./use-assistant";

/** An icon for each kind of step the agent reports (labels come from `stepLabel` in src/agent/tools.ts). */
const STEP_ICONS: [RegExp, typeof IconTable][] = [
  [/^Reading the data/, IconTable],
  [/^Reading your mix/, IconListDetails],
  [/^Drawing a chart/, IconChartBar],
  [/^Looking at your/, IconPhoto],
  [/^(Searching|Finding|Listing)/, IconSearch],
  [/^Comparing/, IconScale],
  [/^Looking at why/, IconZoomQuestion],
  [/^(Solving|Rebuilding|Testing)/, IconAdjustmentsHorizontal],
  [/highlight/i, IconStar],
  [/models to show|every model/i, IconEye],
  [/theme/i, IconPalette],
  [/^Applying/, IconCheck],
];
function Step({ text, live }: { text: string; live: boolean }) {
  const Icon = STEP_ICONS.find(([re]) => re.test(text))?.[1] ?? IconSparkles;
  return (
    <p className={live ? "is-live" : ""}>
      <Icon size={14} stroke={1.6} aria-hidden="true" />
      <span>
        {text}
        {live ? "…" : ""}
      </span>
    </p>
  );
}

/** The conversation, in the bar's own panel: the agent's answers with their charts and changes, and the ones the bar gave by itself. */
export function AskThread({
  chat,
  catalog,
  ask,
}: {
  chat: Assistant;
  catalog: Catalog | null;
  ask: (text: string) => void;
}) {
  const { turns, steps, busy } = chat,
    box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo({
      top: box.current.scrollHeight,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [turns.length, steps.length]);
  return (
    <div ref={box} className="ask-thread ph-no-capture">
      {turns.map((t, i) =>
        t.role === "user" ? (
          <div key={i} className="ask-user">
            {t.thumbs?.map((src, k) => (
              <img key={k} src={src} alt="Attached picture" />
            ))}
            <p>{t.content}</p>
            {t.files?.map((f) => (
              <small key={f} className="cap">
                {f}
              </small>
            ))}
          </div>
        ) : (
          <div key={i} className={`assistant-reply ${t.error ? "is-error" : ""}`}>
            {t.error ? (
              <p>{t.content}</p>
            ) : t.local && catalog ? (
              <InlineAnswer read={readAsk(t.local, catalog)} catalog={catalog} />
            ) : (
              <AssistantAnswer text={t.content} charts={t.charts} highlight={chat.highlight} />
            )}
            {t.view && <Diff view={t.view} />}
            {t.question && <p className="assistant-question">{t.question}</p>}
            {(t.suggestions?.length || t.undo) && (
              <div className="assistant-actions">
                {t.suggestions?.map((s) => (
                  <button key={s} type="button" className="text-control" disabled={busy} onClick={() => ask(s)}>
                    {s}
                  </button>
                ))}
                {t.undo && (
                  <button
                    type="button"
                    className="text-control ml-auto"
                    disabled={t.undone || busy || i !== turns.length - 1}
                    onClick={() => chat.undo(i)}
                  >
                    {t.undone ? "Undone" : "Undo"}
                  </button>
                )}
              </div>
            )}
          </div>
        ),
      )}
      {busy && (
        <div className="assistant-steps" role="status">
          {(steps.length ? steps : ["Thinking"]).map((s, i, a) => (
            <Step key={i} text={s} live={i === a.length - 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function Diff({ view }: { view: MixView }) {
  const moved = view.ranking.filter((r) => r.was !== r.rank).slice(0, 6);
  const rows = [
    ...view.benchmarks
      .filter((b) => Math.abs(b.share - b.was) >= 0.5)
      .map((b) => ({ id: b.id, name: b.name, was: b.was, now: b.share })),
    ...(view.removed ?? []).map((b) => ({ id: b.id, name: b.name, was: b.was, now: 0 })),
  ];
  const max = Math.max(1, ...rows.flatMap((r) => [r.was, r.now]));
  return (
    <div className="assistant-diff">
      {moved.length > 0 && (
        <div>
          <span className="cap">Ranking</span>
          {moved.map((r) => (
            <p key={r.model}>
              <span className="num w-7 inline-block">#{r.rank}</span>
              {r.model}
              <span className={`num ml-2 ${r.was == null ? "text-grey" : r.was > r.rank ? "is-up" : "is-down"}`}>
                {r.was == null ? "new" : r.was > r.rank ? `↑${r.was - r.rank}` : `↓${r.rank - r.was}`}
              </span>
            </p>
          ))}
        </div>
      )}
      {rows.length > 0 && (
        <div>
          <span className="cap">Mix · {view.movedFromOriginal}% of weight moved</span>
          {rows.map((r) => (
            <ShareChange key={r.id} {...r} max={max} />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * One benchmark's share change on a shared scale. The part that stayed is solid; a gain extends past a
 * tick marking the old share; a loss leaves a dashed outline where the share used to reach.
 */
function ShareChange({ name, was, now, max }: { name: string; was: number; now: number; max: number }) {
  const pct = (v: number) => `${(v / max) * 100}%`,
    keep = Math.min(was, now),
    d = now - was;
  return (
    <p className="share-change" title={`${name}: ${was ? `${was}%` : "not in mix"} → ${now ? `${now}%` : "removed"}`}>
      <span className="share-name">{name}</span>
      <span className="share-bar" aria-hidden="true">
        <i className="share-keep" style={{ width: pct(keep) }} />
        {d > 0 && <i className="share-gain" style={{ left: pct(keep), width: pct(d) }} />}
        {d < 0 && <i className="share-loss" style={{ left: pct(keep), width: pct(-d) }} />}
        {was > 0 && d > 0 && <i className="share-was" style={{ left: pct(was) }} />}
      </span>
      <span className={`num share-delta ${d > 0 ? "is-up" : "is-down"}`}>
        {!was ? "new" : !now ? "out" : `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}`}
      </span>
    </p>
  );
}
