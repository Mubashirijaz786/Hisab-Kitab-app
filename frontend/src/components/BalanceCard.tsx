import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, SHADOWS } from '../constants/theme';
import { formatCurrency } from '../utils/helpers';
import { OverallBalanceSummary } from '../types';

interface BalanceCardProps {
  summary: OverallBalanceSummary;
  userName: string;
}

export const BalanceCard: React.FC<BalanceCardProps> = ({ summary, userName }) => {
  const isNetPositive = summary.netBalance >= 0;

  return (
    <View style={styles.wrapper}>
      {/* Primary Gradient Card */}
      <LinearGradient
        colors={[COLORS.primary, COLORS.primaryLight]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.container, SHADOWS.lg]}
      >
        <View style={styles.headerRow}>
          <Text style={styles.greetingText}>Good Day, {userName.split(' ')[0]}</Text>
          <View style={styles.badgeWrap}>
            <Text style={styles.badgeText}>Personal Ledger</Text>
          </View>
        </View>

        {/* Net Balance Centerpiece */}
        <View style={styles.netBalanceContainer}>
          <Text style={styles.netLabel}>NET BALANCE POSITION</Text>
          <Text style={styles.netAmount}>
            {summary.netBalance > 0 ? '+ ' : summary.netBalance < 0 ? '- ' : ''}
            {formatCurrency(summary.netBalance)}
          </Text>
          <Text style={styles.netSubText}>
            {summary.netBalance > 0
              ? 'Overall you are in profit / to receive'
              : summary.netBalance < 0
              ? 'Overall you have net debt to pay'
              : 'All balances currently settled'}
          </Text>
        </View>

        {/* Two-Column Receivable & Payable Pills */}
        <View style={styles.pillsRow}>
          {/* TO RECEIVE */}
          <View style={[styles.pill, styles.receivablePill]}>
            <View style={styles.pillIndicatorGreen} />
            <View>
              <Text style={styles.pillLabel}>TOTAL TO RECEIVE</Text>
              <Text style={styles.pillAmountGreen}>
                {formatCurrency(summary.totalReceivable)}
              </Text>
              {summary.pendingReceivable > 0 && (
                <Text style={styles.pendingHint}>
                  +{formatCurrency(summary.pendingReceivable)} pending
                </Text>
              )}
            </View>
          </View>

          {/* TO PAY */}
          <View style={[styles.pill, styles.payablePill]}>
            <View style={styles.pillIndicatorRed} />
            <View>
              <Text style={styles.pillLabel}>TOTAL TO PAY</Text>
              <Text style={styles.pillAmountRed}>
                {formatCurrency(summary.totalPayable)}
              </Text>
              {summary.pendingPayable > 0 && (
                <Text style={styles.pendingHint}>
                  +{formatCurrency(summary.pendingPayable)} pending
                </Text>
              )}
            </View>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginHorizontal: 16,
    marginVertical: 12,
  },
  container: {
    borderRadius: 20,
    padding: 20,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  greetingText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#E2E8F0',
  },
  badgeWrap: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  netBalanceContainer: {
    alignItems: 'center',
    paddingVertical: 6,
    marginBottom: 16,
  },
  netLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#CBD5E1',
    marginBottom: 4,
  },
  netAmount: {
    fontSize: 32,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  netSubText: {
    fontSize: 12,
    color: '#E2E8F0',
    opacity: 0.8,
    marginTop: 4,
  },
  pillsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  pill: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  receivablePill: {
    borderLeftWidth: 4,
    borderLeftColor: COLORS.receivable,
  },
  payablePill: {
    borderLeftWidth: 4,
    borderLeftColor: COLORS.payable,
  },
  pillIndicatorGreen: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.receivable,
    marginRight: 6,
  },
  pillIndicatorRed: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.payable,
    marginRight: 6,
  },
  pillLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  pillAmountGreen: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.receivable,
  },
  pillAmountRed: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.payable,
  },
  pendingHint: {
    fontSize: 9,
    color: COLORS.pending,
    fontWeight: '700',
    marginTop: 2,
  },
});
