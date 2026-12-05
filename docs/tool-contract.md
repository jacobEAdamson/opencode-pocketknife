# Tool contract

This document defines the exact input and output contract for `pk_apply_patch`.

## Tool identity

```text
name: pk_apply_patch
```

The tool is registered by the `opencode-pocketknife` plugin. It is available
only when the active model matches the configured allow list.

## Input

The tool accepts two equivalent forms.

### Freeform text

When the model emits raw text, the entire text is the patch:

```text
*** Begin Patch
*** Add File: hello.txt
+Hello
*** End Patch
```

### Object form

When the model emits structured input:

```json
{
  "patchText": "*** Begin Patch\n*** Add File: hello.txt\n+Hello\n*** End Patch"
}
```

The declared input schema is:

```json
{
  "type": "object",
  "properties": {
    "patchText": {
      "type": "string",
      "description": "The full patch text describing add, update, and delete operations"
    }
  },
  "required": ["patchText"],
  "additionalProperties": false
}
```

The tool is also declared as `freeform: { "type": "text" }`.

`readPatchText` accepts a raw string or an object with a string `patchText`.
Missing, empty, or non-string input fails with:

```text
patchText is required
```

Whitespace-only patch text also fails with `patchText is required`.

## Result object

The tool returns:

```json
{
  "content": "Success. Updated the following files:\nA hello.txt (+1 -0)\n@@ -0,0 +1 @@\n+Hello",
  "metadata": {
    "files": [
      {
        "file": "hello.txt",
        "status": "added",
        "additions": 1,
        "deletions": 0,
        "patch": "Index: hello.txt\n===================================================================\n--- hello.txt\n+++ hello.txt\n@@ -0,0 +1 @@\n+Hello\n"
      }
    ]
  }
}
```

### `content`

A string. Format depends on `resultStyle`.

The tool declares no output schema, so the result has no `output` payload. The
model-facing result is `content`.

### `metadata.files`

An array of `FileResult` objects. The order follows the first-seen order of the
changed file states, except that a moved-away source is omitted and its
destination is listed.

| Field       | Type                                 | Meaning                                  |
| ----------- | ------------------------------------ | ---------------------------------------- |
| `file`      | string                               | Display path                             |
| `status`    | `"added" \| "deleted" \| "modified"` | File operation                           |
| `additions` | integer                              | Number of added lines                    |
| `deletions` | integer                              | Number of removed lines                  |
| `patch`     | string                               | Full unified diff including file headers |

Inside-root display paths use `/` separators and are relative to the session
directory. Outside paths are absolute and use the platform separator.

### `metadata.files[].patch`

The full diff is generated with three context lines. It includes:

```text
Index: path
===================================================================
--- path
+++ path
@@ ...
```

This field is not truncated.

## Rendered content

All styles start with:

```text
Success. Updated the following files:
```

Each changed file then contributes one entry.

### Summary

```text
Success. Updated the following files:
A src/new.ts
M src/main.ts
D old.txt
```

### Counts

```text
Success. Updated the following files:
A src/new.ts (+2 -0)
M src/main.ts (+1 -1)
D old.txt (+0 -1)
```

### Diff

```text
Success. Updated the following files:
A src/new.ts (+2 -0)
@@ -0,0 +1,2 @@
+export const x = 1;
+export const y = 2;
M src/main.ts (+1 -1)
@@ -1,3 +1,3 @@
 function greet() {
-  old
+  new
 }
D old.txt (+0 -1)
@@ -1,1 +0,0 @@
-old
```

The diff body starts at the first `@@` line. File headers such as `Index:`,
`---`, and `+++` are omitted from `content`.

### Diff truncation

`maxDiffLines` limits the number of diff body lines, including the `@@` header
line. `maxDiffChars` limits the number of characters after trailing whitespace
is removed.

If either limit cuts the body, this line is appended:

```text
... diff truncated ...
```

The character limit cuts only on a line boundary. If the limit is smaller than
the first body line, the body is empty and only the truncation marker remains.
The full diff remains available in `metadata.files[].patch`.

### No-op

If the patch produces no changes, no permission is requested and the result is:

```text
Success. Updated the following files:
```

`metadata.files` is `[]`.

### Move

For a move, the destination is reported as `modified`:

```text
Success. Updated the following files:
M b.txt (+1 -1)
@@ -1,1 +1,1 @@
-one
+two
```

The source is not listed separately.

A pure rename with no update chunks is also supported:

```text
*** Update File: a.txt
*** Move to: b.txt
```

It reports `M b.txt (+0 -0)`.

## Errors

Errors are thrown. OpenCode reports the tool call as failed. No extra error
object is returned.

Common messages:

| Condition                 | Message                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Empty input               | `patchText is required`                                                                                    |
| Tool disabled for model   | `pk_apply_patch is not enabled for this model`                                                             |
| Missing first marker      | `The first line of the patch must be '*** Begin Patch'`                                                    |
| Missing last marker       | `The last line of the patch must be '*** End Patch'`                                                       |
| No hunks                  | `patch rejected: empty patch`                                                                              |
| Add existing file         | `Failed to add <path>: file already exists`                                                                |
| Update missing file       | `Failed to update <path>: file does not exist`                                                             |
| Delete missing file       | `Failed to delete <path>: file does not exist`                                                             |
| Move onto existing target | `Failed to move <source>: target <target> exists`                                                          |
| Binary update             | `Failed to update <path>: binary file is not supported`                                                    |
| Binary delete             | `Failed to delete <path>: binary file is not supported`                                                    |
| Context line missing      | `Failed to find context '<context>' in <path>`                                                             |
| Removed lines missing     | `Failed to find expected lines in <path>:\n<lines>`                                                        |
| Outside root              | `patch path is outside the allowed root: <path>` or `patch path resolves outside the allowed root: <path>` |
| Symlink target            | `patch path is a symlink: <path>`                                                                          |
| Case collision            | `patch path case collision: '<a>' and '<b>' name the same file`                                            |

If a write fails after earlier files were completed, the error message is
appended with completed paths and the rollback result:

```text
<error>. Completed before failure: <paths>. Rolled back completed changes.
```

If rollback fails, the suffix is:

```text
. Rollback failed: <path>: <reason>
```

## Example: add, update, delete

Input:

```text
*** Begin Patch
*** Add File: src/new.ts
+export const x = 1;
+export const y = 2;
*** Update File: src/main.ts
@@ function greet() {
-  old
+  new
*** Delete File: old.txt
*** End Patch
```

Before:

```text
src/main.ts:
function greet() {
  old
}

old.txt:
old
```

Summary content:

```text
Success. Updated the following files:
A src/new.ts
M src/main.ts
D old.txt
```

Counts content:

```text
Success. Updated the following files:
A src/new.ts (+2 -0)
M src/main.ts (+1 -1)
D old.txt (+0 -1)
```

Diff content:

```text
Success. Updated the following files:
A src/new.ts (+2 -0)
@@ -0,0 +1,2 @@
+export const x = 1;
+export const y = 2;
M src/main.ts (+1 -1)
@@ -1,3 +1,3 @@
 function greet() {
-  old
+  new
 }
D old.txt (+0 -1)
@@ -1,1 +0,0 @@
-old
```

## Example: move

Input:

```text
*** Begin Patch
*** Update File: a.txt
*** Move to: b.txt
-one
+two
*** End Patch
```

Permission resources:

```json
["a.txt", "b.txt"]
```

Diff content:

```text
Success. Updated the following files:
M b.txt (+1 -1)
@@ -1,1 +1,1 @@
-one
+two
```
