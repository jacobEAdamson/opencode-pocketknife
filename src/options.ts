export type ResultStyle = "summary" | "counts" | "diff";

export interface ApplyPatchOptions {
  readonly hideNative: readonly string[];
  readonly resultStyle: ResultStyle;
  readonly allowOutsideRoot: boolean;
  readonly maxDiffLines: number;
  readonly maxDiffChars: number;
}

export type ApplyPatchOverrides = Partial<ApplyPatchOptions>;

export interface ModelRule {
  readonly matches: readonly string[];
  readonly enabled: boolean;
  readonly applyPatch: ApplyPatchOverrides;
}

export interface PocketknifeOptions {
  readonly applyPatch: ApplyPatchOptions;
  readonly models: readonly ModelRule[];
  readonly excludeModels: readonly string[];
}

export const DEFAULT_APPLY_PATCH_OPTIONS: ApplyPatchOptions = {
  hideNative: ["patch", "apply_patch", "edit", "write"],
  resultStyle: "diff",
  allowOutsideRoot: false,
  maxDiffLines: 200,
  maxDiffChars: 12_000,
};

const DEFAULT_MODEL_MATCHES = ["deepseek.*v4", "deepseek.*flash-latest"];
const RESULT_STYLES: readonly ResultStyle[] = ["summary", "counts", "diff"];

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringArray(value: unknown, name: string): readonly string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`${name} must be an array of strings`);
  }
  return value;
}

function regexValue(value: string, name: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${name} must not contain an empty match`);
  try {
    new RegExp(trimmed, "i");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`${name} must be a valid regular expression: ${detail}`, {
      cause: error,
    });
  }
  return trimmed;
}

function matchesValue(value: unknown, name: string): readonly string[] {
  if (typeof value === "string") return [regexValue(value, name)];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`${name} must be a string or an array of strings`);
  }
  return value.map((item) => regexValue(item, name));
}

function positiveInteger(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

function booleanValue(value: unknown, name: string): boolean | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "boolean") throw new Error(`${name} must be a boolean`);
  return value;
}

function resultStyle(value: unknown, name: string): ResultStyle | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !RESULT_STYLES.includes(value as ResultStyle)) {
    throw new Error(`${name} must be one of ${RESULT_STYLES.join(", ")}`);
  }
  return value as ResultStyle;
}

function parseOverrides(raw: unknown, name: string): ApplyPatchOverrides {
  const value = record(raw);
  return {
    ...(value.hideNative === undefined
      ? {}
      : { hideNative: stringArray(value.hideNative, `${name}.hideNative`)! }),
    ...(value.resultStyle === undefined
      ? {}
      : { resultStyle: resultStyle(value.resultStyle, `${name}.resultStyle`)! }),
    ...(value.allowOutsideRoot === undefined
      ? {}
      : {
          allowOutsideRoot: booleanValue(value.allowOutsideRoot, `${name}.allowOutsideRoot`)!,
        }),
    ...(value.maxDiffLines === undefined
      ? {}
      : { maxDiffLines: positiveInteger(value.maxDiffLines, `${name}.maxDiffLines`)! }),
    ...(value.maxDiffChars === undefined
      ? {}
      : { maxDiffChars: positiveInteger(value.maxDiffChars, `${name}.maxDiffChars`)! }),
  };
}

function parseRule(raw: unknown, index: number): ModelRule {
  if (typeof raw === "string") {
    return {
      matches: matchesValue(raw, `models[${index}].matches`),
      enabled: true,
      applyPatch: {},
    };
  }

  const value = record(raw);
  return {
    matches: matchesValue(value.matches, `models[${index}].matches`),
    enabled: booleanValue(value.enabled, `models[${index}].enabled`) ?? true,
    applyPatch: parseOverrides(value.applyPatch, `models[${index}].applyPatch`),
  };
}

export function parseOptions(raw: unknown): PocketknifeOptions {
  const root = record(raw);
  const apply = record(root.applyPatch);
  const rootModels = root.models;
  const rootExclude = stringArray(root.excludeModels, "excludeModels");
  const legacyExclude = stringArray(apply.excludeModels, "applyPatch.excludeModels");

  const models =
    rootModels === undefined
      ? [
          {
            matches: matchesValue(
              stringArray(apply.models, "applyPatch.models") ?? DEFAULT_MODEL_MATCHES,
              "applyPatch.models",
            ),
            enabled: true,
            applyPatch: {},
          },
        ]
      : Array.isArray(rootModels)
        ? rootModels.map(parseRule)
        : (() => {
            throw new Error("models must be an array");
          })();

  return {
    applyPatch: {
      hideNative:
        stringArray(apply.hideNative, "applyPatch.hideNative") ??
        DEFAULT_APPLY_PATCH_OPTIONS.hideNative,
      resultStyle:
        resultStyle(apply.resultStyle, "applyPatch.resultStyle") ??
        DEFAULT_APPLY_PATCH_OPTIONS.resultStyle,
      allowOutsideRoot:
        booleanValue(apply.allowOutsideRoot, "applyPatch.allowOutsideRoot") ??
        DEFAULT_APPLY_PATCH_OPTIONS.allowOutsideRoot,
      maxDiffLines:
        positiveInteger(apply.maxDiffLines, "applyPatch.maxDiffLines") ??
        DEFAULT_APPLY_PATCH_OPTIONS.maxDiffLines,
      maxDiffChars:
        positiveInteger(apply.maxDiffChars, "applyPatch.maxDiffChars") ??
        DEFAULT_APPLY_PATCH_OPTIONS.maxDiffChars,
    },
    models,
    excludeModels: matchesValue(
      rootExclude ?? legacyExclude ?? [],
      rootExclude === undefined ? "applyPatch.excludeModels" : "excludeModels",
    ),
  };
}
