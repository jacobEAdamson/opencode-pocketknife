import { describe, expect, it } from "vitest";
import type { Plugin } from "@opencode/plugin";
import plugin, { PLUGIN_ID } from "../src/index.js";
import { TOOL_NAME } from "../src/tools/apply-patch/index.js";

interface FakeTool {
  name: string;
}

async function setupPlugin(options: Record<string, unknown> = {}) {
  let added: FakeTool | undefined;
  let hook:
    | ((event: {
        sessionID: string;
        model: { providerID: string; id: string };
        tools: Record<string, unknown>;
      }) => void)
    | undefined;

  const context = {
    options,
    tool: {
      transform: async (callback: (editor: { add: (tool: FakeTool) => void }) => void) => {
        callback({ add: (tool) => (added = tool) });
        return { dispose: async () => {} };
      },
    },
    session: {
      hook: async (
        name: string,
        callback: (event: {
          sessionID: string;
          model: { providerID: string; id: string };
          tools: Record<string, unknown>;
        }) => void,
      ) => {
        if (name === "context") hook = callback;
        return { dispose: async () => {} };
      },
    },
  } as unknown as Plugin.Context;

  await plugin.setup(context);
  if (!added || !hook) throw new Error("plugin did not register");
  return { added, hook };
}

describe("opencode-pocketknife", () => {
  it("uses the expected plugin id", () => {
    expect(plugin.id).toBe(PLUGIN_ID);
  });

  it("registers pk_apply_patch", async () => {
    const { added } = await setupPlugin();
    expect(added.name).toBe(TOOL_NAME);
  });

  it("hides native editing tools only for matching models", async () => {
    const { hook } = await setupPlugin();
    const deepseekTools: Record<string, unknown> = {
      [TOOL_NAME]: {},
      patch: {},
      apply_patch: {},
      edit: {},
      write: {},
      read: {},
    };
    hook({
      sessionID: "ses_deepseek",
      model: { providerID: "openrouter", id: "deepseek/deepseek-v4" },
      tools: deepseekTools,
    });
    expect(deepseekTools).toEqual({ [TOOL_NAME]: {}, read: {} });

    const otherTools: Record<string, unknown> = {
      [TOOL_NAME]: {},
      patch: {},
      edit: {},
      write: {},
    };
    hook({
      sessionID: "ses_other",
      model: { providerID: "openai", id: "gpt-5" },
      tools: otherTools,
    });
    expect(otherTools).toEqual({ patch: {}, edit: {}, write: {} });
  });

  it("honours a custom allow list", async () => {
    const { hook } = await setupPlugin({
      models: [{ matches: "openai" }],
    });
    const tools: Record<string, unknown> = { [TOOL_NAME]: {}, edit: {}, write: {} };
    hook({ sessionID: "ses_openai", model: { providerID: "openai", id: "gpt-5" }, tools });
    expect(tools).toEqual({ [TOOL_NAME]: {} });
  });

  it("uses model rule overrides for native hiding", async () => {
    const { hook } = await setupPlugin({
      applyPatch: { hideNative: ["write"] },
      models: [{ matches: "deepseek", applyPatch: { hideNative: ["edit"] } }],
    });
    const tools: Record<string, unknown> = {
      [TOOL_NAME]: {},
      edit: {},
      write: {},
    };
    hook({
      sessionID: "ses_override",
      model: { providerID: "openrouter", id: "deepseek/deepseek-v4" },
      tools,
    });
    expect(tools).toEqual({ [TOOL_NAME]: {}, write: {} });
  });

  it("removes the tool when the last matching rule disables the model", async () => {
    const { hook } = await setupPlugin({
      models: [{ matches: "deepseek" }, { matches: "deepseek-v4", enabled: false }],
    });
    const tools: Record<string, unknown> = { [TOOL_NAME]: {}, patch: {} };
    hook({
      sessionID: "ses_disabled",
      model: { providerID: "openrouter", id: "deepseek/deepseek-v4" },
      tools,
    });
    expect(tools).toEqual({ patch: {} });
  });
});
