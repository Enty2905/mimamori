import { browserStorage } from '../../core/storage/browserStorage';
import { type HeartRateInput, type HeartRateRecord } from './model';

const pageSize = 20;
const STORAGE_KEY = 'mimamori.web.heart_rate.v1';

interface StoredRecord extends HeartRateRecord {
  owner: number;
}

function readAll(): StoredRecord[] {
  return browserStorage.readJson<StoredRecord[]>(STORAGE_KEY, []);
}

/** Web fallback for heart-rate log persistence backed by browserStorage. */
export async function addHeartRate(owner: number, input: HeartRateInput) {
  const records = readAll();
  const nextId = records.reduce((max, item) => Math.max(max, item.id), 0) + 1;
  records.push({
    id: nextId,
    owner,
    bpm: input.bpm,
    systolic: input.systolic ?? undefined,
    diastolic: input.diastolic ?? undefined,
    source: input.source,
    recordedAt: new Date().toISOString(),
  });
  browserStorage.writeJson(STORAGE_KEY, records);
}

export async function readHeartRatePage(owner: number, beforeId: number | null) {
  const filtered = readAll()
    .filter((row) => row.owner === owner && (beforeId === null || row.id < beforeId))
    .sort((a, b) => b.id - a.id);

  const records: HeartRateRecord[] = filtered.slice(0, pageSize).map(({ owner: _owner, ...rest }) => rest);
  return { records, nextPage: filtered.length > pageSize ? records.at(-1)?.id : undefined };
}

export async function removeHeartRate(owner: number, id: number) {
  const remaining = readAll().filter((row) => !(row.owner === owner && row.id === id));
  browserStorage.writeJson(STORAGE_KEY, remaining);
}
