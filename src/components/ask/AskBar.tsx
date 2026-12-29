"use client";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  Fragment,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ClipboardEvent,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  IconAdjustmentsHorizontal,
  IconArrowsLeftRight,
  IconArrowUp,
  IconChartBar,
  IconChartDots,
  IconCornerDownLeft,
  IconDownload,
  IconEye,
  IconEyeOff,
  IconFileText,
  IconHistory,
  IconLayoutSidebarRight,
  IconListCheck,
  IconMessagePlus,
  IconPaperclip,
  IconPictureInPicture,
  IconPlus,
  IconSearch,
  IconSparkles,
  IconStar,
  IconUpload,
  IconX,
} from "@tabler/icons-react";
import { track } from "@/lib/analytics";
import { commandsFor, readVerb, showEverything, type Command, type Verb } from "@/lib/ask-commands";
import { wordsFor } from "@/lib/ask-answers";
import { readAsk, repaired, type Read } from "@/lib/ask-read";
import { authEnabled, useAuth } from "@/lib/auth";
import { benchmarkPath } from "@/lib/benchmark-slug";
import type { Catalog } from "@/lib/search-catalog";
import { completion, relaxed, type Answer, type Metric, type SearchModel, type Span } from "@/lib/search-needs";
import { stashReturn } from "@/lib/share";
import { decodeIndices } from "@/lib/url";
import type { IndexConfig } from "@/engine";
import { STAR_CAP } from "../chart/star-menu";
import { useLabColor } from "../chart/echarts";
import { removedBenchmarks, swapped } from "../RemovalToast";
import { metricText } from "@/lib/ask-answers";
import type { Icon } from "../SiteSearch";
import { Card, Facts, Leaders, listOf, ListRow, Mark } from "./answers";
import { ACCEPT, MAX_ATTACHMENTS, readAttachment, type Attachment } from "./attachments";
import { useCatalog } from "./catalog-load";
import { modelPath, useNameHits, type NameHit } from "./names";
import { useAskPage } from "./page-remote";
import { load, store, useAssistant } from "./use-assistant";
import "./ask.css";

// The conversation brings the charts with it, so it comes when there is one to show.
const AskThread = dynamic(() => import("./AskThread").then((m) => m.AskThread), { ssr: false });

/** Where a question waits while its writer signs in. */
export const DRAFT_KEY = "priors:ask-draft";
/** The size someone dragged the panel to beside the page. */
const SIZE_KEY = "priors:assistant-size";
type Size = { w: number; h: number };
const fit = (s: Size): Size => ({
  w: Math.round(Math.min(Math.max(s.w, 340), innerWidth - 40)),
  h: Math.round(Math.min(Math.max(s.h, 220), innerHeight - 40)),
});
/** How many answers show first when the same words also name something. */
const FIRST = 6;

type Row =
  | { kind: "model"; model: SearchModel; answer: Answer }
  | { kind: "hit"; hit: NameHit; detail?: boolean }
  | { kind: "command"; command: Command }
  | { kind: "fill"; query: string; model?: SearchModel; metric?: Metric; meta?: string; label?: string }
  | { kind: "go"; key: string; label: string; href: string; icon: Icon }
  | { kind: "more"; count: number }
  | { kind: "chat"; label: string }
  | { kind: "agent" };
const rowKey = (r: Row) =>
  r.kind === "model"
    ? `m:${r.model.id}`
    : r.kind === "hit"
      ? r.hit.key
      : r.kind === "command"
        ? r.command.key
        : r.kind === "fill"
          ? `f:${r.query}`
          : r.kind === "go"
            ? r.key
            : r.kind;
const VERB_ICON: Record<Verb, Icon> = {
  hide: IconEyeOff,
  only: IconEye,
  star: IconStar,
  add: IconPlus,
  rank: IconChartBar,
  remove: IconX,
};

/** The visitor's own mixes in this browser (the data page keeps them in `priors:indices`), else the default. */
function ownMix(defaultMix: string): IndexConfig {
  try {
    const saved = JSON.parse(localStorage.getItem("priors:indices") ?? "[]") as unknown;
    const own = Array.isArray(saved) ? decodeIndices(saved.filter((x): x is string => typeof x === "string")) : [];
    if (own.length) return own[0];
  } catch {
    /* storage blocked or damaged: the default */
  }
  return decodeIndices([defaultMix])[0];
}

/** Asks worth starting from, each with what it answers today. */
function starters(c: Catalog): Row[] {
  const top = c.models.filter((m) => m.rank && m.cost).sort((a, b) => a.rank! - b.rank!),
    [a] = top,
    b = top.find((m) => m.labId !== a?.labId);
  const asks: [string | undefined, Metric?][] = [
    ["fastest above 50", "speed"],
    [a && `cheaper than ${a.name}`, "cost"],
    ["best open model", "score"],
    ["best at coding", "cat:coding"],
  ];
  return [
    ...(a && b ? [{ kind: "fill" as const, query: `${a.name} vs ${b.name}`, meta: "Compare" }] : []),
    ...asks.flatMap(([query, metric]): Row[] => {
      const r = query ? readAsk(query, c) : undefined;
      return r?.kind === "list" && r.answer.rows.length
        ? [{ kind: "fill", query: query!, model: r.answer.rows[0], metric }]
        : [];
    }),
  ];
}

/** Typed into the empty box one at a time, in a fresh order each visit. With reduced motion they swap whole. */
const HINTS = [
  "Opus vs Astra",
  "cheaper than Opus",
  "fastest above 50",
  "why is Gemini so high?",
  "hide Google",
  "weight coding benchmarks more",
  "how fast is Neon",
  "best open model",
  "chart cost against score for the top 10",
  "who leads FrontierCode",
];
function useTypedHint(active: boolean): string {
  const [text, setText] = useState("");
  useEffect(() => {
    if (!active) return;
    const order = [...HINTS];
    for (let k = order.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [order[k], order[j]] = [order[j], order[k]];
    }
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let i = 0,
      n = 0,
      erasing = false,
      timer = 0;
    const tick = () => {
      const hint = order[i % order.length],
        wait = (ms: number) => {
          timer = window.setTimeout(tick, ms);
        };
      if (still) {
        setText(hint);
        i++;
        return wait(3200);
      }
      if (!erasing) {
        setText(hint.slice(0, ++n));
        if (n < hint.length) return wait(32 + Math.random() * 30);
        erasing = true;
        return wait(2000);
      }
      setText(hint.slice(0, --n));
      if (n > 0) return wait(14);
      erasing = false;
      i++;
      wait(350);
    };
    timer = window.setTimeout(tick, 1400);
    return () => {
      window.clearTimeout(timer);
      setText("");
    };
  }, [active]);
  return text;
}
const useMac = () =>
  useSyncExternalStore(
    () => () => {},
    () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent),
    () => true,
  );

export interface AskSignal {
  n: number;
  /** Opened with this already typed. */ text?: string;
  /** Send it on arrival: a question that waited for a sign-in. */ send?: boolean;
  /** Done at once, without opening: a button elsewhere on the site that changes the ranking. */ command?: Command;
}

/**
 * The site's one bar: search, answers and the agent. What can be worked out here is, on every keystroke (`readAsk`, `commandsFor`), and drawn above the
 * things found by name. Only a request, or a query nothing answers, goes to the agent, and its conversation runs in this same panel. When it
 * changes the ranking on screen the panel steps aside to the corner, so the change can be seen.
 */
export default function AskBar({
  signal,
  open,
  setOpen,
}: {
  signal: AskSignal;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const router = useRouter(),
    { catalog, failed } = useCatalog(open),
    page = useAskPage(),
    { isSignedIn, isLoaded } = useAuth(),
    mac = useMac(),
    color = useLabColor();
  const [q, setQ] = useState(""),
    [chatting, setChatting] = useState(false),
    [beside, setBeside] = useState(false),
    [all, setAll] = useState<string | null>(null);
  const [files, setFiles] = useState<Attachment[]>([]),
    [fileError, setFileError] = useState<string | null>(null),
    [dropping, setDropping] = useState(false),
    [menu, setMenu] = useState(false),
    [size, setSize] = useState<Size | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null),
    [sel, setSel] = useState({ q: "", at: 0 });
  const input = useRef<HTMLTextAreaElement>(null),
    picker = useRef<HTMLInputElement>(null),
    list = useRef<HTMLDivElement>(null),
    panel = useRef<HTMLDivElement>(null),
    was = useRef<HTMLElement | null>(null),
    lastQuery = useRef("");
  const openData = useCallback(() => router.push("/builder"), [router]);
  const chat = useAssistant({
    home: () => (catalog ? { config: ownMix(catalog.mix), date: catalog.date } : null),
    openData,
    onChanged: () => {
      setBeside(true);
      setOpen(true);
    },
  });
  const agent = authEnabled,
    close = useCallback(() => {
      setOpen(false);
      setMenu(false);
      // eslint-disable-next-line @typescript-eslint/no-unused-expressions
      was.current?.isConnected && was.current.focus({ preventScroll: true });
    }, [setOpen]);

  /* ---------- opening ---------- */
  const start = useEffectEvent((s: AskSignal) => {
    was.current =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null;
    setQ(s.text ?? "");
    setSel({ q: "", at: 0 });
    setChatting(!!s.send);
    setBeside(false);
    setMenu(false);
    setFiles([]);
    setFileError(null);
    lastQuery.current = "";
    if (s.send && s.text) void chat.send(s.text);
    track("site_search_opened", {});
  });
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!signal.command) start(signal);
  }, [signal]);
  useEffect(() => {
    if (open && !menu) {
      const f = requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
      return () => cancelAnimationFrame(f);
    }
  }, [open, signal, chatting, menu]);
  useEffect(() => {
    const s = load<Size>(SIZE_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (s?.w && s?.h) setSize(s);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(t);
  }, [toast]);

  /* ---------- what was typed ---------- */
  const query = q.trim(),
    hits = useNameHits(catalog, catalog ? repaired(q, catalog) : q);
  const ghost = catalog && !q.includes("\n") && q === q.trimStart() && query ? completion(q, catalog.models) : "";
  const read = useMemo((): Read | undefined => {
    if (!catalog || !query) return undefined;
    const own = readAsk(q, catalog),
      any = (r: Read) => r.kind !== "none" && !(r.kind === "list" && !r.answer.rows.length);
    if (!ghost || any(own) || own.talk) return own;
    // Half a word the box already offers to finish, and nothing found for it as it stands: it answers as the whole word, so typing never passes through "nothing matches".
    const whole = readAsk(q + ghost, catalog);
    return any(whole)
      ? {
          ...whole,
          spans: whole.spans
            .filter((s) => s.start < q.length)
            .map((s) => ({ start: s.start, end: Math.min(s.end, q.length) })),
        }
      : own;
  }, [q, query, ghost, catalog]);
  const commands = useMemo(
    () => (catalog && query ? [...showEverything(query), ...commandsFor(query, catalog, page ?? undefined)] : []),
    [catalog, query, page],
  );
  // A verb with something after it that nobody here can place ("hide the slow ones") is a request.
  const request = !!catalog && !commands.length && !!readVerb(repaired(query, catalog))?.noun;
  const strong = hits.find((h) => h.fit >= 3 && h.group !== "Actions");
  const answered = !!read && read.kind !== "none" && !(read.kind === "list" && !read.answer.rows.length);
  const talk =
    agent &&
    !!query &&
    !commands.length &&
    (files.length > 0 ||
      request ||
      (!!read?.talk && !strong) ||
      (!answered && !hits.length && !(read?.kind === "list")));
  const list_ =
    read?.kind === "list"
      ? read.answer
      : read?.kind === "versus" && read.ids.length > 2 && catalog
        ? listOf(read.ids, catalog, read.focus)
        : undefined;

  // Kept: four full searches, and the empty box draws again for every letter of its typed hint.
  const tries = useMemo(() => (catalog ? starters(catalog) : []), [catalog]);
  const rows: Row[] = [];
  if (catalog && !files.length && /^(?:compare|vs\.?|versus)$/i.test(query))
    rows.push(
      ...catalog.models
        .filter((m) => m.rank)
        .sort((a, b) => a.rank! - b.rank!)
        .slice(0, 8)
        .map((m) => ({
          kind: "fill" as const,
          query: `${m.name} vs `,
          label: m.name,
          model: m,
          metric: "score" as const,
        })),
    );
  else if (query && catalog && !files.length) {
    if (talk) rows.push({ kind: "agent" });
    rows.push(...commands.map((command) => ({ kind: "command" as const, command })));
    if (!commands.length && read && !request) {
      const others = hits.filter((h) => !(answered && h.group === "Models"));
      if (list_) {
        const n = talk ? 3 : others.length && all !== q ? FIRST : 99,
          short = list_.rows.length > n;
        rows.push(
          ...list_.rows
            .slice(0, short ? n : undefined)
            .map((model) => ({ kind: "model" as const, model, answer: list_ })),
        );
        if (short && !talk) rows.push({ kind: "more", count: list_.rows.length });
        if (!list_.rows.length && read.kind === "list")
          rows.push(
            ...relaxed(repaired(q, catalog), read.reading, catalog.models, catalog.labs).map((x) => ({
              kind: "fill" as const,
              query: x.query,
              meta: `${x.count} model${x.count === 1 ? "" : "s"}`,
            })),
          );
      } else if (read.kind === "versus" && read.open) {
        const a = catalog.byId.get(read.ids[0])!,
          half = query.split(/\s+/).at(-1)!.toLowerCase(),
          some = /^(?:vs\.?|versus|against|v|verses)$/.test(half) ? "" : half;
        rows.push(
          ...catalog.models
            .filter(
              (m) =>
                m.rank &&
                m.id !== a.id &&
                (!some || m.name.toLowerCase().includes(some) || m.lab.toLowerCase().startsWith(some)),
            )
            .sort((x, y) => Math.abs(x.rank! - (a.rank ?? 1)) - Math.abs(y.rank! - (a.rank ?? 1)))
            .slice(0, 7)
            .map((m) => ({
              kind: "fill" as const,
              query: `${a.name} vs ${m.name}`,
              label: m.name,
              model: m,
              metric: "score" as const,
            })),
        );
      } else if (read.kind === "versus")
        rows.push({
          kind: "go",
          key: "compare",
          label: "Open the full comparison",
          href: `${modelPath(read.ids[0])}/compare?with=${encodeURIComponent(read.ids[1])}`,
          icon: IconArrowsLeftRight,
        });
      else if (read.kind === "figure")
        rows.push({
          kind: "go",
          key: "model",
          label: `Open ${catalog.byId.get(read.id)!.name}`,
          href: modelPath(read.id),
          icon: IconChartBar,
        });
      else if (read.kind === "result" || read.kind === "board")
        rows.push({
          kind: "go",
          key: "board",
          label: `Open ${catalog.benchmarks.find((b) => b.id === read.board)?.name}`,
          href: benchmarkPath(read.board),
          icon: IconListCheck,
        });
      // Loose matches beside a real answer are noise.
      if (!(hits.loose && (answered || talk)) && !(read.kind === "versus"))
        rows.push(
          ...others
            .slice(0, answered || talk ? 6 : undefined)
            .map((hit, i) => ({ kind: "hit" as const, hit, detail: i === 0 && !answered && !talk && hit.fit >= 3 })),
        );
    }
    // A verb by itself, or half a comparison, is not a question yet.
    const half = readVerb(query)?.noun === "" || (read?.kind === "versus" && read.open);
    if (agent && !talk && !half) rows.push({ kind: "agent" });
  } else if (!query && !files.length) {
    const last = [...chat.turns].reverse().find((t) => t.role === "user");
    if (last) rows.push({ kind: "chat", label: last.content });
    rows.push(...tries);
    rows.push(...hits.map((hit) => ({ kind: "hit" as const, hit })));
  } else if (agent && files.length) rows.push({ kind: "agent" });
  const at = sel.q === q ? Math.min(sel.at, Math.max(0, rows.length - 1)) : 0,
    chosen = rows[at];

  /* ---------- doing it ---------- */
  const go = (href: string) => {
    setOpen(false);
    if (!toSection(href)) router.push(href as "/");
  };
  const fill = (text: string) => {
    setQ(text);
    setMenu(false);
    requestAnimationFrame(() => {
      const el = input.current;
      el?.focus({ preventScroll: true });
      el?.setSelectionRange(text.length, text.length);
    });
  };
  // Searches are counted with their words, so what people cannot find gets added. A question or request to the agent is a message: only its kind is counted, never what it says.
  const log = (picked?: string) => {
    if (query.length < 2) return;
    const words = query.toLowerCase().slice(0, 80),
      found = rows.filter((r) => r.kind !== "agent").length,
      message =
        chatting || request || files.length > 0 || !!read?.talk || picked === "Agent" || query.split(/\s+/).length > 5;
    lastQuery.current = words;
    track("site_search_query", {
      ...(message ? { message } : { query: words }),
      results: found,
      zero_results: !found,
      ...(hits.loose && { typo_match: true }),
      ...(read && { read: read.kind }),
      ...(picked && { picked }),
    });
  };
  /** Hands the words to the agent, after a sign-in if it takes one. */
  const askAgent = (text = q) => {
    const words = text.trim();
    if ((!words && !files.length) || chat.busy) return;
    if (isLoaded && !isSignedIn) {
      keepDraft(words);
      stashReturn();
      setOpen(false);
      router.push("/sign-in");
      return;
    }
    log("Agent");
    setChatting(true);
    setQ("");
    setFiles([]);
    setFileError(null);
    void chat.send(words, files);
  };
  const run = (c: Command) => {
    log("Command");
    let from: IndexConfig | undefined;
    const undo = () => {
      if (from) chat.restore(from);
      setToast(null);
    };
    // The data page has its own notice, with its own Undo, when some of a mix's benchmarks leave it.
    chat.apply(
      (now, p) => c.change(p)(now),
      (was, next, p, beside) => {
        from = was;
        if (
          p.handle ||
          beside ||
          swapped(was.weights, next.weights) ||
          !removedBenchmarks(was.weights, next.weights).length
        )
          setToast({ text: `${c.done}.`, undo });
      },
      c.verb === "rank",
    );
    if (chatting) setQ("");
    else setOpen(false);
  };
  const act = useEffectEvent((c: Command) => run(c));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (signal.command) act(signal.command);
  }, [signal]);
  const pick = (row: Row) => {
    if (row.kind === "agent") return askAgent();
    if (row.kind === "fill") return fill(row.query);
    if (row.kind === "more") return setAll(q);
    if (row.kind === "chat") return setChatting(true);
    if (row.kind === "command") return run(row.command);
    log(row.kind === "model" ? "Models" : row.kind === "go" ? "Answer" : row.hit.group);
    if (row.kind === "model") go(modelPath(row.model.id));
    else if (row.kind === "go") {
      if (row.key === "compare") track("compare_opened", { from: "search" });
      go(row.href);
    } else if (row.hit.run) {
      row.hit.run();
      setOpen(false);
    } else {
      if (row.hit.key === "a:support") track("support_clicked", { from: "search" });
      go(row.hit.href!);
    }
  };
  /** Enter in the conversation: an answer worked out here joins it, everything else is the agent's. */
  const reply = () => {
    if (commands[0]) return run(commands[0]);
    if (
      !files.length &&
      catalog &&
      read &&
      answered &&
      !read.talk &&
      !request &&
      !(read.kind === "versus" && read.open)
    ) {
      chat.answer(query, wordsFor(read, catalog));
      log("Answer");
      setQ("");
      return;
    }
    askAgent();
  };
  const onChart =
    list_?.rows.length && !talk
      ? () => {
          const ids = list_.rows.slice(0, STAR_CAP).map((m) => m.id);
          setOpen(false);
          chat.apply(
            (c) => ({ ...c, highlight: ids }),
            () => window.setTimeout(() => showChart("chart-tab-cost"), 120),
          );
        }
      : undefined;

  useEffect(() => {
    if (!open || !catalog || chatting || query.length < 2 || query.toLowerCase().slice(0, 80) === lastQuery.current)
      return;
    const t = window.setTimeout(() => log(), 900);
    return () => window.clearTimeout(t);
  }, [open, catalog, query, chatting]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- files ---------- */
  const addFiles = async (some: File[]) => {
    if (!some.length || !agent) return;
    setFileError(null);
    input.current?.focus({ preventScroll: true });
    const got = await Promise.all(some.slice(0, MAX_ATTACHMENTS).map(readAttachment)),
      bad = got.find((g) => "error" in g) as { error: string } | undefined;
    setFiles((f) => [...f, ...got.filter((g): g is Attachment => !("error" in g))].slice(0, MAX_ATTACHMENTS));
    setFileError(bad?.error ?? null);
  };
  const onPaste = (e: ClipboardEvent) => {
    const some = [...e.clipboardData.files];
    if (some.length) {
      e.preventDefault();
      void addFiles(some);
    }
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDropping(false);
    void addFiles([...e.dataTransfer.files]);
  };

  /* ---------- keys ---------- */
  const move = (by: number) => {
    const next = Math.max(0, Math.min(rows.length - 1, at + by));
    setSel({ q, at: next });
    requestAnimationFrame(() =>
      list.current?.querySelector(`[data-i="${next}"]`)?.scrollIntoView({ block: "nearest" }),
    );
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (menu) setMenu(false);
      else close();
      return;
    }
    if (e.target !== input.current || e.nativeEvent.isComposing) return;
    const el = input.current!,
      end = el.selectionStart === q.length && el.selectionEnd === q.length;
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && agent) {
      e.preventDefault();
      askAgent();
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (chatting) reply();
      else if (chosen) pick(chosen);
    } else if (ghost && end && !e.shiftKey && (e.key === "Tab" || e.key === "ArrowRight")) {
      e.preventDefault();
      setQ(q + ghost);
    } else if (!chatting && e.key === "ArrowDown" && (!q.includes("\n") || end)) {
      e.preventDefault();
      move(1);
    } else if (!chatting && e.key === "ArrowUp" && (!q.includes("\n") || at > 0)) {
      e.preventDefault();
      move(-1);
    }
  };

  /* ---------- size, beside the page ---------- */
  const startResize = (e: ReactPointerEvent<HTMLElement>, axis: { x: boolean; y: boolean }) => {
    const el = panel.current;
    if (!el || e.button !== 0) return;
    e.preventDefault();
    const r = el.getBoundingClientRect(),
      x0 = e.clientX,
      y0 = e.clientY,
      grip = e.currentTarget;
    grip.setPointerCapture(e.pointerId);
    let last: Size = { w: r.width, h: r.height };
    const drag = (ev: PointerEvent) => {
      last = fit({
        w: axis.x ? r.width + x0 - ev.clientX : r.width,
        h: axis.y ? r.height + y0 - ev.clientY : r.height,
      });
      setSize(last);
    };
    const up = () => {
      grip.removeEventListener("pointermove", drag);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
      store(SIZE_KEY, last);
    };
    grip.addEventListener("pointermove", drag);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
  };
  const keyResize = (e: KeyboardEvent) => {
    const d = { ArrowLeft: [24, 0], ArrowRight: [-24, 0], ArrowUp: [0, 24], ArrowDown: [0, -24] }[e.key],
      r = panel.current?.getBoundingClientRect();
    if (!d || !r) return;
    e.preventDefault();
    const next = fit({ w: r.width + d[0], h: r.height + d[1] });
    setSize(next);
    store(SIZE_KEY, next);
  };
  const resetSize = () => {
    setSize(null);
    store(SIZE_KEY, null);
  };

  const hint = useTypedHint(open && !q && !chatting && !files.length && !menu);
  const placeholder = chatting
    ? "Follow up, or search"
    : files.length
      ? "What do you want to know about it?"
      : hint || "Search or ask anything";
  const toastBox = toast && (
    <div className="assistant-toast ask-toast flex items-center gap-3" role="status">
      <span>{toast.text}</span>
      {toast.undo && (
        <button type="button" className="text-control" onClick={toast.undo}>
          Undo
        </button>
      )}
    </div>
  );
  if (!open) return toastBox || null;
  const preview = chatting && answered && !read!.talk && !request && catalog && !files.length ? read : undefined;
  const sized = beside && size;

  return (
    <>
      {toastBox}
      <div
        className="ask"
        data-beside={beside || undefined}
        data-chat={chatting || undefined}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div
          ref={panel}
          role="dialog"
          aria-modal={!beside}
          aria-label={chatting ? "Ask Priors" : "Search Priors"}
          className={`site-search ask-panel ph-no-capture${sized ? " is-sized" : ""}`}
          data-drop={dropping || undefined}
          onKeyDown={onKey}
          style={sized ? ({ "--ask-w": `${size.w}px`, "--ask-h": `${size.h}px` } as CSSProperties) : undefined}
          onDragOver={(e) => {
            if (agent && e.dataTransfer.types.includes("Files")) {
              e.preventDefault();
              setDropping(true);
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
          }}
          onDrop={onDrop}
        >
          {beside && (
            <>
              <div
                className="assistant-edge is-top"
                onPointerDown={(e) => startResize(e, { x: false, y: true })}
                onDoubleClick={resetSize}
                aria-hidden="true"
              />
              <div
                className="assistant-edge is-left"
                onPointerDown={(e) => startResize(e, { x: true, y: false })}
                onDoubleClick={resetSize}
                aria-hidden="true"
              />
              <button
                type="button"
                className="assistant-edge is-corner"
                onPointerDown={(e) => startResize(e, { x: true, y: true })}
                onKeyDown={keyResize}
                onDoubleClick={resetSize}
                aria-label="Resize (arrow keys; double-click resets)"
                title="Drag an edge to resize · double-click to reset"
              />
            </>
          )}

          {chatting && (
            <div className="ask-chat-head">
              <span className="cap ask-trunc">{page?.config.name ?? "Priors"}</span>
              <button
                type="button"
                className="assistant-icon"
                onClick={() => {
                  setChatting(false);
                  setBeside(false);
                }}
                aria-label="New search"
                title="New search"
              >
                <IconSearch size={16} stroke={1.6} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="assistant-icon"
                onClick={() => {
                  chat.clear();
                  setQ("");
                  input.current?.focus();
                }}
                disabled={!chat.turns.length}
                aria-label="Start a new chat"
                title="New chat"
              >
                <IconMessagePlus size={16} stroke={1.6} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="assistant-icon"
                onClick={() => void chat.save(page?.config.name ?? "Rankings", page?.date ?? catalog?.date ?? "")}
                disabled={chat.busy || !chat.turns.length}
                aria-label="Save the chat as a PDF"
                title="Save as PDF"
              >
                <IconDownload size={16} stroke={1.6} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="assistant-icon max-sm:hidden"
                onClick={() => setBeside(!beside)}
                aria-label={beside ? "Open over the page" : "Keep beside the page"}
                title={beside ? "Open over the page" : "Keep beside the page"}
              >
                {beside ? (
                  <IconPictureInPicture size={16} stroke={1.6} aria-hidden="true" />
                ) : (
                  <IconLayoutSidebarRight size={16} stroke={1.6} aria-hidden="true" />
                )}
              </button>
              <button type="button" className="assistant-icon" onClick={close} aria-label="Close" title="Close (Esc)">
                <IconX size={16} stroke={1.6} aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="ask-box">
            {(files.length > 0 || fileError) && (
              <div className="ask-files">
                {files.map((f) => (
                  <span key={f.id} className="ask-file">
                    {f.thumb ? (
                      <img src={f.thumb} alt="" />
                    ) : (
                      <IconFileText size={16} stroke={1.6} aria-hidden="true" />
                    )}
                    <span className="ask-trunc">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => setFiles((l) => l.filter((x) => x.id !== f.id))}
                      aria-label={`Remove ${f.name}`}
                    >
                      <IconX size={13} stroke={1.8} aria-hidden="true" />
                    </button>
                  </span>
                ))}
                {fileError && (
                  <span className="text-[12px] text-[var(--danger)]" role="alert">
                    {fileError}
                  </span>
                )}
              </div>
            )}
            <div className="ask-line">
              <button
                type="button"
                className="ask-plus"
                aria-label="Add a file or pick an action"
                title="Add a file or pick an action"
                aria-haspopup="menu"
                aria-expanded={menu}
                onClick={() => setMenu(!menu)}
              >
                <IconPlus size={19} stroke={1.6} aria-hidden="true" />
              </button>
              <AskInput
                q={q}
                setQ={(v) => {
                  setQ(v);
                  setMenu(false);
                }}
                input={input}
                spans={
                  commands.length ? [{ start: 0, end: q.trimEnd().length }] : read?.talk ? [] : (read?.spans ?? [])
                }
                ghost={ghost}
                placeholder={placeholder}
                active={!chatting && chosen ? `ask-${at}` : undefined}
                onPaste={onPaste}
              />
              {chat.busy ? (
                <button type="button" className="ask-send" onClick={chat.stop} aria-label="Stop">
                  <i aria-hidden="true" />
                </button>
              ) : (query || files.length > 0) && agent ? (
                <button
                  type="button"
                  className="ask-send"
                  data-quiet={(!chatting && !talk && !files.length) || undefined}
                  onClick={() => (chatting ? reply() : askAgent())}
                  aria-label={chatting ? "Send" : "Send to the agent"}
                  title={chatting ? "Send" : `Send to the agent (${mac ? "⌘" : "Ctrl "}↵)`}
                >
                  <IconArrowUp size={17} stroke={1.8} aria-hidden="true" />
                </button>
              ) : (
                !chatting && (
                  <button type="button" className="ask-esc cap" onClick={close}>
                    esc
                  </button>
                )
              )}
            </div>
            <input
              ref={picker}
              type="file"
              accept={ACCEPT}
              multiple
              hidden
              onChange={(e) => {
                void addFiles([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
            {menu && (
              <PlusMenu
                mix={page?.config.name}
                close={() => setMenu(false)}
                fill={fill}
                upload={
                  agent
                    ? () => {
                        setMenu(false);
                        picker.current?.click();
                      }
                    : undefined
                }
                editMix={
                  page?.openMix &&
                  (() => {
                    setOpen(false);
                    page.openMix!();
                  })
                }
                go={go}
                newChat={
                  agent && chat.turns.length
                    ? () => {
                        chat.clear();
                        setChatting(true);
                        setMenu(false);
                      }
                    : undefined
                }
              />
            )}
          </div>

          {chatting ? (
            <>
              <AskThread chat={chat} catalog={catalog} ask={askAgent} />
              {(preview || commands.length > 0) && (
                <div className="ask-peek">
                  <div className="ask-peek-body">
                    {commands.length ? (
                      <p className="ask-peek-do">
                        <CommandIcon c={commands[0]} catalog={catalog} />
                        {commands[0].label}
                      </p>
                    ) : (
                      <>
                        {Card({ read: preview!, catalog: catalog! })}
                        {list_?.rows.slice(0, 3).map((m) => (
                          <div key={m.id} className="ask-cols">
                            <ListRow m={m} answer={list_} catalog={catalog!} />
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div ref={list} id="ask-results" role="listbox" aria-label="Results" className="ask-list">
              {!catalog && !failed && query && <p className="cap ask-note">Loading models and benchmarks…</p>}
              {failed && (
                <p className="cap ask-note">Models and benchmarks could not load; pages and actions still work.</p>
              )}
              {!talk &&
                !commands.length &&
                !files.length &&
                read &&
                catalog &&
                (read.kind === "list" && !read.answer.rows.length ? (
                  <p className="ask-note">
                    {read.answer.unmeasured
                      ? `${read.answer.ref!.name} has nothing measured to compare on that.`
                      : "No model fits all of that."}
                  </p>
                ) : (
                  <Card read={read} catalog={catalog} />
                ))}
              {catalog && query && !rows.length && <p className="ask-note">Nothing matches “{query}”.</p>}
              {rows.map((row, i) => (
                <Fragment key={rowKey(row)}>
                  {headOf(row, rows[i - 1], !!query)}
                  {talk && i > 0 && row.kind === "model" && rows[i - 1].kind === "agent" && catalog && read && (
                    <Card read={read} catalog={catalog} />
                  )}
                  <button
                    id={`ask-${i}`}
                    data-i={i}
                    type="button"
                    role="option"
                    aria-selected={i === at}
                    tabIndex={-1}
                    className="ask-row"
                    data-agent={row.kind === "agent" || undefined}
                    data-try={(row.kind === "fill" && !row.label) || undefined}
                    onMouseMove={() => {
                      if (i !== at) setSel({ q, at: i });
                    }}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(row)}
                  >
                    {row.kind === "model" ? (
                      <ListRow m={row.model} answer={row.answer} catalog={catalog!} />
                    ) : row.kind === "hit" ? (
                      <HitRow hit={row.hit} catalog={catalog} color={color} />
                    ) : row.kind === "command" ? (
                      <>
                        <CommandIcon c={row.command} catalog={catalog} />
                        <span className="ask-name">
                          <span className="ask-trunc">{row.command.label}</span>
                        </span>
                        {row.command.meta && <span className="cap">{row.command.meta}</span>}
                      </>
                    ) : row.kind === "fill" ? (
                      <>
                        {!row.label ? (
                          <IconSearch size={16} stroke={1.6} aria-hidden="true" className="ask-icon" />
                        ) : (
                          <Mark catalog={catalog} lab={row.model!.labId} name={row.model!.lab} />
                        )}
                        <span className="ask-name">
                          <span className="ask-trunc">{row.label ?? row.query}</span>
                          {row.label && <small>{row.model!.lab}</small>}
                        </span>
                        {row.model && row.metric && (
                          <span className="ask-got">
                            {!row.label && (
                              <>
                                <Mark catalog={catalog} lab={row.model.labId} name={row.model.lab} size={16} />
                                <span className="ask-trunc">{row.model.name}</span>
                              </>
                            )}
                            <span className="num">
                              {metricText(row.model, row.metric)}
                              {row.metric === "speed" && <small> tok/s</small>}
                            </span>
                          </span>
                        )}
                        {row.meta && <span className="cap">{row.meta}</span>}
                      </>
                    ) : row.kind === "go" ? (
                      <>
                        <row.icon size={16} stroke={1.6} aria-hidden="true" className="ask-icon" />
                        <span className="ask-name">{row.label}</span>
                      </>
                    ) : row.kind === "more" ? (
                      <span className="ask-name text-indigo">All {row.count} models</span>
                    ) : row.kind === "chat" ? (
                      <>
                        <IconHistory size={16} stroke={1.6} aria-hidden="true" className="ask-icon" />
                        <span className="ask-name">
                          <span className="ask-trunc">{row.label}</span>
                        </span>
                        <span className="cap">Continue</span>
                      </>
                    ) : (
                      <>
                        <IconSparkles size={16} stroke={1.6} aria-hidden="true" className="ask-icon" />
                        <span className="ask-name">
                          <span className="ask-trunc">Ask{query ? <> “{query}”</> : " about this"}</span>
                        </span>
                        {isLoaded && !isSignedIn ? (
                          <span className="cap">Sign in</span>
                        ) : (
                          <kbd className="cap ask-kbd">{i === at ? "↵" : mac ? "⌘↵" : "Ctrl ↵"}</kbd>
                        )}
                      </>
                    )}
                    {i === at && row.kind !== "agent" && (
                      <IconCornerDownLeft size={14} stroke={1.75} aria-hidden="true" className="ask-enter" />
                    )}
                  </button>
                  {row.kind === "hit" && row.detail && catalog && (
                    <Detail hit={row.hit} catalog={catalog} fill={fill} star={(c) => run(c)} page={page} />
                  )}
                </Fragment>
              ))}
            </div>
          )}

          {!chatting && (
            <div className="ask-foot cap">
              <span>↑↓ move</span>
              <span>
                ↵{" "}
                {chosen?.kind === "agent"
                  ? "ask"
                  : chosen?.kind === "command"
                    ? "do it"
                    : chosen?.kind === "fill"
                      ? "fill in"
                      : "open"}
              </span>
              {ghost && <span>tab finish</span>}
              {onChart && (
                <button type="button" className="ask-foot-act" onClick={onChart}>
                  <IconChartDots size={15} stroke={1.6} aria-hidden="true" />
                  See {list_!.rows.length > 1 ? "them" : "it"} on the chart
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

const keepDraft = (text: string) => store(DRAFT_KEY, { text, at: Date.now() });
/** A section of the page already open: setting the hash scrolls to it and tells the page (a push alone sends no hashchange). */
function toSection(href: string): boolean {
  const [path, hash] = href.split("#");
  if (!hash || path !== location.pathname + location.search) return false;
  location.hash = hash;
  return true;
}

/** Opens one of the data page's charts and brings it under the header. */
function showChart(tab: string) {
  document.getElementById(tab)?.click();
  const charts = document.querySelector<HTMLElement>(".dp-charts");
  if (charts)
    scrollTo({
      top: scrollY + charts.getBoundingClientRect().top - 76,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
}

function headOf(r: Row, before: Row | undefined, typed: boolean): ReactNode {
  const name =
    r.kind === "hit"
      ? before?.kind === "hit" && before.hit.group === r.hit.group
        ? undefined
        : !typed
          ? "Go to"
          : r.hit.group
      : r.kind === "fill" && before?.kind !== "fill"
        ? r.label
          ? r.query.endsWith("vs ")
            ? "Compare"
            : "Against"
          : typed
            ? "Closest"
            : "Try"
        : undefined;
  return name && <p className="cap ask-group">{name}</p>;
}

function CommandIcon({ c, catalog }: { c: Command; catalog: Catalog | null }) {
  const I = VERB_ICON[c.verb],
    lab = c.labId && catalog?.labs.find((l) => l.id === c.labId);
  return (
    <>
      <I size={16} stroke={1.6} aria-hidden="true" className="ask-icon" />
      {lab && <Mark catalog={catalog} lab={lab.id} name={lab.name} size={16} />}
    </>
  );
}

function HitRow({
  hit,
  catalog,
  color,
}: {
  hit: NameHit;
  catalog: Catalog | null;
  color: ReturnType<typeof useLabColor>;
}) {
  const m = hit.model;
  return (
    <>
      {hit.labId ? (
        <Mark catalog={catalog} lab={hit.labId} name={m?.lab ?? hit.label} />
      ) : (
        <hit.icon size={16} stroke={1.6} aria-hidden="true" className="ask-icon" />
      )}
      <span className="ask-name">
        <span className="ask-trunc" title={hit.label}>
          {hit.label}
        </span>
        {m && <small>{m.lab}</small>}
      </span>
      {m?.score != null && (
        <span className="ask-main">
          <span className="num" aria-label={`Score ${m.score.toFixed(1)}`}>
            {m.score.toFixed(1)}
          </span>
          <span className="ask-bar" aria-hidden="true">
            <i
              style={{ width: `${Math.min(100, m.score)}%`, background: color(m.labId, catalog?.colors.get(m.labId)) }}
            />
          </span>
        </span>
      )}
      {hit.meta && <span className="cap">{hit.meta}</span>}
    </>
  );
}

/** Under the best match by name: what it is, in small, and what can be done with it. */
function Detail({
  hit,
  catalog,
  fill,
  star,
  page,
}: {
  hit: NameHit;
  catalog: Catalog;
  fill: (text: string) => void;
  star: (c: Command) => void;
  page: ReturnType<typeof useAskPage>;
}) {
  const act = (label: string, run: () => void, I: Icon) => (
    <button key={label} type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={run}>
      <I size={14} stroke={1.6} aria-hidden="true" />
      {label}
    </button>
  );
  const can = (words: string) => commandsFor(words, catalog, page ?? undefined)[0],
    doing = (words: string, label: string, I: Icon) => {
      const c = can(words);
      return c && act(label, () => star(c), I);
    };
  if (hit.model) {
    if (!hit.model.rank) return null;
    return (
      <div className="ask-detail">
        <Facts m={hit.model} catalog={catalog} />
        <p className="ask-acts">
          {act("Compare", () => fill(`${hit.label} vs `), IconArrowsLeftRight)}
          {doing(`star ${hit.label}`, "Star", IconStar)}
          {doing(`hide ${hit.label}`, "Hide", IconEyeOff)}
        </p>
      </div>
    );
  }
  if (hit.benchmarkId)
    return (
      <div className="ask-detail">
        <Leaders board={hit.benchmarkId} catalog={catalog} title={false} />
        <p className="ask-acts">
          {doing(`add ${hit.label}`, "Add to your mix", IconPlus)}
          {doing(`rank by ${hit.label}`, "Rank by it", IconChartBar)}
        </p>
      </div>
    );
  if (hit.group === "Labs")
    return (
      <div className="ask-detail">
        <p className="ask-acts">
          {doing(`only ${hit.label}`, "Show only", IconEye)}
          {doing(`hide ${hit.label}`, "Hide", IconEyeOff)}
          {act("Best models", () => fill(`best ${hit.label} model`), IconChartBar)}
        </p>
      </div>
    );
  return null;
}

/** What the plus holds: something to look at, and starting points for changing a ranking or reading benchmarks. */
function PlusMenu({
  mix,
  close,
  fill,
  upload,
  editMix,
  go,
  newChat,
}: {
  mix?: string;
  close: () => void;
  fill: (text: string) => void;
  upload?: () => void;
  editMix?: () => void;
  go: (href: string) => void;
  newChat?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    const out = (e: PointerEvent) => {
      if (!(e.target as Element).closest(".ask-menu, .ask-plus")) close();
    };
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [close]);
  const keys = (e: KeyboardEvent) => {
    const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const all = [...box.current!.querySelectorAll<HTMLElement>("button")],
      i = all.indexOf(document.activeElement as HTMLElement);
    all[(i + by + all.length) % all.length]?.focus();
  };
  const item = (label: string, I: Icon, run: () => void) => (
    <button key={label} type="button" role="menuitem" onClick={run}>
      <I size={16} stroke={1.6} aria-hidden="true" />
      {label}
    </button>
  );
  return (
    <div ref={box} className="ask-menu" role="menu" aria-label="Add or act" onKeyDown={keys}>
      {upload && item("Upload a screenshot or file", IconPaperclip, upload)}
      {newChat && item("New chat", IconMessagePlus, newChat)}
      <p className="cap">{mix ?? "Your mix"}</p>
      {item("Add a benchmark", IconPlus, () => fill("add "))}
      {item("Rank by one benchmark", IconChartBar, () => fill("rank by "))}
      {item("Show only some models", IconEye, () => fill("show only "))}
      {item("Hide models", IconEyeOff, () => fill("hide "))}
      {item("Star models", IconStar, () => fill("star "))}
      {editMix && item("Edit the mix", IconAdjustmentsHorizontal, editMix)}
      <p className="cap">Benchmarks</p>
      {item("Compare two models", IconArrowsLeftRight, () => fill("compare "))}
      {item("Browse benchmarks", IconListCheck, () => go("/benchmarks"))}
      {item("Import your own benchmark", IconUpload, () => go("/tools#import"))}
    </div>
  );
}

/** The box, with what it understood underlined and the rest of the word it expects in grey. The marks are drawn behind a see-through text area, letter over letter. */
function AskInput({
  q,
  setQ,
  input,
  spans,
  ghost,
  placeholder,
  active,
  onPaste,
}: {
  q: string;
  setQ: (q: string) => void;
  input: React.RefObject<HTMLTextAreaElement | null>;
  spans: Span[];
  ghost: string;
  placeholder: string;
  active?: string;
  onPaste: (e: ClipboardEvent) => void;
}) {
  const ink = useRef<HTMLSpanElement>(null),
    parts: ReactNode[] = [];
  const follow = () => {
    if (ink.current && input.current) ink.current.style.transform = `translateY(${-input.current.scrollTop}px)`;
  };
  useLayoutEffect(follow);
  let from = 0;
  for (const { start, end } of spans) {
    if (start < from) continue;
    parts.push(q.slice(from, start), <u key={start}>{q.slice(start, end)}</u>);
    from = end;
  }
  parts.push(q.slice(from));
  return (
    <span className="ask-input">
      <span className="ask-ink" aria-hidden="true">
        <span ref={ink}>
          {parts.map((p, i) => (
            <Fragment key={i}>{p}</Fragment>
          ))}
          {ghost && <i>{ghost}</i>}
          {"​"}
        </span>
      </span>
      <textarea
        ref={input}
        rows={1}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onScroll={follow}
        onPaste={onPaste}
        placeholder={placeholder}
        aria-label="Search or ask"
        role="combobox"
        aria-expanded="true"
        aria-controls="ask-results"
        aria-activedescendant={active}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
    </span>
  );
}
