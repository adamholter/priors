"use client";
import { useEffect, useState } from "react";
import { labLogo } from "@/data/lab-logos";
import type { Logos, Measure } from "./poster";

/* What `posterSvg` needs from the browser: text widths and the lab logos. Shared by the screenshot editor and a leaderboard's own Copy image. */

let canvas: CanvasRenderingContext2D | null | undefined;
export const measure: Measure = (text, size, family, weight = 400) => {
  canvas ??= typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!canvas) return text.length * size * 0.56;
  canvas.font = `${weight} ${size}px ${family}`;
  return canvas.measureText(text).width;
};

/** Lab logos as data URLs, so the exported picture carries them. */
export function useLogos(rows: { labId: string }[] | undefined) {
  const [logos, setLogos] = useState<Logos>({}),
    labs = [...new Set((rows ?? []).slice(0, 80).map((r) => r.labId))].join(",");
  useEffect(() => {
    if (!labs) return;
    let off = false;
    void Promise.all(
      labs.split(",").map(async (id) => {
        const entry = labLogo(id);
        if (!entry?.file) return undefined;
        try {
          const r = await fetch(`/logos/${entry.file}`);
          if (!r.ok) return undefined;
          const blob = await r.blob();
          const uri = await new Promise<string>((ok, no) => {
            const f = new FileReader();
            f.onload = () => ok(String(f.result));
            f.onerror = () => no(f.error);
            f.readAsDataURL(blob);
          });
          return [id, { uri, flip: entry.dark === "flip" }] as const;
        } catch {
          return undefined;
        }
      }),
    ).then((got) => {
      if (!off) setLogos(Object.fromEntries(got.filter((g) => !!g)));
    });
    return () => {
      off = true;
    };
  }, [labs]);
  return logos;
}
