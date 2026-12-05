import type { Plugin } from "@opencode/plugin";
import type { Info as ToolInfo } from "@opencode/plugin/promise/tool";
import type { ApplyPatchOptions } from "../../options.js";
export declare const TOOL_NAME = "pk_apply_patch";
export declare const PATCH_DESCRIPTION = "Use pk_apply_patch to edit files. The input is a stripped-down, file-oriented diff:\n\n*** Begin Patch\n*** Add File: path/to/new.ts\n+line one\n*** Update File: path/to/existing.ts\n@@ context line\n-old\n+new\n*** Delete File: path/to/obsolete.ts\n*** End Patch\n\nEach operation starts with a header. Add File content lines must start with '+'.\nUpdate hunks use ' ' for context, '-' for removed lines, and '+' for added lines.\n*** Move to: path/to/new-name.ts may follow an Update File header.";
export declare function readPatchText(input: unknown): string;
export type ApplyPatchOptionsResolver = (sessionID: string) => ApplyPatchOptions | undefined;
export declare function createTool(options: ApplyPatchOptions | ApplyPatchOptionsResolver, plugin: Plugin.Context): ToolInfo;
//# sourceMappingURL=index.d.ts.map