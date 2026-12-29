"use client";
/** The ranking page's shared pieces: its header, footer, step line, dialogs and model marks. */
import Link from "next/link";
import { WarmLink } from "@/components/WarmLink";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { IconArrowRight, IconX } from "@tabler/icons-react";
import { LabLogo } from "@/components/LabLogo";
import { SettingsButton } from "@/components/SiteSettings";
import { SupportLink } from "@/components/SupportLink";
import { Wordmark } from "@/components/Wordmark";
import { labLogo } from "@/data/lab-logos";

export interface ModelInfo {
  name: string;
  labId: string;
  labName: string;
  /** The lab's color, already tuned for the theme. */ color: string;
}
export type Describe = (id: string) => ModelInfo;
/** `--lab` for a surface washed in a model's lab color. */
export const labStyle = (m: ModelInfo, extra?: CSSProperties) => ({ "--lab": m.color, ...extra }) as CSSProperties;

export const Arrow = () => <IconArrowRight size={18} stroke={1.6} aria-hidden="true" />;
/** The lab's own mark with nothing around it; a lab without a logo file gets its initial in its color, not a tile. */
export function Mark({ m, size = 20 }: { m: ModelInfo; size?: number }) {
  if (labLogo(m.labId)?.file)
    return (
      <span className="ob-mark" style={{ width: size, height: size }}>
        <LabLogo lab={m.labId} name={m.labName} size={size} />
      </span>
    );
  return (
    <span
      className="ob-mark ob-initial"
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 1.05), color: m.color }}
    >
      {m.labName.slice(0, 1)}
    </span>
  );
}

export function TopBar({ onHow }: { onHow: () => void }) {
  return (
    <header className="ob-top">
      <Wordmark size={30} />
      <nav className="ob-top-links" aria-label="Site">
        <WarmLink className="text-control" href="/explore" prefetch={false}>
          Explore
        </WarmLink>
        <button type="button" className="text-control" onClick={onHow}>
          How it works
        </button>
        <SupportLink from="onboarding" className="text-control support-link" />
        <SettingsButton className="text-control ob-theme" support={false} />
      </nav>
    </header>
  );
}
export function Foot({ onEvidence }: { onEvidence: () => void }) {
  return (
    <footer className="ob-foot">
      <button type="button" className="text-control" onClick={onEvidence}>
        About the evidence
      </button>
      <Link className="text-control" href="/privacy" prefetch={false}>
        Privacy
      </Link>
    </footer>
  );
}
const STAGES = ["Your calls", "Your ranking", "The evidence"];
export function StepLine({ at }: { at: number }) {
  return (
    <ol className="ob-steps" aria-label="Steps">
      {STAGES.map((s, i) => (
        <li
          key={s}
          data-state={i < at ? "done" : i === at ? "now" : "next"}
          aria-current={i === at ? "step" : undefined}
        >
          <span className="num">0{i + 1}</span>
          <span className="ob-step-name">{s}</span>
        </li>
      ))}
    </ol>
  );
}

/** A dialog that follows `open`, closed by Escape or a press outside it. */
export function Modal({
  open,
  onClose,
  className,
  labelledby,
  children,
}: {
  open: boolean;
  onClose: () => void;
  className: string;
  labelledby: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // Focus the dialog itself: focusing the first field would open a phone's keyboard over the result.
    if (open && !d.open) {
      d.showModal();
      d.focus();
    } else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={`ob-modal ${className}`}
      aria-labelledby={labelledby}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose();
      }}
    >
      {children}
    </dialog>
  );
}
export function CloseButton({ onClose, label = "Close" }: { onClose: () => void; label?: string }) {
  return (
    <button type="button" className="ob-close" onClick={onClose} aria-label={label}>
      <IconX size={20} stroke={1.6} aria-hidden="true" />
    </button>
  );
}
