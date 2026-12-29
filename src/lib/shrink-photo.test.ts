import sharp from "sharp";
import { expect, it } from "vitest";
import { shrinkPhoto } from "./shrink-photo";

it("keeps an animated photo moving at the size it is shown, and never enlarges one", async () => {
  const frame = (c: string) =>
    sharp({ create: { width: 320, height: 180, channels: 3, background: c } })
      .png()
      .toBuffer();
  const gif = await sharp(await Promise.all(["red", "green", "blue"].map(frame)), { join: { animated: true } })
    .gif({ delay: [90, 90, 90] })
    .toBuffer();
  expect(await sharp(await shrinkPhoto(gif, 96), { animated: true }).metadata()).toMatchObject({
    format: "webp",
    width: 96,
    pageHeight: 96,
    pages: 3,
    delay: [90, 90, 90],
  });
  expect(await sharp(await shrinkPhoto(await frame("red"), 384)).metadata()).toMatchObject({ width: 180, height: 180 });
});
