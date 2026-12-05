import type { DerivedUpdate, Hunk, UpdateChunk } from "./types.js";
export declare class PatchError extends Error {
    name: string;
}
export declare class PatchBoundaryError extends PatchError {
    readonly boundary: "first" | "last";
    constructor(boundary: "first" | "last");
}
export declare class PatchHunkError extends PatchError {
    readonly line: string;
    readonly lineNumber: number;
    readonly reason?: string | undefined;
    constructor(line: string, lineNumber: number, reason?: string | undefined);
}
export declare function parsePatch(patchText: string): readonly Hunk[];
export declare function deriveUpdate(path: string, chunks: readonly UpdateChunk[], original: string): DerivedUpdate;
export declare function detectEol(text: string): "\r\n" | "\n";
export declare function joinBom(text: string, bom: boolean): string;
export declare function splitBom(text: string): {
    readonly text: string;
    readonly bom: boolean;
};
//# sourceMappingURL=patch.d.ts.map