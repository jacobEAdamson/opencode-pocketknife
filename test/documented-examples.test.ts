import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyPatch } from "../src/tools/apply-patch/apply.js";
import { renderResult } from "../src/tools/apply-patch/render.js";

const roots: string[] = [];

async function root(): Promise<string> {
  const value = await mkdtemp(join(tmpdir(), "pocketknife-docs-"));
  roots.push(value);
  return value;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((value) => rm(value, { recursive: true, force: true })));
});

const patch = (body: string) => `*** Begin Patch\n${body}\n*** End Patch`;

describe("documented examples", () => {
  it("matches the add, update, delete example", async () => {
    const base = await root();
    await mkdir(join(base, "src"));
    await writeFile(join(base, "src", "main.ts"), "function greet() {\n  old\n}\n");
    await writeFile(join(base, "old.txt"), "old\n");

    const result = await applyPatch({
      patchText: patch(`*** Add File: src/new.ts
+export const x = 1;
+export const y = 2;
*** Update File: src/main.ts
@@ function greet() {
-  old
+  new
*** Delete File: old.txt`),
      root: base,
      allowOutsideRoot: false,
      assertPermission: async () => {},
    });

    expect(result.files).toEqual([
      {
        file: "src/new.ts",
        status: "added",
        additions: 2,
        deletions: 0,
        patch:
          "Index: src/new.ts\n" +
          "===================================================================\n" +
          "--- src/new.ts\n" +
          "+++ src/new.ts\n" +
          "@@ -0,0 +1,2 @@\n" +
          "+export const x = 1;\n" +
          "+export const y = 2;\n",
      },
      {
        file: "src/main.ts",
        status: "modified",
        additions: 1,
        deletions: 1,
        patch:
          "Index: src/main.ts\n" +
          "===================================================================\n" +
          "--- src/main.ts\n" +
          "+++ src/main.ts\n" +
          "@@ -1,3 +1,3 @@\n" +
          " function greet() {\n" +
          "-  old\n" +
          "+  new\n" +
          " }\n",
      },
      {
        file: "old.txt",
        status: "deleted",
        additions: 0,
        deletions: 1,
        patch:
          "Index: old.txt\n" +
          "===================================================================\n" +
          "--- old.txt\n" +
          "+++ old.txt\n" +
          "@@ -1,1 +0,0 @@\n" +
          "-old\n",
      },
    ]);

    expect(renderResult(result.files, "summary", 200, 12_000)).toBe(
      "Success. Updated the following files:\nA src/new.ts\nM src/main.ts\nD old.txt",
    );
    expect(renderResult(result.files, "counts", 200, 12_000)).toBe(
      "Success. Updated the following files:\nA src/new.ts (+2 -0)\nM src/main.ts (+1 -1)\nD old.txt (+0 -1)",
    );
    expect(renderResult(result.files, "diff", 200, 12_000)).toBe(
      "Success. Updated the following files:\n" +
        "A src/new.ts (+2 -0)\n" +
        "@@ -0,0 +1,2 @@\n" +
        "+export const x = 1;\n" +
        "+export const y = 2;\n" +
        "M src/main.ts (+1 -1)\n" +
        "@@ -1,3 +1,3 @@\n" +
        " function greet() {\n" +
        "-  old\n" +
        "+  new\n" +
        " }\n" +
        "D old.txt (+0 -1)\n" +
        "@@ -1,1 +0,0 @@\n" +
        "-old",
    );

    await expect(readFile(join(base, "src", "new.ts"), "utf8")).resolves.toBe(
      "export const x = 1;\nexport const y = 2;\n",
    );
    await expect(readFile(join(base, "src", "main.ts"), "utf8")).resolves.toBe(
      "function greet() {\n  new\n}\n",
    );
    await expect(readFile(join(base, "old.txt"), "utf8")).rejects.toThrow();
  });

  it("matches the move example", async () => {
    const base = await root();
    await writeFile(join(base, "a.txt"), "one\n");
    const resources: string[][] = [];

    const result = await applyPatch({
      patchText: patch(`*** Update File: a.txt
*** Move to: b.txt
-one
+two`),
      root: base,
      allowOutsideRoot: false,
      assertPermission: async (values) => {
        resources.push([...values]);
      },
    });

    expect(resources).toEqual([["a.txt", "b.txt"]]);
    expect(result.files).toEqual([
      {
        file: "b.txt",
        status: "modified",
        additions: 1,
        deletions: 1,
        patch:
          "Index: b.txt\n" +
          "===================================================================\n" +
          "--- b.txt\n" +
          "+++ b.txt\n" +
          "@@ -1,1 +1,1 @@\n" +
          "-one\n" +
          "+two\n",
      },
    ]);
    expect(renderResult(result.files, "diff", 200, 12_000)).toBe(
      "Success. Updated the following files:\n" +
        "M b.txt (+1 -1)\n" +
        "@@ -1,1 +1,1 @@\n" +
        "-one\n" +
        "+two",
    );
  });

  it("renders a pure move without file headers", async () => {
    const base = await root();
    await writeFile(join(base, "a.txt"), "hello\n");

    const result = await applyPatch({
      patchText: patch("*** Update File: a.txt\n*** Move to: b.txt"),
      root: base,
      allowOutsideRoot: false,
      assertPermission: async () => {},
    });

    expect(renderResult(result.files, "diff", 200, 12_000)).toBe(
      "Success. Updated the following files:\nM b.txt (+0 -0)",
    );
  });

  it("matches the no-op example", async () => {
    const base = await root();
    await writeFile(join(base, "a.txt"), "a\n");
    let asked = false;

    const result = await applyPatch({
      patchText: patch("*** Update File: a.txt\n a"),
      root: base,
      allowOutsideRoot: false,
      assertPermission: async () => {
        asked = true;
      },
    });

    expect(asked).toBe(false);
    expect(result.files).toEqual([]);
    expect(renderResult(result.files, "diff", 200, 12_000)).toBe(
      "Success. Updated the following files:",
    );
  });

  it("preserves CRLF files on CRLF", async () => {
    const base = await root();
    await writeFile(join(base, "a.txt"), "one\r\ntwo\r\nthree\r\n");

    await applyPatch({
      patchText: patch("*** Update File: a.txt\n@@\n two\n-three\n+THREE"),
      root: base,
      allowOutsideRoot: false,
      assertPermission: async () => {},
    });

    await expect(readFile(join(base, "a.txt"), "utf8")).resolves.toBe("one\r\ntwo\r\nTHREE\r\n");
  });
});
