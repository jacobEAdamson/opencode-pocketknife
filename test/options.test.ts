import { describe, expect, it } from "vitest";
import { DEFAULT_APPLY_PATCH_OPTIONS, parseOptions } from "../src/options.js";

describe("parseOptions", () => {
  it("uses the deepseek v4 default rule when no models are supplied", () => {
    const options = parseOptions({});
    expect(options.applyPatch).toEqual(DEFAULT_APPLY_PATCH_OPTIONS);
    expect(options.models).toEqual([
      { matches: ["deepseek.*v4", "deepseek.*flash-latest"], enabled: true, applyPatch: {} },
    ]);
    expect(options.excludeModels).toEqual([]);
  });

  it("keeps the legacy applyPatch.models form working", () => {
    const options = parseOptions({
      applyPatch: {
        models: ["openrouter"],
        excludeModels: ["gpt-4"],
        hideNative: ["edit"],
        resultStyle: "counts",
        allowOutsideRoot: true,
        maxDiffLines: 10,
        maxDiffChars: 200,
      },
    });

    expect(options.models).toEqual([{ matches: ["openrouter"], enabled: true, applyPatch: {} }]);
    expect(options.excludeModels).toEqual(["gpt-4"]);
    expect(options.applyPatch).toEqual({
      hideNative: ["edit"],
      resultStyle: "counts",
      allowOutsideRoot: true,
      maxDiffLines: 10,
      maxDiffChars: 200,
    });
  });

  it("parses root model rules with regex matches and overrides", () => {
    const options = parseOptions({
      applyPatch: {
        hideNative: ["write"],
        resultStyle: "counts",
      },
      models: [
        {
          matches: "deepseek",
          applyPatch: { resultStyle: "summary", maxDiffLines: 40 },
        },
        {
          matches: ["deepseek-v4", "flash"],
          applyPatch: { maxDiffLines: 80 },
        },
        {
          matches: "deepseek-v3",
          enabled: false,
        },
      ],
      excludeModels: ["legacy"],
    });

    expect(options.models).toEqual([
      {
        matches: ["deepseek"],
        enabled: true,
        applyPatch: { resultStyle: "summary", maxDiffLines: 40 },
      },
      {
        matches: ["deepseek-v4", "flash"],
        enabled: true,
        applyPatch: { maxDiffLines: 80 },
      },
      {
        matches: ["deepseek-v3"],
        enabled: false,
        applyPatch: {},
      },
    ]);
    expect(options.excludeModels).toEqual(["legacy"]);
  });

  it("accepts a string entry as an enabled rule", () => {
    const options = parseOptions({ models: ["deepseek"] });
    expect(options.models).toEqual([{ matches: ["deepseek"], enabled: true, applyPatch: {} }]);
  });

  it("rejects invalid model rules", () => {
    expect(() => parseOptions({ models: {} })).toThrow(/models must be an array/);
    expect(() => parseOptions({ models: [{}] })).toThrow(/models\[0\]\.matches/);
    expect(() => parseOptions({ models: [{ matches: "" }] })).toThrow(/empty match/);
    expect(() => parseOptions({ models: [{ matches: "[" }] })).toThrow(/valid regular expression/);
    expect(() => parseOptions({ models: [{ matches: "a", enabled: "yes" }] })).toThrow(
      /models\[0\]\.enabled/,
    );
  });

  it("rejects invalid rule overrides", () => {
    expect(() =>
      parseOptions({
        models: [{ matches: "a", applyPatch: { resultStyle: "verbose" } }],
      }),
    ).toThrow(/models\[0\]\.applyPatch\.resultStyle/);
    expect(() =>
      parseOptions({
        models: [{ matches: "a", applyPatch: { maxDiffLines: 0 } }],
      }),
    ).toThrow(/models\[0\]\.applyPatch\.maxDiffLines/);
    expect(() =>
      parseOptions({
        models: [{ matches: "a", applyPatch: { allowOutsideRoot: "true" } }],
      }),
    ).toThrow(/models\[0\]\.applyPatch\.allowOutsideRoot/);
  });

  it("rejects invalid base options and exclusions", () => {
    expect(() => parseOptions({ applyPatch: { resultStyle: "verbose" } })).toThrow(
      /applyPatch\.resultStyle/,
    );
    expect(() => parseOptions({ applyPatch: { maxDiffLines: 0 } })).toThrow(
      /applyPatch\.maxDiffLines/,
    );
    expect(() => parseOptions({ excludeModels: "deepseek" })).toThrow(
      /excludeModels must be an array/,
    );
  });

  it("keeps defaults intact", () => {
    expect(DEFAULT_APPLY_PATCH_OPTIONS).toEqual({
      hideNative: ["patch", "apply_patch", "edit", "write"],
      resultStyle: "diff",
      allowOutsideRoot: false,
      maxDiffLines: 200,
      maxDiffChars: 12_000,
    });
  });
});
