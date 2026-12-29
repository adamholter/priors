import Link from "next/link";
import { IconArrowsSort, IconChartBar, IconCompass } from "@tabler/icons-react";
import { BigSearch } from "@/components/BigSearch";
import { Stage } from "@/components/Stage";
import { NotFoundTracker } from "./NotFoundTracker";

export const metadata = { title: "Page not found", robots: { index: false } };

const DOORS = [
  { href: "/explore", label: "Explore rankings", icon: IconCompass },
  { href: "/rank", label: "Rank models · 1 min", icon: IconArrowsSort },
  { href: "/builder", label: "Open the builder", icon: IconChartBar },
] as const;

/** Any address that leads nowhere: a mistyped handle, a model that left the data, a broken link. */
export default function NotFound() {
  return (
    <Stage
      title="Nothing at this address"
      lead="The page may have been renamed or removed, or the link may be incomplete. Published rankings are listed on Explore."
      account={false}
    >
      <NotFoundTracker />
      <BigSearch label="Search or ask" fromPath />
      <div className="stg-doors">
        {DOORS.map((d) => (
          <Link key={d.href} href={d.href}>
            <d.icon size={26} stroke={1.5} aria-hidden="true" />
            <span>{d.label}</span>
          </Link>
        ))}
      </div>
    </Stage>
  );
}
