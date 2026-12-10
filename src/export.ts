import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import type { ChatMessage, DailySummary, HourEntry } from './database';

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export async function exportHourLog(
  format: 'csv' | 'txt',
  entries: HourEntry[],
  summaries: DailySummary[],
  chats: ChatMessage[],
  includeSummaries: boolean,
  includeChats: boolean
): Promise<void> {
  let content: string;
  let extension: 'csv' | 'txt';

  if (format === 'csv') {
    const rows: Array<Array<string | number>> = [['date', 'hour', 'category', 'note']];
    for (const entry of entries) rows.push([entry.date, entry.hour, entry.categoryName, entry.note]);
    content = rows.map((row) => row.map(csvCell).join(',')).join('\n');
    extension = 'csv';
  } else {
    const lines = ['HourLog export', ''];
    const byDate = new Map<string, HourEntry[]>();
    for (const entry of entries) {
      const dateEntries = byDate.get(entry.date) ?? [];
      dateEntries.push(entry);
      byDate.set(entry.date, dateEntries);
    }
    for (const [date, dateEntries] of byDate) {
      lines.push(date, '-'.repeat(date.length));
      for (const entry of dateEntries.sort((a, b) => a.hour - b.hour)) {
        lines.push(`${String(entry.hour).padStart(2, '0')}:00  ${entry.categoryName}${entry.note ? ` — ${entry.note}` : ''}`);
      }
      if (includeSummaries) {
        const summary = summaries.find((item) => item.date === date);
        if (summary) lines.push('', 'AI summary:', summary.aiSummaryText);
      }
      lines.push('');
    }
    if (includeChats && chats.length) {
      lines.push('Chat history', '------------');
      for (const message of chats) lines.push(`${message.role === 'user' ? 'You' : 'HourLog'}: ${message.content}`);
    }
    content = lines.join('\n');
    extension = 'txt';
  }

  const fileUri = `${FileSystem.cacheDirectory}hourlog-export-${Date.now()}.${extension}`;
  await FileSystem.writeAsStringAsync(fileUri, content, { encoding: FileSystem.EncodingType.UTF8 });
  if (!(await Sharing.isAvailableAsync())) throw new Error('Android sharing is not available.');
  await Sharing.shareAsync(fileUri, {
    mimeType: format === 'csv' ? 'text/csv' : 'text/plain',
    dialogTitle: 'Export HourLog',
  });
}
