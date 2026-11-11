import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Transaction, UserProfile } from '../types';
import { COLORS, SHADOWS } from '../constants/theme';
import { formatCurrency, formatDate, formatTime } from '../utils/helpers';
import { getCategoryById } from '../constants/categories';
import { mockStore, ALI_ID } from '../services/mockDataStore';

interface TransactionItemProps {
  transaction: Transaction;
  currentUser: UserProfile;
  isManualContact?: boolean;
  onPress?: () => void;
  onEdit?: () => void;
  onConfirm?: () => void;
  onDispute?: () => void;
}

export const TransactionItem: React.FC<TransactionItemProps> = ({
  transaction,
  currentUser,
  isManualContact = false,
  onPress,
  onEdit,
  onConfirm,
  onDispute,
}) => {
  const isSettlement = transaction.type === 'SETTLEMENT' || transaction.transaction_type === 'REPAYMENT';
  const category = getCategoryById(transaction.category_id);

  // Determine direction and counterparty from currentUser's perspective
  let isGiven = false;
  let counterpartyName = '';

  const payerId = transaction.payer_id || transaction.borrower_id;
  const receiverId = transaction.receiver_id || transaction.lender_id;

  if (isManualContact || transaction.manual_contact_id) {
    counterpartyName = transaction.manual_contact?.name || 'Contact';
    isGiven = transaction.manual_contact_direction === 'GIVE';
  } else if (isSettlement) {
    if (currentUser.id === payerId) {
      // Current user returned money to receiver
      isGiven = false;
      counterpartyName = transaction.receiver?.full_name || transaction.lender?.full_name || '';
      if (!counterpartyName) {
        const p = mockStore.getState().profiles.find(x => x.id === receiverId);
        counterpartyName = p?.full_name || (receiverId === ALI_ID ? 'Ali' : 'Receiver');
      }
    } else {
      // Current user received return from payer
      isGiven = true;
      counterpartyName = transaction.payer?.full_name || transaction.borrower?.full_name || '';
      if (!counterpartyName) {
        const p = mockStore.getState().profiles.find(x => x.id === payerId);
        counterpartyName = p?.full_name || (payerId === ALI_ID ? 'Ali' : 'Payer');
      }
    }
  } else {
    if (currentUser.id === transaction.lender_id) {
      // Current user gave loan to borrower
      isGiven = true;
      counterpartyName = transaction.borrower?.full_name || '';
      if (!counterpartyName) {
        const p = mockStore.getState().profiles.find(x => x.id === transaction.borrower_id);
        counterpartyName = p?.full_name || 'Borrower';
      }
    } else {
      // Current user borrowed from lender
      isGiven = false;
      counterpartyName = transaction.lender?.full_name || '';
      if (!counterpartyName) {
        const p = mockStore.getState().profiles.find(x => x.id === transaction.lender_id);
        counterpartyName = p?.full_name || (transaction.lender_id === ALI_ID ? 'Ali' : 'Lender');
      }
    }
  }

  if (!counterpartyName) {
    counterpartyName = 'Family Member';
  }

  // Central view check (Super Admin inspecting third-party transactions)
  const isCentralAdminView =
    currentUser.role === 'super_admin' &&
    transaction.payer_id !== currentUser.id &&
    transaction.receiver_id !== currentUser.id &&
    transaction.lender_id !== currentUser.id &&
    transaction.borrower_id !== currentUser.id;

  let title = '';
  if (isCentralAdminView) {
    const giverName = transaction.lender?.full_name || transaction.payer?.full_name || 'Lender';
    const receiverName = transaction.borrower?.full_name || transaction.receiver?.full_name || 'Borrower';
    title = isSettlement
      ? `Repayment: ${receiverName} → ${giverName}`
      : `Loan: ${giverName} → ${receiverName}`;
  } else if (isSettlement) {
    title = !isGiven ? `Returned to ${counterpartyName}` : `Received from ${counterpartyName}`;
  } else {
    title = isGiven ? `Given to ${counterpartyName}` : `Taken from ${counterpartyName}`;
  }

  // Status styling
  const isPending = transaction.status === 'pending';
  const isDisputed = transaction.status === 'disputed';
  const isRejected = transaction.status === 'rejected';

  // Can the current user confirm/dispute?
  // Only if pending and the current user is NOT the creator
  const canActOnPending = isPending && transaction.creator_id !== currentUser.id;

  const amtColor = isGiven ? COLORS.receivable : COLORS.payable;
  const amtPrefix = isGiven ? '+' : '-';

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      style={[
        styles.container,
        SHADOWS.sm,
        isPending && styles.pendingBorder,
        transaction.is_settled && styles.settledContainer,
      ]}
      onPress={onPress}
    >
      {/* Top Meta Bar */}
      <View style={styles.topRow}>
        <View style={styles.categoryBadge}>
          <Ionicons name={category.icon as any} size={12} color={category.color} />
          <Text style={[styles.categoryText, { color: category.color }]}>{category.name}</Text>
        </View>

        <View style={styles.statusRow}>
          {transaction.type === 'SETTLEMENT' && (
            <View style={styles.settlementPill}>
              <Ionicons name="list-outline" size={12} color="#6D28D9" />
              <Text style={styles.settlementPillText}>Settled Entries</Text>
            </View>
          )}
          {transaction.is_settled && (
            <View style={styles.settledBadge}>
              <Ionicons name="checkmark-done-circle" size={12} color="#15803D" />
              <Text style={styles.settledBadgeText}>Settled</Text>
            </View>
          )}
          {transaction.is_edited && (
            <Text style={styles.editedTag}>(Edited)</Text>
          )}
          {isPending && (
            <View style={styles.pendingBadge}>
              <Ionicons name="time-outline" size={11} color="#D97706" />
              <Text style={styles.pendingBadgeText}>Pending</Text>
            </View>
          )}
          {isDisputed && (
            <View style={styles.disputeBadge}>
              <Ionicons name="alert-circle-outline" size={11} color="#DC2626" />
              <Text style={styles.disputeBadgeText}>Disputed</Text>
            </View>
          )}
          {isRejected && (
            <View style={styles.rejectBadge}>
              <Ionicons name="close-circle-outline" size={11} color="#64748B" />
              <Text style={styles.rejectBadgeText}>Rejected</Text>
            </View>
          )}
          <Text style={styles.dateText}>{formatDate(transaction.date)}</Text>
          {onEdit && (
            <TouchableOpacity
              style={styles.editBtn}
              onPress={onEdit}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="pencil" size={13} color={COLORS.primary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Main Content Row */}
      <View style={styles.mainRow}>
        <View style={[styles.iconWrap, { backgroundColor: isGiven ? '#DCFCE7' : '#FEE2E2' }]}>
          <Ionicons
            name={isGiven ? 'arrow-up-circle' : 'arrow-down-circle'}
            size={24}
            color={amtColor}
          />
        </View>

        <View style={styles.detailsCol}>
          <Text style={styles.titleText}>{title}</Text>
          <View style={styles.counterpartyRow}>
            <Ionicons name="person-circle-outline" size={13} color={COLORS.primary} style={{ marginRight: 3 }} />
            <Text style={styles.counterpartyText} numberOfLines={1}>
              {isCentralAdminView ? 'Family Account Transfer' : `With: ${counterpartyName}`}
            </Text>
            {transaction.loan_status === 'PAID' && (
              <View style={styles.miniPaidBadge}>
                <Text style={styles.miniPaidText}>Paid</Text>
              </View>
            )}
            {transaction.loan_status === 'PARTIAL' && (
              <View style={styles.miniPartialBadge}>
                <Text style={styles.miniPartialText}>Partial</Text>
              </View>
            )}
          </View>
          {transaction.notes ? (
            <Text style={styles.notesText} numberOfLines={2}>
              {transaction.notes}
            </Text>
          ) : null}
          <Text style={styles.timeText}>{formatTime(transaction.date)}</Text>
        </View>

        <View style={styles.amountCol}>
          <Text style={[styles.amountText, { color: amtColor }]}>
            {amtPrefix} {formatCurrency(transaction.amount)}
          </Text>
          {transaction.running_balance !== undefined && (
            <Text style={styles.runningBalText}>
              Bal: {formatCurrency(Math.abs(transaction.running_balance))}
            </Text>
          )}
        </View>
      </View>

      {/* Action Buttons for Pending Approval */}
      {canActOnPending && (
        <View style={styles.actionRow}>
          <Text style={styles.actionPrompt}>Counterparty recorded this. Please confirm:</Text>
          <View style={styles.actionButtons}>
            <TouchableOpacity
              style={styles.confirmButton}
              onPress={onConfirm}
              activeOpacity={0.8}
            >
              <Ionicons name="checkmark-circle" size={16} color="#FFFFFF" />
              <Text style={styles.confirmButtonText}>Confirm</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.disputeButton}
              onPress={onDispute}
              activeOpacity={0.8}
            >
              <Ionicons name="alert-circle" size={16} color="#DC2626" />
              <Text style={styles.disputeButtonText}>Dispute</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 16,
    padding: 14,
    marginHorizontal: 16,
    marginVertical: 6,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  pendingBorder: {
    borderColor: '#FDE68A',
    backgroundColor: '#FFFDF5',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  categoryText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateText: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  settledContainer: {
    backgroundColor: '#F8FAF8',
    borderColor: '#DCFCE7',
  },
  settledBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 0.5,
    borderColor: '#86EFAC',
  },
  settledBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#15803D',
  },
  editedTag: {
    fontSize: 9,
    fontWeight: '700',
    color: COLORS.textMuted,
    fontStyle: 'italic',
  },
  editBtn: {
    padding: 3,
    backgroundColor: '#EFF6FF',
    borderRadius: 6,
    marginLeft: 2,
  },
  settlementPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  settlementPillText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#6D28D9',
  },
  pendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pendingBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#D97706',
  },
  disputeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  disputeBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#DC2626',
  },
  rejectBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  rejectBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#64748B',
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  detailsCol: {
    flex: 1,
    marginRight: 8,
  },
  titleText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  counterpartyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 4,
  },
  counterpartyText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primary,
  },
  miniPaidBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    marginLeft: 4,
  },
  miniPaidText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#15803D',
  },
  miniPartialBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    marginLeft: 4,
  },
  miniPartialText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#D97706',
  },
  notesText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  timeText: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 3,
  },
  amountCol: {
    alignItems: 'flex-end',
  },
  amountText: {
    fontSize: 16,
    fontWeight: '800',
  },
  runningBalText: {
    fontSize: 10,
    color: COLORS.textMuted,
    fontWeight: '600',
    marginTop: 3,
  },
  actionRow: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#FDE68A',
  },
  actionPrompt: {
    fontSize: 11,
    color: '#92400E',
    fontWeight: '600',
    marginBottom: 8,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  confirmButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.receivable,
    paddingVertical: 8,
    borderRadius: 8,
  },
  confirmButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  disputeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FEE2E2',
    paddingVertical: 8,
    borderRadius: 8,
  },
  disputeButtonText: {
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '800',
  },
});
