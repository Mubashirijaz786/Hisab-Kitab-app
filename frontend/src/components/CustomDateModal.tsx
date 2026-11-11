import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SHADOWS } from '../constants/theme';
import { DatePickerField } from './DatePickerField';

export interface CustomDateModalProps {
  visible: boolean;
  initialStartDate?: string;
  initialEndDate?: string;
  onApply: (startDate: string, endDate: string) => void;
  onClose: () => void;
}

export const CustomDateModal: React.FC<CustomDateModalProps> = ({
  visible,
  initialStartDate,
  initialEndDate,
  onApply,
  onClose,
}) => {
  const todayStr = new Date().toISOString().split('T')[0];
  const thirtyDaysAgoStr = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split('T')[0];

  const [startDate, setStartDate] = useState(initialStartDate || thirtyDaysAgoStr);
  const [endDate, setEndDate] = useState(initialEndDate || todayStr);

  const handleApply = () => {
    if (!startDate.trim() || !endDate.trim()) {
      Alert.alert('Required', 'Please enter both Start Date and End Date (YYYY-MM-DD).');
      return;
    }
    const d1 = new Date(startDate.trim());
    const d2 = new Date(endDate.trim());
    if (isNaN(d1.getTime()) || isNaN(d2.getTime())) {
      Alert.alert('Invalid Format', 'Please enter dates in YYYY-MM-DD format (e.g. 2026-10-01).');
      return;
    }
    if (d1 > d2) {
      Alert.alert('Invalid Range', 'Start Date must be before or equal to End Date.');
      return;
    }
    onApply(startDate.trim(), endDate.trim());
  };

  const setPreset = (daysBack: number) => {
    const end = new Date();
    const start = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000);
    setEndDate(end.toISOString().split('T')[0]);
    setStartDate(start.toISOString().split('T')[0]);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.overlay}>
        <View style={[styles.card, SHADOWS.md]}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.iconBadge}>
              <Ionicons name="calendar" size={24} color={COLORS.primary} />
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.title}>Filter by Custom Date</Text>
          <Text style={styles.sub}>Choose a date range to filter your ledger transactions.</Text>

          {/* Quick Presets */}
          <View style={styles.presetsRow}>
            <TouchableOpacity style={styles.presetChip} onPress={() => setPreset(7)}>
              <Text style={styles.presetText}>Last 7 Days</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.presetChip} onPress={() => setPreset(14)}>
              <Text style={styles.presetText}>Last 14 Days</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.presetChip} onPress={() => setPreset(60)}>
              <Text style={styles.presetText}>Last 60 Days</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.presetChip} onPress={() => setPreset(90)}>
              <Text style={styles.presetText}>Last 90 Days</Text>
            </TouchableOpacity>
          </View>

          {/* Date Inputs with Interactive Calendar */}
          <DatePickerField
            label="From Date"
            value={startDate}
            onChange={setStartDate}
            title="Select Start Date"
          />

          <DatePickerField
            label="To Date"
            value={endDate}
            onChange={setEndDate}
            title="Select End Date"
          />

          {/* Buttons */}
          <View style={styles.btnRow}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose} activeOpacity={0.7}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.applyBtn} onPress={handleApply} activeOpacity={0.8}>
              <Text style={styles.applyBtnText}>Apply Date Filter</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 22,
    width: '100%',
    maxWidth: 390,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#DCFCE7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  sub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 14,
    lineHeight: 17,
  },
  presetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 14,
  },
  presetChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  presetText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  inputGroup: {
    marginBottom: 12,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 5,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
  },
  inputIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  applyBtn: {
    flex: 1.4,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
  },
  applyBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
