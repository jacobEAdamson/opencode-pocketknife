import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isCaseInsensitive, resolveTargetPath } from "../src/tools/apply-patch/paths.js";

const root = async () => mkdtemp(join(tmpdir(), "pocketknife-paths-"));

describe("resolveTargetPath", () => {
  it("resolves relative paths inside the root", async () => {
    const base = await root();
    await expect(resolveTargetPath(base, "src/a.ts", false)).resolves.toBe(
      resolve(base, "src/a.ts"),
    );
  });

  it("rejects traversal escapes", async () => {
    const base = await root();
    await expect(resolveTargetPath(base, "../escape.ts", false)).rejects.toThrow(/outside/);
  });

  it("rejects absolute paths outside the root", async () => {
    const base = await root();
    const outside = join(tmpdir(), "pocketknife-outside.ts");
    await expect(resolveTargetPath(base, outside, false)).rejects.toThrow(/outside/);
  });

  it("allows outside paths when configured", async () => {
    const base = await root();
    const outside = join(tmpdir(), "pocketknife-outside-allowed.ts");
    await expect(resolveTargetPath(base, outside, true)).resolves.toBe(resolve(outside));
  });

  it("rejects symlink targets", async () => {
    const base = await root();
    await mkdir(join(base, "real"));
    await writeFile(join(base, "real", "a.txt"), "a");
    try {
      await import("node:fs/promises").then(({ symlink }) =>
        symlink(join(base, "real", "a.txt"), join(base, "link.txt")),
      );
    } catch {
      return;
    }
    await expect(resolveTargetPath(base, "link.txt", false)).rejects.toThrow(/symlink/);
  });

  it("rejects empty paths", async () => {
    const base = await root();
    await expect(resolveTargetPath(base, "   ", false)).rejects.toThrow(/must not be empty/);
  });

  it("resolves the root itself", async () => {
    const base = await root();
    await expect(resolveTargetPath(base, ".", false)).resolves.toBe(resolve(base));
  });

  it("detects whether the root filesystem is case-insensitive", async () => {
    const base = await root();
    await expect(isCaseInsensitive(base)).resolves.toEqual(expect.any(Boolean));
  });
});
