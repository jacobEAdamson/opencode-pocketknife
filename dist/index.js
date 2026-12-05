import { Plugin } from "@opencode/plugin";
import { resolveModelOptions } from "./gating.js";
import { parseOptions } from "./options.js";
import { applyLocks } from "./tools/apply-patch/apply.js";
import { createTool, TOOL_NAME } from "./tools/apply-patch/index.js";
export const PLUGIN_ID = "opencode-pocketknife";
export default Plugin.define({
    id: PLUGIN_ID,
    async setup(ctx) {
        const options = parseOptions(ctx.options);
        const sessionOptions = new Map();
        const tools = await ctx.tool.transform((editor) => {
            editor.add(createTool((sessionID) => sessionOptions.get(sessionID), ctx));
        });
        const hook = await ctx.session.hook("context", (event) => {
            const effective = resolveModelOptions(event.model, options);
            if (!effective) {
                delete event.tools[TOOL_NAME];
                sessionOptions.delete(event.sessionID);
                return;
            }
            sessionOptions.set(event.sessionID, effective);
            for (const name of effective.hideNative) {
                if (name === TOOL_NAME)
                    continue;
                delete event.tools[name];
            }
        });
        return async () => {
            sessionOptions.clear();
            await Promise.all([tools.dispose(), hook.dispose()]);
        };
    },
});
export { parseOptions, DEFAULT_APPLY_PATCH_OPTIONS } from "./options.js";
export { isModelEnabled, resolveModelOptions, regexMatches } from "./gating.js";
export const lockState = {
    snapshot: (paths) => applyLocks.snapshot(paths),
    locked: (path) => applyLocks.locked(path),
    get pending() {
        return applyLocks.pending;
    },
};
//# sourceMappingURL=index.js.map