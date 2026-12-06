import { expect, it } from "vitest";
import { POST } from "./route";

it("runs at most one optimizer call per batch", async () => {
  const call = (id: number) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "solve_edit", arguments: { moves: "not a list" } } });
  const res = await POST(new Request("http://localhost/mcp", { method: "POST", body: JSON.stringify([call(1), call(2), { jsonrpc: "2.0", id: 3, method: "tools/list" }]) }));
  const replies = await res.json() as { id: number; error?: { message: string } }[];
  expect(replies.find((r) => r.id === 2)?.error?.message).toMatch(/Only one/);
  expect(replies.find((r) => r.id === 1)?.error?.message ?? "").not.toMatch(/Only one/);
  expect(replies.find((r) => r.id === 3)?.error).toBeUndefined();
}, 60_000);
