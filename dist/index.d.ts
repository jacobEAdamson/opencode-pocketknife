import { Plugin } from "@opencode/plugin";
export declare const PLUGIN_ID = "opencode-pocketknife";
declare const _default: Plugin.Plugin;
export default _default;
export { parseOptions, DEFAULT_APPLY_PATCH_OPTIONS } from "./options.js";
export { isModelEnabled, resolveModelOptions, regexMatches } from "./gating.js";
export declare const lockState: {
    snapshot: (paths?: readonly string[]) => ReadonlyMap<string, import("./tools/apply-patch/locks.js").LockInfo>;
    locked: (path: string) => boolean;
    readonly pending: number;
};
//# sourceMappingURL=index.d.ts.map