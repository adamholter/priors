import { expect, it } from "vitest";
import { modelAlias } from "./model-slug";

it("accepts unambiguous alternate punctuation or display names, never a different model version", () => {
  const models = [{ id: "claude-opus-5.5", name: "Opus 5.5" }, { id: "gemini-4", name: "Gemini 4 Argon" }, { id: "aa-muse-ember", name: "Muse Ember" }];
  for (const slug of ["claude-opus-5-5", "opus-5.5", "aa-claude-opus-5-5"]) expect(modelAlias(models, slug)).toBe("claude-opus-5.5");
  expect(modelAlias(models, "gemini-4-argon")).toBe("gemini-4");
  expect(modelAlias(models, "muse-ember")).toBe("aa-muse-ember");
  for (const slug of ["muse-ember-1.1", "opus", "opus-55", "claude-opus-5.5", "opus-5.5+", "---"]) expect(modelAlias(models, slug)).toBeUndefined();
  expect(modelAlias([...models, { id: "another", name: "Opus 5.5" }], "opus-5-5")).toBeUndefined();
});
