import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Alert,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import { isLiveSupabaseConfigured } from '../services/supabase';
import { COLORS, SHADOWS } from '../constants/theme';
import { getInitials } from '../utils/helpers';
import { ConfirmModal } from '../components/ConfirmModal';

export const ProfileScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { user, signOut, deleteAccount, refreshUser } = useAuth();

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [confirmLogoutVisible, setConfirmLogoutVisible] = useState(false);
  const [confirmDeleteAccountVisible, setConfirmDeleteAccountVisible] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [bio, setBio] = useState(user?.bio || '');

  const handleOpenEdit = () => {
    setFullName(user?.full_name || '');
    setPhone(user?.phone || '');
    setBio(user?.bio || '');
    setEditModalVisible(true);
  };

  const handleSaveProfile = async () => {
    if (!fullName.trim()) {
      Alert.alert('Required', 'Name cannot be blank.');
      return;
    }
    const res = await authService.updateProfile({
      full_name: fullName.trim(),
      phone: phone.trim() || undefined,
      bio: bio.trim() || undefined,
    });

    if (res.user) {
      await refreshUser();
      setEditModalVisible(false);
      Alert.alert('Success', 'Profile updated successfully.');
    } else {
      Alert.alert('Error', res.error || 'Failed to update profile.');
    }
  };

  const handleDeleteAccount = async () => {
    if (isDeletingAccount) return;
    try {
      setIsDeletingAccount(true);
      const res = await deleteAccount();
      if (res.success) {
        setConfirmDeleteAccountVisible(false);
        Alert.alert('Account Deleted', 'Your account and data have been permanently removed.');
      } else {
        Alert.alert('Error', res.error || 'Failed to delete account.');
      }
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleLogout = () => {
    setConfirmLogoutVisible(true);
  };

  if (!user) return null;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Navbar */}
      <View style={styles.navBar}>
        <Text style={styles.navTitle}>My Profile & Settings</Text>
        <TouchableOpacity style={styles.editBtn} onPress={handleOpenEdit} activeOpacity={0.7}>
          <Ionicons name="create-outline" size={18} color={COLORS.primary} />
          <Text style={styles.editBtnText}>Edit</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* User Card */}
        <View style={[styles.profileCard, SHADOWS.sm]}>
          <View style={styles.avatarContainer}>
            {user.avatar_url ? (
              <Image source={{ uri: user.avatar_url }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarText}>{getInitials(user.full_name)}</Text>
              </View>
            )}
            <View style={styles.statusDot} />
          </View>

          <Text style={styles.userName}>{user.full_name}</Text>
          <Text style={styles.userHandle}>@{user.username}</Text>
          <Text style={styles.userEmail}>{user.email}</Text>
          {user.phone ? <Text style={styles.userPhone}>{user.phone}</Text> : null}
          {user.bio ? <Text style={styles.userBio}>"{user.bio}"</Text> : null}

          {/* Database Mode Badge */}
          <View style={styles.modeBadge}>
            <Ionicons
              name={isLiveSupabaseConfigured ? 'cloud-done' : 'laptop-outline'}
              size={14}
              color={isLiveSupabaseConfigured ? '#16A34A' : '#D97706'}
            />
            <Text
              style={[
                styles.modeBadgeText,
                { color: isLiveSupabaseConfigured ? '#16A34A' : '#D97706' },
              ]}
            >
              {isLiveSupabaseConfigured ? 'Supabase Cloud Live' : 'Interactive Local / Demo Mode'}
            </Text>
          </View>
        </View>

        {/* Action List */}
        <View style={styles.menuSection}>
          <Text style={styles.menuSectionTitle}>ACCOUNT & CONNECTIONS</Text>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => navigation.navigate('SearchUser')}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconWrap, { backgroundColor: '#EFF6FF' }]}>
              <Ionicons name="person-add-outline" size={18} color="#2563EB" />
            </View>
            <Text style={styles.menuItemText}>Find & Connect People</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => navigation.navigate('ConnectionRequests')}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconWrap, { backgroundColor: '#F0FDF4' }]}>
              <Ionicons name="mail-outline" size={18} color="#16A34A" />
            </View>
            <Text style={styles.menuItemText}>Connection Requests</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>
        </View>

        {/* Preferences */}
        <View style={styles.menuSection}>
          <Text style={styles.menuSectionTitle}>PREFERENCES</Text>

          <View style={styles.menuItem}>
            <View style={[styles.menuIconWrap, { backgroundColor: '#F1F5F9' }]}>
              <Ionicons name="cash-outline" size={18} color="#64748B" />
            </View>
            <Text style={styles.menuItemText}>Currency</Text>
            <Text style={styles.menuItemValue}>PKR (₨)</Text>
          </View>
        </View>

        {/* Logout */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.8}>
          <Ionicons name="log-out-outline" size={20} color="#EF4444" />
          <Text style={styles.logoutBtnText}>Sign Out</Text>
        </TouchableOpacity>

        {/* Delete Account */}
        <TouchableOpacity
          style={styles.deleteAccountBtn}
          onPress={() => setConfirmDeleteAccountVisible(true)}
          activeOpacity={0.8}
        >
          <Ionicons name="trash-outline" size={18} color="#DC2626" />
          <Text style={styles.deleteAccountBtnText}>Delete Account</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Modern Confirm Sign Out Modal */}
      <ConfirmModal
        visible={confirmLogoutVisible}
        title="Sign Out"
        message="Are you sure you want to sign out of your Hisab Kitab account?"
        confirmText="Sign Out"
        cancelText="Stay Signed In"
        type="danger"
        icon="log-out-outline"
        onConfirm={async () => {
          setConfirmLogoutVisible(false);
          await signOut();
        }}
        onCancel={() => setConfirmLogoutVisible(false)}
      />

      {/* Modern Confirm Delete Account Modal */}
      <ConfirmModal
        visible={confirmDeleteAccountVisible}
        title="Delete Account"
        message="Are you sure you want to permanently delete your Hisab Kitab account? All your personal ledger entries, connections, and records will be deleted. This action cannot be undone."
        confirmText={isDeletingAccount ? 'Deleting...' : 'Permanently Delete'}
        cancelText="Keep Account"
        type="danger"
        icon="trash-outline"
        onConfirm={handleDeleteAccount}
        onCancel={() => setConfirmDeleteAccountVisible(false)}
      />

      {/* Modern Edit Profile Modal */}
      <Modal visible={editModalVisible} transparent animationType="fade">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalCard, SHADOWS.md]}>
            <View style={styles.modalHeaderRow}>
              <View style={styles.editIconBadge}>
                <Ionicons name="person" size={22} color={COLORS.primary} />
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setEditModalVisible(false)}
              >
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modernModalTitle}>Edit Profile</Text>
            <Text style={styles.modernModalSub}>
              Update your account details and how other users see you.
            </Text>

            <Text style={styles.inputLabel}>Full Name</Text>
            <TextInput
              style={styles.modernInput}
              value={fullName}
              onChangeText={setFullName}
              placeholder="Your full name"
              placeholderTextColor={COLORS.textMuted}
            />

            <Text style={styles.inputLabel}>Phone Number</Text>
            <TextInput
              style={styles.modernInput}
              value={phone}
              onChangeText={setPhone}
              placeholder="+92 300 1234567"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="phone-pad"
            />

            <Text style={styles.inputLabel}>Bio / Role</Text>
            <TextInput
              style={styles.modernInput}
              value={bio}
              onChangeText={setBio}
              placeholder="e.g. Software Engineer, Shopkeeper"
              placeholderTextColor={COLORS.textMuted}
            />

            <View style={styles.modernBtnRow}>
              <TouchableOpacity
                style={styles.modernCancelBtn}
                onPress={() => setEditModalVisible(false)}
                activeOpacity={0.7}
              >
                <Text style={styles.modernCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modernSaveBtn}
                onPress={handleSaveProfile}
                activeOpacity={0.8}
              >
                <Text style={styles.modernSaveText}>Save Changes</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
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
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardBorder,
  },
  navTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  editBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 60,
  },
  profileCard: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  avatarContainer: {
    position: 'relative',
    marginBottom: 12,
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
  },
  avatarFallback: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#DBEAFE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 28,
    fontWeight: '800',
    color: COLORS.primary,
  },
  statusDot: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  userName: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  userHandle: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: '700',
    marginTop: 2,
  },
  userEmail: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  userPhone: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  userBio: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontStyle: 'italic',
    marginTop: 8,
    textAlign: 'center',
  },
  modeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginTop: 14,
  },
  modeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  menuSection: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  menuSectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  menuIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  menuItemText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  menuItemSub: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  menuItemValue: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEE2E2',
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 10,
  },
  logoutBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#EF4444',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 22,
    width: '100%',
    maxWidth: 390,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  editIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modernModalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  modernModalSub: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 6,
    marginTop: 10,
  },
  modernInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  modernBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  modernCancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  modernCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  modernSaveBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
  },
  modernSaveText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  deleteAccountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  deleteAccountBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#DC2626',
  },
});
