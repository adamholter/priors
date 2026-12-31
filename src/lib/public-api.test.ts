import { describe, expect, it } from "vitest";
import type { Snapshot } from "@/data/types";
import { BATON_MESSAGE, FROM_BATON, withMessage, withNotice } from "./api-notice";
import { subsidySellers } from "./model-availability";
import { answer, dayFile, LATEST_FILE, publicApi } from "./public-api";

const row = (benchmarkId: string, variantId: string, value: number, extra = {}) => ({
  benchmarkId,
  variantId,
  value,
  observedAt: "2026-12-30",
  sourceUrl: "https://simple-bench.com",
  ...extra,
});
const bench = (id: string, extra = {}) => ({
  id,
  name: id,
  sourceId: id,
  url: "https://simple-bench.com",
  description: "",
  unit: "percent",
  higherIsBetter: true,
  category: "reasoning",
  ...extra,
});
const snapshot = (change = {}): Snapshot =>
  ({
    version: 1,
    date: "2026-12-30",
    generatedAt: "2026-12-30T10:00:00Z",
    labs: [{ id: "lab", name: "Lab", color: "" }],
    models: ["a", "b"].map((id) => ({
      id,
      name: id.toUpperCase(),
      labId: "lab",
      kind: "llm",
      reasoning: true,
      aliases: [],
    })),
    variants: [
      { id: "a@high", modelId: "a", effort: "high" },
      { id: "b@default", modelId: "b", effort: "default" },
    ],
    benchmarks: [
      bench("one"),
      bench("two", { higherIsBetter: false, versionPolicy: { kind: "fresh", supersedes: "one" } }),
      bench("price", { proxy: true }),
    ],
    observations: [
      row("one", "b@default", 40),
      row("one", "a@high", 60, { costUsd: 0.2 }),
      row("two", "a@high", 9),
      row("two", "b@default", 3),
      row("one", "a@low", 99, { details: { priorsEstimate: true } }),
      row("price", "a@high", 1),
    ],
    series: [],
    sources: [],
    ...change,
  }) as unknown as Snapshot;

describe("public API", () => {
  it("lists published scores best first and leaves out our estimates and prices", () => {
    const api = publicApi(snapshot());
    expect(api.benchmarks.map((b) => b.id)).toEqual(["one", "two"]);
    expect(api.benchmark("one")).toMatchObject({
      license: "MIT",
      replacedBy: "two",
      scores: [
        { model: "a", name: "A", effort: "high", score: 60, costUsd: 0.2 },
        { model: "b", score: 40 },
      ],
    });
    expect(api.benchmark("two")).toMatchObject({ scores: [{ model: "b" }, { model: "a" }] });
    expect(api.model("a")).toMatchObject({ scores: [{ benchmark: "one" }, { benchmark: "two" }] });
    expect(api.benchmark("price")).toBeUndefined();
  });

  it("changes a version only when that item's own content changes", () => {
    const before = publicApi(snapshot()),
      // A later scrape that read the same scores again.
      same = publicApi(
        snapshot({
          generatedAt: "2026-12-30T11:00:00Z",
          observations: snapshot().observations.map((o) => ({ ...o, observedAt: "2026-12-31" })),
        }),
      ),
      after = publicApi(snapshot({ observations: [...snapshot().observations, row("two", "a@max", 1)] }));
    expect(same.version).toBe(before.version);
    expect(after.version).not.toBe(before.version);
    const versions = (api: typeof before) => Object.fromEntries(api.benchmarks.map((b) => [b.id, b.version]));
    expect(versions(after).one).toBe(versions(before).one);
    expect(versions(after).two).not.toBe(versions(before).two);
    expect(after.benchmark("two")).toMatchObject({ version: versions(after).two });
  });

  it("ranks models for a topic and gives their places, as JSON or CSV", () => {
    // Six models, best to worst on both benchmarks; f ties e on the first and has no result on the second.
    const ids = ["a", "b", "c", "d", "e", "f"],
      s = snapshot({
        models: ids.map((id) => ({
          ...{ id, name: id.toUpperCase(), labId: "lab", kind: "llm", reasoning: true, aliases: [] },
          releaseDate: "2026-12-01",
        })),
        variants: ids.map((id) => ({ id: `${id}@high`, modelId: id, effort: "high" })),
        benchmarks: [
          bench("money", { category: "professional", description: "Work of a financial analyst." }),
          bench("ward", { category: "professional", description: "Notes a doctor writes." }),
          bench("code", { category: "coding", higherIsBetter: false }),
        ],
        observations: ids.flatMap((id, i) => [
          row("money", `${id}@high`, 90 - Math.min(i, 4) * 10),
          ...(id === "f" ? [] : [row("code", `${id}@high`, i + 1)]),
        ]),
      });
    const ask = (path: string, query: string) => answer(s, [path], new URLSearchParams(query));
    expect(ask("places", "topic=finance,coding&models=e,f")).toMatchObject({
      body: {
        topics: [
          { topic: "finance", benchmarks: 1 },
          { topic: "coding", benchmarks: 1 },
        ],
        benchmarks: [
          { id: "money", models: 6, places: { e: 5, f: 5 } },
          { id: "code", models: 5, places: { e: 5 } },
        ],
      },
    });
    expect(ask("places", "topic=coding&models=a,f&format=csv")).toMatchObject({
      csv: "benchmark,name,topics,models measured,A,F\ncode,code,coding,5,1,\n",
    });
    expect(ask("top", "topic=nothing-like-it")).toMatchObject({ status: 400 });
    expect(ask("top", "topic==1%2B1")).toMatchObject({ status: 400 });
    expect(ask("top", `topic=${ids.join(",")},g,h,i,j,k`)).toMatchObject({ status: 400 });
    expect(ask("top", "topic=code,coding")).toMatchObject({ body: { topics: [{ topic: "code" }] } });
    expect(ask("top", "category=coding")).toMatchObject({ status: 400 });
    expect(ask("top", "top=0")).toMatchObject({ status: 400 });
    expect(ask("top", "models=nope")).toMatchObject({ status: 404 });
  });

  it("gives each plan's value per dollar as the page does, and names a reset by its time", () => {
    const url = "https://example.com/reset";
    const s = snapshot({
      benchmarks: [
        ...snapshot().benchmarks,
        bench("subscription-token-price", { proxy: true, unit: "usd-per-mtok", higherIsBetter: false }),
      ],
      observations: [
        ...snapshot().observations,
        row("subscription-token-price", "a@high", 0.5, {
          details: { plan: "Claude Pro", feeUsd: 20, ratio: 0.1, listPrice: 5, confidence: "measured", plans: [] },
        }),
      ],
      planResets: [
        {
          ...{ labId: "anthropic", plan: "Claude", source: "x", url },
          events: ["2026-12-01T00:00:00Z", "2026-12-20T00:00:00Z"].map((at) => ({ at, kind: "reset", url })),
        },
      ],
    });
    const seller = subsidySellers(s)[0],
      found = answer(s, ["subsidies"]);
    expect(found).toMatchObject({
      body: {
        version: publicApi(s).version,
        companies: [
          {
            id: seller.id,
            defaultPlan: seller.plans[0].plan,
            plans: [{ feeUsd: 20, models: [{ id: "a", valuePerDollar: 10 }] }],
          },
        ],
        resets: [{ id: "anthropic", events: [{ id: "2026-12-20T00:00:00Z" }, { id: "2026-12-01T00:00:00Z" }] }],
      },
    });
    expect(answer(s, ["subsidies"], new URLSearchParams("format=csv"))).toMatchObject({
      csv: expect.stringContaining("Anthropic,Claude Pro,20,10,,A,a,lab,10,,"),
    });
    expect(answer(s, ["subsidies"], new URLSearchParams("plan=x"))).toMatchObject({ status: 400 });
  });

  it("carries the webhook notice for a few days only, ahead of an unchanged answer", () => {
    const body = { version: "x" };
    expect(Object.keys(withNotice(body, Date.parse("2027-01-01")))).toEqual(["notice", "version"]);
    expect(withNotice(body, Date.parse("2027-01-07"))).toBe(body);
  });

  it("says hello to the app baton only, and only for a few days", () => {
    const body = { version: "x" },
      now = Date.parse("2027-01-01"),
      agent = new RegExp(`^${FROM_BATON.has[0].value}$`);
    expect(withMessage(body, true, now)).toEqual({ message: BATON_MESSAGE, version: "x" });
    expect(withMessage(body, false, now)).toBe(body);
    expect(withMessage(body, true, Date.parse("2027-01-07"))).toBe(body);
    expect(["baton", "baton/1.2", "Mozilla/5.0", "baton-sdk", "curl/8"].map((a) => agent.test(a))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  it("sends whole copies to GitHub and explains a wrong address", () => {
    const s = snapshot(),
      day = (date: string) => answer(s, ["dataset"], new URLSearchParams({ date }));
    expect(answer(s, ["dataset"])).toEqual({ redirect: LATEST_FILE });
    expect(day("2026-12-30")).toEqual({ redirect: LATEST_FILE });
    expect(day("2026-11-01")).toEqual({ redirect: dayFile("2026-11-01") });
    expect(day("../x")).toMatchObject({ status: 400 });
    expect(answer(s, ["benchmarks", "nope"])).toMatchObject({ status: 404 });
    expect(answer(s, ["nope"])).toMatchObject({ status: 404 });
    expect(answer(s, [])).toMatchObject({ body: { version: publicApi(s).version } });
  });
});
