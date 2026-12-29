"use client";
/**
 * What a benchmark's verified creators put on its page: a cover, their description, a byline and links under the title, and their blocks
 * around the leaderboard. Visitors get the server's copy (visible blocks only). A signed-in creator also subscribes to the editor copy, so
 * hidden blocks show to them, marked, and an agent's write appears on their open page as it lands. Edit page (`?edit=1`) turns each part
 * into its editor in place (`CreatorEditor.tsx`, downloaded only then). Embeds run in `EmbedFrame`, sandboxed (`src/lib/benchmark-embed.ts`).
 */
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useConvexAuth, useQuery } from "convex/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  IconBook2,
  IconBrandDiscord,
  IconBrandGithub,
  IconBrandX,
  IconBrandYoutube,
  IconDatabase,
  IconFileText,
  IconPencil,
  IconUserCheck,
  IconWorld,
} from "@tabler/icons-react";
import { api } from "../../../convex/_generated/api";
import type { BenchmarkLink } from "../../../convex/validators";
import { videoOf } from "../../../convex/benchmarkPageRules";
import { cleanUrl } from "../../../convex/requestRules";
import { avatarSrc } from "@/lib/avatar";
import { inPlace, type DraftBlock, type Placement } from "@/lib/creator-draft";
import { useCreatorSession, type CreatorSession } from "./creator-session";
import { authEnabled, convexEnabled } from "@/app/providers";
import { useUser } from "@/lib/auth";
import {
  clampHeight,
  DEFAULT_EMBED_HEIGHT,
  EMBED_ALLOW,
  EMBED_SANDBOX,
  embedDocument,
  hasUserActivation,
  isFrameMessage,
  readEmbedTheme,
  safeExternalUrl,
  safeInternalPath,
  type EmbedBenchmark,
  type EmbedRow,
  type PageMessage,
} from "@/lib/benchmark-embed";
import "./creator-blocks.css";

export interface Creator {
  handle: string;
  displayName: string;
  avatarUrl?: string;
}
/** The public copy, as `benchmarkPages.byBenchmark` returns it. */
export interface CreatorPage {
  creators: Creator[];
  blocks: DraftBlock[];
  description?: string;
  links?: BenchmarkLink[];
  coverUrl?: string;
  updatedAt: number | null;
}

/** What the page's creator sees and can do. `session` is there only while they edit; `preview` hides the controls and hidden blocks. */
export interface Editing {
  handle: string;
  session: CreatorSession | null;
  preview: boolean;
  start: () => void;
  stop: () => void;
  setPreview: (on: boolean) => void;
}
export interface CreatorView {
  creators: Creator[];
  blocks: DraftBlock[];
  description?: string;
  links: BenchmarkLink[];
  coverUrl?: string;
  editor: Editing | null;
  benchmark: EmbedBenchmark;
  rows: EmbedRow[];
}
const CreatorContext = createContext<CreatorView | null>(null);
/** The session while its controls are showing. */
const controlsOf = (view: CreatorView | null) => (view?.editor && !view.editor.preview ? view.editor.session : null);

// Downloaded when a creator opens the editor. Visitors never fetch it.
const EditBar = dynamic(() => import("./CreatorEditor").then((m) => m.EditBar), { ssr: false });
const EditCover = dynamic(() => import("./CreatorEditor").then((m) => m.EditCover), { ssr: false });
const EditDescription = dynamic(() => import("./CreatorEditor").then((m) => m.EditDescription), { ssr: false });
const EditLinks = dynamic(() => import("./CreatorEditor").then((m) => m.EditLinks), { ssr: false });
const EditBlocks = dynamic(() => import("./CreatorEditor").then((m) => m.EditBlocks), { ssr: false });

/** Wrap the benchmark page once; the byline and the block groups read from it. */
export function CreatorPageProvider({
  page,
  benchmark,
  rows,
  children,
}: {
  page: CreatorPage | null;
  benchmark: EmbedBenchmark;
  rows: EmbedRow[];
  children: ReactNode;
}) {
  const { isSignedIn } = useUser();
  // The benchmark rides into each frame's document, so it must stay the same object while its fields do (a new one would reload every frame).
  const key = JSON.stringify(benchmark);
  const stable = useMemo(() => JSON.parse(key) as EmbedBenchmark, [key]);
  const base = useMemo<CreatorView>(
    () => ({
      creators: page?.creators ?? [],
      blocks: page?.blocks ?? [],
      description: page?.description,
      links: page?.links ?? [],
      coverUrl: page?.coverUrl,
      editor: null,
      benchmark: stable,
      rows,
    }),
    [page, stable, rows],
  );
  // Only a page with verified creators can have an editor, so nobody else's visit touches Convex.
  if (authEnabled && convexEnabled && isSignedIn && base.creators.length)
    return <EditorView base={base}>{children}</EditorView>;
  return <CreatorContext.Provider value={base}>{children}</CreatorContext.Provider>;
}

/** `?edit=1` in the address, kept in step so a reload stays in the editor. */
function markAddress(on: boolean) {
  const url = new URL(window.location.href);
  if (on) url.searchParams.set("edit", "1");
  else url.searchParams.delete("edit");
  window.history.replaceState(window.history.state, "", url);
}

function EditorView({ base, children }: { base: CreatorView; children: ReactNode }) {
  const { isAuthenticated } = useConvexAuth();
  const mine = useQuery(api.benchmarkPages.forEditor, isAuthenticated ? { benchmarkId: base.benchmark.id } : "skip");
  const [editing, setEditing] = useState(false),
    [preview, setPreview] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (new URL(window.location.href).searchParams.get("edit") === "1") setEditing(true);
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const session = useCreatorSession(base.benchmark.id, mine, editing);
  const start = useCallback(() => {
    setEditing(true);
    markAddress(true);
  }, []);
  const stop = useCallback(() => {
    setEditing(false);
    setPreview(false);
    markAddress(false);
  }, []);
  const value = useMemo<CreatorView>(() => {
    if (!mine) return base;
    const editor: Editing = {
      handle: mine.handle,
      session: editing && session.ready ? session : null,
      preview,
      start,
      stop,
      setPreview,
    };
    const { draft } = session;
    // After Done the draft stays on screen until its last save has come back.
    if (editor.session || session.save.kind !== "saved")
      return { ...base, ...draft, blocks: preview ? draft.blocks.filter((b) => !b.hidden) : draft.blocks, editor };
    return {
      ...base,
      blocks: mine.blocks,
      description: mine.description,
      links: mine.links ?? [],
      coverUrl: mine.coverUrl,
      editor,
    };
  }, [base, mine, editing, preview, session, start, stop]);
  return (
    <CreatorContext.Provider value={value}>
      {value.editor?.session && (
        <EditBar editor={value.editor} session={value.editor.session} benchmark={base.benchmark} />
      )}
      {children}
    </CreatorContext.Provider>
  );
}

/** The cover across the top of the page. */
export function CreatorCover() {
  const view = useContext(CreatorContext),
    session = controlsOf(view);
  if (session) return <EditCover session={session} benchmarkId={view!.benchmark.id} />;
  // eslint-disable-next-line @next/next/no-img-element
  return view?.coverUrl ? <img src={view.coverUrl} alt="" className="creator-cover" data-creator-cover /> : null;
}

/** The creator's own description, or Priors' when there is none. `show` draws it the header's way. */
export function CreatorDescription({ fallback, show }: { fallback: string; show: (text: string) => ReactNode }) {
  const view = useContext(CreatorContext),
    session = controlsOf(view);
  if (session) return <EditDescription session={session} fallback={fallback} />;
  return show(view?.description?.trim() || fallback);
}

const LINK_ICONS: [RegExp, typeof IconWorld][] = [
  [/(^|\.)github\.com$/, IconBrandGithub],
  [/(^|\.)(x|twitter)\.com$/, IconBrandX],
  [/(^|\.)(youtube\.com|youtu\.be)$/, IconBrandYoutube],
  [/(^|\.)discord\.(gg|com)$/, IconBrandDiscord],
  [/(^|\.)(arxiv\.org|openreview\.net)$/, IconFileText],
  [/(^|\.)(huggingface\.co|kaggle\.com)$/, IconDatabase],
];
export function linkIcon({ label, url }: BenchmarkLink) {
  let host = "";
  try {
    host = new URL(/^[a-z]+:/i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch {
    /* still being typed */
  }
  return (
    LINK_ICONS.find(([re]) => re.test(host))?.[1] ??
    (/paper|report/i.test(label)
      ? IconFileText
      : /data/i.test(label)
        ? IconDatabase
        : /docs|blog/i.test(label)
          ? IconBook2
          : IconWorld)
  );
}

/** The creator's links, under the byline. */
export function CreatorLinks() {
  const view = useContext(CreatorContext),
    session = controlsOf(view);
  if (session) return <EditLinks session={session} />;
  if (!view?.links.length) return null;
  return (
    <p className="creator-links" data-creator-links>
      {view.links.map((l) => {
        const I = linkIcon(l),
          url = cleanUrl(l.url);
        return (
          url && (
            <a key={`${l.label} ${l.url}`} href={url} target="_blank" rel="noopener noreferrer nofollow ugc">
              <I size={16} stroke={1.6} aria-hidden="true" />
              {l.label}
            </a>
          )
        );
      })}
    </p>
  );
}

/** "By <name>, verified creator", under the title. For a creator, also how to edit the page. */
export function CreatorByline() {
  const view = useContext(CreatorContext);
  if (!view?.creators.length) return null;
  return (
    <div className="grid gap-1 mt-3" data-creator-byline>
      <p className="text-[13px] text-ink-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="inline-flex items-center gap-1" title="Priors confirmed this person makes the benchmark">
          <IconUserCheck size={15} stroke={1.6} aria-hidden="true" style={{ color: "var(--indigo)" }} />
          Verified creator{view.creators.length > 1 ? "s" : ""}
        </span>
        {view.creators.map((c, i) => (
          <span key={c.handle} className="inline-flex items-center gap-1.5">
            {i > 0 && <span aria-hidden="true">·</span>}
            {c.avatarUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarSrc(c.avatarUrl, 18)}
                alt=""
                width={18}
                height={18}
                className="w-[18px] h-[18px] rounded-full object-cover"
              />
            )}
            <Link href={`/${c.handle}` as "/"} className="text-ink hover:underline underline-offset-2">
              {c.displayName}
            </Link>
          </span>
        ))}
      </p>
      {view.editor && !view.editor.session && (
        <p className="pt-1" data-creator-editor>
          <button type="button" className="btn inline-flex items-center gap-1.5" onClick={view.editor.start}>
            <IconPencil size={15} stroke={1.6} aria-hidden="true" />
            Edit page
          </button>
        </p>
      )}
    </div>
  );
}

/** The creators' blocks for one place on the page, above or below the leaderboard. */
export function CreatorBlocks({ placement }: { placement: Placement }) {
  const view = useContext(CreatorContext),
    session = controlsOf(view);
  if (view && session) return <EditBlocks session={session} placement={placement} view={view} />;
  const blocks = inPlace(view?.blocks ?? [], placement);
  if (!view || !blocks.length) return null;
  const who = view.creators.length === 1 ? view.creators[0].displayName : "the creators";
  return (
    <section className="grid gap-8" data-creator-blocks={placement} aria-label={`From ${who}`}>
      {blocks.map((b) => (
        <div
          key={b.id}
          id={`creator-${b.id}`}
          data-creator-block={b.id}
          className={`grid gap-3 ${b.hidden ? "creator-hidden-block" : ""}`}
        >
          {(b.title || b.hidden) && (
            <div className="flex items-baseline justify-between gap-3 border-b hairline pb-2">
              {b.title ? <h2 className="text-[22px] sm:text-[26px]">{b.title}</h2> : <span />}
              <span className="cap">{b.hidden ? "Hidden · only creators see this" : `From ${who}`}</span>
            </div>
          )}
          <BlockBody block={b} view={view} />
        </div>
      ))}
    </section>
  );
}

/** What a block shows, under its title. */
export function BlockBody({ block: b, view }: { block: DraftBlock; view: Pick<CreatorView, "benchmark" | "rows"> }) {
  if (b.kind === "text")
    return <p className="text-[15.5px] leading-[1.7] text-ink-2 whitespace-pre-wrap max-w-[68ch]">{b.body}</p>;
  if (b.kind === "embed") return <EmbedFrame block={b} benchmark={view.benchmark} rows={view.rows} />;
  const video = b.kind === "video" ? videoOf(b.url ?? "") : null;
  if (b.kind === "image" ? !b.src : !video) return null;
  return (
    <figure className="creator-figure">
      {video ? (
        <iframe
          src={video.embed}
          title={b.title ?? b.body ?? `${video.provider} video`}
          loading="lazy"
          allow="fullscreen; picture-in-picture; encrypted-media"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="creator-video"
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={b.src} alt={b.body ?? b.title ?? ""} loading="lazy" />
      )}
      {b.body && <figcaption>{b.body}</figcaption>}
    </figure>
  );
}

/**
 * One embed. The document is built once on the client with the theme showing at that moment; later theme changes are sent as messages,
 * so a playing clip or a running game keeps its state. Messages are answered only when they come from this frame, and the two that leave
 * the page (open a Priors page, open a link) only right after a real click.
 */
export function EmbedFrame({
  block,
  benchmark,
  rows,
}: {
  block: DraftBlock;
  benchmark: EmbedBenchmark;
  rows: EmbedRow[];
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const router = useRouter();
  const [doc, setDoc] = useState<string | null>(null);
  // A fixed height wins; otherwise the height the frame last reported.
  const [measured, setMeasured] = useState(DEFAULT_EMBED_HEIGHT);
  const height = block.height ?? measured;
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the document needs the page's computed theme, which exists only in the browser
  useEffect(() => {
    setDoc(embedDocument(block.html ?? "", { benchmark, theme: readEmbedTheme() }));
  }, [block.html, benchmark]);

  useEffect(() => {
    const post = (m: PageMessage) => ref.current?.contentWindow?.postMessage(m, "*");
    const onMessage = (e: MessageEvent) => {
      if (!ref.current || e.source !== ref.current.contentWindow || !isFrameMessage(e.data)) return;
      const m = e.data;
      if (m.type === "height") setMeasured(clampHeight(m.height));
      else if (m.type === "rows") post({ priors: 1, type: "rows", id: m.id, rows: rowsRef.current });
      else if (m.type === "open") {
        const path = safeInternalPath(m.path);
        if (path && hasUserActivation()) router.push(path as "/");
      } else if (m.type === "link") {
        const url = safeExternalUrl(m.url);
        if (url && hasUserActivation()) window.open(url, "_blank", "noopener,noreferrer");
      }
    };
    addEventListener("message", onMessage);
    // The page's theme lives on <html>: light/dark, a site theme's inline tokens, a custom page theme.
    const observer = new MutationObserver(() => post({ priors: 1, type: "theme", theme: readEmbedTheme() }));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "style", "data-site-theme", "class"],
    });
    return () => {
      removeEventListener("message", onMessage);
      observer.disconnect();
    };
  }, [router]);

  return (
    <div className="creator-embed" style={{ height }}>
      {doc && (
        <iframe
          ref={ref}
          title={block.title ?? `${benchmark.name}: from the creator`}
          srcDoc={doc}
          sandbox={EMBED_SANDBOX}
          allow={EMBED_ALLOW}
          allowFullScreen
          loading="lazy"
          referrerPolicy="no-referrer"
          className="block w-full h-full border-0 bg-transparent"
        />
      )}
    </div>
  );
}
