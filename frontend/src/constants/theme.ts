export const COLORS = {
  primary: '#1E3C72',
  primaryDark: '#122549',
  primaryLight: '#2A5298',
  secondary: '#0F172A',
  
  // Financial status colors
  receivable: '#10B981', // Emerald - money coming to you
  receivableLight: '#D1FAE5',
  payable: '#EF4444',    // Rose - money you owe
  payableLight: '#FEE2E2',
  settled: '#64748B',    // Slate - cleared/zero balance
  settledLight: '#F1F5F9',
  pending: '#F59E0B',    // Amber - awaiting confirmation
  pendingLight: '#FEF3C7',
  disputed: '#DC2626',
  disputedLight: '#FFE4E6',

  // Convenience semantic aliases
  success: '#10B981',
  coralRed: '#EF4444',
  accentOrange: '#F59E0B',

  // UI Neutrals
  background: '#F8FAFC',
  cardBg: '#FFFFFF',
  cardBorder: '#E2E8F0',
  textPrimary: '#0F172A',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  inputBg: '#F1F5F9',
  divider: '#E2E8F0',
  white: '#FFFFFF',
  black: '#000000',
};

export const CURRENCY = 'Rs.';

export const SHADOWS = {
  sm: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  md: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  lg: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
};
