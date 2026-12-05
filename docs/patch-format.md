# Patch format

`pk_apply_patch` accepts a stripped-down, file-oriented patch. It is not a
standard unified diff. File headers are explicit, and update hunks use a small
subset of unified-diff lines.

## Envelope

The patch must start and end with these markers:

```text
*** Begin Patch
...
*** End Patch
```

The first and last non-empty lines are checked. Leading and trailing whitespace
around the whole patch is removed before parsing. Each line's trailing `\r` is
removed, so CRLF patch text is accepted.

## Optional heredoc wrapper

A single heredoc wrapper is accepted:

```text
cat <<'PATCH'
*** Begin Patch
*** Add File: a.txt
+a
*** End Patch
PATCH
```

The opening form may be `cat <<EOF`, `cat <<'EOF'`, or `cat <<"EOF"`. The closing
tag must match.

## Optional environment marker

An environment marker may appear as the first line after `*** Begin Patch`:

```text
*** Begin Patch
*** Environment ID: machine-1
*** Add File: a.txt
+a
*** End Patch
```

The marker is skipped only when it is the first hunk line and has a non-empty
value after the colon.

## Hunk headers

Exactly these headers are valid:

```text
*** Add File: path
*** Delete File: path
*** Update File: path
```

The path is trimmed. An empty path is rejected later as an invalid target.

## Add File

Every body line must start with `+`. Each line becomes one file line with a
trailing newline.

```text
*** Add File: hello.txt
+Hello
+world
```

Result:

```text
Hello
world
```

An `Add File` hunk fails if the target already exists.

To add an empty line, use a line containing only `+`.

## Delete File

`Delete File` has no body. The next line must be another hunk header or
`*** End Patch`.

```text
*** Delete File: obsolete.txt
```

Deleting a missing file fails.

## Update File

`Update File` contains one or more update chunks. The first chunk may start
directly with content lines. Every additional chunk must start with a context
marker:

```text
@@
```

or:

```text
@@ optional change context
```

Within a chunk, each line must be one of:

| Prefix | Meaning                                |
| ------ | -------------------------------------- |
| space  | Context line, present before and after |
| `-`    | Removed line                           |
| `+`    | Added line                             |
| empty  | Blank context line                     |

An update hunk can therefore begin directly with `-old` and `+new` without an
`@@` marker.

Example:

```text
*** Update File: src/main.ts
@@ function greet() {
-  old
+  new
```

The optional text after `@@` is a change context. It is searched in the file,
and update matching starts after that line. A missing change context fails the
patch.

### Multiple chunks

A single update hunk may contain multiple `@@` chunks. All chunks in that
update are matched against the original file content. The search position
advances after each match, but earlier chunks do not change the text seen by
later chunks in the same update.

Separate `*** Update File:` hunks for the same path do see the result of earlier
hunks.

```text
*** Update File: src/main.ts
@@
-one
+two
@@
-three
+four
```

### End of file

`*** End of File` marks the preceding chunk as anchored to the end of the file:

```text
*** Update File: src/main.ts
@@
-last
+changed
*** End of File
```

The match must occur at `fileLineCount - oldLineCount`. It is not a search.

After the marker, blank lines are skipped. The next non-blank line must be
another `@@` chunk or a hunk boundary.

## Move

`*** Move to:` may follow an `*** Update File:` header:

```text
*** Update File: old/name.ts
*** Move to: new/name.ts
@@
 keep this context line
```

Rules:

- The move line must appear before the first update chunk.
- The destination must not already exist.
- Update chunks are optional. A pure rename is supported.
- If the destination is the same path, the file is updated in place.
- On case-insensitive filesystems, source and destination are compared
  case-insensitively.
- Permission is requested for both the source and the destination.

The result reports the destination as `modified`. The source is removed and is
not listed as a separate `deleted` result.

Pure rename:

```text
*** Update File: old/name.ts
*** Move to: new/name.ts
```

The result reports `M new/name.ts (+0 -0)`.

## Line matching

Update chunks are matched against existing file lines using four passes, in
order:

1. Exact match.
2. Trailing-whitespace-insensitive match.
3. Full trim match.
4. Trim plus Unicode punctuation normalization.

Normalization converts curly quotes to straight quotes, common dash variants to
`-`, and non-breaking or wide spaces to a regular space.

For each pass, the file is scanned from the current position. The first match
is used. The search is lazy across passes: all positions are checked with exact
matching before any position is checked with trailing-whitespace matching.

If no match exists, the patch fails. If the expected lines are only blank lines,
the error names the number of expected blank lines.

## Multiple hunks for the same file

Hunks are applied to an in-memory state keyed by the resolved path. Multiple
hunks for the same path are applied in patch order.

Supported sequences include:

- add then update the new file
- update then delete the file
- delete then add the same path, which acts as a replacement

Adding a file twice fails because the first add makes it exist.

## Pure insertion chunks

An update chunk with no context or removed lines contains only `+` lines. Its
lines are appended at the end of the file.

```text
*** Update File: a.txt
@@
+appended
```

This is an append, not an insertion at the current search position.

## UTF-8 BOM

- A UTF-8 BOM on an existing file is preserved.
- An added file preserves a BOM present at the start of its first content line.
- BOM bytes are not counted as content lines.

## Empty patch

A patch with no hunks is rejected:

```text
patch rejected: empty patch
```

## Invalid patch examples

Missing first marker:

```text
The first line of the patch must be '*** Begin Patch'
```

Missing last marker:

```text
The last line of the patch must be '*** End Patch'
```

Invalid add line:

```text
Invalid Add File line for 'a.txt': expected a line starting with '+', got 'bad'
```

Delete body:

```text
Unexpected line after Delete File 'a.txt': 'bad'. Delete hunks do not contain body lines
```

Empty update:

```text
Update file hunk for path 'a.txt' is empty
```

Unknown hunk header:

```text
Invalid hunk at line 2: 'bad' is not a valid hunk header. Valid hunk headers:
'*** Add File: {path}', '*** Delete File: {path}', '*** Update File: {path}'
```
