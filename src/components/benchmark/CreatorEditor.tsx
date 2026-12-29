"use client";
/**
 * The controls a verified creator edits their benchmark's page with, each in the place of what it edits (`CreatorBlocks.tsx` swaps them
 * in). Every change lands in the session's draft, which saves itself (`creator-session.ts`). Shares the profile editor's chrome.
 */
import { Fragment, useEffect, useId, useRef, useState, type DragEvent, type ReactNode, type RefObject } from "react";
import {
  IconArrowBackUp,
  IconArrowDown,
  IconArrowUp,
  IconCode,
  IconEye,
  IconEyeOff,
  IconFlag,
  IconGripVertical,
  IconLetterT,
  IconPhoto,
  IconPlus,
  IconTrash,
  IconVideo,
  type Icon,
} from "@tabler/icons-react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { MAX_TEXT } from "../../../convex/requestRules";
import { requestClient } from "@/lib/request-client";
import { BLOCK_LIMITS, videoOf } from "../../../convex/benchmarkPageRules";
import {
  addBlock,
  inPlace,
  placeBlock,
  stepBlock,
  type BlockKind,
  type Draft,
  type DraftBlock,
  type Placement,
} from "@/lib/creator-draft";
import { EMBED_STARTERS } from "@/lib/embed-starters";
import { IMAGE_ACCEPT, useImageUpload } from "../useImageUpload";
import { useDismiss } from "../use-popover";
import { BlockBody, linkIcon, type CreatorView, type Editing } from "./CreatorBlocks";
import type { CreatorSession, SaveState } from "./creator-session";
import "../page/page-themes.css";
import "./creator-editor.css";

/** Keeps password managers from decorating page text fields (they read as login fields otherwise). */
const PLAIN = {
  autoComplete: "off",
  "data-1p-ignore": "",
  "data-lpignore": "true",
  "data-bwignore": "",
  "data-form-type": "other",
} as const;
const DRAG = "text/x-priors-block";
const KINDS: Record<BlockKind, { label: string; icon: Icon }> = {
  text: { label: "Text", icon: IconLetterT },
  image: { label: "Image", icon: IconPhoto },
  video: { label: "Video", icon: IconVideo },
  embed: { label: "Embed", icon: IconCode },
};
const ORDER: BlockKind[] = ["text", "image", "video", "embed"];

/* ---------- the bar ---------- */

const says = (s: SaveState) =>
  s.kind === "saving"
    ? "Saving…"
    : s.kind === "dirty"
      ? "Unsaved changes"
      : s.kind === "error"
        ? "Couldn’t save. Retrying on your next change."
        : s.kind === "conflict"
          ? "This page changed somewhere else."
          : s.kind === "problem"
            ? `Not saved. ${s.text}`
            : s.kind === "refused"
              ? `Not saved. ${s.text}`
              : "All changes saved";

/** "The data looks wrong", to Adam. Creators never change results themselves. */
function ReportProblem({ benchmark }: { benchmark: { id: string; name: string } }) {
  const submit = useMutation(api.requests.submit);
  const [open, setOpen] = useState(false),
    [text, setText] = useState(""),
    [state, setState] = useState<"idle" | "busy" | "sent">("idle"),
    [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  useDismiss(
    open,
    [box],
    () => setOpen(false),
    () => trigger.current?.focus(),
  );
  return (
    <div ref={box} className="creator-report">
      <button
        ref={trigger}
        type="button"
        className="edit-btn"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (state === "sent") setState("idle");
        }}
      >
        <IconFlag size={15} />
        Data looks wrong
      </button>
      {open && (
        <form
          className="creator-report-pop"
          role="dialog"
          aria-label="Report a problem"
          onSubmit={async (e) => {
            e.preventDefault();
            if (state === "busy" || !text.trim()) return;
            setState("busy");
            setError("");
            try {
              const r = await submit({
                kind: "bug",
                benchmarkId: benchmark.id,
                text,
                context: `Benchmark page editor · ${benchmark.name}`,
                client: requestClient(),
              });
              if (r.ok) {
                setState("sent");
                setText("");
              } else {
                setError(r.error);
                setState("idle");
              }
            } catch {
              setError("Could not send it. Try again.");
              setState("idle");
            }
          }}
        >
          {state === "sent" ? (
            <p role="status">Sent. Thanks.</p>
          ) : (
            <>
              <textarea
                autoFocus
                className="inp"
                rows={4}
                maxLength={MAX_TEXT}
                aria-label="What looks wrong"
                placeholder="GPT-6.2 Astra should be 61.7, not 60.1. The leaderboard changed on Dec 1."
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setError("");
                }}
              />
              {error && (
                <p role="alert" className="creator-alert">
                  {error}
                </p>
              )}
              <button type="submit" className="btn" disabled={state === "busy" || !text.trim()}>
                {state === "busy" ? "Sending…" : "Send"}
              </button>
            </>
          )}
        </form>
      )}
    </div>
  );
}

export function EditBar({
  editor,
  session,
  benchmark,
}: {
  editor: Editing;
  session: CreatorSession;
  benchmark: { id: string; name: string };
}) {
  const { save, undo, canUndo } = session;
  // Undo from the keyboard, except inside a field, which has its own.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        !(e.metaKey || e.ctrlKey) ||
        e.shiftKey ||
        e.key.toLowerCase() !== "z" ||
        (e.target as HTMLElement).closest("input,textarea")
      )
        return;
      e.preventDefault();
      undo();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [undo]);
  const bad = save.kind === "problem" || save.kind === "refused" || save.kind === "error" || save.kind === "conflict";
  return (
    <div className="edit-bar creator-bar" role="region" aria-label="Editing this page" data-creator-bar>
      <span className="edit-bar-title">Editing {benchmark.name}</span>
      <span className={`edit-bar-status ${bad ? "is-bad" : ""}`} role="status" data-save={save.kind}>
        {says(save)}
      </span>
      {save.kind === "conflict" && (
        <>
          <button type="button" className="btn-quiet" onClick={session.takeTheirs}>
            Load the new version
          </button>
          <button type="button" className="btn-quiet" onClick={session.keepMine}>
            Keep mine
          </button>
        </>
      )}
      <button type="button" className="edit-icon" aria-label="Undo" title="Undo" disabled={!canUndo} onClick={undo}>
        <IconArrowBackUp size={17} />
      </button>
      <button
        type="button"
        className="edit-btn"
        aria-pressed={editor.preview}
        onClick={() => editor.setPreview(!editor.preview)}
      >
        <IconEye size={15} />
        Preview
      </button>
      <ReportProblem benchmark={benchmark} />
      <button
        type="button"
        className="btn"
        disabled={save.kind === "problem" || save.kind === "refused" || save.kind === "conflict"}
        onClick={() => {
          session.retry();
          editor.stop();
        }}
      >
        Done
      </button>
    </div>
  );
}

/* ---------- images ---------- */

type Uploaded = { id: NonNullable<DraftBlock["image"]>; url: string };

/** Picks, drops or pastes one image. `children` is what it looks like; pressing it opens the file picker. */
function ImageDrop({
  benchmarkId,
  onImage,
  className,
  label,
  children,
}: {
  benchmarkId: string;
  onImage: (i: Uploaded) => void;
  className: string;
  label: string;
  children: ReactNode;
}) {
  const { uploadForBenchmark, busy, error } = useImageUpload();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const take = async (file: File | undefined) => {
    if (!file || busy) return;
    const done = await uploadForBenchmark(file, benchmarkId);
    if (done) onImage(done);
  };
  const files = (e: DragEvent) => e.dataTransfer.types.includes("Files");
  return (
    <>
      <button
        type="button"
        className={`${className} ${over ? "is-over" : ""}`}
        aria-label={label}
        aria-busy={busy}
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          if (files(e)) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          if (!files(e)) return;
          e.preventDefault();
          setOver(false);
          void take(e.dataTransfer.files[0]);
        }}
        onPaste={(e) => {
          const f = e.clipboardData.files[0];
          if (f) {
            e.preventDefault();
            void take(f);
          }
        }}
      >
        {busy ? "Uploading…" : children}
      </button>
      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        hidden
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && (
        <p role="alert" className="creator-alert">
          {error}
        </p>
      )}
    </>
  );
}

export function EditCover({ session: { draft, set }, benchmarkId }: { session: CreatorSession; benchmarkId: string }) {
  const take = (i: Uploaded) => set((d) => ({ ...d, cover: i.id, coverUrl: i.url }));
  if (!draft.coverUrl)
    return (
      <div data-edit-cover>
        <ImageDrop benchmarkId={benchmarkId} onImage={take} className="creator-drop is-cover" label="Add a cover image">
          <IconPhoto size={18} stroke={1.6} aria-hidden="true" />
          Add a cover image
        </ImageDrop>
      </div>
    );
  return (
    <div className="creator-cover-edit" data-edit-cover>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={draft.coverUrl} alt="" className="creator-cover" />
      <div className="creator-cover-tools">
        <ImageDrop benchmarkId={benchmarkId} onImage={take} className="edit-btn" label="Replace the cover">
          <IconPhoto size={15} aria-hidden="true" />
          Replace
        </ImageDrop>
        <button
          type="button"
          className="edit-btn is-danger"
          onClick={() => set((d) => ({ ...d, cover: undefined, coverUrl: undefined }))}
        >
          <IconTrash size={15} aria-hidden="true" />
          Remove
        </button>
      </div>
    </div>
  );
}

/* ---------- header ---------- */

/** A textarea as tall as its words. */
function Grow({
  value,
  onChange,
  className,
  label,
  placeholder,
  max,
  onBlur,
  first,
}: {
  value: string;
  onChange: (v: string) => void;
  className: string;
  label: string;
  placeholder?: string;
  max: number;
  onBlur?: () => void;
  first?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight + 2}px`;
    };
    fit();
    const seen = new ResizeObserver(fit);
    seen.observe(el.parentElement!);
    return () => seen.disconnect();
  }, [value]);
  return (
    <textarea
      ref={ref}
      {...PLAIN}
      rows={1}
      data-first={first ? "" : undefined}
      maxLength={max}
      aria-label={label}
      placeholder={placeholder}
      className={`inline-edit creator-grow ${className}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
    />
  );
}

export function EditDescription({ session: { draft, set }, fallback }: { session: CreatorSession; fallback: string }) {
  // Cleared, the field stays empty until it is left; then Priors' own text is back.
  const [cleared, setCleared] = useState(false);
  const own = draft.description.trim() !== "";
  return (
    <div className="creator-desc" data-edit-description>
      <Grow
        label="Description"
        className="bench-top-desc"
        max={BLOCK_LIMITS.description}
        value={own ? draft.description : cleared ? "" : fallback}
        placeholder={fallback}
        onChange={(v) => {
          setCleared(v === "");
          set((d) => ({ ...d, description: v === fallback ? "" : v }));
        }}
        onBlur={() => setCleared(false)}
      />
      {own && (
        <button
          type="button"
          className="creator-text-btn"
          onClick={() => {
            setCleared(false);
            set((d) => ({ ...d, description: "" }));
          }}
        >
          Use Priors&rsquo; description
        </button>
      )}
    </div>
  );
}

const LINK_STARTS = [
  ["Website", "https://"],
  ["Paper", "https://arxiv.org/abs/"],
  ["Code", "https://github.com/"],
  ["Data", "https://huggingface.co/datasets/"],
  ["X", "https://x.com/"],
  ["Discord", "https://discord.gg/"],
] as const;

export function EditLinks({ session: { draft, set } }: { session: CreatorSession }) {
  const patch = (at: number, p: Partial<Draft["links"][number]>) =>
    set((d) => ({ ...d, links: d.links.map((l, i) => (i === at ? { ...l, ...p } : l)) }));
  const list = useRef<HTMLDivElement>(null),
    fresh = useRef(false);
  // A link just added starts in its address.
  useEffect(() => {
    if (!fresh.current) return;
    fresh.current = false;
    const fields = list.current?.querySelectorAll<HTMLInputElement>("input[inputmode=url]"),
      el = fields?.[fields.length - 1];
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [draft.links.length]);
  const left = LINK_STARTS.filter(([label]) => !draft.links.some((l) => l.label === label));
  return (
    <div ref={list} className="creator-link-edit" data-edit-links>
      {draft.links.map((l, i) => {
        const I = linkIcon(l);
        return (
          <div key={i} className="creator-link-row">
            <I size={17} stroke={1.6} aria-hidden="true" />
            <input
              {...PLAIN}
              className="inp"
              aria-label="Link name"
              placeholder="Name"
              maxLength={BLOCK_LIMITS.linkLabel}
              value={l.label}
              onChange={(e) => patch(i, { label: e.target.value })}
            />
            <input
              {...PLAIN}
              className="inp"
              aria-label="Link address"
              placeholder="https://"
              inputMode="url"
              autoCapitalize="none"
              spellCheck={false}
              value={l.url}
              onChange={(e) => patch(i, { url: e.target.value })}
            />
            <button
              type="button"
              className="edit-icon is-danger"
              aria-label={`Remove ${l.label || "link"}`}
              title="Remove link"
              onClick={() => set((d) => ({ ...d, links: d.links.filter((_, k) => k !== i) }))}
            >
              <IconTrash size={16} />
            </button>
          </div>
        );
      })}
      {draft.links.length < BLOCK_LIMITS.links && (
        <div className="creator-link-add">
          {[...left, ...(left.length === LINK_STARTS.length ? [] : [["", "https://"] as const])].map(([label, url]) => (
            <button
              key={label || "other"}
              type="button"
              className="edit-btn"
              onClick={() => {
                fresh.current = true;
                set((d) => ({ ...d, links: [...d.links, { label: label || "Link", url }] }));
              }}
            >
              <IconPlus size={14} aria-hidden="true" />
              {label || "Other link"}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- blocks ---------- */

/** Adds a block here. Between blocks it is one small button; an empty place offers the four kinds outright. */
function AddBlock({ onAdd, full, place }: { onAdd: (kind: BlockKind) => void; full: boolean; place?: Placement }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  useDismiss(
    open,
    [box],
    () => setOpen(false),
    () => trigger.current?.focus(),
  );
  const choices = ORDER.map((k) => {
    const I = KINDS[k].icon;
    return (
      <button
        key={k}
        type="button"
        role={place ? undefined : "menuitem"}
        className={place ? "edit-btn" : undefined}
        onClick={() => {
          onAdd(k);
          setOpen(false);
        }}
      >
        <I size={16} stroke={1.6} aria-hidden="true" />
        {KINDS[k].label}
      </button>
    );
  });
  if (full) return null;
  if (place)
    return (
      <div className="creator-empty" data-add-block={place}>
        <span>Add {place} the leaderboard</span>
        <span className="creator-empty-kinds">{choices}</span>
      </div>
    );
  return (
    <div className={`edit-insert ${open ? "is-open" : ""}`}>
      <div ref={box} className="edit-insert-box">
        <button
          ref={trigger}
          type="button"
          className="edit-insert-btn"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <IconPlus size={14} />
          Add block
        </button>
        {open && (
          <div className="edit-insert-menu creator-kinds" role="menu">
            {choices}
          </div>
        )}
      </div>
    </div>
  );
}

export function EditBlocks({
  session: { draft, set },
  placement,
  view,
}: {
  session: CreatorSession;
  placement: Placement;
  view: CreatorView;
}) {
  const [fresh, setFresh] = useState<string | null>(null),
    [over, setOver] = useState<number | null>(null);
  const blocks = inPlace(draft.blocks, placement),
    full = draft.blocks.length >= BLOCK_LIMITS.blocks;
  const setBlocks = (f: (b: DraftBlock[]) => DraftBlock[]) => set((d) => ({ ...d, blocks: f(d.blocks) }));
  const add = (kind: BlockKind, at: number) => {
    const next = addBlock(draft.blocks, kind, placement, at);
    setFresh(next.id);
    setBlocks(() => next.blocks);
  };
  const carries = (e: DragEvent) => e.dataTransfer.types.includes(DRAG);
  const drop = (at: number) => ({
    onDragOver: (e: DragEvent) => {
      if (carries(e)) {
        e.preventDefault();
        e.stopPropagation();
        setOver(at);
      }
    },
    onDragLeave: () => setOver(null),
    onDrop: (e: DragEvent) => {
      if (!carries(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setOver(null);
      const id = e.dataTransfer.getData(DRAG),
        was = blocks.findIndex((b) => b.id === id);
      setBlocks((b) => placeBlock(b, id, placement, was >= 0 && was < at ? at - 1 : at));
    },
  });
  return (
    <section
      className="creator-blocks-edit"
      data-edit-blocks={placement}
      aria-label={`Your blocks ${placement} the leaderboard`}
      {...drop(blocks.length)}
    >
      {blocks.map((b, i) => (
        <Fragment key={b.id}>
          {i > 0 && <AddBlock full={full} onAdd={(k) => add(k, i)} />}
          <div className={over === i ? "creator-over" : ""} {...drop(i)}>
            <BlockFrame
              block={b}
              fresh={b.id === fresh}
              view={view}
              up={stepBlock(draft.blocks, b.id, -1) !== null}
              down={stepBlock(draft.blocks, b.id, 1) !== null}
              onStep={(by) => setBlocks((l) => stepBlock(l, b.id, by) ?? l)}
              onPatch={(p) => setBlocks((l) => l.map((x) => (x.id === b.id ? { ...x, ...p } : x)))}
              onRemove={() => setBlocks((l) => l.filter((x) => x.id !== b.id))}
            />
          </div>
        </Fragment>
      ))}
      {blocks.length > 0 ? (
        <AddBlock full={full} onAdd={(k) => add(k, blocks.length)} />
      ) : (
        <div className={over === 0 ? "creator-over" : ""}>
          <AddBlock full={full} place={placement} onAdd={(k) => add(k, 0)} />
        </div>
      )}
      {full && placement === "below" && <p className="creator-note">A page holds {BLOCK_LIMITS.blocks} blocks.</p>}
    </section>
  );
}

function BlockFrame({
  block,
  fresh,
  view,
  up,
  down,
  onStep,
  onPatch,
  onRemove,
}: {
  block: DraftBlock;
  fresh: boolean;
  view: CreatorView;
  up: boolean;
  down: boolean;
  onStep: (by: -1 | 1) => void;
  onPatch: (p: Partial<DraftBlock>) => void;
  onRemove: () => void;
}) {
  const kind = KINDS[block.kind],
    I = kind.icon,
    frame = useRef<HTMLDivElement>(null);
  // A block just added is brought into view with its first field ready.
  useEffect(() => {
    if (fresh) {
      frame.current?.scrollIntoView({
        block: "nearest",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
      frame.current?.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true });
    }
  }, [fresh]);
  return (
    <div
      ref={frame}
      className={`edit-frame creator-frame ${block.hidden ? "is-hidden" : ""}`}
      data-edit-block={block.id}
    >
      <div className="edit-toolbar" role="toolbar" aria-label={`${kind.label} block`}>
        <span
          className="edit-handle"
          draggable
          title="Drag to move"
          aria-hidden="true"
          onDragStart={(e) => {
            e.dataTransfer.setData(DRAG, block.id);
            e.dataTransfer.effectAllowed = "move";
            if (frame.current) e.dataTransfer.setDragImage(frame.current, 12, 12);
          }}
        >
          <IconGripVertical size={16} />
        </span>
        <I size={16} stroke={1.6} aria-hidden="true" />
        <span className="edit-kind">{kind.label}</span>
        {block.hidden && <span className="edit-note">Hidden from visitors</span>}
        <span className="edit-tools">
          <button
            type="button"
            className="edit-icon"
            aria-label="Move up"
            title="Move up"
            disabled={!up}
            onClick={() => onStep(-1)}
          >
            <IconArrowUp size={16} />
          </button>
          <button
            type="button"
            className="edit-icon"
            aria-label="Move down"
            title="Move down"
            disabled={!down}
            onClick={() => onStep(1)}
          >
            <IconArrowDown size={16} />
          </button>
          <button
            type="button"
            className="edit-btn"
            onClick={() => onPatch({ hidden: block.hidden ? undefined : true })}
          >
            {block.hidden ? <IconEye size={15} /> : <IconEyeOff size={15} />}
            {block.hidden ? "Show" : "Hide"}
          </button>
          <button
            type="button"
            className="edit-icon is-danger"
            aria-label={`Remove ${kind.label.toLowerCase()} block`}
            title="Remove"
            onClick={onRemove}
          >
            <IconTrash size={16} />
          </button>
        </span>
      </div>
      <div className="edit-body creator-body">
        <input
          {...PLAIN}
          aria-label="Block title"
          placeholder="Title (optional)"
          maxLength={BLOCK_LIMITS.title}
          className="inline-edit creator-title"
          value={block.title ?? ""}
          onChange={(e) => onPatch({ title: e.target.value || undefined })}
        />
        {block.kind === "text" ? (
          <TextEditor block={block} onPatch={onPatch} />
        ) : block.kind === "image" ? (
          <ImageEditor block={block} view={view} onPatch={onPatch} />
        ) : block.kind === "video" ? (
          <VideoEditor block={block} view={view} onPatch={onPatch} />
        ) : (
          <EmbedEditor block={block} view={view} onPatch={onPatch} />
        )}
      </div>
    </div>
  );
}

type EditorProps = { block: DraftBlock; onPatch: (p: Partial<DraftBlock>) => void };

function TextEditor({ block, onPatch }: EditorProps) {
  return (
    <div>
      <Grow
        first
        label="Text"
        className="creator-text"
        placeholder="Write something"
        max={BLOCK_LIMITS.body}
        value={block.body ?? ""}
        onChange={(body) => onPatch({ body })}
      />
    </div>
  );
}

const Caption = ({ block, onPatch }: EditorProps) => (
  <input
    {...PLAIN}
    aria-label="Caption"
    placeholder="Caption (optional)"
    maxLength={BLOCK_LIMITS.caption}
    className="inline-edit creator-caption"
    value={block.body ?? ""}
    onChange={(e) => onPatch({ body: e.target.value || undefined })}
  />
);

function ImageEditor({ block, view, onPatch }: EditorProps & { view: CreatorView }) {
  const take = (i: Uploaded) => onPatch({ image: i.id, src: i.url });
  if (!block.src)
    return (
      <ImageDrop benchmarkId={view.benchmark.id} onImage={take} className="creator-drop" label="Choose an image">
        <IconPhoto size={20} stroke={1.6} aria-hidden="true" />
        Choose, drop or paste an image
      </ImageDrop>
    );
  return (
    <div className="creator-media">
      <BlockBody block={{ ...block, body: undefined }} view={view} />
      <Caption block={block} onPatch={onPatch} />
      <span className="w-fit">
        <ImageDrop benchmarkId={view.benchmark.id} onImage={take} className="edit-btn" label="Replace the image">
          <IconPhoto size={15} aria-hidden="true" />
          Replace
        </ImageDrop>
      </span>
    </div>
  );
}

function VideoEditor({ block, view, onPatch }: EditorProps & { view: CreatorView }) {
  const video = videoOf(block.url ?? ""),
    typed = !!block.url?.trim(),
    id = useId();
  return (
    <div className="creator-media">
      <input
        {...PLAIN}
        data-first=""
        className="inp"
        aria-label="Video address"
        aria-invalid={typed && !video}
        aria-describedby={typed && !video ? id : undefined}
        placeholder="YouTube or Vimeo link"
        inputMode="url"
        autoCapitalize="none"
        spellCheck={false}
        value={block.url ?? ""}
        onChange={(e) => onPatch({ url: e.target.value })}
      />
      {typed && !video && (
        <p id={id} className="creator-alert">
          Use a YouTube or Vimeo link.
        </p>
      )}
      {video && (
        <>
          <BlockBody block={{ ...block, body: undefined }} view={view} />
          <Caption block={block} onPatch={onPatch} />
        </>
      )}
    </div>
  );
}

/** The value a moment after it stops changing, so a frame is not rebuilt on every key. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

function EmbedEditor({ block, view, onPatch }: EditorProps & { view: CreatorView }) {
  const html = block.html ?? "",
    shown = useSettled(html, 500);
  const [code, setCode] = useState(!html.trim());
  const panel = useId(),
    area = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="creator-media">
      {shown.trim() ? (
        <BlockBody block={{ ...block, html: shown }} view={view} />
      ) : (
        <div className="creator-starters">
          {EMBED_STARTERS.map((s) => (
            <button
              key={s.id}
              type="button"
              className="edit-btn"
              onClick={() => onPatch({ html: s.html, title: block.title ?? s.title })}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
      <div className="creator-embed-tools">
        <button
          type="button"
          className="edit-btn"
          aria-expanded={code}
          aria-controls={panel}
          onClick={() => setCode(!code)}
        >
          <IconCode size={15} aria-hidden="true" />
          {code ? "Close code" : "Edit code"}
        </button>
        <HeightControl block={block} onPatch={onPatch} />
        <a className="creator-text-btn" href="/skill/benchmark-page.md" target="_blank" rel="noreferrer">
          What embeds can do
        </a>
      </div>
      {code && <CodeArea id={panel} areaRef={area} value={html} onChange={(v) => onPatch({ html: v })} />}
    </div>
  );
}

function HeightControl({ block, onPatch }: EditorProps) {
  const [typed, setTyped] = useState(String(block.height ?? 400)),
    [was, setWas] = useState(block.height);
  // Undo, or the creator's agent, can change the height under the field.
  if (block.height !== was) {
    setWas(block.height);
    if (block.height !== undefined) setTyped(String(block.height));
  }
  const fixed = block.height !== undefined;
  const commit = () => {
    const h = Math.max(BLOCK_LIMITS.minHeight, Math.min(BLOCK_LIMITS.maxHeight, Math.round(Number(typed)) || 400));
    setTyped(String(h));
    onPatch({ height: h });
  };
  return (
    <span className="creator-height">
      <span className="seg" role="group" aria-label="Height">
        <button type="button" aria-pressed={!fixed} onClick={() => onPatch({ height: undefined })}>
          Fit content
        </button>
        <button type="button" aria-pressed={fixed} onClick={commit}>
          Fixed
        </button>
      </span>
      {fixed && (
        <label className="creator-px">
          <input
            {...PLAIN}
            className="inp"
            type="number"
            aria-label="Height in pixels"
            min={BLOCK_LIMITS.minHeight}
            max={BLOCK_LIMITS.maxHeight}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => {
              if (typed !== String(block.height)) commit();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
            }}
          />
          px
        </label>
      )}
    </span>
  );
}

/** HTML, with Tab indenting. Esc first lets Tab leave the field again. */
function CodeArea({
  id,
  areaRef,
  value,
  onChange,
}: {
  id: string;
  areaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (v: string) => void;
}) {
  const leave = useRef(false);
  return (
    <textarea
      {...PLAIN}
      id={id}
      ref={areaRef}
      data-first=""
      className="creator-code"
      aria-label="Embed HTML"
      placeholder="Paste or write HTML"
      spellCheck={false}
      autoCapitalize="none"
      maxLength={BLOCK_LIMITS.html}
      rows={14}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          leave.current = true;
          return;
        }
        if (e.key !== "Tab" || e.shiftKey || leave.current) {
          if (e.key !== "Shift") leave.current = false;
          return;
        }
        e.preventDefault();
        const { selectionStart: a, selectionEnd: z } = e.currentTarget,
          el = e.currentTarget;
        onChange(`${value.slice(0, a)}  ${value.slice(z)}`);
        requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
      }}
    />
  );
}
