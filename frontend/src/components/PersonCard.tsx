import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SHADOWS } from '../constants/theme';
import { formatCurrency, getInitials } from '../utils/helpers';
import { PersonBalanceSummary } from '../types';

interface PersonCardProps {
  person: PersonBalanceSummary;
  onPress: () => void;
}

export const PersonCard: React.FC<PersonCardProps> = ({ person, onPress }) => {
  const isReceivable = person.netBalance > 0;
  const isPayable = person.netBalance < 0;
  const isSettled = person.netBalance === 0;

  const statusColor = isReceivable 
    ? COLORS.receivable 
    : isPayable 
    ? COLORS.payable 
    : COLORS.settled;

  const statusLabel = isReceivable
    ? 'You will receive'
    : isPayable
    ? 'You have to pay'
    : 'Settled';

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      style={[styles.card, SHADOWS.sm]}
      onPress={onPress}
    >
      {/* Avatar */}
      <View style={styles.leftSection}>
        {person.avatarUrl ? (
          <Image source={{ uri: person.avatarUrl }} style={styles.avatarImage} />
        ) : (
          <View style={[styles.avatarFallback, { backgroundColor: isReceivable ? '#DCFCE7' : isPayable ? '#FEE2E2' : '#F1F5F9' }]}>
            <Text style={[styles.avatarText, { color: statusColor }]}>
              {getInitials(person.name)}
            </Text>
          </View>
        )}

        {/* Name and Meta */}
        <View style={styles.infoCol}>
          <View style={styles.nameRow}>
            <Text style={styles.nameText} numberOfLines={1}>
              {person.name}
            </Text>
            {person.isManual ? (
              <View style={styles.manualBadge}>
                <Text style={styles.manualBadgeText}>MANUAL</Text>
              </View>
            ) : (
              <View style={styles.registeredBadge}>
                <Ionicons name="shield-checkmark" size={10} color="#2563EB" />
                <Text style={styles.registeredBadgeText}>APP USER</Text>
              </View>
            )}
          </View>

          <View style={styles.subRow}>
            <Text style={styles.usernameText}>
              {person.username ? `@${person.username}` : person.phone || 'Offline Contact'}
            </Text>
            {person.pendingCount > 0 && (
              <View style={styles.pendingBadge}>
                <Ionicons name="time-outline" size={10} color="#D97706" />
                <Text style={styles.pendingText}>{person.pendingCount} Pending</Text>
              </View>
            )}
          </View>
        </View>
      </View>

      {/* Right Balance and Chevron */}
      <View style={styles.rightSection}>
        <Text style={[styles.balanceStatus, { color: statusColor }]}>
          {statusLabel}
        </Text>
        <Text style={[styles.balanceAmount, { color: statusColor }]}>
          {isSettled ? 'Rs. 0' : formatCurrency(Math.abs(person.netBalance))}
        </Text>
        <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} style={styles.chevron} />
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 16,
    padding: 14,
    marginHorizontal: 16,
    marginVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  avatarImage: {
    width: 46,
    height: 46,
    borderRadius: 23,
    marginRight: 12,
  },
  avatarFallback: {
    width: 46,
    height: 46,
    borderRadius: 23,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 15,
    fontWeight: '800',
  },
  infoCol: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  nameText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  manualBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  manualBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#64748B',
  },
  registeredBadge: {
    backgroundColor: '#EFF6FF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  registeredBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#2563EB',
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 3,
  },
  usernameText: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  pendingBadge: {
    backgroundColor: '#FEF3C7',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  pendingText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#D97706',
  },
  rightSection: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  balanceStatus: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  balanceAmount: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  chevron: {
    marginTop: 4,
  },
});
