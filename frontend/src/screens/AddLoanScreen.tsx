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
import { UserProfile, FamilyRelationship } from '../types';
import { COLORS, SHADOWS } from '../constants/theme';
import { ALI_ID } from '../services/mockDataStore';
import { CalendarPickerModal } from '../components/CalendarPickerModal';

type AddLoanRouteProp = RouteProp<RootStackParamList, 'AddLoan'>;

export interface LoanItemInput {
  id: string;
  amount: string;
  notes: string;
}

export const AddLoanScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const route = useRoute<AddLoanRouteProp>();
  const navigation = useNavigation<any>();
  const { user } = useAuth();

  const isSuperAdmin = user?.role === 'super_admin';
  const defaultContactId = route.params?.contactId;
  const defaultLenderParam = route.params?.defaultLenderId;
  const defaultBorrowerParam = route.params?.defaultBorrowerId;
  const initialDirParam = route.params?.initialDirection;

  const adminId = user?.id || ALI_ID;

  const [members, setMembers] = useState<UserProfile[]>([]);
  const [relationships, setRelationships] = useState<FamilyRelationship[]>([]);
  const [loading, setLoading] = useState(true);

  // Direction state: 'GIVE' (Giver gives to Receiver) or 'TAKE' (Receiver takes from Giver)
  const [direction, setDirection] = useState<'GIVE' | 'TAKE'>(
    initialDirParam === 'TAKE' ? 'TAKE' : 'GIVE'
  );

  // Counterparty state (who is on the other side of the transaction)
  const [counterpartyId, setCounterpartyId] = useState<string>('');

  // Form fields
  const [lenderId, setLenderId] = useState<string>('');
  const [borrowerId, setBorrowerId] = useState<string>('');
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [calendarModalVisible, setCalendarModalVisible] = useState<boolean>(false);
  const [items, setItems] = useState<LoanItemInput[]>([
    { id: '1', amount: '', notes: '' },
  ]);
  const [activeItemIndex, setActiveItemIndex] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  // Fetch all members & relationships
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [allMembers, allRels] = await Promise.all([
          familyService.getFamilyMembers(),
          familyService.getFamilyRelationships(),
        ]);
        setMembers(allMembers);
        setRelationships(allRels);

        const currentAdminId = user?.id || ALI_ID;
        const focalId = defaultContactId;

        if (focalId) {
          // Member Ledger Context (e.g. Ami's ledger)
          const isTake = initialDirParam === 'TAKE';
          setDirection(isTake ? 'TAKE' : 'GIVE');

          let initialCounterparty = '';
          if (defaultBorrowerParam && defaultBorrowerParam !== focalId) {
            initialCounterparty = defaultBorrowerParam;
          } else if (defaultLenderParam && defaultLenderParam !== focalId) {
            initialCounterparty = defaultLenderParam;
          } else {
            const firstOther = allMembers.find(m => m.id !== focalId);
            if (firstOther) initialCounterparty = firstOther.id;
          }

          setCounterpartyId(initialCounterparty);

          if (isTake) {
            setLenderId(initialCounterparty);
            setBorrowerId(focalId);
          } else {
            setLenderId(focalId);
            setBorrowerId(initialCounterparty);
          }
        } else {
          // General Dashboard Mode: Super Admin can choose anyone to anyone
          const defLender = defaultLenderParam || currentAdminId;
          const firstOther = allMembers.find(m => m.id !== defLender);
          const defBorrower = defaultBorrowerParam || (firstOther ? firstOther.id : '');
          setLenderId(defLender);
          setBorrowerId(defBorrower);
        }
      } catch (err) {
        console.error('Failed to load members for Add Loan:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [user?.id, defaultContactId, defaultLenderParam, defaultBorrowerParam, initialDirParam]);

  const handleToggleDirection = (newDir: 'GIVE' | 'TAKE') => {
    setDirection(newDir);
    const focalId = defaultContactId;

    if (focalId) {
      if (newDir === 'GIVE') {
        setLenderId(focalId);
        setBorrowerId(counterpartyId);
      } else {
        setLenderId(counterpartyId);
        setBorrowerId(focalId);
      }
    }
  };

  const handleSelectCounterparty = (selectedId: string) => {
    setCounterpartyId(selectedId);
    const focalId = defaultContactId;

    if (focalId) {
      if (direction === 'GIVE') {
        setLenderId(focalId);
        setBorrowerId(selectedId);
      } else {
        setLenderId(selectedId);
        setBorrowerId(focalId);
      }
    }
  };

  const handleSelectLenderInGeneral = (selectedId: string) => {
    setLenderId(selectedId);
    if (borrowerId === selectedId) {
      const firstOther = members.find(m => m.id !== selectedId);
      setBorrowerId(firstOther ? firstOther.id : '');
    }
  };

  const handleSelectBorrowerInGeneral = (selectedId: string) => {
    setBorrowerId(selectedId);
  };

  const isSuperAdminDirect = lenderId === adminId || borrowerId === adminId;

  // Check if active connection exists between selected pair
  const hasActiveConnection = useMemo(() => {
    if (!lenderId || !borrowerId) return false;
    if (lenderId === borrowerId) return false;
    return relationships.some(
      r =>
        r.status !== 'archived' &&
        ((r.member_a_id === lenderId && r.member_b_id === borrowerId) ||
          (r.member_a_id === borrowerId && r.member_b_id === lenderId))
    );
  }, [lenderId, borrowerId, relationships]);

  // Read-only block for non-admin
  if (!isSuperAdmin) {
    return (
      <View style={[styles.container, styles.centerBox, { paddingTop: insets.top }]}>
        <Ionicons name="lock-closed" size={48} color={COLORS.coralRed} />
        <Text style={styles.deniedTitle}>Read-Only Member Account</Text>
        <Text style={styles.deniedSub}>
          Family member accounts are strictly read-only. All financial loans are managed exclusively by the Super Admin.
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
          Loading family members...
        </Text>
      </View>
    );
  }

  const otherMembers = members.filter(m => m.id !== adminId);
  if (members.length <= 1 || otherMembers.length === 0) {
    return (
      <View style={[styles.container, styles.centerBox, { paddingTop: insets.top }]}>
        <Ionicons name="people-outline" size={56} color={COLORS.primary} />
        <Text style={[styles.deniedTitle, { color: COLORS.textPrimary, marginTop: 16 }]}>
          No Family Members Found
        </Text>
        <Text style={[styles.deniedSub, { textAlign: 'center', paddingHorizontal: 20, marginTop: 6 }]}>
          To give a loan, you need to add at least one family member to your ledger first.
        </Text>
        <TouchableOpacity
          style={[styles.backBtn, { backgroundColor: COLORS.primary, marginTop: 24 }]}
          onPress={() => navigation.goBack()}
        >
          <Text style={[styles.backBtnText, { color: '#FFFFFF' }]}>Return to Dashboard to Add Member</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const handleAddItem = () => {
    const newId = Date.now().toString() + Math.random().toString(36).substring(2, 6);
    setItems(prev => [...prev, { id: newId, amount: '', notes: '' }]);
    setActiveItemIndex(items.length);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) {
      setItems([{ id: '1', amount: '', notes: '' }]);
      return;
    }
    setItems(prev => prev.filter((_, idx) => idx !== index));
    setActiveItemIndex(prev => Math.max(0, prev >= index ? prev - 1 : prev));
  };

  const handleUpdateItemAmount = (index: number, val: string) => {
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], amount: val };
      return copy;
    });
  };

  const handleUpdateItemNotes = (index: number, val: string) => {
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], notes: val };
      return copy;
    });
  };

  const handleQuickAmountForItem = (index: number, val: number) => {
    handleUpdateItemAmount(index, val.toString());
  };

  const totalLoanAmount = useMemo(() => {
    return items.reduce((acc, it) => {
      const parsed = parseFloat(it.amount);
      return acc + (!isNaN(parsed) && parsed > 0 ? parsed : 0);
    }, 0);
  }, [items]);

  const validItems = useMemo(() => {
    return items.filter(it => {
      const parsed = parseFloat(it.amount);
      return !isNaN(parsed) && parsed > 0;
    });
  }, [items]);

  const handleSaveLoan = async () => {
    if (isSubmitting || isSubmittingRef.current) return;

    if (!lenderId || !borrowerId) {
      Alert.alert('Required Selection', 'Please select both the Lender and the Borrower.');
      return;
    }

    if (lenderId === borrowerId) {
      Alert.alert('Invalid Selection', 'Lender and Borrower cannot be the same person.');
      return;
    }

    const filledItems = items.filter(it => {
      const parsed = parseFloat(it.amount);
      return !isNaN(parsed) && parsed > 0;
    });

    if (filledItems.length === 0) {
      Alert.alert('Invalid Amount', 'Please enter at least one item amount greater than zero.');
      return;
    }

    // Validate any partially entered item
    for (let i = 0; i < items.length; i++) {
      const raw = items[i].amount.trim();
      if (raw.length > 0) {
        const parsed = parseFloat(raw);
        if (isNaN(parsed) || parsed <= 0) {
          Alert.alert('Invalid Amount', `Item #${i + 1} has an invalid amount. Please enter a valid number or remove it.`);
          return;
        }
      }
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const batchPayload = filledItems.map(it => ({
        amount: parseFloat(it.amount),
        notes: it.notes.trim() || undefined,
      }));

      const res = await transactionService.createFamilyLoansBatch({
        lenderId,
        borrowerId,
        items: batchPayload,
        date: date ? new Date(date).toISOString() : new Date().toISOString(),
      });

      if (res.transactions && res.transactions.length > 0) {
        const count = res.transactions.length;
        const msg = count === 1
          ? `Successfully recorded loan of Rs. ${totalLoanAmount.toLocaleString()}.`
          : `Successfully recorded ${count} loan entries totaling Rs. ${totalLoanAmount.toLocaleString()}.`;

        Alert.alert(
          'Loan Saved',
          msg,
          [{ text: 'OK', onPress: () => navigation.goBack() }]
        );
      } else {
        Alert.alert('Error', res.error || 'Failed to save loan.');
      }
    } catch (err: any) {
      Alert.alert('Error', err.message || 'An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  const targetMember = defaultContactId ? members.find(m => m.id === defaultContactId) : undefined;
  const lenderObj = members.find(m => m.id === lenderId);
  const borrowerObj = members.find(m => m.id === borrowerId);
  const counterpartyObj = members.find(m => m.id === counterpartyId);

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
          <Text style={styles.headerTitle}>Give Loan</Text>
          <Text style={styles.headerSub}>
            {targetMember ? `Recording for ${targetMember.full_name}` : 'Record money lent between family members'}
          </Text>
        </View>
        <View style={styles.loanBadge}>
          <Ionicons name="arrow-up-circle" size={14} color={COLORS.primary} style={{ marginRight: 4 }} />
          <Text style={styles.loanBadgeText}>LOAN</Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom + 120, 160) }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {/* Connection Notice Pill */}
        <View style={[styles.infoBanner, isSuperAdminDirect ? styles.infoBannerAdmin : styles.infoBannerMember]}>
          <Ionicons
            name={isSuperAdminDirect ? 'shield-checkmark-outline' : 'link-outline'}
            size={18}
            color={isSuperAdminDirect ? COLORS.primary : '#059669'}
            style={{ marginRight: 8 }}
          />
          <Text style={styles.infoBannerText}>
            {targetMember
              ? `Ledger mode: Recording transaction for ${targetMember.full_name}. You can select any family member as counterparty.`
              : (isSuperAdminDirect
                ? 'Super Admin direct transaction: Automatically manages shared ledger.'
                : 'Member-to-member transaction: Managed by Super Admin.')}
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
              <View style={[styles.lockedPill, { backgroundColor: '#E0F2FE' }]}>
                <Ionicons name="person" size={12} color="#0284C7" style={{ marginRight: 4 }} />
                <Text style={styles.lockedPillText}>Active Ledger</Text>
              </View>
            </View>

            {/* Direction Switcher (Give vs Take) */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Action Type (With respect to {targetMember.full_name})</Text>
              <View style={styles.directionRow}>
                <TouchableOpacity
                  style={[styles.directionBtn, direction === 'GIVE' && styles.directionBtnActiveGive]}
                  onPress={() => handleToggleDirection('GIVE')}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="arrow-up-circle"
                    size={22}
                    color={direction === 'GIVE' ? '#FFFFFF' : COLORS.primary}
                    style={{ marginRight: 8 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.directionBtnText, direction === 'GIVE' && styles.directionBtnTextActive]}>
                      Give Money
                    </Text>
                    <Text style={[styles.directionBtnSub, direction === 'GIVE' && styles.directionBtnSubActive]} numberOfLines={1}>
                      {targetMember.full_name} ➔ {counterpartyObj?.full_name || 'Select Member'}
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.directionBtn, direction === 'TAKE' && styles.directionBtnActiveTake]}
                  onPress={() => handleToggleDirection('TAKE')}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="arrow-down-circle"
                    size={22}
                    color={direction === 'TAKE' ? '#FFFFFF' : '#7C3AED'}
                    style={{ marginRight: 8 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.directionBtnText, direction === 'TAKE' && styles.directionBtnTextActive]}>
                      Take Money
                    </Text>
                    <Text style={[styles.directionBtnSub, direction === 'TAKE' && styles.directionBtnSubActive]} numberOfLines={1}>
                      {counterpartyObj?.full_name || 'Select Member'} ➔ {targetMember.full_name}
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>

            {/* Counterparty Selector */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>
                {direction === 'GIVE'
                  ? `Who is receiving loan from ${targetMember.full_name}?`
                  : `Who is giving loan to ${targetMember.full_name}?`}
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
            {/* 1. SELECT WHO IS GIVING LOAN (Lender / Giver) */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Who is Giving Loan? (Lender)</Text>
              <View style={styles.memberChipsWrap}>
                {members.map(m => {
                  const isSelected = m.id === lenderId;
                  return (
                    <TouchableOpacity
                      key={`lender-${m.id}`}
                      style={[styles.memberChip, isSelected && styles.memberChipSelected]}
                      onPress={() => handleSelectLenderInGeneral(m.id)}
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

            {/* 2. SELECT WHO IS RECEIVING LOAN (Borrower / Receiver) */}
            <View style={styles.formGroup}>
              <Text style={styles.fieldLabel}>Who is Receiving Loan? (Borrower)</Text>
              <View style={styles.memberChipsWrap}>
                {members.map(m => {
                  const isSelected = m.id === borrowerId;
                  const isSame = m.id === lenderId;
                  if (isSame) return null;

                  return (
                    <TouchableOpacity
                      key={`borrower-${m.id}`}
                      style={[styles.memberChip, isSelected && styles.memberChipSelected]}
                      onPress={() => handleSelectBorrowerInGeneral(m.id)}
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

        {/* Visual Direction Confirmation Card */}
        {lenderObj && borrowerObj && (
          <View style={[styles.flowCard, SHADOWS.sm]}>
            <View style={styles.flowParty}>
              <Text style={styles.flowRole}>GIVER (LENDER)</Text>
              <Text style={styles.flowName} numberOfLines={1}>{lenderObj.full_name}</Text>
            </View>
            <View style={styles.flowArrowBox}>
              <Ionicons
                name="arrow-forward"
                size={18}
                color={direction === 'GIVE' ? COLORS.primary : '#7C3AED'}
              />
              <Text style={[styles.flowArrowText, { color: direction === 'GIVE' ? COLORS.primary : '#7C3AED' }]}>
                Gives loan to
              </Text>
            </View>
            <View style={styles.flowParty}>
              <Text style={styles.flowRole}>RECEIVER (BORROWER)</Text>
              <Text style={styles.flowName} numberOfLines={1}>{borrowerObj.full_name}</Text>
            </View>
          </View>
        )}

        {/* 3. ITEMS & EXPENSES BREAKDOWN (MULTI-ITEM INPUT) */}
        <View style={styles.formGroup}>
          <View style={styles.sectionHeaderRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>Items & Expenses Breakdown</Text>
              <Text style={styles.fieldSubLabel}>
                Add multiple items (e.g. 5-6 expenses, medicine, groceries) for this person at once
              </Text>
            </View>
            <View style={styles.itemsCountBadge}>
              <Text style={styles.itemsCountBadgeText}>
                {items.length} {items.length === 1 ? 'Item' : 'Items'}
              </Text>
            </View>
          </View>

          {items.map((item, index) => {
            const parsedAmt = parseFloat(item.amount);
            const isFilled = !isNaN(parsedAmt) && parsedAmt > 0;
            const isActive = activeItemIndex === index;

            return (
              <View
                key={item.id}
                style={[
                  styles.itemCard,
                  isActive && styles.itemCardActive,
                  SHADOWS.sm,
                ]}
              >
                {/* Item Card Header */}
                <View style={styles.itemCardHeader}>
                  <View style={styles.itemBadgeRow}>
                    <View style={styles.itemIndexBadge}>
                      <Ionicons name="receipt-outline" size={13} color={COLORS.primary} style={{ marginRight: 4 }} />
                      <Text style={styles.itemIndexText}>Item #{index + 1}</Text>
                    </View>
                    {isFilled && (
                      <View style={styles.itemFilledBadge}>
                        <Text style={styles.itemFilledText}>Rs. {parsedAmt.toLocaleString()}</Text>
                      </View>
                    )}
                  </View>

                  {items.length > 1 && (
                    <TouchableOpacity
                      style={styles.removeItemBtn}
                      onPress={() => handleRemoveItem(index)}
                      activeOpacity={0.7}
                    >
                      <Ionicons name="trash-outline" size={14} color="#DC2626" />
                      <Text style={styles.removeItemText}>Remove</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Amount Input */}
                <View style={{ marginBottom: 12 }}>
                  <Text style={styles.inputMiniLabel}>Amount (PKR) *</Text>
                  <View style={[styles.amountInputWrap, isActive && styles.amountInputWrapActive]}>
                    <Text style={styles.currencyPrefix}>Rs.</Text>
                    <TextInput
                      style={styles.amountInput}
                      placeholder="0"
                      placeholderTextColor={COLORS.textMuted}
                      keyboardType="numeric"
                      value={item.amount}
                      onFocus={() => setActiveItemIndex(index)}
                      onChangeText={(val) => handleUpdateItemAmount(index, val)}
                    />
                  </View>

                  {/* Quick Chips for this Item */}
                  <View style={styles.quickChipsRow}>
                    {[1000, 2000, 5000, 10000, 25000].map(val => (
                      <TouchableOpacity
                        key={val}
                        style={styles.quickChip}
                        onPress={() => handleQuickAmountForItem(index, val)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.quickChipText}>{val >= 1000 ? `${val / 1000}k` : val}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {/* Note / Description Input */}
                <View>
                  <Text style={styles.inputMiniLabel}>What is this item for? (Description / Reason)</Text>
                  <TextInput
                    style={styles.itemNoteInput}
                    placeholder="e.g. Groceries, Medicine, Cash, Electricity bill..."
                    placeholderTextColor={COLORS.textMuted}
                    value={item.notes}
                    onFocus={() => setActiveItemIndex(index)}
                    onChangeText={(val) => handleUpdateItemNotes(index, val)}
                  />
                </View>
              </View>
            );
          })}

          {/* ADD ANOTHER ITEM BUTTON */}
          <TouchableOpacity
            style={styles.addItemBtn}
            onPress={handleAddItem}
            activeOpacity={0.75}
          >
            <View style={styles.addItemIconWrap}>
              <Ionicons name="add" size={20} color="#2563EB" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.addItemBtnText}>+ Add Another Item / Expense</Text>
              <Text style={styles.addItemBtnSub}>
                Add more items (groceries, medicine, cash) to record in this same entry
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* 4. TRANSACTION DATE */}
        <View style={styles.formGroup}>
          <Text style={styles.fieldLabel}>Transaction Date</Text>
          <TouchableOpacity
            style={styles.datePickerBtn}
            onPress={() => setCalendarModalVisible(true)}
            activeOpacity={0.7}
          >
            <View style={styles.dateIconWrap}>
              <Ionicons name="calendar-outline" size={18} color={COLORS.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.dateValueText}>{date}</Text>
              <Text style={styles.dateHintText}>Tap to pick calendar date</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>
        </View>

        {/* 5. GRAND TOTAL SUMMARY CARD */}
        <View style={[styles.summaryCard, SHADOWS.sm]}>
          <View style={styles.summaryTopRow}>
            <View>
              <Text style={styles.summaryLabel}>TOTAL LOAN TO RECORD</Text>
              <Text style={styles.summarySub}>
                {validItems.length} valid {validItems.length === 1 ? 'item' : 'items'} for{' '}
                {borrowerObj?.full_name || 'Borrower'}
              </Text>
            </View>
            <Text style={styles.summaryTotalVal}>
              Rs. {totalLoanAmount.toLocaleString()}
            </Text>
          </View>

          {/* Breakdown Preview if > 1 items */}
          {validItems.length > 1 && (
            <View style={styles.breakdownWrap}>
              <View style={styles.breakdownDivider} />
              <Text style={styles.breakdownTitle}>Items Breakdown:</Text>
              {validItems.map((it, idx) => (
                <View key={idx} style={styles.breakdownRow}>
                  <Text style={styles.breakdownItemName} numberOfLines={1}>
                    • {it.notes ? it.notes.trim() : `Item #${idx + 1}`}
                  </Text>
                  <Text style={styles.breakdownItemAmt}>
                    Rs. {parseFloat(it.amount).toLocaleString()}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* PRIMARY SAVE BUTTON */}
        <TouchableOpacity
          style={[styles.saveBtn, isSubmitting && styles.saveBtnDisabled]}
          onPress={handleSaveLoan}
          disabled={isSubmitting}
          activeOpacity={0.85}
        >
          {isSubmitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons name="checkmark-sharp" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
              <Text style={styles.saveBtnText}>
                {direction === 'GIVE'
                  ? (validItems.length > 1
                      ? `Save All (${validItems.length} Items) • Rs. ${totalLoanAmount.toLocaleString()}`
                      : `Save: Give Rs. ${totalLoanAmount.toLocaleString()}`)
                  : (validItems.length > 1
                      ? `Save All (${validItems.length} Items) • Rs. ${totalLoanAmount.toLocaleString()}`
                      : `Save: Take Rs. ${totalLoanAmount.toLocaleString()}`)}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* Calendar Picker Modal */}
      <CalendarPickerModal
        visible={calendarModalVisible}
        initialDate={date}
        onSelectDate={(newDate) => setDate(newDate)}
        onClose={() => setCalendarModalVisible(false)}
      />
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
  loanBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  loanBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primary,
  },
  scrollContent: {
    padding: 16,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    marginBottom: 16,
  },
  infoBannerAdmin: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  infoBannerMember: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  infoBannerText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flex: 1,
  },
  formGroup: {
    marginBottom: 20,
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
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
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
  flowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 12,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  flowParty: {
    flex: 1,
    alignItems: 'center',
  },
  flowRole: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  flowName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  flowArrowBox: {
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  flowArrowText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.primary,
    marginTop: 2,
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
  quickChipsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  quickChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 6,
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
    height: 80,
    textAlignVertical: 'top',
  },
  saveBtn: {
    backgroundColor: COLORS.primary,
    height: 54,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  saveBtnDisabled: {
    opacity: 0.6,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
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
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
  },
  lockedAvatarText: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.primary,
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
    backgroundColor: '#F0F9FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  lockedPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0284C7',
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
  directionBtnActiveGive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  directionBtnActiveTake: {
    backgroundColor: '#7C3AED',
    borderColor: '#7C3AED',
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
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  fieldSubLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
    maxWidth: 240,
  },
  itemsCountBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  itemsCountBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
  },
  itemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  itemCardActive: {
    borderColor: COLORS.primary,
    backgroundColor: '#FAFCFF',
  },
  itemCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  itemBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  itemIndexBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  itemIndexText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
  },
  itemFilledBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  itemFilledText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#059669',
  },
  removeItemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    gap: 4,
  },
  removeItemText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
  },
  inputMiniLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  amountInputWrapActive: {
    borderColor: COLORS.primary,
    backgroundColor: '#FFFFFF',
  },
  itemNoteInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  addItemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#93C5FD',
    borderStyle: 'dashed',
    borderRadius: 14,
    padding: 14,
    marginTop: 4,
    marginBottom: 8,
    gap: 10,
  },
  addItemIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#DBEAFE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  addItemBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  addItemBtnSub: {
    fontSize: 11,
    color: '#60A5FA',
    marginTop: 2,
  },
  datePickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dateIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  dateValueText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  dateHintText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
  },
  summarySub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  summaryTotalVal: {
    fontSize: 22,
    fontWeight: '900',
    color: '#059669',
  },
  breakdownWrap: {
    marginTop: 12,
  },
  breakdownDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginBottom: 8,
  },
  breakdownTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 2,
  },
  breakdownItemName: {
    fontSize: 12,
    color: COLORS.textPrimary,
    fontWeight: '500',
    flex: 1,
    marginRight: 8,
  },
  breakdownItemAmt: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
});
