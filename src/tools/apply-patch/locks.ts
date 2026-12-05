export interface LockInfo {
  readonly owner: number;
  readonly label?: string;
}

export interface LockHandle {
  readonly id: number;
  readonly keys: readonly string[];
  release(): void;
}

interface Waiter {
  readonly keys: readonly string[];
  readonly label?: string;
  readonly resolve: (handle: LockHandle) => void;
}

/**
 * In-process multi-key lock.
 *
 * Acquisition is atomic because the availability check and the grant happen in
 * one synchronous turn of the event loop. There is no await between them.
 *
 * Readers never take a mutex. `snapshot()` returns a copied map, so callers can
 * inspect lock state at any time without blocking an owner or a waiter.
 *
 * Waiters are granted in queue order, skipping requests whose keys are still
 * held. This keeps disjoint sets concurrent while a blocked multi-file request
 * waits.
 */
export class LockManager {
  readonly #locked = new Map<string, LockInfo>();
  readonly #queue: Waiter[] = [];
  #nextOwner = 1;

  acquire(paths: readonly string[], label?: string): Promise<LockHandle> {
    const keys = [...new Set(paths)].sort();
    if (this.#free(keys)) return Promise.resolve(this.#grant(keys, label));

    return new Promise<LockHandle>((resolve) => {
      this.#queue.push({ keys, ...(label === undefined ? {} : { label }), resolve });
    });
  }

  async run<T>(paths: readonly string[], fn: () => Promise<T>, label?: string): Promise<T> {
    const handle = await this.acquire(paths, label);
    try {
      return await fn();
    } finally {
      handle.release();
    }
  }

  snapshot(paths?: readonly string[]): ReadonlyMap<string, LockInfo> {
    if (paths === undefined) return new Map(this.#locked);
    const result = new Map<string, LockInfo>();
    for (const key of paths) {
      const info = this.#locked.get(key);
      if (info) result.set(key, info);
    }
    return result;
  }

  locked(path: string): boolean {
    return this.#locked.has(path);
  }

  get pending(): number {
    return this.#queue.length;
  }

  #free(keys: readonly string[]): boolean {
    return keys.every((key) => !this.#locked.has(key));
  }

  #grant(keys: readonly string[], label?: string): LockHandle {
    const id = this.#nextOwner++;
    const info: LockInfo = { owner: id, ...(label === undefined ? {} : { label }) };
    for (const key of keys) this.#locked.set(key, info);

    let released = false;
    return {
      id,
      keys,
      release: () => {
        if (released) return;
        released = true;
        for (const key of keys) {
          if (this.#locked.get(key)?.owner === id) this.#locked.delete(key);
        }
        this.#drain();
      },
    };
  }

  #drain(): void {
    let index = 0;
    while (index < this.#queue.length) {
      const waiter = this.#queue[index];
      if (!waiter || !this.#free(waiter.keys)) {
        index++;
        continue;
      }
      this.#queue.splice(index, 1);
      waiter.resolve(this.#grant(waiter.keys, waiter.label));
    }
  }
}
