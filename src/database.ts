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
    CREATE TABLE IF NOT EXISTS app_preferences (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ai_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      provider TEXT NOT NULL DEFAULT 'none',
      base_url TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      temperature REAL NOT NULL DEFAULT 0.2,
      max_tokens INTEGER NOT NULL DEFAULT 500,
      small_model INTEGER NOT NULL DEFAULT 1,
      pocket_port INTEGER NOT NULL DEFAULT 8080,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS daily_summaries (
      date TEXT PRIMARY KEY NOT NULL,
      stats_json TEXT NOT NULL,
      ai_summary_text TEXT NOT NULL,
      ai_provider TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chat_messages_created_at ON chat_messages(created_at);
    PRAGMA user_version = 2;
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

export async function saveCategory(
  db: SQLiteDatabase,
  input: Omit<Category, 'id'> & { id?: string }
): Promise<Category> {
  const now = new Date().toISOString();
  const id = input.id ?? `category-${Date.now()}`;
  const countRow = await db.getFirstAsync<{ next_order: number }>(
    'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM categories'
  );
  await db.runAsync(
    `INSERT INTO categories
      (id, name, emoji, color, is_productive, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       emoji = excluded.emoji,
       color = excluded.color,
       is_productive = excluded.is_productive`,
    id, input.name.trim(), input.emoji.trim(), input.color.trim(),
    input.isProductive ? 1 : 0,
    input.id ? 0 : (countRow?.next_order ?? 0),
    now
  );
  return { id, name: input.name.trim(), emoji: input.emoji.trim(), color: input.color.trim(), isProductive: input.isProductive };
}

export async function deleteCategory(db: SQLiteDatabase, categoryId: string): Promise<boolean> {
  await db.runAsync('DELETE FROM categories WHERE id = ?', categoryId);
  return true;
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

export async function recordNoResponse(db: SQLiteDatabase, date: string, hour: number): Promise<void> {
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO hour_entries
      (id, date, hour, category_id, category_name, emoji, color, note, created_at, updated_at)
     VALUES (?, ?, ?, 'no_response', 'No response', '—', '#9CA3AF', '', ?, ?)
     ON CONFLICT(date, hour) DO NOTHING`,
    `no-response-${date}-${hour}`,
    date,
    hour,
    now,
    now
  );
}

export async function getPreference(db: SQLiteDatabase, key: string, fallback = ''): Promise<string> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_preferences WHERE key = ?',
    key
  );
  return row?.value ?? fallback;
}

export async function setPreference(db: SQLiteDatabase, key: string, value: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO app_preferences (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value
  );
}

export async function getEntriesInRange(db: SQLiteDatabase, startDate: string, endDate: string): Promise<HourEntry[]> {
  const rows = await db.getAllAsync<{
    id: string; date: string; hour: number; category_id: string;
    category_name: string; emoji: string; color: string; note: string;
    created_at: string; updated_at: string;
  }>(
    `SELECT id, date, hour, category_id, category_name, emoji, color, note, created_at, updated_at
     FROM hour_entries WHERE date >= ? AND date <= ? ORDER BY date, hour`,
    startDate,
    endDate
  );
  return rows.map((row) => ({
    id: row.id, date: row.date, hour: row.hour, categoryId: row.category_id,
    categoryName: row.category_name, emoji: row.emoji, color: row.color,
    note: row.note, createdAt: row.created_at, updatedAt: row.updated_at
  }));
}

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
};

export async function getChatMessages(db: SQLiteDatabase, limit = 40): Promise<ChatMessage[]> {
  const rows = await db.getAllAsync<{ id: string; role: 'user' | 'assistant'; content: string; created_at: string }>(
    'SELECT id, role, content, created_at FROM chat_messages ORDER BY created_at DESC LIMIT ?',
    limit
  );
  return rows.reverse().map((row) => ({
    id: row.id,
    role: row.role,
    content: row.content,
    createdAt: row.created_at,
  }));
}

export async function saveChatMessage(db: SQLiteDatabase, role: 'user' | 'assistant', content: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO chat_messages (id, role, content, created_at) VALUES (?, ?, ?, ?)',
    `chat-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    role,
    content,
    new Date().toISOString()
  );
}

export async function clearChatMessages(db: SQLiteDatabase): Promise<void> {
  await db.runAsync('DELETE FROM chat_messages');
}

export type DailySummary = {
  date: string;
  statsJson: string;
  aiSummaryText: string;
  aiProvider: string;
  createdAt: string;
  updatedAt: string;
};

export async function getDailySummary(db: SQLiteDatabase, date: string): Promise<DailySummary | null> {
  const row = await db.getFirstAsync<{
    date: string; stats_json: string; ai_summary_text: string; ai_provider: string;
    created_at: string; updated_at: string;
  }>('SELECT date, stats_json, ai_summary_text, ai_provider, created_at, updated_at FROM daily_summaries WHERE date = ?', date);
  return row ? {
    date: row.date,
    statsJson: row.stats_json,
    aiSummaryText: row.ai_summary_text,
    aiProvider: row.ai_provider,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  } : null;
}

export async function saveDailySummary(
  db: SQLiteDatabase,
  date: string,
  statsJson: string,
  aiSummaryText: string,
  aiProvider: string
): Promise<void> {
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO daily_summaries
      (date, stats_json, ai_summary_text, ai_provider, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET
       stats_json = excluded.stats_json,
       ai_summary_text = excluded.ai_summary_text,
       ai_provider = excluded.ai_provider,
       updated_at = excluded.updated_at`,
    date,
    statsJson,
    aiSummaryText,
    aiProvider,
    now,
    now
  );
}

export type AiSettings = {
  provider: 'none' | 'gemini' | 'ollama' | 'pocketpal' | 'custom';
  baseUrl: string;
  model: string;
  temperature: number;
  maxTokens: number;
  smallModel: boolean;
  pocketPort: number;
};

export async function getAiSettings(db: SQLiteDatabase): Promise<AiSettings> {
  const row = await db.getFirstAsync<{
    provider: AiSettings['provider']; base_url: string; model: string;
    temperature: number; max_tokens: number; small_model: number; pocket_port: number;
  }>('SELECT provider, base_url, model, temperature, max_tokens, small_model, pocket_port FROM ai_settings WHERE id = 1');
  return {
    provider: row?.provider ?? 'none',
    baseUrl: row?.base_url ?? '',
    model: row?.model ?? '',
    temperature: row?.temperature ?? 0.2,
    maxTokens: row?.max_tokens ?? 500,
    smallModel: row?.small_model !== 0,
    pocketPort: row?.pocket_port ?? 8080,
  };
}

export async function saveAiSettings(db: SQLiteDatabase, settings: AiSettings): Promise<void> {
  await db.runAsync(
    `INSERT INTO ai_settings
      (id, provider, base_url, model, temperature, max_tokens, small_model, pocket_port, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       provider = excluded.provider,
       base_url = excluded.base_url,
       model = excluded.model,
       temperature = excluded.temperature,
       max_tokens = excluded.max_tokens,
       small_model = excluded.small_model,
       pocket_port = excluded.pocket_port,
       updated_at = excluded.updated_at`,
    settings.provider,
    settings.baseUrl,
    settings.model,
    settings.temperature,
    settings.maxTokens,
    settings.smallModel ? 1 : 0,
    settings.pocketPort,
    new Date().toISOString()
  );
}
