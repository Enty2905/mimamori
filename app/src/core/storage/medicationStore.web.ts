import { z } from 'zod';
import { Dose, doseSchema } from '../api/contracts';
import { browserStorage } from './browserStorage';

export interface QueuedConfirmation {
  owner: number;
  occurrence_id: string;
  dose_id: number;
  status: 'TAKEN' | 'SKIPPED';
  confirmed_at: string;
  error_code: string | null;
}

const CACHE_KEY = 'mimamori.web.medication_cache.v1';
const QUEUE_KEY = 'mimamori.web.confirmation_queue.v1';

interface CachedBucket {
  payload: Dose[];
  updatedAt: string;
}

export async function cacheDoses(owner: number, key: string, items: Dose[]) {
  const all = browserStorage.readJson<Record<string, CachedBucket>>(CACHE_KEY, {});
  all[`${owner}:${key}`] = { payload: items, updatedAt: new Date().toISOString() };
  browserStorage.writeJson(CACHE_KEY, all);
}

export async function cachedDoses(owner: number, key: string) {
  const all = browserStorage.readJson<Record<string, CachedBucket>>(CACHE_KEY, {});
  const entry = all[`${owner}:${key}`];
  if (!entry) return null;
  const parsed = z.array(doseSchema).safeParse(entry.payload);
  return parsed.success ? { items: parsed.data, updatedAt: entry.updatedAt } : null;
}

export async function enqueueConfirmation(
  owner: number,
  dose: Dose,
  status: 'TAKEN' | 'SKIPPED',
) {
  const queue = browserStorage.readJson<QueuedConfirmation[]>(QUEUE_KEY, []);
  if (queue.some((q) => q.owner === owner && q.occurrence_id === dose.occurrenceId)) return;
  queue.push({
    owner,
    occurrence_id: dose.occurrenceId,
    dose_id: dose.id,
    status,
    confirmed_at: new Date().toISOString(),
    error_code: null,
  });
  browserStorage.writeJson(QUEUE_KEY, queue);
}

export async function queuedConfirmations(owner: number) {
  const queue = browserStorage.readJson<QueuedConfirmation[]>(QUEUE_KEY, []);
  return queue
    .filter((q) => q.owner === owner)
    .sort((a, b) => a.confirmed_at.localeCompare(b.confirmed_at));
}

export async function removeConfirmation(owner: number, occurrenceId: string) {
  const queue = browserStorage.readJson<QueuedConfirmation[]>(QUEUE_KEY, []);
  browserStorage.writeJson(
    QUEUE_KEY,
    queue.filter((q) => !(q.owner === owner && q.occurrence_id === occurrenceId)),
  );
}

export async function markConfirmationConflict(
  owner: number,
  occurrenceId: string,
  code: string,
) {
  const queue = browserStorage.readJson<QueuedConfirmation[]>(QUEUE_KEY, []);
  browserStorage.writeJson(
    QUEUE_KEY,
    queue.map((q) =>
      q.owner === owner && q.occurrence_id === occurrenceId ? { ...q, error_code: code } : q,
    ),
  );
}
