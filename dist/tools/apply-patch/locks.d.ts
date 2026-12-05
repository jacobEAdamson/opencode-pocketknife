export interface LockInfo {
    readonly owner: number;
    readonly label?: string;
}
export interface LockHandle {
    readonly id: number;
    readonly keys: readonly string[];
    release(): void;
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
export declare class LockManager {
    #private;
    acquire(paths: readonly string[], label?: string): Promise<LockHandle>;
    run<T>(paths: readonly string[], fn: () => Promise<T>, label?: string): Promise<T>;
    snapshot(paths?: readonly string[]): ReadonlyMap<string, LockInfo>;
    locked(path: string): boolean;
    get pending(): number;
}
//# sourceMappingURL=locks.d.ts.map