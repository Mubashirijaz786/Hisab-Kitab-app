import React from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DEMO_PROFILES } from '../services/mockDataStore';
import { COLORS } from '../constants/theme';
import { UserProfile } from '../types';
import { getInitials } from '../utils/helpers';

interface UserSwitcherModalProps {
  visible: boolean;
  currentUser: UserProfile;
  onClose: () => void;
  onSelectUser: (userId: string) => void;
}

export const UserSwitcherModal: React.FC<UserSwitcherModalProps> = ({
  visible,
  currentUser,
  onClose,
  onSelectUser,
}) => {
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent={true}>
      <View style={styles.overlay}>
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Switch Account</Text>
              <Text style={styles.subtitle}>Test multi-party synchronization instantly</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* User List */}
          <View style={styles.list}>
            {DEMO_PROFILES.map(user => {
              const isSelected = user.id === currentUser.id;
              return (
                <TouchableOpacity
                  key={user.id}
                  style={[styles.userRow, isSelected && styles.selectedRow]}
                  onPress={() => {
                    onSelectUser(user.id);
                    onClose();
                  }}
                  activeOpacity={0.7}
                >
                  {user.avatar_url ? (
                    <Image source={{ uri: user.avatar_url }} style={styles.avatar} />
                  ) : (
                    <View style={styles.avatarFallback}>
                      <Text style={styles.avatarText}>{getInitials(user.full_name)}</Text>
                    </View>
                  )}

                  <View style={styles.userMeta}>
                    <Text style={styles.userName}>{user.full_name}</Text>
                    <Text style={styles.userUsername}>@{user.username}</Text>
                    <Text style={styles.userRole}>{user.bio}</Text>
                  </View>

                  {isSelected && (
                    <View style={styles.activeCheck}>
                      <Ionicons name="checkmark-circle" size={22} color={COLORS.receivable} />
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.tipBox}>
            <Ionicons name="bulb-outline" size={16} color="#B45309" />
            <Text style={styles.tipText}>
              Record a transaction as User A, then switch to User B to test transaction approval and disputes in real time!
            </Text>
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
  container: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 24,
    padding: 22,
    width: '100%',
    maxWidth: 400,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: 4,
  },
  list: {
    gap: 8,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  selectedRow: {
    borderColor: COLORS.primary,
    backgroundColor: '#EFF6FF',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginRight: 12,
  },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.primary,
  },
  userMeta: {
    flex: 1,
  },
  userName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  userUsername: {
    fontSize: 12,
    color: COLORS.primary,
    fontWeight: '600',
  },
  userRole: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  activeCheck: {
    marginLeft: 8,
  },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    padding: 12,
    borderRadius: 12,
    marginTop: 16,
  },
  tipText: {
    flex: 1,
    fontSize: 11,
    color: '#92400E',
    fontWeight: '600',
    lineHeight: 16,
  },
});
