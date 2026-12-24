import { describe, expect, it, vi } from 'vitest';
import type { Account, Transaction } from '../../domain/index.js';
import { createMemoryRepository } from '../../storage/repository.js';
import { createEmptySnapshot } from '../../storage/seed.js';
import type { FinanceSnapshot } from '../../storage/types.js';
import type { VersionedEntity } from '../contracts.js';
import {
  runCloudSync,
  type CloudDataset,
  type RemoteSyncTransport,
} from '../syncEngine.js';

const OWNER_ID = '00000000-0000-4000-8000-000000000001';

function createEmptyDataset(): CloudDataset {
  return {
    accounts: [],
    transactions: [],
    categories: [],
    goals: [],
    recurrences: [],
    debts: [],
    currencies: [],
    preferences: null,
    rateTable: null,
  };
}

function makeAccount(id: string, name = 'Main Bank'): Account {
  return {
    id,
    name,
    kind: 'bank',
    currency: 'COP',
    initialBalanceMinor: 100000,
  };
}

function makeTransaction(id: string, description: string, minorUnits: number): Transaction {
  return {
    id,
    date: '2026-12-01',
    kind: 'expense',
    amount: { minorUnits, currency: 'COP' },
    accountId: 'acc-1',
    description,
  };
}

function mergeIntoMap<T>(
  map: Map<string, VersionedEntity<T>>,
  items: readonly VersionedEntity<T>[],
): void {
  for (const item of items) {
    map.set(item.id, item);
  }
}

function createFakeTransport(initial?: Partial<CloudDataset>): {
  readonly transport: RemoteSyncTransport;
  readonly getState: () => CloudDataset;
  readonly pushedBatches: CloudDataset[];
} {
  const accounts = new Map((initial?.accounts ?? []).map((item) => [item.id, item]));
  const transactions = new Map((initial?.transactions ?? []).map((item) => [item.id, item]));
  const categories = new Map((initial?.categories ?? []).map((item) => [item.id, item]));
  const goals = new Map((initial?.goals ?? []).map((item) => [item.id, item]));
  const recurrences = new Map((initial?.recurrences ?? []).map((item) => [item.id, item]));
  const debts = new Map((initial?.debts ?? []).map((item) => [item.id, item]));
  const currencies = new Map((initial?.currencies ?? []).map((item) => [item.id, item]));
  let preferences = initial?.preferences ?? null;
  let rateTable = initial?.rateTable ?? null;
  const pushedBatches: CloudDataset[] = [];

  const getState = (): CloudDataset => ({
    accounts: [...accounts.values()],
    transactions: [...transactions.values()],
    categories: [...categories.values()],
    goals: [...goals.values()],
    recurrences: [...recurrences.values()],
    debts: [...debts.values()],
    currencies: [...currencies.values()],
    preferences,
    rateTable,
  });

  const transport: RemoteSyncTransport = {
    async pullAll(): Promise<CloudDataset> {
      return structuredClone(getState());
    },
    async pushChanges(_ownerId: string, dataset: CloudDataset): Promise<void> {
      pushedBatches.push(structuredClone(dataset));
      mergeIntoMap(accounts, dataset.accounts);
      mergeIntoMap(transactions, dataset.transactions);
      mergeIntoMap(categories, dataset.categories);
      mergeIntoMap(goals, dataset.goals);
      mergeIntoMap(recurrences, dataset.recurrences);
      mergeIntoMap(debts, dataset.debts);
      mergeIntoMap(currencies, dataset.currencies);
      if (dataset.preferences !== null) {
        preferences = dataset.preferences;
      }
      if (dataset.rateTable !== null) {
        rateTable = dataset.rateTable;
      }
    },
  };

  return { transport, getState, pushedBatches };
}

function makeBaseSnapshot(): FinanceSnapshot {
  const base = createEmptySnapshot('COP');
  return {
    ...base,
    accounts: [makeAccount('acc-1')],
  };
}

describe('runCloudSync', () => {
  it('merges local and remote additions bidirectionally and becomes idempotent on re-sync', async () => {
    const repo = createMemoryRepository(makeBaseSnapshot());
    const localTx = makeTransaction('tx-local', 'Coffee', 12000);
    await repo.upsertTransaction(localTx);

    const remoteTx = makeTransaction('tx-remote', 'Groceries', 85000);
    const fake = createFakeTransport({
      transactions: [
        {
          id: remoteTx.id,
          updatedAt: '2026-12-10T10:00:00.000Z',
          deletedAt: null,
          payload: remoteTx,
        },
      ],
    });

    const first = await runCloudSync(repo, fake.transport, OWNER_ID);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    expect(first.pulledCount).toBe(1);
    expect(first.pushedCount).toBeGreaterThanOrEqual(1);
    expect(await repo.getOutboxCount()).toBe(0);

    const mergedSnapshot = await repo.loadSnapshot();
    const txIds = mergedSnapshot.transactions.map((tx) => tx.id).sort();
    expect(txIds).toEqual(['tx-local', 'tx-remote']);

    const remoteIds = fake
      .getState()
      .transactions.map((item) => item.id)
      .sort();
    expect(remoteIds).toEqual(['tx-local', 'tx-remote']);

    const second = await runCloudSync(repo, fake.transport, OWNER_ID);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.pushedCount).toBe(0);
    expect(second.pulledCount).toBe(0);
    expect(second.conflictsResolved).toBe(0);
  });

  it('resolves conflicts via LWW in both directions', async () => {
    const baseTx = makeTransaction('tx-1', 'Original', 10000);
    const snapshot: FinanceSnapshot = {
      ...makeBaseSnapshot(),
      transactions: [baseTx],
    };

    const repoLocalWins = createMemoryRepository(snapshot);
    await repoLocalWins.upsertTransaction({ ...baseTx, description: 'Local Newer', amount: { minorUnits: 25000, currency: 'COP' } });

    const fakeOlderRemote = createFakeTransport({
      transactions: [
        {
          id: 'tx-1',
          updatedAt: '2020-01-01T00:00:00.000Z',
          deletedAt: null,
          payload: { ...baseTx, description: 'Remote Older' },
        },
      ],
    });

    const resLocal = await runCloudSync(repoLocalWins, fakeOlderRemote.transport, OWNER_ID);
    expect(resLocal.ok).toBe(true);
    if (!resLocal.ok) return;
    expect(resLocal.conflictsResolved).toBe(1);
    expect((await repoLocalWins.loadSnapshot()).transactions[0]?.description).toBe('Local Newer');
    expect(fakeOlderRemote.getState().transactions[0]?.payload.description).toBe('Local Newer');

    const repoRemoteWins = createMemoryRepository(snapshot);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    await repoRemoteWins.upsertTransaction({ ...baseTx, description: 'Local Older' });
    vi.useRealTimers();

    const fakeNewerRemote = createFakeTransport({
      transactions: [
        {
          id: 'tx-1',
          updatedAt: '2026-12-15T12:00:00.000Z',
          deletedAt: null,
          payload: { ...baseTx, description: 'Remote Newer' },
        },
      ],
    });

    const resRemote = await runCloudSync(repoRemoteWins, fakeNewerRemote.transport, OWNER_ID);
    expect(resRemote.ok).toBe(true);
    if (!resRemote.ok) return;
    expect(resRemote.conflictsResolved).toBe(1);
    expect((await repoRemoteWins.loadSnapshot()).transactions[0]?.description).toBe('Remote Newer');
  });

  it('propagates local and remote tombstones without resurrecting deleted records', async () => {
    const txLocalDel = makeTransaction('tx-del-local', 'Remove Me Locally', 5000);
    const txRemoteDel = makeTransaction('tx-del-remote', 'Remove Me Remotely', 7000);
    const snapshot: FinanceSnapshot = {
      ...makeBaseSnapshot(),
      transactions: [txLocalDel, txRemoteDel],
    };

    const repo = createMemoryRepository(snapshot);
    await repo.deleteTransaction(txLocalDel.id);

    const fake = createFakeTransport({
      transactions: [
        {
          id: txLocalDel.id,
          updatedAt: '2020-01-01T00:00:00.000Z',
          deletedAt: null,
          payload: txLocalDel,
        },
        {
          id: txRemoteDel.id,
          updatedAt: '2026-12-18T10:00:00.000Z',
          deletedAt: '2026-12-18T10:00:00.000Z',
          payload: txRemoteDel,
        },
      ],
    });

    const result = await runCloudSync(repo, fake.transport, OWNER_ID);
    expect(result.ok).toBe(true);

    const finalSnapshot = await repo.loadSnapshot();
    expect(finalSnapshot.transactions).toHaveLength(0);

    const remoteLocalDel = fake
      .getState()
      .transactions.find((item) => item.id === txLocalDel.id);
    expect(remoteLocalDel?.deletedAt).toBeTruthy();

    const remoteRemoteDel = fake
      .getState()
      .transactions.find((item) => item.id === txRemoteDel.id);
    expect(remoteRemoteDel?.deletedAt).toBe('2026-12-18T10:00:00.000Z');
  });

  it('preserves outbox and does not throw when push or pull fails offline', async () => {
    const repo = createMemoryRepository(makeBaseSnapshot());
    await repo.upsertTransaction(makeTransaction('tx-pending', 'Pending Upload', 15000));

    const offlinePushTransport: RemoteSyncTransport = {
      async pullAll(): Promise<CloudDataset> {
        return createEmptyDataset();
      },
      async pushChanges(): Promise<void> {
        throw new Error('Network unreachable');
      },
    };

    const pushFailure = await runCloudSync(repo, offlinePushTransport, OWNER_ID);
    expect(pushFailure.ok).toBe(false);
    if (!pushFailure.ok) {
      expect(pushFailure.error).toContain('Network unreachable');
    }
    expect(await repo.getOutboxCount()).toBe(1);

    const offlinePullTransport: RemoteSyncTransport = {
      async pullAll(): Promise<CloudDataset> {
        throw new Error('Offline pull failed');
      },
      async pushChanges(): Promise<void> {
        return;
      },
    };

    const pullFailure = await runCloudSync(repo, offlinePullTransport, OWNER_ID);
    expect(pullFailure.ok).toBe(false);
    if (!pullFailure.ok) {
      expect(pullFailure.error).toContain('Offline pull failed');
    }
    expect(await repo.getOutboxCount()).toBe(1);
  });

  it('clears only the outbox entries that were present when sync started', async () => {
    const repo = createMemoryRepository(makeBaseSnapshot());
    await repo.upsertTransaction(makeTransaction('tx-1', 'First', 10000));

    const transport: RemoteSyncTransport = {
      async pullAll(): Promise<CloudDataset> {
        return createEmptyDataset();
      },
      async pushChanges(): Promise<void> {
        await repo.upsertTransaction(makeTransaction('tx-2', 'Created During Sync', 20000));
      },
    };

    const result = await runCloudSync(repo, transport, OWNER_ID);
    expect(result.ok).toBe(true);

    const remainingOutbox = await repo.listOutbox();
    expect(remainingOutbox.map((item) => item.id)).toEqual(['transactions:tx-2']);

    const finalTxIds = (await repo.loadSnapshot()).transactions.map((tx) => tx.id).sort();
    expect(finalTxIds).toEqual(['tx-1', 'tx-2']);
  });

  it('preserves concurrent local edits made during pushChanges and keeps their outbox entry', async () => {
    const repo = createMemoryRepository(makeBaseSnapshot());
    await repo.upsertTransaction(makeTransaction('tx-1', 'Initial Local', 10000));

    const transport: RemoteSyncTransport = {
      async pullAll(): Promise<CloudDataset> {
        return createEmptyDataset();
      },
      async pushChanges(): Promise<void> {
        await repo.upsertTransaction(makeTransaction('tx-1', 'Edited During Push', 35000));
      },
    };

    const result = await runCloudSync(repo, transport, OWNER_ID);
    expect(result.ok).toBe(true);

    const finalTransactions = (await repo.loadSnapshot()).transactions;
    expect(finalTransactions).toHaveLength(1);
    expect(finalTransactions[0]?.id).toBe('tx-1');
    expect(finalTransactions[0]?.description).toBe('Edited During Push');
    expect(finalTransactions[0]?.amount.minorUnits).toBe(35000);

    const remainingOutbox = await repo.listOutbox();
    expect(remainingOutbox.map((item) => item.id)).toEqual(['transactions:tx-1']);
  });

  it('does not resurrect an entity deleted locally during pushChanges and keeps its delete outbox entry', async () => {
    const repo = createMemoryRepository(makeBaseSnapshot());
    await repo.upsertTransaction(makeTransaction('tx-1', 'To Be Deleted During Push', 10000));

    const transport: RemoteSyncTransport = {
      async pullAll(): Promise<CloudDataset> {
        return createEmptyDataset();
      },
      async pushChanges(): Promise<void> {
        await repo.deleteTransaction('tx-1');
      },
    };

    const result = await runCloudSync(repo, transport, OWNER_ID);
    expect(result.ok).toBe(true);

    expect((await repo.loadSnapshot()).transactions).toHaveLength(0);
    const remainingOutbox = await repo.listOutbox();
    expect(remainingOutbox.map((item) => item.id)).toEqual(['transactions:tx-1']);
    expect(remainingOutbox[0]?.op).toBe('delete');
  });

  it('round-trips optional account.logo and category.iconKey through cloud sync', async () => {
    const repo = createMemoryRepository(makeBaseSnapshot());
    await repo.upsertAccount({
      id: 'acc-logo-1',
      name: 'Banco prueba',
      kind: 'bank',
      currency: 'COP',
      initialBalanceMinor: 500000,
      logo: 'preset:bank',
    });
    await repo.upsertCategory({
      id: 'cat-emoji-1',
      customName: 'Mascotas',
      kind: 'expense',
      colorKey: 'home',
      iconKey: 'emoji:🐶',
    });

    let pushedAccountLogo: string | undefined;
    let pushedCategoryIconKey: string | undefined;

    const transport: RemoteSyncTransport = {
      async pullAll(): Promise<CloudDataset> {
        return createEmptyDataset();
      },
      async pushChanges(_ownerId, dataset): Promise<void> {
        pushedAccountLogo = dataset.accounts.find((a) => a.id === 'acc-logo-1')?.payload.logo;
        pushedCategoryIconKey = dataset.categories.find((c) => c.id === 'cat-emoji-1')?.payload.iconKey;
      },
    };

    const pushResult = await runCloudSync(repo, transport, OWNER_ID);
    expect(pushResult.ok).toBe(true);
    expect(pushedAccountLogo).toBe('preset:bank');
    expect(pushedCategoryIconKey).toBe('emoji:🐶');

    const emptyRepo = createMemoryRepository(makeBaseSnapshot());
    const pullTransport: RemoteSyncTransport = {
      async pullAll(): Promise<CloudDataset> {
        const base = createEmptyDataset();
        return {
          ...base,
          accounts: [
            {
              id: 'acc-logo-1',
              updatedAt: '2026-12-23T00:00:00.000Z',
              deletedAt: null,
              payload: {
                id: 'acc-logo-1',
                name: 'Banco prueba',
                kind: 'bank',
                currency: 'COP',
                initialBalanceMinor: 500000,
                logo: 'preset:bank',
              },
            },
          ],
          categories: [
            {
              id: 'cat-emoji-1',
              updatedAt: '2026-12-23T00:00:00.000Z',
              deletedAt: null,
              payload: {
                id: 'cat-emoji-1',
                customName: 'Mascotas',
                kind: 'expense',
                colorKey: 'home',
                iconKey: 'emoji:🐶',
              },
            },
          ],
        };
      },
      async pushChanges(): Promise<void> {},
    };

    const pullResult = await runCloudSync(emptyRepo, pullTransport, OWNER_ID);
    expect(pullResult.ok).toBe(true);
    const pulled = await emptyRepo.loadSnapshot();
    expect(pulled.accounts.find((a) => a.id === 'acc-logo-1')?.logo).toBe('preset:bank');
    expect(pulled.categories.find((c) => c.id === 'cat-emoji-1')?.iconKey).toBe('emoji:🐶');
  });
});
