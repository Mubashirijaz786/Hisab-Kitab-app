import React, { useState, useEffect } from 'react';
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
import { transactionService } from '../services/transactionService';
import { connectionService } from '../services/connectionService';
import { manualContactService } from '../services/manualContactService';
import { CATEGORIES } from '../constants/categories';
import { COLORS, SHADOWS } from '../constants/theme';
import { Connection, ManualContact } from '../types';
import { formatCurrency, generateUUID } from '../utils/helpers';

type AddTxRouteProp = RouteProp<RootStackParamList, 'AddTransaction'>;

interface EntryItem {
  id: string;
  amount: string;
  categoryId: string;
  notes: string;
}

export const AddTransactionScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const route = useRoute<AddTxRouteProp>();
  const navigation = useNavigation<any>();
  const { user } = useAuth();

  const initialContactId = route.params?.contactId;
  const initialIsManual = route.params?.isManual ?? false;
  const contactName = route.params?.contactName;

  // Multiple entries state
  const [entries, setEntries] = useState<EntryItem[]>([
    { id: '1', amount: '', categoryId: 'loan', notes: '' },
  ]);
  const [direction, setDirection] = useState<'GIVE' | 'RECEIVE'>(
    (route.params?.defaultDirection as 'GIVE' | 'RECEIVE') || 'GIVE'
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Contact Selection
  const [connections, setConnections] = useState<Connection[]>([]);
  const [manualContacts, setManualContacts] = useState<ManualContact[]>([]);
  const [selectedContactId, setSelectedContactId] = useState<string>(initialContactId || '');
  const [isManual, setIsManual] = useState<boolean>(initialIsManual);
  const [contactPickerType, setContactPickerType] = useState<'REGISTERED' | 'MANUAL'>(
    initialIsManual ? 'MANUAL' : 'REGISTERED'
  );

  useEffect(() => {
    const fetchContacts = async () => {
      const conns = await connectionService.getConnections();
      const manuals = await manualContactService.getManualContacts();
      setConnections(conns);
      setManualContacts(manuals);

      // Auto-select first contact if none preselected
      if (!initialContactId) {
        if (conns.length > 0) {
          setSelectedContactId(conns[0].friend.id);
          setIsManual(false);
          setContactPickerType('REGISTERED');
        } else if (manuals.length > 0) {
          setSelectedContactId(manuals[0].id);
          setIsManual(true);
          setContactPickerType('MANUAL');
        }
      }
    };
    fetchContacts();
  }, [initialContactId]);

  const addEntry = () => {
    setEntries(prev => [
      ...prev,
      { id: generateUUID(), amount: '', categoryId: 'loan', notes: '' },
    ]);
  };

  const removeEntry = (id: string) => {
    if (entries.length <= 1) return;
    setEntries(prev => prev.filter(e => e.id !== id));
  };

  const updateEntry = (id: string, field: keyof EntryItem, value: string) => {
    setEntries(prev =>
      prev.map(e => (e.id === id ? { ...e, [field]: value } : e))
    );
  };

  const totalAmount = entries.reduce((sum, e) => {
    const val = parseFloat(e.amount);
    return sum + (isNaN(val) ? 0 : val);
  }, 0);

  const handleSubmit = async () => {
    if (isSubmitting) return;

    if (!selectedContactId) {
      Alert.alert('Required', 'Please select a contact to record the transaction with.');
      return;
    }

    const validEntries = entries
      .filter(e => {
        const val = parseFloat(e.amount);
        return !isNaN(val) && val > 0;
      })
      .map(e => ({
        amount: parseFloat(e.amount),
        categoryId: e.categoryId || 'loan',
        notes: e.notes.trim() || undefined,
      }));

    if (validEntries.length === 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount greater than 0.');
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await transactionService.createTransactionsBatch(
        validEntries,
        selectedContactId,
        isManual,
        direction
      );

      if (res.count > 0) {
        Alert.alert(
          'Recorded!',
          `${res.count} ${res.count === 1 ? 'entry' : 'entries'} recorded into ledger successfully.`,
          [{ text: 'OK', onPress: () => navigation.goBack() }]
        );
      } else {
        Alert.alert('Error', res.error || 'Failed to record entries. Please try again.');
      }
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Operation failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.container, { paddingTop: insets.top }]}
    >
      {/* Top Navbar */}
      <View style={styles.navBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="close" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <View style={styles.navTitleWrap}>
          <Text style={styles.navTitle}>
            {direction === 'GIVE' ? 'Give Money (Udhaar Diya)' : 'Got Money (Udhaar Liya)'}
          </Text>
          {contactName ? <Text style={styles.navSub}>with {contactName}</Text> : null}
        </View>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Contact Selector (only if not pre-locked from person ledger) */}
        {!initialContactId && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>TRANSACT WITH</Text>

            <View style={styles.contactTabsRow}>
              <TouchableOpacity
                style={[
                  styles.contactTab,
                  contactPickerType === 'REGISTERED' && styles.contactTabActive,
                ]}
                onPress={() => setContactPickerType('REGISTERED')}
              >
                <Text
                  style={[
                    styles.contactTabText,
                    contactPickerType === 'REGISTERED' && styles.contactTabTextActive,
                  ]}
                >
                  App Friends ({connections.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.contactTab,
                  contactPickerType === 'MANUAL' && styles.contactTabActive,
                ]}
                onPress={() => setContactPickerType('MANUAL')}
              >
                <Text
                  style={[
                    styles.contactTabText,
                    contactPickerType === 'MANUAL' && styles.contactTabTextActive,
                  ]}
                >
                  Manual Contacts ({manualContacts.length})
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.contactChipScroll}>
              {contactPickerType === 'REGISTERED' ? (
                connections.length === 0 ? (
                  <Text style={styles.noContactsText}>No app friends connected yet.</Text>
                ) : (
                  connections.map(c => {
                    const isSelected = selectedContactId === c.friend.id && !isManual;
                    return (
                      <TouchableOpacity
                        key={c.id}
                        style={[styles.contactChip, isSelected && styles.contactChipSelected]}
                        onPress={() => {
                          setSelectedContactId(c.friend.id);
                          setIsManual(false);
                        }}
                      >
                        <View style={styles.chipAvatar}>
                          <Text style={styles.chipAvatarText}>
                            {c.friend.full_name.charAt(0).toUpperCase()}
                          </Text>
                        </View>
                        <View>
                          <Text style={[styles.chipName, isSelected && styles.chipNameSelected]}>
                            {c.friend.full_name}
                          </Text>
                          <Text style={styles.chipSub}>@{c.friend.username}</Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )
              ) : manualContacts.length === 0 ? (
                <Text style={styles.noContactsText}>No manual contacts added yet.</Text>
              ) : (
                manualContacts.map(m => {
                  const isSelected = selectedContactId === m.id && isManual;
                  return (
                    <TouchableOpacity
                      key={m.id}
                      style={[styles.contactChip, isSelected && styles.contactChipSelected]}
                      onPress={() => {
                        setSelectedContactId(m.id);
                        setIsManual(true);
                      }}
                    >
                      <View style={[styles.chipAvatar, { backgroundColor: '#F1F5F9' }]}>
                        <Ionicons name="person" size={14} color="#64748B" />
                      </View>
                      <View>
                        <Text style={[styles.chipName, isSelected && styles.chipNameSelected]}>
                          {m.name}
                        </Text>
                        <Text style={styles.chipSub}>Manual</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          </View>
        )}

        {/* Direction Selector (Give vs Receive) */}
        <View style={styles.directionToggleContainer}>
          <TouchableOpacity
            style={[
              styles.directionOption,
              direction === 'GIVE' && styles.directionOptionGiveActive,
            ]}
            onPress={() => setDirection('GIVE')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="arrow-up-circle"
              size={18}
              color={direction === 'GIVE' ? '#FFFFFF' : '#15803D'}
            />
            <Text
              style={[
                styles.directionText,
                direction === 'GIVE' && styles.directionTextActive,
              ]}
            >
              You Gave (Diya)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.directionOption,
              direction === 'RECEIVE' && styles.directionOptionReceiveActive,
            ]}
            onPress={() => setDirection('RECEIVE')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="arrow-down-circle"
              size={18}
              color={direction === 'RECEIVE' ? '#FFFFFF' : '#B91C1C'}
            />
            <Text
              style={[
                styles.directionText,
                direction === 'RECEIVE' && styles.directionTextActive,
              ]}
            >
              You Got (Liya)
            </Text>
          </TouchableOpacity>
        </View>

        {/* Dynamic Info Banner */}
        <View
          style={[
            styles.infoBanner,
            direction === 'RECEIVE' && { backgroundColor: '#FEE2E2' },
          ]}
        >
          <Ionicons
            name={direction === 'GIVE' ? 'arrow-up-circle' : 'arrow-down-circle'}
            size={18}
            color={direction === 'GIVE' ? '#166534' : '#991B1B'}
          />
          <Text
            style={[
              styles.infoBannerText,
              direction === 'RECEIVE' && { color: '#991B1B' },
            ]}
          >
            {direction === 'GIVE'
              ? 'Recording money given. This will be added to your receivable balance.'
              : 'Recording money received. This will be added to your payable balance.'}
          </Text>
        </View>

        {/* Multiple Entries List */}
        {entries.map((entry, index) => (
          <View key={entry.id} style={[styles.entryCard, SHADOWS.sm]}>
            {/* Entry Header */}
            <View style={styles.entryHeaderRow}>
              <View style={styles.entryBadge}>
                <Text style={styles.entryBadgeText}>Item #{index + 1}</Text>
              </View>

              {entries.length > 1 && (
                <TouchableOpacity
                  style={styles.deleteEntryBtn}
                  onPress={() => removeEntry(entry.id)}
                  activeOpacity={0.7}
                >
                  <Ionicons name="trash-outline" size={16} color="#DC2626" />
                  <Text style={styles.deleteEntryText}>Remove</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Amount Input */}
            <Text style={styles.entryInputLabel}>Amount (PKR)</Text>
            <View style={styles.amountInputRow}>
              <Text style={styles.currencyPrefix}>Rs.</Text>
              <TextInput
                style={styles.amountInput}
                placeholder="0"
                placeholderTextColor="#CBD5E1"
                keyboardType="numeric"
                value={entry.amount}
                onChangeText={val => updateEntry(entry.id, 'amount', val)}
              />
            </View>

            {/* Category Chips */}
            <Text style={styles.entryInputLabel}>Category</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryScroll}
            >
              {CATEGORIES.map(cat => {
                const isSelected = entry.categoryId === cat.id;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    style={[
                      styles.categoryPill,
                      isSelected && { borderColor: cat.color, backgroundColor: cat.color + '18' },
                    ]}
                    onPress={() => updateEntry(entry.id, 'categoryId', cat.id)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name={cat.icon as any} size={14} color={cat.color} />
                    <Text
                      style={[
                        styles.categoryPillText,
                        isSelected && { color: cat.color, fontWeight: '800' },
                      ]}
                    >
                      {cat.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Note / Description */}
            <Text style={styles.entryInputLabel}>Note / Description</Text>
            <TextInput
              style={styles.entryNoteInput}
              placeholder="e.g. Lunch bill, Petrol share, Cash loan..."
              placeholderTextColor={COLORS.textMuted}
              value={entry.notes}
              onChangeText={val => updateEntry(entry.id, 'notes', val)}
            />
          </View>
        ))}

        {/* Add Another Item Button */}
        <TouchableOpacity
          style={styles.addMoreBtn}
          onPress={addEntry}
          activeOpacity={0.7}
        >
          <Ionicons name="add-circle-outline" size={20} color={COLORS.primary} />
          <Text style={styles.addMoreBtnText}>+ Add Another Entry</Text>
        </TouchableOpacity>

        {/* Total Summary Card */}
        <View style={[styles.totalCard, SHADOWS.sm]}>
          <View style={styles.totalRow}>
            <View>
              <Text style={styles.totalLabel}>TOTAL AMOUNT</Text>
              <Text style={styles.totalSub}>
                {entries.length} {entries.length === 1 ? 'item' : 'items'} in this record
              </Text>
            </View>
            <Text style={styles.totalAmountText}>{formatCurrency(totalAmount)}</Text>
          </View>
        </View>

        {/* Submit Button */}
        <TouchableOpacity
          style={[
            styles.submitButton,
            direction === 'RECEIVE' && styles.submitButtonReceive,
            isSubmitting && styles.submitButtonDisabled,
          ]}
          onPress={handleSubmit}
          disabled={isSubmitting}
          activeOpacity={0.8}
        >
          {isSubmitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="checkmark-done" size={20} color="#FFFFFF" />
              <Text style={styles.submitButtonText}>
                {entries.length > 1
                  ? `Record All ${entries.length} Entries (${formatCurrency(totalAmount)})`
                  : direction === 'GIVE'
                  ? `Record Money Given (${formatCurrency(totalAmount)})`
                  : `Record Money Received (${formatCurrency(totalAmount)})`}
              </Text>
            </>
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
  navTitleWrap: {
    flex: 1,
    alignItems: 'center',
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
  scrollContent: {
    padding: 16,
    paddingBottom: 80,
  },
  directionToggleContainer: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  directionOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  directionOptionGiveActive: {
    backgroundColor: '#16A34A',
    borderColor: '#15803D',
  },
  directionOptionReceiveActive: {
    backgroundColor: '#DC2626',
    borderColor: '#B91C1C',
  },
  directionText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  directionTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    marginBottom: 16,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#166534',
  },
  section: {
    marginBottom: 16,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: COLORS.textMuted,
    marginBottom: 8,
  },
  contactTabsRow: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 3,
    marginBottom: 10,
    gap: 4,
  },
  contactTab: {
    flex: 1,
    paddingVertical: 6,
    alignItems: 'center',
    borderRadius: 8,
  },
  contactTabActive: {
    backgroundColor: COLORS.white,
  },
  contactTabText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  contactTabTextActive: {
    color: COLORS.primary,
  },
  contactChipScroll: {
    gap: 8,
  },
  noContactsText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontStyle: 'italic',
    paddingVertical: 6,
  },
  contactChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    gap: 8,
  },
  contactChipSelected: {
    borderColor: COLORS.primary,
    backgroundColor: '#EFF6FF',
  },
  chipAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#DBEAFE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipAvatarText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
  },
  chipName: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  chipNameSelected: {
    color: COLORS.primary,
  },
  chipSub: {
    fontSize: 10,
    color: COLORS.textMuted,
  },
  entryCard: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    marginBottom: 14,
  },
  entryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  entryBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  entryBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  deleteEntryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
  },
  deleteEntryText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
  },
  entryInputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
    marginTop: 8,
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 52,
  },
  currencyPrefix: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textSecondary,
    marginRight: 8,
  },
  amountInput: {
    flex: 1,
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  categoryScroll: {
    gap: 6,
    paddingVertical: 2,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    backgroundColor: '#F8FAFC',
  },
  categoryPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  entryNoteInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  addMoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderStyle: 'dashed',
    borderRadius: 16,
    paddingVertical: 14,
    marginBottom: 16,
  },
  addMoreBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primary,
  },
  totalCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 18,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  totalLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: COLORS.textMuted,
  },
  totalSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  totalAmountText: {
    fontSize: 22,
    fontWeight: '900',
    color: COLORS.primary,
  },
  submitButton: {
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 16,
  },
  submitButtonReceive: {
    backgroundColor: '#DC2626',
  },
  submitButtonDisabled: {
    opacity: 0.7,
  },
  submitButtonText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
