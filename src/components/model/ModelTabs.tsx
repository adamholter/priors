"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { MODEL_TABS, type ModelTab } from "@/lib/model-tabs";

/**
 * The model page's four subjects. The bar stays at the top of the window while its tab scrolls (under the phone's site row when that
 * is showing), and then also names the model (`lead`, wide screens). Left and right arrows, Home and End move between tabs. `spot`
 * marks where the bar sits in the page, so a switch can start the new tab at its top. Each tab is a link to itself (`hrefOf`), so a
 * tap before the page's scripts have run still opens it.
 */
export function ModelTabBar({
  tab,
  onTab,
  hrefOf,
  spot,
  lead,
  trailing,
}: {
  tab: ModelTab;
  onTab: (t: ModelTab) => void;
  hrefOf: (t: ModelTab) => string;
  spot: RefObject<HTMLDivElement | null>;
  lead: ReactNode;
  trailing: ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null),
    [stuck, setStuck] = useState(false);
  useEffect(() => {
    const read = () => setStuck((spot.current?.getBoundingClientRect().top ?? 1) < 0);
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, [spot]);
  const key = (e: KeyboardEvent) => {
    const at = MODEL_TABS.findIndex(([id]) => id === tab),
      n = MODEL_TABS.length;
    // Space presses a tab as it would a button (a link only answers Enter).
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === " ") {
      e.preventDefault();
      (e.target as HTMLElement).click();
      return;
    }
    const to =
      e.key === "ArrowRight"
        ? (at + 1) % n
        : e.key === "ArrowLeft"
          ? (at + n - 1) % n
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? n - 1
              : -1;
    if (to < 0) return;
    e.preventDefault();
    onTab(MODEL_TABS[to][0]);
    (list.current?.children[to] as HTMLElement | undefined)?.focus({ preventScroll: true });
  };
  return (
    <>
      <div ref={spot} aria-hidden="true" />
      <div className="mp-tabbar" data-stuck={stuck || undefined}>
        <div className="mp-wrap mp-tabbar-in">
          {stuck && <span className="mp-tabbar-lead">{lead}</span>}
          <div ref={list} role="tablist" aria-label="About this model" onKeyDown={key}>
            {MODEL_TABS.map(([id, name]) => (
              <a
                key={id}
                id={`tab-${id}`}
                href={hrefOf(id)}
                role="tab"
                aria-selected={tab === id}
                aria-controls={`panel-${id}`}
                tabIndex={tab === id ? 0 : -1}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  onTab(id);
                }}
              >
                {name}
              </a>
            ))}
          </div>
          <span className="mp-tabbar-end">{trailing}</span>
        </div>
      </div>
    </>
  );
}

/** Every panel is in the page the server draws, so all of it is there to be read and indexed; only the picked one shows. */
export function ModelPanel({ id, tab, children }: { id: ModelTab; tab: ModelTab; children: ReactNode }) {
  return (
    <div
      id={`panel-${id}`}
      role="tabpanel"
      aria-labelledby={`tab-${id}`}
      hidden={tab !== id}
      data-model-tab={id}
      className="mp-panel"
    >
      {children}
    </div>
  );
}
