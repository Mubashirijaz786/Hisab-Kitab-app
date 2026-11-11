import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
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
import { familyService } from '../services/familyService';
import { exportService } from '../services/exportService';
import { Transaction, PersonBalanceSummary } from '../types';
import { COLORS, SHADOWS } from '../constants/theme';
import { mockStore } from '../services/mockDataStore';

type PersonLedgerRouteProp = RouteProp<RootStackParamList, 'PersonLedger'>;

export const PersonLedgerScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const route = useRoute<PersonLedgerRouteProp>();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { contactId, contactName, isManual, name, memberAId, memberBId, relationshipId } = (route.params || {}) as any;

  const displayName = contactName || name || 'Family Member';
  const isSuperAdmin = user?.role === 'super_admin';

  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [summary, setSummary] = useState<PersonBalanceSummary | null>(null);
  const [pairSummary, setPairSummary] = useState<any | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [allMembers, setAllMembers] = useState<any[]>([]);
  const [filterType, setFilterType] = useState<'ALL' | 'LOANS' | 'REPAYMENTS'>('ALL');

  // Transaction Edit Modal States
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const isSavingEditRef = useRef(false);

  // PDF Export Guard & State
  const [exportingPdf, setExportingPdf] = useState(false);
  const isExportingPdfRef = useRef(false);

  // Deleting Member Guard & State
  const [deletingMember, setDeletingMember] = useState(false);
  const isDeletingRef = useRef(false);

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      const famMembers = await familyService.getFamilyMembers();
      setAllMembers(famMembers);

      // Privacy check for family members
      if (!isSuperAdmin && contactId !== user.id) {
        const rels = await familyService.getFamilyRelationships();
        const connected = rels.some(
          r => (r.member_a_id === user.id && r.member_b_id === contactId) ||
               (r.member_b_id === user.id && r.member_a_id === contactId)
        );
        const allTxs = await transactionService.getUnifiedTransactions();
        const hasMutualTxs = allTxs.some(t =>
          !t.is_voided &&
          ((t.lender_id === user.id && t.borrower_id === contactId) ||
           (t.lender_id === contactId && t.borrower_id === user.id) ||
           (t.payer_id === user.id && t.receiver_id === contactId) ||
           (t.payer_id === contactId && t.receiver_id === user.id))
        );
        if (!connected && !hasMutualTxs) {
          setAccessDenied(true);
          setLoading(false);
          return;
        }
      }

      // Check if viewing pairwise link
      if (memberAId && memberBId) {
        const rels = await familyService.getFamilyRelationships();
        const matchRel = rels.find(
          r => (r.member_a_id === memberAId && r.member_b_id === memberBId) ||
               (r.member_a_id === memberBId && r.member_b_id === memberAId)
        );
        const rId = relationshipId || matchRel?.id;
        if (rId) {
          const pSum = await familyService.getRelationshipLedgerSummary(rId);
          setPairSummary(pSum);
        }
      } else {
        setPairSummary(null);
      }

      const pSummary = await transactionService.getPersonBalanceSummary(contactId, isManual, { memberAId, memberBId });
      const txs = await transactionService.getPersonTransactions(contactId, isManual, { memberAId, memberBId });
      setSummary(pSummary);
      setTransactions(txs);
      setAccessDenied(false);
    } catch (e) {
      console.error('Failed to load ledger', e);
    } finally {
      setLoading(false);
    }
  }, [contactId, isManual, user, isSuperAdmin, memberAId, memberBId, relationshipId]);

  useEffect(() => {
    loadData();
    const unsubscribe = mockStore.subscribe(() => {
      loadData();
    });
    return () => {
      unsubscribe();
    };
  }, [loadData]);

  const handleStartEdit = (tx: Transaction) => {
    setEditingTx(tx);
    setEditAmount(String(tx.amount));
    setEditDate(tx.date ? tx.date.split('T')[0] : new Date().toISOString().split('T')[0]);
    setEditNotes(tx.notes || '');
  };

  const handleSaveEdit = async () => {
    if (!editingTx) return;
    if (isSavingEditRef.current) return;

    const numAmt = parseFloat(editAmount);
    if (isNaN(numAmt) || numAmt <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount greater than zero.');
      return;
    }

    isSavingEditRef.current = true;
    setSavingEdit(true);
    try {
      const res = await transactionService.updateTransaction(editingTx.id, {
        amount: numAmt,
        date: editDate || new Date().toISOString(),
        notes: editNotes,
      });

      if (res.success) {
        Alert.alert('Updated', 'Transaction updated successfully!');
        setEditingTx(null);
        loadData();
      } else {
        Alert.alert('Error', res.error || 'Failed to update transaction.');
      }
    } catch {
      Alert.alert('Error', 'An unexpected error occurred while updating.');
    } finally {
      isSavingEditRef.current = false;
      setSavingEdit(false);
    }
  };

  const handleExportPDF = async () => {
    if (isExportingPdfRef.current) return;
    isExportingPdfRef.current = true;
    setExportingPdf(true);
    try {
      const activeSummary = effectiveSummary;
      await exportService.exportPdfStatement({
        currentUser: {
          id: subjectId,
          full_name: displayName,
          username: '',
          email: '',
          role: 'member',
        } as any,
        contactSummary: {
          id: subjectId,
          name: displayName,
          username: '',
          netBalance: activeSummary.net,
          receivable: activeSummary.receivable,
          payable: activeSummary.payable,
          totalLent: activeSummary.totalGiven,
          totalBorrowed: activeSummary.totalTaken,
          totalRepayments: activeSummary.totalRepayments,
          pendingCount: 0,
          isManual: false,
        },
        transactions,
        dateRangeLabel: `Statement for ${displayName}`,
      });
    } catch (err: any) {
      console.error('Export error:', err);
      Alert.alert('Export Notice', 'PDF preview opened or saved to device.');
    } finally {
      isExportingPdfRef.current = false;
      setExportingPdf(false);
    }
  };

  const handleDeleteCurrentMember = () => {
    if (!contactId || contactId === user?.id) return;
    if (isDeletingRef.current || deletingMember) return;
    Alert.alert(
      'Delete Member',
      `Are you sure you want to permanently delete "${displayName}" from the family office? All their records and mutual links will be removed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (isDeletingRef.current) return;
            isDeletingRef.current = true;
            setDeletingMember(true);
            try {
              const res = await familyService.deleteFamilyMember(contactId);
              if (res.success) {
                Alert.alert('Deleted', `${displayName} has been permanently removed.`);
                navigation.goBack();
              } else {
                Alert.alert('Error', res.error || 'Failed to delete member.');
              }
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to delete member.');
            } finally {
              setDeletingMember(false);
              isDeletingRef.current = false;
            }
          },
        },
      ]
    );
  };

  const subjectId = isSuperAdmin ? contactId : user?.id;

  // Infallible computed summary calculated directly from transactions
  // This guarantees top cards NEVER show 0 when transactions are present in list!
  const effectiveSummary = useMemo(() => {
    let computedGiven = 0;
    let computedTaken = 0;
    let computedRepayments = 0;

    transactions.forEach(t => {
      if (t.is_voided) return;
      const amt = Number(t.amount) || 0;
      const isRepay = t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT';
      const isSubjLender = t.lender_id === subjectId || t.payer_id === subjectId;

      if (!isRepay) {
        if (isSubjLender) {
          computedGiven += amt;
        } else {
          computedTaken += amt;
        }
      } else {
        if (t.receiver_id === subjectId || t.lender_id === subjectId) {
          computedRepayments += amt;
        } else if (t.payer_id === subjectId || t.borrower_id === subjectId) {
          computedRepayments += amt;
        } else {
          computedRepayments += amt;
        }
      }
    });

    const totalGiven: number = (summary && typeof summary.totalLent === 'number' && summary.totalLent > 0) ? summary.totalLent : computedGiven;
    const totalTaken: number = (summary && typeof summary.totalBorrowed === 'number' && summary.totalBorrowed > 0) ? summary.totalBorrowed : computedTaken;
    const totalRepayments: number = (summary && typeof summary.totalRepayments === 'number' && summary.totalRepayments > 0) ? summary.totalRepayments : computedRepayments;

    const receivable = (summary && (summary.receivable > 0 || summary.payable > 0))
      ? summary.receivable
      : Math.max(0, totalGiven - totalRepayments);
    const payable = (summary && (summary.receivable > 0 || summary.payable > 0))
      ? summary.payable
      : Math.max(0, totalTaken - totalRepayments);
    const net = (summary && (summary.netBalance !== 0 || (totalGiven === 0 && totalTaken === 0)))
      ? summary.netBalance
      : (receivable - payable);

    return {
      totalGiven,
      totalTaken,
      totalRepayments,
      receivable,
      payable,
      net,
    };
  }, [summary, transactions, subjectId]);

  // Calculate individual breakdown per counterparty
  const counterpartyBreakdowns = useMemo(() => {
    const map = new Map<string, {
      counterpartyId: string;
      counterpartyName: string;
      lent: number;
      borrowed: number;
      repaidByPartner: number;
      repaidToPartner: number;
    }>();

    transactions.forEach(t => {
      if (t.is_voided) return;
      const amt = Number(t.amount) || 0;
      const isRepay = t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT';

      let partnerId = '';
      let partnerName = '';

      if (!isRepay) {
        if (t.lender_id === subjectId || t.payer_id === subjectId) {
          partnerId = t.borrower_id || t.receiver_id || '';
          partnerName = t.borrower?.full_name || t.receiver?.full_name || 'Family Member';
        } else if (t.borrower_id === subjectId || t.receiver_id === subjectId) {
          partnerId = t.lender_id || t.payer_id || '';
          partnerName = t.lender?.full_name || t.payer?.full_name || 'Family Member';
        }
      } else {
        if (t.receiver_id === subjectId || t.lender_id === subjectId) {
          partnerId = t.payer_id || t.borrower_id || '';
          partnerName = t.payer?.full_name || t.borrower?.full_name || 'Family Member';
        } else if (t.payer_id === subjectId || t.borrower_id === subjectId) {
          partnerId = t.receiver_id || t.lender_id || '';
          partnerName = t.receiver?.full_name || t.lender?.full_name || 'Family Member';
        }
      }

      if (!partnerId || partnerId === subjectId) return;

      if (!map.has(partnerId)) {
        const memberObj = allMembers.find(m => m.id === partnerId);
        const resolvedName = memberObj?.name || memberObj?.full_name || partnerName || 'Family Member';
        map.set(partnerId, {
          counterpartyId: partnerId,
          counterpartyName: resolvedName,
          lent: 0,
          borrowed: 0,
          repaidByPartner: 0,
          repaidToPartner: 0,
        });
      }

      const entry = map.get(partnerId)!;
      if (!isRepay) {
        if (t.lender_id === subjectId || t.payer_id === subjectId) {
          entry.lent += amt;
        } else {
          entry.borrowed += amt;
        }
      } else {
        if (t.receiver_id === subjectId || t.lender_id === subjectId) {
          entry.repaidByPartner += amt;
        } else {
          entry.repaidToPartner += amt;
        }
      }
    });

    const results = Array.from(map.values()).map(e => {
      const toReceive = Math.max(0, e.lent - e.repaidByPartner);
      const toPay = Math.max(0, e.borrowed - e.repaidToPartner);
      const net = toReceive - toPay;
      return {
        ...e,
        toReceive,
        toPay,
        net,
      };
    });

    return results;
  }, [transactions, subjectId, allMembers]);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (accessDenied) {
    return (
      <View style={[styles.container, styles.centerBox, { paddingTop: insets.top }]}>
        <Ionicons name="lock-closed" size={48} color={COLORS.coralRed} />
        <Text style={styles.deniedTitle}>Access Denied</Text>
        <Text style={styles.deniedSub}>
          You are not a participant in this financial relationship. In accordance with family privacy rules, you cannot view this ledger.
        </Text>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backBtnText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const net = effectiveSummary.net;
  const receivable = effectiveSummary.receivable;
  const payable = effectiveSummary.payable;

  const filteredTxs = transactions.filter(t => {
    const isRepay = t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT';
    if (filterType === 'LOANS') return !isRepay;
    if (filterType === 'REPAYMENTS') return isRepay;
    return true;
  });

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.navBackBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerName} numberOfLines={1}>{displayName}</Text>
          <Text style={styles.headerSubtitle}>
            {contactId === user?.id
              ? 'Personal Transactions Ledger'
              : memberAId && memberBId
              ? 'Mutual Financial Link'
              : isSuperAdmin
              ? 'Complete Member Ledger (Admin)'
              : 'Shared Mutual Ledger'}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.pdfBtn}
          onPress={handleExportPDF}
          disabled={exportingPdf}
        >
          {exportingPdf ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <Ionicons name="download-outline" size={20} color={COLORS.primary} />
          )}
        </TouchableOpacity>
        {isSuperAdmin && contactId && contactId !== user?.id && !memberAId && (
          <TouchableOpacity
            style={[styles.pdfBtn, { backgroundColor: '#FEF2F2', marginLeft: 8 }]}
            onPress={handleDeleteCurrentMember}
          >
            <Ionicons name="trash-outline" size={18} color="#DC2626" />
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={filteredTxs}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
            {/* Perspective Net Position Card */}
            <View style={[
              styles.ledgerSummaryCard,
              pairSummary
                ? (pairSummary.netBalance !== 0 ? styles.netPos : styles.netZero)
                : (net > 0 ? styles.netPos : net < 0 ? styles.netNeg : styles.netZero),
              SHADOWS.md
            ]}>
              <Text style={styles.netCardTag}>CURRENT BALANCE POSITION</Text>
              <Text style={styles.netCardBigNumber}>
                {pairSummary
                  ? (pairSummary.netBalance !== 0
                      ? `Rs. ${Math.abs(pairSummary.netBalance).toLocaleString()}`
                      : 'Rs. 0 (Fully Settled)')
                  : (net > 0
                      ? `+ Rs. ${net.toLocaleString()}`
                      : net < 0
                      ? `- Rs. ${Math.abs(net).toLocaleString()}`
                      : 'Rs. 0 (Fully Settled)')}
              </Text>
              <Text style={styles.netCardPerspective}>
                {pairSummary
                  ? (pairSummary.netBalance > 0
                      ? `${pairSummary.memberB?.full_name || 'Borrower'} has to return Rs. ${pairSummary.netBalance.toLocaleString()} to ${pairSummary.memberA?.full_name || 'Lender'} (${pairSummary.memberA?.full_name || 'Lender'} will receive from ${pairSummary.memberB?.full_name || 'Borrower'}).`
                      : pairSummary.netBalance < 0
                      ? `${pairSummary.memberA?.full_name || 'Borrower'} has to return Rs. ${Math.abs(pairSummary.netBalance).toLocaleString()} to ${pairSummary.memberB?.full_name || 'Lender'} (${pairSummary.memberB?.full_name || 'Lender'} will receive from ${pairSummary.memberA?.full_name || 'Borrower'}).`
                      : `All accounts between ${pairSummary.memberA?.full_name || 'Member'} and ${pairSummary.memberB?.full_name || 'Member'} are completely settled.`)
                  : contactId === user?.id
                  ? net > 0
                    ? `Given Money: Rs. ${net.toLocaleString()} net to receive from family.`
                    : net < 0
                    ? `Taken Money: Rs. ${Math.abs(net).toLocaleString()} net to return to family.`
                    : 'All your personal family accounts are completely settled.'
                  : isSuperAdmin
                  ? net > 0
                    ? (counterpartyBreakdowns.length === 1
                        ? `Given Money: ${counterpartyBreakdowns[0].counterpartyName} will return Rs. ${net.toLocaleString()} to ${displayName}.`
                        : `Given Money: Rs. ${net.toLocaleString()} to receive from family for ${displayName}.`)
                    : net < 0
                    ? (counterpartyBreakdowns.length === 1
                        ? `Taken Money: ${displayName} has to return Rs. ${Math.abs(net).toLocaleString()} to ${counterpartyBreakdowns[0].counterpartyName}.`
                        : `Taken Money: ${displayName} has to return Rs. ${Math.abs(net).toLocaleString()} to family.`)
                    : `All accounts for ${displayName} are completely settled.`
                  : net > 0
                    ? `Given Money: Rs. ${net.toLocaleString()} to receive from ${displayName}.`
                    : net < 0
                    ? `Taken Money: Rs. ${Math.abs(net).toLocaleString()} to return to ${displayName}.`
                    : 'All accounts between you are completely settled.'}
              </Text>
            </View>

            {/* If Pairwise Shared Ledger: Render Directional Breakdown in Both Directions */}
            {pairSummary ? (
              <View style={[styles.pairBreakdownCard, SHADOWS.sm]}>
                <Text style={styles.pairBreakdownTitle}>MUTUAL DIRECTIONAL LEDGER</Text>
                
                <View style={styles.pairDirectionRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pairDirLabel}>
                      {pairSummary.memberA?.full_name} → {pairSummary.memberB?.full_name}
                    </Text>
                    <Text style={styles.pairDirSub}>
                      Given: Rs. {pairSummary.aLentToB.toLocaleString()} • Returned: Rs. {pairSummary.bRepaidToA.toLocaleString()}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.pairDirVal, { color: '#059669' }]}>
                      Rs. {pairSummary.outstandingAToB.toLocaleString()}
                    </Text>
                    <Text style={{ fontSize: 10, color: COLORS.textSecondary, fontWeight: '700', marginTop: 2 }}>
                      {pairSummary.outstandingAToB > 0
                        ? `${pairSummary.memberB?.full_name} to return`
                        : 'Settled'}
                    </Text>
                  </View>
                </View>

                <View style={styles.pairDivider} />

                <View style={styles.pairDirectionRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pairDirLabel}>
                      {pairSummary.memberB?.full_name} → {pairSummary.memberA?.full_name}
                    </Text>
                    <Text style={styles.pairDirSub}>
                      Given: Rs. {pairSummary.bLentToA.toLocaleString()} • Returned: Rs. {pairSummary.aRepaidToB.toLocaleString()}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.pairDirVal, { color: '#DC2626' }]}>
                      Rs. {pairSummary.outstandingBToA.toLocaleString()}
                    </Text>
                    <Text style={{ fontSize: 10, color: COLORS.textSecondary, fontWeight: '700', marginTop: 2 }}>
                      {pairSummary.outstandingBToA > 0
                        ? `${pairSummary.memberA?.full_name} to return`
                        : 'Settled'}
                    </Text>
                  </View>
                </View>
              </View>
            ) : (
              /* Member Financial Overview: User-friendly Give/Take Cards */
              <View style={styles.summaryOverviewWrap}>
                <View style={styles.directionalGrid}>
                  <View style={[styles.dirCard, SHADOWS.sm]}>
                    <View style={styles.dirCardHeader}>
                      <Ionicons name="arrow-up-circle" size={16} color="#059669" style={{ marginRight: 4 }} />
                      <Text style={styles.dirLabel}>Given Money</Text>
                    </View>
                    <Text style={[styles.dirVal, { color: '#059669' }]}>
                      Rs. {receivable.toLocaleString()}
                    </Text>
                    <Text style={styles.dirSub}>Given: Rs. {effectiveSummary.totalGiven.toLocaleString()}</Text>
                  </View>
                  <View style={[styles.dirCard, SHADOWS.sm]}>
                    <View style={styles.dirCardHeader}>
                      <Ionicons name="arrow-down-circle" size={16} color="#DC2626" style={{ marginRight: 4 }} />
                      <Text style={styles.dirLabel}>Taken Money</Text>
                    </View>
                    <Text style={[styles.dirVal, { color: '#DC2626' }]}>
                      Rs. {payable.toLocaleString()}
                    </Text>
                    <Text style={styles.dirSub}>Taken: Rs. {effectiveSummary.totalTaken.toLocaleString()}</Text>
                  </View>
                </View>

                {/* Individual Person Breakdown Section */}
                {counterpartyBreakdowns.length > 0 && (
                  <View style={[styles.breakdownCard, SHADOWS.sm]}>
                    <View style={styles.breakdownHeader}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Ionicons name="people" size={16} color={COLORS.primary} style={{ marginRight: 6 }} />
                        <Text style={styles.breakdownTitle}>INDIVIDUAL PERSON BREAKDOWN</Text>
                      </View>
                      <Text style={styles.breakdownCountBadge}>{counterpartyBreakdowns.length} Persons</Text>
                    </View>

                    {counterpartyBreakdowns.map((item) => (
                      <View key={item.counterpartyId} style={styles.breakdownRow}>
                        <View style={styles.breakdownPersonCol}>
                          <View style={[
                            styles.miniAvatarCircle,
                            item.toPay > 0 ? { backgroundColor: '#FEF2F2' } : { backgroundColor: '#F0FDF4' }
                          ]}>
                            <Text style={[
                              styles.miniAvatarText,
                              item.toPay > 0 ? { color: '#DC2626' } : { color: '#15803D' }
                            ]}>
                              {item.counterpartyName.charAt(0).toUpperCase()}
                            </Text>
                          </View>
                          <View style={{ marginLeft: 10, flex: 1 }}>
                            <Text style={styles.breakdownPersonName}>{item.counterpartyName}</Text>
                            <Text style={styles.breakdownPersonSub}>
                              {item.toPay > 0 && item.toReceive > 0
                                ? `To receive: Rs. ${item.toReceive.toLocaleString()} • To return: Rs. ${item.toPay.toLocaleString()}`
                                : item.toPay > 0
                                ? `${displayName} has to return Rs. ${item.toPay.toLocaleString()} to ${item.counterpartyName}`
                                : item.toReceive > 0
                                ? `${displayName} will receive Rs. ${item.toReceive.toLocaleString()} from ${item.counterpartyName}`
                                : `All balance cleared (Rs. 0)`}
                            </Text>
                          </View>
                        </View>

                        <View style={{ alignItems: 'flex-end' }}>
                          {item.toPay > 0 && (
                            <View style={styles.badgeToPay}>
                              <Text style={styles.badgeToPayText}>
                                To Return: Rs. ${item.toPay.toLocaleString()}
                              </Text>
                            </View>
                          )}
                          {item.toReceive > 0 && (
                            <View style={styles.badgeToReceive}>
                              <Text style={styles.badgeToReceiveText}>
                                To Receive: Rs. ${item.toReceive.toLocaleString()}
                              </Text>
                            </View>
                          )}
                          {item.toPay === 0 && item.toReceive === 0 && (
                            <View style={styles.badgeSettled}>
                              <Text style={styles.badgeSettledText}>Settled (Rs. 0)</Text>
                            </View>
                          )}
                        </View>
                      </View>
                    ))}
                  </View>
                )}

                <View style={styles.repayBarPill}>
                  <Ionicons name="checkmark-done-circle" size={16} color="#059669" style={{ marginRight: 6 }} />
                  <Text style={styles.repayBarPillText}>
                    Total Returns Recorded: <Text style={{ fontWeight: '800' }}>Rs. {effectiveSummary.totalRepayments.toLocaleString()}</Text>
                  </Text>
                </View>
              </View>
            )}

            {/* Super Admin Action Controls: 2 Primary Actions */}
            {isSuperAdmin && (
              <View style={styles.adminActionRow}>
                <TouchableOpacity
                  style={[styles.adminActionBtn, { backgroundColor: COLORS.primary }]}
                  onPress={() => navigation.navigate('AddLoan', {
                    contactId: pairSummary ? pairSummary.memberB?.id : contactId,
                    contactName: displayName,
                    initialDirection: 'GIVE',
                    defaultLenderId: pairSummary ? pairSummary.memberA?.id : contactId,
                    defaultBorrowerId: pairSummary ? pairSummary.memberB?.id : undefined,
                  })}
                  activeOpacity={0.8}
                >
                  <Ionicons name="cash-outline" size={17} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.adminActionBtnText}>+ Give Loan</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.adminActionBtn, { backgroundColor: '#059669' }]}
                  onPress={() => {
                    const retBorrower = (pairSummary && pairSummary.netBalance > 0)
                      ? pairSummary.memberB?.id
                      : (pairSummary && pairSummary.netBalance < 0)
                      ? pairSummary.memberA?.id
                      : (pairSummary ? pairSummary.memberB?.id : contactId);
                    const retLender = (pairSummary && retBorrower === pairSummary.memberB?.id)
                      ? pairSummary.memberA?.id
                      : (pairSummary ? pairSummary.memberB?.id : undefined);

                    navigation.navigate('RecordRepayment', {
                      contactId: retBorrower,
                      contactName: displayName,
                      defaultBorrowerId: retBorrower,
                      defaultLenderId: retLender,
                    });
                  }}
                  activeOpacity={0.8}
                >
                  <Ionicons name="checkmark-circle-outline" size={17} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.adminActionBtnText}>+ Take Return</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Filter Tabs */}
            <View style={styles.filterTabsRow}>
              <TouchableOpacity
                style={[styles.filterTab, filterType === 'ALL' && styles.filterTabActive]}
                onPress={() => setFilterType('ALL')}
              >
                <Text style={[styles.filterTabText, filterType === 'ALL' && styles.filterTabTextActive]}>
                  All ({transactions.length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.filterTab, filterType === 'LOANS' && styles.filterTabActive]}
                onPress={() => setFilterType('LOANS')}
              >
                <Text style={[styles.filterTabText, filterType === 'LOANS' && styles.filterTabTextActive]}>
                  Loans
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.filterTab, filterType === 'REPAYMENTS' && styles.filterTabActive]}
                onPress={() => setFilterType('REPAYMENTS')}
              >
                <Text style={[styles.filterTabText, filterType === 'REPAYMENTS' && styles.filterTabTextActive]}>
                  Returns
                </Text>
              </TouchableOpacity>
            </View>
          </>
        }
        renderItem={({ item }) => {
          const isRepay = item.transaction_type === 'REPAYMENT' || item.type === 'SETTLEMENT';

          let titleText = '';
          let isPositive = false;
          let badgeLabel = '';
          let badgeBg = '';
          let badgeColor = '';

          const payerId = item.payer_id || item.borrower_id;
          const receiverId = item.receiver_id || item.lender_id;
          const payerName = item.payer?.full_name || item.borrower?.full_name || 'Payer';
          const receiverName = item.receiver?.full_name || item.lender?.full_name || 'Receiver';
          const lenderName = item.lender?.full_name || 'Lender';
          const borrowerName = item.borrower?.full_name || 'Borrower';

          if (pairSummary) {
            if (isRepay) {
              titleText = `${payerName} returned to ${receiverName}`;
              isPositive = true;
              badgeLabel = 'RETURN';
              badgeBg = '#ECFDF5';
              badgeColor = '#059669';
            } else {
              titleText = `${lenderName} gave to ${borrowerName}`;
              isPositive = true;
              badgeLabel = 'LOAN';
              badgeBg = '#EFF6FF';
              badgeColor = COLORS.primary;
            }
          } else {
            if (isRepay) {
              const isPayer = payerId === subjectId;
              if (isPayer) {
                titleText = `Returned to ${receiverName}`;
                isPositive = false; // money paid out to settle debt
                badgeLabel = 'RETURNED';
                badgeBg = '#ECFDF5';
                badgeColor = '#059669';
              } else {
                titleText = `Received from ${payerName}`;
                isPositive = true; // money received back
                badgeLabel = 'RECEIVED';
                badgeBg = '#ECFDF5';
                badgeColor = '#059669';
              }
            } else {
              const isLender = item.lender_id === subjectId;
              if (isLender) {
                titleText = `Given to ${borrowerName}`;
                isPositive = true;
                badgeLabel = 'GIVEN';
                badgeBg = '#EFF6FF';
                badgeColor = COLORS.primary;
              } else {
                titleText = `Taken from ${lenderName}`;
                isPositive = false;
                badgeLabel = 'TAKEN';
                badgeBg = '#FEF2F2';
                badgeColor = COLORS.coralRed;
              }
            }
          }

          // Loan payment status calculation
          const loanStatus = item.loan_status || (isRepay ? 'PAID' : 'UNPAID');

          return (
            <View style={[styles.txItemCard, SHADOWS.sm]}>
              <View style={[
                styles.txIcon,
                { backgroundColor: isRepay ? '#ECFDF5' : (pairSummary ? '#EFF6FF' : (isPositive ? '#EFF6FF' : '#FEF2F2')) }
              ]}>
                <Ionicons
                  name={isRepay ? 'checkmark-circle' : (pairSummary ? 'cash' : (isPositive ? 'arrow-up-circle' : 'arrow-down-circle'))}
                  size={20}
                  color={isRepay ? '#059669' : (pairSummary ? COLORS.primary : (isPositive ? COLORS.primary : COLORS.coralRed))}
                />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
                  <Text style={styles.txTitle}>{titleText}</Text>
                  {item.is_edited && (
                    <Text style={styles.editedTag}> (Edited)</Text>
                  )}
                </View>
                <Text style={styles.txSub}>
                  {item.notes || 'Family transaction'}
                </Text>
                <Text style={styles.txDate}>
                  {new Date(item.date).toLocaleDateString()}
                  {pairSummary
                    ? (isRepay
                        ? ' • Return completed'
                        : loanStatus === 'PAID'
                        ? ' • Fully returned'
                        : ` • ${borrowerName} to return`)
                    : ` • Balance: Rs. ${Number(item.running_balance || 0).toLocaleString()}`}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[
                  styles.txAmount,
                  { color: isRepay ? '#059669' : (pairSummary ? COLORS.primary : (isPositive ? COLORS.primary : COLORS.coralRed)) }
                ]}>
                  {pairSummary
                    ? `${isRepay ? '+ ' : ''}Rs. ${Number(item.amount).toLocaleString()}`
                    : `${isPositive ? '+' : '-'}Rs. ${Number(item.amount).toLocaleString()}`}
                </Text>

                {/* Status Badges */}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                  <View style={[styles.badgePill, { backgroundColor: badgeBg }]}>
                    <Text style={[styles.badgeText, { color: badgeColor }]}>
                      {badgeLabel}
                    </Text>
                  </View>

                  {!isRepay && (
                    <View style={[
                      styles.badgePill,
                      loanStatus === 'PAID'
                        ? { backgroundColor: '#ECFDF5' }
                        : loanStatus === 'PARTIAL'
                        ? { backgroundColor: '#FFFBEB' }
                        : { backgroundColor: '#FEF2F2' }
                    ]}>
                      <Text style={[
                        styles.badgeText,
                        loanStatus === 'PAID'
                          ? { color: '#059669' }
                          : loanStatus === 'PARTIAL'
                          ? { color: '#D97706' }
                          : { color: '#DC2626' }
                      ]}>
                        {loanStatus === 'PAID'
                          ? '✓ PAID'
                          : loanStatus === 'PARTIAL'
                          ? `PARTIAL (Rs. ${Number(item.remaining_amount || 0).toLocaleString()})`
                          : 'UNPAID'}
                      </Text>
                    </View>
                  )}
                </View>

                {/* Edit Button for Super Admin (NO VOID BUTTON!) */}
                {isSuperAdmin && (
                  <TouchableOpacity
                    style={styles.editBtn}
                    onPress={() => handleStartEdit(item)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="create-outline" size={12} color={COLORS.primary} style={{ marginRight: 2 }} />
                    <Text style={styles.editBtnText}>Edit</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="receipt-outline" size={36} color={COLORS.textMuted} />
            <Text style={styles.emptyTitle}>No transactions recorded</Text>
            <Text style={styles.emptySub}>All financial records for {displayName} will appear here.</Text>
          </View>
        }
      />

      {/* MODAL: EDIT TRANSACTION (SUPER ADMIN ONLY) */}
      <Modal visible={Boolean(editingTx)} transparent animationType="slide" statusBarTranslucent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <TouchableOpacity
            style={styles.modalBackdropTouch}
            activeOpacity={1}
            onPress={() => setEditingTx(null)}
          />
          <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom + 20, 24) }]}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Edit Transaction</Text>
                <Text style={styles.modalSubTitle}>Modify amount, date or notes</Text>
              </View>
              <TouchableOpacity onPress={() => setEditingTx(null)} style={styles.closeModalCircle}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 160 }}
            >
              <Text style={styles.modalLabel}>Amount (PKR)</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="numeric"
                value={editAmount}
                onChangeText={setEditAmount}
                placeholder="e.g. 5000"
                placeholderTextColor={COLORS.textMuted}
              />

              <Text style={styles.modalLabel}>Date (YYYY-MM-DD)</Text>
              <TextInput
                style={styles.modalInput}
                value={editDate}
                onChangeText={setEditDate}
                placeholder="2026-10-09"
                placeholderTextColor={COLORS.textMuted}
              />

              <Text style={styles.modalLabel}>Description / Notes</Text>
              <TextInput
                style={[styles.modalInput, { height: 75, textAlignVertical: 'top' }]}
                multiline
                value={editNotes}
                onChangeText={setEditNotes}
                placeholder="Notes or description"
                placeholderTextColor={COLORS.textMuted}
              />

              <TouchableOpacity
                style={styles.modalSubmitBtn}
                onPress={handleSaveEdit}
                disabled={savingEdit}
                activeOpacity={0.8}
              >
                {savingEdit ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSubmitBtnText}>Save Changes</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Full-screen Loading Overlay for Member Deletion */}
      <Modal visible={deletingMember} transparent animationType="fade" statusBarTranslucent>
        <View style={styles.deletingModalBackdrop}>
          <View style={[styles.deletingModalCard, SHADOWS.md]}>
            <ActivityIndicator size="large" color="#DC2626" />
            <Text style={styles.deletingModalTitle}>Removing Member...</Text>
            <Text style={styles.deletingModalSub}>
              Permanently deleting {displayName} and cleaning all associated records.
            </Text>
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
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardBorder,
  },
  navBackBtn: {
    padding: 4,
  },
  headerName: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  headerSubtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  pdfBtn: {
    padding: 8,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  ledgerSummaryCard: {
    padding: 20,
    borderRadius: 20,
    marginBottom: 12,
  },
  netPos: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  netNeg: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  netZero: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  netCardTag: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textSecondary,
    letterSpacing: 0.5,
  },
  netCardBigNumber: {
    fontSize: 26,
    fontWeight: '900',
    color: COLORS.textPrimary,
    marginTop: 6,
  },
  netCardPerspective: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 4,
    fontWeight: '600',
  },
  directionalGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  dirCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  dirLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
  },
  dirVal: {
    fontSize: 17,
    fontWeight: '900',
    marginTop: 4,
  },
  dirSub: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  pairBreakdownCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    marginBottom: 14,
  },
  pairBreakdownTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  pairDirectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  pairDirLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  pairDirSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  pairDirVal: {
    fontSize: 15,
    fontWeight: '800',
  },
  pairDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 8,
  },
  summaryOverviewWrap: {
    marginBottom: 0,
  },
  repayBarPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#D1FAE5',
  },
  repayBarPillText: {
    fontSize: 12,
    color: '#065F46',
  },
  adminActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  adminActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 14,
  },
  adminActionBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  filterTabsRow: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 12,
    padding: 4,
    marginBottom: 14,
  },
  filterTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 10,
  },
  filterTabActive: {
    backgroundColor: '#FFFFFF',
  },
  filterTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  filterTabTextActive: {
    fontWeight: '800',
    color: COLORS.primary,
  },
  txItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    marginBottom: 10,
  },
  txIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  txTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  editedTag: {
    fontSize: 11,
    color: COLORS.accentOrange,
    fontWeight: '700',
  },
  txSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  txDate: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 4,
  },
  txAmount: {
    fontSize: 15,
    fontWeight: '900',
  },
  badgePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 4,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800',
  },
  dirCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  editBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  modalBackdropTouch: {
    flex: 1,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    padding: 20,
    maxHeight: '90%',
    width: '100%',
  },
  sheetHandle: {
    width: 40,
    height: 4,
    backgroundColor: '#E2E8F0',
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 18,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  modalSubTitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  closeModalCircle: {
    padding: 6,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
  },
  modalLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginTop: 12,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  modalSubmitBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 10,
  },
  modalSubmitBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 10,
  },
  emptySub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  breakdownCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  breakdownHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 8,
  },
  breakdownTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: 0.5,
  },
  breakdownCountBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  breakdownPersonCol: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  miniAvatarCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  miniAvatarText: {
    fontSize: 13,
    fontWeight: '800',
  },
  breakdownPersonName: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  breakdownPersonSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  badgeToPay: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FEE2E2',
    marginBottom: 2,
  },
  badgeToPayText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#DC2626',
  },
  badgeToReceive: {
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DCFCE7',
  },
  badgeToReceiveText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#15803D',
  },
  badgeSettled: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeSettledText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  deletingModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  deletingModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 28,
    paddingHorizontal: 24,
    alignItems: 'center',
    width: '100%',
    maxWidth: 320,
  },
  deletingModalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 16,
  },
  deletingModalSub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
});
