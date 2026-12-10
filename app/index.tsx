import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet,
  Text, TextInput, View
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSQLiteContext } from 'expo-sqlite';
import {
  Category, DEFAULT_CATEGORIES, getCategories, getEntriesForDate, HourEntry, saveEntry
} from '../src/database';

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatHour(hour: number): string {
  const suffix = hour < 12 ? 'AM' : 'PM';
  return `${hour % 12 || 12}:00 ${suffix}`;
}

export default function TodayScreen() {
  const db = useSQLiteContext();
  const today = useMemo(() => localDateKey(new Date()), []);
  const [entries, setEntries] = useState<HourEntry[]>([]);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedHour, setSelectedHour] = useState(new Date().getHours());
  const [selectedCategoryId, setSelectedCategoryId] = useState(DEFAULT_CATEGORIES[0].id);
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState<HourEntry | undefined>();
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [savedEntries, savedCategories] = await Promise.all([
        getEntriesForDate(db, today), getCategories(db)
      ]);
      setEntries(savedEntries);
      setCategories(savedCategories);
    } catch {
      Alert.alert('Could not load HourLog', 'Please close and reopen the app. Your saved entries are kept on this device.');
    } finally {
      setLoading(false);
    }
  }, [db, today]);

  useEffect(() => { void refresh(); }, [refresh]);

  const openEditor = (hour: number, entry?: HourEntry) => {
    setEditing(entry);
    setSelectedHour(hour);
    setSelectedCategoryId(entry?.categoryId ?? categories[0]?.id ?? DEFAULT_CATEGORIES[0].id);
    setNote(entry?.note ?? '');
    setModalVisible(true);
  };

  const onSave = async () => {
    const category = categories.find((item) => item.id === selectedCategoryId);
    if (!category) {
      Alert.alert('Choose a category', 'Select a category before saving this hour.');
      return;
    }
    setSaving(true);
    try {
      await saveEntry(db, { date: today, hour: selectedHour, category, note }, editing);
      setModalVisible(false);
      await refresh();
    } catch {
      Alert.alert('Could not save entry', 'Please try again. Your existing data has not been deleted.');
    } finally {
      setSaving(false);
    }
  };

  const productiveHours = entries.filter((entry) =>
    categories.find((category) => category.id === entry.categoryId)?.isProductive
  ).length;

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>YOUR DAY, ONE HOUR AT A TIME</Text>
        <Text style={styles.title}>Today</Text>
        <Text style={styles.date}>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
        <View style={styles.summaryCard}>
          <View style={styles.statBlock}><Text style={styles.statValue}>{entries.length}</Text><Text style={styles.statLabel}>hours logged</Text></View>
          <View style={styles.statDivider} />
          <View style={styles.statBlock}><Text style={styles.statValue}>{productiveHours}</Text><Text style={styles.statLabel}>study + coding</Text></View>
          <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${Math.min((entries.length / 16) * 100, 100)}%` }]} /></View>
          <Text style={styles.progressCaption}>Your logged hours today</Text>
        </View>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Hourly timeline</Text>
          <Text style={styles.sectionHint}>Tap an hour to log or edit</Text>
        </View>
        {loading ? <ActivityIndicator color="#6C63FF" style={styles.loader} /> : null}
        {!loading && entries.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyEmoji}>🕒</Text><Text style={styles.emptyTitle}>A fresh start</Text>
            <Text style={styles.emptyText}>Add what you’ve been doing. Your activity stays on this device.</Text>
          </View>
        ) : null}
        {Array.from({ length: 24 }, (_, hour) => {
          const entry = entries.find((item) => item.hour === hour);
          return (
            <Pressable key={hour} style={styles.hourRow} onPress={() => openEditor(hour, entry)}>
              <Text style={styles.hourLabel}>{formatHour(hour)}</Text>
              {entry ? (
                <View style={[styles.entryCard, { borderLeftColor: entry.color }]}>
                  <Text style={styles.entryEmoji}>{entry.emoji}</Text>
                  <View style={styles.entryCopy}><Text style={styles.entryTitle}>{entry.categoryName}</Text>
                    {entry.note ? <Text style={styles.entryNote} numberOfLines={2}>{entry.note}</Text> : null}
                  </View><Text style={styles.chevron}>›</Text>
                </View>
              ) : <View style={styles.emptyHour}><Text style={styles.emptyHourText}>＋ Add activity</Text></View>}
            </Pressable>
          );
        })}
      </ScrollView>
      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalBackdrop}><View style={styles.modalCard}>
          <View style={styles.modalHandle} />
          <Text style={styles.modalEyebrow}>{editing ? 'EDIT ENTRY' : 'NEW ENTRY'}</Text>
          <Text style={styles.modalTitle}>{formatHour(selectedHour)}</Text>
          <Text style={styles.fieldLabel}>What did you do?</Text>
          <View style={styles.categoryGrid}>{categories.map((category) => {
            const active = selectedCategoryId === category.id;
            return <Pressable key={category.id} onPress={() => setSelectedCategoryId(category.id)}
              style={[styles.categoryChip, active && { borderColor: category.color, backgroundColor: `${category.color}18` }]}>
              <Text>{category.emoji} {category.name}</Text>
            </Pressable>;
          })}</View>
          <Text style={styles.fieldLabel}>Note (optional)</Text>
          <TextInput value={note} onChangeText={setNote} placeholder="Add a little context…"
            placeholderTextColor="#9097A5" multiline maxLength={500} style={styles.noteInput} />
          <Pressable disabled={saving} onPress={() => void onSave()} style={[styles.saveButton, saving && styles.disabledButton]}>
            <Text style={styles.saveButtonText}>{saving ? 'Saving…' : 'Save entry'}</Text>
          </Pressable>
          <Pressable onPress={() => setModalVisible(false)} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable>
        </View></View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F7FB' }, content: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 36 },
  eyebrow: { color: '#6C63FF', fontSize: 11, letterSpacing: 1.4, fontWeight: '800' },
  title: { color: '#18202D', fontSize: 34, fontWeight: '800', marginTop: 8 }, date: { color: '#737C8D', fontSize: 15, marginTop: 4, marginBottom: 20 },
  summaryCard: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 18, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', shadowColor: '#1C2440', shadowOpacity: 0.05, shadowRadius: 14, elevation: 2 },
  statBlock: { width: '47%' }, statValue: { color: '#18202D', fontSize: 25, fontWeight: '800' }, statLabel: { color: '#737C8D', fontSize: 12, marginTop: 2 },
  statDivider: { width: 1, height: 38, backgroundColor: '#E8EAF0' }, progressTrack: { height: 7, backgroundColor: '#EEEFFD', borderRadius: 8, width: '100%', marginTop: 16, overflow: 'hidden' },
  progressFill: { height: 7, backgroundColor: '#6C63FF', borderRadius: 8 }, progressCaption: { color: '#737C8D', fontSize: 11, marginTop: 7 },
  sectionHeader: { marginTop: 26, marginBottom: 12 }, sectionTitle: { color: '#18202D', fontSize: 19, fontWeight: '700' }, sectionHint: { color: '#858D9C', fontSize: 12, marginTop: 3 },
  loader: { margin: 18 }, emptyCard: { backgroundColor: '#FFFFFF', padding: 20, borderRadius: 18, alignItems: 'center', marginBottom: 14 },
  emptyEmoji: { fontSize: 30, marginBottom: 8 }, emptyTitle: { fontSize: 16, fontWeight: '700', color: '#18202D' },
  emptyText: { color: '#737C8D', textAlign: 'center', marginTop: 5, lineHeight: 19 }, hourRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12 },
  hourLabel: { color: '#737C8D', fontSize: 11, width: 63, fontWeight: '600' }, entryCard: { flex: 1, minHeight: 48, borderRadius: 13, backgroundColor: '#FFFFFF', borderLeftWidth: 4, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center' },
  entryEmoji: { fontSize: 19, marginRight: 10 }, entryCopy: { flex: 1 }, entryTitle: { color: '#202838', fontWeight: '700', fontSize: 13 }, entryNote: { color: '#737C8D', fontSize: 11, marginTop: 3 },
  chevron: { color: '#A3AAB7', fontSize: 24, marginLeft: 6 }, emptyHour: { flex: 1, height: 40, borderRadius: 12, borderWidth: 1, borderColor: '#E4E7EF', borderStyle: 'dashed', justifyContent: 'center', paddingHorizontal: 12 },
  emptyHourText: { color: '#98A0AF', fontSize: 12 }, modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20, 25, 38, 0.38)' },
  modalCard: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 22, paddingTop: 12, paddingBottom: 24 },
  modalHandle: { width: 38, height: 4, borderRadius: 4, backgroundColor: '#D8DBE4', alignSelf: 'center', marginBottom: 18 },
  modalEyebrow: { color: '#6C63FF', fontSize: 10, letterSpacing: 1.3, fontWeight: '800' }, modalTitle: { color: '#18202D', fontSize: 25, fontWeight: '800', marginTop: 5, marginBottom: 18 },
  fieldLabel: { color: '#374151', fontSize: 13, fontWeight: '700', marginBottom: 9 }, categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 17 },
  categoryChip: { borderWidth: 1, borderColor: '#E5E7EF', borderRadius: 13, paddingHorizontal: 12, paddingVertical: 10 },
  noteInput: { minHeight: 66, borderRadius: 13, borderWidth: 1, borderColor: '#E5E7EF', padding: 12, color: '#18202D', textAlignVertical: 'top', marginBottom: 16 },
  saveButton: { backgroundColor: '#6C63FF', borderRadius: 14, alignItems: 'center', paddingVertical: 14 }, disabledButton: { opacity: 0.6 },
  saveButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 }, cancelButton: { alignItems: 'center', paddingVertical: 12 }, cancelText: { color: '#737C8D', fontWeight: '600' }
});
