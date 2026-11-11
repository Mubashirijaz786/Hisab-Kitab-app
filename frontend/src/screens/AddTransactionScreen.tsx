import React, { useState, useEffect, useMemo, useRef } from 'react';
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
import { UserProfile, FamilyRelationship, FamilyTransactionType } from '../types';
import { COLORS, SHADOWS } from '../constants/theme';
import { CATEGORIES } from '../constants/categories';

type AddTxRouteProp = RouteProp<RootStackParamList, 'AddTransaction'>;

export const AddTransactionScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const route = useRoute<AddTxRouteProp>();
  const navigation = useNavigation<any>();
  const { user } = useAuth();

  const isSuperAdmin = user?.role === 'super_admin';
  const scopedContactId = route.params?.contactId;
  const isScoped = Boolean(scopedContactId);

  const [members, setMembers] = useState<UserProfile[]>([]);
  const [relationships, setRelationships] = useState<FamilyRelationship[]>([]);
  const [loading, setLoading] = useState(true);

  const initialType = route.params?.initialType;

  // Transaction fields
  const [txType, setTxType] = useState<FamilyTransactionType>(
    initialType === 'REPAYMENT' ? 'REPAYMENT' : 'LOAN'
  );
  const [scopedRole, setScopedRole] = useState<'GIVES' | 'RECEIVES'>('GIVES');
  const [counterpartyId, setCounterpartyId] = useState<string>('');
  const [centralLenderId, setCentralLenderId] = useState<string>('');
  const [centralBorrowerId, setCentralBorrowerId] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('loan');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    if (route.params?.initialType === 'REPAYMENT') {
      setTxType('REPAYMENT');
    } else if (route.params?.initialType === 'LOAN') {
      setTxType('LOAN');
    }
  }, [route.params?.initialType]);

  // Load members and relationships
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [allMembers, allRels] = await Promise.all([
          familyService.getFamilyMembers(),
          familyService.getFamilyRelationships(),
        ]);
        setMembers(allMembers);
        setRelationships(allRels);

        if (isScoped && scopedContactId) {
          // Find connected members for the scoped person
          const connectedIds = new Set<string>();
          allRels.forEach(r => {
            if (r.status === 'archived') return;
            if (r.member_a_id === scopedContactId && r.member_b_id !== scopedContactId) {
              connectedIds.add(r.member_b_id);
            } else if (r.member_b_id === scopedContactId && r.member_a_id !== scopedContactId) {
              connectedIds.add(r.member_a_id);
            }
          });
          const connectedList = allMembers.filter(m => connectedIds.has(m.id));
          if (connectedList.length > 0) {
            setCounterpartyId(connectedList[0].id);
          }
        } else {
          // Central ledger mode
          if (allMembers.length > 0) {
            const defaultLender = user?.id || allMembers[0].id;
            setCentralLenderId(defaultLender);

            // Find connected members for default lender
            const connectedIds = new Set<string>();
            allRels.forEach(r => {
              if (r.status === 'archived') return;
              if (r.member_a_id === defaultLender && r.member_b_id !== defaultLender) {
                connectedIds.add(r.member_b_id);
              } else if (r.member_b_id === defaultLender && r.member_a_id !== defaultLender) {
                connectedIds.add(r.member_a_id);
              }
            });
            const connectedList = allMembers.filter(m => connectedIds.has(m.id));
            if (connectedList.length > 0) {
              setCentralBorrowerId(connectedList[0].id);
            } else {
              setCentralBorrowerId('');
            }
          }
        }
      } catch (err) {
        console.error('Failed to load transaction data:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [scopedContactId, isScoped, user?.id]);

  // Helper: get members connected to a given target
  const getConnectedMembersFor = (targetId: string): UserProfile[] => {
    if (!targetId) return [];
    const connectedIds = new Set<string>();
    relationships.forEach(r => {
      if (r.status === 'archived') return;
      if (r.member_a_id === targetId && r.member_b_id !== targetId) {
        connectedIds.add(r.member_b_id);
      } else if (r.member_b_id === targetId && r.member_a_id !== targetId) {
        connectedIds.add(r.member_a_id);
      }
    });
    return members.filter(m => connectedIds.has(m.id) && m.id !== targetId);
  };

  // Determine effective lender and borrower
  const scopedMember = useMemo(
    () => members.find(m => m.id === scopedContactId),
    [members, scopedContactId]
  );

  const effectiveLenderId = isScoped
    ? scopedRole === 'GIVES'
      ? scopedContactId!
      : counterpartyId
    : centralLenderId;

  const effectiveBorrowerId = isScoped
    ? scopedRole === 'GIVES'
      ? counterpartyId
      : scopedContactId!
    : centralBorrowerId;

  const lenderObj = members.find(m => m.id === effectiveLenderId);
  const borrowerObj = members.find(m => m.id === effectiveBorrowerId);

  // Available counterparties / borrowers
  const availableCounterparties = useMemo(() => {
    if (isScoped && scopedContactId) {
      return getConnectedMembersFor(scopedContactId);
    }
    return [];
  }, [isScoped, scopedContactId, relationships, members]);

  const availableCentralBorrowers = useMemo(() => {
    if (!isScoped && centralLenderId) {
      return getConnectedMembersFor(centralLenderId);
    }
    return [];
  }, [isScoped, centralLenderId, relationships, members]);

  // Handle switching central lender
  const handleSelectCentralLender = (newLenderId: string) => {
    setCentralLenderId(newLenderId);
    const connected = getConnectedMembersFor(newLenderId);
    if (connected.length > 0) {
      if (!connected.some(m => m.id === centralBorrowerId)) {
        setCentralBorrowerId(connected[0].id);
      }
    } else {
      setCentralBorrowerId('');
    }
  };

  if (!isSuperAdmin) {
    return (
      <View style={[styles.container, styles.centerBox, { paddingTop: insets.top }]}>
        <Ionicons name="lock-closed" size={48} color={COLORS.coralRed} />
        <Text style={styles.deniedTitle}>Read-Only Access</Text>
        <Text style={styles.deniedSub}>
          Family members have read-only access and cannot record transactions. All financial entries are managed exclusively by the Super Admin.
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
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={{ marginTop: 12, color: COLORS.textSecondary, fontSize: 13, fontWeight: '600' }}>
          Loading family ledger...
        </Text>
      </View>
    );
  }

  const handleSubmit = async () => {
    if (isSubmittingRef.current) return;

    const numAmt = parseFloat(amount);
    if (isNaN(numAmt) || numAmt <= 0) {
      Alert.alert('Required', 'Please enter a valid amount greater than zero.');
      return;
    }

    if (!effectiveLenderId || !effectiveBorrowerId) {
      Alert.alert('Required', 'Please select both parties for this transaction.');
      return;
    }

    if (effectiveLenderId === effectiveBorrowerId) {
      Alert.alert('Invalid Selection', 'Lender and Borrower must be different family members.');
      return;
    }

    // Strict Connection Validation: Loan/Repayment only allowed if actively connected
    const hasActiveConnection = relationships.some(
      r =>
        ((r.member_a_id === effectiveLenderId && r.member_b_id === effectiveBorrowerId) ||
          (r.member_a_id === effectiveBorrowerId && r.member_b_id === effectiveLenderId)) &&
        r.status !== 'archived'
    );

    if (!hasActiveConnection) {
      Alert.alert(
        'Connection Required',
        `No active financial link exists between ${lenderObj?.full_name || 'Lender'} and ${
          borrowerObj?.full_name || 'Borrower'
        }.\n\nPlease connect them first via the Dashboard Connections tab.`
      );
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      if (txType === 'LOAN') {
        const res = await transactionService.createFamilyLoan({
          lenderId: effectiveLenderId,
          borrowerId: effectiveBorrowerId,
          amount: numAmt,
          categoryId,
          notes: notes.trim() || undefined,
        });

        if (res.transaction) {
          Alert.alert('Success', 'Loan advance successfully recorded!');
          navigation.goBack();
        } else {
          Alert.alert('Error', res.error || 'Failed to record loan.');
        }
      } else {
        const res = await transactionService.createFamilyRepayment({
          lenderId: effectiveLenderId,
          borrowerId: effectiveBorrowerId,
          amount: numAmt,
          notes: notes.trim() || undefined,
        });

        if (res.transaction) {
          Alert.alert('Success', 'Repayment successfully recorded!');
          navigation.goBack();
        } else {
          Alert.alert('Error', res.error || 'Failed to record repayment.');
        }
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const hasNoConnections = isScoped
    ? availableCounterparties.length === 0
    : availableCentralBorrowers.length === 0;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.container, { paddingTop: insets.top }]}
    >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.closeBtn}>
          <Ionicons name="close" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.headerTitle}>
            {isScoped ? `Record for ${scopedMember?.full_name || 'Member'}` : 'Record Financial Entry'}
          </Text>
          <Text style={styles.headerSub}>
            {isScoped ? 'Member Scoped Ledger' : 'Admin Central Family Ledger'}
          </Text>
        </View>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom + 120, 160) }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {/* Scoped vs Central Mode Header Banner */}
        {isScoped && scopedMember ? (
          <View style={styles.scopedBanner}>
            <View style={styles.bannerBadgeRow}>
              <View style={styles.scopedBadge}>
                <Ionicons name="person-circle" size={16} color="#0284C7" style={{ marginRight: 4 }} />
                <Text style={styles.scopedBadgeText}>SCOPED MEMBER LEDGER</Text>
              </View>
            </View>
            <Text style={styles.scopedBannerTitle}>{scopedMember.full_name}</Text>
            <Text style={styles.scopedBannerDesc}>
              This entry is locked to {scopedMember.full_name}'s ledger. You can only record records between {scopedMember.full_name} and their connected family members.
            </Text>
          </View>
        ) : (
          <View style={styles.centralBanner}>
            <View style={styles.bannerBadgeRow}>
              <View style={styles.centralBadge}>
                <Ionicons name="globe-outline" size={16} color="#0D9488" style={{ marginRight: 4 }} />
                <Text style={styles.centralBadgeText}>CENTRAL FAMILY LEDGER</Text>
              </View>
            </View>
            <Text style={styles.centralBannerTitle}>Family Office Master Entry</Text>
            <Text style={styles.centralBannerDesc}>
              Record financial advances between any connected family members. Borrower choices are automatically limited to members who have an active link.
            </Text>
          </View>
        )}

        {/* Type Selector (Loan vs Repayment) */}
        <View style={styles.typeSelectorWrap}>
          <TouchableOpacity
            style={[styles.typeTab, txType === 'LOAN' && styles.typeTabActiveLoan]}
            onPress={() => setTxType('LOAN')}
          >
            <Ionicons
              name="cash-outline"
              size={18}
              color={txType === 'LOAN' ? '#FFFFFF' : COLORS.textSecondary}
              style={{ marginRight: 6 }}
            />
            <Text style={[styles.typeTabText, txType === 'LOAN' && styles.typeTabTextActive]}>
              Record Loan
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.typeTab, txType === 'REPAYMENT' && styles.typeTabActiveRepay]}
            onPress={() => setTxType('REPAYMENT')}
          >
            <Ionicons
              name="checkmark-circle-outline"
              size={18}
              color={txType === 'REPAYMENT' ? '#FFFFFF' : COLORS.textSecondary}
              style={{ marginRight: 6 }}
            />
            <Text style={[styles.typeTabText, txType === 'REPAYMENT' && styles.typeTabTextActive]}>
              Record Repayment
            </Text>
          </TouchableOpacity>
        </View>

        {/* Direction Card Summary */}
        <View style={[styles.directionCard, SHADOWS.sm]}>
          <View style={styles.directionParticipant}>
            <Text style={styles.directionRoleLabel}>
              {txType === 'LOAN' ? 'LENDER (GIVES)' : 'LENDER (RECEIVES BACK)'}
            </Text>
            <Text style={styles.directionParticipantName} numberOfLines={1}>
              {lenderObj?.full_name || 'Select Lender'}
            </Text>
          </View>
          <Ionicons
            name="arrow-forward"
            size={22}
            color={COLORS.primary}
            style={{ marginHorizontal: 12 }}
          />
          <View style={styles.directionParticipant}>
            <Text style={styles.directionRoleLabel}>
              {txType === 'LOAN' ? 'BORROWER (RECEIVES)' : 'BORROWER (PAYS BACK)'}
            </Text>
            <Text style={styles.directionParticipantName} numberOfLines={1}>
              {borrowerObj?.full_name || 'Select Borrower'}
            </Text>
          </View>
        </View>

        {/* ======================================================== */}
        {/* MODE 1: SCOPED LEDGER - SPECIFIC PERSON LOCKED           */}
        {/* ======================================================== */}
        {isScoped && scopedMember ? (
          <View style={styles.sectionCard}>
            <Text style={styles.fieldLabel}>
              Role of {scopedMember.full_name} in this transaction:
            </Text>
            <View style={styles.roleToggleRow}>
              <TouchableOpacity
                style={[
                  styles.roleToggleBtn,
                  scopedRole === 'GIVES' && styles.roleToggleBtnActive,
                ]}
                onPress={() => setScopedRole('GIVES')}
              >
                <Ionicons
                  name={txType === 'LOAN' ? 'arrow-up-circle-outline' : 'checkmark-circle-outline'}
                  size={18}
                  color={scopedRole === 'GIVES' ? '#FFFFFF' : COLORS.primary}
                  style={{ marginRight: 6 }}
                />
                <Text
                  style={[
                    styles.roleToggleText,
                    scopedRole === 'GIVES' && styles.roleToggleTextActive,
                  ]}
                >
                  {txType === 'LOAN'
                    ? `${scopedMember.full_name} is Giving Loan (Lender)`
                    : `${scopedMember.full_name} is Receiving Repayment (Lender)`}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.roleToggleBtn,
                  scopedRole === 'RECEIVES' && styles.roleToggleBtnActive,
                ]}
                onPress={() => setScopedRole('RECEIVES')}
              >
                <Ionicons
                  name={txType === 'LOAN' ? 'arrow-down-circle-outline' : 'return-down-back-outline'}
                  size={18}
                  color={scopedRole === 'RECEIVES' ? '#FFFFFF' : COLORS.primary}
                  style={{ marginRight: 6 }}
                />
                <Text
                  style={[
                    styles.roleToggleText,
                    scopedRole === 'RECEIVES' && styles.roleToggleTextActive,
                  ]}
                >
                  {txType === 'LOAN'
                    ? `${scopedMember.full_name} is Taking Loan (Borrower)`
                    : `${scopedMember.full_name} is Returning Money (Borrower)`}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Counterparty Selection (ONLY Connected Members for this person!) */}
            <Text style={[styles.fieldLabel, { marginTop: 16 }]}>
              {txType === 'LOAN'
                ? (scopedRole === 'GIVES'
                    ? `Select Connected Borrower (Receiving loan from ${scopedMember.full_name}):`
                    : `Select Connected Lender (Giving loan to ${scopedMember.full_name}):`)
                : (scopedRole === 'GIVES'
                    ? `Select Connected Member (Returning repayment to ${scopedMember.full_name}):`
                    : `Select Connected Member (${scopedMember.full_name} is returning repayment to):`)}
            </Text>

            {availableCounterparties.length === 0 ? (
              <View style={styles.noConnectionNotice}>
                <Ionicons name="alert-circle" size={20} color="#D97706" style={{ marginRight: 8 }} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.noConnectionNoticeTitle}>No Connected Members Found</Text>
                  <Text style={styles.noConnectionNoticeDesc}>
                    {scopedMember.full_name} has no active connections with other members yet. Please go to the Dashboard Connections tab and link them first.
                  </Text>
                </View>
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pickerScroll}>
                {availableCounterparties.map(m => (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.pill, counterpartyId === m.id && styles.pillActive]}
                    onPress={() => setCounterpartyId(m.id)}
                  >
                    <Ionicons
                      name="link"
                      size={14}
                      color={counterpartyId === m.id ? '#FFFFFF' : COLORS.primary}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.pillText, counterpartyId === m.id && styles.pillTextActive]}>
                      {m.full_name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
          </View>
        ) : (
          /* ======================================================== */
          /* MODE 2: CENTRAL LEDGER - CHOOSE LENDER & CONNECTED BORROWER */
          /* ======================================================== */
          <View style={styles.sectionCard}>
            {/* 1. Lender Selector */}
            <Text style={styles.fieldLabel}>
              {txType === 'LOAN'
                ? 'Select Lender (Family Member Giving Funds)'
                : 'Select Lender (Family Member Receiving Repayment)'}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pickerScroll}>
              {members.map(m => (
                <TouchableOpacity
                  key={m.id}
                  style={[styles.pill, centralLenderId === m.id && styles.pillActive]}
                  onPress={() => handleSelectCentralLender(m.id)}
                >
                  <Text style={[styles.pillText, centralLenderId === m.id && styles.pillTextActive]}>
                    {m.full_name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* 2. Borrower Selector - ONLY CONNECTED WITH SELECTED LENDER */}
            <Text style={[styles.fieldLabel, { marginTop: 14 }]}>
              {txType === 'LOAN'
                ? `Select Connected Borrower (Receiving Funds from ${lenderObj?.full_name || 'Lender'})`
                : `Select Connected Borrower (Repaying Funds to ${lenderObj?.full_name || 'Lender'})`}
            </Text>

            {availableCentralBorrowers.length === 0 ? (
              <View style={styles.noConnectionNotice}>
                <Ionicons name="alert-circle" size={20} color="#D97706" style={{ marginRight: 8 }} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.noConnectionNoticeTitle}>No Mutual Connection</Text>
                  <Text style={styles.noConnectionNoticeDesc}>
                    {lenderObj?.full_name || 'This member'} has no active connection with other members. Establish a link in the Connections tab before adding a loan.
                  </Text>
                </View>
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pickerScroll}>
                {availableCentralBorrowers.map(m => (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.pill, centralBorrowerId === m.id && styles.pillActive]}
                    onPress={() => setCentralBorrowerId(m.id)}
                  >
                    <Ionicons
                      name="link"
                      size={14}
                      color={centralBorrowerId === m.id ? '#FFFFFF' : COLORS.primary}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.pillText, centralBorrowerId === m.id && styles.pillTextActive]}>
                      {m.full_name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
          </View>
        )}

        {/* Amount Input */}
        <Text style={styles.fieldLabel}>Amount (PKR)</Text>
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

        {/* Category Selector (for loans) */}
        {txType === 'LOAN' && (
          <>
            <Text style={styles.fieldLabel}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pickerScroll}>
              {CATEGORIES.map(cat => (
                <TouchableOpacity
                  key={cat.id}
                  style={[styles.catPill, categoryId === cat.id && styles.catPillActive]}
                  onPress={() => setCategoryId(cat.id)}
                >
                  <Text style={[styles.catPillText, categoryId === cat.id && styles.catPillTextActive]}>
                    {cat.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        )}

        {/* Description / Notes */}
        <Text style={styles.fieldLabel}>Description / Notes (Optional)</Text>
        <TextInput
          style={styles.notesInput}
          placeholder="e.g. Personal emergency assistance, business advance, household support..."
          placeholderTextColor={COLORS.textMuted}
          multiline
          numberOfLines={3}
          value={notes}
          onChangeText={setNotes}
        />

        {/* Submit Button */}
        <TouchableOpacity
          style={[
            styles.submitBtn,
            (isSubmitting || hasNoConnections) && { opacity: 0.6 },
          ]}
          onPress={handleSubmit}
          disabled={isSubmitting || hasNoConnections}
          activeOpacity={0.8}
        >
          {isSubmitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.submitBtnText}>
              {hasNoConnections
                ? 'Cannot Record (Connection Required)'
                : txType === 'LOAN'
                ? 'Record Loan Advance'
                : 'Record Repayment'}
            </Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  centerBox: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 30,
  },
  deniedTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: COLORS.coralRed,
    marginTop: 12,
  },
  deniedSub: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 18,
  },
  backBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
    marginTop: 20,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardBorder,
  },
  closeBtn: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  headerSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  bannerBadgeRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  scopedBanner: {
    backgroundColor: '#F0F9FF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    padding: 14,
    marginBottom: 16,
  },
  scopedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  scopedBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#0284C7',
    letterSpacing: 0.5,
  },
  scopedBannerTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: '#0C4A6E',
    marginTop: 2,
  },
  scopedBannerDesc: {
    fontSize: 12,
    color: '#0369A1',
    lineHeight: 17,
    marginTop: 4,
  },
  centralBanner: {
    backgroundColor: '#F0FDFA',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CCFBF1',
    padding: 14,
    marginBottom: 16,
  },
  centralBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#CCFBF1',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  centralBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#0D9488',
    letterSpacing: 0.5,
  },
  centralBannerTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#134E4A',
    marginTop: 2,
  },
  centralBannerDesc: {
    fontSize: 12,
    color: '#0F766E',
    lineHeight: 17,
    marginTop: 4,
  },
  typeSelectorWrap: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
    marginBottom: 16,
  },
  typeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
  },
  typeTabActiveLoan: {
    backgroundColor: COLORS.primary,
  },
  typeTabActiveRepay: {
    backgroundColor: COLORS.success,
  },
  typeTabText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  typeTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  directionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    marginBottom: 16,
  },
  directionParticipant: {
    flex: 1,
  },
  directionRoleLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
  },
  directionParticipantName: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.textPrimary,
    marginTop: 4,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    marginBottom: 16,
  },
  roleToggleRow: {
    gap: 8,
    marginTop: 6,
  },
  roleToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  roleToggleBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  roleToggleText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
    flex: 1,
  },
  roleToggleTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  pickerScroll: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    marginRight: 8,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  pillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  pillTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  catPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    marginRight: 8,
    marginTop: 4,
  },
  catPillActive: {
    backgroundColor: '#334155',
  },
  catPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  catPillTextActive: {
    color: '#FFFFFF',
  },
  amountInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    paddingHorizontal: 16,
    height: 56,
    marginBottom: 16,
  },
  currencyPrefix: {
    fontSize: 20,
    fontWeight: '900',
    color: COLORS.primary,
    marginRight: 8,
  },
  amountInput: {
    flex: 1,
    fontSize: 22,
    fontWeight: '900',
    color: COLORS.textPrimary,
  },
  notesInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: 14,
    fontSize: 14,
    color: COLORS.textPrimary,
    minHeight: 80,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  submitBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  submitBtnText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  noConnectionNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFFBEB',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginVertical: 4,
  },
  noConnectionNoticeTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#92400E',
  },
  noConnectionNoticeDesc: {
    fontSize: 12,
    color: '#B45309',
    marginTop: 2,
    lineHeight: 16,
  },
});
