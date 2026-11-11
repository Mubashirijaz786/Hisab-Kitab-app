import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { transactionService } from '../services/transactionService';
import { exportService } from '../services/exportService';
import { TransactionItem } from '../components/TransactionItem';
import { Transaction } from '../types';
import { COLORS, SHADOWS } from '../constants/theme';
import { formatCurrency } from '../utils/helpers';
import { mockStore } from '../services/mockDataStore';
import { CustomDateModal } from '../components/CustomDateModal';

export const UniversalLedgerScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [dateFilter, setDateFilter] = useState<'ALL' | 'THIS_MONTH' | 'LAST_MONTH' | 'LAST_30_DAYS' | 'CUSTOM'>('ALL');
  const [customDateModalVisible, setCustomDateModalVisible] = useState(false);
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  const [typeFilter, setTypeFilter] = useState<'ALL' | 'TRANSACTION' | 'SETTLEMENT'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'confirmed' | 'pending' | 'disputed'>('ALL');

  const getDateRange = (filter: 'ALL' | 'THIS_MONTH' | 'LAST_MONTH' | 'LAST_30_DAYS' | 'CUSTOM'): { startDate?: string; endDate?: string } => {
    const now = new Date();
    if (filter === 'THIS_MONTH') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { startDate: start.toISOString() };
    }
    if (filter === 'LAST_MONTH') {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
      return { startDate: start.toISOString(), endDate: end.toISOString() };
    }
    if (filter === 'LAST_30_DAYS') {
      const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      return { startDate: start.toISOString() };
    }
    if (filter === 'CUSTOM' && customStartDate && customEndDate) {
      const start = new Date(customStartDate + 'T00:00:00');
      const end = new Date(customEndDate + 'T23:59:59');
      return { startDate: start.toISOString(), endDate: end.toISOString() };
    }
    return {};
  };

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const { startDate, endDate } = getDateRange(dateFilter);
      const data = await transactionService.getAllUserTransactions({
        type: typeFilter,
        status: statusFilter,
        startDate,
        endDate,
      });
      setTransactions(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [typeFilter, statusFilter, dateFilter, customStartDate, customEndDate]);

  useEffect(() => {
    loadData();

    const unsubscribe = mockStore.subscribe(() => {
      loadData();
    });

    return () => {
      unsubscribe();
    };
  }, [loadData, user]);

  // Dynamically hide bottom tab bar when modal popup is open
  useEffect(() => {
    navigation.getParent()?.setOptions({
      tabBarStyle: customDateModalVisible
        ? { display: 'none' }
        : {
            backgroundColor: '#FFFFFF',
            borderTopColor: COLORS.cardBorder,
            height: 60,
            paddingBottom: 8,
            paddingTop: 8,
          },
    });

    return () => {
      navigation.getParent()?.setOptions({
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: COLORS.cardBorder,
          height: 60,
          paddingBottom: 8,
          paddingTop: 8,
        },
      });
    };
  }, [customDateModalVisible, navigation]);

  // Aggregate totals for the filtered set
  let totalGiven = 0;
  let totalReceived = 0;

  transactions.forEach(t => {
    if (t.status === 'confirmed') {
      const isGiven = t.manual_contact_id
        ? t.manual_contact_direction === 'GIVE'
        : t.payer_id === user?.id;

      if (isGiven) totalGiven += Number(t.amount);
      else totalReceived += Number(t.amount);
    }
  });

  const isSuperAdmin = user?.role === 'super_admin';

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Top Navbar */}
      <View style={styles.navBar}>
        <Text style={styles.navTitle}>{isSuperAdmin ? 'Family Master Ledger' : 'Personal Master Ledger'}</Text>
        <TouchableOpacity
          style={styles.exportBtn}
          onPress={async () => {
            try {
              await exportService.exportOverallFamilyLedgerPDF();
            } catch {
              Alert.alert('Error', 'Failed to generate Overall Family Ledger PDF');
            }
          }}
          activeOpacity={0.8}
        >
          <Ionicons name="download-outline" size={16} color={COLORS.primary} style={{ marginRight: 4 }} />
          <Text style={styles.exportBtnText}>Overall PDF</Text>
        </TouchableOpacity>
      </View>

      {/* Aggregate Banner */}
      <View style={[styles.bannerCard, SHADOWS.sm]}>
        <View style={styles.bannerCol}>
          <Text style={styles.bannerLabel}>TOTAL GIVEN</Text>
          <Text style={[styles.bannerAmount, { color: COLORS.receivable }]}>
            {formatCurrency(totalGiven)}
          </Text>
        </View>

        <View style={styles.bannerDivider} />

        <View style={styles.bannerCol}>
          <Text style={styles.bannerLabel}>TOTAL RECEIVED</Text>
          <Text style={[styles.bannerAmount, { color: COLORS.payable }]}>
            {formatCurrency(totalReceived)}
          </Text>
        </View>
      </View>

      {/* Filter Section */}
      <View style={styles.filterSection}>
        {/* Date Filter Row */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipScrollContainer}
          style={styles.chipRow}
        >
          {([
            { id: 'ALL', label: 'All Time' },
            { id: 'THIS_MONTH', label: 'This Month' },
            { id: 'LAST_MONTH', label: 'Last Month' },
            { id: 'LAST_30_DAYS', label: 'Last 30 Days' },
            {
              id: 'CUSTOM',
              label:
                dateFilter === 'CUSTOM' && customStartDate
                  ? `${customStartDate.slice(5)} to ${customEndDate.slice(5)}`
                  : 'Custom Range',
            },
          ] as const).map(df => {
            const isSelected = dateFilter === df.id;
            return (
              <TouchableOpacity
                key={df.id}
                style={[styles.dateChip, isSelected && styles.dateChipActive]}
                onPress={() => {
                  if (df.id === 'CUSTOM') {
                    setCustomDateModalVisible(true);
                  } else {
                    setDateFilter(df.id);
                  }
                }}
                activeOpacity={0.7}
              >
                <Ionicons
                  name="calendar-outline"
                  size={12}
                  color={isSelected ? '#FFFFFF' : COLORS.textSecondary}
                />
                <Text style={[styles.dateChipText, isSelected && styles.dateChipTextActive]}>
                  {df.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Status & Type Filter Row */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipScrollContainer}
          style={styles.chipRow}
        >
          {/* Status chips */}
          {(['ALL', 'confirmed', 'pending', 'disputed'] as const).map(s => (
            <TouchableOpacity
              key={s}
              style={[styles.chip, statusFilter === s && styles.chipActive]}
              onPress={() => setStatusFilter(s)}
              activeOpacity={0.7}
            >
              <Text style={[styles.chipText, statusFilter === s && styles.chipTextActive]}>
                {s === 'ALL' ? 'All Status' : s.charAt(0).toUpperCase() + s.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
          {/* Type chips */}
          {(['TRANSACTION', 'SETTLEMENT'] as const).map(tp => (
            <TouchableOpacity
              key={tp}
              style={[styles.chip, typeFilter === tp && styles.chipActive]}
              onPress={() => setTypeFilter(typeFilter === tp ? 'ALL' : tp)}
              activeOpacity={0.7}
            >
              <Text style={[styles.chipText, typeFilter === tp && styles.chipTextActive]}>
                {tp === 'TRANSACTION' ? 'Regular Loans' : 'Settlements'}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* List */}
      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={transactions}
          keyExtractor={item => item.id}
          renderItem={({ item }) =>
            user ? (
              <TransactionItem
                transaction={item}
                currentUser={user}
                isManualContact={Boolean(item.manual_contact_id)}
                onPress={() => {
                  if (item.manual_contact_id) {
                    navigation.navigate('PersonLedger', {
                      contactId: item.manual_contact_id,
                      isManual: true,
                      name: item.manual_contact?.name || 'Manual Contact',
                    });
                  } else {
                    const isUserLenderOrPayer = item.payer_id === user.id || item.lender_id === user.id;
                    const counterpartyId = isUserLenderOrPayer
                      ? (item.receiver_id || item.borrower_id)
                      : (item.payer_id || item.lender_id);
                    const counterpartyName = isUserLenderOrPayer
                      ? (item.receiver?.full_name || item.borrower?.full_name || 'Family Member')
                      : (item.payer?.full_name || item.lender?.full_name || 'Family Member');
                    navigation.navigate('PersonLedger', {
                      contactId: counterpartyId || user.id,
                      contactName: counterpartyName,
                      isManual: false,
                    });
                  }
                }}
              />
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.centerContainer}>
              <Ionicons name="document-text-outline" size={54} color="#CBD5E1" />
              <Text style={styles.emptyTitle}>No Entries Found</Text>
              <Text style={styles.emptySub}>
                Transactions across all contacts will be listed here chronologically.
              </Text>
            </View>
          }
          contentContainerStyle={{ paddingBottom: 100 }}
        />
      )}

      {/* Custom Date Range Modal */}
      <CustomDateModal
        visible={customDateModalVisible}
        initialStartDate={customStartDate}
        initialEndDate={customEndDate}
        onApply={(s, e) => {
          setCustomStartDate(s);
          setCustomEndDate(e);
          setDateFilter('CUSTOM');
          setCustomDateModalVisible(false);
        }}
        onClose={() => setCustomDateModalVisible(false)}
      />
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
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardBorder,
  },
  navTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  exportBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
  },
  bannerCard: {
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    marginHorizontal: 16,
    marginVertical: 12,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  bannerCol: {
    flex: 1,
    alignItems: 'center',
  },
  bannerLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textSecondary,
    letterSpacing: 0.5,
  },
  bannerAmount: {
    fontSize: 18,
    fontWeight: '900',
    marginTop: 4,
  },
  bannerDivider: {
    width: 1,
    backgroundColor: COLORS.cardBorder,
    marginHorizontal: 10,
  },
  filterSection: {
    marginBottom: 8,
    gap: 8,
  },
  chipRow: {
    flexGrow: 0,
  },
  chipScrollContainer: {
    paddingHorizontal: 16,
    gap: 8,
  },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
  },
  chipActive: {
    backgroundColor: COLORS.primary,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  dateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dateChipActive: {
    backgroundColor: '#1E293B',
    borderColor: '#1E293B',
  },
  dateChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  dateChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  centerContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 10,
  },
  emptySub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
});
