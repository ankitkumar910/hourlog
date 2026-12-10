import { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import {
  AiSettings, Category, DEFAULT_CATEGORIES, deleteCategory, getAiSettings, getCategories,
  getChatMessages, getEntriesInRange, getPreference, saveAiSettings, saveCategory as saveCategoryRecord, setPreference
} from '../../src/database';
import { getDailySummary } from '../../src/database';
import { fetchAvailableModels, getApiKey, setApiKey, testConnection } from '../../src/ai';
import { exportHourLog } from '../../src/export';
import { requestNotificationPermission, scheduleCheckIns, scheduleTestNotification, sendTestNotificationNow } from '../../src/notifications';

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [categoryModal, setCategoryModal] = useState(false);
  const [editing, setEditing] = useState<Category>();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('✨');
  const [color, setColor] = useState('#718096');
  const [productive, setProductive] = useState(false);

  const [startHour, setStartHour] = useState('8');
  const [endHour, setEndHour] = useState('23');
  const [testMode, setTestMode] = useState(false);

  const [ai, setAi] = useState<AiSettings>({
    provider: 'none', baseUrl: '', model: '', temperature: 0.2,
    maxTokens: 500, smallModel: true, pocketPort: 8080,
  });
  const [apiKey, setApiKeyValue] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  const [exportStart, setExportStart] = useState('');
  const [exportEnd, setExportEnd] = useState('');
  const [includeSummary, setIncludeSummary] = useState(true);
  const [includeChat, setIncludeChat] = useState(false);
  const [exportFormat, setExportFormat] = useState<'csv' | 'txt'>('csv');

  const refresh = useCallback(async () => {
    setCategories(await getCategories(db));
    setStartHour(await getPreference(db, 'active_start', '8'));
    setEndHour(await getPreference(db, 'active_end', '23'));
    setTestMode((await getPreference(db, 'test_notifications', 'false')) === 'true');
    const savedAi = await getAiSettings(db);
    setAi(savedAi);
    setApiKeyValue((await getApiKey(savedAi.provider)) ?? '');
  }, [db]);

  useEffect(() => { void refresh(); }, [refresh]);

  const openEditor = (category?: Category) => {
    setEditing(category);
    setName(category?.name ?? '');
    setEmoji(category?.emoji ?? '✨');
    setColor(category?.color ?? '#718096');
    setProductive(category?.isProductive ?? false);
    setCategoryModal(true);
  };

  const saveCategory = async () => {
    if (!name.trim() || !emoji.trim()) {
      Alert.alert('Missing details', 'Enter both a name and emoji.');
      return;
    }
    await saveCategoryRecord(db, { id: editing?.id, name: name.trim(), emoji: emoji.trim(), color: color.trim(), isProductive: productive });
    setCategoryModal(false);
    await refresh();
  };

  const removeCategory = (category: Category) => {
    Alert.alert('Remove category?', `Remove ${category.name}? Existing entries keep their saved category details.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => { await deleteCategory(db, category.id); await refresh(); } },
    ]);
  };

  const saveNotifications = async () => {
    const start = Math.max(0, Math.min(23, Number(startHour) || 8));
    const end = Math.max(start, Math.min(23, Number(endHour) || 23));
    setStartHour(String(start));
    setEndHour(String(end));
    await setPreference(db, 'active_start', String(start));
    await setPreference(db, 'active_end', String(end));
    await setPreference(db, 'test_notifications', testMode ? 'true' : 'false');
    if (testMode) await scheduleTestNotification();
    else {
      const granted = await requestNotificationPermission();
      if (!granted) {
        Alert.alert('Notification permission needed', 'Enable notifications for HourLog in Android app settings.');
        return;
      }
      await scheduleCheckIns(start, end);
    }
    Alert.alert('Notifications saved', testMode ? 'Test notifications repeat every minute.' : `HourLog will check in from ${start}:00 to ${end}:00.`);
  };

  const saveAi = async () => {
    await saveAiSettings(db, ai);
    await setApiKey(ai.provider, apiKey);
    setStatus('AI settings saved.');
  };

  const testAi = async () => {
    await saveAiSettings(db, ai);
    await setApiKey(ai.provider, apiKey);
    setStatus('Testing connection…');
    try {
      setStatus(await testConnection(ai));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Connection failed.');
    }
  };

  const loadModels = async () => {
    await saveAiSettings(db, ai);
    await setApiKey(ai.provider, apiKey);
    setStatus('Loading models…');
    try {
      const found = await fetchAvailableModels(ai);
      setModels(found);
      setStatus(found.length ? `${found.length} models available.` : 'No models returned.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not load models.');
    }
  };

  const exportData = async () => {
    const today = new Date();
    const end = exportEnd || `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const start = exportStart || end;
    try {
      const entries = await getEntriesInRange(db, start, end);
      const chats = includeChat ? await getChatMessages(db, 200) : [];
      const summaries = [];
      for (const date of Array.from(new Set(entries.map((entry) => entry.date)))) {
        const summary = await getDailySummary(db, date);
        if (summary) summaries.push(summary);
      }
      await exportHourLog(exportFormat, entries, summaries, chats, includeSummary, includeChat);
    } catch (error) {
      Alert.alert('Could not export', error instanceof Error ? error.message : 'Please try again.');
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Settings</Text>
        <Text style={styles.sectionTitle}>Categories</Text>
        {categories.map((category) => (
          <View key={category.id} style={[styles.categoryRow, { borderLeftColor: category.color }]}>
            <Text style={styles.categoryEmoji}>{category.emoji}</Text>
            <View style={styles.categoryCopy}><Text style={styles.categoryName}>{category.name}</Text><Text style={styles.categoryMeta}>{category.isProductive ? 'Productive' : 'Not productive'}</Text></View>
            <Pressable onPress={() => openEditor(category)} style={styles.smallButton}><Text style={styles.editText}>Edit</Text></Pressable>
            <Pressable onPress={() => removeCategory(category)} style={styles.smallButton}><Text style={styles.deleteText}>Remove</Text></Pressable>
          </View>
        ))}
        <Pressable onPress={() => openEditor()} style={styles.addButton}><Text style={styles.addText}>+ Add category</Text></Pressable>

        <Text style={styles.sectionTitle}>Notifications</Text>
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Active hours</Text>
          <View style={styles.inline}>
            <TextInput value={startHour} onChangeText={setStartHour} keyboardType="number-pad" placeholder="8" style={styles.shortInput} />
            <Text style={styles.toText}>to</Text>
            <TextInput value={endHour} onChangeText={setEndHour} keyboardType="number-pad" placeholder="23" style={styles.shortInput} />
          </View>
          <View style={styles.switchRow}><View><Text style={styles.switchTitle}>Test mode</Text><Text style={styles.switchHint}>A check-in every minute</Text></View><Switch value={testMode} onValueChange={setTestMode} trackColor={{ true: '#6C63FF' }} /></View>
          <Pressable onPress={() => void saveNotifications()} style={styles.saveButton}><Text style={styles.saveText}>Save notification schedule</Text></Pressable>
          <Pressable onPress={() => void sendTestNotificationNow()} style={styles.secondaryButton}><Text style={styles.secondaryText}>Send test notification now</Text></Pressable>
          <Text style={styles.notice}>Inline notification replies depend on Android native support. The quick actions use standard Expo notifications; text replies can be entered in the app. Manufacturer battery restrictions may delay reminders.</Text>
        </View>

        <Text style={styles.sectionTitle}>AI provider</Text>
        <View style={styles.card}>
          <View style={styles.providerRow}>
            {(['none', 'gemini', 'ollama', 'pocketpal', 'custom'] as const).map((provider) => (
              <Pressable key={provider} onPress={() => void (async () => { setAi({ ...ai, provider }); setApiKeyValue((await getApiKey(provider)) ?? ''); })()} style={[styles.providerChip, ai.provider === provider && styles.providerChipActive]}>
                <Text style={[styles.providerText, ai.provider === provider && styles.providerTextActive]}>{provider === 'pocketpal' ? 'PocketPal' : provider === 'custom' ? 'Custom' : provider[0].toUpperCase() + provider.slice(1)}</Text>
              </Pressable>
            ))}
          </View>
          {ai.provider !== 'none' ? <>
            {ai.provider !== 'gemini' ? <><Text style={styles.fieldLabel}>{ai.provider === 'pocketpal' ? 'PocketPal port' : 'Base URL'}</Text>{ai.provider === 'pocketpal'
              ? <TextInput value={String(ai.pocketPort)} onChangeText={(value) => setAi({ ...ai, pocketPort: Number(value) || 8080 })} keyboardType="number-pad" style={styles.input} />
              : <TextInput value={ai.baseUrl} onChangeText={(value) => setAi({ ...ai, baseUrl: value })} placeholder="http://192.168.1.20:11434/v1" autoCapitalize="none" style={styles.input} />}</> : null}
            <Text style={styles.fieldLabel}>API key (stored securely)</Text><TextInput value={apiKey} onChangeText={setApiKeyValue} secureTextEntry placeholder="Optional" style={styles.input} />
            {ai.provider === 'gemini' ? <Text style={styles.warning}>Your activity data will be sent to Google when you use Gemini.</Text> : ai.provider !== 'ollama' ? <Text style={styles.warning}>Your activity data may be sent to the configured server.</Text> : null}
            <Text style={styles.fieldLabel}>Model</Text>
            {models.length ? <ScrollView horizontal style={styles.modelList}>{models.map((model) => <Pressable key={model} onPress={() => setAi({ ...ai, model })} style={[styles.providerChip, ai.model === model && styles.providerChipActive]}><Text style={styles.providerText}>{model}</Text></Pressable>)}</ScrollView> : null}
            <TextInput value={ai.model} onChangeText={(value) => setAi({ ...ai, model: value })} placeholder="Model name" style={styles.input} />
            <View style={styles.switchRow}><View><Text style={styles.switchTitle}>Small Model Mode</Text><Text style={styles.switchHint}>Send statistics only, not raw entries</Text></View><Switch value={ai.smallModel} onValueChange={(value) => setAi({ ...ai, smallModel: value })} trackColor={{ true: '#6C63FF' }} /></View>
            <View style={styles.inline}><TextInput value={String(ai.temperature)} onChangeText={(value) => setAi({ ...ai, temperature: Number(value) || 0 })} keyboardType="decimal-pad" style={styles.shortInput} /><Text style={styles.toText}>temperature</Text><TextInput value={String(ai.maxTokens)} onChangeText={(value) => setAi({ ...ai, maxTokens: Number(value) || 500 })} keyboardType="number-pad" style={[styles.shortInput, { width: 100 }]} /><Text style={styles.toText}>max</Text></View>
            <Pressable onPress={() => void testAi()} style={styles.saveButton}><Text style={styles.saveText}>Test connection</Text></Pressable>
            <Pressable onPress={() => void loadModels()} style={styles.secondaryButton}><Text style={styles.secondaryText}>Fetch available models</Text></Pressable>
            <Pressable onPress={() => void saveAi()} style={styles.secondaryButton}><Text style={styles.secondaryText}>Save AI settings</Text></Pressable>
          </> : null}
          {status ? <Text style={styles.status}>{status}</Text> : null}
        </View>

        <Text style={styles.sectionTitle}>Export</Text>
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Date range (YYYY-MM-DD)</Text>
          <View style={styles.inline}><TextInput value={exportStart} onChangeText={setExportStart} placeholder="Start" style={styles.shortInputWide} /><Text style={styles.toText}>to</Text><TextInput value={exportEnd} onChangeText={setExportEnd} placeholder="End" style={styles.shortInputWide} /></View>
          <View style={styles.switchRow}><Text style={styles.switchTitle}>Include AI summaries</Text><Switch value={includeSummary} onValueChange={setIncludeSummary} /></View>
          <View style={styles.switchRow}><Text style={styles.switchTitle}>Include chat history</Text><Switch value={includeChat} onValueChange={setIncludeChat} /></View>
          <View style={styles.inline}>
            <Pressable onPress={() => setExportFormat('csv')} style={[styles.providerChip, exportFormat === 'csv' && styles.providerChipActive]}><Text style={[styles.providerText, exportFormat === 'csv' && styles.providerTextActive]}>CSV</Text></Pressable>
            <Pressable onPress={() => setExportFormat('txt')} style={[styles.providerChip, exportFormat === 'txt' && styles.providerChipActive]}><Text style={[styles.providerText, exportFormat === 'txt' && styles.providerTextActive]}>TXT</Text></Pressable>
          </View>
          <Pressable onPress={() => void exportData()} style={styles.saveButton}><Text style={styles.saveText}>Export {exportFormat.toUpperCase()}</Text></Pressable>
        </View>
      </ScrollView>

      <Modal visible={categoryModal} transparent animationType="slide" onRequestClose={() => setCategoryModal(false)}>
        <View style={styles.modalBackdrop}><View style={styles.modalCard}>
          <Text style={styles.modalTitle}>{editing ? 'Edit category' : 'New category'}</Text>
          <Text style={styles.fieldLabel}>Name</Text><TextInput value={name} onChangeText={setName} maxLength={40} style={styles.input} />
          <Text style={styles.fieldLabel}>Emoji</Text><TextInput value={emoji} onChangeText={setEmoji} maxLength={8} style={styles.input} />
          <Text style={styles.fieldLabel}>Color</Text>
          <View style={styles.colorRow}>{['#6C63FF', '#188C75', '#E58B35', '#718096', '#E74C6F', '#3A86FF'].map((item) => <Pressable key={item} onPress={() => setColor(item)} style={[styles.colorDot, { backgroundColor: item }, color === item && styles.colorDotActive]} />)}</View>
          <View style={styles.switchRow}><Text style={styles.switchTitle}>Count as productive</Text><Switch value={productive} onValueChange={setProductive} trackColor={{ true: '#6C63FF' }} /></View>
          <Pressable onPress={() => void saveCategory()} style={styles.saveButton}><Text style={styles.saveText}>Save category</Text></Pressable>
          <Pressable onPress={() => setCategoryModal(false)} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable>
        </View></View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F7FB' }, content: { padding: 20, paddingBottom: 40 },
  title: { color: '#18202D', fontSize: 34, fontWeight: '800', marginTop: 8, marginBottom: 22 }, sectionTitle: { color: '#18202D', fontSize: 19, fontWeight: '700', marginTop: 18, marginBottom: 8 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16 }, categoryRow: { minHeight: 64, backgroundColor: '#FFFFFF', borderRadius: 14, borderLeftWidth: 4, paddingHorizontal: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center' },
  categoryEmoji: { fontSize: 21, width: 34 }, categoryCopy: { flex: 1 }, categoryName: { color: '#202838', fontWeight: '700' }, categoryMeta: { color: '#737C8D', fontSize: 11, marginTop: 2 },
  smallButton: { paddingHorizontal: 8, paddingVertical: 8 }, editText: { color: '#6C63FF', fontWeight: '700', fontSize: 12 }, deleteText: { color: '#C84A4A', fontWeight: '700', fontSize: 12 },
  addButton: { borderWidth: 1, borderColor: '#CFCDFE', borderRadius: 14, alignItems: 'center', paddingVertical: 13, marginTop: 4, backgroundColor: '#F0F0FF' }, addText: { color: '#6C63FF', fontWeight: '800' },
  fieldLabel: { color: '#374151', fontSize: 13, fontWeight: '700', marginBottom: 7, marginTop: 8 }, inline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  shortInput: { width: 72, height: 44, borderWidth: 1, borderColor: '#E5E7EF', borderRadius: 12, paddingHorizontal: 10, color: '#18202D' }, shortInputWide: { flex: 1, height: 44, borderWidth: 1, borderColor: '#E5E7EF', borderRadius: 12, paddingHorizontal: 10, color: '#18202D' }, toText: { color: '#737C8D' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 10 }, switchTitle: { color: '#374151', fontWeight: '700' }, switchHint: { color: '#737C8D', fontSize: 11, marginTop: 2 },
  saveButton: { backgroundColor: '#6C63FF', borderRadius: 14, alignItems: 'center', paddingVertical: 14, marginTop: 8 }, saveText: { color: '#FFFFFF', fontWeight: '800' },
  secondaryButton: { borderWidth: 1, borderColor: '#DCDEF0', borderRadius: 14, alignItems: 'center', paddingVertical: 12, marginTop: 8 }, secondaryText: { color: '#6C63FF', fontWeight: '700' },
  notice: { color: '#737C8D', fontSize: 11, lineHeight: 16, marginTop: 10 }, input: { height: 46, borderWidth: 1, borderColor: '#E5E7EF', borderRadius: 12, paddingHorizontal: 12, marginBottom: 8, color: '#18202D' },
  providerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, providerChip: { borderWidth: 1, borderColor: '#E5E7EF', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 9, marginBottom: 7 }, providerChipActive: { borderColor: '#6C63FF', backgroundColor: '#F0F0FF' }, providerText: { color: '#374151', fontSize: 12 }, providerTextActive: { color: '#6C63FF', fontWeight: '700' },
  warning: { color: '#A35B20', backgroundColor: '#FFF7EB', borderRadius: 10, padding: 10, marginTop: 4, lineHeight: 17, fontSize: 12 }, status: { color: '#4B5563', marginTop: 10, lineHeight: 17 }, modelList: { maxHeight: 44, marginBottom: 4 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20,25,38,0.38)' }, modalCard: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 22 },
  modalTitle: { color: '#18202D', fontSize: 24, fontWeight: '800', marginBottom: 12 }, colorRow: { flexDirection: 'row', gap: 10, marginBottom: 16 }, colorDot: { width: 34, height: 34, borderRadius: 17 }, colorDotActive: { borderWidth: 3, borderColor: '#18202D' },
  cancelButton: { alignItems: 'center', paddingVertical: 12 }, cancelText: { color: '#737C8D', fontWeight: '600' },
});
