import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RouteProp, useRoute, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { RootStackParamList } from '../navigation/types';
import { useAuth } from '../context/AuthContext';
import { familyService } from '../services/familyService';
import { transactionService } from '../services/transactionService';
import { UserProfile, Transaction } from '../types';
import { COLORS, SHADOWS } from '../constants/theme';
import { ALI_ID } from '../services/mockDataStore';

type RecordRepaymentRouteProp = RouteProp<RootStackParamList, 'RecordRepayment'>;

export const RecordRepaymentScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const route = useRoute<RecordRepaymentRouteProp>();
  const navigation = useNavigation<any>();
  const { user } = useAuth();

  const isSuperAdmin = user?.role === 'super_admin';
  const defaultContactId = route.params?.contactId;
  const defaultLenderParam = route.params?.defaultLenderId;
  const defaultBorrowerParam = route.params?.defaultBorrowerId;

  const [members, setMembers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  // Settlement Mode: 'CUSTOM' (Custom amount) or 'DATE_RANGE' (Clear between dates)
  const [repayMode, setRepayMode] = useState<'CUSTOM' | 'DATE_RANGE'>('CUSTOM');

  // Parties
  const [borrowerId, setBorrowerId] = useState<string>(''); // Payer (Returning borrower)
  const [lenderId, setLenderId] = useState<string>(''); // Receiver (Original lender)

  // Focal member direction and counterparty (e.g. Ami's ledger context)
  const [repayDirection, setRepayDirection] = useState<'FOCAL_RETURNS' | 'FOCAL_RECEIVES'>('FOCAL_RETURNS');
  const [counterpartyId, setCounterpartyId] = useState<string>('');

  // Mode 1: Custom Amount
  const [amount, setAmount] = useState<string>('');
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState<string>('');

  // Mode 2: Date Range
  const [startDate, setStartDate] = useState<string>(
    new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  );
  const [endDate, setEndDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [rangeNotes, setRangeNotes] = useState<string>('');
  const [rangeLoans, setRangeLoans] = useState<Transaction[]>([]);
  const [rangeTotalDue, setRangeTotalDue] = useState<number>(0);
  const [calculatingRange, setCalculatingRange] = useState<boolean>(false);

  // Total directional debt
  const [totalDebt, setTotalDebt] = useState<number>(0);
  const [loadingDebt, setLoadingDebt] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  // Load members
  useEffect(() => {
    const fetchData = async () => {
      try {
        const allMembers = await familyService.getFamilyMembers();
        setMembers(allMembers);

        const currentAdminId = user?.id || ALI_ID;
        const focalId = defaultContactId;

        if (focalId) {
          let initialCounterparty = '';
          if (defaultLenderParam && defaultLenderParam !== focalId) {
            initialCounterparty = defaultLenderParam;
          } else if (defaultBorrowerParam && defaultBorrowerParam !== focalId) {
            initialCounterparty = defaultBorrowerParam;
          } else {
            const firstOther = allMembers.find(m => m.id !== focalId);
            if (firstOther) initialCounterparty = firstOther.id;
          }

          setCounterpartyId(initialCounterparty);
          setRepayDirection('FOCAL_RETURNS');
          setBorrowerId(focalId);
          setLenderId(initialCounterparty);
        } else {
          // General Dashboard Mode
          let bId = defaultBorrowerParam;
          if (!bId) {
            const firstNonAdmin = allMembers.find(m => m.id !== currentAdminId);
            if (firstNonAdmin) bId = firstNonAdmin.id;
          }
          setBorrowerId(bId || '');
          setLenderId(defaultLenderParam || currentAdminId);
        }
      } catch (err) {
        console.error('Failed to load members for Repayment:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [user?.id, defaultContactId, defaultLenderParam, defaultBorrowerParam]);

  const handleToggleRepayDirection = (dir: 'FOCAL_RETURNS' | 'FOCAL_RECEIVES') => {
    setRepayDirection(dir);
    const focalId = defaultContactId;
    if (focalId) {
      if (dir === 'FOCAL_RETURNS') {
        setBorrowerId(focalId);
        setLenderId(counterpartyId);
      } else {
        setBorrowerId(counterpartyId);
        setLenderId(focalId);
      }
    }
  };

  const handleSelectCounterparty = (selectedId: string) => {
    setCounterpartyId(selectedId);
    const focalId = defaultContactId;
    if (focalId) {
      if (repayDirection === 'FOCAL_RETURNS') {
        setBorrowerId(focalId);
        setLenderId(selectedId);
      } else {
        setBorrowerId(selectedId);
        setLenderId(focalId);
      }
    }
  };

  // Fetch total debt whenever borrower or lender changes
  const fetchTotalDebt = useCallback(async (lId: string, bId: string) => {
    if (!lId || !bId || lId === bId) {
      setTotalDebt(0);
      return;
    }
    try {
      setLoadingDebt(true);
      const debt = await transactionService.getDirectionalOutstanding(lId, bId);
      setTotalDebt(debt);
    } catch {
      setTotalDebt(0);
    } finally {
      setLoadingDebt(false);
    }
  }, []);

  // Calculate due in date range
  const calculateDateRangeDue = useCallback(async (lId: string, bId: string, sDate: string, eDate: string) => {
    if (!lId || !bId || lId === bId) {
      setRangeLoans([]);
      setRangeTotalDue(0);
      return;
    }
    try {
      setCalculatingRange(true);
      const allTxs = await transactionService.getUnifiedTransactions();
      const startTs = new Date(sDate).getTime();
      const endTs = new Date(eDate).getTime() + 24 * 60 * 60 * 1000 - 1;

      const matched = allTxs.filter(t => {
        if (t.is_voided) return false;
        const isLoan = t.transaction_type === 'LOAN' || (!t.transaction_type && t.type === 'TRANSACTION');
        if (!isLoan) return false;
        const isL = t.lender_id === lId || t.payer_id === lId;
        const isB = t.borrower_id === bId || t.receiver_id === bId;
        if (!isL || !isB) return false;
        const tTs = new Date(t.date).getTime();
        return tTs >= startTs && tTs <= endTs;
      });

      let due = 0;
      for (const loan of matched) {
        const rem = await transactionService.calculateRemainingLoanBalance(loan.id);
        due += rem;
      }
      setRangeLoans(matched);
      setRangeTotalDue(due);
    } catch {
      setRangeLoans([]);
      setRangeTotalDue(0);
    } finally {
      setCalculatingRange(false);
    }
  }, []);

  useEffect(() => {
    if (lenderId && borrowerId) {
      fetchTotalDebt(lenderId, borrowerId);
      calculateDateRangeDue(lenderId, borrowerId, startDate, endDate);
    }
  }, [lenderId, borrowerId, startDate, endDate, fetchTotalDebt, calculateDateRangeDue]);

  // Read-only block
  if (!isSuperAdmin) {
    return (
      <View style={[styles.container, styles.centerBox, { paddingTop: insets.top }]}>
        <Ionicons name="lock-closed" size={48} color={COLORS.coralRed} />
        <Text style={styles.deniedTitle}>Read-Only Access</Text>
        <Text style={styles.deniedSub}>
          Family member accounts are strictly read-only. All financial returns are managed exclusively by the Super Admin.
        </Text>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backBtnText}>Return to Dashboard</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={[styles.container, styles.centerBox, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color="#059669" />
        <Text style={{ marginTop: 12, color: COLORS.textSecondary, fontSize: 13, fontWeight: '600' }}>
          Loading return options...
        </Text>
      </View>
    );
  }

  const otherMembers = members.filter(m => m.id !== (user?.id || ALI_ID));
  if (members.length <= 1 || otherMembers.length === 0) {
    return (
      <View style={[styles.container, styles.centerBox, { paddingTop: insets.top }]}>
        <Ionicons name="people-outline" size={56} color="#059669" />
        <Text style={[styles.deniedTitle, { color: COLORS.textPrimary, marginTop: 16 }]}>
          No Family Members Found
        </Text>
        <Text style={[styles.deniedSub, { textAlign: 'center', paddingHorizontal: 20, marginTop: 6 }]}>
          To record a return, you need to add family members to your ledger first.
        </Text>
        <TouchableOpacity
          style={[styles.backBtn, { backgroundColor: '#059669', marginTop: 24 }]}
          onPress={() => navigation.goBack()}
        >
          <Text style={[styles.backBtnText, { color: '#FFFFFF' }]}>Return to Dashboard</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Handle Mode 1: Custom Amount Return
  const handleSaveCustomRepayment = async () => {
    if (isSubmitting || isSubmittingRef.current) return;

    const numAmt = parseFloat(amount);
    if (isNaN(numAmt) || numAmt <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount greater than zero.');
      return;
    }

    if (!borrowerId || !lenderId) {
      Alert.alert('Required', 'Please select both the person returning money and receiving money.');
      return;
    }

    if (borrowerId === lenderId) {
      Alert.alert('Invalid Selection', 'Both parties cannot be the same person.');
      return;
    }

    if (totalDebt > 0 && numAmt > totalDebt) {
      Alert.alert(
        'Overpayment Prevented',
        `Entered amount (Rs. ${numAmt.toLocaleString()}) exceeds total outstanding debt (Rs. ${totalDebt.toLocaleString()}).`
      );
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const res = await transactionService.createFamilyRepayment({
        lenderId,
        borrowerId,
        amount: numAmt,
        date: date ? new Date(date).toISOString() : new Date().toISOString(),
        notes: notes.trim() || 'Returned money',
      });

      if (res.transaction) {
        Alert.alert(
          'Return Saved 🎉',
          `Successfully recorded return of Rs. ${numAmt.toLocaleString()}.`,
          [{ text: 'OK', onPress: () => navigation.goBack() }]
        );
      } else {
        Alert.alert('Error', res.error || 'Failed to save return.');
      }
    } catch (err: any) {
      Alert.alert('Error', err.message || 'An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  // Handle Mode 2: Clear by Date Range
  const handleSaveDateRangeSettlement = async () => {
    if (isSubmitting || isSubmittingRef.current) return;

    if (!startDate || !endDate) {
      Alert.alert('Dates Required', 'Please select both start and end dates.');
      return;
    }

    if (rangeTotalDue <= 0) {
      Alert.alert('Nothing Due', 'There is no pending balance to clear in this date range.');
      return;
    }

    Alert.alert(
      'Confirm Date Range Settlement',
      `Clear all outstanding balance from ${startDate} to ${endDate} for Rs. ${rangeTotalDue.toLocaleString()}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear Balance',
          style: 'default',
          onPress: async () => {
            if (isSubmittingRef.current) return;
            isSubmittingRef.current = true;
            setIsSubmitting(true);
            try {
              const res = await transactionService.settleDateRange({
                borrowerId,
                lenderId,
                startDate,
                endDate,
                notes: rangeNotes.trim() || undefined,
              });

              if (res.transaction) {
                Alert.alert(
                  'Balance Cleared! 🎉',
                  `Successfully cleared Rs. ${res.settledAmount.toLocaleString()} for period ${startDate} to ${endDate}.`,
                  [{ text: 'OK', onPress: () => navigation.goBack() }]
                );
              } else {
                Alert.alert('Error', res.error || 'Failed to clear date range.');
              }
            } catch (err: any) {
              Alert.alert('Error', err.message || 'Failed to clear balance.');
            } finally {
              setIsSubmitting(false);
              isSubmittingRef.current = false;
            }
          },
        },
      ]
    );
  };

  const adminId = user?.id || ALI_ID;
  const isLockedToPerson = Boolean(defaultContactId && defaultContactId !== adminId);
  const targetMember = defaultContactId ? members.find(m => m.id === defaultContactId) : undefined;
  const borrowerObj = members.find(m => m.id === borrowerId);
  const lenderObj = members.find(m => m.id === lenderId);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.container, { paddingTop: insets.top }]}
    >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.navBackBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="close" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerTitle}>Take Return</Text>
          <Text style={styles.headerSub}>Record return of money or clear balance</Text>
        </View>
        <View style={styles.repayBadge}>
          <Ionicons name="checkmark-circle" size={14} color="#059669" style={{ marginRight: 4 }} />
          <Text style={styles.repayBadgeText}>RETURN</Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom + 120, 160) }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {/* Total Outstanding Debt Card */}
        <View style={[styles.debtCard, SHADOWS.sm]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View>
              <Text style={styles.debtCardLabel}>TOTAL OUTSTANDING DEBT</Text>
              <Text style={styles.debtCardAmount}>
                Rs. {totalDebt.toLocaleString()}
              </Text>
            </View>
            <View style={[styles.debtStatusPill, { backgroundColor: totalDebt > 0 ? '#FEF2F2' : '#ECFDF5' }]}>
              <Text style={[styles.debtStatusText, { color: totalDebt > 0 ? '#DC2626' : '#059669' }]}>
                {totalDebt > 0 ? 'Pending Return' : 'All Settled'}
              </Text>
            </View>
          </View>
          <Text style={styles.debtCardSub}>
            {borrowerObj?.full_name || 'Payer'} has to return money to {lenderObj?.full_name || 'Receiver'}
          </Text>
        </View>

        {/* 1. SELECTION / PROFILE SECTION */}
        {targetMember ? (
          <>
            {/* Ledger Context Card */}
            <View style={[styles.lockedCard, SHADOWS.sm]}>
              <View style={styles.lockedAvatar}>
                <Text style={styles.lockedAvatarText}>
                  {(targetMember.full_name || 'U').charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.lockedCardSub}>LEDGER MEMBER (SUBJECT)</Text>
                <Text style={styles.lockedCardName}>{targetMember.full_name}</Text>
              </View>
              <View style={[styles.lockedPill, { backgroundColor: '#ECFDF5' }]}>
                <Ionicons name="checkmark-circle" size={12} color="#059669" style={{ marginRight: 4 }} />
                <Text style={[styles.lockedPillText, { color: '#059669' }]}>Active Ledger</Text>
              </View>
            </View>

            {/* Direction Switcher (Who is returning money) */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Who is Returning Money?</Text>
              <View style={styles.directionRow}>
                <TouchableOpacity
                  style={[
                    styles.directionBtn,
                    repayDirection === 'FOCAL_RETURNS' && styles.directionBtnActiveRepay,
                  ]}
                  onPress={() => handleToggleRepayDirection('FOCAL_RETURNS')}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="arrow-up-circle"
                    size={22}
                    color={repayDirection === 'FOCAL_RETURNS' ? '#FFFFFF' : '#059669'}
                    style={{ marginRight: 8 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.directionBtnText,
                        repayDirection === 'FOCAL_RETURNS' && styles.directionBtnTextActive,
                      ]}
                    >
                      {targetMember.full_name} Returning
                    </Text>
                    <Text
                      style={[
                        styles.directionBtnSub,
                        repayDirection === 'FOCAL_RETURNS' && styles.directionBtnSubActive,
                      ]}
                      numberOfLines={1}
                    >
                      {targetMember.full_name} ➔ {members.find(m => m.id === counterpartyId)?.full_name || 'Counterparty'}
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.directionBtn,
                    repayDirection === 'FOCAL_RECEIVES' && styles.directionBtnActiveRepay,
                  ]}
                  onPress={() => handleToggleRepayDirection('FOCAL_RECEIVES')}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="arrow-down-circle"
                    size={22}
                    color={repayDirection === 'FOCAL_RECEIVES' ? '#FFFFFF' : '#059669'}
                    style={{ marginRight: 8 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.directionBtnText,
                        repayDirection === 'FOCAL_RECEIVES' && styles.directionBtnTextActive,
                      ]}
                    >
                      {targetMember.full_name} Receiving
                    </Text>
                    <Text
                      style={[
                        styles.directionBtnSub,
                        repayDirection === 'FOCAL_RECEIVES' && styles.directionBtnSubActive,
                      ]}
                      numberOfLines={1}
                    >
                      {members.find(m => m.id === counterpartyId)?.full_name || 'Counterparty'} ➔ {targetMember.full_name}
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>

            {/* Counterparty Selector Chips */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>
                {repayDirection === 'FOCAL_RETURNS'
                  ? `Who is receiving return from ${targetMember.full_name}?`
                  : `Who is returning money to ${targetMember.full_name}?`}
              </Text>
              <View style={styles.memberChipsWrap}>
                {members.filter(m => m.id !== targetMember.id).map(m => {
                  const isSelected = m.id === counterpartyId;
                  return (
                    <TouchableOpacity
                      key={`counterparty-${m.id}`}
                      style={[styles.memberChip, isSelected && styles.memberChipSelected]}
                      onPress={() => handleSelectCounterparty(m.id)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.memberChipText, isSelected && styles.memberChipTextSelected]}>
                        {m.full_name} {m.id === adminId ? '(Admin)' : ''}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </>
        ) : (
          <>
            {/* 1. SELECT WHO IS RETURNING MONEY (Borrower) */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Who is Returning Money? (Payer)</Text>
              <View style={styles.memberChipsWrap}>
                {members.map(m => {
                  const isSelected = m.id === borrowerId;
                  return (
                    <TouchableOpacity
                      key={`borrower-${m.id}`}
                      style={[styles.memberChip, isSelected && styles.memberChipSelected]}
                      onPress={() => setBorrowerId(m.id)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.memberChipText, isSelected && styles.memberChipTextSelected]}>
                        {m.full_name} {m.role === 'super_admin' ? '(Admin)' : ''}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* 2. SELECT WHO IS RECEIVING MONEY (Lender) */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Who is Receiving Return? (Receiver)</Text>
              <View style={styles.memberChipsWrap}>
                {members.map(m => {
                  const isSelected = m.id === lenderId;
                  const isSame = m.id === borrowerId;
                  if (isSame) return null;

                  return (
                    <TouchableOpacity
                      key={`lender-${m.id}`}
                      style={[styles.memberChip, isSelected && styles.memberChipSelected]}
                      onPress={() => setLenderId(m.id)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.memberChipText, isSelected && styles.memberChipTextSelected]}>
                        {m.full_name} {m.role === 'super_admin' ? '(Admin)' : ''}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </>
        )}

        {/* Mode Selector Tabs: Custom Amount vs Date Range */}
        <View style={styles.modeTabsRow}>
          <TouchableOpacity
            style={[styles.modeTab, repayMode === 'CUSTOM' && styles.modeTabActive]}
            onPress={() => setRepayMode('CUSTOM')}
          >
            <Ionicons
              name="cash-outline"
              size={16}
              color={repayMode === 'CUSTOM' ? '#059669' : COLORS.textSecondary}
              style={{ marginRight: 6 }}
            />
            <Text style={[styles.modeTabText, repayMode === 'CUSTOM' && styles.modeTabTextActive]}>
              Custom Amount
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.modeTab, repayMode === 'DATE_RANGE' && styles.modeTabActive]}
            onPress={() => setRepayMode('DATE_RANGE')}
          >
            <Ionicons
              name="calendar-outline"
              size={16}
              color={repayMode === 'DATE_RANGE' ? '#059669' : COLORS.textSecondary}
              style={{ marginRight: 6 }}
            />
            <Text style={[styles.modeTabText, repayMode === 'DATE_RANGE' && styles.modeTabTextActive]}>
              Clear by Date Range
            </Text>
          </TouchableOpacity>
        </View>

        {/* ============================================================== */}
        {/* MODE A: CUSTOM AMOUNT REPAYMENT */}
        {/* ============================================================== */}
        {repayMode === 'CUSTOM' && (
          <View>
            <View style={styles.formGroup}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <Text style={styles.fieldLabel}>Enter Amount to Return (PKR)</Text>
                {totalDebt > 0 && (
                  <Text style={styles.maxText}>Total Owed: Rs. {totalDebt.toLocaleString()}</Text>
                )}
              </View>

              <View style={styles.amountInputWrap}>
                <Text style={styles.currencyPrefix}>Rs.</Text>
                <TextInput
                  style={styles.amountInput}
                  placeholder="0"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="numeric"
                  value={amount}
                  onChangeText={setAmount}
                />
              </View>

              {/* Quick Preset Chips */}
              <View style={styles.quickChipsRow}>
                {totalDebt > 0 && (
                  <TouchableOpacity
                    style={[styles.quickChip, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0', borderWidth: 1 }]}
                    onPress={() => setAmount(totalDebt.toString())}
                  >
                    <Ionicons name="checkmark-done" size={14} color="#059669" style={{ marginRight: 4 }} />
                    <Text style={[styles.quickChipText, { color: '#059669', fontWeight: '800' }]}>
                      Full Return (Rs. {totalDebt.toLocaleString()})
                    </Text>
                  </TouchableOpacity>
                )}
                {totalDebt > 0 && (
                  <TouchableOpacity
                    style={styles.quickChip}
                    onPress={() => setAmount(Math.round(totalDebt / 2).toString())}
                  >
                    <Text style={styles.quickChipText}>
                      50% (Rs. {Math.round(totalDebt / 2).toLocaleString()})
                    </Text>
                  </TouchableOpacity>
                )}
                {[1000, 5000, 10000].map(val => (
                  <TouchableOpacity
                    key={val}
                    style={styles.quickChip}
                    onPress={() => setAmount(val.toString())}
                  >
                    <Text style={styles.quickChipText}>{val >= 1000 ? `${val / 1000}k` : val}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Transaction Date */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Date of Return (YYYY-MM-DD)</Text>
              <View style={styles.dateInputWrap}>
                <Ionicons name="calendar-outline" size={18} color={COLORS.textSecondary} style={{ marginRight: 8 }} />
                <TextInput
                  style={styles.textInput}
                  value={date}
                  onChangeText={setDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={COLORS.textMuted}
                />
              </View>
            </View>

            {/* Optional Note */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Note / Description (Optional)</Text>
              <TextInput
                style={[styles.textInput, styles.notesInput]}
                placeholder="e.g. Bank transfer, cash return, partial settlement"
                placeholderTextColor={COLORS.textMuted}
                multiline
                numberOfLines={2}
                value={notes}
                onChangeText={setNotes}
              />
            </View>

            {/* Save Button */}
            <TouchableOpacity
              style={[styles.saveBtn, isSubmitting && styles.saveBtnDisabled]}
              onPress={handleSaveCustomRepayment}
              disabled={isSubmitting}
              activeOpacity={0.85}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons name="checkmark-done-sharp" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
                  <Text style={styles.saveBtnText}>Save Return</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* ============================================================== */}
        {/* MODE B: CLEAR BALANCE BY DATE RANGE */}
        {/* ============================================================== */}
        {repayMode === 'DATE_RANGE' && (
          <View>
            <View style={[styles.infoRangeCard, SHADOWS.sm]}>
              <Ionicons name="time-outline" size={20} color="#059669" style={{ marginRight: 8 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.infoRangeTitle}>Date Range Clear</Text>
                <Text style={styles.infoRangeSub}>
                  Select start and end dates to clear all transactions in that period at once.
                </Text>
              </View>
            </View>

            {/* Start Date */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>From Date (Start)</Text>
              <View style={styles.dateInputWrap}>
                <Ionicons name="calendar-outline" size={18} color={COLORS.textSecondary} style={{ marginRight: 8 }} />
                <TextInput
                  style={styles.textInput}
                  value={startDate}
                  onChangeText={setStartDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={COLORS.textMuted}
                />
              </View>
            </View>

            {/* End Date */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>To Date (End)</Text>
              <View style={styles.dateInputWrap}>
                <Ionicons name="calendar-outline" size={18} color={COLORS.textSecondary} style={{ marginRight: 8 }} />
                <TextInput
                  style={styles.textInput}
                  value={endDate}
                  onChangeText={setEndDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={COLORS.textMuted}
                />
              </View>
            </View>

            {/* Calculated Period Total */}
            <View style={[styles.periodTotalCard, SHADOWS.sm]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.periodTotalLabel}>TOTAL DUE IN THIS PERIOD</Text>
                {calculatingRange && <ActivityIndicator size="small" color="#059669" />}
              </View>
              <Text style={styles.periodTotalVal}>
                Rs. {rangeTotalDue.toLocaleString()}
              </Text>
              <Text style={styles.periodTotalSub}>
                {rangeLoans.length} records found between {startDate} and {endDate}
              </Text>
            </View>

            {/* Optional Range Notes */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Settlement Note (Optional)</Text>
              <TextInput
                style={[styles.textInput, styles.notesInput]}
                placeholder="e.g. Cleared monthly household balance"
                placeholderTextColor={COLORS.textMuted}
                multiline
                numberOfLines={2}
                value={rangeNotes}
                onChangeText={setRangeNotes}
              />
            </View>

            {/* Clear Balance Button */}
            <TouchableOpacity
              style={[
                styles.saveBtn,
                (rangeTotalDue <= 0 || isSubmitting) && styles.saveBtnDisabled,
              ]}
              onPress={handleSaveDateRangeSettlement}
              disabled={rangeTotalDue <= 0 || isSubmitting}
              activeOpacity={0.85}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons name="checkmark-circle" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
                  <Text style={styles.saveBtnText}>
                    Clear All Balance in This Date Range (Rs. {rangeTotalDue.toLocaleString()})
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  centerBox: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  navBackBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  headerSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  repayBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  repayBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#059669',
  },
  scrollContent: {
    padding: 16,
  },
  debtCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  debtCardLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
  },
  debtCardAmount: {
    fontSize: 26,
    fontWeight: '900',
    color: '#059669',
    marginTop: 4,
  },
  debtStatusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  debtStatusText: {
    fontSize: 11,
    fontWeight: '800',
  },
  debtCardSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 6,
  },
  formGroup: {
    marginBottom: 18,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  memberChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  memberChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  memberChipSelected: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  memberChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  memberChipTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  modeTabsRow: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 12,
    padding: 4,
    marginBottom: 18,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
  },
  modeTabActive: {
    backgroundColor: '#FFFFFF',
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  modeTabTextActive: {
    fontWeight: '800',
    color: '#059669',
  },
  amountInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    paddingHorizontal: 16,
    height: 56,
  },
  currencyPrefix: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginRight: 8,
  },
  amountInput: {
    flex: 1,
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  maxText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
  },
  quickChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  dateInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 14,
    height: 48,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  notesInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    padding: 12,
    height: 70,
    textAlignVertical: 'top',
  },
  infoRangeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  infoRangeTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#065F46',
  },
  infoRangeSub: {
    fontSize: 11,
    color: '#047857',
    marginTop: 2,
  },
  periodTotalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  periodTotalLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textMuted,
  },
  periodTotalVal: {
    fontSize: 22,
    fontWeight: '900',
    color: '#059669',
    marginTop: 4,
  },
  periodTotalSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  saveBtn: {
    backgroundColor: '#059669',
    height: 54,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  saveBtnDisabled: {
    opacity: 0.5,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  deniedTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 14,
    marginBottom: 8,
  },
  deniedSub: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  backBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
  },
  backBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  lockedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  lockedAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#ECFDF5',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#A7F3D0',
  },
  lockedAvatarText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#059669',
  },
  lockedCardSub: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
  },
  lockedCardName: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  lockedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  lockedPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
  },
  directionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  directionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  directionBtnActiveRepay: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  directionBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  directionBtnTextActive: {
    color: '#FFFFFF',
  },
  directionBtnSub: {
    fontSize: 10,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  directionBtnSubActive: {
    color: 'rgba(255,255,255,0.85)',
  },
});
