"use client";
import type { ModelAvailability } from "@/lib/model-availability";
import type { ModelView } from "@/lib/model-view";
import { BestValue } from "./ModelAvailability";
import { ModelDomains } from "./ModelDomains";
import { PlaceRows } from "./PlaceRows";

/** What a model is good and bad at, and the cheapest ways to run it: its standing by category, its best and worst places, and the best value line. */
export function ModelOverview({
  view,
  availability,
  color,
  onCategory,
  onAll,
  onRun,
}: {
  view: ModelView;
  availability?: ModelAvailability;
  color: string;
  onCategory: (cat: string) => void;
  onAll: () => void;
  onRun: () => void;
}) {
  const { domains, ends } = view;
  return (
    <>
      <div className={`grid gap-x-12 gap-y-10 items-start ${domains ? "lg:grid-cols-2" : ""}`}>
        <ModelDomains view={view} color={color} onCategory={onCategory} />
        <div className="grid gap-7 content-start min-w-0">
          {ends.best.length > 0 && (
            <section className="grid gap-1 min-w-0">
              <div className="mp-head">
                <h2>Best at</h2>
              </div>
              <PlaceRows rows={ends.best} color={color} label="Best at" />
            </section>
          )}
          {ends.worst.length > 0 && (
            <section className="grid gap-1 min-w-0">
              <div className="mp-head">
                <h2>Weakest at</h2>
              </div>
              <PlaceRows rows={ends.worst} color={color} label="Weakest at" />
            </section>
          )}
          {view.measured > 0 && (
            <button type="button" className="btn-quiet justify-self-start max-sm:min-h-[44px]" onClick={onAll}>
              All {view.measured} benchmarks
            </button>
          )}
        </div>
      </div>
      {availability && <BestValue data={availability} onMore={onRun} />}
    </>
  );
}
