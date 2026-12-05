import {
  chmod,
  mkdir,
  readFile,
  realpath,
  rename,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { TextDecoder } from "node:util";
import { createTwoFilesPatch, structuredPatch } from "diff";
import { LockManager } from "./locks.js";
import { deriveUpdate, joinBom, parsePatch, splitBom } from "./patch.js";
import { displayPath, isCaseInsensitive, resolveTargetPath } from "./paths.js";
import type { ApplyPatchInput, ApplyPatchResult, FileResult, FileStatus, Hunk } from "./types.js";

interface State {
  readonly absolute: string;
  display: string;
  original: string;
  content: string | null;
  bom: boolean;
  binary: boolean;
  mode?: number;
  status: FileStatus;
  moveTo?: string;
  movedFrom?: string;
  movedAway?: boolean;
}

interface Snapshot {
  readonly absolute: string;
  readonly display: string;
  readonly existed: boolean;
  readonly text?: string;
  readonly bom?: boolean;
  readonly mode?: number;
}

interface PlannedHunk {
  readonly hunk: Hunk;
  readonly absolute: string;
  readonly moveAbsolute?: string;
}

interface ApplyPlan {
  readonly root: string;
  readonly caseInsensitive: boolean;
  readonly hunks: readonly PlannedHunk[];
  readonly lockKeys: readonly string[];
}

type ReadText =
  | { readonly binary: true }
  | { readonly binary: false; readonly text: string; readonly bom: boolean };

const isMissing = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  (error as { code?: string }).code === "ENOENT";

async function readText(absolute: string): Promise<ReadText | null> {
  let bytes: Buffer;
  try {
    bytes = await readFile(absolute);
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }

  if (bytes.includes(0)) return { binary: true };

  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    const parsed = splitBom(text);
    return { binary: false, text: parsed.text, bom: parsed.bom };
  } catch {
    return { binary: true };
  }
}

async function snapshotPath(absolute: string, display: string): Promise<Snapshot> {
  const read = await readText(absolute);
  if (!read) return { absolute, display, existed: false };
  if (read.binary) throw new Error(`Failed to snapshot ${display}: binary file is not supported`);

  const info = await stat(absolute);
  return {
    absolute,
    display,
    existed: true,
    text: read.text,
    bom: read.bom,
    mode: info.mode & 0o7777,
  };
}

async function rollback(snapshots: readonly Snapshot[]): Promise<string[]> {
  const errors: string[] = [];
  for (const snapshot of [...snapshots].reverse()) {
    try {
      if (!snapshot.existed) {
        await unlink(snapshot.absolute).catch((error) => {
          if (!isMissing(error)) throw error;
        });
        continue;
      }

      await mkdir(path.dirname(snapshot.absolute), { recursive: true });
      await writeFile(snapshot.absolute, joinBom(snapshot.text ?? "", snapshot.bom === true));
      if (snapshot.mode !== undefined) {
        await chmod(snapshot.absolute, snapshot.mode).catch(() => {});
      }
    } catch (error) {
      errors.push(`${snapshot.display}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return errors;
}

function makeFileResult(
  file: string,
  before: string,
  after: string,
  status: FileStatus,
): FileResult {
  const patch = structuredPatch(file, file, before, after, "", "", { context: 3 });
  let additions = 0;
  let deletions = 0;
  for (const hunk of patch.hunks) {
    for (const line of hunk.lines) {
      if (line.startsWith("+")) additions++;
      if (line.startsWith("-")) deletions++;
    }
  }
  return {
    file,
    status,
    additions,
    deletions,
    patch: createTwoFilesPatch(file, file, before, after, "", "", { context: 3 }),
  };
}

export const applyLocks = new LockManager();

async function lockKeyFor(absolute: string, pathKey: (value: string) => string): Promise<string> {
  try {
    return pathKey(await realpath(absolute));
  } catch {
    const parent = path.dirname(absolute);
    try {
      return pathKey(path.join(await realpath(parent), path.basename(absolute)));
    } catch {
      return pathKey(absolute);
    }
  }
}

async function resolvePlan(input: ApplyPatchInput): Promise<ApplyPlan> {
  const root = await realpath(input.root);
  const caseInsensitive = await isCaseInsensitive(root);
  const pathKey = (value: string): string => (caseInsensitive ? value.toLowerCase() : value);
  const resolved = new Map<string, string>();
  const lockKeys = new Set<string>();
  const hunks: PlannedHunk[] = [];

  const resolve = async (requested: string): Promise<string> => {
    const absolute = await resolveTargetPath(root, requested, input.allowOutsideRoot);
    const key = pathKey(absolute);
    const previous = resolved.get(key);
    if (previous !== undefined && previous !== absolute) {
      throw new Error(
        `patch path case collision: '${previous}' and '${absolute}' name the same file`,
      );
    }
    resolved.set(key, absolute);
    return absolute;
  };

  for (const hunk of parsePatch(input.patchText)) {
    const absolute = await resolve(hunk.path);
    lockKeys.add(await lockKeyFor(absolute, pathKey));
    if (hunk.type === "update" && hunk.movePath !== undefined) {
      const moveAbsolute = await resolve(hunk.movePath);
      lockKeys.add(await lockKeyFor(moveAbsolute, pathKey));
      hunks.push({ hunk, absolute, moveAbsolute });
      continue;
    }
    hunks.push({ hunk, absolute });
  }

  return { root, caseInsensitive, hunks, lockKeys: [...lockKeys].sort() };
}

export async function applyPatch(input: ApplyPatchInput): Promise<ApplyPatchResult> {
  const plan = await resolvePlan(input);
  return applyLocks.run(
    plan.lockKeys,
    () => applyPlan(input, plan),
    `apply:${plan.lockKeys.length}`,
  );
}

async function applyPlan(input: ApplyPatchInput, plan: ApplyPlan): Promise<ApplyPatchResult> {
  const { root, caseInsensitive } = plan;
  const pathKey = (value: string): string => (caseInsensitive ? value.toLowerCase() : value);
  const states = new Map<string, State>();

  const stateFor = async (absolute: string): Promise<State> => {
    const existing = states.get(absolute);
    if (existing) return existing;
    const read = await readText(absolute);
    const text = read && !read.binary ? read : null;
    const info = read ? await stat(absolute) : undefined;
    const state: State = {
      absolute,
      display: displayPath(root, absolute),
      original: text?.text ?? "",
      content: text?.text ?? null,
      bom: text?.bom ?? false,
      binary: read?.binary === true,
      ...(info ? { mode: info.mode & 0o7777 } : {}),
      status: read ? "modified" : "added",
    };
    states.set(absolute, state);
    return state;
  };

  for (const { hunk, absolute, moveAbsolute } of plan.hunks) {
    const state = await stateFor(absolute);

    if (hunk.type === "add") {
      if (state.content !== null || state.binary) {
        throw new Error(`Failed to add ${state.display}: file already exists`);
      }
      const added = splitBom(hunk.contents);
      state.original = "";
      state.content = added.text;
      state.bom = added.bom;
      state.status = "added";
      continue;
    }

    if (state.binary) {
      throw new Error(`Failed to ${hunk.type} ${state.display}: binary file is not supported`);
    }

    if (hunk.type === "delete") {
      if (state.content === null) {
        throw new Error(`Failed to delete ${state.display}: file does not exist`);
      }
      state.content = null;
      state.status = "deleted";
      continue;
    }

    if (state.content === null) {
      throw new Error(`Failed to update ${state.display}: file does not exist`);
    }
    const derived = deriveUpdate(state.display, hunk.chunks, joinBom(state.content, state.bom));

    if (!hunk.movePath) {
      state.content = derived.content;
      state.bom = derived.bom;
      if (state.status !== "added") state.status = "modified";
      continue;
    }

    if (moveAbsolute === undefined) {
      throw new Error(`Failed to move ${state.display}: destination was not resolved`);
    }
    if (pathKey(moveAbsolute) === pathKey(state.absolute)) {
      state.content = derived.content;
      state.bom = derived.bom;
      if (state.status !== "added") state.status = "modified";
      state.moveTo = moveAbsolute;
      state.display = displayPath(root, moveAbsolute);
      continue;
    }

    const target = await stateFor(moveAbsolute);
    if (target.content !== null || target.binary) {
      throw new Error(`Failed to move ${state.display}: target ${target.display} exists`);
    }
    state.content = null;
    state.movedAway = true;
    target.original = state.original;
    target.content = derived.content;
    target.bom = derived.bom;
    if (state.mode !== undefined) target.mode = state.mode;
    target.status = "modified";
    target.movedFrom = state.absolute;
  }

  const changed = [...states.values()].filter(
    (state) =>
      !state.movedAway &&
      (state.original !== (state.content ?? "") || state.moveTo || state.movedFrom),
  );
  if (changed.length === 0) return { files: [] };

  const resources = [
    ...new Set([
      ...changed.flatMap((state) => [
        state.display,
        ...(state.moveTo ? [displayPath(root, state.moveTo)] : []),
      ]),
      ...[...states.values()].filter((state) => state.movedAway).map((state) => state.display),
    ]),
  ].sort();
  await input.assertPermission(resources);

  const snapshots = new Map<string, Snapshot>();
  const remember = async (absolute: string, display: string): Promise<void> => {
    if (snapshots.has(absolute)) return;
    snapshots.set(absolute, await snapshotPath(absolute, display));
  };
  for (const state of changed) {
    await remember(state.absolute, state.display);
    if (state.moveTo) await remember(state.moveTo, displayPath(root, state.moveTo));
  }
  for (const state of states.values()) {
    if (state.movedAway) await remember(state.absolute, state.display);
  }

  const completed: string[] = [];
  try {
    for (const state of changed) {
      await input.beforeWrite?.(state.display);

      if (state.content === null) {
        await unlink(state.absolute);
        completed.push(state.display);
        continue;
      }

      const bytes = joinBom(state.content, state.bom);
      if (state.moveTo) {
        await mkdir(path.dirname(state.absolute), { recursive: true });
        await writeFile(state.absolute, bytes);
        if (state.mode !== undefined) {
          await chmod(state.absolute, state.mode).catch(() => {});
        }
        await rename(state.absolute, state.moveTo);
        completed.push(displayPath(root, state.moveTo));
      } else {
        await mkdir(path.dirname(state.absolute), { recursive: true });
        await writeFile(state.absolute, bytes);
        if (state.mode !== undefined) {
          await chmod(state.absolute, state.mode).catch(() => {});
        }
        completed.push(state.display);
      }
    }
    for (const state of states.values()) {
      if (!state.movedAway) continue;
      await input.beforeWrite?.(state.display);
      await unlink(state.absolute);
      completed.push(state.display);
    }
  } catch (error) {
    const rollbackErrors = await rollback([...snapshots.values()]);
    const message = error instanceof Error ? error.message : String(error);
    const suffix = completed.length ? `. Completed before failure: ${completed.join(", ")}` : "";
    const recovery = rollbackErrors.length
      ? `. Rollback failed: ${rollbackErrors.join("; ")}`
      : ". Rolled back completed changes.";
    throw new Error(`${message}${suffix}${recovery}`, { cause: error });
  }

  return {
    files: changed
      .filter((state) => !state.movedAway)
      .map((state) =>
        makeFileResult(
          state.display,
          state.status === "added" ? "" : state.original,
          state.status === "deleted" ? "" : (state.content ?? ""),
          state.status,
        ),
      ),
  };
}
