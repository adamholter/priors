"use client";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { IconPin, IconPinFilled } from "@tabler/icons-react";
import { useMedia } from "../builder-size";

/*
 * Chart settings pinned as a column on the right. One settings panel at a time holds the pin, whichever chart it belongs to.
 * When that chart leaves the page (another chart tab, scatter to bars), the pin waits, and the next chart of the same kind to
 * mount takes it: the column stays and shows the new chart's settings. A reload waits the same way. Another page drops it.
 */
export type PinKind = "chart" | "ranking";
export type SettingsTab = "models" | "data" | "display";
interface Pin {
  kind: PinKind;
  path: string;
  owner: string | null;
  tab: SettingsTab;
  into: HTMLElement;
}
const KEY = "priors:settings-pin";
const restore = (): Pin | null => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    return saved && { ...saved, owner: null };
  } catch {
    return null;
  }
};
const save = () => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(pin, ["kind", "path", "tab"]));
  } catch {
    /* storage blocked */
  }
};
let pin = restore();
const listeners = new Set<() => void>(),
  dropped = new Set<() => void>();
const set = (next: Pin | null) => {
  pin = next;
  save();
  listeners.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};

/** A profile page's theme colors live on its root, so the column is drawn inside it. */
const home = (el: Element) => el.closest<HTMLElement>(".page-root") ?? document.body;

export const unpinSettings = () => {
  if (pin) set(null);
};
export function pinSettings(kind: PinKind, owner: string, tab: SettingsTab, el: Element) {
  byHand = true;
  set({ kind, owner, tab, path: location.pathname, into: home(el) });
  dropped.forEach((f) => f());
}
/** Remembers the open tab, so the next chart opens on it. */
export const pinTab = (tab: SettingsTab) => {
  if (pin) {
    pin.tab = tab;
    save();
  }
};
/** The tab a new chart starts on, in case it takes the pin: the chart it replaces still holds it while this one first draws. */
export const pinnedTab = (kind: PinKind) => (pin?.kind === kind ? pin.tab : undefined);
/** Called when someone pins a panel: whatever else stands on the right makes way. */
export const onPinned = (f: () => void) => {
  dropped.add(f);
  return () => {
    dropped.delete(f);
  };
};

/** Where to draw this chart's pinned settings, or null while they aren't pinned. */
export function usePinned(kind: PinKind, id: string, root: { current: Element | null }) {
  useLayoutEffect(() => {
    const el = root.current;
    if (pin && !pin.owner && pin.kind === kind && el && !el.closest("dialog"))
      set(pin.path === location.pathname ? { ...pin, owner: id, into: home(el) } : null);
    return () => {
      if (pin?.owner === id) set({ ...pin, owner: null });
    };
  }, [kind, id, root]);
  return useSyncExternalStore(
    subscribe,
    () => (pin?.owner === id ? pin.into : null),
    () => null,
  );
}

export const columnOpen = () => !!pin?.owner;
/** Whether some panel's settings stand in the column, which a narrower window hides. */
export function useColumnOpen() {
  const roomy = useMedia("(min-width: 1024px)");
  return useSyncExternalStore(subscribe, columnOpen, () => false) && roomy;
}

// The button moves with the panel, and takes the keyboard's place along when someone moved it.
let byHand = false;
const keepFocus = (el: HTMLButtonElement | null) => {
  if (el && byHand) {
    byHand = false;
    el.focus({ preventScroll: true });
  }
};
export function PinButton({ pinned, toggle }: { pinned: boolean; toggle: () => void }) {
  const name = pinned ? "Unpin" : "Pin to the side";
  return (
    <button
      ref={keepFocus}
      type="button"
      aria-pressed={pinned}
      aria-label={name}
      title={name}
      onClick={() => {
        byHand = true;
        toggle();
      }}
    >
      {pinned ? <IconPinFilled size={16} aria-hidden="true" /> : <IconPin size={16} stroke={1.5} aria-hidden="true" />}
    </button>
  );
}

/** The column. It starts where the page's header ends, wherever that is. */
export function SettingsColumn({ label, children }: { label: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = document.querySelector("header.top-bar");
    const place = () =>
      box.current?.style.setProperty(
        "--dock-top",
        `${Math.max(0, Math.round(header?.getBoundingClientRect().bottom ?? 0))}px`,
      );
    place();
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, []);
  return (
    <aside ref={box} className="settings-dock chart-settings-menu" aria-label={label}>
      {children}
    </aside>
  );
}
