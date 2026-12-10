import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { getEntriesInRange } from '../../src/database';
import { calculateStats, dateKey, startDateForRange, type Stats } from '../../src/stats';

export default function InsightsScreen() {
  const db = useSQLiteContext();
  const [range, setRange] = useState<7 | 30>(7);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const end = dateKey(new Date());
    const start = startDateForRange(range);
    const entries = await getEntriesInRange(db, start, end);
    setStats(calculateStats(entries, start, end));
    setLoading(false);
  }, [db, range]);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Insights</Text>
      <View style={styles.rangeRow}>
        <Pressable onPress={() => setRange(7)} style={[styles.rangeButton, range === 7 && styles.rangeActive]}><Text style={[styles.rangeText, range === 7 && styles.rangeTextActive]}>Last 7 days</Text></Pressable>
        <Pressable onPress={() => setRange(30)} style={[styles.rangeButton, range === 30 && styles.rangeActive]}><Text style={[styles.rangeText, range === 30 && styles.rangeTextActive]}>Last 30 days</Text></Pressable>
      </View>
      {loading ? <ActivityIndicator color="#6C63FF" style={{ margin: 30 }} /> : stats ? <>
        <View style={styles.summaryRow}>
          <View style={styles.statCard}><Text style={styles.statValue}>{stats.trackedHours}</Text><Text style={styles.statLabel}>tracked hours</Text></View>
          <View style={styles.statCard}><Text style={styles.statValue}>{stats.missedHours}</Text><Text style={styles.statLabel}>no response</Text></View>
          <View style={styles.statCard}><Text style={styles.statValue}>{stats.longestProductivePeriod}h</Text><Text style={styles.statLabel}>best productive run</Text></View>
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Category hours</Text>
          {stats.categoryTotals.length ? stats.categoryTotals.map((item) => (
            <View key={item.categoryId} style={styles.barRow}>
              <View style={styles.barLabel}><Text style={styles.categoryName}>{item.emoji} {item.name}</Text><Text style={styles.categoryHours}>{item.hours}h · {item.percentage}%</Text></View>
              <View style={styles.barTrack}><View style={[styles.barFill, { width: `${item.percentage}%`, backgroundColor: item.color }]} /></View>
            </View>
          )) : <Text style={styles.emptyText}>No activity entries in this range.</Text>}
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Hour-of-day pattern</Text>
          <View style={styles.heatmap}>
            {Array.from({ length: 24 }, (_, hour) => {
              const pattern = stats.hourPatterns.find((item) => item.hour === hour);
              const opacity = pattern ? Math.min(0.25 + pattern.count * 0.18, 1) : 0.08;
              return <View key={hour} style={[styles.heatCell, { backgroundColor: `rgba(108,99,255,${opacity})` }]}><Text style={styles.heatText}>{hour}</Text></View>;
            })}
          </View>
          <Text style={styles.emptyText}>Darker cells indicate a more consistent recorded activity at that hour.</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Day-by-day trends</Text>
          {stats.dayTrends.length ? stats.dayTrends.slice(-30).map((item) => <Text key={`${item.date}-${item.categoryId}`} style={styles.trendLine}>{item.date}: {item.categoryName} — {item.hours}h</Text>) : <Text style={styles.emptyText}>No daily trend data yet.</Text>}
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Weekdays vs weekends</Text>
          <Text style={styles.comparisonText}>{stats.weekdayHours} weekday hours · {stats.weekendHours} weekend hours</Text>
        </View>
      </> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F7FB' }, content: { padding: 20, paddingBottom: 40 },
  title: { color: '#18202D', fontSize: 34, fontWeight: '800', marginTop: 8, marginBottom: 16 },
  rangeRow: { flexDirection: 'row', gap: 8, marginBottom: 14 }, rangeButton: { flex: 1, borderWidth: 1, borderColor: '#E5E7EF', borderRadius: 12, alignItems: 'center', paddingVertical: 10, backgroundColor: '#FFFFFF' }, rangeActive: { borderColor: '#6C63FF', backgroundColor: '#F0F0FF' }, rangeText: { color: '#737C8D', fontWeight: '600' }, rangeTextActive: { color: '#6C63FF' },
  summaryRow: { flexDirection: 'row', gap: 8 }, statCard: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 12 }, statValue: { color: '#18202D', fontSize: 21, fontWeight: '800' }, statLabel: { color: '#737C8D', fontSize: 10, marginTop: 3 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, marginTop: 12 }, cardTitle: { color: '#18202D', fontSize: 16, fontWeight: '700', marginBottom: 12 },
  barRow: { marginBottom: 12 }, barLabel: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }, categoryName: { color: '#374151', fontWeight: '600', fontSize: 12 }, categoryHours: { color: '#737C8D', fontSize: 11 }, barTrack: { height: 8, backgroundColor: '#EEEFFD', borderRadius: 6, overflow: 'hidden' }, barFill: { height: 8, borderRadius: 6 },
  emptyText: { color: '#737C8D', lineHeight: 18, fontSize: 12 }, heatmap: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 }, heatCell: { width: '13%', height: 34, borderRadius: 7, alignItems: 'center', justifyContent: 'center' }, heatText: { color: '#374151', fontSize: 9 }, trendLine: { color: '#4B5563', fontSize: 12, marginBottom: 5 }, comparisonText: { color: '#374151', fontWeight: '600' },
});
