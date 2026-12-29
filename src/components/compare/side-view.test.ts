import { expect, it } from "vitest";
import { coreSnapshot } from "@/data/client-snapshot";
import { loadSnapshot } from "@/data/load";
import { PICKER_PRESETS } from "@/lib/compare-ref";
import { mixRows, pairUp } from "@/lib/compare";
import { choiceFromPreset, type Choice } from "./choice";
import { firstBoard, moversOf, sideView, TOPS, type SideView } from "./side-view";

/** Everything the page draws from two sides, at every setting and with any of its movers chosen. */
function drawn(a: SideView, b: SideView) {
  return TOPS.flatMap((top) =>
    [false, true].map((same) => {
      const { a: pa, b: pb } = pairUp(a.placed, b.placed, same),
        movers = moversOf(pa, pb, Math.min(top, Math.max(pa.length, pb.length)));
      const places = (v: SideView) =>
        movers.map((m) => Object.entries(v.places).map(([id, p]) => [id, p.of, p.rank[m.modelId]]));
      return { pa, pb, movers, a: places(a), b: places(b), mix: mixRows(a.benchmarks, b.benchmarks) };
    }),
  );
}

it("the server's first board shows what the browser would work out from the dataset, at every setting and swapped", async () => {
  const server = (await loadSnapshot())!,
    browser = coreSnapshot(server);
  const presets = PICKER_PRESETS.map((id) => choiceFromPreset(server, id)).filter((c): c is Choice => !!c);
  const own = new Map(presets.map((c) => [c, sideView(browser, c)]));
  for (const a of presets)
    for (const b of presets)
      if (a !== b) {
        const first = firstBoard(server, a, b, presets);
        expect(drawn(first.a, first.b)).toEqual(drawn(own.get(a)!, own.get(b)!));
        expect(drawn(first.b, first.a)).toEqual(drawn(own.get(b)!, own.get(a)!));
      }
});
