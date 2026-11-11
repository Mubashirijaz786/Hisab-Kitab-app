import React, { useState, useEffect } from 'react';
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
import { mockStore } from '../services/mockDataStore';

export const ProfileScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { user, signOut, refreshUser } = useAuth();

  const isSuperAdmin = user?.role === 'super_admin';

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [confirmLogoutVisible, setConfirmLogoutVisible] = useState(false);
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [bio, setBio] = useState(user?.bio || '');

  const handleOpenEdit = () => {
    setFullName(user?.full_name || '');
    setPhone(user?.phone || '');
    setBio(user?.bio || '');
    setEditModalVisible(true);
  };

  // Dynamically hide bottom tab bar when edit modal is open
  useEffect(() => {
    navigation.getParent()?.setOptions({
      tabBarStyle: editModalVisible
        ? { display: 'none' }
        : {
            backgroundColor: '#FFFFFF',
            borderTopColor: COLORS.cardBorder,
            height: 60,
            paddingBottom: 8,
            paddingTop: 8,
          },
    });

    return () => {
      navigation.getParent()?.setOptions({
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: COLORS.cardBorder,
          height: 60,
          paddingBottom: 8,
          paddingTop: 8,
        },
      });
    };
  }, [editModalVisible, navigation]);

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

  const handleResetLocalData = () => {
    Alert.alert(
      'Sync Fresh & Reset Cache',
      'This will clear locally cached records and freshly re-sync all members and transactions from Supabase cloud.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sync Fresh',
          style: 'destructive',
          onPress: async () => {
            await mockStore.resetToSeed();
            await refreshUser();
            Alert.alert('Synced', 'Local cache cleared. Fresh data loaded from database.');
          },
        },
      ]
    );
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

          {/* Role Badge */}
          <View style={[styles.roleBadge, isSuperAdmin ? styles.adminBadge : styles.memberBadge]}>
            <Ionicons
              name={isSuperAdmin ? 'shield-checkmark' : 'person'}
              size={14}
              color={isSuperAdmin ? '#FFFFFF' : '#475569'}
              style={{ marginRight: 6 }}
            />
            <Text style={[styles.roleBadgeText, isSuperAdmin ? styles.adminBadgeText : styles.memberBadgeText]}>
              {isSuperAdmin ? 'Super Admin • Full Authority' : 'Family Member • Read Only Access'}
            </Text>
          </View>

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
              {isLiveSupabaseConfigured ? 'Supabase PostgreSQL Cloud' : 'Family Demo / Local Offline Store'}
            </Text>
          </View>
        </View>

        {/* Family Architecture Info Section */}
        <View style={styles.menuSection}>
          <Text style={styles.menuSectionTitle}>FAMILY ARCHITECTURE</Text>

          <View style={styles.menuItem}>
            <View style={[styles.menuIconWrap, { backgroundColor: '#EFF6FF' }]}>
              <Ionicons name="home-outline" size={18} color="#2563EB" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuItemText}>Private Family Workspace</Text>
              <Text style={styles.menuItemSub}>Closed private financial system</Text>
            </View>
          </View>

          <View style={styles.menuItem}>
            <View style={[styles.menuIconWrap, { backgroundColor: '#F0FDF4' }]}>
              <Ionicons name="lock-closed-outline" size={18} color="#16A34A" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuItemText}>Security Model</Text>
              <Text style={styles.menuItemSub}>Single Super Admin + Read-Only Members</Text>
            </View>
          </View>

          <View style={styles.menuItem}>
            <View style={[styles.menuIconWrap, { backgroundColor: '#F8FAFC' }]}>
              <Ionicons name="cash-outline" size={18} color="#64748B" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuItemText}>Currency</Text>
              <Text style={styles.menuItemSub}>Pakistani Rupee (PKR ₨)</Text>
            </View>
          </View>
        </View>

        {/* Super Admin Cloud Sync / Cache Reset */}
        {isSuperAdmin && (
          <TouchableOpacity
            style={[styles.menuItem, { backgroundColor: '#F8FAFC', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', padding: 14, marginBottom: 12 }]}
            onPress={handleResetLocalData}
            activeOpacity={0.8}
          >
            <View style={[styles.menuIconWrap, { backgroundColor: '#EFF6FF' }]}>
              <Ionicons name="refresh-circle-outline" size={22} color={COLORS.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.menuItemText, { color: COLORS.primary }]}>Sync Fresh from Cloud</Text>
              <Text style={styles.menuItemSub}>Clear local cache & refresh live from Supabase</Text>
            </View>
          </TouchableOpacity>
        )}

        {/* Logout */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.8}>
          <Ionicons name="log-out-outline" size={20} color="#EF4444" />
          <Text style={styles.logoutBtnText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Modern Confirm Sign Out Modal */}
      <ConfirmModal
        visible={confirmLogoutVisible}
        title="Sign Out"
        message="Are you sure you want to sign out of the family system?"
        confirmText="Sign Out"
        type="danger"
        onConfirm={async () => {
          setConfirmLogoutVisible(false);
          await signOut();
        }}
        onCancel={() => setConfirmLogoutVisible(false)}
      />

      {/* Edit Profile Modal */}
      <Modal visible={editModalVisible} animationType="slide" transparent statusBarTranslucent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom + 20, 24) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Profile</Text>
              <TouchableOpacity onPress={() => setEditModalVisible(false)}>
                <Ionicons name="close" size={24} color={COLORS.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={{ paddingBottom: 100 }}
            >
              <Text style={styles.inputLabel}>Full Name</Text>
              <TextInput style={styles.input} value={fullName} onChangeText={setFullName} />

              <Text style={styles.inputLabel}>Phone</Text>
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                placeholder="+92 300 1234567"
                keyboardType="phone-pad"
              />

              <Text style={styles.inputLabel}>Bio</Text>
              <TextInput
                style={[styles.input, styles.bioInput]}
                value={bio}
                onChangeText={setBio}
                placeholder="A brief note..."
                multiline
                numberOfLines={3}
              />

              <TouchableOpacity style={styles.saveBtn} onPress={handleSaveProfile} activeOpacity={0.8}>
                <Text style={styles.saveBtnText}>Save Changes</Text>
              </TouchableOpacity>
            </ScrollView>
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
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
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
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
  },
  editBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
    marginLeft: 4,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    marginBottom: 16,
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
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 28,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  statusDot: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#16A34A',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  userName: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  userHandle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  userEmail: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  userPhone: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  userBio: {
    fontSize: 13,
    fontStyle: 'italic',
    color: COLORS.textMuted,
    marginTop: 8,
    textAlign: 'center',
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginTop: 14,
  },
  adminBadge: {
    backgroundColor: COLORS.primary,
  },
  adminBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  memberBadge: {
    backgroundColor: '#E2E8F0',
  },
  memberBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  modeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 10,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 6,
  },
  menuSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    marginBottom: 16,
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
    paddingVertical: 10,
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
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  menuItemSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FEE2E2',
    marginTop: 8,
  },
  logoutBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#EF4444',
    marginLeft: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    padding: 24,
    width: '100%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textSecondary,
    marginTop: 10,
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  bioInput: {
    height: 70,
    textAlignVertical: 'top',
    paddingTop: 10,
  },
  saveBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 20,
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
