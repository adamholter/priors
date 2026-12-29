import { describe, expect, it } from "vitest";
import { barsOption } from "./bars-option";
import { seriesLines } from "./chart-reading";
import type { ScatterPoint } from "./scatter-option";
import { LIGHT_PALETTE, echarts } from "./theme";

const bar = (model: string, effort: string, x: number): ScatterPoint => ({
  x,
  r: {
    model: { id: model, name: model.toUpperCase() },
    variant: { id: `${model}@${effort}`, effort },
    score: 50,
    rank: 1,
  } as ScatterPoint["r"],
});

describe("what the chart settings agent reads", () => {
  it("names every metric bar by its model and effort, starred or not, and skips the gaps between groups", () => {
    const chart = echarts.init(null, null, { renderer: "svg", ssr: true, width: 600, height: 400 });
    chart.setOption(
      barsOption({
        bars: [bar("solo", "default", 189), bar("duo", "low", 200), bar("duo", "high", 210)],
        labs: [],
        xName: "Latency",
        formatValue: String,
        pal: LIGHT_PALETTE,
        narrow: false,
        highlight: ["duo@low"],
      }),
    );
    const option = chart.getOption() as { xAxis: { data: unknown[] }[]; series: Parameters<typeof seriesLines>[0] };
    chart.dispose();
    expect(seriesLines(option.series, option.xAxis[0].data)).toEqual([
      "bar bars (3 points): SOLO (189); DUO low (200); DUO high (210)",
    ]);
  });
});
