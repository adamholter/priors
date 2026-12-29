import type { ReactNode } from "react";
import { Wordmark } from "./Wordmark";
import { PhoneTabs, SiteNav } from "./SiteNav";
import { SiteSearchButton } from "./SiteSearch";
import { HeaderAccount } from "./AccountMenu";
import { SettingsButton } from "./SiteSettings";
import type { SiteId } from "./site-places";
import { RankButton } from "./RankButton";

/**
 * The header every page of the site shares, so its height, spacing and contents match everywhere: the wordmark, the places, the
 * universal search (an open field from 1024px, which grows into the free space up to 340px; an icon below that), then Rank models,
 * the page's own actions (`actions`), sign-in and settings. On phones it is one row without the places, which are the bar at the bottom
 * of the window (`PhoneTabs`). The Builder supplies its own account and sharing actions.
 */
export function SiteHeader({
  current,
  actions,
  account = true,
}: {
  current?: SiteId;
  actions?: ReactNode;
  account?: boolean;
}) {
  const builder = current === "builder";
  return (
    <>
      <header
        className={`${builder ? "builder-header lg:sticky top-0 bg-bone z-40" : ""} top-bar site-header flex flex-wrap items-center gap-x-2 sm:gap-x-4 gap-y-2 px-4 sm:px-8 py-2 min-h-14 border-b hairline`}
      >
        <div className="flex items-center gap-3 md:gap-5 shrink-0 sm:min-h-[39px]">
          <Wordmark transitionTypes={builder ? ["nav-back"] : undefined} />
          <span className="max-sm:hidden">
            <SiteNav current={current} />
          </span>
        </div>
        <div className={`max-lg:hidden flex-1 max-w-[340px] ${builder ? "min-w-10 @container" : "min-w-[120px]"}`}>
          <SiteSearchButton wide />
        </div>
        <span className="ml-auto flex items-center gap-1 sm:gap-2">
          <span className="max-sm:hidden lg:hidden">
            <SiteSearchButton />
          </span>
          {current !== "rank" && <RankButton />}
          {actions}
          {account && <HeaderAccount />}
          <SettingsButton />
        </span>
      </header>
      <PhoneTabs current={current} />
    </>
  );
}
