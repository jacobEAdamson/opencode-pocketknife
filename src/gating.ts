import type { ApplyPatchOptions, PocketknifeOptions } from "./options.js";

export interface ModelRef {
  readonly providerID: string;
  readonly id: string;
}

const regexCache = new Map<string, RegExp>();

export function regexMatches(pattern: string, key: string): boolean {
  let regex = regexCache.get(pattern);
  if (!regex) {
    regex = new RegExp(pattern, "i");
    regexCache.set(pattern, regex);
  }
  return regex.test(key);
}

export function resolveModelOptions(
  model: ModelRef,
  options: PocketknifeOptions,
): ApplyPatchOptions | undefined {
  const key = `${model.providerID}/${model.id}`;
  if (options.excludeModels.some((pattern) => regexMatches(pattern, key))) {
    return undefined;
  }

  let resolved: ApplyPatchOptions | undefined;
  for (const rule of options.models) {
    if (!rule.matches.some((pattern) => regexMatches(pattern, key))) continue;
    resolved = rule.enabled
      ? { ...(resolved ?? options.applyPatch), ...rule.applyPatch }
      : undefined;
  }
  return resolved;
}

export function isModelEnabled(model: ModelRef, options: PocketknifeOptions): boolean {
  return resolveModelOptions(model, options) !== undefined;
}
