import type { HourEntry } from './database';

export type CategoryTotal = {
  categoryId: string;
  name: string;
  emoji: string;
  color: string;
  hours: number;
  percentage: number;
};

export type Stats = {
  trackedHours: number;
  missedHours: number;
  categoryTotals: CategoryTotal[];
  hourPatterns: Array<{ hour: number; categoryName: string; count: number }>;
  weekdayHours: number;
  weekendHours: number;
  longestProductivePeriod: number;
  dayTrends: Array<{ date: string; categoryId: string; categoryName: string; hours: number }>;
};

export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function startDateForRange(days: number, today: Date = new Date()): string {
  const start = new Date(today);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  return dateKey(start);
}

export function calculateStats(entries: HourEntry[], startDate: string, endDate: string): Stats {
  const activeEntries = entries.filter((entry) => entry.date >= startDate && entry.date <= endDate);
  const recordedEntries = activeEntries.filter((entry) => entry.categoryId !== 'no_response');
  const categoryMap = new Map<string, { name: string; emoji: string; color: string; hours: number }>();

  for (const entry of recordedEntries) {
    const current = categoryMap.get(entry.categoryId) ?? {
      name: entry.categoryName,
      emoji: entry.emoji,
      color: entry.color,
      hours: 0,
    };
    current.hours += 1;
    categoryMap.set(entry.categoryId, current);
  }

  const trackedHours = recordedEntries.length;
  const categoryTotals: CategoryTotal[] = Array.from(categoryMap.entries()).map(([categoryId, value]) => ({
    categoryId,
    name: value.name,
    emoji: value.emoji,
    color: value.color,
    hours: value.hours,
    percentage: trackedHours ? Math.round(value.hours / trackedHours * 100) : 0,
  })).sort((a, b) => b.hours - a.hours);

  const hourPatterns: Stats['hourPatterns'] = [];
  for (let hour = 0; hour < 24; hour += 1) {
    const counts = new Map<string, { categoryName: string; count: number }>();
    for (const entry of recordedEntries.filter((item) => item.hour === hour)) {
      const current = counts.get(entry.categoryId) ?? { categoryName: entry.categoryName, count: 0 };
      current.count += 1;
      counts.set(entry.categoryId, current);
    }
    const winner = Array.from(counts.values()).sort((a, b) => b.count - a.count)[0];
    if (winner) hourPatterns.push({ hour, categoryName: winner.categoryName, count: winner.count });
  }

  let weekdayHours = 0;
  let weekendHours = 0;
  for (const entry of recordedEntries) {
    const day = new Date(`${entry.date}T12:00:00`).getDay();
    if (day === 0 || day === 6) weekendHours += 1;
    else weekdayHours += 1;
  }

  const productiveEntries = activeEntries
    .filter((entry) => entry.categoryId === 'study' || entry.categoryId === 'coding')
    .sort((a, b) => `${a.date}-${String(a.hour).padStart(2, '0')}`.localeCompare(`${b.date}-${String(b.hour).padStart(2, '0')}`));
  let longest = 0;
  let current = 0;
  let previousKey = '';
  for (const entry of productiveEntries) {
    const key = `${entry.date}-${entry.hour}`;
    if (!previousKey) {
      current = 1;
    } else {
      const previous = productiveEntries[productiveEntries.indexOf(entry) - 1];
      const consecutive = previous.date === entry.date && entry.hour === previous.hour + 1;
      current = consecutive ? current + 1 : 1;
    }
    longest = Math.max(longest, current);
    previousKey = key;
  }

  const missedHours = activeEntries.filter((entry) => entry.categoryId === 'no_response').length;
  const dayTrends: Stats['dayTrends'] = [];
  const trendMap = new Map<string, Map<string, { name: string; hours: number }>>();
  for (const entry of activeEntries) {
    if (entry.categoryId === 'no_response') continue;
    const dateMap = trendMap.get(entry.date) ?? new Map();
    const value = dateMap.get(entry.categoryId) ?? { name: entry.categoryName, hours: 0 };
    value.hours += 1;
    dateMap.set(entry.categoryId, value);
    trendMap.set(entry.date, dateMap);
  }
  for (const [date, categories] of trendMap) {
    for (const [categoryId, value] of categories) {
      dayTrends.push({ date, categoryId, categoryName: value.name, hours: value.hours });
    }
  }

  return { trackedHours, missedHours, categoryTotals, hourPatterns, weekdayHours, weekendHours, longestProductivePeriod: longest, dayTrends };
}
