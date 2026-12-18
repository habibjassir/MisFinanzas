import type {
  CollectionMergeResult,
  ConflictResolution,
  VersionedEntity,
} from './contracts.js';

const ISO_DATETIME_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(?:Z|([+-])(\d{2}):?(\d{2}))?$/;

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

interface ParsedTimestamps {
  readonly updatedAtMs: number;
  readonly updatedAtIso: string;
  readonly deletedAtIso: string | null;
}

function compareCodepoint(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function getDaysInMonth(year: number, month: number): number {
  if (month === 2 && isLeapYear(year)) {
    return 29;
  }
  return DAYS_IN_MONTH[month - 1] ?? 0;
}

function parseIsoTimestamp(value: string, fieldName: string): { ms: number; iso: string } {
  if (value.length === 0) {
    throw new Error(`Invalid ${fieldName}: timestamp must not be empty.`);
  }

  const match = ISO_DATETIME_REGEX.exec(value);
  if (match === null) {
    throw new Error(`Invalid ${fieldName}: "${value}" is not a valid ISO-8601 timestamp.`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] !== undefined ? Number(match[6]) : 0;

  const validCalendarDate =
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= getDaysInMonth(year, month) &&
    hour >= 0 &&
    hour <= 23 &&
    minute >= 0 &&
    minute <= 59 &&
    second >= 0 &&
    second <= 59;

  if (!validCalendarDate) {
    throw new Error(`Invalid ${fieldName}: "${value}" has out-of-range calendar fields.`);
  }

  if (match[8] !== undefined) {
    const offsetHour = Number(match[9]);
    const offsetMinute = Number(match[10]);
    if (offsetHour < 0 || offsetHour > 23 || offsetMinute < 0 || offsetMinute > 59) {
      throw new Error(`Invalid ${fieldName}: "${value}" has an invalid timezone offset.`);
    }
  }

  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid ${fieldName}: "${value}" could not be parsed.`);
  }

  return { ms, iso: new Date(ms).toISOString() };
}

function parseRecordTimestamps<T>(record: VersionedEntity<T>): ParsedTimestamps {
  const updated = parseIsoTimestamp(record.updatedAt, 'updatedAt');
  const deleted =
    record.deletedAt !== undefined && record.deletedAt !== null
      ? parseIsoTimestamp(record.deletedAt, 'deletedAt').iso
      : null;

  return {
    updatedAtMs: updated.ms,
    updatedAtIso: updated.iso,
    deletedAtIso: deleted,
  };
}

function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : canonicalizeValue(item)));
  }

  const record = value as Record<string, unknown>;
  const sortedKeys = Object.keys(record).sort(compareCodepoint);
  const normalized: Record<string, unknown> = {};

  for (const key of sortedKeys) {
    const entry = record[key];
    if (entry !== undefined) {
      normalized[key] = canonicalizeValue(entry);
    }
  }

  return normalized;
}

function toCanonicalJson<T>(record: VersionedEntity<T>, timestamps: ParsedTimestamps): string {
  const canonicalRecord = canonicalizeValue({
    deletedAt: timestamps.deletedAtIso,
    id: record.id,
    payload: record.payload,
    updatedAt: timestamps.updatedAtIso,
  });
  return JSON.stringify(canonicalRecord);
}

/**
 * Resolves a conflict between two versions of the same entity using deterministic
 * Last-Write-Wins (LWW) ordering, tombstone precedence, and canonical JSON tie-breaking.
 */
export function mergeVersionedRecord<T>(
  local: VersionedEntity<T>,
  remote: VersionedEntity<T>,
): ConflictResolution<T> {
  if (local.id !== remote.id) {
    throw new Error(`Cannot merge records with mismatched IDs: "${local.id}" vs "${remote.id}".`);
  }

  const localTs = parseRecordTimestamps(local);
  const remoteTs = parseRecordTimestamps(remote);

  if (localTs.updatedAtMs !== remoteTs.updatedAtMs) {
    return localTs.updatedAtMs > remoteTs.updatedAtMs
      ? { winner: local, source: 'local' }
      : { winner: remote, source: 'remote' };
  }

  const localDeleted = localTs.deletedAtIso !== null;
  const remoteDeleted = remoteTs.deletedAtIso !== null;
  if (localDeleted !== remoteDeleted) {
    return localDeleted
      ? { winner: local, source: 'local' }
      : { winner: remote, source: 'remote' };
  }

  const localCanonical = toCanonicalJson(local, localTs);
  const remoteCanonical = toCanonicalJson(remote, remoteTs);
  const cmp = compareCodepoint(localCanonical, remoteCanonical);

  if (cmp === 0) {
    return { winner: local, source: 'equal' };
  }
  return cmp > 0
    ? { winner: local, source: 'local' }
    : { winner: remote, source: 'remote' };
}

function foldCollectionById<T>(
  records: readonly VersionedEntity<T>[],
): Map<string, VersionedEntity<T>> {
  const byId = new Map<string, VersionedEntity<T>>();
  for (const record of records) {
    parseRecordTimestamps(record);
    const existing = byId.get(record.id);
    if (existing === undefined) {
      byId.set(record.id, record);
    } else {
      byId.set(record.id, mergeVersionedRecord(existing, record).winner);
    }
  }
  return byId;
}

/**
 * Merges local and remote entity collections deterministically, sorting all output arrays
 * ascending by codepoint `id`, preserving tombstones, and tracking push/pull deltas.
 */
export function mergeEntityCollections<T>(
  local: readonly VersionedEntity<T>[],
  remote: readonly VersionedEntity<T>[],
): CollectionMergeResult<T> {
  const localById = foldCollectionById(local);
  const remoteById = foldCollectionById(remote);

  const idSet = new Set<string>([...localById.keys(), ...remoteById.keys()]);
  const sortedIds = [...idSet].sort(compareCodepoint);

  const merged: VersionedEntity<T>[] = [];
  const toPush: VersionedEntity<T>[] = [];
  const toPull: VersionedEntity<T>[] = [];
  let conflictsResolved = 0;

  for (const id of sortedIds) {
    const localRecord = localById.get(id);
    const remoteRecord = remoteById.get(id);

    if (localRecord !== undefined && remoteRecord === undefined) {
      merged.push(localRecord);
      toPush.push(localRecord);
    } else if (localRecord === undefined && remoteRecord !== undefined) {
      merged.push(remoteRecord);
      toPull.push(remoteRecord);
    } else if (localRecord !== undefined && remoteRecord !== undefined) {
      const resolution = mergeVersionedRecord(localRecord, remoteRecord);
      merged.push(resolution.winner);
      if (resolution.source === 'local') {
        toPush.push(resolution.winner);
        conflictsResolved += 1;
      } else if (resolution.source === 'remote') {
        toPull.push(resolution.winner);
        conflictsResolved += 1;
      }
    }
  }

  return {
    merged,
    toPush,
    toPull,
    conflictsResolved,
  };
}
