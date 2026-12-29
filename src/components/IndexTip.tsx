"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { IconRosetteDiscountCheck, IconX } from "@tabler/icons-react";
import { RECOMMENDED_NAME } from "@/onboarding/quality";
import { track } from "@/lib/analytics";
import "./index-tip.css";

const SEEN = "priors:index-tip";

/** Priors' mark for an index it recommends, the same one its benchmark page carries. */
export function Recommended() {
  return (
    <span className="index-rec">
      <IconRosetteDiscountCheck size={14} stroke={1.6} aria-hidden="true" />
      {RECOMMENDED_NAME}
    </span>
  );
}

/** Open once per browser, shortly after the ranking draws, and only while `eligible`. Anything that ends that closes it for good. */
export function useIndexTip(eligible: boolean): [boolean, () => void] {
  const [open, setOpen] = useState(false);
  if (open && !eligible) setOpen(false);
  useEffect(() => {
    if (!eligible) return;
    const t = setTimeout(() => {
      try {
        if (localStorage.getItem(SEEN)) return;
        localStorage.setItem(SEEN, "1");
      } catch {
        return; /* storage blocked: it would come back on every visit */
      }
      setOpen(true);
    }, 900);
    return () => clearTimeout(t);
  }, [eligible]);
  return [open, () => setOpen(false)];
}

/**
 * A first visit's one pointer (Adam, 2026-12-16): the title switches the index, and here is another to try. It points at the title's
 * chevron, from the empty space beside it where the card fits and from below where it does not. It never takes focus.
 * Goes inside the box that holds the title.
 */
export function IndexTip({ name, onTry, onClose }: { name: string; onTry: () => void; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null),
    latest = useRef(onClose);
  useEffect(() => {
    latest.current = onClose;
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) latest.current();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  useLayoutEffect(() => {
    const el = card.current!,
      host = el.parentElement!,
      mark = host.querySelector<HTMLElement>(".mix-menu-chevron");
    if (!mark) return;
    const place = () => {
      const h = host.getBoundingClientRect(),
        m = mark.getBoundingClientRect(),
        w = el.offsetWidth,
        x = m.left + m.width / 2 - h.left;
      const beside = h.right - m.right >= w + 24,
        left = beside ? m.right - h.left + 16 : Math.max(0, Math.min(x - 28, h.width - w));
      el.dataset.side = beside ? "right" : "below";
      el.style.left = `${left}px`;
      el.style.top = `${beside ? m.top + m.height / 2 - h.top - el.offsetHeight / 2 - 8 : m.bottom - h.top + 12}px`;
      el.style.setProperty("--at", `${x - left}px`);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(host);
    watch.observe(mark.closest("button")!);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={card} role="dialog" aria-label="Switch the index" className="index-tip">
      <p>Switch the index here.</p>
      <div className="index-tip-row">
        <button
          type="button"
          className="rank-btn"
          onClick={() => {
            track("index_tip", { action: "try" });
            onTry();
            onClose();
          }}
        >
          Try {name}
        </button>
        <Recommended />
      </div>
      <button
        type="button"
        className="index-tip-close"
        aria-label="Close"
        title="Close"
        onClick={() => {
          track("index_tip", { action: "close" });
          onClose();
        }}
      >
        <IconX size={16} stroke={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
