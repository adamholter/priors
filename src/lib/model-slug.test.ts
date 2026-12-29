import { expect, it } from "vitest";
import { modelAlias } from "./model-slug";

it("accepts unambiguous alternate punctuation or display names, never a different model version", () => {
  const models = [
    { id: "claude-opus-5.5", name: "Opus 5.5" },
    { id: "gemini-4", name: "Gemini 4 Argon" },
    { id: "aa-muse-ember", name: "Muse Ember" },
  ];
  for (const slug of ["claude-opus-5-5", "opus-5.5", "aa-claude-opus-5-5"])
    expect(modelAlias(models, slug)).toBe("claude-opus-5.5");
  expect(modelAlias(models, "gemini-4-argon")).toBe("gemini-4");
  expect(modelAlias(models, "muse-ember")).toBe("aa-muse-ember");
  expect(
    modelAlias([...models, { id: "aa-muse-glimmer-1-5", name: "Muse Glimmer 1.5 (Xhigh)" }], "muse-glimmer-1.5"),
  ).toBe("aa-muse-glimmer-1-5");
  for (const slug of ["muse-ember-1.1", "opus", "opus-55", "claude-opus-5.5", "opus-5.5+", "---"])
    expect(modelAlias(models, slug)).toBeUndefined();
  expect(modelAlias([...models, { id: "another", name: "Opus 5.5" }], "opus-5-5")).toBeUndefined();
});

it("follows an id a model used to have, kept among its aliases, when one model alone has it", () => {
  const models = [
    {
      id: "gemini-4-helium",
      name: "Gemini 4 Helium",
      aliases: ["gemini helium (xhigh)", "gemini helium", "gemini-4-helium"],
    },
    { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", aliases: ["gemini 4 hydrogen"] },
  ];
  expect(modelAlias(models, "gemini-helium")).toBe("gemini-4-helium");
  expect(modelAlias(models, "gemini-lithium")).toBeUndefined();
  expect(
    modelAlias([...models, { id: "other", name: "Other", aliases: ["gemini helium"] }], "gemini-helium"),
  ).toBeUndefined();
});
