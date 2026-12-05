export interface UpdateChunk {
    readonly oldLines: readonly string[];
    readonly newLines: readonly string[];
    readonly changeContext?: string;
    readonly endOfFile?: boolean;
}
export type Hunk = {
    readonly type: "add";
    readonly path: string;
    readonly contents: string;
} | {
    readonly type: "delete";
    readonly path: string;
} | {
    readonly type: "update";
    readonly path: string;
    readonly movePath?: string;
    readonly chunks: readonly UpdateChunk[];
};
export interface DerivedUpdate {
    readonly content: string;
    readonly bom: boolean;
}
export type FileStatus = "added" | "deleted" | "modified";
export interface FileResult {
    readonly file: string;
    readonly status: FileStatus;
    readonly additions: number;
    readonly deletions: number;
    readonly patch: string;
}
export interface ApplyPatchInput {
    readonly patchText: string;
    readonly root: string;
    readonly allowOutsideRoot: boolean;
    readonly assertPermission: (resources: readonly string[]) => Promise<void>;
    readonly beforeWrite?: (file: string) => Promise<void>;
}
export interface ApplyPatchResult {
    readonly files: readonly FileResult[];
}
//# sourceMappingURL=types.d.ts.map