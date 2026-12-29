import Link from "next/link";
import type { ComponentProps } from "react";
import { ShareCards } from "../ShareCards";

/** Whose ranking this is and how to make your own. In the server-rendered page too, so it does not push the page down when it arrives. */
export function VisitorBanner({ name, surface }: { name: string; surface: string }) {
  return (
    <div
      className="border-b hairline px-4 sm:px-8 py-2 sm:py-2.5 flex items-center justify-center gap-x-4 text-[13px]"
      style={{ background: surface }}
    >
      <span className="text-ink-2 min-w-0">
        <span className="text-ink">{name}</span>’s ranking of AI models
        <span className="max-sm:hidden">. What’s yours?</span>
      </span>
      <Link href="/rank" className="btn !py-1 !text-[12.5px] shrink-0">
        Rank models<span className="max-sm:hidden"> · 1 min</span>
      </Link>
    </div>
  );
}

/** The owner's first look at a page they just published. */
export function PublishedBanner({
  handle,
  surface,
  share,
}: {
  handle: string;
  surface: string;
  share?: ComponentProps<typeof ShareCards>;
}) {
  return (
    <div
      className="border-b hairline px-4 sm:px-8 py-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[13px]"
      style={{ background: surface }}
      role="status"
    >
      <span>
        <span className="text-ink">Your page is live</span>{" "}
        <span className="text-ink-2">at mypriors.com/{handle} and listed on Explore.</span>
      </span>
      {share && <ShareCards {...share} />}
      <Link href={`/${handle}?edit=1` as "/"} className="btn-quiet">
        Customize page
      </Link>
      <Link href="/explore" className="btn-quiet">
        See Explore
      </Link>
    </div>
  );
}
