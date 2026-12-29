import { describe, expect, it, vi } from "vitest";
import type { ScrapeContext } from "../../../src/data/types";
import { normalizeLabel } from "../../../src/data/normalize";
import videos from "../fixtures/kingbench/videos.json";
import source, { KINGBENCH_ID, parseKingBench, scoresIn, type Video } from "./kingbench";

describe("KingBench 4", () => {
  const { rows, benchmarks } = parseKingBench(videos as Video[]);
  const score = (label: string) => rows.find((r) => r.modelLabel === label)?.value;

  it("reads every score the KingBench 4 video descriptions state, as a percent of 60", () => {
    expect(Object.fromEntries(rows.map((r) => [r.modelLabel, r.value]))).toEqual({
      "Claude Fable 5.2": 70,
      "Gemini 4 Neon": 63.2,
      "Claude Opus 5.5": 57.8,
      "GPT 6 Astra": 56.5,
      "GPT-6.2 Astra": 56,
      "GPT-6.1 Sol": 55,
      "Gemini 4 Argon": 54.3,
      "Haiku 5.5": 54.2,
      "Kimi K3.1 Pro": 53.7,
      "Gemini 4 Carbon": 53.3,
      "Muse Wonder Full": 53,
      "Qwen 4 Max Preview": 51,
      "GPT-6.2 Sol": 49.3,
      "GLM 5.3": 45.8,
      "Muse Wonder": 45.8,
      "Gemini 4 Hydrogen": 41.5,
    });
    expect(rows.every((r) => normalizeLabel(r.modelLabel).ok)).toBe(true);
    expect(rows.every((r) => r.effort === "high" && r.benchmarkId === KINGBENCH_ID)).toBe(true);
  });

  it("files each model under its newest video and says where the figure came from", () => {
    const opus = rows.find((r) => r.modelLabel === "Claude Opus 5.5")!;
    expect(opus.sourceUrl).toBe("https://www.youtube.com/watch?v=eXeJNYojT3A");
    expect(opus.note).toBe('34.7 of 60, from "Thanks Google! I am cancelling my Claude subscription..." (2026-11-18)');
    expect(score("Kimi K3.1 Pro")).toBe(53.7);
    expect(benchmarks[0].lastUpdated).toBe("2026-11-18");
  });

  it("reads short names as the longer name in the same description", () => {
    const d =
      "I review Google's Gemini 4 Neon on KingBench 4.\n\n🎯 Neon finishes with 37.9 out of 60 (63.2%), behind only Claude Fable 5.2 (42.0).";
    expect(
      parseKingBench([{ id: "x", title: "t", date: "2026-11-18", description: d }, ...(videos as Video[])]).rows.find(
        (r) => r.modelLabel === "Gemini 4 Neon",
      )?.value,
    ).toBe(63.2);
  });

  it("leaves out other benchmarks, costs, teams and KingBench 3", () => {
    expect(scoresIn("🏆 Opus 5.5 scores 75 out of 80 on KingBench 3, while GPT-6 Sol scores 66 out of 80.")).toEqual(
      [],
    );
    const kb4 = "Six KingBench 4 tasks.\n";
    expect(
      scoresIn(`${kb4}📊 The launch blog claims 65.7% on Terminal-Bench 4.0, right next to Opus 5.5 at 66.4%.`),
    ).toEqual([]);
    expect(
      scoresIn(
        `${kb4}🏆 Opus with Sol has the highest comparable total at 44.2 out of 60, with Opus with Sonnet close behind at 43.7.`,
      ),
    ).toEqual([]);
    expect(
      scoresIn(
        `${kb4}💸 On the same three projects, Haiku's estimated API cost is about 85% lower than Opus's, with an average score of 71.3% versus 78.0%.`,
      ),
    ).toEqual([]);
    expect(scoresIn("Carbon scores 32 out of 60 on a test.")).toEqual([]);
  });

  it("reads the effort a model was run at when the video states it, and keeps it when a later video repeats the figure", () => {
    const at = (id: string, date: string, description: string) => ({ id, title: "KingBench 4", date, description });
    const rowsOf = (...v: Video[]) => parseKingBench([...(videos as Video[]), ...v]).rows;
    const first = at("m1", "2026-12-04", "🎯 MiniMax M4 scored 37.1 out of 60 (61.8%) at max effort."),
      later = at("m2", "2026-12-10", "🎯 MiniMax M4 scored 37.1 out of 60.");
    expect(rowsOf(first, later).find((r) => r.modelLabel === "MiniMax M4")).toMatchObject({
      value: 61.8,
      effort: "max",
    });
  });
  it('reads the second figure of "scored 48.5 out of 60 and Sonnet 5.6 scored 43.7"', () => {
    expect(
      scoresIn("KingBench 4: Claude Opus 5.6 scored 48.5 out of 60 and Claude Sonnet 5.6 scored 43.7.").map((x) =>
        x.slice(0, 2),
      ),
    ).toEqual([
      ["Claude Opus 5.6", 80.8],
      ["Claude Sonnet 5.6", 72.8],
    ]);
  });

  it("fails loudly when the descriptions stop yielding scores", () => {
    expect(() => parseKingBench([])).toThrow(/KingBench 4: 0 models/);
  });

  it("asks the channel search again when YouTube answers with an empty page", async () => {
    vi.useFakeTimers();
    try {
      const list = videos as Video[];
      const page = (name: string, data: unknown) => `<script>var ${name} = ${JSON.stringify(data)};</script>`;
      const results = page("ytInitialData", {
        contents: list.map((v) => ({ videoRenderer: { videoId: v.id, title: { runs: [{ text: v.title }] } } })),
      });
      const watch = (v: Video) =>
        page("ytInitialPlayerResponse", {
          videoDetails: { title: v.title, shortDescription: v.description },
          microformat: { playerMicroformatRenderer: { publishDate: v.date } },
        });
      const run = async (empties: number) => {
        let searches = 0;
        const ctx = {
          now: "",
          log: () => {},
          fetchText: async (url: string) =>
            url.includes("/search?")
              ? ++searches > empties
                ? results
                : "<title>YouTube</title>"
              : watch(list.find((v) => url.endsWith(v.id))!),
        } as unknown as ScrapeContext;
        const done = source.scrape(ctx).then(
          (r) => r.rows.length,
          (e: Error) => e.message,
        );
        await vi.runAllTimersAsync();
        return { result: await done, searches };
      };
      expect(await run(2)).toEqual({ result: rows.length, searches: 3 });
      expect((await run(9)).result).toMatch(/no videos in 3 tries \(last page: 22 characters, title "YouTube"\)/);
    } finally {
      vi.useRealTimers();
    }
  });
});
