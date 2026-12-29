import { describe, expect, it } from "vitest";
import { LIGHT_PALETTE } from "./palette";
import { fingerprint, framedSvg, menuPlace, plotAction, toCsv } from "./chart-share";

describe("toCsv", () => {
  it("takes columns from every row, in first-seen order, and leaves gaps empty", () => {
    expect(
      toCsv([
        { a: 1, b: "x" },
        { a: 2, c: true },
      ]),
    ).toBe("a,b,c\n1,x,\n2,,true");
  });
  it("quotes commas, quotes and newlines, and writes null as empty", () => {
    expect(toCsv([{ name: 'He said "hi", twice', note: "a\nb", none: null }])).toBe(
      'name,note,none\n"He said ""hi"", twice","a\nb",',
    );
  });
});

describe("fingerprint", () => {
  it("differs when the picture differs and repeats when it does not", () => {
    expect(fingerprint("<svg>a</svg>")).toBe(fingerprint("<svg>a</svg>"));
    expect(fingerprint("<svg>a</svg>")).not.toBe(fingerprint("<svg>b</svg>"));
  });
});

describe("menuPlace", () => {
  it("never leaves the top or left gutter, even when the menu is taller than the screen", () => {
    expect(menuPlace(2, 2, 240, 2000, 1440, 900)).toEqual({ left: 8, top: 8 });
  });
});

describe("plotAction", () => {
  it("lets Cmd or Ctrl copy the image but leaves every other browser shortcut alone", () => {
    expect(plotAction("c", true)).toBe("copy");
    for (const k of ["s", "l", "e", "x"]) expect(plotAction(k, true)).toBeNull();
  });
});

describe("framedSvg", () => {
  const svg = '<svg width="400" height="200" style="font-family: var(--font-sans), Inter"><text>hi</text></svg>';
  it("drops page font variables an exported image cannot resolve", () => {
    const out = framedSvg({ name: "x", trim: false, getSvg: () => svg }, LIGHT_PALETTE);
    expect(out).toBe('<svg width="400" height="200" style="font-family: Inter"><text>hi</text></svg>');
  });
  it("frames the chart under its title when asked", () => {
    const out =
      framedSvg({ name: "Cost", title: "Cost per task", frame: true, trim: false, getSvg: () => svg }, LIGHT_PALETTE) ??
      "";
    expect(out).toContain("Cost per task");
    expect(out).toContain("mypriors.com");
  });
});
