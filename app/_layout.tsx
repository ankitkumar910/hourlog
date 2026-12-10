import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import * as Notifications from 'expo-notifications';
import { migrateDbIfNeeded } from '../src/database';
import { getPreference } from '../src/database';
import { handleNotificationResponse, markPastActiveHours, registerNotificationCategories } from '../src/notifications';
import { getCategories } from '../src/database';

function NotificationBridge() {
  const db = useSQLiteContext();

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const categories = await getCategories(db);
      await registerNotificationCategories(categories);
      const start = Number(await getPreference(db, 'active_start', '8'));
      const end = Number(await getPreference(db, 'active_end', '23'));
      if (mounted) await markPastActiveHours(db, start, end);
    })();

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      void handleNotificationResponse(db, response);
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, [db]);

  return null;
}

export default function RootLayout() {
  return (
    <SQLiteProvider databaseName="hourlog.db" onInit={migrateDbIfNeeded}>
      <NotificationBridge />
      <Stack screenOptions={{ headerShown: false }} />
    </SQLiteProvider>
  );
}
