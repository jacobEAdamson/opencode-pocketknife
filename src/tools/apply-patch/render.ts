import type { FileResult, FileStatus } from "./types.js";

const letter = (status: FileStatus): string =>
  status === "added" ? "A" : status === "deleted" ? "D" : "M";

export function renderResult(
  files: readonly FileResult[],
  style: "summary" | "counts" | "diff",
  maxDiffLines: number,
  maxDiffChars: number,
): string {
  const entries = files.map((file) => {
    const label = `${letter(file.status)} ${file.file}${
      style === "summary" ? "" : ` (+${file.additions} -${file.deletions})`
    }`;
    if (style !== "diff") return label;
    const body = clipDiff(file.patch, maxDiffLines, maxDiffChars);
    return body ? `${label}\n${body}` : label;
  });
  return ["Success. Updated the following files:", ...entries].join("\n");
}

export function clipDiff(patch: string, maxLines: number, maxChars: number): string {
  const lines = patch.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith("@@"));
  const body = start === -1 ? lines : lines.slice(start);
  if (start === -1) return "";
  const limited = body.slice(0, maxLines);
  const text = limited.join("\n").trimEnd();
  let clipped = text;
  let truncated = limited.length < body.length;

  if (text.length > maxChars) {
    truncated = true;
    const cut = text.slice(0, maxChars);
    const lastNewline = cut.lastIndexOf("\n");
    clipped = (lastNewline === -1 ? "" : cut.slice(0, lastNewline)).trimEnd();
  }

  if (!truncated) return clipped;
  return clipped ? `${clipped}\n... diff truncated ...` : "... diff truncated ...";
}
