"use client";
import Link from "next/link";
import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import {
  IconArrowsSort,
  IconChartPie,
  IconCheck,
  IconChevronDown,
  IconPencil,
  IconPlus,
  IconRestore,
  IconX,
} from "@tabler/icons-react";
import type { Snapshot } from "@/data/types";
import type { IndexConfig } from "@/engine";
import { isPristineDefault, scoreSource } from "@/lib/default-index";
import { knownLeaders, leadersKey, scoreLeaders, type Leader } from "@/lib/mix-leaders";
import { usePlanResetsOn, withResetsPref } from "@/lib/plan-resets-pref";
import { useSubscriptionPlansPref, withPlansPref } from "@/lib/subscription-plans-pref";
import { LabLogo } from "./LabLogo";
import { openCopyOf, tabPageKey, type PageMixes } from "@/lib/page-mixes";
import { PREFERRED } from "@/onboarding/quality";
import { Recommended } from "./IndexTip";
import { useDismiss, useKeepOnScreen } from "./use-popover";
import "./mix-menu.css";

/** A published index on the Priors Recommended list. A mix that only weights one is the visitor's own. */
const isRecommended = (i: IndexConfig) => !!scoreSource(i) && PREFERRED.some((id) => i.weights[id] > 0);
const NO_MIXES: IndexConfig[] = [];

/**
 * The three leading labs of each mix, worked out after the menu has painted, one mix per task, and only when there is more than one mix to compare.
 * A mix still waiting has no entry. The active mix goes first: it holds focus, so its label settles before the others.
 */
function useTopThree(snapshot: Snapshot, indices: IndexConfig[], activeId: string) {
  const resetsOn = usePlanResetsOn(),
    plansPref = useSubscriptionPlansPref(),
    [, scored] = useReducer((n: number) => n + 1, 0);
  const mixes = useMemo(
    () =>
      (indices.length > 1 ? indices : NO_MIXES).map((mix) => {
        const config = withPlansPref(withResetsPref(mix, resetsOn), plansPref);
        return { id: mix.id, config, key: leadersKey(config) };
      }),
    [indices, resetsOn, plansPref],
  );
  const tops: Record<string, Leader[] | undefined> = Object.fromEntries(
    mixes.map((m) => [m.id, knownLeaders(snapshot, m.key)]),
  );
  const waiting = mixes.filter((m) => !tops[m.id]),
    next = waiting.find((m) => m.id === activeId) ?? waiting[0],
    open = mixes.length;
  useEffect(() => {
    if (!next) return;
    // A timer set in a frame runs after that frame is on screen, so the menu, and each click or key, is drawn before the next mix.
    let timer = 0;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        scoreLeaders(snapshot, next.config, open);
        scored();
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [snapshot, next, open]);
  return tops;
}

type MenuProps = {
  snapshot: Snapshot;
  indices: IndexConfig[];
  active: IndexConfig;
  mixOpen: boolean;
  openMix: () => void;
  /** Published indexes that are not open: picking one switches to it. They are always one click away, so they sit in the same list as the open mixes. */
  published?: IndexConfig[];
  onPublished?: (index: IndexConfig) => void;
  onSelect: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
  /** Adds a copy of the active mix, named from its benchmarks, selects it and returns it. */
  onAdd: () => { id: string; name: string };
  /** The signed-in visitor's page: its mixes that are not open here are listed below the open ones, and picking one opens it. */
  page?: PageMixes | null;
  onOpenPage?: (mix: IndexConfig) => void;
};

function MixPanel({
  snapshot,
  indices,
  active,
  mixOpen,
  openMix,
  published = NO_MIXES,
  onPublished,
  onSelect,
  onAdd,
  onRename,
  onRemove,
  page,
  onOpenPage,
  onClose,
  anchor,
}: MenuProps & { onClose: (restoreFocus: boolean) => void; anchor: RefObject<HTMLElement | null> }) {
  const [renaming, setRenaming] = useState(false),
    [draft, setDraft] = useState("");
  const panel = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null);
  // Singularity Index (recommended) first, then Artificial Analysis, then the visitor's own, whichever is open: switching never reorders the list.
  const rows = useMemo(() => {
    const place = (i: IndexConfig) => ({ si: 0, aa: 1 })[scoreSource(i)!] ?? 2;
    return [...indices, ...published].sort((a, b) => place(a) - place(b));
  }, [indices, published]);
  const tops = useTopThree(snapshot, rows, active.id);
  // Leaders say something only where the mixes disagree about them: the same three logos on every row would be noise.
  const varied = new Set(rows.flatMap((i) => tops[i.id]?.map((t) => t.labId).join() ?? [])).size > 1;
  useDismiss(
    true,
    [panel, anchor],
    () => onClose(false),
    () => onClose(true),
  );
  useKeepOnScreen(true, panel);
  useEffect(() => {
    const first =
      panel.current?.querySelector<HTMLElement>('[aria-checked="true"]') ??
      panel.current?.querySelector<HTMLElement>('[role^="menuitem"]');
    first?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (renaming) input.current?.select();
  }, [renaming]);
  const close = (restore = false) => {
    setRenaming(false);
    onClose(restore);
  };
  const commit = (restore = false) => {
    const name = draft.trim();
    if (name && name !== active.name) onRename(active.id, name);
    close(restore);
  };
  const lone = indices.length === 1;
  const [key] = useState(tabPageKey);
  const onPage = page && onOpenPage ? page.indices.filter((m) => !openCopyOf(indices, page, m, key)) : [];
  // Arrow keys, Home and End move through the rows; a letter jumps to the next row that starts with it; Tab leaves the menu.
  const keys = (e: ReactKeyboardEvent) => {
    const items = [...(panel.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
    if (!items.length || (e.target as HTMLElement).tagName === "INPUT") return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => {
      e.preventDefault();
      items[(i + items.length) % items.length].focus();
    };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at < 0 ? items.length - 1 : at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(items.length - 1);
    else if (e.key === "Tab") onClose(false);
    else if (e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey) {
      const k = e.key.toLowerCase();
      for (let o = 1; o <= items.length; o++) {
        const el = items[(at + o) % items.length];
        if (el.textContent?.trim().toLowerCase().startsWith(k)) {
          el.focus();
          break;
        }
      }
    }
  };
  const icon = { size: 16, stroke: 1.75, "aria-hidden": true } as const;
  return (
    <div ref={panel} role="menu" aria-label="Mixes" className="mix-menu-panel" onKeyDown={keys}>
      <div className="mix-menu-list">
        {rows.map((i) =>
          i.id === active.id && renaming ? (
            <form
              key={i.id}
              className="mix-menu-rename"
              onSubmit={(e) => {
                e.preventDefault();
                commit(true);
              }}
            >
              <input
                ref={input}
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => commit()}
                aria-label="Mix name"
                maxLength={80}
              />
            </form>
          ) : (
            <button
              key={i.id}
              type="button"
              role="menuitemradio"
              aria-checked={i.id === active.id}
              tabIndex={-1}
              title={i.name}
              onClick={() => {
                if (published.includes(i)) onPublished?.(i);
                else onSelect(i.id);
                close(true);
              }}
              className="mix-menu-item"
            >
              <span className="mix-menu-main">
                <span className="mix-menu-name">{i.name}</span>
                {isRecommended(i) && <Recommended />}
              </span>
              {varied && !tops[i.id] && <span className="mix-menu-tops mix-menu-wait" aria-hidden="true" />}
              {varied && tops[i.id] && (
                <span
                  className="mix-menu-tops"
                  role="img"
                  aria-label={tops[i.id]!.length ? `Top 3: ${tops[i.id]!.map((t) => t.name).join(", ")}` : "No ranking"}
                >
                  {tops[i.id]!.map((t, k) => {
                    const lab = snapshot.labs.find((l) => l.id === t.labId);
                    return <LabLogo key={k} lab={t.labId} name={lab?.name ?? t.labId} color={lab?.color} size={14} />;
                  })}
                </span>
              )}
              <span className="mix-menu-check">
                {i.id === active.id && <IconCheck size={16} stroke={2} aria-hidden="true" />}
              </span>
            </button>
          ),
        )}
        {onPage.length > 0 && (
          <>
            <div className="mix-menu-sep" role="separator" />
            <div className="mix-menu-label" role="presentation">
              On @{page!.handle}
            </div>
            {onPage.map((m) => (
              <button
                key={m.id}
                type="button"
                role="menuitem"
                tabIndex={-1}
                title={`Open ${m.name}`}
                onClick={() => {
                  onOpenPage!(m);
                  close(true);
                }}
                className="mix-menu-item"
              >
                <span className="mix-menu-name">{m.name}</span>
              </button>
            ))}
          </>
        )}
      </div>
      <div className="mix-menu-sep" role="separator" />
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        className="mix-menu-item"
        onClick={() => {
          const n = onAdd();
          setDraft(n.name);
          setRenaming(true);
        }}
      >
        <IconPlus {...icon} />
        New mix
      </button>
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        className="mix-menu-item"
        onClick={() => {
          setDraft(active.name);
          setRenaming(true);
        }}
      >
        <IconPencil {...icon} />
        Rename this mix
      </button>
      {!lone && (
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          className="mix-menu-item"
          onClick={() => {
            onRemove(active.id);
            close(true);
          }}
        >
          <IconX {...icon} />
          Close this mix
        </button>
      )}
      {lone && !isPristineDefault(active) && (
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          className="mix-menu-item"
          onClick={() => {
            onRemove(active.id);
            close(true);
          }}
        >
          <IconRestore {...icon} />
          Reset to the default mix
        </button>
      )}
      <div className="mix-menu-sep" role="separator" />
      <Link href="/rank" role="menuitem" tabIndex={-1} className="mix-menu-item" transitionTypes={["nav-forward"]}>
        <IconArrowsSort {...icon} />
        Rank models
      </Link>
      {!mixOpen && (
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          className="mix-menu-item"
          onClick={() => {
            openMix();
            close(false);
          }}
        >
          <IconChartPie {...icon} />
          Change the mix
        </button>
      )}
    </div>
  );
}

/**
 * The ranking's title is the mix's name; clicking it opens the mixes you have open (switch by clicking one), a new mix (a copy of this one),
 * the mixes saved on your page that are not open yet, renaming this one in place, closing it (or resetting the only one), and the two ways to make your own: Rank models and Change the mix.
 * From Faye Quepeerzade's header mockups (November 2026).
 */
export function MixMenu({ onOpen, ...props }: MenuProps & { onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  const name = props.active.name,
    cut = name.lastIndexOf(" ") + 1,
    head = name.slice(0, cut),
    tail = name.slice(cut);
  return (
    <div ref={box} className="relative inline-block max-w-full">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          onOpen?.();
        }}
        className="mix-menu-trigger"
        title="Switch index, or rename or add a mix"
      >
        {/* The chevron stays on the line with the name's last word, however the title wraps. */}
        {head}
        <span className="whitespace-nowrap">
          {tail}
          <span className="mix-menu-chevron">
            <IconChevronDown size={18} stroke={2} aria-hidden="true" />
          </span>
        </span>
      </button>
      {open && (
        <MixPanel
          {...props}
          anchor={box}
          onClose={(restore) => {
            setOpen(false);
            if (restore) trigger.current?.focus();
          }}
        />
      )}
    </div>
  );
}
