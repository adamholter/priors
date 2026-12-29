"use client";
import { bestValue } from "@/lib/best-value";
import type { ModelAvailability, PlanOffer } from "@/lib/model-availability";
import { fee, multiple, usd } from "@/lib/plan-text";

/** The plan giving the most API value per dollar: with the cheapest plan and API price, the cheapest ways to run the model. `onMore` shows the rest. */
export function BestValue({ data, onMore }: { data: ModelAvailability; onMore: () => void }) {
  const { best, cheapest, free, api } = bestValue(data);
  if (!best && !free && !api) return null;
  const note = (p: PlanOffer) => (p.preliminary ? p.preliminary.label.toLowerCase() : p.assumed ? "assumed" : "");
  const cells = [
    free && { label: "Free", name: free.plan, value: "free", note: "" },
    best && {
      label: "Best subscription value",
      name: `${best.plan}, ${fee(best.feeUsd)}/mo`,
      value: `${multiple(best.ratio!)} API value`,
      note: note(best),
    },
    cheapest && {
      label: "Cheapest subscription",
      name: `${cheapest.plan}, ${fee(cheapest.feeUsd)}/mo`,
      value: cheapest.ratio ? `${multiple(cheapest.ratio)} API value` : "",
      note: note(cheapest),
    },
    api && {
      label: "Cheapest API",
      name: api.provider,
      value: `${usd(api.input!)} in / ${usd(api.output!)} out per 1M`,
      note: "",
    },
  ].filter((c) => !!c);
  return (
    <section aria-label="Cheapest ways to run it" data-best-value className="border-t hairline pt-4">
      <dl className="flex flex-wrap gap-x-12 gap-y-4">
        {cells.map((c) => (
          <div key={c.label} className="grid gap-0.5 min-w-0">
            <dt className="text-[13px] text-ink-2">{c.label}</dt>
            <dd className="text-[16px] text-ink">{c.name}</dd>
            {c.value && (
              <dd className="text-[13px]">
                <span className="num text-indigo">{c.value}</span>
                {c.note && <span className="cap ml-2">{c.note}</span>}
              </dd>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={onMore}
          className="text-[13px] text-ink-2 underline underline-offset-2 hover:text-ink self-end sm:ml-auto max-sm:min-h-[44px]"
        >
          All plans and providers
        </button>
      </dl>
    </section>
  );
}
