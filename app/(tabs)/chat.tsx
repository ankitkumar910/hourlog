import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import {
  clearChatMessages, getAiSettings, getChatMessages, getEntriesInRange,
  saveChatMessage, type ChatMessage
} from '../../src/database';
import { generateAiText } from '../../src/ai';
import { calculateStats, dateKey, startDateForRange } from '../../src/stats';

export default function ChatScreen() {
  const db = useSQLiteContext();
  const [range, setRange] = useState<1 | 7 | 30>(7);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamText, setStreamText] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  const refresh = useCallback(async () => {
    setMessages(await getChatMessages(db, 40));
  }, [db]);

  useEffect(() => { void refresh(); }, [refresh]);

  const send = async (textOverride?: string) => {
    const text = (textOverride ?? question).trim();
    if (!text || loading) return;
    setQuestion('');
    setLoading(true);
    setStreamText('');
    await saveChatMessage(db, 'user', text);
    await refresh();

    try {
      const settings = await getAiSettings(db);
      if (settings.provider === 'none') throw new Error('AI is disabled. Choose a provider in Settings.');
      const end = dateKey(new Date());
      const start = startDateForRange(range);
      const entries = await getEntriesInRange(db, start, end);
      const stats = calculateStats(entries, start, end);
      const dataContext = JSON.stringify({
        range: { start, end },
        trackedHours: stats.trackedHours,
        missedHours: stats.missedHours,
        categoryTotals: stats.categoryTotals,
        weekdayHours: stats.weekdayHours,
        weekendHours: stats.weekendHours,
        longestProductivePeriod: stats.longestProductivePeriod,
        hourPatterns: stats.hourPatterns,
        ...(settings.smallModel ? {} : { recentEntries: entries.slice(-100).map((entry) => ({ date: entry.date, hour: entry.hour, category: entry.categoryName, note: entry.note })) }),
      });
      const history = messages.slice(-12).map((message) => `${message.role === 'user' ? 'User' : 'Assistant'}: ${message.content}`).join('\n');
      abortRef.current = new AbortController();
      const answer = await generateAiText(
        settings,
        'Act as an honest, practical habit analyst. Answer only using the supplied data. Admit when data is insufficient. Give specific, small, realistic suggestions. Never invent numbers or imply missing data is zero activity.',
        `Question: ${text}\n\nComputed activity data:\n${dataContext}\n\nRecent conversation:\n${history || 'No previous messages.'}`,
        (chunk) => setStreamText((current) => current + chunk),
        abortRef.current.signal
      );
      await saveChatMessage(db, 'assistant', answer || 'I could not generate a response.');
      setStreamText('');
      await refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not generate a response.';
      await saveChatMessage(db, 'assistant', message);
      await refresh();
    } finally {
      abortRef.current = null;
      setLoading(false);
    }
  };

  const stop = () => abortRef.current?.abort();

  const clear = () => {
    Alert.alert('Clear conversation?', 'This removes local chat history.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: async () => { await clearChatMessages(db); await refresh(); } },
    ]);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>Chat</Text>
        <Pressable onPress={clear}><Text style={styles.clearText}>Clear</Text></Pressable>
      </View>
      <View style={styles.rangeRow}>
        {([1, 7, 30] as const).map((days) => <Pressable key={days} onPress={() => setRange(days)} style={[styles.rangeButton, range === days && styles.rangeActive]}><Text style={[styles.rangeText, range === days && styles.rangeTextActive]}>{days === 1 ? 'Today' : `${days} days`}</Text></Pressable>)}
      </View>
      {messages.length === 0 ? (
        <View style={styles.suggestions}>
          {['How much time did I spend coding this week?', 'When do I usually waste the most time?', 'Compare my last seven days.', 'What should I improve tomorrow?'].map((suggestion) => (
            <Pressable key={suggestion} onPress={() => void send(suggestion)} style={styles.suggestion}><Text style={styles.suggestionText}>{suggestion}</Text></Pressable>
          ))}
        </View>
      ) : null}
      <ScrollView ref={scrollRef} style={styles.messages} contentContainerStyle={{ paddingBottom: 12 }} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}>
        {messages.map((message) => (
          <View key={message.id} style={[styles.bubble, message.role === 'user' ? styles.userBubble : styles.assistantBubble]}>
            <Text style={[styles.bubbleText, message.role === 'user' && styles.userBubbleText]}>{message.content}</Text>
          </View>
        ))}
        {streamText ? <View style={[styles.bubble, styles.assistantBubble]}><Text style={styles.bubbleText}>{streamText}</Text></View> : null}
        {loading && !streamText ? <View style={styles.loadingRow}><ActivityIndicator color="#6C63FF" size="small" /><Text style={styles.loadingText}>Analyzing recorded data…</Text></View> : null}
      </ScrollView>
      <View style={styles.composer}>
        <TextInput value={question} onChangeText={setQuestion} placeholder="Ask about your activities…" placeholderTextColor="#9097A5" multiline style={styles.input} />
        {loading ? <Pressable onPress={stop} style={styles.stopButton}><Text style={styles.stopText}>Stop</Text></Pressable> : <Pressable onPress={() => void send()} disabled={!question.trim()} style={[styles.sendButton, !question.trim() && styles.sendDisabled]}><Text style={styles.sendText}>Send</Text></Pressable>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F7FB' }, header: { paddingHorizontal: 20, paddingTop: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, title: { color: '#18202D', fontSize: 34, fontWeight: '800' }, clearText: { color: '#C84A4A', fontWeight: '700' },
  rangeRow: { flexDirection: 'row', paddingHorizontal: 20, gap: 7, marginTop: 10, marginBottom: 8 }, rangeButton: { borderWidth: 1, borderColor: '#E5E7EF', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: '#FFFFFF' }, rangeActive: { borderColor: '#6C63FF', backgroundColor: '#F0F0FF' }, rangeText: { color: '#737C8D', fontSize: 12, fontWeight: '600' }, rangeTextActive: { color: '#6C63FF' },
  suggestions: { paddingHorizontal: 20, flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }, suggestion: { borderWidth: 1, borderColor: '#DDDFF0', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: '#FFFFFF' }, suggestionText: { color: '#4B5563', fontSize: 12 },
  messages: { flex: 1, paddingHorizontal: 20, paddingTop: 8 }, bubble: { maxWidth: '88%', borderRadius: 16, padding: 12, marginBottom: 8 }, userBubble: { alignSelf: 'flex-end', backgroundColor: '#6C63FF' }, assistantBubble: { alignSelf: 'flex-start', backgroundColor: '#FFFFFF' }, bubbleText: { color: '#374151', lineHeight: 19 }, userBubbleText: { color: '#FFFFFF' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }, loadingText: { color: '#737C8D', fontSize: 12 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: '#E8EAF0', backgroundColor: '#FFFFFF' }, input: { flex: 1, maxHeight: 100, minHeight: 44, borderWidth: 1, borderColor: '#E5E7EF', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, color: '#18202D' }, sendButton: { height: 44, borderRadius: 12, backgroundColor: '#6C63FF', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 }, sendDisabled: { opacity: 0.45 }, sendText: { color: '#FFFFFF', fontWeight: '800' }, stopButton: { height: 44, borderRadius: 12, backgroundColor: '#C84A4A', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 }, stopText: { color: '#FFFFFF', fontWeight: '800' },
});
