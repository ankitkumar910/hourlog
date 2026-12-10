import type { SQLiteDatabase } from 'expo-sqlite';

export type Category = {
  id: string;
  name: string;
  emoji: string;
  color: string;
  isProductive: boolean;
};

export type HourEntry = {
  id: string;
  date: string;
  hour: number;
  categoryId: string;
  categoryName: string;
  emoji: string;
  color: string;
  note: string;
  createdAt: string;
  updatedAt: string;
};

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'study', name: 'Study', emoji: '📚', color: '#6C63FF', isProductive: true },
  { id: 'coding', name: 'Coding', emoji: '💻', color: '#188C75', isProductive: true },
  { id: 'phone', name: 'Phone / Social', emoji: '📱', color: '#E58B35', isProductive: false },
  { id: 'other', name: 'Other', emoji: '✨', color: '#718096', isProductive: false }
];

export async function migrateDbIfNeeded(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      emoji TEXT NOT NULL,
      color TEXT NOT NULL,
      is_productive INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS hour_entries (
      id TEXT PRIMARY KEY NOT NULL,
      date TEXT NOT NULL,
      hour INTEGER NOT NULL CHECK (hour >= 0 AND hour <= 23),
      category_id TEXT NOT NULL,
      category_name TEXT NOT NULL,
      emoji TEXT NOT NULL,
      color TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(date, hour)
    );
    CREATE INDEX IF NOT EXISTS idx_hour_entries_date_hour ON hour_entries(date, hour);
    PRAGMA user_version = 1;
  `);

  const now = new Date().toISOString();
  for (const [index, category] of DEFAULT_CATEGORIES.entries()) {
    await db.runAsync(
      `INSERT OR IGNORE INTO categories
        (id, name, emoji, color, is_productive, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      category.id, category.name, category.emoji, category.color,
      category.isProductive ? 1 : 0, index, now
    );
  }
}

export async function getCategories(db: SQLiteDatabase): Promise<Category[]> {
  const rows = await db.getAllAsync<{
    id: string; name: string; emoji: string; color: string; is_productive: number;
  }>('SELECT id, name, emoji, color, is_productive FROM categories ORDER BY sort_order');
  return rows.map((row) => ({
    id: row.id, name: row.name, emoji: row.emoji, color: row.color,
    isProductive: row.is_productive === 1
  }));
}

export async function getEntriesForDate(db: SQLiteDatabase, date: string): Promise<HourEntry[]> {
  const rows = await db.getAllAsync<{
    id: string; date: string; hour: number; category_id: string;
    category_name: string; emoji: string; color: string; note: string;
    created_at: string; updated_at: string;
  }>(
    `SELECT id, date, hour, category_id, category_name, emoji, color, note, created_at, updated_at
     FROM hour_entries WHERE date = ? ORDER BY hour`, date
  );
  return rows.map((row) => ({
    id: row.id, date: row.date, hour: row.hour, categoryId: row.category_id,
    categoryName: row.category_name, emoji: row.emoji, color: row.color,
    note: row.note, createdAt: row.created_at, updatedAt: row.updated_at
  }));
}

export async function saveEntry(
  db: SQLiteDatabase,
  input: { date: string; hour: number; category: Category; note: string },
  existing?: HourEntry
): Promise<void> {
  const now = new Date().toISOString();
  const id = existing?.id ?? `${input.date}-${input.hour}`;
  const createdAt = existing?.createdAt ?? now;
  await db.runAsync(
    `INSERT INTO hour_entries
      (id, date, hour, category_id, category_name, emoji, color, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(date, hour) DO UPDATE SET
       category_id = excluded.category_id, category_name = excluded.category_name,
       emoji = excluded.emoji, color = excluded.color, note = excluded.note,
       updated_at = excluded.updated_at`,
    id, input.date, input.hour, input.category.id, input.category.name,
    input.category.emoji, input.category.color, input.note.trim(), createdAt, now
  );
}
