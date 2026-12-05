import { chmod, mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyPatch } from "../src/tools/apply-patch/apply.js";
import { isCaseInsensitive } from "../src/tools/apply-patch/paths.js";

const roots: string[] = [];

async function root(): Promise<string> {
  const value = await mkdtemp(join(tmpdir(), "pocketknife-apply-"));
  roots.push(value);
  return value;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((value) => rm(value, { recursive: true, force: true })));
});

const patch = (body: string) => `*** Begin Patch\n${body}\n*** End Patch`;

async function exists(file: string): Promise<boolean> {
  return readFile(file)
    .then(() => true)
    .catch(() => false);
}

describe("applyPatch", () => {
  it("adds, updates, and deletes files in one patch", async () => {
    const base = await root();
    await mkdir(join(base, "src"));
    await writeFile(join(base, "src", "old.ts"), "old\n");
    const resources: string[][] = [];

    const result = await applyPatch({
      patchText: patch(`*** Add File: hello.txt
+Hello
*** Update File: src/old.ts
-old
+new
*** Delete File: src/old.ts`),
      root: base,
      allowOutsideRoot: false,
      assertPermission: async (values) => {
        resources.push([...values]);
      },
    });

    expect(resources).toEqual([["hello.txt", "src/old.ts"]]);
    expect(result.files.map((file) => [file.file, file.status])).toEqual([
      ["hello.txt", "added"],
      ["src/old.ts", "deleted"],
    ]);
    await expect(readFile(join(base, "hello.txt"), "utf8")).resolves.toBe("Hello\n");
    await expect(readFile(join(base, "src", "old.ts"), "utf8")).rejects.toThrow();
  });

  it("adds then updates the same new file", async () => {
    const base = await root();
    const result = await applyPatch({
      patchText: patch(`*** Add File: a.txt
+one
*** Update File: a.txt
-one
+two`),
      root: base,
      allowOutsideRoot: false,
      assertPermission: async () => {},
    });
    expect(result.files).toHaveLength(1);
    expect(result.files[0]?.status).toBe("added");
    await expect(readFile(join(base, "a.txt"), "utf8")).resolves.toBe("two\n");
  });

  it("moves a file", async () => {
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
    expect(result.files[0]?.file).toBe("b.txt");
    await expect(readFile(join(base, "a.txt"), "utf8")).rejects.toThrow();
    await expect(readFile(join(base, "b.txt"), "utf8")).resolves.toBe("two\n");
  });

  it("writes added files with LF when the patch uses CRLF", async () => {
    const base = await root();
    await applyPatch({
      patchText: "*** Begin Patch\r\n*** Add File: a.txt\r\n+one\r\n+two\r\n*** End Patch\r\n",
      root: base,
      allowOutsideRoot: false,
      assertPermission: async () => {},
    });
    await expect(readFile(join(base, "a.txt"), "utf8")).resolves.toBe("one\ntwo\n");
  });

  it("preserves CRLF when moving a file", async () => {
    const base = await root();
    await writeFile(join(base, "a.txt"), "one\r\ntwo\r\n");
    await applyPatch({
      patchText: patch(`*** Update File: a.txt
*** Move to: b.txt
@@
 one
-two
+TWO`),
      root: base,
      allowOutsideRoot: false,
      assertPermission: async () => {},
    });
    await expect(readFile(join(base, "b.txt"), "utf8")).resolves.toBe("one\r\nTWO\r\n");
  });

  it("rejects add when the file exists", async () => {
    const base = await root();
    await writeFile(join(base, "a.txt"), "old\n");
    await expect(
      applyPatch({
        patchText: patch("*** Add File: a.txt\n+new"),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {},
      }),
    ).rejects.toThrow(/already exists/);
  });

  it("rejects outside paths before asking for permission", async () => {
    const base = await root();
    let asked = false;
    await expect(
      applyPatch({
        patchText: patch("*** Add File: ../escape.txt\n+new"),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {
          asked = true;
        },
      }),
    ).rejects.toThrow(/outside/);
    expect(asked).toBe(false);
  });

  it("preserves a UTF-8 BOM on update", async () => {
    const base = await root();
    await writeFile(join(base, "a.txt"), "\uFEFFold\n");
    await applyPatch({
      patchText: patch("*** Update File: a.txt\n-old\n+new"),
      root: base,
      allowOutsideRoot: false,
      assertPermission: async () => {},
    });
    await expect(readFile(join(base, "a.txt"), "utf8")).resolves.toBe("\uFEFFnew\n");
  });

  it("rejects deleting or updating a missing file", async () => {
    const base = await root();
    await expect(
      applyPatch({
        patchText: patch("*** Delete File: missing.txt"),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {},
      }),
    ).rejects.toThrow(/does not exist/);
    await expect(
      applyPatch({
        patchText: patch("*** Update File: missing.txt\n-a\n+b"),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {},
      }),
    ).rejects.toThrow(/does not exist/);
  });

  it("rejects a move onto an existing file", async () => {
    const base = await root();
    await writeFile(join(base, "a.txt"), "a\n");
    await writeFile(join(base, "b.txt"), "b\n");
    await expect(
      applyPatch({
        patchText: patch("*** Update File: a.txt\n*** Move to: b.txt\n-a\n+c"),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {},
      }),
    ).rejects.toThrow(/target b.txt exists/);
  });

  it("returns no files for a no-op patch", async () => {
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
    expect(result.files).toEqual([]);
    expect(asked).toBe(false);
  });
});

describe("binary files", () => {
  it("rejects updating a binary file", async () => {
    const base = await root();
    await writeFile(join(base, "a.bin"), Buffer.from([0x00, 0x01, 0x02]));

    await expect(
      applyPatch({
        patchText: patch("*** Update File: a.bin\n-a\n+b"),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {},
      }),
    ).rejects.toThrow(/binary/i);
  });

  it("rejects deleting a binary file", async () => {
    const base = await root();
    await writeFile(join(base, "a.bin"), Buffer.from([0x00, 0x01, 0x02]));

    await expect(
      applyPatch({
        patchText: patch("*** Delete File: a.bin"),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {},
      }),
    ).rejects.toThrow(/binary/i);
  });

  it("reports an existing binary target as existing on add", async () => {
    const base = await root();
    await writeFile(join(base, "a.bin"), Buffer.from([0x00, 0x01, 0x02]));

    await expect(
      applyPatch({
        patchText: patch("*** Add File: a.bin\n+x"),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {},
      }),
    ).rejects.toThrow(/already exists/);
  });

  it("rejects invalid UTF-8 as binary", async () => {
    const base = await root();
    await writeFile(join(base, "a.bin"), Buffer.from([0xff, 0xfe, 0xfd]));

    await expect(
      applyPatch({
        patchText: patch("*** Update File: a.bin\n-a\n+b"),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {},
      }),
    ).rejects.toThrow(/binary/i);
  });
});

describe("rollback", () => {
  it("restores completed changes when a later write fails", async () => {
    const base = await root();
    await writeFile(join(base, "modify.txt"), "old\n");
    await writeFile(join(base, "delete.txt"), "gone\n");

    await expect(
      applyPatch({
        patchText: patch(`*** Update File: modify.txt
-old
+new
*** Delete File: delete.txt
*** Add File: keep.txt
+keep
*** Add File: fail.txt
+x`),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {},
        beforeWrite: async (file) => {
          if (file === "fail.txt") throw new Error("simulated write failure");
        },
      }),
    ).rejects.toThrow(/simulated write failure/);

    await expect(readFile(join(base, "modify.txt"), "utf8")).resolves.toBe("old\n");
    await expect(readFile(join(base, "delete.txt"), "utf8")).resolves.toBe("gone\n");
    await expect(exists(join(base, "keep.txt"))).resolves.toBe(false);
    await expect(exists(join(base, "fail.txt"))).resolves.toBe(false);
  });

  it("restores a moved source when the destination write fails", async () => {
    const base = await root();
    await writeFile(join(base, "a.txt"), "one\n");

    await expect(
      applyPatch({
        patchText: patch("*** Update File: a.txt\n*** Move to: b.txt"),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {},
        beforeWrite: async (file) => {
          if (file === "b.txt") throw new Error("simulated move failure");
        },
      }),
    ).rejects.toThrow(/simulated move failure/);

    await expect(readFile(join(base, "a.txt"), "utf8")).resolves.toBe("one\n");
    await expect(exists(join(base, "b.txt"))).resolves.toBe(false);
  });
});

describe("serialization", () => {
  it("serializes concurrent patches that touch the same file", async () => {
    const base = await root();
    await writeFile(join(base, "shared.txt"), "a\nb\n");

    await Promise.all([
      applyPatch({
        patchText: patch("*** Update File: shared.txt\n-a\n+A"),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {},
      }),
      applyPatch({
        patchText: patch("*** Update File: shared.txt\n-b\n+B"),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {},
      }),
    ]);

    await expect(readFile(join(base, "shared.txt"), "utf8")).resolves.toBe("A\nB\n");
  });
});

describe("moves", () => {
  it("moves a file with no update chunks", async () => {
    const base = await root();
    await writeFile(join(base, "a.txt"), "hello\n");

    const result = await applyPatch({
      patchText: patch("*** Update File: a.txt\n*** Move to: b.txt"),
      root: base,
      allowOutsideRoot: false,
      assertPermission: async () => {},
    });

    expect(result.files[0]).toMatchObject({ file: "b.txt", status: "modified" });
    await expect(readFile(join(base, "a.txt"), "utf8")).rejects.toThrow();
    await expect(readFile(join(base, "b.txt"), "utf8")).resolves.toBe("hello\n");
  });
});

describe("path case collisions", () => {
  it("rejects case-only collisions on case-insensitive roots", async () => {
    const base = await root();
    if (!(await isCaseInsensitive(base))) return;
    await writeFile(join(base, "A.txt"), "a\n");

    await expect(
      applyPatch({
        patchText: patch("*** Update File: A.txt\n*** Move to: a.txt"),
        root: base,
        allowOutsideRoot: false,
        assertPermission: async () => {},
      }),
    ).rejects.toThrow(/case collision/);
  });
});

describe("file modes", () => {
  it("preserves an existing file mode on update", async () => {
    if (process.platform === "win32") return;
    const base = await root();
    const file = join(base, "a.sh");
    await writeFile(file, "old\n", { mode: 0o640 });
    await chmod(file, 0o640);

    await applyPatch({
      patchText: patch("*** Update File: a.sh\n-old\n+new"),
      root: base,
      allowOutsideRoot: false,
      assertPermission: async () => {},
    });

    const info = await stat(file);
    expect(info.mode & 0o777).toBe(0o640);
  });

  it("preserves the source mode on move", async () => {
    if (process.platform === "win32") return;
    const base = await root();
    const source = join(base, "a.sh");
    const target = join(base, "b.sh");
    await writeFile(source, "echo hi\n", { mode: 0o640 });
    await chmod(source, 0o640);

    await applyPatch({
      patchText: patch("*** Update File: a.sh\n*** Move to: b.sh"),
      root: base,
      allowOutsideRoot: false,
      assertPermission: async () => {},
    });

    const info = await stat(target);
    expect(info.mode & 0o777).toBe(0o640);
  });
});
