import { describe, expect, it } from "vitest";
import { lockState } from "../src/index.js";
import { applyLocks } from "../src/tools/apply-patch/apply.js";
import { LockManager } from "../src/tools/apply-patch/locks.js";

describe("LockManager", () => {
  it("acquires a set atomically and exposes a read-only snapshot", async () => {
    const locks = new LockManager();
    const first = await locks.acquire(["a", "b"], "first");
    const secondPromise = locks.acquire(["b", "c"], "second");

    await Promise.resolve();
    expect(locks.snapshot()).toEqual(
      new Map([
        ["a", { owner: first.id, label: "first" }],
        ["b", { owner: first.id, label: "first" }],
      ]),
    );
    expect(locks.locked("c")).toBe(false);
    expect(locks.pending).toBe(1);

    first.release();
    const second = await secondPromise;
    expect([...locks.snapshot().keys()]).toEqual(["b", "c"]);

    second.release();
    expect(locks.snapshot().size).toBe(0);
  });

  it("allows disjoint sets to hold locks at the same time", async () => {
    const locks = new LockManager();
    const a = await locks.acquire(["a"]);
    const b = await locks.acquire(["b"]);

    expect([...locks.snapshot().keys()]).toEqual(["a", "b"]);
    a.release();
    b.release();
  });

  it("does not expose a partial acquisition while a waiter is blocked", async () => {
    const locks = new LockManager();
    const first = await locks.acquire(["b"]);
    const secondPromise = locks.acquire(["b", "c"]);

    await Promise.resolve();
    expect(locks.locked("b")).toBe(true);
    expect(locks.locked("c")).toBe(false);

    first.release();
    const second = await secondPromise;
    expect([...locks.snapshot().keys()]).toEqual(["b", "c"]);
    second.release();
  });

  it("lets a disjoint waiter pass a blocked multi-file waiter", async () => {
    const locks = new LockManager();
    const first = await locks.acquire(["a"]);
    const blocked = locks.acquire(["a", "b"]);
    const disjoint = locks.acquire(["c"]);

    await Promise.resolve();
    const disjointHandle = await disjoint;
    expect(locks.locked("c")).toBe(true);
    expect(locks.pending).toBe(1);

    disjointHandle.release();
    first.release();
    const blockedHandle = await blocked;
    expect([...locks.snapshot().keys()]).toEqual(["a", "b"]);
    blockedHandle.release();
  });

  it("returns snapshots that callers cannot mutate", async () => {
    const locks = new LockManager();
    const handle = await locks.acquire(["a"]);
    const snapshot = locks.snapshot();

    if (snapshot instanceof Map) snapshot.clear();
    expect(locks.locked("a")).toBe(true);
    handle.release();
  });

  it("deduplicates and sorts keys", async () => {
    const locks = new LockManager();
    const handle = await locks.acquire(["b", "a", "b"]);
    expect(handle.keys).toEqual(["a", "b"]);
    handle.release();
  });

  it("releases keys when run rejects", async () => {
    const locks = new LockManager();

    await expect(
      locks.run(["a"], async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(locks.locked("a")).toBe(false);
  });

  it("exposes read-only lock state through the package facade", async () => {
    const key = "/virtual/lock-state-test";
    const handle = await applyLocks.acquire([key]);

    expect(lockState.locked(key)).toBe(true);
    expect(lockState.snapshot().has(key)).toBe(true);
    expect(lockState.pending).toBe(0);

    handle.release();
    expect(lockState.locked(key)).toBe(false);
  });
});
