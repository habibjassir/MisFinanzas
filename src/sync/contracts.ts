/**
 * Shared contracts for offline-first record versioning and conflict resolution.
 *
 * Sync merges follow deterministic Last-Write-Wins (LWW) semantics with
 * tombstone precedence and canonical JSON tie-breaking so peers converge to
 * the exact same state regardless of merge order.
 */

export interface VersionedEntity<T> {
  readonly id: string;
  /** Parseable ISO-8601 timestamp string representing the last mutation time. */
  readonly updatedAt: string;
  /** Parseable ISO-8601 timestamp when soft-deleted, or `null`/omitted if active. */
  readonly deletedAt?: string | null;
  readonly payload: T;
}

export type ConflictSource = 'local' | 'remote' | 'equal';

export interface ConflictResolution<T> {
  readonly winner: VersionedEntity<T>;
  readonly source: ConflictSource;
}

export interface CollectionMergeResult<T> {
  readonly merged: readonly VersionedEntity<T>[];
  readonly toPush: readonly VersionedEntity<T>[];
  readonly toPull: readonly VersionedEntity<T>[];
  readonly conflictsResolved: number;
}

/**
 * Contract for `mergeVersionedRecord<T>(local, remote)`:
 * - Throws if `local.id !== remote.id`.
 * - Throws if `local.updatedAt`, `remote.updatedAt`, or any non-null `deletedAt`
 *   is empty or not a valid parseable ISO timestamp.
 * - Compares `Date.parse(updatedAt)`: strictly later timestamp wins.
 * - On equal timestamps: a tombstone (`deletedAt != null`) beats an active record.
 * - On equal timestamps and equal tombstone state: compares canonical JSON
 *   serialization (recursively sorted object keys, `deletedAt ?? null`,
 *   normalized ISO timestamps) in codepoint order.
 *   - Identical canonical forms return `{ winner: local, source: 'equal' }`.
 *   - Distinct canonical forms select the lexicographically greater record so
 *     commutativity (`merge(a, b).winner` deep-equals `merge(b, a).winner`) and
 *     idempotency (`merge(a, a)` has `source: 'equal'`) strictly hold.
 */

/**
 * Contract for `mergeEntityCollections<T>(local, remote)`:
 * - Unions entities by `id` without mutating input arrays.
 * - If duplicate IDs appear within a single side, folds them with `mergeVersionedRecord`.
 * - IDs present only in `local` go to `merged` and `toPush`.
 * - IDs present only in `remote` go to `merged` and `toPull`.
 * - IDs present on both sides are resolved via `mergeVersionedRecord`:
 *   - `winner` is always preserved in `merged` (including tombstones).
 *   - `source === 'local'` adds `winner` to `toPush` and increments `conflictsResolved`.
 *   - `source === 'remote'` adds `winner` to `toPull` and increments `conflictsResolved`.
 *   - `source === 'equal'` omits from `toPush`/`toPull` and does not increment `conflictsResolved`.
 * - `merged`, `toPush`, and `toPull` are sorted ascending by `id` (codepoint order).
 */
