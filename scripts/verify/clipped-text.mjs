/**
 * Finds text whose glyphs a box cuts through: a descender ("g", "y") or a cap sliced off by an ancestor with
 * overflow hidden or clip. Each line of text is measured as the browser lays it out (a Range's client rects
 * cover the font's full ascent and descent), then held against the padding box of every clipping ancestor.
 * A line partly inside and partly outside is a bug (the "cognition.com" link lost its g that way: an ellipsis
 * box at line-height 1). A line wholly outside is a deliberate hide (line clamps, collapsed panels, sr-only)
 * and passes; so does sideways clipping, which is what an ellipsis is for. Scroll boxes are skipped.
 *
 * It first waits for the page's finite animations and transitions to end (up to 4s): labels mid-slide are cut for a frame on
 * purpose. Then it measures twice, 700ms apart, and reports only what is cut both times.
 *
 *   import { clippedText } from "./clipped-text.mjs";
 *   const bad = await clippedText(page); // [{ text, selector, cut }]
 */
export async function clippedText(page, { tolerance = 1 } = {}) {
  await page.evaluate(() =>
    Promise.race([
      Promise.all(
        document
          .getAnimations()
          .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime))
          .map((a) => a.finished.catch(() => {})),
      ),
      new Promise((r) => setTimeout(r, 4000)),
    ]),
  );
  const first = await measure(page, tolerance);
  if (!first.length) return first;
  await page.waitForTimeout(700);
  const again = new Set((await measure(page, tolerance)).map((c) => `${c.selector}|${c.text}`));
  return first.filter((c) => again.has(`${c.selector}|${c.text}`));
}

function measure(page, tolerance) {
  return page.evaluate((tol) => {
    const out = [];
    const clips = (el) => ["hidden", "clip"].includes(getComputedStyle(el).overflowY);
    const path = (el) => {
      const bits = [];
      for (let e = el; e && e !== document.body && bits.length < 4; e = e.parentElement) {
        const cls = [...e.classList]
          .filter((c) => !c.includes(":") && !c.includes("["))
          .slice(0, 2)
          .join(".");
        bits.unshift(e.tagName.toLowerCase() + (cls ? `.${cls}` : ""));
      }
      return bits.join(" > ");
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
    });
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const host = n.parentElement;
      if (!host || host.closest("script,style,noscript,template,svg,[aria-hidden=true] .sr-only,.sr-only")) continue;
      const hs = getComputedStyle(host);
      if (hs.visibility !== "visible" || Number(hs.opacity) === 0) continue;
      range.selectNodeContents(n);
      const lines = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      if (!lines.length) continue;
      for (let a = host; a && a !== document.documentElement; a = a.parentElement) {
        if (!clips(a)) continue;
        const s = getComputedStyle(a);
        if (["auto", "scroll"].includes(s.overflowY)) continue;
        const box = a.getBoundingClientRect();
        if (box.width <= 2 || box.height <= 2) continue; // sr-only and collapsed panels
        const top = box.top + parseFloat(s.borderTopWidth),
          bottom = box.bottom - parseFloat(s.borderBottomWidth);
        const left = box.left + parseFloat(s.borderLeftWidth),
          right = box.right - parseFloat(s.borderRightWidth);
        for (const r of lines) {
          if (r.right <= left || r.left >= right) continue; // off to the side: an ellipsis or a carousel
          const inside = r.bottom > top && r.top < bottom;
          if (!inside) continue; // wholly hidden on purpose
          const cutTop = top - r.top,
            cutBottom = r.bottom - bottom;
          if (cutTop > tol || cutBottom > tol) {
            out.push({
              text: n.textContent.trim().slice(0, 60),
              selector: path(host),
              clippedBy: path(a),
              cut: `${Math.max(cutTop, cutBottom).toFixed(1)}px ${cutBottom > cutTop ? "bottom" : "top"}`,
              fontSize: hs.fontSize,
              lineHeight: hs.lineHeight,
            });
            break;
          }
        }
        if (out.at(-1)?.text === n.textContent.trim().slice(0, 60)) break;
      }
    }
    return out;
  }, tolerance);
}
