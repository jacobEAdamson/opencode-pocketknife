# Execution behavior

This document defines what happens between tool input and filesystem changes.

## Pipeline

1. Read `patchText` from freeform or object input.
2. Reject empty or whitespace-only input.
3. Parse the patch into add, delete, update, and move hunks.
4. Resolve the session root with `realpath`.
5. Resolve every target path and build the lock set.
6. Acquire the whole lock set atomically.
7. Read every existing target and reject binary files.
8. Validate every hunk against the in-memory file state.
9. If nothing changes, return an empty result without permission or writes.
10. Request permission once for every changed resource.
11. Snapshot every touched path.
12. Apply writes sequentially.
13. On failure, restore the snapshots.
14. Build full diffs and render the configured result style.
15. Release the lock set.

No file is written until all hunks have been parsed, resolved, and validated.
This makes path and patch errors happen before permission and before writes.

## Session root

The root is `session.location.directory` from OpenCode, resolved with
`realpath`.

Relative paths are resolved against this root. Absolute paths are allowed only
when they remain inside the root, unless `allowOutsideRoot` is true.

## Path rules

The resolver:

- rejects empty or whitespace-only paths
- resolves `..` segments
- rejects paths outside the root when `allowOutsideRoot` is false
- resolves the nearest existing ancestor with `realpath`
- rejects the path if that ancestor resolves outside the root
- rejects a final target that is a symbolic link
- leaves outside paths as absolute paths in display output

`allowOutsideRoot: true` disables the root checks. It does not disable the final
symlink rejection.

Case-only collisions are rejected when the root filesystem is case-insensitive.
The resolver probes the root's actual filesystem behavior instead of assuming a
platform. Filesystems that distinguish case keep separate files.

## Permission

Permission is requested once, after validation and before writes.

Resources are the sorted, unique display paths of:

- every changed file
- every move destination
- every moved-away source

The permission action is `edit`. The same resource list is used for `resources`
and `save`.

Example for a move:

```json
{
  "action": "edit",
  "resources": ["a.txt", "b.txt"],
  "save": ["a.txt", "b.txt"]
}
```

If permission is denied, no writes occur.

## Writes

Writes are sequential in changed-state order.

For each changed file:

- parent directories are created recursively
- added or modified files are written as UTF-8
- deleted files are unlinked
- moved files are written to the source path, then renamed to the destination

Moved-away sources are unlinked after destination writes complete.

## Partial failure

Writes are transactional on a best-effort basis. Before writing, the tool
snapshots every touched path, including whether it existed, its text, BOM, and
file mode.

If a write fails, the tool:

- removes files that did not exist before the call
- restores modified and deleted files
- restores moved sources and removes move destinations

The thrown error lists completed paths:

```text
<original error>. Completed before failure: a.txt, b.txt. Rolled back completed changes.
```

If rollback itself fails, the message ends with:

```text
. Rollback failed: <path>: <reason>
```

Snapshots are in memory. There is no on-disk backup file.

## Concurrency

Each `applyPatch` call acquires a lock for the complete set of files it can
touch. The set includes every hunk path and every move destination.

Acquisition is atomic:

- a call either gets the whole set or waits with no keys held
- no partial set is visible to readers
- disjoint sets can run at the same time

Lock state is readable through a copied snapshot without taking a global mutex.
See [locking.md](locking.md).

The lock is in-process only. Another process editing the same file can still
race the tool.

## Encoding and line endings

- Files are read and written as UTF-8.
- A UTF-8 BOM on an existing file is preserved.
- Added files preserve a BOM at the start of their content.
- Patch input accepts LF or CRLF.
- Existing files use their detected EOL for the entire updated file.
- EOL detection counts CRLF and bare LF endings and uses the majority style.
- A file with only LF stays LF.
- A file with only CRLF stays CRLF.
- A file with mixed endings is normalized to its majority style when updated.
- A file with no line ending, or a tie, defaults to LF.
- Added files always use LF.
- Moved files keep the source file's detected EOL.
- Binary files are detected before writes.
- A file with NUL bytes or invalid UTF-8 is rejected for update and delete.
- Adding over an existing binary file reports `file already exists`.
- New files are UTF-8 text. The tool cannot create binary files.

## Diff generation

Full diffs use three context lines and the `diff` package's
`createTwoFilesPatch`.

Line counts are calculated from the unified diff hunks:

- every line starting with `+` counts as an addition
- every line starting with `-` counts as a deletion
- `---` and `+++` file headers are excluded from the count

## Result order

Results follow the first-seen order of changed file states. A moved-away source
is omitted, so only its destination appears.

Permission resources are sorted separately and may be in a different order.

## Scope

The tool edits existing text files and creates new text files. It does not:

- create binary files
- handle symlink writes
- run hooks, formatters, or tests
- express file mode changes in the patch format
- update a VCS index

Existing file modes are preserved on update. A move keeps the source file's
mode. New files use the process default mode. VCS index updates are
intentionally out of scope; the tool only changes the working tree.
