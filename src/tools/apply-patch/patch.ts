import type { DerivedUpdate, Hunk, UpdateChunk } from "./types.js";

export class PatchError extends Error {
  override name = "PatchError";
}

export class PatchBoundaryError extends PatchError {
  constructor(readonly boundary: "first" | "last") {
    super(
      `The ${boundary} line of the patch must be '${
        boundary === "first" ? "*** Begin Patch" : "*** End Patch"
      }'`,
    );
  }
}

export class PatchHunkError extends PatchError {
  constructor(
    readonly line: string,
    readonly lineNumber: number,
    readonly reason?: string,
  ) {
    super(
      reason
        ? `Invalid hunk at line ${lineNumber}: ${reason}`
        : `Invalid hunk at line ${lineNumber}: '${line}' is not a valid hunk header. ` +
            "Valid hunk headers: '*** Add File: {path}', '*** Delete File: {path}', " +
            "'*** Update File: {path}'",
    );
  }
}

const lineAt = (lines: readonly string[], index: number): string => lines[index] ?? "";

export function parsePatch(patchText: string): readonly Hunk[] {
  const lines = stripHeredoc(patchText.trim())
    .split("\n")
    .map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line));
  const begin = lines[0]?.trim() === "*** Begin Patch" ? 0 : -1;
  const end = lines.at(-1)?.trim() === "*** End Patch" ? lines.length - 1 : -1;
  if (begin === -1) throw new PatchBoundaryError("first");
  if (end === -1 || begin >= end) throw new PatchBoundaryError("last");

  const hunks: Hunk[] = [];
  let index = begin + 1;
  while (index < end) {
    const line = lineAt(lines, index);
    const header = line.trim();
    if (
      index === begin + 1 &&
      header.startsWith("*** Environment ID:") &&
      header.slice("*** Environment ID:".length).trim()
    ) {
      index++;
      continue;
    }
    if (header.startsWith("*** Add File: ")) {
      const path = header.slice("*** Add File: ".length).trim();
      const parsed = parseAdd(lines, index + 1, end, path);
      hunks.push({ type: "add", path, contents: parsed.content });
      index = parsed.next;
      continue;
    }
    if (header.startsWith("*** Delete File: ")) {
      const path = header.slice("*** Delete File: ".length).trim();
      const next = lineAt(lines, index + 1).trim();
      if (index + 1 < end && next !== "" && !isBoundary(next)) {
        if (next.startsWith("*** ")) throw new PatchHunkError(next, index + 2);
        throw new PatchHunkError(
          next,
          index + 2,
          `Unexpected line after Delete File '${path}': '${next}'. Delete hunks do not contain body lines`,
        );
      }
      hunks.push({ type: "delete", path });
      index++;
      continue;
    }
    if (header.startsWith("*** Update File: ")) {
      const path = header.slice("*** Update File: ".length).trim();
      let next = index + 1;
      let movePath: string | undefined;
      while (lineAt(lines, next).trimEnd() === "*** End of File") next++;
      const move = lineAt(lines, next).trimEnd();
      if (move === "*** Move to:" || move.startsWith("*** Move to: ")) {
        movePath = move.slice("*** Move to: ".length).trim();
        if (!movePath) {
          throw new PatchHunkError(
            lineAt(lines, next).trim(),
            next + 1,
            `Move destination for '${path}' must not be empty`,
          );
        }
        next++;
      }
      const parsed = parseUpdate(lines, next, end, path, index, movePath !== undefined);
      hunks.push(
        movePath
          ? { type: "update", path, movePath, chunks: parsed.chunks }
          : { type: "update", path, chunks: parsed.chunks },
      );
      index = parsed.next;
      continue;
    }
    throw new PatchHunkError(header, index + 1);
  }
  if (hunks.length === 0) throw new PatchError("patch rejected: empty patch");
  return hunks;
}

export function deriveUpdate(
  path: string,
  chunks: readonly UpdateChunk[],
  original: string,
): DerivedUpdate {
  const source = splitBom(original);
  const eol = detectEol(source.text);
  const lines = source.text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (line?.endsWith("\r")) lines[index] = line.slice(0, -1);
  }
  const replacements = computeReplacements(lines, path, chunks);
  for (const [start, remove, insert] of replacements.reverse()) {
    lines.splice(start, remove, ...insert);
  }
  lines.push("");
  const next = splitBom(lines.join(eol));
  return { content: next.text, bom: source.bom || next.bom };
}

export function detectEol(text: string): "\r\n" | "\n" {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const lf = (text.match(/(?<!\r)\n/g) ?? []).length;
  return crlf > lf ? "\r\n" : "\n";
}

export function joinBom(text: string, bom: boolean): string {
  const stripped = splitBom(text).text;
  return bom ? `\uFEFF${stripped}` : stripped;
}

export function splitBom(text: string): { readonly text: string; readonly bom: boolean } {
  const stripped = text.replace(/^\uFEFF+/, "");
  return { bom: stripped.length !== text.length, text: stripped };
}

function parseAdd(
  lines: readonly string[],
  start: number,
  end: number,
  path: string,
): { readonly content: string; readonly next: number } {
  const content: string[] = [];
  let index = start;
  while (index < end && !isBoundary(lineAt(lines, index).trim())) {
    const line = lineAt(lines, index);
    if (!line.startsWith("+")) {
      const trimmed = line.trim();
      throw new PatchHunkError(
        trimmed,
        index + 1,
        `Invalid Add File line for '${path}': expected a line starting with '+', got '${trimmed}'`,
      );
    }
    content.push(`${line.slice(1)}\n`);
    index++;
  }
  return { content: content.join(""), next: index };
}

function parseUpdate(
  lines: readonly string[],
  start: number,
  end: number,
  path: string,
  hunk: number,
  allowEmpty = false,
): { readonly chunks: readonly UpdateChunk[]; readonly next: number } {
  const chunks: Array<{
    oldLines: string[];
    newLines: string[];
    changeContext?: string;
    endOfFile?: boolean;
  }> = [];
  let index = start;
  let afterEndOfFile = false;
  while (index < end) {
    const line = lineAt(lines, index);
    const updateLine = line.trimEnd();
    if (afterEndOfFile) {
      if (updateLine === "") {
        index++;
        continue;
      }
      if (updateLine === "@@" || updateLine.startsWith("@@ ")) afterEndOfFile = false;
      else if (isBoundary(updateLine)) break;
      else {
        throw new PatchHunkError(
          line,
          index + 1,
          `Expected update hunk to start with a @@ context marker, got: '${line}'`,
        );
      }
    }
    if (updateLine === "*** End of File") {
      const chunk = chunks.at(-1);
      if (chunk && chunk.oldLines.length === 0 && chunk.newLines.length === 0) {
        throw new PatchHunkError(updateLine, index + 1, "Update hunk does not contain any lines");
      }
      if (chunk) {
        chunk.endOfFile = true;
        afterEndOfFile = true;
      }
      index++;
      continue;
    }
    if (isBoundary(updateLine)) break;
    if (updateLine === "@@" || updateLine.startsWith("@@ ")) {
      const previous = chunks.at(-1);
      if (previous && previous.oldLines.length === 0 && previous.newLines.length === 0) {
        throw new PatchHunkError(
          line,
          index + 1,
          `Unexpected line found in update hunk: '${line}'. Every line should start with ' ' (context line), '+' (added line), or '-' (removed line)`,
        );
      }
      chunks.push({
        oldLines: [],
        newLines: [],
        ...(updateLine === "@@" ? {} : { changeContext: updateLine.slice("@@ ".length) }),
      });
      index++;
      continue;
    }
    if (chunks.length === 0) chunks.push({ oldLines: [], newLines: [] });
    const chunk = chunks.at(-1);
    if (!chunk) throw new PatchError(`Update file hunk for path '${path}' is empty`);
    if (line === "") {
      chunk.oldLines.push("");
      chunk.newLines.push("");
      index++;
      continue;
    }
    if (line.startsWith(" ")) {
      chunk.oldLines.push(line.slice(1));
      chunk.newLines.push(line.slice(1));
      index++;
      continue;
    }
    if (line.startsWith("-")) {
      chunk.oldLines.push(line.slice(1));
      index++;
      continue;
    }
    if (line.startsWith("+")) {
      chunk.newLines.push(line.slice(1));
      index++;
      continue;
    }
    const populated = chunk.oldLines.length > 0 || chunk.newLines.length > 0;
    throw new PatchHunkError(
      line,
      index + 1,
      populated
        ? `Expected update hunk to start with a @@ context marker, got: '${line}'`
        : `Unexpected line found in update hunk: '${line}'. Every line should start with ' ' (context line), '+' (added line), or '-' (removed line)`,
    );
  }
  if (chunks.length === 0) {
    if (allowEmpty) return { chunks: [], next: index };
    throw new PatchHunkError(
      lineAt(lines, hunk).trim(),
      hunk + 1,
      `Update file hunk for path '${path}' is empty`,
    );
  }
  const last = chunks.at(-1);
  if (last && last.oldLines.length === 0 && last.newLines.length === 0) {
    const line = lineAt(lines, index).trim();
    throw new PatchHunkError(
      line,
      index + 1,
      line === "*** End Patch"
        ? "Update hunk does not contain any lines"
        : `Unexpected line found in update hunk: '${line}'. Every line should start with ' ' (context line), '+' (added line), or '-' (removed line)`,
    );
  }
  return { chunks, next: index };
}

function isBoundary(line: string): boolean {
  return (
    line === "*** End Patch" ||
    line.startsWith("*** Add File: ") ||
    line.startsWith("*** Delete File: ") ||
    line.startsWith("*** Update File: ")
  );
}

function computeReplacements(
  lines: readonly string[],
  path: string,
  chunks: readonly UpdateChunk[],
): Array<readonly [start: number, remove: number, insert: readonly string[]]> {
  const replacements: Array<readonly [start: number, remove: number, insert: readonly string[]]> =
    [];
  let lineIndex = 0;
  for (const chunk of chunks) {
    if (chunk.changeContext) {
      const context = seek(lines, [chunk.changeContext], lineIndex);
      if (context === -1) {
        throw new Error(`Failed to find context '${chunk.changeContext}' in ${path}`);
      }
      lineIndex = context + 1;
    }
    if (chunk.oldLines.length === 0) {
      replacements.push([lines.length, 0, chunk.newLines]);
      continue;
    }
    let oldLines = chunk.oldLines;
    let newLines = chunk.newLines;
    let found = seek(lines, oldLines, lineIndex, chunk.endOfFile === true);
    if (found === -1 && oldLines.at(-1) === "") {
      oldLines = oldLines.slice(0, -1);
      if (newLines.at(-1) === "") newLines = newLines.slice(0, -1);
      found = seek(lines, oldLines, lineIndex, chunk.endOfFile === true);
    }
    if (found === -1 && chunk.oldLines.every((line) => line === "")) {
      const expected =
        chunk.oldLines.length === 1
          ? "an expected blank line"
          : `${chunk.oldLines.length} consecutive blank lines`;
      throw new Error(`Failed to find ${expected} in ${path}`);
    }
    if (found === -1) {
      throw new Error(`Failed to find expected lines in ${path}:\n${chunk.oldLines.join("\n")}`);
    }
    replacements.push([found, oldLines.length, newLines]);
    lineIndex = found + oldLines.length;
  }
  return replacements.sort((left, right) => left[0] - right[0]);
}

function seek(
  lines: readonly string[],
  pattern: readonly string[],
  start: number,
  eof = false,
): number {
  if (pattern.length === 0) return -1;
  if (eof) {
    const offset = lines.length - pattern.length;
    if (offset < start) return -1;
    for (const compare of [exact, rstrip, trim, normalized]) {
      if (matches(lines, pattern, offset, compare)) return offset;
    }
    return -1;
  }
  for (const compare of [exact, rstrip, trim, normalized]) {
    for (let offset = start; offset <= lines.length - pattern.length; offset++) {
      if (matches(lines, pattern, offset, compare)) return offset;
    }
  }
  return -1;
}

function matches(
  lines: readonly string[],
  pattern: readonly string[],
  offset: number,
  compare: (left: string, right: string) => boolean,
): boolean {
  return pattern.every((line, index) => compare(lineAt(lines, offset + index), line));
}

const exact = (left: string, right: string) => left === right;
const rstrip = (left: string, right: string) => left.trimEnd() === right.trimEnd();
const trim = (left: string, right: string) => left.trim() === right.trim();
const normalized = (left: string, right: string) =>
  normalize(left.trim()) === normalize(right.trim());
const normalize = (value: string) =>
  value
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/[‐‑‒–—―−]/g, "-")
    .replace(/[\u00A0\u2002-\u200A\u202F\u205F\u3000]/g, " ");

function stripHeredoc(input: string): string {
  return input.match(/^(?:cat\s+)?<<(['"]?)(\w+)\1\s*\n([\s\S]*?)\n\2\s*$/)?.[3] ?? input;
}
