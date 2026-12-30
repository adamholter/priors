import { gzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { backupRows, isEventPath, readCapped, withoutQuota } from "./analytics-backup";

const NOW = Date.parse("2026-12-30T13:00:00Z");
const event = (name: string, properties: Record<string, unknown> = {}, rest: Record<string, unknown> = {}) => ({
  uuid: `id-${name}`,
  event: name,
  timestamp: "2026-12-30T12:59:58.000Z",
  properties: {
    distinct_id: "user_1",
    $device_id: "device_1",
    token: "phc_x",
    $session_id: "s",
    $pathname: "/rank",
    ...properties,
  },
  ...rest,
});

it("keeps the useful fields and none of the token, address or user agent", () => {
  const click = event("$autocapture", {
    $el_text: "Looks right",
    $elements_chain: 'button.ob-find:attr__class="ob-find"text="Looks right";main:attr__class="x"',
    $current_url: "https://mypriors.com/rank?code=secret",
    $raw_user_agent: "Mozilla",
  });
  const [row] = backupRows({ api_key: "phc_x", batch: [click] }, "US", NOW);
  expect(row).toMatchObject({
    id: "id-$autocapture",
    ts: NOW - 2000,
    visitor: "device_1",
    user: null,
    path: "/rank",
    country: "US",
    label: "Looks right",
    props: null,
  });
  expect(row.element).toBe('button.ob-find:attr__class="ob-find"text="Looks right"');
  expect(JSON.stringify(row)).not.toMatch(/secret|phc_x|Mozilla/);
});

it("keeps our own properties and page speed, and links a signed-in visitor", () => {
  const [row] = backupRows(
    [event("chart_tab_changed", { tab: "cost", $web_vitals_LCP_value: 900, $lib: "web", $is_identified: true })],
    null,
    NOW,
  );
  expect(JSON.parse(String(row.props))).toEqual({ tab: "cost", $web_vitals_LCP_value: 900 });
  expect(row).toMatchObject({ visitor: "device_1", user: "user_1" });
});

it("skips heatmaps, fixes a wrong clock and survives junk", () => {
  expect(backupRows({ batch: [event("$$heatmap"), null, 4, { event: 1 }] }, null, NOW)).toEqual([]);
  expect(backupRows(event("$pageview", {}, { timestamp: "2019-01-01T00:00:00Z" }), null, NOW)[0].ts).toBe(NOW);
  expect(backupRows(event("$pageview", {}, { timestamp: undefined }), null, NOW)[0].ts).toBe(NOW);
  expect(backupRows(null, null, NOW)).toEqual([]);
  expect(backupRows({ batch: "x" }, null, NOW)).toEqual([]);
});

it("copies events, not recordings or flags", () => {
  expect([["e"], ["i", "v0", "e"], ["batch"]].every(isEventPath)).toBe(true);
  expect([["s"], ["flags"], ["static", "array.js"]].some(isEventPath)).toBe(false);
});

it("hides the quota signal that would make browsers stop sending", () => {
  expect(withoutQuota('{"status":1,"quota_limited":["events"]}')).toBe('{"status":1}');
  expect(withoutQuota('{"status":1}')).toBe('{"status":1}');
  expect(withoutQuota("quota_limited")).toBe("quota_limited");
});

it("stops a small zipped body that unzips to far more than the limit", async () => {
  const unzip = (text: string) =>
    new Response(new Uint8Array(gzipSync(text))).body!.pipeThrough(new DecompressionStream("gzip"));
  expect(gzipSync("0".repeat(20_000_000)).length).toBeLessThan(50_000);
  await expect(readCapped(unzip("0".repeat(20_000_000)), 1_000_000)).rejects.toThrow("too large");
  expect(new TextDecoder().decode(await readCapped(unzip('{"a":1}'), 1_000_000))).toBe('{"a":1}');
});
