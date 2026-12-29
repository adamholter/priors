import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { coreHash, diffText, FROM_HEADER } from "@/lib/core-delta";
import { CORE, readCore } from "./core-store";

const text = (generatedAt: string) =>
  JSON.stringify({ snapshot: { generatedAt, labs: Array.from({ length: 50 }, (_, i) => ({ id: `lab-${i}` })) } });
const [first, second] = ["2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"];
const entries = new Map<string, Response>(),
  request = vi.fn<typeof fetch>();
const page = { cookie: "" };
const difference = async (a: string, b: string, to?: string) => {
  const from = (await coreHash(a)).slice(0, 12);
  return Response.json(
    { from, to: to ?? (await coreHash(b)), ...diffText(a, b) },
    { headers: { [FROM_HEADER]: from } },
  );
};
beforeEach(() => {
  entries.clear();
  page.cookie = "";
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", {
    caches: {
      open: async () => ({
        match: async (k: string) => entries.get(k)?.clone(),
        put: async (k: string, r: Response) => {
          entries.set(k, r);
        },
      }),
    },
  });
  vi.stubGlobal(
    "fetch",
    request.mockReset().mockImplementation(async () => new Response(text(second))),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});
const read = (r: Response) => readCore(r, CORE, { now: true });

it("keeps what it read, names it in the cookie, and builds the next one from it", async () => {
  await read(new Response(text(first)));
  expect(page.cookie).toContain(`priors-core=${(await coreHash(text(first))).slice(0, 12)};`);
  expect(await read(await difference(text(first), text(second)))).toMatchObject({ generatedAt: second });
  expect(request).not.toHaveBeenCalled();
  expect(await entries.get(CORE)!.clone().text()).toBe(text(second));
  expect(page.cookie).toContain((await coreHash(text(second))).slice(0, 12));
});

it("asks for the whole dataset when its copy is gone, is another one, or gives the wrong result", async () => {
  const cases: [string | null, () => Promise<Response>][] = [
    [null, () => difference(text(first), text(second))],
    [text("2026-11-30T00:00:00Z"), () => difference(text(first), text(second))],
    [text(first), () => difference(text(first), text(second), "0".repeat(64))],
    [
      text(first),
      async () => new Response("not json", { headers: { [FROM_HEADER]: (await coreHash(text(first))).slice(0, 12) } }),
    ],
  ];
  for (const [had, answer] of cases) {
    entries.clear();
    request.mockClear();
    if (had) await read(new Response(had));
    expect(await read(await answer())).toMatchObject({ generatedAt: second });
    expect(request.mock.calls.map(([url]) => url)).toEqual([`${CORE}&whole=1`]);
    expect(page.cookie).toContain((await coreHash(text(second))).slice(0, 12));
  }
});

it("never claims a copy it could not keep", async () => {
  vi.stubGlobal("window", {
    get caches() {
      throw Error("blocked");
    },
  });
  expect(await read(new Response(text(first)))).toMatchObject({ generatedAt: first });
  vi.stubGlobal("window", {
    caches: {
      open: async () => ({
        match: async () => undefined,
        put: async () => {
          throw new DOMException("full", "QuotaExceededError");
        },
      }),
    },
  });
  expect(await read(new Response(text(first)))).toMatchObject({ generatedAt: first });
  expect(page.cookie).toBe("");
});
