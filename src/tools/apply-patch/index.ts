import type { Plugin } from "@opencode/plugin";
import type { Info as ToolInfo } from "@opencode/plugin/promise/tool";
import { applyPatch } from "./apply.js";
import { renderResult } from "./render.js";
import type { ApplyPatchOptions } from "../../options.js";

export const TOOL_NAME = "pk_apply_patch";

export const PATCH_DESCRIPTION = `Use ${TOOL_NAME} to edit files. The input is a stripped-down, file-oriented diff:

*** Begin Patch
*** Add File: path/to/new.ts
+line one
*** Update File: path/to/existing.ts
@@ context line
-old
+new
*** Delete File: path/to/obsolete.ts
*** End Patch

Each operation starts with a header. Add File content lines must start with '+'.
Update hunks use ' ' for context, '-' for removed lines, and '+' for added lines.
*** Move to: path/to/new-name.ts may follow an Update File header.`;

const INPUT_SCHEMA = {
  type: "object",
  properties: {
    patchText: {
      type: "string",
      description: "The full patch text describing add, update, and delete operations",
    },
  },
  required: ["patchText"],
  additionalProperties: false,
} as const;

export function readPatchText(input: unknown): string {
  if (typeof input === "string") return input;
  if (typeof input === "object" && input !== null && "patchText" in input) {
    const value = (input as { patchText?: unknown }).patchText;
    if (typeof value === "string") return value;
  }
  throw new Error("patchText is required");
}

export type ApplyPatchOptionsResolver = (sessionID: string) => ApplyPatchOptions | undefined;

export function createTool(
  options: ApplyPatchOptions | ApplyPatchOptionsResolver,
  plugin: Plugin.Context,
): ToolInfo {
  const resolve = typeof options === "function" ? options : () => options;
  return {
    name: TOOL_NAME,
    description: PATCH_DESCRIPTION,
    input: INPUT_SCHEMA,
    freeform: { type: "text" as const },
    // Keep the tool on the provider's native tool list. Code Mode is intentionally
    // not used: the model should call pk_apply_patch directly.
    options: { codemode: false, permission: "edit" },
    async execute(input, toolContext) {
      const patchText = readPatchText(input);
      if (!patchText.trim()) throw new Error("patchText is required");
      const effective = resolve(toolContext.sessionID);
      if (!effective) throw new Error(`${TOOL_NAME} is not enabled for this model`);

      const session = await plugin.session.get({ sessionID: toolContext.sessionID });
      const result = await applyPatch({
        patchText,
        root: session.location.directory,
        allowOutsideRoot: effective.allowOutsideRoot,
        assertPermission: async (resources) => {
          await plugin.permission.assert({
            sessionID: toolContext.sessionID,
            agent: toolContext.agent,
            source: {
              type: "tool",
              messageID: toolContext.messageID,
              id: toolContext.id,
            },
            action: "edit",
            resources: [...resources],
            save: [...resources],
          });
        },
      });

      return {
        content: renderResult(
          result.files,
          effective.resultStyle,
          effective.maxDiffLines,
          effective.maxDiffChars,
        ),
        metadata: { files: result.files },
      };
    },
  };
}
