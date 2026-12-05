import type { FileResult } from "./types.js";
export declare function renderResult(files: readonly FileResult[], style: "summary" | "counts" | "diff", maxDiffLines: number, maxDiffChars: number): string;
export declare function clipDiff(patch: string, maxLines: number, maxChars: number): string;
//# sourceMappingURL=render.d.ts.map