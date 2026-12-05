import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Plugin } from "@opencode/plugin";
import { DEFAULT_APPLY_PATCH_OPTIONS } from "../src/options.js";
import { createTool, readPatchText } from "../src/tools/apply-patch/index.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("readPatchText", () => {
  it("accepts a freeform string", () => {
    expect(readPatchText("patch")).toBe("patch");
  });

  it("accepts a patchText object", () => {
    expect(readPatchText({ patchText: "patch" })).toBe("patch");
  });

  it("rejects missing input", () => {
    expect(() => readPatchText({})).toThrow(/patchText is required/);
    expect(() => readPatchText(null)).toThrow(/patchText is required/);
  });
});

describe("pk_apply_patch execute", () => {
  it("registers as a direct provider tool, not Code Mode", () => {
    const plugin = {
      session: { get: async () => ({ location: { directory: tmpdir() } }) },
      permission: { assert: async () => {} },
    } as unknown as Plugin.Context;

    const tool = createTool(DEFAULT_APPLY_PATCH_OPTIONS, plugin);

    expect(tool.options).toEqual({ codemode: false, permission: "edit" });
  });

  it("applies a patch and returns diff metadata", async () => {
    const root = await mkdtemp(join(tmpdir(), "pocketknife-tool-"));
    roots.push(root);
    let permission: readonly string[] | undefined;

    const plugin = {
      session: { get: async () => ({ location: { directory: root } }) },
      permission: {
        assert: async (input: { resources: readonly string[] }) => {
          permission = input.resources;
        },
      },
    } as unknown as Plugin.Context;

    const tool = createTool(DEFAULT_APPLY_PATCH_OPTIONS, plugin);
    const execute = tool.execute as unknown as (
      input: unknown,
      context: unknown,
    ) => Promise<{ output?: unknown; content?: unknown; metadata?: unknown }>;

    const result = await execute("*** Begin Patch\n*** Add File: a.txt\n+hello\n*** End Patch", {
      sessionID: "ses_test",
      agent: "build",
      messageID: "msg_test",
      id: "call_test",
    });

    expect(permission).toEqual(["a.txt"]);
    expect(result.output).toBeUndefined();
    expect(result.content).toContain("A a.txt (+1 -0)");
    expect(result.metadata).toMatchObject({ files: [{ file: "a.txt", status: "added" }] });
    await expect(readFile(join(root, "a.txt"), "utf8")).resolves.toBe("hello\n");
  });

  it("rejects empty patch text", async () => {
    const plugin = {
      session: { get: async () => ({ location: { directory: tmpdir() } }) },
      permission: { assert: async () => {} },
    } as unknown as Plugin.Context;
    const tool = createTool(DEFAULT_APPLY_PATCH_OPTIONS, plugin);
    const execute = tool.execute as unknown as (
      input: unknown,
      context: unknown,
    ) => Promise<unknown>;
    await expect(
      execute("", { sessionID: "ses", agent: "build", messageID: "msg", id: "call" }),
    ).rejects.toThrow(/patchText is required/);
  });

  it("resolves options per session", async () => {
    const root = await mkdtemp(join(tmpdir(), "pocketknife-tool-resolve-"));
    roots.push(root);
    const plugin = {
      session: { get: async () => ({ location: { directory: root } }) },
      permission: { assert: async () => {} },
    } as unknown as Plugin.Context;
    const tool = createTool(
      (sessionID) => ({
        ...DEFAULT_APPLY_PATCH_OPTIONS,
        resultStyle: sessionID === "ses_summary" ? "summary" : "counts",
      }),
      plugin,
    );
    const execute = tool.execute as unknown as (
      input: unknown,
      context: unknown,
    ) => Promise<{ content?: unknown }>;
    const context = { agent: "build", messageID: "msg", id: "call" };

    const summary = await execute("*** Begin Patch\n*** Add File: a.txt\n+a\n*** End Patch", {
      ...context,
      sessionID: "ses_summary",
    });
    const counts = await execute("*** Begin Patch\n*** Add File: b.txt\n+b\n*** End Patch", {
      ...context,
      sessionID: "ses_counts",
    });

    expect(summary.content).toBe("Success. Updated the following files:\nA a.txt");
    expect(counts.content).toBe("Success. Updated the following files:\nA b.txt (+1 -0)");
  });

  it("rejects a session with no resolved options", async () => {
    const plugin = {
      session: { get: async () => ({ location: { directory: tmpdir() } }) },
      permission: { assert: async () => {} },
    } as unknown as Plugin.Context;
    const tool = createTool(() => undefined, plugin);
    const execute = tool.execute as unknown as (
      input: unknown,
      context: unknown,
    ) => Promise<unknown>;

    await expect(
      execute("*** Begin Patch\n*** Add File: a.txt\n+a\n*** End Patch", {
        sessionID: "ses_denied",
        agent: "build",
        messageID: "msg",
        id: "call",
      }),
    ).rejects.toThrow(/not enabled for this model/);
  });
});
