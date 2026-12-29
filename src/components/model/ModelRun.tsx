"use client";
import { useState, type CSSProperties } from "react";
import { LabLogo } from "@/components/LabLogo";
import { PlanCaveatSources } from "@/components/PlanCaveatSources";
import { labLogo } from "@/data/lab-logos";
import type { ModelProvider } from "@/data/providers";
import type { TokenPrice } from "@/data/subscription";
import type { ModelAvailability, PlanOffer } from "@/lib/model-availability";
import { fee, multiple } from "@/lib/plan-text";
import "./model-run.css";

const FIRST_PLANS = 10,
  FIRST_PROVIDERS = 12;
const HARNESS: Record<string, string> = {
  claudeAgent: "Claude Code",
  codex: "Codex",
  opencode: "OpenCode",
  cursor: "Cursor",
};
const perM = (v: number) => `$${v >= 0.01 ? v.toFixed(3) : v.toPrecision(2)}`;
const pct = (v: number) => `${(v * 100).toFixed(v >= 0.1 ? 1 : 2)}%`;
const day = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const dollars = (v: number) =>
  v < 10 ? `$${v.toFixed(2)}` : `$${Math.round(v >= 1000 ? Math.round(v / 10) * 10 : v).toLocaleString("en-US")}`;
const price = (v: number) => (v === 0 ? "$0" : `$${v >= 0.1 ? v.toFixed(2) : v.toFixed(3)}`);
/** Free first, then the plan that gives the most for its price; plans nobody has measured come last. */
const order = (p: PlanOffer) => (p.free ? -1 : p.ratio || Number.MAX_VALUE);
/** What a month of the plan buys at API prices: the fee over the share of API price its subscribers pay. */
const usage = (p: PlanOffer) => (p.free || !p.ratio || p.feeUsd == null ? undefined : p.feeUsd / p.ratio);
const mark = (p: PlanOffer) => (p.preliminary ? p.preliminary.label.toLowerCase() : p.assumed ? "assumed" : "");

/** Who sells a plan, read from its name as `lib/model-availability.ts` reads it. */
const SELLERS: [RegExp, string][] = [
  [/^Claude\b/, "anthropic"],
  [/^ChatGPT\b/, "openai"],
  [/^Google AI\b/, "google"],
  [/^(SuperGrok|X (Plus|Premium|Super|Ultra))\b/, "xai"],
  [/^Cursor\b/, "cursor"],
  [/^Kimi\b/, "moonshot"],
  [/^GLM\b/, "zhipu"],
  [/^MiniMax\b/, "minimax"],
  [/^MiMo\b/, "xiaomi"],
  [/^Tencent\b/, "tencent"],
  [/^(阿里云|Alibaba\b|Qwen\b)/, "alibaba"],
  [/^Mistral\b/, "mistral"],
  [/^Muse Code\b/, "meta"],
  [/^OpenCode\b/, "opencode"],
  [/^Command Code\b/, "commandcode"],
  [/^Droid\b/, "factory"],
  [/^Ollama\b/, "ollama"],
  [/^Devin\b/, "cognition"],
  [/^DeepRelay\b/, "deeprelay"],
  [/^OpenDesign\b/, "opendesign"],
];
const HOSTS: Record<string, string> = {
  "Google AI Studio": "google",
  "Claude Platform on AWS": "aws",
  "Io Net": "ionet",
};
/** A logo the site has, or an empty slot of the same size so names stay aligned. */
function Mark({ id, name, size }: { id?: string; name: string; size: number }) {
  return labLogo(id)?.file ? (
    <LabLogo lab={id!} name={name} size={size} />
  ) : (
    <span aria-hidden="true" style={{ width: size, height: size, flex: "none" }} />
  );
}

/** Where the model can be run: each plan's fee inside the bar of API usage it buys, in dollars on one linear scale, then the API providers serving it. */
export function ModelRun({ data, token, color }: { data?: ModelAvailability; token?: TokenPrice; color: string }) {
  const [all, setAll] = useState(false);
  const plans = [...(data?.plans ?? [])].sort((a, b) => order(a) - order(b)),
    providers = data?.providers ?? [],
    shown = all ? plans : plans.slice(0, FIRST_PLANS);
  const max = Math.max(
      1,
      ...plans.map((p) => {
        const u = usage(p);
        return u ? Math.max(u, p.feeUsd ?? 0) : 0;
      }),
    ),
    best = plans.find((p) => usage(p))?.plan;
  if (!plans.length && !providers.length && !token)
    return <p className="cap">No plans or API providers are listed for this model.</p>;
  return (
    <div className="rit" style={{ "--rit": color } as CSSProperties}>
      {plans.length > 0 && (
        <section id="availability" className="grid gap-2" data-availability>
          <div className="mp-head">
            <h2>Subscriptions</h2>
          </div>
          <div>
            <div className="rit-w rit-w-cap cap" aria-hidden="true">
              <span>Plan</span>
              <span>A month</span>
              <span className="rit-key">
                <span>
                  <i data-fee />
                  fee
                </span>
                <span>
                  <i />
                  API usage it buys
                </span>
              </span>
              <span>Per 1M</span>
              <span>Value</span>
            </div>
            <ul aria-label="Subscriptions">
              {shown.map((p) => {
                const u = usage(p);
                return (
                  <li key={p.plan}>
                    <div className="rit-w" data-best={p.plan === best || undefined}>
                      <span className="rit-w-name">
                        <Mark id={SELLERS.find(([re]) => re.test(p.plan))?.[1]} name={p.plan} size={20} />
                        <span>
                          {p.plan}
                          {mark(p) && (
                            <>
                              {" "}
                              <small className="cap">{mark(p)}</small>
                            </>
                          )}
                        </span>
                      </span>
                      <span className="num rit-w-fee">{p.free ? "Free" : fee(p.feeUsd)}</span>
                      <span className="rit-w-bar">
                        {u ? (
                          <span className="rit-w-track">
                            <i style={{ width: `${(u / max) * 100}%` }}>
                              <b style={{ width: `${Math.min(1, p.ratio!) * 100}%` }} />
                            </i>
                            <em className="num">{dollars(u)}</em>
                          </span>
                        ) : (
                          !p.free && <span className="cap">not measured</span>
                        )}
                      </span>
                      <span className="num rit-w-per">{token && p.ratio ? perM(token.apiUsd * p.ratio) : ""}</span>
                      <span className="num rit-w-x">{p.ratio ? multiple(p.ratio) : ""}</span>
                    </div>
                    <PlanCaveatSources caveat={p.preliminary} className="rit-src" />
                  </li>
                );
              })}
            </ul>
          </div>
          {plans.length > FIRST_PLANS && (
            <button type="button" className="btn-quiet rit-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? "Show fewer" : `Show all ${plans.length}`}
            </button>
          )}
        </section>
      )}
      {(providers.length > 0 || token) && (
        <section id={plans.length ? undefined : "availability"} className="grid gap-3 min-w-0">
          <div className="mp-head">
            <h2>{providers.length ? "API providers" : "API price"}</h2>
            {token && (
              <span className="rit-list" data-token-price>
                <b className="num">{perM(token.apiUsd)}</b> per 1M at list price
              </span>
            )}
          </div>
          {providers.length > 0 && <Providers rows={providers} />}
        </section>
      )}
      <Method data={data} token={token} />
    </div>
  );
}

/** The numbers providers are compared on. A column nobody has a number for is left out. */
const COLUMNS: { name: string; of: (p: ModelProvider) => string }[] = [
  { name: "In per 1M", of: (p) => (p.input != null ? price(p.input) : "") },
  { name: "Out per 1M", of: (p) => (p.output != null ? price(p.output) : "") },
  { name: "Tok/s", of: (p) => (p.speed ? String(Math.round(p.speed)) : "") },
  { name: "First token", of: (p) => (p.ttft ? `${p.ttft.toFixed(1)}s` : "") },
];

/** Providers with their logos, in two halves on a wide page. */
function Providers({ rows }: { rows: ModelProvider[] }) {
  const [all, setAll] = useState(false),
    cols = COLUMNS.filter((c) => rows.some((p) => c.of(p))),
    shown = all ? rows : rows.slice(0, FIRST_PROVIDERS),
    half = Math.ceil(shown.length / 2);
  const style = { gridTemplateColumns: `minmax(0,1fr) repeat(${cols.length}, ${cols.length > 2 ? 72 : 84}px)` };
  const part = (list: ModelProvider[], second?: boolean) => (
    <div className="min-w-0">
      <div className="rit-host rit-host-cap cap" data-second={second || undefined} style={style} aria-hidden="true">
        <span>Provider</span>
        {cols.map((c) => (
          <span key={c.name}>{c.name}</span>
        ))}
      </div>
      <ul aria-label="API providers">
        {list.map((p) => (
          <li key={p.provider} className="rit-host" style={style}>
            <span className="rit-host-name">
              <Mark id={HOSTS[p.provider] ?? p.provider} name={p.provider} size={18} />
              <span className="truncate" title={p.provider}>
                {p.provider}
              </span>
            </span>
            {cols.map((c) => (
              <span key={c.name} className="num">
                {c.of(p)}
              </span>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <>
      <div className="rit-hosts">
        {part(shown.slice(0, half))}
        {shown.length > 1 && part(shown.slice(half), true)}
      </div>
      {rows.length > FIRST_PROVIDERS && (
        <button type="button" className="btn-quiet rit-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      )}
    </>
  );
}

/** How the figures were made and where they came from, closed until asked for. */
function Method({ data, token }: { data?: ModelAvailability; token?: TokenPrice }) {
  if (!token && !data?.openRouterUrl && !data?.aaUrl) return null;
  return (
    <details className="rit-method">
      <summary className="disclosure disclosure-inline">Method and sources</summary>
      <div className="grid gap-1 pt-1">
        {plansNote(data)}
        {token && (
          <>
            <p>
              A million tokens counted as {pct(token.mix.cache)} cache read, {pct(token.mix.input)} fresh input,{" "}
              {pct(token.mix.cacheWrite ?? 0)} cache write and {pct(token.mix.output)} output.
            </p>
            <p>
              {token.measured ? (
                <>
                  Measured from T3 Code usage in {HARNESS[token.measured.harness] ?? token.measured.harness},{" "}
                  {day(token.measured.start)} to {day(token.measured.end)}, {token.measured.confidence} confidence. One
                  app&rsquo;s users, not everyone&rsquo;s. {perM(token.standardUsd)} at the standard 97 / 2.5 / 0.5 mix.
                </>
              ) : (
                <>Assumed mix: no measured T3 Code usage for this model.</>
              )}
            </p>
          </>
        )}
        <p>
          {data?.openRouterUrl && (
            <a className="underline" href={data.openRouterUrl} target="_blank" rel="noreferrer">
              OpenRouter
            </a>
          )}
          {data?.openRouterUrl && data?.aaUrl && ", "}
          {data?.aaUrl && (
            <a className="underline" href={data.aaUrl} target="_blank" rel="noreferrer">
              Artificial Analysis
            </a>
          )}
        </p>
      </div>
    </details>
  );
}
const plansNote = (data?: ModelAvailability) =>
  data?.plans.some((p) => usage(p)) ? (
    <p>API usage is what a full month of the plan&rsquo;s limits would cost at API prices.</p>
  ) : null;
