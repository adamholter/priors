import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { bodyFile, bodyHash, inputKey, noiseIn, sha, type Input } from "./fetch-record";
import { Prober } from "./probe";
import { bodiesDir, replayFrom } from "./source-run";
import type { SourceState } from "./source-cache";
import { SEAL_KEY, sealKeys, unseal } from "./sealed";
import { PERSONALITY_PAIR } from "./sources/aa-personality";

/** Seals `data` the way Artificial Analysis does: AES-256-GCM, IV = SHA-256(key)[0:12], tag last, gzip inside. */
function seal(data: string, mtime = 0) {
  const key = randomBytes(32),
    iv = createHash("sha256").update(key).digest().subarray(0, 12);
  const gz = gzipSync(Buffer.from(data));
  gz.writeUInt32LE(mtime, 4); // the gzip header's packing time
  const c = createCipheriv("aes-256-gcm", key, iv);
  return { key: key.toString("hex"), body: Buffer.concat([c.update(gz), c.final(), c.getAuthTag()]) };
}
/** A Next.js page naming a sealed file the way AA's pages do (an escaped RSC string). */
const page = (key: string, extra = "") =>
  Buffer.from(
    `<script>self.__next_f.push([1,"a:[\\"$\\",\\"$L1\\",null,{\\"manifest\\":{\\"path\\":\\"/data/d90d35643f1066f1.txt\\",\\"key\\":\\"${key}\\"},\\"children\\":[]}]\\n${extra}"])</script>`,
  );
const STRIP = `${PERSONALITY_PAIR}|${SEAL_KEY}`;
const PAGE = "https://aa.test/models",
  FILE = "https://aa.test/data/d90d35643f1066f1.txt";

/** What the scrape records for the pair: the page without its key, the file by what it holds. */
function recorded(p: Buffer, data: string): Input[] {
  const strip = noiseIn(p, STRIP);
  return [
    { url: PAGE, hash: bodyHash(p, strip), bytes: p.length, ...(strip ? { strip } : {}) },
    { url: FILE, hash: sha(Buffer.from(data)), bytes: 0, sealed: true },
  ];
}
const site = (p: Buffer, f: Buffer, late = false) =>
  new Prober(undefined, async (u, _h, signal) => {
    if (late && u.pathname === "/models")
      return new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("aborted"))));
    return { status: 200, headers: {}, body: u.pathname === "/models" ? p : f };
  });

describe("sealed files (Artificial Analysis)", () => {
  it("finds each file's key in a page and opens the file with it", () => {
    const s = seal('{"models":[1]}', 111);
    expect(sealKeys(page(s.key).toString())).toEqual(new Map([["/data/d90d35643f1066f1.txt", s.key]]));
    expect(unseal(s.body, s.key).toString()).toBe('{"models":[1]}');
    expect(() => unseal(s.body, seal("x").key)).toThrow();
  });

  it("compares a page without its keys, but not without the file it names", () => {
    const a = page(seal("x").key),
      b = page(seal("x").key);
    expect(bodyHash(a)).not.toBe(bodyHash(b));
    expect(bodyHash(a, noiseIn(a, STRIP))).toBe(bodyHash(b, noiseIn(b, STRIP)));
    const moved = Buffer.from(b.toString().replace("d90d35643f1066f1", "aaaaaaaaaaaaaaaa"));
    expect(bodyHash(moved, noiseIn(moved, STRIP))).not.toBe(bodyHash(a, noiseIn(a, STRIP)));
  });

  it("calls a page and file sealed again under new keys the same, and keeps the new bytes for the scrape", async () => {
    const data = '{"models":[{"id":"m","score":71.2}]}',
      before = seal(data, 1),
      now = seal(data, 2);
    const inputs = recorded(page(before.key), data);
    const p = site(page(now.key), now.body);
    expect((await p.source(inputs)).verdict).toBe("same");
    // Replayed as it came now: the kept page carries the old key, which does not open the new file.
    expect(p.answer(inputs[0])?.body?.equals(page(now.key))).toBe(true);
    expect(p.answer(inputs[1])?.body?.equals(now.body)).toBe(true);
  });

  it("calls the file changed when what it holds changed, whatever the key", async () => {
    const before = seal('{"models":[{"id":"m","score":71.2}]}'),
      now = seal('{"models":[{"id":"m","score":71.3}]}');
    expect(
      (await site(page(now.key), now.body).source(recorded(page(before.key), '{"models":[{"id":"m","score":71.2}]}')))
        .verdict,
    ).toBe("changed");
  });

  it("calls the file changed when no page names a key that opens it, and unknown when its page did not answer", async () => {
    const data = "{}",
      before = seal(data),
      now = seal(data);
    expect((await site(page(seal(data).key), now.body).source(recorded(page(before.key), data))).verdict).toBe(
      "changed",
    );
    const p = site(page(now.key), now.body, true),
      r = p.source(recorded(page(before.key), data));
    setTimeout(() => p.deadline(), 5);
    expect((await r).verdict).toBe("unknown");
  });

  it("hands the scrape the page and file as they came now, not the kept copies with the old key", async () => {
    const data = "{}",
      before = seal(data),
      now = seal(data);
    const inputs = recorded(page(before.key), data);
    const p = site(page(now.key), now.body);
    await p.source(inputs);
    const replay = replayFrom(
      { id: "aa-sealed-test", inputs, unprobeable: [] } as unknown as SourceState,
      (i) => p.answer(i),
      () => false,
    )!;
    const [pg, file] = [replay(PAGE), replay(FILE)];
    expect(pg?.same && pg.body.equals(page(now.key))).toBe(true);
    expect(
      file?.same && unseal(file.body, sealKeys(pg!.body.toString()).get("/data/d90d35643f1066f1.txt")!).toString(),
    ).toBe(data);
  });
});

describe("sealed files replayed after a CDN 304", () => {
  it("does not hand over a kept file that the key its page names now cannot open", async () => {
    const data = "{}",
      before = seal(data),
      now = seal(data);
    const inputs = recorded(page(before.key), data);
    const dir = bodiesDir("aa-sealed-cdn-test");
    mkdirSync(dir, { recursive: true });
    writeFileSync(bodyFile(dir, inputKey(inputs[1])), before.body);
    inputs[1].etag = 'W/"old"';
    // The page renders now under a new key; the file's conditional ask is answered 304 by a CDN still holding the old sealing.
    const p = new Prober(undefined, async (u) =>
      u.pathname === "/models"
        ? { status: 200, headers: {}, body: page(now.key) }
        : { status: 304, headers: {}, body: Buffer.alloc(0) },
    );
    await p.source(inputs);
    const replay = replayFrom(
      { id: "aa-sealed-cdn-test", inputs, unprobeable: [] } as unknown as SourceState,
      (i) => p.answer(i),
      () => false,
    )!;
    expect(replay(PAGE)?.body.equals(page(now.key))).toBe(true);
    expect(replay(FILE)).toBeUndefined();
    // When the page names the key the kept file opens with, the kept file is used.
    const q = new Prober(undefined, async (u) =>
      u.pathname === "/models"
        ? { status: 200, headers: {}, body: page(before.key) }
        : { status: 304, headers: {}, body: Buffer.alloc(0) },
    );
    await q.source(inputs);
    const again = replayFrom(
      { id: "aa-sealed-cdn-test", inputs, unprobeable: [] } as unknown as SourceState,
      (i) => q.answer(i),
      () => false,
    )!;
    expect(again(FILE)?.body.equals(before.body)).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });
});
