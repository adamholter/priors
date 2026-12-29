import { checkAbout, checkBlocks, videoOf } from "../../convex/benchmarkPageRules";
import type { BenchmarkBlock, BenchmarkLink } from "../../convex/validators";

/** What a creator edits on their benchmark's page, as the editor holds it: the stored fields plus the addresses of its images. */
export interface DraftBlock extends BenchmarkBlock {
  src?: string;
}
export interface Draft {
  description: string;
  links: BenchmarkLink[];
  cover?: BenchmarkBlock["image"];
  coverUrl?: string;
  blocks: DraftBlock[];
}
export type Placement = "above" | "below";
export type BlockKind = BenchmarkBlock["kind"];

export const EMPTY_DRAFT: Draft = { description: "", links: [], blocks: [] };
export const placeOf = (b: Pick<BenchmarkBlock, "placement">): Placement => b.placement ?? "below";
export const inPlace = <T extends Pick<BenchmarkBlock, "placement">>(blocks: T[], place: Placement) =>
  blocks.filter((b) => placeOf(b) === place);

export function draftOf(page: {
  description?: string;
  links?: BenchmarkLink[];
  cover?: BenchmarkBlock["image"];
  coverUrl?: string;
  blocks: DraftBlock[];
}): Draft {
  return {
    description: page.description ?? "",
    links: page.links ?? [],
    cover: page.cover,
    coverUrl: page.coverUrl,
    blocks: page.blocks,
  };
}

const put = (b: DraftBlock, place: Placement): DraftBlock => {
  const { placement: _was, ...rest } = b;
  void _was;
  return place === "above" ? { ...rest, placement: "above" } : rest;
};

/** Puts a block at `index` of one place, counted without it. The page's order is everything above the leaderboard, then everything below. */
export function placeBlock(blocks: DraftBlock[], id: string, place: Placement, index: number): DraftBlock[] {
  const block = blocks.find((b) => b.id === id);
  if (!block) return blocks;
  const rest = blocks.filter((b) => b.id !== id),
    above = inPlace(rest, "above"),
    below = inPlace(rest, "below"),
    into = place === "above" ? above : below;
  into.splice(Math.max(0, Math.min(into.length, index)), 0, put(block, place));
  return [...above, ...below];
}

/** One step up or down the page. Past the edge of its place a block crosses the leaderboard. Null when there is nowhere to go. */
export function stepBlock(blocks: DraftBlock[], id: string, by: -1 | 1): DraftBlock[] | null {
  const block = blocks.find((b) => b.id === id);
  if (!block) return null;
  const place = placeOf(block),
    group = inPlace(blocks, place),
    at = group.findIndex((b) => b.id === id),
    to = at + by;
  if (to >= 0 && to < group.length) return placeBlock(blocks, id, place, to);
  if (place === "above") return by > 0 ? placeBlock(blocks, id, "below", 0) : null;
  return by < 0 ? placeBlock(blocks, id, "above", inPlace(blocks, "above").length) : null;
}

/** A new, empty block at `index` of a place, with an id nothing on the page has. */
export function addBlock(
  blocks: DraftBlock[],
  kind: BlockKind,
  place: Placement,
  index: number,
): { blocks: DraftBlock[]; id: string } {
  const taken = new Set(blocks.map((b) => b.id));
  let id: string = kind;
  for (let n = 2; taken.has(id); n++) id = `${kind}-${n}`;
  return { blocks: placeBlock([...blocks, put({ id, kind }, place)], id, place, index), id };
}

/** A block with nothing in it yet: kept in the editor, never saved. */
export const unfinished = (b: BenchmarkBlock) =>
  b.kind === "text"
    ? !b.body?.trim()
    : b.kind === "embed"
      ? !b.html?.trim()
      : b.kind === "image"
        ? !b.image
        : !b.url?.trim();
const blankLink = (l: BenchmarkLink) => !l.url.trim() || l.url.trim() === "https://";

/** What `benchmarkPages:save` takes. Image addresses, empty blocks and empty links stay behind. */
export function storable(d: Draft): {
  description?: string;
  links?: BenchmarkLink[];
  cover?: BenchmarkBlock["image"];
  blocks: BenchmarkBlock[];
} {
  const blocks = d.blocks
    .filter((b) => !unfinished(b))
    .map(({ src: _src, ...b }) => {
      void _src;
      return b;
    });
  const links = d.links.filter((l) => !blankLink(l));
  return {
    ...(d.description.trim() ? { description: d.description } : {}),
    ...(links.length ? { links } : {}),
    ...(d.cover ? { cover: d.cover } : {}),
    blocks,
  };
}

/** Why the page cannot be saved as it stands, in a sentence, or null. */
export function problemIn(d: Draft): string | null {
  const s = storable(d);
  for (const b of s.blocks) if (b.kind === "video" && !videoOf(b.url!)) return "A video needs a YouTube or Vimeo link.";
  const about = checkAbout(s);
  if (!about.ok) return about.error;
  const blocks = checkBlocks(s.blocks);
  return blocks.ok
    ? null
    : blocks.error.replace(
        /^blocks\[(\d+)\]\S*/,
        (_m, i: string) => s.blocks[Number(i)]?.title || `Block ${Number(i) + 1}`,
      );
}
