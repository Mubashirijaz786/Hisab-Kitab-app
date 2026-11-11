import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';
import { CalendarPickerModal } from './CalendarPickerModal';

export interface DatePickerFieldProps {
  label?: string;
  value: string; // YYYY-MM-DD
  onChange: (dateStr: string) => void;
  placeholder?: string;
  title?: string;
}

export const DatePickerField: React.FC<DatePickerFieldProps> = ({
  label,
  value,
  onChange,
  placeholder = 'Select Date',
  title = 'Pick Date',
}) => {
  const [modalVisible, setModalVisible] = useState(false);

  // Format friendly display
  const getFriendlyDate = (dStr: string) => {
    if (!dStr || !/^\d{4}-\d{2}-\d{2}$/.test(dStr)) return placeholder;
    const today = new Date().toISOString().split('T')[0];
    if (dStr === today) return `${dStr} (Today)`;
    const d = new Date(dStr + 'T12:00:00');
    if (isNaN(d.getTime())) return dStr;
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return `${dStr} (${days[d.getDay()]})`;
  };

  return (
    <View style={styles.container}>
      {label && <Text style={styles.label}>{label}</Text>}
      <TouchableOpacity
        style={styles.fieldButton}
        onPress={() => setModalVisible(true)}
        activeOpacity={0.7}
      >
        <View style={styles.iconWrap}>
          <Ionicons name="calendar" size={18} color={COLORS.primary} />
        </View>

        <Text style={[styles.valueText, !value && styles.placeholderText]}>
          {getFriendlyDate(value)}
        </Text>

        <View style={styles.changeBadge}>
          <Text style={styles.changeBadgeText}>Calendar</Text>
          <Ionicons name="chevron-forward" size={12} color={COLORS.primary} />
        </View>
      </TouchableOpacity>

      <CalendarPickerModal
        visible={modalVisible}
        initialDate={value}
        title={title}
        onSelectDate={onChange}
        onClose={() => setModalVisible(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 12,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  fieldButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 10,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  valueText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  placeholderText: {
    color: COLORS.textMuted,
    fontWeight: '500',
  },
  changeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  changeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
});
