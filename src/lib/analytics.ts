import type { PostHog } from "posthog-js";

/** Named product events. Autocapture already records clicks and pageviews; these add meaning. */
export type AnalyticsEvent =
  | "onboarding_completed"
  | "index_changed"
  | "profile_claimed"
  | "assistant_asked"
  | "assistant_saved"
  | "page_not_found"
  | "chart_exported"
  | "custom_theme_added"
  | "share_card_opened"
  | "share_card_shared"
  | "onboarding_started"
  | "onboarding_bracket_done"
  | "onboarding_compare_more"
  | "onboarding_skipped"
  | "onboarding_fit_started"
  | "publish_clicked"
  | "publish_declined"
  | "share_menu_opened"
  | "onboarding_edit_order"
  | "remix_clicked"
  | "explore_x_clicked"
  | "dom_guarded"
  | "support_clicked"
  | "site_search_opened"
  | "site_search_query"
  | "rank_cta_clicked"
  | "compare_opened"
  | "compare_link_copied"
  | "compare_changed"
  | "request_sent"
  | "benchmark_claimed"
  | "version_notice"
  | "benchmark_star"
  | "benchmark_star_many"
  | "benchmarks_to_mix"
  | "chart_tab_changed"
  | "index_tip"
  | "chart_setting_changed"
  | "subsidies_interacted"
  | "priorsbench_explored"
  | "threed_view_changed";

/**
 * Record 12% of sessions that stay at least 8s, plus any session that hits a crash or rageclick. PostHog gives 5,000 recordings a month
 * free and stops there ($0 limit); at 15% we made about 170 a day (Dec 10-15, 2026), just over.
 */
export const REPLAY_SAMPLE_RATE = 0.12;
export const REPLAY_MIN_MS = 8000;
const REPLAY_KEY = "priors:replay";

export function shouldSampleReplay(
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
  rng: () => number = Math.random,
): boolean {
  try {
    const saved = storage?.getItem(REPLAY_KEY);
    if (saved === "1" || saved === "0") return saved === "1";
    const picked = rng() < REPLAY_SAMPLE_RATE;
    storage?.setItem(REPLAY_KEY, picked ? "1" : "0");
    return picked;
  } catch {
    return rng() < REPLAY_SAMPLE_RATE;
  }
}

const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();

/**
 * Exceptions that are not Priors bugs, kept out of error tracking so its inbox shows real ones: cross-origin "Script error."
 * (extensions, other sites' scripts), the benign ResizeObserver loop note, wallet and extension messaging, Outlook's link
 * scanner, and view transitions the browser cancels when a newer navigation starts (Nov 2-16, 2026: about 1,400 of 1,500).
 */
export const EXCEPTION_NOISE =
  /^Script error\.?$|ResizeObserver loop|window\.ethereum|runtime\.sendMessage|Object Not Found Matching Id|provider is disconnected|ViewTransition|view transition|Transition was (skipped|aborted)/i;
/**
 * Every frame of the error comes from code with no file: a script an extension or the console put into the page. Ours always names its chunk.
 * (Dec 21-28, 2026: 87 of 110 errors, from one injected "draw" loop.) An error with no frames at all says nothing, so it stays.
 */
function isInjected(props: Record<string, unknown> | undefined): boolean {
  const list = props?.$exception_list as { stacktrace?: { frames?: { filename?: string }[] } }[] | undefined;
  const frames = Array.isArray(list) ? list.flatMap((e) => e?.stacktrace?.frames ?? []) : [];
  return frames.length > 0 && frames.every((f) => !f.filename || f.filename === "<anonymous>");
}
export function isNoiseException(props: Record<string, unknown> | undefined): boolean {
  if (isInjected(props)) return true;
  const values =
    (props?.$exception_values as unknown[] | undefined) ??
    (props?.$exception_list as { value?: unknown }[] | undefined)?.map((e) => e?.value);
  return !!values?.length && values.every((v) => typeof v === "string" && EXCEPTION_NOISE.test(v));
}
/** Controls people click fast on purpose. The `.ph-no-` classes are PostHog's own defaults, which a list of our own replaces. */
export const RAGECLICK_IGNORE = [
  'input[type="checkbox"]',
  'label:has(input[type="checkbox"])',
  '[role="checkbox"]',
  "button[aria-expanded]",
  "button[aria-pressed]",
  "summary",
  '[role="switch"]',
  ".ph-no-rageclick",
  ".ph-no-capture",
];
/** The browser opens a dropdown or puts the caret in a field without changing the page, which PostHog reads as a click that did nothing. */
export const DEADCLICK_IGNORE = ["select", "input", "textarea", ".ph-no-deadclick", ".ph-no-capture"];
// Never start capture on account callbacks, even when they land on a public page.
// Check the fragment too. OAuth clients can return values there instead of in the query.
const PRIVATE_PARAMS = [
  "code",
  "access_token",
  "id_token",
  "refresh_token",
  "token",
  "ticket",
  "password",
  "api_key",
  "session_token",
  "__clerk_ticket",
  "__clerk_handshake",
];
const privateKeys = new Set(PRIVATE_PARAMS);
export function privateAnalyticsLocation({ pathname, search, hash }: Pick<Location, "pathname" | "search" | "hash">) {
  if (/^\/(admin|sign-in|sign-up)(\/|$)/.test(pathname)) return true;
  for (const part of [search, hash]) {
    if (!part.includes("=")) continue;
    for (const key of new URLSearchParams(part.slice(1)).keys()) {
      const lower = key.toLowerCase();
      if (lower.startsWith("__clerk_") || privateKeys.has(lower)) return true;
    }
  }
  return false;
}

let loading: Promise<PostHog> | null = null;

/** PostHog is over 300 KB and nothing on screen depends on it, so it downloads after the page has settled, or at the first event. Off without a key, and never on localhost. */
export function startAnalytics(): Promise<PostHog> | null {
  if (
    typeof window === "undefined" ||
    !key ||
    privateAnalyticsLocation(window.location) ||
    /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)
  )
    return null;
  return (loading ??= import("posthog-js").then(({ default: posthog }) => {
    let recording = false,
      paused = false;
    const enableReplay = () => {
      if (recording || privateAnalyticsLocation(window.location)) return;
      recording = true;
      posthog.startSessionRecording(true);
    };
    posthog.init(key, {
      api_host: "/ingest",
      ui_host: "https://us.posthog.com",
      defaults: "2026-08-30",
      // Anonymous visitors are counted without person profiles; signed-in users get one (see AnalyticsIdentity).
      person_profiles: "identified_only",
      // Sampled client-side (REPLAY_SAMPLE_RATE after 8s, or on a crash or a rageclick outside RAGECLICK_IGNORE) to avoid recording short bounces and 100% of traffic.
      disable_session_recording: true,
      session_recording: { maskAllInputs: true, recordHeaders: false, recordBody: false },
      mask_personal_data_properties: true,
      custom_personal_data_properties: [...PRIVATE_PARAMS, "email", "redirect_url"],
      capture_dead_clicks: { css_selector_ignorelist: DEADCLICK_IGNORE },
      // Ticking several models, or opening and closing rows and panels quickly, is three clicks in a second, not frustration, and each
      // rageclick starts a recording: these toggles were most of the rageclicks in early December.
      rageclick: { css_selector_ignorelist: RAGECLICK_IGNORE },
      // Uncaught errors reach error tracking; error.tsx and global-error.tsx report the ones React catches.
      capture_exceptions: true,
      // No surveys run here, and their script is 48 KB on every page.
      disable_surveys: true,
      before_send: (event) => {
        // The app can navigate here after the SDK loaded on a different route. The pageview of that navigation stops the recorder, so
        // nothing on a private page waits in its buffer to be sent from the next public one, where it starts again.
        if (privateAnalyticsLocation(window.location)) {
          if (recording) {
            recording = false;
            paused = true;
            posthog.stopSessionRecording();
          }
          return null;
        }
        if (paused) {
          paused = false;
          enableReplay();
        }
        if (event?.event === "$exception" && isNoiseException(event.properties)) return null;
        if (event?.event === "$exception" || event?.event === "$rageclick") enableReplay();
        return event;
      },
    });
    if (shouldSampleReplay(window.sessionStorage)) {
      window.setTimeout(() => {
        if (document.visibilityState !== "hidden") enableReplay();
      }, REPLAY_MIN_MS);
    }
    // The page-translation guard (DOM_GUARD_SCRIPT) stepped in: count it, with the languages, once per page.
    let guarded = false;
    window.addEventListener("priors:dom-guard", () => {
      if (guarded) return;
      guarded = true;
      posthog.capture("dom_guarded", {
        page_lang: document.documentElement.lang,
        browser_lang: navigator.language,
        translated: /translated/.test(document.documentElement.className),
      });
    });
    return posthog;
  }));
}

/** Runs once PostHog is up. The returned function cancels it, for effects whose values have moved on. */
export function whenAnalytics(run: (posthog: PostHog) => void): () => void {
  let live = true;
  startAnalytics()
    ?.then((posthog) => {
      if (live) run(posthog);
    })
    .catch(() => {
      /* a blocked download only loses analytics */
    });
  return () => {
    live = false;
  };
}

/** A crash an error boundary caught, so it still gets reported. */
export function reportError(error: Error & { digest?: string }, boundary: "page" | "root") {
  whenAnalytics((posthog) => {
    posthog.startSessionRecording(true);
    posthog.captureException(error, { boundary, digest: error.digest });
  });
}

/** No-op with no key, on localhost, or on the server. */
export function track(event: AnalyticsEvent, props?: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  whenAnalytics((posthog) => posthog.capture(event, props));
}

/** Streamed missing pages can have HTTP 200. Reuse the SDK's pathname without copying query parameters into custom fields. */
export function trackNotFound() {
  if (typeof window === "undefined" || privateAnalyticsLocation(window.location)) return;
  track("page_not_found");
}
