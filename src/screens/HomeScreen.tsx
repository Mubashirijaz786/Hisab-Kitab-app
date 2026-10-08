import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../navigation/types';
import { useAuth } from '../context/AuthContext';
import { transactionService } from '../services/transactionService';
import { notificationService } from '../services/notificationService';
import { manualContactService } from '../services/manualContactService';
import { BalanceCard } from '../components/BalanceCard';
import { PersonCard } from '../components/PersonCard';
import { FilterBar, FilterType } from '../components/FilterBar';
import { OverallBalanceSummary, PersonBalanceSummary } from '../types';
import { COLORS, SHADOWS } from '../constants/theme';
import { mockStore } from '../services/mockDataStore';

type NavigationProp = StackNavigationProp<RootStackParamList>;

export const HomeScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NavigationProp>();
  const { user, switchDemoUser } = useAuth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterType>('ALL');
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [switcherVisible, setSwitcherVisible] = useState(false);
  const [addContactModalVisible, setAddContactModalVisible] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');

  const [summary, setSummary] = useState<OverallBalanceSummary>({
    totalReceivable: 0,
    totalPayable: 0,
    netBalance: 0,
    pendingReceivable: 0,
    pendingPayable: 0,
    totalSettled: 0,
  });
  const [people, setPeople] = useState<PersonBalanceSummary[]>([]);

  const loadDashboardData = useCallback(async () => {
    try {
      const data = await transactionService.getDashboardSummary();
      setSummary(data.overall);
      setPeople(data.people);

      const count = await notificationService.getUnreadCount();
      setUnreadNotifCount(count);
    } catch (e) {
      console.error('Failed to load dashboard data', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData();

    // Subscribe to store updates for instant live state sync
    const unsubscribe = mockStore.subscribe(() => {
      loadDashboardData();
    });

    return () => {
      unsubscribe();
    };
  }, [loadDashboardData, user]);

  // Re-fetch dashboard & unread count when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      loadDashboardData();
    }, [loadDashboardData])
  );

  const [isAddingContact, setIsAddingContact] = useState(false);

  const onRefresh = () => {
    setRefreshing(true);
    loadDashboardData();
  };

  const handleAddManualContact = async () => {
    if (isAddingContact) return;
    if (!manualName.trim()) {
      Alert.alert('Required', 'Please enter a contact name.');
      return;
    }
    try {
      setIsAddingContact(true);
      const res = await manualContactService.createManualContact(
        manualName.trim(),
        manualPhone.trim() || undefined
      );
      if (res.contact) {
        setAddContactModalVisible(false);
        setManualName('');
        setManualPhone('');
        loadDashboardData();
        Alert.alert('Success', `Manual contact ${res.contact.name} added!`);
      } else {
        Alert.alert('Error', res.error || 'Failed to add contact');
      }
    } finally {
      setIsAddingContact(false);
    }
  };

  // Filter & Search Logic
  const filteredPeople = people.filter(p => {
    // Search match
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      p.name.toLowerCase().includes(q) ||
      (p.username && p.username.toLowerCase().includes(q)) ||
      (p.phone && p.phone.includes(q));

    if (!matchesSearch) return false;

    // Filter tab
    if (activeFilter === 'RECEIVE') return p.netBalance > 0;
    if (activeFilter === 'PAY') return p.netBalance < 0;
    if (activeFilter === 'SETTLED') return p.netBalance === 0;
    return true; // 'ALL'
  });

  const counts = {
    all: people.length,
    receive: people.filter(p => p.netBalance > 0).length,
    pay: people.filter(p => p.netBalance < 0).length,
    settled: people.filter(p => p.netBalance === 0).length,
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Top Navbar */}
      <View style={styles.navBar}>
        <View style={styles.navLeft}>
          <TouchableOpacity
            style={styles.avatarButton}
            onPress={() => setSwitcherVisible(true)}
            activeOpacity={0.8}
          >
            <View style={styles.userAvatar}>
              <Text style={styles.userAvatarText}>
                {user ? user.full_name.charAt(0).toUpperCase() : 'U'}
              </Text>
            </View>
            <View>
              <Text style={styles.appName}>Hisab Kitab</Text>
              <View style={styles.accountSwitcherPill}>
                <Text style={styles.userHandle}>@{user?.username || 'user'}</Text>
                <Ionicons name="swap-horizontal" size={12} color={COLORS.primary} />
              </View>
            </View>
          </TouchableOpacity>
        </View>

        <View style={styles.navRight}>
          {/* Notifications */}
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => navigation.navigate('Notifications')}
            activeOpacity={0.7}
          >
            <Ionicons name="notifications-outline" size={22} color={COLORS.textPrimary} />
            {unreadNotifCount > 0 && (
              <View style={styles.badgeDot}>
                <Text style={styles.badgeDotText}>{unreadNotifCount}</Text>
              </View>
            )}
          </TouchableOpacity>

          {/* Search Users to Connect */}
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => navigation.navigate('SearchUser')}
            activeOpacity={0.7}
          >
            <Ionicons name="person-add-outline" size={22} color={COLORS.textPrimary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Scrollable Content */}
      <FlatList
        data={filteredPeople}
        keyExtractor={item => `${item.isManual ? 'manual' : 'reg'}-${item.id}`}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />}
        ListHeaderComponent={
          <>
            {/* Balance Card */}
            {user && <BalanceCard summary={summary} userName={user.full_name} />}

            {/* Quick Actions Row */}
            <View style={styles.quickActionsContainer}>
              <TouchableOpacity
                style={[styles.quickActionButton, { backgroundColor: '#EFF6FF' }]}
                onPress={() => navigation.navigate('AddTransaction', {})}
                activeOpacity={0.8}
              >
                <View style={[styles.qaIconCircle, { backgroundColor: '#DBEAFE' }]}>
                  <Ionicons name="add-circle" size={20} color="#2563EB" />
                </View>
                <Text style={styles.qaLabel}>Add Entry</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.quickActionButton, { backgroundColor: '#F0FDF4' }]}
                onPress={() => setAddContactModalVisible(true)}
                activeOpacity={0.8}
              >
                <View style={[styles.qaIconCircle, { backgroundColor: '#DCFCE7' }]}>
                  <Ionicons name="person-outline" size={18} color="#16A34A" />
                </View>
                <Text style={styles.qaLabel}>Manual Person</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.quickActionButton, { backgroundColor: '#FAF5FF' }]}
                onPress={() => navigation.navigate('Analytics')}
                activeOpacity={0.8}
              >
                <View style={[styles.qaIconCircle, { backgroundColor: '#F3E8FF' }]}>
                  <Ionicons name="pie-chart-outline" size={18} color="#9333EA" />
                </View>
                <Text style={styles.qaLabel}>Analytics</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.quickActionButton, { backgroundColor: '#FFFBEB' }]}
                onPress={() => navigation.navigate('SearchUser')}
                activeOpacity={0.8}
              >
                <View style={[styles.qaIconCircle, { backgroundColor: '#FEF3C7' }]}>
                  <Ionicons name="people" size={18} color="#D97706" />
                </View>
                <Text style={styles.qaLabel}>Add Friend</Text>
              </TouchableOpacity>
            </View>

            {/* Search Bar */}
            <View style={styles.searchBarContainer}>
              <Ionicons name="search" size={18} color={COLORS.textMuted} style={styles.searchIcon} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search connected people or manual contacts..."
                placeholderTextColor={COLORS.textMuted}
                value={searchQuery}
                onChangeText={setSearchQuery}
                clearButtonMode="while-editing"
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
                </TouchableOpacity>
              )}
            </View>

            {/* Filter Tabs */}
            <FilterBar
              activeFilter={activeFilter}
              onFilterChange={setActiveFilter}
              counts={counts}
            />

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                {activeFilter === 'ALL'
                  ? 'All Contacts & Ledgers'
                  : activeFilter === 'RECEIVE'
                  ? 'People Who Owe You'
                  : activeFilter === 'PAY'
                  ? 'People You Owe'
                  : 'Settled Accounts'}
              </Text>
              <Text style={styles.sectionCount}>{filteredPeople.length} people</Text>
            </View>
          </>
        }
        renderItem={({ item }) => (
          <PersonCard
            person={item}
            onPress={() =>
              navigation.navigate('PersonLedger', {
                contactId: item.id,
                isManual: item.isManual,
                name: item.name,
              })
            }
          />
        )}
        ListEmptyComponent={
          loading ? (
            <View style={styles.emptyContainer}>
              <ActivityIndicator size="large" color={COLORS.primary} />
            </View>
          ) : (
            <View style={styles.emptyContainer}>
              <Ionicons name="folder-open-outline" size={54} color="#CBD5E1" />
              <Text style={styles.emptyTitle}>No Records Found</Text>
              <Text style={styles.emptySubtitle}>
                {searchQuery
                  ? 'No contacts match your search query.'
                  : 'Start by connecting with a friend or adding a manual contact!'}
              </Text>
            </View>
          )
        }
        contentContainerStyle={{ paddingBottom: 100 }}
      />

      <Modal
        visible={addContactModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAddContactModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalBox, SHADOWS.md]}>
            <View style={styles.modalTopBadge}>
              <View style={styles.modalIconWrap}>
                <Ionicons name="person-add" size={24} color="#16A34A" />
              </View>
              <TouchableOpacity
                onPress={() => setAddContactModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalHeaderTitle}>Add Manual Contact</Text>
            <Text style={styles.modalHeaderSub}>
              Track loans and balances for local vendors or offline people without an account.
            </Text>

            <Text style={styles.inputFieldLabel}>Contact Name *</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. Corner Grocery Store"
              placeholderTextColor={COLORS.textMuted}
              value={manualName}
              onChangeText={setManualName}
              autoFocus
            />

            <Text style={styles.inputFieldLabel}>Phone Number (Optional)</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="+92 300 1234567"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="phone-pad"
              value={manualPhone}
              onChangeText={setManualPhone}
            />

            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setAddContactModalVisible(false)}
                activeOpacity={0.7}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalSaveBtn, isAddingContact && { opacity: 0.7 }]}
                onPress={handleAddManualContact}
                disabled={isAddingContact}
                activeOpacity={0.8}
              >
                {isAddingContact ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.modalSaveText}>Save Contact</Text>
                )}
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardBorder,
  },
  navLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  userAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  userAvatarText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
  },
  appName: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  accountSwitcherPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  userHandle: {
    fontSize: 12,
    color: COLORS.primary,
    fontWeight: '600',
  },
  navRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  badgeDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: '#EF4444',
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  badgeDotText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
  },
  quickActionsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginVertical: 6,
    gap: 8,
  },
  quickActionButton: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qaIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  qaLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  searchBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 4,
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    height: 42,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginTop: 10,
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: 0.3,
  },
  sectionCount: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
    paddingHorizontal: 30,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 12,
  },
  emptySubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    width: '100%',
    maxWidth: 390,
  },
  modalTopBadge: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeaderTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  modalHeaderSub: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 4,
    marginBottom: 18,
    lineHeight: 18,
  },
  inputFieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 15,
    color: COLORS.textPrimary,
    marginBottom: 16,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  modalSaveBtn: {
    flex: 1.5,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#16A34A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },
  modalSaveText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
