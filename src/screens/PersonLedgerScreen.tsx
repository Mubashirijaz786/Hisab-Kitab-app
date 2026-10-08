import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  Share,
  Linking,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RouteProp, useRoute, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { RootStackParamList } from '../navigation/types';
import { useAuth } from '../context/AuthContext';
import { transactionService } from '../services/transactionService';
import { manualContactService } from '../services/manualContactService';
import { exportService } from '../services/exportService';
import { TransactionItem } from '../components/TransactionItem';
import { Transaction, PersonBalanceSummary } from '../types';
import { COLORS, SHADOWS } from '../constants/theme';
import { CATEGORIES } from '../constants/categories';
import { formatCurrency, getInitials } from '../utils/helpers';
import { mockStore } from '../services/mockDataStore';
import { ConfirmModal } from '../components/ConfirmModal';
import { CustomDateModal } from '../components/CustomDateModal';
import { DatePickerField } from '../components/DatePickerField';

type PersonLedgerRouteProp = RouteProp<RootStackParamList, 'PersonLedger'>;

export const PersonLedgerScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const route = useRoute<PersonLedgerRouteProp>();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { contactId, isManual, name } = route.params;

  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<PersonBalanceSummary | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [activeTab, setActiveTab] = useState<'ALL' | 'GIVEN' | 'RECEIVED' | 'SETTLEMENT'>('ALL');

  const [dateFilter, setDateFilter] = useState<'ALL' | 'THIS_MONTH' | 'LAST_MONTH' | 'LAST_30_DAYS' | 'CUSTOM'>('ALL');
  const [customDateModalVisible, setCustomDateModalVisible] = useState(false);
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  // Settle Full confirmation modal state
  const [confirmSettleVisible, setConfirmSettleVisible] = useState(false);

  // Dispute modal state
  const [disputeModalVisible, setDisputeModalVisible] = useState(false);
  const [disputeTxId, setDisputeTxId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('');

  // Partial settlement modal state
  const [settleModalVisible, setSettleModalVisible] = useState(false);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleNotes, setSettleNotes] = useState('');

  const loadData = useCallback(async () => {
    try {
      const pSummary = await transactionService.getPersonBalanceSummary(contactId, isManual);
      const txs = await transactionService.getPersonTransactions(contactId, isManual);
      setSummary(pSummary);
      setTransactions(txs);
    } catch (e) {
      console.error('Failed to load ledger', e);
    } finally {
      setLoading(false);
    }
  }, [contactId, isManual]);

  useEffect(() => {
    loadData();

    const unsubscribe = mockStore.subscribe(() => {
      loadData();
    });

    return () => {
      unsubscribe();
    };
  }, [loadData, user]);

  const [isSubmittingSettle, setIsSubmittingSettle] = useState(false);
  const [isSettlingFull, setIsSettlingFull] = useState(false);
  const [isSubmittingDispute, setIsSubmittingDispute] = useState(false);
  const [actionTxId, setActionTxId] = useState<string | null>(null);

  // Delete manual contact modal state
  const [confirmDeleteContactVisible, setConfirmDeleteContactVisible] = useState(false);
  const [isDeletingContact, setIsDeletingContact] = useState(false);

  // Edit transaction modal state
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('loan');
  const [editNotes, setEditNotes] = useState('');
  const [editDate, setEditDate] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Settle specific period modal state
  const [periodSettleModalVisible, setPeriodSettleModalVisible] = useState(false);
  const [periodStartDate, setPeriodStartDate] = useState('');
  const [periodEndDate, setPeriodEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [periodNotes, setPeriodNotes] = useState('');
  const [isSubmittingPeriodSettle, setIsSubmittingPeriodSettle] = useState(false);

  // Settled entries breakdown modal state
  const [settledEntriesModalVisible, setSettledEntriesModalVisible] = useState(false);
  const [activeSettlementTx, setActiveSettlementTx] = useState<Transaction | null>(null);
  const [settledEntriesList, setSettledEntriesList] = useState<Transaction[]>([]);
  const [loadingSettledEntries, setLoadingSettledEntries] = useState(false);

  const handleOpenSettlementBreakdown = async (tx: Transaction) => {
    setActiveSettlementTx(tx);
    setSettledEntriesModalVisible(true);
    setLoadingSettledEntries(true);
    try {
      const entries = await transactionService.getSettledTransactionsForSettlement(tx);
      setSettledEntriesList(entries);
    } catch {
      setSettledEntriesList([]);
    } finally {
      setLoadingSettledEntries(false);
    }
  };

  const handleDeleteManualContact = async () => {
    if (isDeletingContact) return;
    try {
      setIsDeletingContact(true);
      setConfirmDeleteContactVisible(false);
      const res = await manualContactService.deleteManualContact(contactId);
      if (res.success) {
        Alert.alert('Deleted', `Manual contact ${summary?.name || name} and their records were removed.`);
        navigation.goBack();
      } else {
        Alert.alert('Error', res.error || 'Failed to delete contact.');
      }
    } finally {
      setIsDeletingContact(false);
    }
  };

  const handleOpenEdit = (tx: Transaction) => {
    setEditingTx(tx);
    setEditAmount(String(tx.amount));
    setEditCategoryId(tx.category_id || 'loan');
    setEditNotes(tx.notes || '');
    setEditDate(tx.date ? tx.date.split('T')[0] : new Date().toISOString().split('T')[0]);
    setEditModalVisible(true);
  };

  const handleSaveEdit = async () => {
    if (!editingTx || isSavingEdit) return;
    const numAmount = parseFloat(editAmount);
    if (isNaN(numAmount) || numAmount <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount greater than 0.');
      return;
    }

    try {
      setIsSavingEdit(true);
      const res = await transactionService.updateTransaction(editingTx.id, {
        amount: numAmount,
        categoryId: editCategoryId,
        notes: editNotes,
        date: editDate ? new Date(editDate + 'T12:00:00').toISOString() : undefined,
      });

      if (res.success) {
        setEditModalVisible(false);
        setEditingTx(null);
        Alert.alert('Updated', 'Transaction updated successfully.');
        loadData();
      } else {
        Alert.alert('Error', res.error || 'Failed to update transaction.');
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleRecordPeriodSettlement = async () => {
    if (isSubmittingPeriodSettle) return;
    if (!periodEndDate) {
      Alert.alert('Required', 'Please enter an End Date (YYYY-MM-DD).');
      return;
    }

    try {
      setIsSubmittingPeriodSettle(true);
      const res = await transactionService.settleTransactionsForPeriod(
        contactId,
        isManual,
        periodStartDate || undefined,
        periodEndDate,
        periodNotes || undefined
      );

      if (res.success) {
        setPeriodSettleModalVisible(false);
        setPeriodNotes('');
        Alert.alert(
          'Settled & Marked',
          `${res.settledCount} transactions settled and marked as paid/cleared.`
        );
        loadData();
      } else {
        Alert.alert('Notice', res.error || 'Failed to settle period.');
      }
    } finally {
      setIsSubmittingPeriodSettle(false);
    }
  };

  const handleConfirmTransaction = async (txId: string) => {
    if (actionTxId) return;
    try {
      setActionTxId(txId);
      const res = await transactionService.confirmTransaction(txId);
      if (res.success) {
        Alert.alert('Confirmed', 'Transaction has been confirmed into the canonical ledger.');
        loadData();
      } else {
        Alert.alert('Error', res.error || 'Failed to confirm transaction.');
      }
    } finally {
      setActionTxId(null);
    }
  };

  const openDisputeModal = (txId: string) => {
    setDisputeTxId(txId);
    setDisputeReason('');
    setDisputeModalVisible(true);
  };

  const handleSaveDispute = async () => {
    if (isSubmittingDispute) return;
    if (!disputeTxId || !disputeReason.trim()) {
      Alert.alert('Required', 'Please enter a dispute reason.');
      return;
    }
    try {
      setIsSubmittingDispute(true);
      const res = await transactionService.disputeTransaction(disputeTxId, disputeReason.trim());
      if (res.success) {
        setDisputeModalVisible(false);
        Alert.alert('Dispute Logged', 'Transaction marked as disputed and counterparty notified.');
        loadData();
      } else {
        Alert.alert('Error', res.error || 'Failed to dispute transaction.');
      }
    } finally {
      setIsSubmittingDispute(false);
    }
  };

  const handleSettleFullBalance = () => {
    if (!summary || summary.netBalance === 0) {
      Alert.alert('Notice', 'This account has no outstanding balance (already Rs. 0).');
      return;
    }
    setConfirmSettleVisible(true);
  };

  const executeSettleFullBalance = async () => {
    if (isSettlingFull) return;
    try {
      setIsSettlingFull(true);
      setConfirmSettleVisible(false);
      const res = await transactionService.settleFullBalance(contactId, isManual);
      if (res.success) {
        Alert.alert('Settled', 'Settlement transaction recorded. Balance is now Rs. 0!');
        loadData();
      } else {
        Alert.alert('Error', res.error || 'Failed to settle balance.');
      }
    } finally {
      setIsSettlingFull(false);
    }
  };

  const handleRecordPartialSettlement = async () => {
    if (isSubmittingSettle) return;
    if (!settleAmount || isNaN(Number(settleAmount)) || Number(settleAmount) <= 0) {
      Alert.alert('Invalid', 'Please enter a valid payment amount.');
      return;
    }

    if (!summary) return;
    try {
      setIsSubmittingSettle(true);
      const direction = summary.netBalance > 0 ? 'RECEIVE' : 'GIVE';
      const res = await transactionService.recordPartialSettlement(
        contactId,
        isManual,
        Number(settleAmount),
        direction,
        settleNotes
      );

      if (res.success) {
        setSettleModalVisible(false);
        setSettleAmount('');
        setSettleNotes('');
        Alert.alert('Recorded', 'Partial repayment recorded into ledger.');
        loadData();
      } else {
        Alert.alert('Error', res.error || 'Failed to record repayment.');
      }
    } finally {
      setIsSubmittingSettle(false);
    }
  };

  const handleExportPDF = async () => {
    if (!user || !summary) return;
    const dateRangeLabel =
      dateFilter === 'THIS_MONTH' ? 'This Month' :
      dateFilter === 'LAST_MONTH' ? 'Last Month' :
      dateFilter === 'LAST_30_DAYS' ? 'Last 30 Days' :
      dateFilter === 'CUSTOM' && customStartDate ? `${customStartDate} to ${customEndDate}` : 'All Time';

    await exportService.exportPdfStatement({
      currentUser: user,
      contactSummary: summary,
      transactions: filteredTxs,
      dateRangeLabel,
    });
  };

  const handleSendReminder = async () => {
    if (!summary) return;
    const net = summary.netBalance;
    if (net <= 0) {
      Alert.alert('Info', 'A reminder is only applicable when the person owes you money.');
      return;
    }

    const text = `Hi ${summary.name}, this is a gentle reminder regarding your outstanding balance of ${formatCurrency(net)} on Hisab Kitab. Please review and arrange repayment when convenient. Thank you!`;

    try {
      if (summary.phone) {
        const cleanPhone = summary.phone.replace(/[^0-9]/g, '');
        const url = `whatsapp://send?phone=${cleanPhone}&text=${encodeURIComponent(text)}`;
        const supported = await Linking.canOpenURL(url);
        if (supported) {
          await Linking.openURL(url);
          return;
        }
      }
      await Share.share({ message: text });
    } catch {
      await Share.share({ message: text });
    }
  };

  // Filter transactions for tab and date range
  const filteredTxs = transactions.filter(t => {
    // Tab filter
    if (activeTab === 'SETTLEMENT' && t.type !== 'SETTLEMENT') return false;
    
    if (activeTab === 'GIVEN' || activeTab === 'RECEIVED') {
      let isGiven = false;
      if (isManual) {
        isGiven = t.manual_contact_direction === 'GIVE';
      } else {
        isGiven = t.payer_id === user?.id;
      }
      if (activeTab === 'GIVEN' && !isGiven) return false;
      if (activeTab === 'RECEIVED' && isGiven) return false;
    }

    // Date filter
    if (dateFilter !== 'ALL') {
      const txDate = new Date(t.date || t.created_at);
      if (!isNaN(txDate.getTime())) {
        const now = new Date();
        if (dateFilter === 'THIS_MONTH') {
          if (txDate.getFullYear() !== now.getFullYear() || txDate.getMonth() !== now.getMonth()) {
            return false;
          }
        } else if (dateFilter === 'LAST_MONTH') {
          const lastMonth = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
          const lastMonthYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
          if (txDate.getFullYear() !== lastMonthYear || txDate.getMonth() !== lastMonth) {
            return false;
          }
        } else if (dateFilter === 'LAST_30_DAYS') {
          const past30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          if (txDate < past30Days || txDate > now) {
            return false;
          }
        } else if (dateFilter === 'CUSTOM' && customStartDate && customEndDate) {
          const dStart = new Date(customStartDate + 'T00:00:00');
          const dEnd = new Date(customEndDate + 'T23:59:59');
          if (txDate < dStart || txDate > dEnd) {
            return false;
          }
        }
      }
    }

    return true;
  });

  const isReceivable = (summary?.netBalance || 0) > 0;
  const isPayable = (summary?.netBalance || 0) < 0;
  const isSettled = (summary?.netBalance || 0) === 0;

  const statusColor = isReceivable
    ? COLORS.receivable
    : isPayable
    ? COLORS.payable
    : COLORS.settled;

  if (loading && !summary) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.navBar}>
          <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={22} color={COLORS.textPrimary} />
          </TouchableOpacity>
          <View style={styles.navTitleCol}>
            <Text style={styles.navTitle} numberOfLines={1}>{name}</Text>
            <Text style={styles.navSub}>
              {isManual ? 'Manual Contact' : 'Loading ledger...'}
            </Text>
          </View>
        </View>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Top Navbar */}
      <View style={styles.navBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>

        <View style={styles.navTitleCol}>
          <Text style={styles.navTitle} numberOfLines={1}>{name}</Text>
          <Text style={styles.navSub}>
            {isManual ? 'Manual Contact' : summary?.username ? `@${summary.username}` : 'Registered Friend'}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {isManual && (
            <TouchableOpacity
              style={styles.deleteContactBtn}
              onPress={() => setConfirmDeleteContactVisible(true)}
              activeOpacity={0.7}
            >
              <Ionicons name="trash-outline" size={18} color="#DC2626" />
            </TouchableOpacity>
          )}

          <TouchableOpacity style={styles.exportBtn} onPress={handleExportPDF} activeOpacity={0.7}>
            <Ionicons name="document-text-outline" size={18} color={COLORS.primary} />
            <Text style={styles.exportBtnText}>PDF</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Header Balance Card */}
      {summary && (
        <View style={[styles.summaryCard, SHADOWS.sm]}>
          <View style={styles.summaryTopRow}>
            <View style={styles.avatarWrap}>
              <Text style={styles.avatarText}>{getInitials(summary.name)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.netPositionLabel}>CURRENT NET POSITION</Text>
              <Text style={[styles.netPositionText, { color: statusColor }]}>
                {isReceivable
                  ? `${summary.name} owes you`
                  : isPayable
                  ? `You owe ${summary.name}`
                  : 'All Accounts Cleared'}
              </Text>
              <Text style={[styles.netAmountText, { color: statusColor }]}>
                {isSettled ? 'Rs. 0' : formatCurrency(Math.abs(summary.netBalance))}
              </Text>
            </View>
          </View>

          {/* Quick Action Buttons - Clean 2x2 responsive layout */}
          <View style={styles.actionsContainer}>
            <View style={styles.actionRow}>
              {/* Primary Action 1: Give Money / Lend */}
              <TouchableOpacity
                style={[styles.primaryActionBtn, styles.giveMoneyBtn]}
                onPress={() =>
                  navigation.navigate('AddTransaction', {
                    contactId,
                    isManual,
                    contactName: summary.name,
                    defaultDirection: 'GIVE',
                  })
                }
                activeOpacity={0.8}
              >
                <Ionicons name="arrow-up-circle" size={18} color="#15803D" />
                <Text style={styles.giveMoneyBtnText}>Give Money</Text>
              </TouchableOpacity>

              {/* Primary Action 2: Receive Money / Borrow */}
              <TouchableOpacity
                style={[styles.primaryActionBtn, styles.receiveMoneyBtn]}
                onPress={() =>
                  navigation.navigate('AddTransaction', {
                    contactId,
                    isManual,
                    contactName: summary.name,
                    defaultDirection: 'RECEIVE',
                  })
                }
                activeOpacity={0.8}
              >
                <Ionicons name="arrow-down-circle" size={18} color="#B91C1C" />
                <Text style={styles.receiveMoneyBtnText}>Receive Money</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: '#E0E7FF' }]}
                onPress={handleSettleFullBalance}
                activeOpacity={0.8}
              >
                <Ionicons name="checkmark-done-circle" size={18} color="#3730A3" />
                <Text style={[styles.actionBtnText, { color: '#3730A3' }]}>Settle Full</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: '#EDE9FE' }]}
                onPress={() => setPeriodSettleModalVisible(true)}
                activeOpacity={0.8}
              >
                <Ionicons name="calendar-outline" size={18} color="#6D28D9" />
                <Text style={[styles.actionBtnText, { color: '#6D28D9' }]}>Settle Date</Text>
              </TouchableOpacity>

              {isReceivable ? (
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: '#FEF3C7' }]}
                  onPress={handleSendReminder}
                  activeOpacity={0.8}
                >
                  <Ionicons name="notifications" size={18} color="#92400E" />
                  <Text style={[styles.actionBtnText, { color: '#92400E' }]}>Reminder</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: '#F1F5F9' }]}
                  onPress={() => setSettleModalVisible(true)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="cash-outline" size={18} color="#475569" />
                  <Text style={[styles.actionBtnText, { color: '#475569' }]}>Partial Pay</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      )}

      {/* Filter Section: Tabs & Date Filters */}
      <View style={styles.filtersSection}>
        {/* Transaction Type Tabs */}
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={['ALL', 'GIVEN', 'RECEIVED', 'SETTLEMENT'] as const}
          keyExtractor={item => item}
          contentContainerStyle={styles.filterScroll}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.tabItem, activeTab === item && styles.activeTabItem]}
              onPress={() => setActiveTab(item)}
              activeOpacity={0.7}
            >
              <Text style={[styles.tabItemText, activeTab === item && styles.activeTabItemText]}>
                {item === 'ALL'
                  ? 'All Transactions'
                  : item === 'GIVEN'
                  ? 'Gave'
                  : item === 'RECEIVED'
                  ? 'Received'
                  : 'Settlements'}
              </Text>
            </TouchableOpacity>
          )}
        />

        {/* Date Filter Pills */}
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={[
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
          ] as const}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.dateFilterScroll}
          renderItem={({ item }) => {
            const isSelected = dateFilter === item.id;
            return (
              <TouchableOpacity
                style={[styles.dateChip, isSelected && styles.dateChipActive]}
                onPress={() => {
                  if (item.id === 'CUSTOM') {
                    setCustomDateModalVisible(true);
                  } else {
                    setDateFilter(item.id);
                  }
                }}
                activeOpacity={0.7}
              >
                <Ionicons
                  name="calendar-outline"
                  size={13}
                  color={isSelected ? '#FFFFFF' : COLORS.textSecondary}
                />
                <Text style={[styles.dateChipText, isSelected && styles.dateChipTextActive]}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {/* Transaction List */}
      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredTxs}
          keyExtractor={item => item.id}
          renderItem={({ item }) =>
            user ? (
              <TransactionItem
                transaction={item}
                currentUser={user}
                isManualContact={isManual}
                onConfirm={() => handleConfirmTransaction(item.id)}
                onDispute={() => openDisputeModal(item.id)}
                onEdit={() => handleOpenEdit(item)}
                onPress={() => {
                  if (item.type === 'SETTLEMENT') {
                    handleOpenSettlementBreakdown(item);
                  } else if (item.status === 'pending' && item.creator_id !== user.id) {
                    Alert.alert('Approval Needed', `Action required for Rs. ${item.amount}`, [
                      { text: 'Confirm', onPress: () => handleConfirmTransaction(item.id) },
                      { text: 'Dispute', onPress: () => openDisputeModal(item.id) },
                      { text: 'Close', style: 'cancel' },
                    ]);
                  }
                }}
              />
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.centerContainer}>
              <Ionicons name="receipt-outline" size={48} color="#CBD5E1" />
              <Text style={styles.emptyTitle}>No Transactions Found</Text>
              <Text style={styles.emptySub}>
                {dateFilter !== 'ALL' || activeTab !== 'ALL'
                  ? 'Try selecting a different filter range or tab above.'
                  : 'Tap "Give Money" or "Receive Money" above to record a transaction.'}
              </Text>
            </View>
          }
          contentContainerStyle={{ paddingBottom: 60 }}
        />
      )}

      {/* Modern Dispute Modal */}
      <Modal visible={disputeModalVisible} transparent animationType="fade">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalCard, SHADOWS.md]}>
            {/* Header with Icon Badge */}
            <View style={styles.modalHeaderRow}>
              <View style={styles.disputeIconBadge}>
                <Ionicons name="alert-circle" size={24} color="#DC2626" />
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setDisputeModalVisible(false)}
              >
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modernModalTitle}>Dispute Transaction</Text>
            <Text style={styles.modernModalSub}>
              Please explain why this transaction is incorrect (e.g. wrong amount, unauthorized, or already paid). The other party will be notified immediately.
            </Text>

            <TextInput
              style={styles.modernDisputeInput}
              placeholder="Explain the dispute reason clearly..."
              placeholderTextColor={COLORS.textMuted}
              multiline
              numberOfLines={4}
              value={disputeReason}
              onChangeText={setDisputeReason}
            />

            <View style={styles.modernBtnRow}>
              <TouchableOpacity
                style={styles.modernCancelBtn}
                onPress={() => setDisputeModalVisible(false)}
                activeOpacity={0.7}
              >
                <Text style={styles.modernCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modernSubmitBtn, isSubmittingDispute && { opacity: 0.7 }]}
                onPress={handleSaveDispute}
                disabled={isSubmittingDispute}
                activeOpacity={0.8}
              >
                {isSubmittingDispute ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.modernSubmitText}>Log Dispute</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modern Partial Settlement Modal */}
      <Modal visible={settleModalVisible} transparent animationType="fade">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalCard, SHADOWS.md]}>
            <View style={styles.modalHeaderRow}>
              <View style={styles.settleIconBadge}>
                <Ionicons name="cash" size={24} color={COLORS.primary} />
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setSettleModalVisible(false)}
              >
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modernModalTitle}>Record Payment</Text>
            <Text style={styles.modernModalSub}>
              Record a partial payment towards the outstanding balance with {summary?.name}.
            </Text>

            <Text style={styles.inputLabel}>Payment Amount (Rs.)</Text>
            <TextInput
              style={styles.modernInput}
              placeholder="e.g. 5000"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="numeric"
              value={settleAmount}
              onChangeText={setSettleAmount}
            />

            <Text style={styles.inputLabel}>Notes (Optional)</Text>
            <TextInput
              style={styles.modernInput}
              placeholder="e.g. Cash, Bank transfer, etc."
              placeholderTextColor={COLORS.textMuted}
              value={settleNotes}
              onChangeText={setSettleNotes}
            />

            <View style={styles.modernBtnRow}>
              <TouchableOpacity
                style={styles.modernCancelBtn}
                onPress={() => setSettleModalVisible(false)}
                activeOpacity={0.7}
              >
                <Text style={styles.modernCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modernPrimaryBtn, isSubmittingSettle && { opacity: 0.7 }]}
                onPress={handleRecordPartialSettlement}
                disabled={isSubmittingSettle}
                activeOpacity={0.8}
              >
                {isSubmittingSettle ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.modernSubmitText}>Record Payment</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Settle Full Confirmation Modal */}
      <ConfirmModal
        visible={confirmSettleVisible}
        title="Settle Full Balance"
        message={
          summary
            ? summary.netBalance > 0
              ? `Record that ${summary.name} paid you ${formatCurrency(summary.netBalance)} to settle the full balance?`
              : `Record that you paid ${summary.name} ${formatCurrency(Math.abs(summary.netBalance))} to settle the full balance?`
            : 'Settle account balance?'
        }
        confirmText="Confirm Settle"
        cancelText="Cancel"
        type="primary"
        icon="checkmark-done-circle"
        onConfirm={executeSettleFullBalance}
        onCancel={() => setConfirmSettleVisible(false)}
      />

      {/* Modern Edit Transaction Modal */}
      <Modal visible={editModalVisible} transparent animationType="fade">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalCard, SHADOWS.md, { maxHeight: '90%' }]}>
            <View style={styles.modalHeaderRow}>
              <View style={[styles.iconBadgeBase, { backgroundColor: '#E0E7FF' }]}>
                <Ionicons name="pencil" size={22} color={COLORS.primary} />
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setEditModalVisible(false)}
              >
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modernModalTitle}>Edit Transaction</Text>
            <Text style={styles.modernModalSub}>
              Update transaction details (Amount, Category, Date, Notes).
            </Text>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.inputLabel}>Amount (Rs.)</Text>
              <TextInput
                style={styles.modernInput}
                placeholder="Amount"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="numeric"
                value={editAmount}
                onChangeText={setEditAmount}
              />

              <DatePickerField
                label="Date"
                value={editDate}
                onChange={setEditDate}
                title="Select Transaction Date"
              />

              <Text style={styles.inputLabel}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
                <View style={{ flexDirection: 'row', gap: 6, paddingVertical: 4 }}>
                  {CATEGORIES.map(cat => (
                    <TouchableOpacity
                      key={cat.id}
                      style={[
                        styles.categoryEditChip,
                        editCategoryId === cat.id && { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
                      ]}
                      onPress={() => setEditCategoryId(cat.id)}
                    >
                      <Ionicons
                        name={cat.icon as any}
                        size={14}
                        color={editCategoryId === cat.id ? '#FFFFFF' : COLORS.textSecondary}
                      />
                      <Text
                        style={[
                          styles.categoryEditChipText,
                          editCategoryId === cat.id && { color: '#FFFFFF', fontWeight: '700' },
                        ]}
                      >
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              <Text style={styles.inputLabel}>Notes</Text>
              <TextInput
                style={styles.modernInput}
                placeholder="Add notes..."
                placeholderTextColor={COLORS.textMuted}
                value={editNotes}
                onChangeText={setEditNotes}
              />

              <View style={styles.modernBtnRow}>
                <TouchableOpacity
                  style={styles.modernCancelBtn}
                  onPress={() => setEditModalVisible(false)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.modernCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modernPrimaryBtn, isSavingEdit && { opacity: 0.7 }]}
                  onPress={handleSaveEdit}
                  disabled={isSavingEdit}
                  activeOpacity={0.8}
                >
                  {isSavingEdit ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.modernSubmitText}>Save Changes</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modern Settle by Period Modal */}
      <Modal visible={periodSettleModalVisible} transparent animationType="fade">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalCard, SHADOWS.md]}>
            <View style={styles.modalHeaderRow}>
              <View style={[styles.iconBadgeBase, { backgroundColor: '#EDE9FE' }]}>
                <Ionicons name="calendar" size={22} color="#6D28D9" />
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setPeriodSettleModalVisible(false)}
              >
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modernModalTitle}>Settle by Date Range</Text>
            <Text style={styles.modernModalSub}>
              Select the date range to settle. All transactions within this range will be calculated, balanced, and marked as settled.
            </Text>

            <DatePickerField
              label="From Date"
              value={periodStartDate}
              onChange={setPeriodStartDate}
              title="Select Start Date"
            />

            <DatePickerField
              label="To Date"
              value={periodEndDate}
              onChange={setPeriodEndDate}
              title="Select End Date"
            />

            <Text style={styles.inputLabel}>Settlement Note (Optional)</Text>
            <TextInput
              style={styles.modernInput}
              placeholder="e.g. Cleared via Bank Transfer"
              placeholderTextColor={COLORS.textMuted}
              value={periodNotes}
              onChangeText={setPeriodNotes}
            />

            <View style={styles.modernBtnRow}>
              <TouchableOpacity
                style={styles.modernCancelBtn}
                onPress={() => setPeriodSettleModalVisible(false)}
                activeOpacity={0.7}
              >
                <Text style={styles.modernCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modernPeriodSettleBtn, isSubmittingPeriodSettle && { opacity: 0.7 }]}
                onPress={handleRecordPeriodSettlement}
                disabled={isSubmittingPeriodSettle}
                activeOpacity={0.8}
              >
                {isSubmittingPeriodSettle ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.modernSubmitText}>Settle & Mark Paid</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Delete Manual Contact Confirmation Modal */}
      <ConfirmModal
        visible={confirmDeleteContactVisible}
        title="Delete Manual Contact"
        message={`Are you sure you want to delete ${name} and all associated transaction records? This action cannot be undone.`}
        confirmText={isDeletingContact ? 'Deleting...' : 'Delete Contact'}
        cancelText="Cancel"
        type="danger"
        icon="trash"
        onConfirm={handleDeleteManualContact}
        onCancel={() => setConfirmDeleteContactVisible(false)}
      />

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

      {/* Modern Settlement Entries Breakdown Modal */}
      <Modal visible={settledEntriesModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, SHADOWS.md, { maxHeight: '85%', paddingBottom: 16 }]}>
            <View style={styles.modalHeaderRow}>
              <View style={[styles.iconBadgeBase, { backgroundColor: '#EDE9FE' }]}>
                <Ionicons name="receipt" size={22} color="#6D28D9" />
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setSettledEntriesModalVisible(false)}
              >
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modernModalTitle}>Settlement Breakdown</Text>
            <Text style={styles.modernModalSub}>
              {activeSettlementTx?.notes || 'Settlement and paid transactions details.'}
            </Text>

            {/* Summary pill */}
            <View style={styles.settleSummaryHeader}>
              <View>
                <Text style={styles.settleSummaryHeaderLabel}>Settlement Amount</Text>
                <Text style={styles.settleSummaryHeaderAmount}>
                  Rs. {activeSettlementTx ? activeSettlementTx.amount.toLocaleString() : 0}
                </Text>
              </View>
              <View style={styles.settleDatePill}>
                <Ionicons name="calendar-outline" size={13} color="#6D28D9" />
                <Text style={styles.settleDatePillText}>
                  {activeSettlementTx?.date ? activeSettlementTx.date.slice(0, 10) : ''}
                </Text>
              </View>
            </View>

            <Text style={[styles.inputLabel, { marginTop: 12, marginBottom: 8 }]}>
              Paid / Cleared Transactions ({settledEntriesList.length})
            </Text>

            {loadingSettledEntries ? (
              <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                <ActivityIndicator size="small" color="#6D28D9" />
                <Text style={{ marginTop: 8, fontSize: 12, color: COLORS.textSecondary }}>
                  Loading settled entries...
                </Text>
              </View>
            ) : (
              <FlatList
                data={settledEntriesList}
                keyExtractor={item => item.id}
                style={{ maxHeight: 280 }}
                showsVerticalScrollIndicator={false}
                renderItem={({ item }) => {
                  const isGiven = isManual
                    ? item.manual_contact_direction === 'GIVE'
                    : item.payer_id === user?.id;
                  const amtColor = isGiven ? COLORS.receivable : COLORS.payable;
                  return (
                    <View style={styles.settledItemRow}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={styles.settledItemTitle}>
                            {isGiven ? 'You Gave' : 'You Received'}
                          </Text>
                          <View style={styles.settledItemBadge}>
                            <Ionicons name="checkmark-circle" size={11} color="#15803D" />
                            <Text style={styles.settledItemBadgeText}>Cleared</Text>
                          </View>
                        </View>
                        {item.notes ? (
                          <Text style={styles.settledItemNotes} numberOfLines={1}>
                            {item.notes}
                          </Text>
                        ) : null}
                        <Text style={styles.settledItemDate}>
                          {item.date ? item.date.slice(0, 10) : ''}
                        </Text>
                      </View>
                      <Text style={[styles.settledItemAmount, { color: amtColor }]}>
                        {isGiven ? '+' : '-'} Rs. {item.amount.toLocaleString()}
                      </Text>
                    </View>
                  );
                }}
                ListEmptyComponent={
                  <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                    <Ionicons name="document-text-outline" size={32} color="#CBD5E1" />
                    <Text style={{ marginTop: 6, fontSize: 12, color: COLORS.textMuted }}>
                      No individual entries recorded for this settlement.
                    </Text>
                  </View>
                }
              />
            )}

            <TouchableOpacity
              style={[styles.modernPrimaryBtn, { backgroundColor: '#6D28D9', marginTop: 14 }]}
              onPress={() => setSettledEntriesModalVisible(false)}
              activeOpacity={0.8}
            >
              <Text style={styles.modernSubmitText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  navTitleCol: {
    flex: 1,
    marginLeft: 8,
  },
  navTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  navSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  exportBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
  },
  summaryCard: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    padding: 16,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  avatarWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.primary,
  },
  netPositionLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
  },
  netPositionText: {
    fontSize: 14,
    fontWeight: '800',
    marginTop: 2,
  },
  netAmountText: {
    fontSize: 22,
    fontWeight: '900',
    marginTop: 2,
  },
  actionsContainer: {
    gap: 8,
  },
  primaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  giveMoneyBtn: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
  },
  giveMoneyBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#15803D',
  },
  receiveMoneyBtn: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
  },
  receiveMoneyBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#B91C1C',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  filtersSection: {
    marginBottom: 8,
    gap: 8,
  },
  filterScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  tabItem: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  activeTabItem: {
    backgroundColor: COLORS.primary,
  },
  tabItemText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  activeTabItemText: {
    color: '#FFFFFF',
  },
  dateFilterScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  dateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 22,
    width: '100%',
    maxWidth: 390,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  disputeIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  settleIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E0E7FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modernModalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  modernModalSub: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginBottom: 16,
  },
  modernDisputeInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 12,
    fontSize: 13,
    color: COLORS.textPrimary,
    textAlignVertical: 'top',
    height: 100,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 6,
    marginTop: 10,
  },
  modernInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  modernBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  modernCancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  modernCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  modernSubmitBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#DC2626',
    alignItems: 'center',
  },
  modernPrimaryBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
  },
  modernSubmitText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  deleteContactBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  modernPeriodSettleBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#6D28D9',
    alignItems: 'center',
  },
  categoryEditChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  categoryEditChipText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  iconBadgeBase: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  settleSummaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  settleSummaryHeaderLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  settleSummaryHeaderAmount: {
    fontSize: 18,
    fontWeight: '900',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  settleDatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  settleDatePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6D28D9',
  },
  settledItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  settledItemTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  settledItemBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  settledItemBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#15803D',
  },
  settledItemNotes: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  settledItemDate: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  settledItemAmount: {
    fontSize: 14,
    fontWeight: '800',
    marginLeft: 8,
  },
});
