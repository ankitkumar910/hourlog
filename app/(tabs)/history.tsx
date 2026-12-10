import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { getDailySummary, getEntriesInRange, type HourEntry, type DailySummary } from '../../src/database';
import { dateKey } from '../../src/stats';

export default function HistoryScreen() {
  const db = useSQLiteContext();
  const [entries, setEntries] = useState<HourEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState('');
  const [summary, setSummary] = useState<DailySummary | null>(null);
  const [modalVisible, setModalVisible] = useState(false);

  const refresh = useCallback(async () => {
    const end = dateKey(new Date());
    const start = new Date();
    start.setDate(start.getDate() - 89);
    const startKey = dateKey(start);
    setEntries(await getEntriesInRange(db, startKey, end));
  }, [db]);

  useEffect(() => { void refresh(); }, [refresh]);

  const openDay = async (date: string) => {
    setSelectedDate(date);
    setSummary(await getDailySummary(db, date));
    setModalVisible(true);
  };

  const dates = Array.from(new Set(entries.map((entry) => entry.date))).sort().reverse();

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>History</Text>
        <Text style={styles.subtitle}>Review previous days.</Text>
        {dates.length ? dates.map((date) => {
          const dayEntries = entries.filter((entry) => entry.date === date);
          return (
            <Pressable key={date} onPress={() => void openDay(date)} style={styles.dayRow}>
              <View style={styles.dateBlock}><Text style={styles.dateDay}>{date.slice(-2)}</Text><Text style={styles.dateMonth}>{date.slice(0, 7)}</Text></View>
              <View style={styles.dayCopy}><Text style={styles.dayTitle}>{dayEntries.length} hours logged</Text><Text style={styles.dayHint}>Tap to view the day</Text></View><Text style={styles.chevron}>›</Text>
            </Pressable>
          );
        }) : <View style={styles.emptyCard}><Text style={styles.emptyEmoji}>🗓️</Text><Text style={styles.emptyTitle}>No history yet</Text><Text style={styles.emptyText}>Saved hourly entries will appear here.</Text></View>}
      </ScrollView>
      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalBackdrop}><View style={styles.modalCard}>
          <Text style={styles.modalTitle}>{selectedDate}</Text>
          {summary ? <View style={styles.summaryBox}><Text style={styles.summaryLabel}>AI summary</Text><Text style={styles.summaryText}>{summary.aiSummaryText}</Text></View> : null}
          <ScrollView style={{ maxHeight: 420 }}>
            {entries.filter((entry) => entry.date === selectedDate).sort((a, b) => a.hour - b.hour).map((entry) => (
              <View key={entry.id} style={[styles.entryRow, { borderLeftColor: entry.color }]}>
                <Text style={styles.entryEmoji}>{entry.emoji}</Text><View style={{ flex: 1 }}><Text style={styles.entryTitle}>{entry.categoryName}</Text>{entry.note ? <Text style={styles.entryNote}>{entry.note}</Text> : null}</View><Text style={styles.entryHour}>{entry.hour}:00</Text>
              </View>
            ))}
          </ScrollView>
          <Pressable onPress={() => setModalVisible(false)} style={styles.closeButton}><Text style={styles.closeText}>Close</Text></Pressable>
        </View></View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F7FB' }, content: { padding: 20, paddingBottom: 40 },
  title: { color: '#18202D', fontSize: 34, fontWeight: '800', marginTop: 8 }, subtitle: { color: '#737C8D', marginTop: 4, marginBottom: 18 },
  dayRow: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center' }, dateBlock: { width: 54, height: 54, borderRadius: 12, backgroundColor: '#F0F0FF', alignItems: 'center', justifyContent: 'center' }, dateDay: { color: '#6C63FF', fontSize: 18, fontWeight: '800' }, dateMonth: { color: '#737C8D', fontSize: 9 }, dayCopy: { flex: 1, marginLeft: 12 }, dayTitle: { color: '#202838', fontWeight: '700' }, dayHint: { color: '#737C8D', fontSize: 11, marginTop: 3 }, chevron: { color: '#A3AAB7', fontSize: 24 },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 24, alignItems: 'center' }, emptyEmoji: { fontSize: 34 }, emptyTitle: { color: '#18202D', fontSize: 17, fontWeight: '700', marginTop: 8 }, emptyText: { color: '#737C8D', marginTop: 5 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20,25,38,0.38)' }, modalCard: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, maxHeight: '82%' }, modalTitle: { color: '#18202D', fontSize: 24, fontWeight: '800', marginBottom: 12 },
  summaryBox: { backgroundColor: '#F0F0FF', borderRadius: 14, padding: 12, marginBottom: 10 }, summaryLabel: { color: '#6C63FF', fontSize: 10, fontWeight: '800', letterSpacing: 1 }, summaryText: { color: '#374151', lineHeight: 19, marginTop: 5 },
  entryRow: { borderLeftWidth: 4, backgroundColor: '#F8F9FC', borderRadius: 12, padding: 10, marginBottom: 7, flexDirection: 'row', alignItems: 'center' }, entryEmoji: { width: 34, fontSize: 18 }, entryTitle: { color: '#202838', fontWeight: '700', fontSize: 13 }, entryNote: { color: '#737C8D', fontSize: 11, marginTop: 2 }, entryHour: { color: '#737C8D', fontSize: 11 },
  closeButton: { alignItems: 'center', paddingVertical: 12, marginTop: 4 }, closeText: { color: '#6C63FF', fontWeight: '700' },
});
