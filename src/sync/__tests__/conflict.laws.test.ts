import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { VersionedEntity } from '../contracts.js';
import { mergeEntityCollections, mergeVersionedRecord } from '../conflict.js';

interface TestPayload {
  readonly label: string;
  readonly amount: number;
  readonly meta?: Readonly<Record<string, number>>;
}

function makeRecord<T>(
  id: string,
  updatedAt: string,
  payload: T,
  deletedAt?: string | null,
): VersionedEntity<T> {
  if (deletedAt === undefined) {
    return { id, updatedAt, payload };
  }
  return { id, updatedAt, deletedAt, payload };
}

const isoTimestampArb = fc
  .integer({ min: Date.parse('2024-01-01T00:00:00.000Z'), max: Date.parse('2027-12-31T23:59:59.000Z') })
  .map((ms) => new Date(ms).toISOString());

const payloadArb: fc.Arbitrary<TestPayload> = fc.record({
  label: fc.string({ maxLength: 20 }),
  amount: fc.integer({ min: -100_000, max: 100_000 }),
  meta: fc.record({
    alpha: fc.integer({ min: 0, max: 100 }),
    beta: fc.integer({ min: 0, max: 100 }),
  }),
});

const versionedEntityArb = (id: string): fc.Arbitrary<VersionedEntity<TestPayload>> =>
  fc
    .tuple(isoTimestampArb, payloadArb, fc.option(isoTimestampArb, { nil: null }))
    .map(([updatedAt, payload, deletedAt]) => makeRecord(id, updatedAt, payload, deletedAt));

describe('sync conflict resolution laws', () => {
  it('LAW-01: mergeVersionedRecord rejects mismatched IDs and invalid timestamps', () => {
    const base = makeRecord('tx-1', '2026-12-01T10:00:00.000Z', { label: 'a', amount: 100 });
    const otherId = makeRecord('tx-2', '2026-12-01T11:00:00.000Z', { label: 'b', amount: 200 });

    expect(() => mergeVersionedRecord(base, otherId)).toThrow();
    expect(() =>
      mergeVersionedRecord(
        makeRecord('tx-1', '', { label: 'a', amount: 100 }),
        base,
      ),
    ).toThrow();
    expect(() =>
      mergeVersionedRecord(
        base,
        makeRecord('tx-1', 'not-a-timestamp', { label: 'b', amount: 200 }),
      ),
    ).toThrow();
    expect(() =>
      mergeVersionedRecord(
        base,
        makeRecord('tx-1', '2026-13-45T99:00:00Z', { label: 'b', amount: 200 }),
      ),
    ).toThrow();
    expect(() =>
      mergeVersionedRecord(
        makeRecord('tx-1', '2026-12-01T10:00:00.000Z', { label: 'a', amount: 100 }, 'invalid-date'),
        base,
      ),
    ).toThrow();
    expect(() =>
      mergeVersionedRecord(
        base,
        makeRecord('tx-1', '2026-12-01T10:00:00.000Z', { label: 'b', amount: 200 }, ''),
      ),
    ).toThrow();
  });

  it('LAW-02: mergeVersionedRecord applies Last-Write-Wins across ISO offsets', () => {
    const earlierUtc = makeRecord('tx-1', '2026-12-01T10:00:00Z', { label: 'early', amount: 10 });
    const laterOffset = makeRecord('tx-1', '2026-12-01T06:00:00-05:00', { label: 'late', amount: 20 });

    const r1 = mergeVersionedRecord(earlierUtc, laterOffset);
    expect(r1.source).toBe('remote');
    expect(r1.winner).toEqual(laterOffset);

    const r2 = mergeVersionedRecord(laterOffset, earlierUtc);
    expect(r2.source).toBe('local');
    expect(r2.winner).toEqual(laterOffset);
  });

  it('LAW-02: equal timestamps give tombstone precedence over active records', () => {
    const active = makeRecord('tx-1', '2026-12-01T10:00:00.000Z', { label: 'active', amount: 50 });
    const activeNull = makeRecord(
      'tx-1',
      '2026-12-01T10:00:00.000Z',
      { label: 'active', amount: 50 },
      null,
    );
    const deleted = makeRecord(
      'tx-1',
      '2026-12-01T10:00:00.000Z',
      { label: 'deleted', amount: 50 },
      '2026-12-01T10:00:00.000Z',
    );

    expect(mergeVersionedRecord(active, deleted)).toEqual({ winner: deleted, source: 'remote' });
    expect(mergeVersionedRecord(deleted, active)).toEqual({ winner: deleted, source: 'local' });
    expect(mergeVersionedRecord(activeNull, deleted)).toEqual({ winner: deleted, source: 'remote' });
    expect(mergeVersionedRecord(deleted, activeNull)).toEqual({ winner: deleted, source: 'local' });
  });

  it('LAW-03: equal records with reordered object keys or null vs omitted deletedAt resolve as equal', () => {
    const a = makeRecord('tx-1', '2026-12-01T10:00:00Z', {
      first: 1,
      second: 2,
      nested: { x: 'hello', y: 'world' },
    });
    const b = makeRecord(
      'tx-1',
      '2026-12-01T10:00:00.000Z',
      {
        second: 2,
        nested: { y: 'world', x: 'hello' },
        first: 1,
      },
      null,
    );

    const res = mergeVersionedRecord(a, b);
    expect(res.source).toBe('equal');
    expect(res.winner).toEqual(a);
  });

  it('LAW-03: mergeVersionedRecord is commutative and idempotent across arbitrary records', () => {
    fc.assert(
      fc.property(versionedEntityArb('rec-1'), versionedEntityArb('rec-1'), (a, b) => {
        const ab = mergeVersionedRecord(a, b);
        const ba = mergeVersionedRecord(b, a);
        const aa = mergeVersionedRecord(a, a);

        expect(ab.winner).toEqual(ba.winner);
        expect(aa.source).toBe('equal');
        expect(aa.winner).toEqual(a);
      }),
    );
  });

  it('LAW-03: equal-timestamp distinct-payload tie-break is strictly deterministic and commutative', () => {
    fc.assert(
      fc.property(isoTimestampArb, payloadArb, payloadArb, (ts, p1, p2) => {
        const a = makeRecord('rec-tie', ts, p1);
        const b = makeRecord('rec-tie', ts, p2);
        const ab = mergeVersionedRecord(a, b);
        const ba = mergeVersionedRecord(b, a);

        expect(ab.winner).toEqual(ba.winner);
        if (ab.source === 'equal') {
          expect(ba.source).toBe('equal');
        } else {
          expect(ab.source).not.toBe(ba.source);
        }
      }),
    );
  });

  it('LAW-04: mergeEntityCollections unions, sorts by codepoint ID, preserves tombstones, and tracks push/pull/conflicts', () => {
    const localOnly = makeRecord('acc-c', '2026-12-01T08:00:00.000Z', { label: 'local-only', amount: 1 });
    const remoteOnly = makeRecord('acc-a', '2026-12-01T08:00:00.000Z', { label: 'remote-only', amount: 2 });

    const localWins = makeRecord('acc-b', '2026-12-02T12:00:00.000Z', { label: 'local-new', amount: 30 });
    const remoteOlder = makeRecord('acc-b', '2026-12-01T12:00:00.000Z', { label: 'remote-old', amount: 3 });

    const localOlder = makeRecord('acc-d', '2026-12-01T09:00:00.000Z', { label: 'local-old', amount: 4 });
    const remoteTombstone = makeRecord(
      'acc-d',
      '2026-12-01T09:00:00.000Z',
      { label: 'deleted', amount: 4 },
      '2026-12-01T09:00:00.000Z',
    );

    const sameLocal = makeRecord('acc-e', '2026-12-01T10:00:00.000Z', { label: 'same', amount: 5 });
    const sameRemote = makeRecord('acc-e', '2026-12-01T10:00:00.000Z', { label: 'same', amount: 5 });

    const localInput = [sameLocal, localWins, localOnly, localOlder];
    const remoteInput = [remoteTombstone, remoteOlder, remoteOnly, sameRemote];
    const localSnapshot = [...localInput];
    const remoteSnapshot = [...remoteInput];

    const result = mergeEntityCollections(localInput, remoteInput);

    expect(localInput).toEqual(localSnapshot);
    expect(remoteInput).toEqual(remoteSnapshot);
    expect(result.merged.map((r) => r.id)).toEqual(['acc-a', 'acc-b', 'acc-c', 'acc-d', 'acc-e']);
    expect(result.toPush).toEqual([localWins, localOnly]);
    expect(result.toPull).toEqual([remoteOnly, remoteTombstone]);
    expect(result.conflictsResolved).toBe(2);
    expect(result.merged.find((r) => r.id === 'acc-d')?.deletedAt).toBe('2026-12-01T09:00:00.000Z');
  });

  it('LAW-04: mergeEntityCollections merged output is commutative across arbitrary collections', () => {
    const idArb = fc.constantFrom('a', 'b', 'c', 'd', 'e');
    const collectionArb = fc.uniqueArray(idArb).chain((ids) =>
      fc.tuple(...ids.map((id) => versionedEntityArb(id))),
    );

    fc.assert(
      fc.property(collectionArb, collectionArb, (local, remote) => {
        const lr = mergeEntityCollections(local, remote);
        const rl = mergeEntityCollections(remote, local);

        expect(lr.merged).toEqual(rl.merged);
        expect(lr.conflictsResolved).toBe(rl.conflictsResolved);
        expect(lr.toPush).toEqual(rl.toPull);
        expect(lr.toPull).toEqual(rl.toPush);

        for (let i = 1; i < lr.merged.length; i += 1) {
          const prev = lr.merged[i - 1];
          const curr = lr.merged[i];
          if (prev !== undefined && curr !== undefined) {
            expect(prev.id < curr.id).toBe(true);
          }
        }
      }),
    );
  });
});
