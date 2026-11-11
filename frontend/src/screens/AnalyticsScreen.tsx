import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { transactionService } from '../services/transactionService';
import { CATEGORIES } from '../constants/categories';
import { COLORS, SHADOWS } from '../constants/theme';
import { formatCurrency } from '../utils/helpers';
import { mockStore } from '../services/mockDataStore';

export const AnalyticsScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalGiven: 0,
    totalReceived: 0,
    outstandingReceivable: 0,
    outstandingPayable: 0,
    netPosition: 0,
    totalSettledAmount: 0,
    categoryBreakdown: {} as Record<string, number>,
  });

  useEffect(() => {
    const loadAnalytics = async () => {
      try {
        setLoading(true);
        const { overall } = await transactionService.getDashboardSummary();
        const txs = await transactionService.getAllUserTransactions({ status: 'confirmed' });

        let given = 0;
        let received = 0;
        let settledAmt = 0;
        const catMap: Record<string, number> = {};

        txs.forEach(t => {
          const isGiven = t.manual_contact_id
            ? t.manual_contact_direction === 'GIVE'
            : t.payer_id === user?.id;

          const amt = Number(t.amount);
          if (t.type === 'SETTLEMENT') {
            settledAmt += amt;
          } else {
            if (isGiven) given += amt;
            else received += amt;

            catMap[t.category_id] = (catMap[t.category_id] || 0) + amt;
          }
        });

        setStats({
          totalGiven: given,
          totalReceived: received,
          outstandingReceivable: overall.totalReceivable,
          outstandingPayable: overall.totalPayable,
          netPosition: overall.netBalance,
          totalSettledAmount: settledAmt,
          categoryBreakdown: catMap,
        });
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };

    loadAnalytics();

    const unsubscribe = mockStore.subscribe(() => {
      loadAnalytics();
    });

    return () => {
      unsubscribe();
    };
  }, [user]);

  const totalVolume = stats.totalGiven + stats.totalReceived;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Navbar */}
      <View style={styles.navBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>Financial Analytics & Insights</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Net Position Card */}
          <View style={[styles.netCard, SHADOWS.md]}>
            <Text style={styles.netCardLabel}>OVERALL NET FINANCIAL POSITION</Text>
            <Text
              style={[
                styles.netCardAmount,
                { color: stats.netPosition >= 0 ? COLORS.receivable : COLORS.payable },
              ]}
            >
              {stats.netPosition >= 0 ? '+' : '-'} {formatCurrency(Math.abs(stats.netPosition))}
            </Text>
            <Text style={styles.netCardSub}>
              {stats.netPosition >= 0
                ? 'Your receivables exceed your payables'
                : 'Your payables exceed your receivables'}
            </Text>
          </View>

          {/* Grid of Key Stats */}
          <View style={styles.gridRow}>
            <View style={[styles.gridCard, SHADOWS.sm]}>
              <View style={[styles.iconCircle, { backgroundColor: '#DCFCE7' }]}>
                <Ionicons name="arrow-up" size={18} color="#166534" />
              </View>
              <Text style={styles.gridLabel}>Outstanding Receivable</Text>
              <Text style={[styles.gridAmount, { color: COLORS.receivable }]}>
                {formatCurrency(stats.outstandingReceivable)}
              </Text>
              <Text style={styles.gridSub}>People owe you</Text>
            </View>

            <View style={[styles.gridCard, SHADOWS.sm]}>
              <View style={[styles.iconCircle, { backgroundColor: '#FEE2E2' }]}>
                <Ionicons name="arrow-down" size={18} color="#991B1B" />
              </View>
              <Text style={styles.gridLabel}>Outstanding Payable</Text>
              <Text style={[styles.gridAmount, { color: COLORS.payable }]}>
                {formatCurrency(stats.outstandingPayable)}
              </Text>
              <Text style={styles.gridSub}>You owe people</Text>
            </View>
          </View>

          <View style={styles.gridRow}>
            <View style={[styles.gridCard, SHADOWS.sm]}>
              <View style={[styles.iconCircle, { backgroundColor: '#EFF6FF' }]}>
                <Ionicons name="swap-horizontal" size={18} color="#2563EB" />
              </View>
              <Text style={styles.gridLabel}>Total Money Given</Text>
              <Text style={styles.gridAmount}>{formatCurrency(stats.totalGiven)}</Text>
              <Text style={styles.gridSub}>All time lent</Text>
            </View>

            <View style={[styles.gridCard, SHADOWS.sm]}>
              <View style={[styles.iconCircle, { backgroundColor: '#F3E8FF' }]}>
                <Ionicons name="checkmark-done" size={18} color="#7C3AED" />
              </View>
              <Text style={styles.gridLabel}>Settled Debts Volume</Text>
              <Text style={styles.gridAmount}>{formatCurrency(stats.totalSettledAmount)}</Text>
              <Text style={styles.gridSub}>Paid & cleared</Text>
            </View>
          </View>

          {/* Cashflow Volume Bar */}
          <View style={[styles.cardSection, SHADOWS.sm]}>
            <Text style={styles.cardSectionTitle}>Total Cashflow Volume</Text>
            <View style={styles.volumeBar}>
              <View
                style={[
                  styles.volumeSegment,
                  {
                    flex: stats.totalGiven || 1,
                    backgroundColor: COLORS.receivable,
                    borderTopLeftRadius: 6,
                    borderBottomLeftRadius: 6,
                  },
                ]}
              />
              <View
                style={[
                  styles.volumeSegment,
                  {
                    flex: stats.totalReceived || 1,
                    backgroundColor: COLORS.payable,
                    borderTopRightRadius: 6,
                    borderBottomRightRadius: 6,
                  },
                ]}
              />
            </View>
            <View style={styles.volumeLegend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: COLORS.receivable }]} />
                <Text style={styles.legendText}>
                  Given: {totalVolume > 0 ? Math.round((stats.totalGiven / totalVolume) * 100) : 50}%
                </Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: COLORS.payable }]} />
                <Text style={styles.legendText}>
                  Received: {totalVolume > 0 ? Math.round((stats.totalReceived / totalVolume) * 100) : 50}%
                </Text>
              </View>
            </View>
          </View>

          {/* Category Breakdown */}
          <View style={[styles.cardSection, SHADOWS.sm]}>
            <Text style={styles.cardSectionTitle}>Volume by Category</Text>
            {CATEGORIES.map(cat => {
              const catAmount = stats.categoryBreakdown[cat.id] || 0;
              const pct = totalVolume > 0 ? Math.round((catAmount / totalVolume) * 100) : 0;
              return (
                <View key={cat.id} style={styles.catRow}>
                  <View style={styles.catMeta}>
                    <Ionicons name={cat.icon as any} size={16} color={cat.color} />
                    <Text style={styles.catName}>{cat.name}</Text>
                    <Text style={styles.catAmount}>{formatCurrency(catAmount)}</Text>
                  </View>
                  <View style={styles.progressBarBg}>
                    <View
                      style={[
                        styles.progressBarFill,
                        { width: `${Math.min(pct, 100)}%`, backgroundColor: cat.color },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardBorder,
  },
  backBtn: {
    padding: 6,
  },
  navTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 60,
  },
  netCard: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  netCardLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
  },
  netCardAmount: {
    fontSize: 32,
    fontWeight: '900',
    marginVertical: 6,
  },
  netCardSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  gridCard: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  gridLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  gridAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 4,
  },
  gridSub: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  cardSection: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  cardSectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 14,
  },
  volumeBar: {
    flexDirection: 'row',
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    marginBottom: 10,
  },
  volumeSegment: {
    height: '100%',
  },
  volumeLegend: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  catRow: {
    marginBottom: 12,
  },
  catMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  catName: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
    flex: 1,
    marginLeft: 8,
  },
  catAmount: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textSecondary,
  },
  progressBarBg: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  centerContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
});
