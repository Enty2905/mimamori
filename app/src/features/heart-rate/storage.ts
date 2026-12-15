import * as SQLite from "expo-sqlite";
import { type HeartRateInput, type HeartRateRecord } from "./model";

const pageSize = 20;
let database: Promise<SQLite.SQLiteDatabase> | undefined;

async function getDatabase() {
  database ??= (async () => {
    const db = await SQLite.openDatabaseAsync("mimamori-heart-rate.db");
    try {
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS heart_rate (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          owner INTEGER NOT NULL,
          bpm INTEGER NOT NULL CHECK (bpm BETWEEN 1 AND 999),
          systolic INTEGER,
          diastolic INTEGER,
          source TEXT NOT NULL CHECK (source IN ('PHONE', 'WATCH', 'MONITOR', 'OTHER')),
          recorded_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS heart_rate_owner_id ON heart_rate(owner, id DESC);
      `);
      // Upgrade existing tables created before blood pressure columns existed
      const cols = await db.getAllAsync<{ name: string }>("PRAGMA table_info(heart_rate)");
      if (!cols.some(c => c.name === "systolic")) {
        await db.execAsync("ALTER TABLE heart_rate ADD COLUMN systolic INTEGER");
      }
      if (!cols.some(c => c.name === "diastolic")) {
        await db.execAsync("ALTER TABLE heart_rate ADD COLUMN diastolic INTEGER");
      }
      return db;
    } catch (error) {
      await db.closeAsync().catch(() => {});
      throw error;
    }
  })();
  try {
    return await database;
  } catch (error) {
    database = undefined;
    throw error;
  }
}

export async function addHeartRate(owner: number, input: HeartRateInput) {
  await (await getDatabase()).runAsync(
    "INSERT INTO heart_rate (owner, bpm, systolic, diastolic, source, recorded_at) VALUES (?, ?, ?, ?, ?, ?)",
    owner,
    input.bpm,
    input.systolic ?? null,
    input.diastolic ?? null,
    input.source,
    new Date().toISOString(),
  );
}

export async function readHeartRatePage(owner: number, beforeId: number | null) {
  const rows = await (await getDatabase()).getAllAsync<HeartRateRecord>(
    `SELECT id, bpm, systolic, diastolic, source, recorded_at AS recordedAt FROM heart_rate
     WHERE owner = ? AND (? IS NULL OR id < ?)
     ORDER BY id DESC LIMIT ?`,
    owner, beforeId, beforeId, pageSize + 1,
  );
  const records = rows.slice(0, pageSize).map(row => ({
    ...row,
    systolic: row.systolic ?? undefined,
    diastolic: row.diastolic ?? undefined,
  }));
  return { records, nextPage: rows.length > pageSize ? records.at(-1)?.id : undefined };
}

export async function removeHeartRate(owner: number, id: number) {
  await (await getDatabase()).runAsync("DELETE FROM heart_rate WHERE owner = ? AND id = ?", owner, id);
}
