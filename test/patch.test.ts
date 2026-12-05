import { describe, expect, it } from "vitest";
import { deriveUpdate, detectEol, parsePatch } from "../src/tools/apply-patch/patch.js";

describe("parsePatch", () => {
  it("parses add, update, delete, and move hunks", () => {
    const hunks = parsePatch(`*** Begin Patch
*** Add File: hello.txt
+Hello
+world
*** Update File: src/app.ts
*** Move to: src/main.ts
@@ function greet()
-old
+new
*** Delete File: obsolete.txt
*** End Patch`);
    expect(hunks).toHaveLength(3);
    expect(hunks[0]).toEqual({ type: "add", path: "hello.txt", contents: "Hello\nworld\n" });
    expect(hunks[1]).toMatchObject({ type: "update", path: "src/app.ts", movePath: "src/main.ts" });
    expect(hunks[2]).toEqual({ type: "delete", path: "obsolete.txt" });
  });

  it("accepts heredoc-wrapped patches", () => {
    const hunks = parsePatch(`cat <<'PATCH'
*** Begin Patch
*** Add File: a.txt
+a
*** End Patch
PATCH`);
    expect(hunks).toEqual([{ type: "add", path: "a.txt", contents: "a\n" }]);
  });

  it("rejects missing boundaries", () => {
    expect(() => parsePatch("hello")).toThrow(/first line/);
    expect(() => parsePatch("*** Begin Patch\n*** Add File: a\n+a")).toThrow(/last line/);
  });

  it("rejects empty patches", () => {
    expect(() => parsePatch("*** Begin Patch\n*** End Patch")).toThrow(/empty/i);
  });

  it("rejects add lines without a plus", () => {
    expect(() => parsePatch("*** Begin Patch\n*** Add File: a\nbad\n*** End Patch")).toThrow(
      /expected a line starting with '\+'/,
    );
  });

  it("rejects delete bodies", () => {
    expect(() => parsePatch("*** Begin Patch\n*** Delete File: a\nbad\n*** End Patch")).toThrow(
      /Delete hunks do not contain body lines/,
    );
  });

  it("skips an environment marker", () => {
    const hunks = parsePatch(
      "*** Begin Patch\n*** Environment ID: machine-1\n*** Add File: a\n+a\n*** End Patch",
    );
    expect(hunks).toHaveLength(1);
  });

  it("rejects malformed update lines and empty update hunks", () => {
    expect(() => parsePatch("*** Begin Patch\n*** Update File: a\nbad\n*** End Patch")).toThrow(
      /Unexpected line found in update hunk/,
    );
    expect(() => parsePatch("*** Begin Patch\n*** Update File: a\n*** End Patch")).toThrow(
      /Update file hunk for path 'a' is empty/,
    );
  });

  it("supports end-of-file and blank context lines", () => {
    const result = deriveUpdate(
      "a",
      [
        {
          oldLines: ["last"],
          newLines: ["changed"],
          endOfFile: true,
        },
      ],
      "first\nlast\n",
    );
    expect(result.content).toBe("first\nchanged\n");
  });

  it("parses a move with no update chunks", () => {
    const hunks = parsePatch(
      "*** Begin Patch\n*** Update File: a.txt\n*** Move to: b.txt\n*** End Patch",
    );
    expect(hunks).toEqual([{ type: "update", path: "a.txt", movePath: "b.txt", chunks: [] }]);
  });
});

describe("deriveUpdate", () => {
  it("applies context hunks", () => {
    const result = deriveUpdate(
      "a.txt",
      [{ oldLines: ["old"], newLines: ["new"], changeContext: "function greet()" }],
      "function greet()\nold\n",
    );
    expect(result.content).toBe("function greet()\nnew\n");
    expect(result.bom).toBe(false);
  });

  it("uses fuzzy matching for whitespace and unicode punctuation", () => {
    const result = deriveUpdate(
      "a.txt",
      [{ oldLines: ["  don't change  "], newLines: ["changed"] }],
      "  don’t change  \n",
    );
    expect(result.content).toBe("changed\n");
  });

  it("preserves a UTF-8 BOM", () => {
    const result = deriveUpdate("a.txt", [{ oldLines: ["old"], newLines: ["new"] }], "\uFEFFold\n");
    expect(result.bom).toBe(true);
    expect(result.content).toBe("new\n");
  });

  it("keeps LF files on LF", () => {
    const result = deriveUpdate("a.txt", [{ oldLines: ["old"], newLines: ["new"] }], "old\n");
    expect(result.content).toBe("new\n");
    expect(result.content).not.toContain("\r");
  });

  it("keeps CRLF files on CRLF", () => {
    const result = deriveUpdate(
      "a.txt",
      [{ oldLines: ["old"], newLines: ["new"] }],
      "one\r\nold\r\n",
    );
    expect(result.content).toBe("one\r\nnew\r\n");
    expect(result.content.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("preserves CRLF for inserted lines and context lines", () => {
    const result = deriveUpdate(
      "a.txt",
      [{ oldLines: ["old", "last"], newLines: ["new", "last", "added"] }],
      "one\r\nold\r\nlast\r\n",
    );
    expect(result.content).toBe("one\r\nnew\r\nlast\r\nadded\r\n");
    expect(result.content.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("fails when old lines are absent", () => {
    expect(() =>
      deriveUpdate("a.txt", [{ oldLines: ["missing"], newLines: ["new"] }], "old\n"),
    ).toThrow(/Failed to find expected lines/);
  });
});

describe("detectEol", () => {
  it("defaults to LF when there is no line ending", () => {
    expect(detectEol("one")).toBe("\n");
  });

  it("detects LF and CRLF", () => {
    expect(detectEol("one\ntwo\n")).toBe("\n");
    expect(detectEol("one\r\ntwo\r\n")).toBe("\r\n");
  });

  it("uses the majority style for mixed content", () => {
    expect(detectEol("one\r\ntwo\r\nthree\n")).toBe("\r\n");
    expect(detectEol("one\r\ntwo\nthree\n")).toBe("\n");
  });
});
