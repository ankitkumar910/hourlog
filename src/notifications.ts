import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { Category } from './database';
import { getCategories, recordNoResponse, saveEntry } from './database';

export const CHECKIN_CATEGORY = 'hourlog_checkin';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function registerNotificationCategories(categories: Category[]): Promise<void> {
  await Notifications.setNotificationCategoryAsync(
    CHECKIN_CATEGORY,
    categories.slice(0, 4).map((category) => ({
      identifier: `category:${category.id}`,
      buttonTitle: `${category.emoji} ${category.name}`,
      options: { opensAppToForeground: false },
    })),
  );
}

export async function requestNotificationPermission(): Promise<boolean> {
  await Notifications.setNotificationChannelAsync('hourlog-checkins', {
    name: 'Hourly check-ins',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
  });
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || current.status === 'granted') return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted || requested.status === 'granted';
}

export async function scheduleCheckIns(startHour: number, endHour: number): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (let hour = startHour; hour <= endHour; hour += 1) {
    await Notifications.scheduleNotificationAsync({
      identifier: `hourlog-${hour}`,
      content: {
        title: 'HourLog',
        body: 'What did you do in the last hour?',
        categoryIdentifier: CHECKIN_CATEGORY,
        data: { hour, date: '' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute: 0,
      },
    });
  }
}

export async function scheduleTestNotification(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'HourLog test',
      body: 'What did you do in the last hour?',
      categoryIdentifier: CHECKIN_CATEGORY,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 60,
      repeats: true,
    },
  });
}

export async function sendTestNotificationNow(): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'HourLog test',
      body: 'What did you do in the last hour?',
      categoryIdentifier: CHECKIN_CATEGORY,
    },
    trigger: null,
  });
}

export async function handleNotificationResponse(
  db: SQLiteDatabase,
  response: Notifications.NotificationResponse
): Promise<void> {
  const identifier = response.actionIdentifier;
  if (!identifier.startsWith('category:')) return;
  const categoryId = identifier.slice('category:'.length);
  const categories = await getCategories(db);
  const category = categories.find((item) => item.id === categoryId);
  if (!category) return;
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const hour = now.getHours();
  await saveEntry(db, { date, hour, category, note: response.userText ?? '' });
}

export async function markPastActiveHours(db: SQLiteDatabase, startHour: number, endHour: number): Promise<void> {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  for (let hour = startHour; hour <= Math.min(endHour, now.getHours()); hour += 1) {
    await recordNoResponse(db, date, hour);
  }
}
