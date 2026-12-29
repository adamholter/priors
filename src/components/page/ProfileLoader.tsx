"use client";
import Link from "next/link";
import { readCore } from "../core-store";
import { useEffect, useState } from "react";
import type { Snapshot } from "@/data/types";
import { mergeImports } from "@/lib/import-merge";
import { findTab } from "@/lib/page-layout";
import { presetStyle, resolveAccent, resolvePreset } from "@/lib/page-presets";
import { useTheme } from "../Theme";
import { SettingsButton } from "../SiteSettings";
import { Wordmark } from "../Wordmark";
import { IndexPage } from "./IndexPage";
import { VisitorBanner } from "./PageBanners";
import type { Profile } from "./profile";
import { watchSnapshot } from "../snapshot-sync";
import { avatarSrc, bannerSrc } from "@/lib/avatar";

/** Render the profile identity immediately, then load calculation rows for its charts. */
export function ProfileLoader({
  profile,
  version,
  edit,
  tab,
  linkedHighlight,
  linkedView,
  leaders,
}: {
  profile: Profile;
  version: string;
  edit: boolean;
  tab?: string;
  linkedHighlight?: string;
  linkedView?: string;
  leaders: { id: string; name: string; score: number }[];
}) {
  const { dark: siteDark } = useTheme();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const address = `/api/snapshot?view=core&packed=2&version=${encodeURIComponent(version)}`;
    fetch(address, { signal: controller.signal })
      .then(async (response) => {
        // New data was published after this page rendered: the page's own numbers are from the old
        // snapshot, so reload it (once) instead of showing an error.
        if (response.status === 409 && reloadForNewData()) return null;
        if (!response.ok)
          throw new Error(
            response.status === 409
              ? "Benchmark data changed. Please reload the page."
              : "Could not load benchmark data.",
          );
        return readCore(response, address, { signal: controller.signal });
      })
      .then((data) => {
        if (!data) return;
        if (data.generatedAt !== version) throw new Error("Benchmark data changed. Please reload the page.");
        if (!controller.signal.aborted) setSnapshot(mergeImports(data, profile.imports ?? []).snapshot);
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : "Could not load benchmark data.");
      });
    return () => controller.abort();
  }, [version, profile.imports, retry]);
  const loadedVersion = snapshot?.generatedAt;
  useEffect(() => {
    if (!loadedVersion) return;
    return watchSnapshot({
      version: loadedVersion,
      interval: 30 * 60_000,
      immediate: false,
      onSnapshot: (fresh) => setSnapshot(mergeImports(fresh, profile.imports ?? []).snapshot),
    });
  }, [loadedVersion, profile.imports]);
  if (snapshot)
    return (
      <IndexPage
        profile={profile}
        snapshot={snapshot}
        edit={edit}
        tab={tab}
        linkedHighlight={linkedHighlight}
        linkedView={linkedView}
      />
    );
  const preset = resolvePreset(profile.theme, siteDark);
  const surface = preset.bg;
  return (
    <div
      className="page-root min-h-screen"
      data-dark={preset.dark || undefined}
      style={presetStyle(preset, resolveAccent(profile.theme, preset)) as React.CSSProperties}
    >
      <header
        className="flex items-center px-4 sm:px-8 h-12 sm:min-h-14 border-b hairline"
        style={{ background: surface }}
      >
        <Wordmark />
        <div className="ml-auto flex items-center gap-2">
          <div className="load-bar w-24 h-6" />
          <SettingsButton support={false} />
        </div>
      </header>
      {!edit && <VisitorBanner name={profile.displayName} surface={surface} />}
      {profile.bannerUrl && (
        <div className="page-banner-frame">
          <img {...bannerSrc(profile.bannerUrl)} alt="" className="page-banner" />
        </div>
      )}
      <main
        className={`max-w-[1100px] mx-auto px-5 sm:px-8 grid gap-6 sm:gap-14 ${profile.bannerUrl ? "pb-12" : "py-5 sm:py-12"}`}
        aria-busy={!error}
      >
        <section className={`flex items-start gap-4 sm:gap-5 ${profile.bannerUrl ? "-mt-8 sm:-mt-10" : ""}`}>
          {profile.avatarUrl ? (
            <img
              src={avatarSrc(profile.avatarUrl, 80)}
              alt=""
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover shrink-0"
              style={{ boxShadow: `0 0 0 4px ${surface}` }}
            />
          ) : (
            <div
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-hair-2 grid place-items-center serif text-3xl text-ink-2 shrink-0"
              style={{ boxShadow: `0 0 0 4px ${surface}` }}
            >
              {profile.displayName[0]}
            </div>
          )}
          <div className={`grid gap-1 min-w-0 ${profile.bannerUrl ? "pt-9 sm:pt-11" : ""}`}>
            <h1 className="text-[28px] sm:text-[34px] leading-tight">{profile.displayName}</h1>
            <p className="text-[13px] text-grey">mypriors.com/{profile.handle}</p>
            {profile.bio && <p className="text-[15px] text-ink-2 mt-1">{profile.bio}</p>}
          </div>
        </section>
        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-[21px] sm:text-[24px]">
              {(findTab(profile.indices, tab) ?? profile.indices[0])?.name ?? "Rankings"}
            </h2>
            <Link href="/" className="text-[12px] text-ink-2 underline">
              Build your own
            </Link>
          </div>
          {leaders.length ? (
            <ol className="grid gap-2 text-[13px]">
              {leaders.map((r, i) => (
                <li key={`${i}-${r.name}`} className="grid grid-cols-[28px_minmax(0,1fr)_48px] gap-3">
                  <span className="cap text-right">{i + 1}</span>
                  <Link
                    prefetch={false}
                    href={`/models/${encodeURIComponent(r.id)}` as "/"}
                    className="truncate no-underline text-inherit hover:underline"
                  >
                    {r.name}
                  </Link>
                  <span className="num text-right">{r.score.toFixed(1)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <div className="load-bar w-full h-48" />
          )}
        </section>
        <div className="load-bar w-full h-48" />
        <div role="status" className="text-[12px] text-grey">
          {error ? (
            <>
              {error}{" "}
              <button
                type="button"
                className="underline"
                onClick={() => {
                  setError("");
                  setRetry((n) => n + 1);
                }}
              >
                Retry
              </button>
            </>
          ) : (
            "Loading charts…"
          )}
        </div>
      </main>
    </div>
  );
}

/** Reloads the page for newly published data, at most once a minute per page so a stale cache can't loop. */
function reloadForNewData() {
  try {
    const key = `priors:reloaded:${location.pathname}`,
      last = Number(sessionStorage.getItem(key) ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return false;
  }
  location.reload();
  return true;
}
