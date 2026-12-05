const regexCache = new Map();
export function regexMatches(pattern, key) {
    let regex = regexCache.get(pattern);
    if (!regex) {
        regex = new RegExp(pattern, "i");
        regexCache.set(pattern, regex);
    }
    return regex.test(key);
}
export function resolveModelOptions(model, options) {
    const key = `${model.providerID}/${model.id}`;
    if (options.excludeModels.some((pattern) => regexMatches(pattern, key))) {
        return undefined;
    }
    let resolved;
    for (const rule of options.models) {
        if (!rule.matches.some((pattern) => regexMatches(pattern, key)))
            continue;
        resolved = rule.enabled
            ? { ...(resolved ?? options.applyPatch), ...rule.applyPatch }
            : undefined;
    }
    return resolved;
}
export function isModelEnabled(model, options) {
    return resolveModelOptions(model, options) !== undefined;
}
//# sourceMappingURL=gating.js.map