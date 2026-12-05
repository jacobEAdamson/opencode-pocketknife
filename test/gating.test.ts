import { describe, expect, it } from "vitest";
import { regexMatches, resolveModelOptions } from "../src/gating.js";
import { parseOptions } from "../src/options.js";

const deepseek = { providerID: "openrouter", id: "deepseek/deepseek-v4" };

describe("regexMatches", () => {
  it("matches unanchored regular expressions case-insensitively", () => {
    expect(regexMatches("openrouter.*deepseek.*v4", "openrouter/deepseek/deepseek-v4")).toBe(true);
    expect(regexMatches("openrouter.*deepseek.*v4", "openrouter/deepseek/deepseek-v4-flash")).toBe(
      true,
    );
    expect(regexMatches("openrouter.*deepseek.*v4", "anthropic/deepseek-v4")).toBe(false);
  });

  it("supports anchors and character classes", () => {
    expect(regexMatches("^openrouter/.+$", "openrouter/deepseek-v4")).toBe(true);
    expect(regexMatches("^openrouter/.+$", "anthropic/deepseek-v4")).toBe(false);
    expect(regexMatches("^a\\.[bc]$", "a.b")).toBe(true);
    expect(regexMatches("^a\\.[bc]$", "axb")).toBe(false);
  });
});

describe("resolveModelOptions", () => {
  it("enables the default deepseek v4 and flash-latest families", () => {
    const options = parseOptions({});
    expect(resolveModelOptions(deepseek, options)).toEqual({
      hideNative: ["patch", "apply_patch", "edit", "write"],
      resultStyle: "diff",
      allowOutsideRoot: false,
      maxDiffLines: 200,
      maxDiffChars: 12_000,
    });
    expect(
      resolveModelOptions(
        { providerID: "openrouter", id: "~deepseek/deepseek-flash-latest" },
        options,
      ),
    ).toMatchObject({ resultStyle: "diff" });
    expect(
      resolveModelOptions({ providerID: "openrouter", id: "deepseek/deepseek-v3" }, options),
    ).toBeUndefined();
    expect(resolveModelOptions({ providerID: "openai", id: "gpt-5" }, options)).toBeUndefined();
  });

  it("applies matching rules in order and lets later fields win", () => {
    const options = parseOptions({
      applyPatch: { resultStyle: "counts", maxDiffLines: 200 },
      models: [
        {
          matches: "deepseek",
          applyPatch: { resultStyle: "summary", maxDiffLines: 40 },
        },
        {
          matches: "deepseek-v4",
          applyPatch: { resultStyle: "diff" },
        },
      ],
    });

    expect(resolveModelOptions(deepseek, options)).toMatchObject({
      resultStyle: "diff",
      maxDiffLines: 40,
    });
  });

  it("lets a later disabled rule turn a model off", () => {
    const options = parseOptions({
      models: [{ matches: "deepseek" }, { matches: "deepseek-v4", enabled: false }],
    });
    expect(resolveModelOptions(deepseek, options)).toBeUndefined();
  });

  it("lets exclusions win over every rule", () => {
    const options = parseOptions({
      models: [{ matches: "deepseek" }],
      excludeModels: ["v4"],
    });
    expect(resolveModelOptions(deepseek, options)).toBeUndefined();
  });

  it("returns undefined when the model matches no rule", () => {
    const options = parseOptions({ models: [{ matches: "openai" }] });
    expect(resolveModelOptions(deepseek, options)).toBeUndefined();
  });
});
