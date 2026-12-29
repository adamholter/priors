import { describe, expect, it } from "vitest";
import { bodyHash, noiseIn } from "../fetch-record";
import frontiercode from "./frontiercode";
import kradlebench from "./kradlebench";
import noahbench from "./noahbench";

const same = (strip: string | undefined, a: string, b: string) => {
  const s = noiseIn(Buffer.from(a), strip);
  return bodyHash(Buffer.from(a), s) === bodyHash(Buffer.from(b), s);
};

describe("pages compared without what a deploy or the clock changes", () => {
  // As in the pages' RSC payloads (2026-12-22): the build id sits next to the route tree, escaped inside a script string.
  const rsc = (build: string, score = "61.5") =>
    `<script>self.__next_f.push([1,"0:{\\"P\\":null,\\"b\\":\\"${build}\\",\\"p\\":\\"\\"}\\n"])</script><script>self.__next_f.push([1,"5:[\\"$\\",\\"td\\",null,{\\"children\\":\\"GPT-6.3 Astra ${score}\\"}]\\n"])</script>`;
  for (const source of [frontiercode, kradlebench]) {
    it(`${source.id}: a new build id is not a change, a new score is`, () => {
      expect(same(source.strip, rsc("9UE0Val1IUB-jdYEatoEc"), rsc("_L0J3R4eywh6RCTHFbGjP"))).toBe(true);
      expect(same(source.strip, rsc("9UE0Val1IUB-jdYEatoEc"), rsc("9UE0Val1IUB-jdYEatoEc", "62.0"))).toBe(false);
    });
  }
  it("noahbench: the age attributes are not a change, the push time is", () => {
    const page = (ago: string, iso = "21/12/2026, 22:53:02 UTC") =>
      `<div data-ago="${ago}" data-updated-iso="${iso}"><span>Updated <b>${ago} ago</b></span></div>`;
    expect(same(noahbench.strip, page("5h"), page("1d"))).toBe(true);
    expect(same(noahbench.strip, page("5h"), page("5h", "22/12/2026, 09:10:00 UTC"))).toBe(false);
  });
});
