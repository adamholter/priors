import { IconChevronDown } from "@tabler/icons-react";
import "./mix-menu.css";

/** A mix's name as the ranking's title shows it. The chevron stays on the line with the name's last word, however the title wraps. */
export function MixLabel({ name }: { name: string }) {
  const cut = name.lastIndexOf(" ") + 1;
  return <>{name.slice(0, cut)}<span className="whitespace-nowrap">{name.slice(cut)}<span className="mix-menu-chevron"><IconChevronDown size={18} stroke={2} aria-hidden="true" /></span></span></>;
}

/** The title before the editor is there: the same box as `MixMenu`, so nothing moves or repaints when the menu takes its place. */
export const MixName = ({ name }: { name: string }) => <span className="relative inline-block max-w-full"><span className="mix-menu-trigger inline-block"><MixLabel name={name} /></span></span>;
