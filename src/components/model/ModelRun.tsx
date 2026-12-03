"use client";
import { useState } from "react";
import { PlanCaveatSources } from "@/components/PlanCaveatSources";
import type { TokenPrice } from "@/data/subscription";
import type { ModelAvailability, PlanOffer } from "@/lib/model-availability";
import { fee, multiple, usd } from "@/lib/plan-text";

const FIRST_PROVIDERS = 8;
const HARNESS: Record<string, string> = { claudeAgent: "Claude Code", codex: "Codex", opencode: "OpenCode", cursor: "Cursor" };
const perM = (v: number) => `$${v >= 0.01 ? v.toFixed(3) : v.toPrecision(2)}`;
const pct = (v: number) => `${(v * 100).toFixed(v >= 0.1 ? 1 : 2)}%`;
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
/** Free first, then the plan that gives the most for its price; plans nobody has measured come last. */
const order = (p: PlanOffer) => (p.free ? -1 : p.ratio || Number.MAX_VALUE);

/** Where the model can be run: what a million tokens cost at API list price and on each subscription, then the API providers serving it. */
export function ModelRun({ data, token, color }: { data?: ModelAvailability; token?: TokenPrice; color: string }) {
  const [all, setAll] = useState(false);
  const plans = [...(data?.plans ?? [])].sort((a, b) => order(a) - order(b)), providers = data?.providers ?? [];
  const shown = all ? providers : providers.slice(0, FIRST_PROVIDERS), api = token?.apiUsd;
  const ratios = plans.flatMap((p) => (!p.free && p.ratio ? [p.ratio] : []));
  const lo = Math.min(...ratios, 1) / 1.35, hi = Math.max(...ratios, 1) * 1.35;
  const x = (ratio: number) => Math.round((Math.log(ratio / lo) / Math.log(hi / lo)) * 10000) / 100;
  if (!plans.length && !providers.length && !token) return <p className="cap">No plans or API providers are listed for this model.</p>;
  return <>
    {(plans.length > 0 || token) && <section id="availability" className="grid gap-2" data-availability>
      <div className="mp-head"><h2>{plans.length ? "Subscriptions" : "Token price"}</h2></div>
      <div className="mp-price">
        <div className="mp-price-row mp-price-cap cap" aria-hidden="true"><span /><span /><span>per 1M</span><span>{plans.length ? "API value" : ""}</span></div>
        {token && <div className="mp-price-row">
          <span className="mp-price-name">API list price</span>
          <span className="mp-price-track" aria-hidden="true">{ratios.length > 0 && <i className="mp-price-ref" style={{ left: `${x(1)}%` }} />}</span>
          <span className="num mp-price-usd">{perM(token.apiUsd)}</span>
          <span className="num mp-price-x">{plans.length ? "1x" : ""}</span>
        </div>}
        {plans.length > 0 && <ul aria-label="Subscriptions">{plans.map((p) => <li key={p.plan}>
          <div className="mp-price-row">
            <span className="mp-price-name"><span className="truncate" title={p.plan}>{p.plan}</span><span className="cap">{[p.free || p.feeUsd == null ? "" : `${fee(p.feeUsd)}/mo`, p.preliminary ? p.preliminary.label.toLowerCase() : p.assumed ? "assumed" : ""].filter(Boolean).join(", ")}</span></span>
            <span className="mp-price-track" aria-hidden="true">
              {!p.free && !!p.ratio && <><i className="mp-price-line" style={{ left: `${Math.min(x(p.ratio), x(1))}%`, width: `${Math.abs(x(1) - x(p.ratio))}%`, background: color }} /><i className="mp-price-ref" style={{ left: `${x(1)}%` }} /></>}
              {(p.free || !!p.ratio) && <i className="mp-price-dot" style={{ left: `${p.free ? 0 : x(p.ratio!)}%`, background: color }} />}
            </span>
            <span className="num mp-price-usd">{p.free ? "free" : api && p.ratio ? perM(api * p.ratio) : ""}</span>
            {p.free ? <span /> : p.ratio ? <span className="num mp-price-x text-indigo">{multiple(p.ratio)}</span> : <span className="cap mp-price-x">not measured</span>}
          </div>
          <PlanCaveatSources caveat={p.preliminary} />
        </li>)}</ul>}
      </div>
      {token && <div className="grid gap-0.5" data-token-price>
        <p className="cap">A million tokens counted as {pct(token.mix.cache)} cache read, {pct(token.mix.input)} fresh input, {pct(token.mix.cacheWrite ?? 0)} cache write and {pct(token.mix.output)} output.</p>
        <p className="cap">{token.measured ? <>Measured from T3 Code usage in {HARNESS[token.measured.harness] ?? token.measured.harness}, {day(token.measured.start)} to {day(token.measured.end)}, {token.measured.confidence} confidence. One app&rsquo;s users, not everyone&rsquo;s. {perM(token.standardUsd)} at the standard 97 / 2.5 / 0.5 mix.</> : <>Assumed mix: no measured T3 Code usage for this model.</>}</p>
      </div>}
    </section>}
    {providers.length > 0 && <section id={plans.length || token ? undefined : "availability"} className="grid gap-2 min-w-0">
      <div className="mp-head"><h2>API providers</h2><span className="cap">{providers.length}</span></div>
      <div>
        <div className="mp-provider mp-provider-cap cap" aria-hidden="true"><span>Provider</span><span>In / out per 1M</span><span>Tok/s</span><span>First</span></div>
        <ul aria-label="API providers">{shown.map((p) => <li key={p.provider} className="mp-provider">
          <span className="truncate" title={p.provider}>{p.provider}</span>
          <span className="num">{p.input != null && p.output != null ? `${usd(p.input)} / ${usd(p.output)}` : ""}</span>
          <span className="num">{p.speed ? Math.round(p.speed) : ""}</span>
          <span className="num">{p.ttft ? `${p.ttft.toFixed(1)}s` : ""}</span>
        </li>)}</ul>
      </div>
      {providers.length > FIRST_PROVIDERS && <button type="button" className="btn-quiet justify-self-start max-sm:min-h-[44px]" onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `Show all ${providers.length}`}</button>}
      <p className="cap">{data?.openRouterUrl && <a className="underline" href={data.openRouterUrl} target="_blank" rel="noreferrer">OpenRouter</a>}{data?.openRouterUrl && data?.aaUrl && ", "}{data?.aaUrl && <a className="underline" href={data.aaUrl} target="_blank" rel="noreferrer">Artificial Analysis</a>}</p>
    </section>}
  </>;
}
