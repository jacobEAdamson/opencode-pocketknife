import type { ApplyPatchOptions, PocketknifeOptions } from "./options.js";
export interface ModelRef {
    readonly providerID: string;
    readonly id: string;
}
export declare function regexMatches(pattern: string, key: string): boolean;
export declare function resolveModelOptions(model: ModelRef, options: PocketknifeOptions): ApplyPatchOptions | undefined;
export declare function isModelEnabled(model: ModelRef, options: PocketknifeOptions): boolean;
//# sourceMappingURL=gating.d.ts.map