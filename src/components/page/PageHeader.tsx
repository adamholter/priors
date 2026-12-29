"use client";
import { IconSettings } from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { track } from "@/lib/analytics";
import { HeaderAccount } from "../AccountMenu";
import { BuilderIcon, CompareIcon } from "../compare/icons";
import { RankButton } from "../RankButton";
import { ShareCards } from "../ShareCards";
import { SiteNav } from "../SiteNav";
import { SiteSearchButton } from "../SiteSearch";
import { SettingsButton } from "../SiteSettings";
import { Wordmark } from "../Wordmark";

/** Phones: one short row that scrolls away: logo, Rank models, share, and a menu for the rest. Below 1024px the actions are a second row. */
export function PageHeader({
  handle,
  surface,
  share,
  isOwner,
  editing,
  compareHref,
  builderHref,
  settingsNote,
  onBuilder,
  onEdit,
  onSettings,
}: {
  handle: string;
  surface: string;
  /** What the share button shares; none on a page without an index. */
  share?: ComponentProps<typeof ShareCards>;
  isOwner: boolean;
  editing: boolean;
  compareHref: string;
  builderHref: string;
  settingsNote: string;
  onBuilder: () => void;
  onEdit: () => void;
  onSettings: () => void;
}) {
  return (
    <header
      className="top-bar page-header flex sm:flex-wrap items-center gap-x-2 sm:gap-x-3 xl:gap-x-6 gap-y-2 px-4 sm:px-8 h-14 sm:h-auto sm:min-h-14 sm:py-2 border-b hairline relative lg:sticky top-0 z-10"
      style={{ background: surface + "E6", backdropFilter: "blur(8px)" }}
    >
      <Wordmark />
      <span className="text-grey text-[13px] max-xl:hidden">/ {handle}</span>
      <span className="max-sm:hidden">
        <SiteNav />
      </span>
      <span className="max-xl:hidden flex-1 min-w-[100px] max-w-[240px]">
        <SiteSearchButton wide />
      </span>
      <span className="xl:hidden">
        <SiteSearchButton />
      </span>
      <div className="ml-auto hidden sm:flex items-center justify-end gap-2 xl:gap-3 max-lg:w-full">
        <RankButton />
        <span className="flex items-center">
          {share && <ShareCards compact {...share} />}
          <Link
            href={compareHref as "/compare"}
            onClick={() => track("compare_opened", { from: "profile", handle: handle })}
            className="icon-btn"
            aria-label="Compare"
            data-tip={isOwner ? "Compare with someone" : `Compare with @${handle}`}
          >
            <CompareIcon />
          </Link>
          {isOwner && (
            <Link
              href={builderHref as "/"}
              onClick={onBuilder}
              className="icon-btn"
              aria-label="Open in builder"
              data-tip="Open in builder"
            >
              <BuilderIcon />
            </Link>
          )}
        </span>
        {isOwner ? null : (
          <Link
            href={builderHref as "/"}
            onClick={() => track("remix_clicked", { from: "profile", handle: handle })}
            className="btn inline-flex items-center gap-2"
            title={`Open @${handle}'s mix in the builder as your own copy`}
          >
            <RemixIcon />
            Remix
          </Link>
        )}
        {isOwner && (
          <button type="button" className="btn" onClick={onEdit}>
            {editing ? "Done editing" : "Edit page"}
          </button>
        )}
        {isOwner && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Page settings"
            data-tip="Page settings"
            onClick={onSettings}
          >
            <IconSettings size={18} stroke={1.5} aria-hidden="true" />
          </button>
        )}
        <HeaderAccount />
        <SettingsButton support={false} pageNote={settingsNote} />
      </div>
      <div className="ml-auto flex sm:hidden items-center gap-1">
        <RankButton />
        {share && <ShareCards compact {...share} />}
        {!isOwner && (
          <Link
            href={builderHref as "/"}
            onClick={() => track("remix_clicked", { from: "profile", handle: handle })}
            className="btn !px-3 !py-1.5 inline-flex items-center gap-1.5 text-[12.5px]"
            aria-label="Remix"
          >
            <RemixIcon size={13} />
            <span className="remix-word">Remix</span>
          </Link>
        )}
        <SettingsButton support={false} pageNote={settingsNote} />
        <MobileMenu>
          {isOwner && (
            <Link href={builderHref as "/"} onClick={onBuilder} className="btn-quiet text-center">
              Open in builder
            </Link>
          )}
          <Link href="/explore" className="btn-quiet text-center">
            Explore rankings
          </Link>
          <Link
            href={compareHref as "/compare"}
            onClick={() => track("compare_opened", { from: "profile", handle: handle })}
            className="btn-quiet text-center"
          >
            {isOwner ? "Compare with someone" : "Compare"}
          </Link>
          {isOwner && (
            <button type="button" className="btn text-center" onClick={onEdit}>
              {editing ? "Done editing" : "Edit page"}
            </button>
          )}
          {isOwner && (
            <button type="button" className="btn-quiet text-center" onClick={onSettings}>
              Page settings
            </button>
          )}
        </MobileMenu>
      </div>
    </header>
  );
}

/** Three-dots menu. Content stays mounted while closed so the editor keeps its state and drawer. */
function MobileMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent
          ? e.key === "Escape"
          : !(e.target as HTMLElement).closest(".mobile-menu, .page-editor, dialog")
      )
        setOpen(false);
    };
    addEventListener("pointerdown", close);
    addEventListener("keydown", close);
    return () => {
      removeEventListener("pointerdown", close);
      removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="mobile-menu relative">
      <button type="button" className="icon-btn" aria-label="More" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="5" cy="12" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="19" cy="12" r="1.7" />
        </svg>
      </button>
      <div
        className={`${open ? "grid" : "hidden"} absolute right-0 top-full mt-1.5 w-56 gap-2 p-3 bg-white border hairline rounded-md shadow-[0_18px_40px_-18px_var(--shadow)] z-30 [&>*]:w-full`}
        role="menu"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a,button")) setOpen(false);
        }}
      >
        {children}
      </div>
    </div>
  );
}

const RemixIcon = ({ size = 14 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M6 3v6a3 3 0 0 0 3 3h6a3 3 0 0 1 3 3v6M6 3a2 2 0 1 0 0 .01M18 21a2 2 0 1 0 0-.01M6 21a2 2 0 1 0 0-.01M6 9v12" />
  </svg>
);
