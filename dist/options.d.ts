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
export declare const DEFAULT_APPLY_PATCH_OPTIONS: ApplyPatchOptions;
export declare function parseOptions(raw: unknown): PocketknifeOptions;
//# sourceMappingURL=options.d.ts.map