import { describe, expect, it } from "vitest";
import { BLOCK_LIMITS, checkAbout, checkBlocks, videoOf } from "../../convex/benchmarkPageRules";
import { cleanEmail, cleanRequest, cleanXHandle } from "../../convex/requestRules";
import { addBlock, draftOf, EMPTY_DRAFT, placeBlock, problemIn, storable, type DraftBlock } from "./creator-draft";

const text = (id: string, placement?: "above"): DraftBlock => ({
  id,
  kind: "text",
  body: id,
  ...(placement ? { placement } : {}),
});
const order = (blocks: DraftBlock[] | null) =>
  blocks?.map((b) => `${b.id}${b.placement === "above" ? "^" : ""}`).join(" ");
const file = "kg2abc" as NonNullable<DraftBlock["image"]>;

describe("moving blocks", () => {
  const page = [text("a", "above"), text("b"), text("c")];
  it("drops a block anywhere, and never loses or repeats one", () => {
    expect(order(placeBlock(page, "c", "above", 0))).toBe("c^ a^ b");
    expect(order(placeBlock(page, "a", "below", 99))).toBe("b c a");
    expect(order(placeBlock(page, "missing", "above", 0))).toBe("a^ b c");
  });
  it("adds a block with an id nothing on the page has", () => {
    const one = addBlock(page, "text", "above", 0),
      two = addBlock(one.blocks, "text", "below", 0);
    expect([one.id, two.id]).toEqual(["text", "text-2"]);
    expect(order(two.blocks)).toBe("text^ a^ text-2 b c");
  });
});

describe("what is saved", () => {
  it("leaves image addresses, empty blocks and empty links behind", () => {
    const d = {
      ...EMPTY_DRAFT,
      description: "  ",
      links: [
        { label: "X", url: "https://" },
        { label: "Paper", url: "arxiv.org/abs/1" },
      ],
      blocks: [
        { id: "i", kind: "image" as const, image: file, src: "https://x/y" },
        { id: "e", kind: "embed" as const },
        { id: "v", kind: "video" as const, url: " " },
      ],
    };
    expect(storable(d)).toEqual({
      links: [{ label: "Paper", url: "arxiv.org/abs/1" }],
      blocks: [{ id: "i", kind: "image", image: file }],
    });
    expect(problemIn(d)).toBeNull();
  });
  it("says what is wrong instead of saving it", () => {
    expect(problemIn({ ...EMPTY_DRAFT, links: [{ label: "", url: "example.com" }] })).toMatch(/name/);
    expect(problemIn({ ...EMPTY_DRAFT, links: [{ label: "Bad", url: "javascript:alert(1)" }] })).toMatch(
      /not a web address/,
    );
    expect(
      problemIn({ ...EMPTY_DRAFT, blocks: [{ id: "v", kind: "video", url: "https://example.com/clip" }] }),
    ).toMatch(/YouTube or Vimeo/);
    expect(
      problemIn({
        ...EMPTY_DRAFT,
        blocks: [{ id: "t", kind: "text", title: "Notes", body: "x".repeat(BLOCK_LIMITS.body + 1) }],
      }),
    ).toMatch(/^Notes is \d+ characters/);
    expect(problemIn({ ...EMPTY_DRAFT, description: "x".repeat(BLOCK_LIMITS.description + 1) })).toMatch(
      /limit is 1200/,
    );
  });
  it("round-trips a stored page", () => {
    const page = {
      description: "Ours",
      links: [{ label: "Code", url: "https://github.com/a/b" }],
      blocks: [text("a", "above")],
    };
    expect(storable(draftOf(page))).toEqual(page);
  });
});

describe("rules the server shares", () => {
  it("takes image and video blocks, and refuses ones with nothing behind them", () => {
    expect(checkBlocks([{ id: "i", kind: "image", image: file, body: " A caption ", src: "https://evil" }])).toEqual({
      ok: true,
      blocks: [{ id: "i", kind: "image", image: file, body: "A caption" }],
    });
    expect(checkBlocks([{ id: "i", kind: "image" }]).ok).toBe(false);
    expect(checkBlocks([{ id: "v", kind: "video", url: "youtu.be/dQw4w9WgXcQ" }])).toEqual({
      ok: true,
      blocks: [{ id: "v", kind: "video", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }],
    });
    expect(checkBlocks([{ id: "v", kind: "video", url: "https://example.com" }]).ok).toBe(false);
  });
  it("frames only YouTube and Vimeo, from any of their addresses", () => {
    for (const u of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=4",
      "https://m.youtube.com/shorts/dQw4w9WgXcQ",
      "youtu.be/dQw4w9WgXcQ?si=x",
    ])
      expect(videoOf(u)?.embed).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoOf("https://vimeo.com/76979871")?.embed).toBe("https://player.vimeo.com/video/76979871?dnt=1");
    for (const u of [
      "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ",
      "https://evil.com/youtube.com/embed/dQw4w9WgXcQ",
      "javascript:alert(1)",
      "https://youtube.com/watch?v=<script>",
    ])
      expect(videoOf(u)).toBeNull();
  });
  it("keeps a description to one paragraph and links to http(s)", () => {
    expect(checkAbout({ description: " a\n\nb\u0000 ", links: [{ label: " Code ", url: "github.com/a" }] })).toEqual({
      ok: true,
      description: "a b",
      links: [{ label: "Code", url: "https://github.com/a" }],
    });
    expect(checkAbout({ description: "", links: [] })).toEqual({ ok: true });
    expect(checkAbout({ links: [{ label: "x", url: "data:text/html,x" }] }).ok).toBe(false);
  });
});

describe("a claim", () => {
  const claim = { kind: "claim", benchmarkId: "colleague-bench", text: "" };
  it("names a benchmark and a way to reach its maker, and nothing else is needed", () => {
    expect(cleanRequest({ ...claim, contact: "https://x.com/canz101" })).toEqual({
      ok: true,
      value: { kind: "claim", benchmarkId: "colleague-bench", text: "", contact: "@canz101" },
    });
    expect(cleanRequest({ ...claim, contact: "me@lab.org", text: "My repo links here" })).toMatchObject({
      ok: true,
      value: { contact: "me@lab.org", text: "My repo links here" },
    });
    const once = cleanRequest({ ...claim, contact: "@canz101" });
    expect(once.ok && cleanRequest(once.value)).toEqual(once);
  });
  it("is refused without either", () => {
    expect(cleanRequest({ ...claim, contact: " " })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/reach you/),
    });
    expect(cleanRequest({ ...claim, contact: "call me maybe" }).ok).toBe(false);
    for (const benchmarkId of [undefined, "", "../x", "a b"])
      expect(cleanRequest({ ...claim, benchmarkId, contact: "@a" }).ok).toBe(false);
  });
  it("a bug report may name a benchmark, and nothing else carries one", () => {
    expect(cleanRequest({ kind: "bug", text: "x", benchmarkId: "y" })).toEqual({
      ok: true,
      value: { kind: "bug", benchmarkId: "y", text: "x" },
    });
    expect(cleanRequest({ kind: "bug", text: "x", benchmarkId: "../y" })).toEqual({
      ok: true,
      value: { kind: "bug", text: "x" },
    });
    expect(cleanRequest({ kind: "feature", text: "x", benchmarkId: "y" })).toEqual({
      ok: true,
      value: { kind: "feature", text: "x" },
    });
  });
  it("reads handles and emails as people type them", () => {
    for (const h of ["@Ada_1", "Ada_1", "x.com/Ada_1", "https://twitter.com/Ada_1/", "https://www.x.com/Ada_1?s=20"])
      expect(cleanXHandle(h)).toBe("@Ada_1");
    for (const h of ["", "a b", "@toolongforahandle", "https://evil.com/ada", "me@lab.org"])
      expect(cleanXHandle(h)).toBeNull();
    expect(cleanEmail(" me@lab.org ")).toBe("me@lab.org");
    for (const e of ["me@lab", "@lab.org", "a b@lab.org", "me@lab..org"]) expect(cleanEmail(e)).toBeNull();
  });
});
