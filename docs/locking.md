# Locking

`pk_apply_patch` locks the entire set of paths a patch can touch before it reads,
validates, or writes those files. The lock is granular: disjoint path sets can
run at the same time.

## Goals

- Acquire a multi-file set atomically.
- Never expose a partial acquisition.
- Allow disjoint sets to proceed concurrently.
- Allow lock state to be read at any time without taking a global mutex.
- Release all keys on success, error, or cancellation.

## In-process design

The plugin runs in one Node.js event loop. JavaScript code in that loop runs to
completion between `await` points.

`LockManager` uses that property:

1. Deduplicate and sort the requested keys.
2. Check every key with a synchronous `Map` lookup.
3. If all keys are free, write every key to the owner map in the same synchronous
   turn.
4. If any key is busy, enqueue the whole request.

There is no `await` between the check and the grant. No other task can observe a
half-acquired set.

```ts
const keys = [...new Set(paths)].sort();

if (this.#free(keys)) {
  return Promise.resolve(this.#grant(keys, label));
}

return new Promise((resolve) => {
  this.#queue.push({ keys, resolve });
});
```

The wait queue stores complete sets, not individual keys. A waiter holds nothing
until every key in its set is free.

## Reads without a global mutex

The internal map is never exposed directly.

`snapshot()` copies the current map:

```ts
const snapshot = locks.snapshot();
```

The returned map is independent. A reader can inspect it without blocking
owners or waiters. Mutating the snapshot cannot change the lock manager.

`locked(key)` is an O(1) read against the internal map. `pending` reports the
number of queued sets.

No read path takes a mutex. Only acquisition and release mutate lock state.

The package exposes a read-only facade:

```ts
import { lockState } from "opencode-pocketknife";

lockState.snapshot();
lockState.locked(key);
lockState.pending;
```

Keys are canonical lock keys, not display paths.

## Release

Release is idempotent. It removes only keys still owned by that handle, then
drains the queue.

## Waiters

`#drain()` scans queued sets in order and grants every set whose keys are all
free:

- a blocked multi-file set does not block a later disjoint set
- a grant is still all-or-nothing
- a waiter that has not been granted holds no keys

This favors throughput over strict FIFO. A large set can be bypassed by smaller
disjoint sets. There is no aging policy yet.

## Path keys

The lock set covers every hunk path and every move destination.

Keys are canonicalized with `realpath` when the target exists. Missing targets
use the canonical parent plus the basename. Then keys are normalized with the
filesystem case behavior:

- case-sensitive filesystem: path unchanged
- case-insensitive filesystem: path lowercased

This makes `A.txt` and `a.txt` use the same key on a case-insensitive root. It
also makes two symlinked paths to the same existing file share one key when the
final target is not itself a symlink.

## Apply flow

1. Parse the patch.
2. Resolve the root and every path.
3. Build the set of hunk paths and move destinations.
4. Acquire the whole set atomically.
5. Read, validate, and apply inside the lock.
6. Release in `finally`.

Path resolution happens before locking because the lock set must be known. It
does not read file content.

## Deadlock avoidance

- Keys are deduplicated.
- Keys are sorted for deterministic identity.
- A request either gets every key or waits with none.
- No code acquires a second overlapping set while holding a first.

## Scope

This lock is process-wide only.

Another process editing the same files can still race. If cross-process locking
is needed, use one of these:

### SQLite transaction

Use a `locks` table with a unique `path` column and a short
`BEGIN IMMEDIATE` transaction:

```sql
INSERT INTO locks(path, owner, expires_at) VALUES (?, ?, ?);
```

Insert every path in one transaction. A conflict rolls back the whole set.
SQLite WAL lets readers query lock state without taking the writer lock. This
is the cleanest cross-process version of the same atomic-set idea.

### Coordinator process

Run one process that owns a `LockManager`. Clients send the full set over IPC.
Readers query the coordinator. The coordinator grants sets atomically just like
the in-process version.

### Filesystem leases

Acquire a short global acquisition lock, create one lease file per path, then
release the acquisition lock. Readers inspect lease files. This adds file
system failure modes and stale-lease recovery.

## Worker threads

A JavaScript `Map` is not shared across worker threads. If the plugin ever moves
patch execution into workers, the lock manager must move to a coordinator worker
or use shared memory with `Atomics`. The current implementation assumes one
event loop.
