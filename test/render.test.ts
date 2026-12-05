import { describe, expect, it } from "vitest";
import { renderResult } from "../src/tools/apply-patch/render.js";
import type { FileResult } from "../src/tools/apply-patch/types.js";

const file: FileResult = {
  file: "src/main.ts",
  status: "modified",
  additions: 2,
  deletions: 1,
  patch: `Index: src/main.ts
--- src/main.ts
+++ src/main.ts
@@ -1,3 +1,4 @@
 context
-old
+new
+added
`,
};

describe("renderResult", () => {
  it("renders a summary", () => {
    expect(renderResult([file], "summary", 200, 12_000)).toBe(
      "Success. Updated the following files:\nM src/main.ts",
    );
  });

  it("renders counts", () => {
    expect(renderResult([file], "counts", 200, 12_000)).toBe(
      "Success. Updated the following files:\nM src/main.ts (+2 -1)",
    );
  });

  it("renders only the hunk body for diff", () => {
    const text = renderResult([file], "diff", 200, 12_000);
    expect(text).toContain("M src/main.ts (+2 -1)");
    expect(text).toContain("@@ -1,3 +1,4 @@");
    expect(text).toContain("+new");
    expect(text).not.toContain("Index:");
    expect(text).not.toContain("--- src/main.ts");
  });

  it("caps diff lines and characters", () => {
    const long: FileResult = {
      ...file,
      patch: "@@ -1 +1 @@\n" + Array.from({ length: 20 }, (_, i) => `+line ${i}`).join("\n"),
    };
    const text = renderResult([long], "diff", 3, 1_000);
    expect(text).toContain("... diff truncated ...");
    expect(text).not.toContain("line 19");
  });

  it("renders added and deleted letters", () => {
    const added: FileResult = { ...file, status: "added", file: "new.ts" };
    const deleted: FileResult = { ...file, status: "deleted", file: "old.ts" };
    expect(renderResult([added, deleted], "summary", 200, 12_000)).toContain("A new.ts");
    expect(renderResult([added, deleted], "summary", 200, 12_000)).toContain("D old.ts");
  });

  it("omits a diff body when there is no hunk header", () => {
    const text = renderResult([{ ...file, patch: "no header" }], "diff", 200, 12_000);
    expect(text).toBe("Success. Updated the following files:\nM src/main.ts (+2 -1)");
    expect(text).not.toContain("no header");
  });

  it("caps by characters", () => {
    const text = renderResult([file], "diff", 200, 10);
    expect(text).toContain("... diff truncated ...");
  });

  it("cuts only on line boundaries when capping characters", () => {
    const long: FileResult = {
      ...file,
      patch: `@@ -1 +1 @@\n+${"x".repeat(40)}\n`,
    };

    const text = renderResult([long], "diff", 200, 18);
    expect(text).toContain("... diff truncated ...");
    expect(text).not.toContain("xxxx");
    expect(text).toContain("@@ -1 +1 @@");
    expect(text.split("\n").some((line) => line.startsWith("+"))).toBe(false);
    expect(text.endsWith("... diff truncated ...")).toBe(true);
  });
});
