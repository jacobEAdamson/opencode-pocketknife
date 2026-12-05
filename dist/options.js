export const DEFAULT_APPLY_PATCH_OPTIONS = {
    hideNative: ["patch", "apply_patch", "edit", "write"],
    resultStyle: "diff",
    allowOutsideRoot: false,
    maxDiffLines: 200,
    maxDiffChars: 12_000,
};
const DEFAULT_MODEL_MATCHES = ["deepseek.*v4", "deepseek.*flash-latest"];
const RESULT_STYLES = ["summary", "counts", "diff"];
function record(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value)
        ? value
        : {};
}
function stringArray(value, name) {
    if (value === undefined)
        return undefined;
    if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
        throw new Error(`${name} must be an array of strings`);
    }
    return value;
}
function regexValue(value, name) {
    const trimmed = value.trim();
    if (!trimmed)
        throw new Error(`${name} must not contain an empty match`);
    try {
        new RegExp(trimmed, "i");
    }
    catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(`${name} must be a valid regular expression: ${detail}`, {
            cause: error,
        });
    }
    return trimmed;
}
function matchesValue(value, name) {
    if (typeof value === "string")
        return [regexValue(value, name)];
    if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
        throw new Error(`${name} must be a string or an array of strings`);
    }
    return value.map((item) => regexValue(item, name));
}
function positiveInteger(value, name) {
    if (value === undefined)
        return undefined;
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
        throw new Error(`${name} must be a positive integer`);
    }
    return value;
}
function booleanValue(value, name) {
    if (value === undefined)
        return undefined;
    if (typeof value !== "boolean")
        throw new Error(`${name} must be a boolean`);
    return value;
}
function resultStyle(value, name) {
    if (value === undefined)
        return undefined;
    if (typeof value !== "string" || !RESULT_STYLES.includes(value)) {
        throw new Error(`${name} must be one of ${RESULT_STYLES.join(", ")}`);
    }
    return value;
}
function parseOverrides(raw, name) {
    const value = record(raw);
    return {
        ...(value.hideNative === undefined
            ? {}
            : { hideNative: stringArray(value.hideNative, `${name}.hideNative`) }),
        ...(value.resultStyle === undefined
            ? {}
            : { resultStyle: resultStyle(value.resultStyle, `${name}.resultStyle`) }),
        ...(value.allowOutsideRoot === undefined
            ? {}
            : {
                allowOutsideRoot: booleanValue(value.allowOutsideRoot, `${name}.allowOutsideRoot`),
            }),
        ...(value.maxDiffLines === undefined
            ? {}
            : { maxDiffLines: positiveInteger(value.maxDiffLines, `${name}.maxDiffLines`) }),
        ...(value.maxDiffChars === undefined
            ? {}
            : { maxDiffChars: positiveInteger(value.maxDiffChars, `${name}.maxDiffChars`) }),
    };
}
function parseRule(raw, index) {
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
export function parseOptions(raw) {
    const root = record(raw);
    const apply = record(root.applyPatch);
    const rootModels = root.models;
    const rootExclude = stringArray(root.excludeModels, "excludeModels");
    const legacyExclude = stringArray(apply.excludeModels, "applyPatch.excludeModels");
    const models = rootModels === undefined
        ? [
            {
                matches: matchesValue(stringArray(apply.models, "applyPatch.models") ?? DEFAULT_MODEL_MATCHES, "applyPatch.models"),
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
            hideNative: stringArray(apply.hideNative, "applyPatch.hideNative") ??
                DEFAULT_APPLY_PATCH_OPTIONS.hideNative,
            resultStyle: resultStyle(apply.resultStyle, "applyPatch.resultStyle") ??
                DEFAULT_APPLY_PATCH_OPTIONS.resultStyle,
            allowOutsideRoot: booleanValue(apply.allowOutsideRoot, "applyPatch.allowOutsideRoot") ??
                DEFAULT_APPLY_PATCH_OPTIONS.allowOutsideRoot,
            maxDiffLines: positiveInteger(apply.maxDiffLines, "applyPatch.maxDiffLines") ??
                DEFAULT_APPLY_PATCH_OPTIONS.maxDiffLines,
            maxDiffChars: positiveInteger(apply.maxDiffChars, "applyPatch.maxDiffChars") ??
                DEFAULT_APPLY_PATCH_OPTIONS.maxDiffChars,
        },
        models,
        excludeModels: matchesValue(rootExclude ?? legacyExclude ?? [], rootExclude === undefined ? "applyPatch.excludeModels" : "excludeModels"),
    };
}
//# sourceMappingURL=options.js.map