import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
  Alert,
  Modal,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../navigation/types';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import { familyService } from '../services/familyService';
import { transactionService } from '../services/transactionService';
import { exportService } from '../services/exportService';
import { mockStore } from '../services/mockDataStore';
import { 
  FamilyAdminDashboardSummary, 
  PersonBalanceSummary,
  OverallBalanceSummary 
} from '../types';
import { COLORS, SHADOWS } from '../constants/theme';

type NavigationProp = StackNavigationProp<RootStackParamList>;

export const HomeScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NavigationProp>();
  const { user, realUser, isViewingAsMember, switchDemoUser, returnToSuperAdmin } = useAuth();

  const isSuperAdmin = user?.role === 'super_admin';
  const canSwitchAccounts = realUser?.role === 'super_admin';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeAdminTab, setActiveAdminTab] = useState<'MEMBERS' | 'CONNECTIONS' | 'TRANSACTIONS'>('MEMBERS');

  // Super Admin Data
  const [adminSummary, setAdminSummary] = useState<FamilyAdminDashboardSummary>({
    totalMembers: 0,
    totalRelationships: 0,
    totalMoneyLent: 0,
    totalMoneyBorrowed: 0,
    totalOutstandingReceivables: 0,
    totalOutstandingPayables: 0,
    netBalance: 0,
    totalRepaymentsRecorded: 0,
    recentTransactions: [],
    members: [],
    relationships: [],
  });

  // Family Member Data
  const [memberBalance, setMemberBalance] = useState<OverallBalanceSummary>({
    totalReceivable: 0,
    totalPayable: 0,
    netBalance: 0,
    pendingReceivable: 0,
    pendingPayable: 0,
    totalSettled: 0,
  });
  const [memberConnections, setMemberConnections] = useState<PersonBalanceSummary[]>([]);

  // Modals for Super Admin
  const [createMemberVisible, setCreateMemberVisible] = useState(false);
  const [createdSuccessInfo, setCreatedSuccessInfo] = useState<{
    name: string;
    username: string;
    password: string;
  } | null>(null);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberUsername, setNewMemberUsername] = useState('');
  const [newMemberPhone, setNewMemberPhone] = useState('');
  const [newMemberPassword, setNewMemberPassword] = useState('password123');
  const [showMemberPassword, setShowMemberPassword] = useState(false);
  const [creatingMember, setCreatingMember] = useState(false);

  const [createRelVisible, setCreateRelVisible] = useState(false);
  const [selectedMember1, setSelectedMember1] = useState('');
  const [selectedMember2, setSelectedMember2] = useState('');

  const [demoSwitcherVisible, setDemoSwitcherVisible] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      if (user.role === 'super_admin' && !isViewingAsMember) {
        const data = await familyService.getSuperAdminDashboardSummary();
        setAdminSummary(data);
      } else {
        const data = await transactionService.getDashboardSummary(user.id, user);
        setMemberBalance(data.overall);
        setMemberConnections(data.people);
      }
    } catch (e) {
      console.error('Failed to load dashboard data', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id, user?.role, isViewingAsMember]);

  const [exportingPdf, setExportingPdf] = useState(false);
  const isExportingPdfRef = useRef(false);
  const isSwitchingViewRef = useRef(false);
  const isReturningToAdminRef = useRef(false);
  const isCreatingMemberRef = useRef(false);
  const isCreatingRelRef = useRef(false);
  const [deletingMember, setDeletingMember] = useState(false);
  const [deletingMemberName, setDeletingMemberName] = useState('');
  const isDeletingRef = useRef(false);

  const handleExportFamilyPDF = async () => {
    if (exportingPdf || isExportingPdfRef.current) return;
    isExportingPdfRef.current = true;
    setExportingPdf(true);
    try {
      await exportService.exportOverallFamilyLedgerPDF();
    } catch {
      Alert.alert('PDF Export', 'Failed to generate Overall Family Ledger PDF. Please try again.');
    } finally {
      setExportingPdf(false);
      isExportingPdfRef.current = false;
    }
  };

  const handleSwitchToMemberView = async (memberId: string) => {
    if (isSwitchingViewRef.current) return;
    isSwitchingViewRef.current = true;
    try {
      setLoading(true);
      await switchDemoUser(memberId);
      const targetUser = await authService.getUserById(memberId);
      if (targetUser) {
        const data = await transactionService.getDashboardSummary(targetUser.id, targetUser);
        setMemberBalance(data.overall);
        setMemberConnections(data.people);
      }
    } catch (err) {
      console.error('Failed to switch view:', err);
    } finally {
      setLoading(false);
      isSwitchingViewRef.current = false;
    }
  };

  const handleReturnToAdmin = async () => {
    if (isReturningToAdminRef.current) return;
    isReturningToAdminRef.current = true;
    try {
      setLoading(true);
      await returnToSuperAdmin();
      const data = await familyService.getSuperAdminDashboardSummary();
      setAdminSummary(data);
    } catch (err) {
      console.error('Failed to return to admin:', err);
    } finally {
      setLoading(false);
      isReturningToAdminRef.current = false;
    }
  };

  useEffect(() => {
    loadData();
    const unsubscribe = mockStore.subscribe(() => {
      loadData();
    });
    return () => {
      unsubscribe();
    };
  }, [loadData]);

  // Dynamically hide the bottom tab bar whenever any modal popup is open to eliminate any gap
  useEffect(() => {
    const isAnyModalOpen =
      createMemberVisible ||
      createRelVisible ||
      demoSwitcherVisible ||
      Boolean(createdSuccessInfo) ||
      deletingMember;

    navigation.getParent()?.setOptions({
      tabBarStyle: isAnyModalOpen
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
  }, [
    createMemberVisible,
    createRelVisible,
    demoSwitcherVisible,
    createdSuccessInfo,
    deletingMember,
    navigation,
  ]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const handleCreateMember = async () => {
    if (creatingMember || isCreatingMemberRef.current) return;

    if (!newMemberName.trim() || !newMemberUsername.trim()) {
      Alert.alert('Required', 'Please enter full name and username.');
      return;
    }
    const cleanPwd = newMemberPassword.trim() || 'password123';
    if (cleanPwd.length < 6) {
      Alert.alert('Weak Password', 'Password must be at least 6 characters.');
      return;
    }

    isCreatingMemberRef.current = true;
    setCreatingMember(true);
    try {
      const res = await familyService.createFamilyMember({
        fullName: newMemberName.trim(),
        username: newMemberUsername.trim(),
        phone: newMemberPhone.trim() || undefined,
        temporaryPassword: cleanPwd,
      });

      if (res.member) {
        setCreateMemberVisible(false);
        const name = res.member.full_name;
        const uname = res.member.username;
        setNewMemberName('');
        setNewMemberUsername('');
        setNewMemberPhone('');
        setNewMemberPassword('password123');
        loadData();
        setCreatedSuccessInfo({
          name,
          username: uname,
          password: cleanPwd,
        });
      } else {
        Alert.alert('Error', res.error || 'Failed to create member');
      }
    } finally {
      setCreatingMember(false);
      isCreatingMemberRef.current = false;
    }
  };

  const handleDeleteMember = (memberId: string, memberName: string) => {
    if (isDeletingRef.current || deletingMember) return;
    Alert.alert(
      'Delete Member',
      `Are you sure you want to permanently delete "${memberName}" from the family office? All their records and links will be removed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (isDeletingRef.current) return;
            isDeletingRef.current = true;
            setDeletingMemberName(memberName);
            setDeletingMember(true);
            try {
              const res = await familyService.deleteFamilyMember(memberId);
              if (res.success) {
                await loadData();
                Alert.alert('Deleted', `${memberName} has been permanently removed.`);
              } else {
                Alert.alert('Error', res.error || 'Failed to delete member.');
              }
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to delete member.');
            } finally {
              setDeletingMember(false);
              setDeletingMemberName('');
              isDeletingRef.current = false;
            }
          },
        },
      ]
    );
  };

  const openConnectMembersModal = () => {
    if (adminSummary.members.length >= 2) {
      const m1 = adminSummary.members[0].id;
      const m2 = adminSummary.members[1].id;
      setSelectedMember1(m1);
      setSelectedMember2(m2);
    } else if (adminSummary.members.length === 1) {
      setSelectedMember1(adminSummary.members[0].id);
      setSelectedMember2('');
    }
    setCreateRelVisible(true);
  };

  const handleCreateRelationship = async () => {
    if (isCreatingRelRef.current) return;
    if (!selectedMember1 || !selectedMember2) {
      Alert.alert('Required', 'Please select two different family members to connect.');
      return;
    }
    if (selectedMember1 === selectedMember2) {
      Alert.alert('Error', 'Please select two different family members.');
      return;
    }
    isCreatingRelRef.current = true;
    try {
      const res = await familyService.createFamilyRelationship(selectedMember1, selectedMember2);
      if (res.relationship) {
        setCreateRelVisible(false);
        setSelectedMember1('');
        setSelectedMember2('');
        loadData();
        Alert.alert('Success', 'Financial relationship created successfully!');
      } else {
        Alert.alert('Error', res.error || 'Failed to create relationship');
      }
    } finally {
      isCreatingRelRef.current = false;
    }
  };

  const handleVoidTransaction = (txId: string) => {
    Alert.prompt(
      'Void Transaction',
      'Enter the reason for voiding this transaction:',
      async (reason) => {
        if (!reason || !reason.trim()) {
          Alert.alert('Required', 'A void reason is required.');
          return;
        }
        const res = await transactionService.voidTransaction(txId, reason.trim());
        if (res.success) {
          loadData();
          Alert.alert('Success', 'Transaction has been voided.');
        } else {
          Alert.alert('Error', res.error || 'Failed to void transaction');
        }
      }
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  // ==========================================
  // 1. SUPER ADMIN DASHBOARD VIEW
  // ==========================================
  if (isSuperAdmin) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <StatusBar barStyle="dark-content" />

        {/* Impersonation Banner (if returning from inspection) */}
        {isViewingAsMember && (
          <View style={styles.impersonationBanner}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
              <Ionicons name="eye-outline" size={18} color="#D97706" style={{ marginRight: 6 }} />
              <Text style={styles.impersonationText} numberOfLines={1}>
                Viewing as <Text style={{ fontWeight: '800' }}>{user?.full_name}</Text> (Read-Only)
              </Text>
            </View>
            <TouchableOpacity style={styles.returnAdminBtn} onPress={returnToSuperAdmin}>
              <Text style={styles.returnAdminText}>Exit to Admin</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Super Admin Top Header */}
        <View style={styles.header}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <View style={styles.titleRow}>
              <Text style={styles.headerTitle} numberOfLines={1}>Family Ledger</Text>
              <View style={styles.adminBadge}>
                <Ionicons name="shield-checkmark" size={11} color="#FFFFFF" style={{ marginRight: 3 }} />
                <Text style={styles.adminBadgeText}>Admin</Text>
              </View>
            </View>
            <Text style={styles.headerSub} numberOfLines={1}>
              Console • {user?.full_name} (@{user?.username})
            </Text>
          </View>

          <View style={styles.headerActionsGroup}>
            <TouchableOpacity
              style={styles.pdfDownloadHeaderBtn}
              onPress={handleExportFamilyPDF}
              disabled={exportingPdf}
              activeOpacity={0.7}
            >
              {exportingPdf ? (
                <ActivityIndicator size="small" color="#15803D" style={{ marginHorizontal: 6 }} />
              ) : (
                <>
                  <Ionicons name="document-text-outline" size={15} color="#15803D" style={{ marginRight: 3 }} />
                  <Text style={styles.pdfDownloadHeaderBtnText}>PDF</Text>
                </>
              )}
            </TouchableOpacity>

            {canSwitchAccounts && (
              <TouchableOpacity
                style={styles.switcherBtn}
                onPress={() => setDemoSwitcherVisible(true)}
                activeOpacity={0.7}
              >
                <Ionicons name="swap-horizontal" size={15} color={COLORS.primary} style={{ marginRight: 3 }} />
                <Text style={styles.switcherBtnText}>Switch</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <ScrollView
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Super Admin Personal Financial Position Card: Tap to view all personal transactions */}
          <TouchableOpacity
            style={[styles.heroCard, SHADOWS.sm]}
            onPress={() =>
              navigation.navigate('PersonLedger', {
                contactId: user?.id,
                contactName: `${user?.full_name} (My Personal Ledger)`,
                isManual: false,
              })
            }
            activeOpacity={0.85}
          >
            <View style={styles.heroTopRow}>
              <View style={styles.heroBadge}>
                <View style={styles.pulseDot} />
                <Text style={styles.heroBadgeText}>MY PERSONAL FINANCIAL POSITION</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={[styles.heroCurrency, { color: COLORS.primary, fontWeight: '700', fontSize: 11 }]}>
                  View All Transactions
                </Text>
                <Ionicons name="chevron-forward" size={13} color={COLORS.primary} style={{ marginLeft: 2 }} />
              </View>
            </View>

            <Text style={styles.heroBalanceLabel}>My Net Financial Balance</Text>
            <Text
              style={[
                styles.heroBalanceValue,
                { color: adminSummary.netBalance >= 0 ? '#15803D' : '#DC2626' },
              ]}
            >
              {adminSummary.netBalance >= 0 ? '+' : '-'}Rs.{' '}
              {Math.abs(adminSummary.netBalance).toLocaleString()}
            </Text>

            <View style={styles.heroDivider} />

            {/* 2-Box Personal Metrics Grid: Total Receive & Total to Pay */}
            <View style={styles.heroMetricsRow}>
              <View style={[styles.heroMetricCard, { backgroundColor: '#F0FDF4', borderColor: '#DCFCE7' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 3 }}>
                  <Ionicons name="arrow-down-circle" size={14} color="#166534" style={{ marginRight: 4 }} />
                  <Text style={[styles.heroMetricLabel, { color: '#166534' }]}>Total to Receive</Text>
                </View>
                <Text style={[styles.heroMetricValue, { color: '#15803D', fontSize: 16 }]}>
                  Rs. {adminSummary.totalOutstandingReceivables.toLocaleString()}
                </Text>
              </View>
              <View style={[styles.heroMetricCard, { backgroundColor: '#FEF2F2', borderColor: '#FEE2E2' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 3 }}>
                  <Ionicons name="arrow-up-circle" size={14} color="#991B1B" style={{ marginRight: 4 }} />
                  <Text style={[styles.heroMetricLabel, { color: '#991B1B' }]}>Total to Pay</Text>
                </View>
                <Text style={[styles.heroMetricValue, { color: '#DC2626', fontSize: 16 }]}>
                  Rs. {adminSummary.totalOutstandingPayables.toLocaleString()}
                </Text>
              </View>
            </View>
          </TouchableOpacity>

          {/* Two Primary Super Admin Action Buttons */}
          <View style={styles.quickActionsGrid}>
            <TouchableOpacity
              style={[styles.quickActionCard, SHADOWS.sm]}
              onPress={() => navigation.navigate('AddLoan', {})}
              activeOpacity={0.7}
            >
              <View style={[styles.quickActionIconWrap, { backgroundColor: '#EFF6FF' }]}>
                <Ionicons name="arrow-up-circle" size={24} color={COLORS.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.quickActionTitle}>Give Loan</Text>
                <Text style={styles.quickActionSub}>Lend money to member</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.quickActionCard, SHADOWS.sm]}
              onPress={() => navigation.navigate('RecordRepayment', {})}
              activeOpacity={0.7}
            >
              <View style={[styles.quickActionIconWrap, { backgroundColor: '#ECFDF5' }]}>
                <Ionicons name="checkmark-circle" size={24} color="#059669" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.quickActionTitle}>Take Return</Text>
                <Text style={styles.quickActionSub}>Record return of money</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Quick Management Pills (Add Member & Connect 2) */}
          <View style={styles.managementBarRow}>
            <TouchableOpacity
              style={[styles.mgmtPillBtn, styles.mgmtPillBtnAdd, SHADOWS.sm]}
              onPress={() => setCreateMemberVisible(true)}
              activeOpacity={0.75}
            >
              <View style={styles.mgmtPillIconBoxGreen}>
                <Ionicons name="person-add" size={13} color="#15803D" />
              </View>
              <Text style={styles.mgmtPillTextGreen}>+ Add Member</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.mgmtPillBtn, styles.mgmtPillBtnConnect, SHADOWS.sm]}
              onPress={openConnectMembersModal}
              activeOpacity={0.75}
            >
              <View style={styles.mgmtPillIconBoxPurple}>
                <Ionicons name="git-network-outline" size={13} color="#6D28D9" />
              </View>
              <Text style={styles.mgmtPillTextPurple}>Connect 2 Members</Text>
            </TouchableOpacity>
          </View>

          {/* Section Segmented Selector */}
          <View style={styles.segmentedWrap}>
            <TouchableOpacity
              style={[styles.segmentTab, activeAdminTab === 'MEMBERS' && styles.segmentTabActive]}
              onPress={() => setActiveAdminTab('MEMBERS')}
            >
              <Text style={[styles.segmentText, activeAdminTab === 'MEMBERS' && styles.segmentTextActive]}>
                Family Members ({adminSummary.members.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segmentTab, activeAdminTab === 'CONNECTIONS' && styles.segmentTabActive]}
              onPress={() => setActiveAdminTab('CONNECTIONS')}
            >
              <Text style={[styles.segmentText, activeAdminTab === 'CONNECTIONS' && styles.segmentTextActive]}>
                Links ({adminSummary.relationships.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segmentTab, activeAdminTab === 'TRANSACTIONS' && styles.segmentTabActive]}
              onPress={() => setActiveAdminTab('TRANSACTIONS')}
            >
              <Text style={[styles.segmentText, activeAdminTab === 'TRANSACTIONS' && styles.segmentTextActive]}>
                History ({adminSummary.recentTransactions.length})
              </Text>
            </TouchableOpacity>
          </View>

          {/* TAB 1: FAMILY MEMBERS LIST */}
          {activeAdminTab === 'MEMBERS' && (
            <View style={styles.tabContent}>
              {adminSummary.members.length === 0 ? (
                <View style={styles.emptyState}>
                  <Ionicons name="people-outline" size={44} color={COLORS.textMuted} />
                  <Text style={styles.emptyText}>No family members added yet.</Text>
                  <Text style={styles.emptySubText}>Add your first family member with login credentials to begin.</Text>
                  <TouchableOpacity style={styles.createFirstBtn} onPress={() => setCreateMemberVisible(true)}>
                    <Text style={styles.createFirstBtnText}>+ Add First Family Member</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                adminSummary.members.map(member => {
                  const isSelf = member.id === user?.id;
                  return (
                    <View key={member.id} style={[styles.modernMemberCard, SHADOWS.sm]}>
                      <View style={styles.memberTopRow}>
                        <View style={styles.memberAvatarCircleBig}>
                          <Text style={styles.memberInitialBig}>{member.name.charAt(0).toUpperCase()}</Text>
                        </View>
                        <View style={{ flex: 1, marginLeft: 12 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <Text style={styles.memberName}>{member.name}</Text>
                            {member.role === 'super_admin' ? (
                              <View style={styles.adminMiniTag}>
                                <Text style={styles.adminMiniTagText}>Super Admin</Text>
                              </View>
                            ) : (
                              <View style={styles.activeTag}>
                                <Text style={styles.activeTagText}>Member</Text>
                              </View>
                            )}
                          </View>
                          <Text style={styles.memberUsername}>
                            @{member.username} • {member.connectionCount} Links
                          </Text>
                        </View>
                      </View>

                      {/* Financial Pill Bar */}
                      <View style={styles.memberFinPillBar}>
                        <View style={styles.finPill}>
                          <Text style={styles.finPillLabel}>Given</Text>
                          <Text style={[styles.finPillVal, { color: '#059669' }]}>
                            Rs. {member.totalLent.toLocaleString()}
                          </Text>
                        </View>
                        <View style={styles.finPill}>
                          <Text style={styles.finPillLabel}>Borrowed</Text>
                          <Text style={[styles.finPillVal, { color: '#EA580C' }]}>
                            Rs. {member.totalBorrowed.toLocaleString()}
                          </Text>
                        </View>
                        <View style={styles.finPill}>
                          <Text style={styles.finPillLabel}>Net</Text>
                          <Text
                            style={[
                              styles.finPillVal,
                              { color: member.netBalance >= 0 ? '#059669' : '#DC2626' },
                            ]}
                          >
                            {member.netBalance >= 0 ? '+' : ''}Rs. {member.netBalance.toLocaleString()}
                          </Text>
                        </View>
                      </View>

                      {/* Action Button Bar */}
                      {isSelf ? (
                        <View style={styles.memberCardActions}>
                          <TouchableOpacity
                            style={[styles.viewLedgerBtn, { flex: 1, justifyContent: 'center' }]}
                            onPress={() =>
                              navigation.navigate('PersonLedger', {
                                contactId: user?.id,
                                contactName: `${user?.full_name} (My Ledger)`,
                                isManual: false,
                              })
                            }
                          >
                            <Ionicons name="receipt-outline" size={14} color={COLORS.primary} style={{ marginRight: 6 }} />
                            <Text style={styles.viewLedgerBtnText}>View My Complete Transactions</Text>
                            <Ionicons name="chevron-forward" size={14} color={COLORS.primary} style={{ marginLeft: 4 }} />
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <View style={styles.memberCardActions}>
                          <TouchableOpacity
                            style={styles.switchViewBtn}
                            onPress={() => handleSwitchToMemberView(member.id)}
                          >
                            <Ionicons name="eye-outline" size={14} color="#0284C7" style={{ marginRight: 4 }} />
                            <Text style={styles.switchViewBtnText}>Switch View</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={styles.viewLedgerBtn}
                            onPress={() =>
                              navigation.navigate('PersonLedger', {
                                contactId: member.id,
                                contactName: member.name,
                                isManual: false,
                              })
                            }
                          >
                            <Text style={styles.viewLedgerBtnText}>View Ledger</Text>
                            <Ionicons name="chevron-forward" size={14} color={COLORS.primary} style={{ marginLeft: 2 }} />
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={styles.deleteMemberBtn}
                            onPress={() => handleDeleteMember(member.id, member.name)}
                          >
                            <Ionicons name="trash-outline" size={13} color="#DC2626" style={{ marginRight: 2 }} />
                            <Text style={styles.deleteMemberBtnText}>Delete</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  );
                })
              )}
            </View>
          )}

          {/* TAB 2: FINANCIAL CONNECTIONS */}
          {activeAdminTab === 'CONNECTIONS' && (
            <View style={styles.tabContent}>
              {adminSummary.relationships.length === 0 ? (
                <View style={styles.emptyState}>
                  <Ionicons name="git-network-outline" size={44} color={COLORS.textMuted} />
                  <Text style={styles.emptyText}>No financial links established yet.</Text>
                  <Text style={styles.emptySubText}>Connect two family members to enable loans and returns between them.</Text>
                  <TouchableOpacity style={styles.createFirstBtn} onPress={openConnectMembersModal}>
                    <Text style={styles.createFirstBtnText}>+ Connect Two Members</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                adminSummary.relationships.map(rel => {
                  const mA = adminSummary.members.find(m => m.id === rel.member_a_id);
                  const mB = adminSummary.members.find(m => m.id === rel.member_b_id);
                  const nameA = mA?.name || 'Member A';
                  const nameB = mB?.name || 'Member B';

                  return (
                    <TouchableOpacity
                      key={rel.id}
                      style={[styles.connectionCard, SHADOWS.sm]}
                      onPress={() =>
                        navigation.navigate('PersonLedger', {
                          contactId: rel.member_b_id,
                          contactName: `${nameA} ↔ ${nameB}`,
                          memberAId: rel.member_a_id,
                          memberBId: rel.member_b_id,
                          relationshipId: rel.id,
                          isManual: false,
                        })
                      }
                      activeOpacity={0.7}
                    >
                      <View style={styles.connHeader}>
                        <View style={styles.connPairRow}>
                          <View style={styles.memberAvatarCircle}>
                            <Text style={styles.memberInitial}>{nameA.charAt(0)}</Text>
                          </View>
                          <Ionicons name="swap-horizontal" size={16} color={COLORS.primary} style={{ marginHorizontal: 8 }} />
                          <View style={styles.memberAvatarCircle}>
                            <Text style={styles.memberInitial}>{nameB.charAt(0)}</Text>
                          </View>
                          <View style={{ marginLeft: 12 }}>
                            <Text style={styles.connPairNames}>{nameA} ↔ {nameB}</Text>
                            <Text style={styles.connStatus}>Shared Mutual Ledger • Tap to inspect</Text>
                          </View>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </View>
          )}

          {/* TAB 3: RECENT TRANSACTIONS */}
          {activeAdminTab === 'TRANSACTIONS' && (
            <View style={styles.tabContent}>
              {adminSummary.recentTransactions.length === 0 ? (
                <View style={styles.emptyState}>
                  <Ionicons name="receipt-outline" size={44} color={COLORS.textMuted} />
                  <Text style={styles.emptyText}>No transactions recorded yet.</Text>
                  <Text style={styles.emptySubText}>Record a loan or return to start the family history.</Text>
                  <TouchableOpacity
                    style={styles.createFirstBtn}
                    onPress={() => navigation.navigate('AddLoan', {})}
                  >
                    <Text style={styles.createFirstBtnText}>+ Record First Loan</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                adminSummary.recentTransactions.map(tx => {
                  const isRepay = tx.transaction_type === 'REPAYMENT' || tx.type === 'SETTLEMENT';
                  const lender = adminSummary.members.find(m => m.id === (tx.lender_id || tx.payer_id));
                  const borrower = adminSummary.members.find(m => m.id === (tx.borrower_id || tx.receiver_id));

                  return (
                    <View key={tx.id} style={[styles.txCard, SHADOWS.sm]}>
                      <View style={[styles.txIconBox, { backgroundColor: isRepay ? '#ECFDF5' : '#EFF6FF' }]}>
                        <Ionicons
                          name={isRepay ? 'checkmark-circle' : 'cash'}
                          size={22}
                          color={isRepay ? '#059669' : COLORS.primary}
                        />
                      </View>
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <Text style={styles.txTypeTitle}>
                          {isRepay ? 'Return' : 'Loan'}: {lender?.name || 'Lender'} → {borrower?.name || 'Borrower'}
                        </Text>
                        <Text style={styles.txNotes}>
                          {tx.notes || 'Family transaction'} • {new Date(tx.date).toLocaleDateString()}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', justifyContent: 'center' }}>
                        <Text style={[styles.txAmount, { color: isRepay ? '#059669' : COLORS.textPrimary }]}>
                          Rs. {Number(tx.amount).toLocaleString()}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          )}
        </ScrollView>

        {/* MODAL: CREATE MEMBER (With Required Password Field!) */}
        <Modal visible={createMemberVisible} transparent animationType="slide" statusBarTranslucent>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.modalOverlay}
          >
            <TouchableOpacity
              style={styles.modalBackdropTouch}
              activeOpacity={1}
              onPress={() => setCreateMemberVisible(false)}
            />
            <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom + 20, 24) }]}>
              <View style={styles.sheetHandle} />
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>Add Family Member</Text>
                  <Text style={styles.modalSubTitle}>Set up profile & mobile login password</Text>
                </View>
                <TouchableOpacity onPress={() => setCreateMemberVisible(false)} style={styles.closeModalCircle}>
                  <Ionicons name="close" size={20} color={COLORS.textPrimary} />
                </TouchableOpacity>
              </View>

              <ScrollView
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 160 }}
              >
                <Text style={styles.modalLabel}>Full Name</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="e.g. Fatima Ali"
                  placeholderTextColor={COLORS.textMuted}
                  value={newMemberName}
                  onChangeText={setNewMemberName}
                />

                <Text style={styles.modalLabel}>Username (for mobile login)</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="e.g. fatima"
                  placeholderTextColor={COLORS.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={newMemberUsername}
                  onChangeText={setNewMemberUsername}
                />

                <Text style={styles.modalLabel}>Login Password (for this member)</Text>
                <View style={styles.passwordInputWrap}>
                  <TextInput
                    style={[styles.modalInput, { flex: 1, borderWidth: 0, marginBottom: 0 }]}
                    placeholder="e.g. password123"
                    placeholderTextColor={COLORS.textMuted}
                    secureTextEntry={!showMemberPassword}
                    value={newMemberPassword}
                    onChangeText={setNewMemberPassword}
                  />
                  <TouchableOpacity
                    onPress={() => setShowMemberPassword(!showMemberPassword)}
                    style={{ padding: 10 }}
                  >
                    <Ionicons
                      name={showMemberPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={COLORS.textSecondary}
                    />
                  </TouchableOpacity>
                </View>
                <Text style={styles.fieldHelpText}>
                  💡 The member will use this username and password to log in on their mobile device.
                </Text>

                <Text style={styles.modalLabel}>Phone Number (Optional)</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="+92 300 0000000"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="phone-pad"
                  value={newMemberPhone}
                  onChangeText={setNewMemberPhone}
                />

                <TouchableOpacity
                  style={styles.modalSubmitBtn}
                  onPress={handleCreateMember}
                  disabled={creatingMember}
                  activeOpacity={0.8}
                >
                  {creatingMember ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalSubmitBtnText}>Create Member Account</Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* MODAL: SUCCESSFUL MEMBER CREATION (BEAUTIFUL GREEN SUCCESS DESIGN) */}
        <Modal visible={Boolean(createdSuccessInfo)} transparent animationType="fade" statusBarTranslucent>
          <View style={styles.successBackdrop}>
            <View style={[styles.successCard, SHADOWS.lg]}>
              <View style={styles.successIconBadge}>
                <Ionicons name="checkmark-circle" size={52} color="#10B981" />
              </View>

              <Text style={styles.successTitle}>Member Added Successfully! 🎉</Text>
              <Text style={styles.successSub}>
                Mobile login credentials for <Text style={{ fontWeight: '800', color: '#0F172A' }}>{createdSuccessInfo?.name}</Text> have been created.
              </Text>

              {/* Clean Credentials Box */}
              <View style={styles.credentialCard}>
                <View style={styles.credentialRow}>
                  <Text style={styles.credentialLabel}>USERNAME</Text>
                  <Text style={styles.credentialValue}>@{createdSuccessInfo?.username}</Text>
                </View>
                <View style={styles.credentialDivider} />
                <View style={styles.credentialRow}>
                  <Text style={styles.credentialLabel}>PASSWORD</Text>
                  <Text style={[styles.credentialValue, { color: '#059669', fontWeight: '900' }]}>
                    {createdSuccessInfo?.password}
                  </Text>
                </View>
              </View>

              {/* Informative Tip */}
              <View style={styles.successTipBox}>
                <Ionicons name="phone-portrait-outline" size={16} color="#0284C7" style={{ marginRight: 6 }} />
                <Text style={styles.successTipText}>
                  They can now download this app on their mobile phone and log in directly using these details.
                </Text>
              </View>

              {/* Primary Action Button */}
              <TouchableOpacity
                style={styles.successDoneBtn}
                onPress={() => setCreatedSuccessInfo(null)}
                activeOpacity={0.8}
              >
                <Text style={styles.successDoneBtnText}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* MODAL: CONNECT 2 MEMBERS */}
        <Modal visible={createRelVisible} transparent animationType="slide" statusBarTranslucent>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.modalOverlay}
          >
            <TouchableOpacity
              style={styles.modalBackdropTouch}
              activeOpacity={1}
              onPress={() => setCreateRelVisible(false)}
            />
            <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom + 20, 24) }]}>
              <View style={styles.sheetHandle} />
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>Connect Two Members</Text>
                  <Text style={styles.modalSubTitle}>Establish mutual loans & returns link</Text>
                </View>
                <TouchableOpacity onPress={() => setCreateRelVisible(false)} style={styles.closeModalCircle}>
                  <Ionicons name="close" size={20} color={COLORS.textPrimary} />
                </TouchableOpacity>
              </View>

              <ScrollView
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 160 }}
              >
                {adminSummary.members.length < 2 ? (
                  <View style={styles.emptyConnectionBox}>
                    <View style={styles.emptyConnectionIconCircle}>
                      <Ionicons name="people" size={32} color={COLORS.primary} />
                    </View>
                    <Text style={styles.emptyConnectionTitle}>At Least 2 Members Needed</Text>
                    <Text style={styles.emptyConnectionSub}>
                      You currently have {adminSummary.members.length === 1 ? '1 member' : '0 members'}. To connect members for mutual loans & returns, please add at least one more member.
                    </Text>
                    <TouchableOpacity
                      style={styles.emptyConnectionActionBtn}
                      onPress={() => {
                        setCreateRelVisible(false);
                        setTimeout(() => setCreateMemberVisible(true), 250);
                      }}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="person-add" size={16} color="#FFFFFF" style={{ marginRight: 8 }} />
                      <Text style={styles.emptyConnectionActionBtnText}>+ Add Family Member Now</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <>
                    <Text style={styles.modalLabel}>First Member</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pickerRow}>
                      {adminSummary.members.map(m => (
                        <TouchableOpacity
                          key={m.id}
                          style={[styles.memberPickerPill, selectedMember1 === m.id && styles.memberPickerPillActive]}
                          onPress={() => {
                            setSelectedMember1(m.id);
                            if (selectedMember2 === m.id) {
                              const nextOther = adminSummary.members.find(om => om.id !== m.id);
                              setSelectedMember2(nextOther ? nextOther.id : '');
                            }
                          }}
                        >
                          <Text style={[styles.pickerPillText, selectedMember1 === m.id && styles.pickerPillTextActive]}>
                            {m.name}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>

                    <Text style={styles.modalLabel}>Second Member</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pickerRow}>
                      {adminSummary.members
                        .filter(m => m.id !== selectedMember1)
                        .map(m => (
                          <TouchableOpacity
                            key={m.id}
                            style={[styles.memberPickerPill, selectedMember2 === m.id && styles.memberPickerPillActive]}
                            onPress={() => setSelectedMember2(m.id)}
                          >
                            <Text style={[styles.pickerPillText, selectedMember2 === m.id && styles.pickerPillTextActive]}>
                              {m.name}
                            </Text>
                          </TouchableOpacity>
                        ))}
                    </ScrollView>

                    <TouchableOpacity
                      style={[
                        styles.modalSubmitBtn,
                        (!selectedMember1 || !selectedMember2 || selectedMember1 === selectedMember2) && { opacity: 0.6 }
                      ]}
                      onPress={handleCreateRelationship}
                      disabled={!selectedMember1 || !selectedMember2 || selectedMember1 === selectedMember2}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.modalSubmitBtnText}>Establish Connection</Text>
                    </TouchableOpacity>
                  </>
                )}
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* MODAL: SWITCH ACCOUNT VIEW (Super Admin Only) */}
        <Modal visible={demoSwitcherVisible} transparent animationType="fade" statusBarTranslucent>
          <View style={styles.modalOverlay}>
            <TouchableOpacity
              style={styles.modalBackdropTouch}
              activeOpacity={1}
              onPress={() => setDemoSwitcherVisible(false)}
            />
            <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom + 20, 24) }]}>
              <View style={styles.sheetHandle} />
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>Switch Account View</Text>
                  <Text style={styles.modalSubTitle}>Super Admin superpower: preview member views</Text>
                </View>
                <TouchableOpacity onPress={() => setDemoSwitcherVisible(false)} style={styles.closeModalCircle}>
                  <Ionicons name="close" size={20} color={COLORS.textPrimary} />
                </TouchableOpacity>
              </View>

              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 16 }}
              >
                {/* Super Admin Option */}
                <TouchableOpacity
                  style={[styles.switcherRow, realUser?.id === user?.id && styles.switcherRowActive]}
                  onPress={async () => {
                    await returnToSuperAdmin();
                    setDemoSwitcherVisible(false);
                  }}
                >
                  <View style={[styles.memberAvatarCircle, { backgroundColor: '#EFF6FF' }]}>
                    <Ionicons name="shield-checkmark" size={18} color={COLORS.primary} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.switcherName}>Ali (Super Admin Console)</Text>
                    <Text style={styles.switcherSub}>Full administrator privileges</Text>
                  </View>
                  {user?.role === 'super_admin' && !isViewingAsMember && (
                    <Ionicons name="checkmark-circle" size={22} color={COLORS.primary} />
                  )}
                </TouchableOpacity>

                {/* Family Members Options */}
                {adminSummary.members
                  .filter(m => m.id !== realUser?.id)
                  .map(m => (
                    <TouchableOpacity
                      key={m.id}
                      style={[styles.switcherRow, user?.id === m.id && styles.switcherRowActive]}
                      onPress={() => {
                        setDemoSwitcherVisible(false);
                        handleSwitchToMemberView(m.id);
                      }}
                    >
                      <View style={styles.memberAvatarCircle}>
                        <Text style={styles.memberInitial}>{m.name.charAt(0)}</Text>
                      </View>
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <Text style={styles.switcherName}>{m.name}</Text>
                        <Text style={styles.switcherSub}>@{m.username} • Read-Only View</Text>
                      </View>
                      {user?.id === m.id && (
                        <Ionicons name="checkmark-circle" size={22} color={COLORS.primary} />
                      )}
                    </TouchableOpacity>
                  ))}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* Full-screen Loading Overlay for Member Deletion */}
        <Modal visible={deletingMember} transparent animationType="fade" statusBarTranslucent>
          <View style={styles.deletingModalBackdrop}>
            <View style={[styles.deletingModalCard, SHADOWS.md]}>
              <ActivityIndicator size="large" color="#DC2626" />
              <Text style={styles.deletingModalTitle}>Removing Member...</Text>
              <Text style={styles.deletingModalSub}>
                Permanently deleting {deletingMemberName || 'member'} and cleaning all associated records.
              </Text>
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  // ==========================================
  // 2. FAMILY MEMBER DASHBOARD (STRICT READ ONLY)
  // ==========================================
  const net = memberBalance.netBalance;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" />

      {/* Impersonation Banner for Super Admin */}
      {isViewingAsMember && (
        <View style={styles.impersonationBanner}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
            <Ionicons name="eye-outline" size={18} color="#D97706" style={{ marginRight: 6 }} />
            <Text style={styles.impersonationText} numberOfLines={1}>
              Previewing as <Text style={{ fontWeight: '800' }}>{user?.full_name}</Text> (Read-Only)
            </Text>
          </View>
          <TouchableOpacity style={styles.returnAdminBtn} onPress={returnToSuperAdmin}>
            <Text style={styles.returnAdminText}>Exit to Admin</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Member Header */}
      <View style={styles.header}>
        <View>
          <View style={styles.titleRow}>
            <Text style={styles.headerTitle}>Welcome, {user?.full_name}</Text>
            <View style={styles.readOnlyBadge}>
              <Text style={styles.readOnlyBadgeText}>Read Only</Text>
            </View>
          </View>
          <Text style={styles.headerSub}>Personal Family Financial Overview</Text>
        </View>

        {/* ONLY Super Admin can see switch button when viewing as member */}
        {canSwitchAccounts && (
          <TouchableOpacity
            style={styles.switcherBtn}
            onPress={() => setDemoSwitcherVisible(true)}
          >
            <Ionicons name="swap-horizontal" size={18} color={COLORS.primary} />
            <Text style={styles.switcherBtnText}>Switch</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Net Status Banner Card */}
        <View
          style={[
            styles.memberNetCard,
            net > 0 ? styles.netPositiveCard : net < 0 ? styles.netNegativeCard : styles.netZeroCard,
            SHADOWS.md,
          ]}
        >
          <Text style={styles.netCardLabel}>MY NET POSITION</Text>
          <Text style={styles.netCardAmount}>
            {net > 0 ? `+ Rs. ${net.toLocaleString()}` : net < 0 ? `- Rs. ${Math.abs(net).toLocaleString()}` : 'Rs. 0 (Settled)'}
          </Text>
          <Text style={styles.netCardDetail}>
            {net > 0
              ? 'Given Money: Family members will return this net amount.'
              : net < 0
              ? 'Taken Money: You have to return this net amount to family.'
              : 'All your accounts are currently balanced.'}
          </Text>
        </View>

        {/* Directional 2-Column Summary Cards */}
        <View style={styles.statsGrid}>
          <View style={[styles.statCard, SHADOWS.sm]}>
            <Text style={styles.statLabel}>Given Money</Text>
            <Text style={[styles.statValue, { color: '#059669' }]}>
              Rs. {memberBalance.totalReceivable.toLocaleString()}
            </Text>
            <Text style={styles.statSub}>Total money given remaining</Text>
          </View>
          <View style={[styles.statCard, SHADOWS.sm]}>
            <Text style={styles.statLabel}>Taken Money</Text>
            <Text style={[styles.statValue, { color: '#DC2626' }]}>
              Rs. {memberBalance.totalPayable.toLocaleString()}
            </Text>
            <Text style={styles.statSub}>Total money taken to return</Text>
          </View>
        </View>

        {/* Connected Family Members Section */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>My Connected Family</Text>
          <Text style={styles.sectionCount}>{memberConnections.length} Links</Text>
        </View>

        {memberConnections.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="people-outline" size={40} color={COLORS.textMuted} />
            <Text style={styles.emptyText}>You are not yet connected to any family members.</Text>
            <Text style={styles.emptySubText}>The Super Admin manages financial connections for the family.</Text>
          </View>
        ) : (
          memberConnections.map(person => {
            const pNet = person.netBalance;
            return (
              <TouchableOpacity
                key={person.id}
                style={[styles.personCard, SHADOWS.sm]}
                onPress={() =>
                  navigation.navigate('PersonLedger', {
                    contactId: person.id,
                    contactName: person.name,
                    isManual: false,
                  })
                }
                activeOpacity={0.7}
              >
                <View style={styles.memberAvatarCircle}>
                  <Text style={styles.memberInitial}>{person.name.charAt(0)}</Text>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.personName}>{person.name}</Text>
                  <Text style={styles.personStatusText}>
                    {pNet > 0
                      ? `Given Money: Rs. ${pNet.toLocaleString()} to receive`
                      : pNet < 0
                      ? `Taken Money: Rs. ${Math.abs(pNet).toLocaleString()} to return`
                      : 'Settled (Rs. 0)'}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text
                    style={[
                      styles.personNetAmt,
                      { color: pNet > 0 ? '#059669' : pNet < 0 ? '#DC2626' : COLORS.textMuted },
                    ]}
                  >
                    {pNet > 0 ? `+Rs. ${pNet.toLocaleString()}` : pNet < 0 ? `-Rs. ${Math.abs(pNet).toLocaleString()}` : 'Rs. 0'}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} style={{ marginTop: 4 }} />
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Switcher Modal (Only for Super Admin when inspecting) */}
      {canSwitchAccounts && (
        <Modal visible={demoSwitcherVisible} transparent animationType="fade" statusBarTranslucent>
          <View style={styles.modalOverlay}>
            <TouchableOpacity
              style={styles.modalBackdropTouch}
              activeOpacity={1}
              onPress={() => setDemoSwitcherVisible(false)}
            />
            <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom + 20, 24) }]}>
              <View style={styles.sheetHandle} />
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>Switch Account View</Text>
                  <Text style={styles.modalSubTitle}>Select an account to view as</Text>
                </View>
                <TouchableOpacity onPress={() => setDemoSwitcherVisible(false)} style={styles.closeModalCircle}>
                  <Ionicons name="close" size={20} color={COLORS.textPrimary} />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.switcherRow}
                onPress={() => {
                  setDemoSwitcherVisible(false);
                  handleReturnToAdmin();
                }}
              >
                <View style={[styles.memberAvatarCircle, { backgroundColor: '#EFF6FF' }]}>
                  <Ionicons name="shield-checkmark" size={18} color={COLORS.primary} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.switcherName}>Ali (Super Admin Console)</Text>
                  <Text style={styles.switcherSub}>Full administrator privileges</Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  headerSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    fontWeight: '500',
  },
  adminBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  adminBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  readOnlyBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  readOnlyBadgeText: {
    color: '#D97706',
    fontSize: 10,
    fontWeight: '800',
  },
  headerActionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  pdfDownloadHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  pdfDownloadHeaderBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#15803D',
  },
  switcherBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  switcherBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
  },
  impersonationBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
  },
  impersonationText: {
    fontSize: 12,
    color: '#92400E',
    fontWeight: '600',
  },
  returnAdminBtn: {
    backgroundColor: '#D97706',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    marginLeft: 8,
  },
  returnAdminText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  /* Modern Light Theme Hero Card */
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 6,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2563EB',
  },
  heroBadgeText: {
    color: '#1D4ED8',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  heroCurrency: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '700',
  },
  heroBalanceLabel: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
    marginTop: 14,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  heroBalanceValue: {
    color: '#0F172A',
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -0.8,
    marginTop: 4,
    marginBottom: 2,
  },
  heroDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 14,
  },
  heroMetricsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  heroMetricCard: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  heroMetricLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  heroMetricValue: {
    fontSize: 14,
    fontWeight: '800',
    marginTop: 2,
  },
  /* Compact Quick Action Grid (2x2) */
  quickActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 14,
  },
  quickActionCard: {
    flexBasis: '48%',
    flexGrow: 1,
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 1,
  },
  quickActionIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  quickActionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  quickActionSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  managementBarRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  mgmtPillBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  mgmtPillBtnAdd: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  mgmtPillBtnConnect: {
    backgroundColor: '#F5F3FF',
    borderColor: '#DDD6FE',
  },
  mgmtPillIconBoxGreen: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  mgmtPillIconBoxPurple: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  mgmtPillTextGreen: {
    fontSize: 13,
    fontWeight: '800',
    color: '#15803D',
  },
  mgmtPillTextPurple: {
    fontSize: 13,
    fontWeight: '800',
    color: '#6D28D9',
  },
  /* Segmented Wrap */
  segmentedWrap: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 4,
    marginTop: 18,
    marginBottom: 12,
  },
  segmentTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 10,
  },
  segmentTabActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 2,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  segmentTextActive: {
    color: '#0F172A',
    fontWeight: '800',
  },
  tabContent: {
    gap: 10,
  },
  /* Modern Member Card */
  modernMemberCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 1,
  },
  memberTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  memberAvatarCircleBig: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  memberInitialBig: {
    fontSize: 18,
    fontWeight: '900',
    color: COLORS.primary,
  },
  memberName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  memberUsername: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  adminMiniTag: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 6,
  },
  adminMiniTagText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primary,
  },
  activeTag: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 6,
  },
  activeTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
  },
  memberFinPillBar: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    marginTop: 12,
    justifyContent: 'space-between',
  },
  finPill: {
    flex: 1,
    alignItems: 'center',
  },
  finPillLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
    textTransform: 'uppercase',
  },
  finPillVal: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  memberCardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 12,
    gap: 8,
  },
  switchViewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0F9FF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  switchViewBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0284C7',
  },
  viewLedgerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  viewLedgerBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
  },
  deleteMemberBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  deleteMemberBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#DC2626',
  },
  /* Connection Card */
  connectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    marginBottom: 8,
  },
  connHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  connPairRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  memberAvatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  memberInitial: {
    fontSize: 14,
    fontWeight: '800',
    color: '#475569',
  },
  connPairNames: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  connStatus: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  /* Transaction Cards */
  txCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    marginBottom: 8,
  },
  txIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  txTypeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  txNotes: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  txAmount: {
    fontSize: 15,
    fontWeight: '900',
  },
  voidMiniBtn: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: '#FEE2E2',
    borderRadius: 6,
    marginTop: 4,
  },
  voidMiniBtnText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#DC2626',
  },
  /* Member View Styles */
  memberNetCard: {
    borderRadius: 22,
    padding: 22,
    marginTop: 16,
    alignItems: 'center',
  },
  netPositiveCard: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  netNegativeCard: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  netZeroCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  netCardLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: '#64748B',
  },
  netCardAmount: {
    fontSize: 32,
    fontWeight: '900',
    color: '#0F172A',
    marginVertical: 6,
  },
  netCardDetail: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  statValue: {
    fontSize: 18,
    fontWeight: '900',
    marginVertical: 4,
  },
  statSub: {
    fontSize: 11,
    color: '#94A3B8',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 22,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  sectionCount: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  personCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    marginBottom: 10,
  },
  personName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  personStatusText: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  personNetAmt: {
    fontSize: 15,
    fontWeight: '900',
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 36,
  },
  emptyText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#475569',
    marginTop: 10,
  },
  emptySubText: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 4,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  createFirstBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
    marginTop: 16,
  },
  createFirstBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  /* Modals */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  modalBackdropTouch: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    paddingHorizontal: 22,
    paddingTop: 16,
    maxHeight: '90%',
    width: '100%',
  },
  emptyConnectionBox: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 8,
    marginBottom: 16,
  },
  emptyConnectionIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyConnectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptyConnectionSub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
  },
  emptyConnectionActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 14,
    width: '100%',
  },
  emptyConnectionActionBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  sheetHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 14,
  },
  closeModalCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyPickerHint: {
    fontSize: 13,
    color: '#D97706',
    marginVertical: 10,
    fontStyle: 'italic',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#0F172A',
  },
  modalSubTitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  modalLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#475569',
    marginTop: 12,
    marginBottom: 6,
  },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
    fontSize: 14,
    color: '#0F172A',
  },
  passwordInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
  },
  fieldHelpText: {
    fontSize: 11,
    color: '#0284C7',
    marginTop: 5,
    fontWeight: '500',
  },
  modalSubmitBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 22,
  },
  modalSubmitBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  pickerRow: {
    flexDirection: 'row',
    marginVertical: 6,
  },
  memberPickerPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  memberPickerPillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  pickerPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  pickerPillTextActive: {
    color: '#FFFFFF',
  },
  switcherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    borderRadius: 12,
  },
  switcherRowActive: {
    backgroundColor: '#EFF6FF',
  },
  switcherName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  switcherSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  /* Dedicated Member Success Modal */
  successBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  successCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
  },
  successIconBadge: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#ECFDF5',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  successTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#0F172A',
    textAlign: 'center',
  },
  successSub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  credentialCard: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 18,
  },
  credentialRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  credentialLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  credentialValue: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  credentialDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 8,
  },
  successTipBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 10,
    marginTop: 12,
    width: '100%',
  },
  successTipText: {
    flex: 1,
    fontSize: 11,
    color: '#0369A1',
    fontWeight: '600',
    lineHeight: 16,
  },
  successDoneBtn: {
    width: '100%',
    backgroundColor: '#10B981',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 20,
  },
  successDoneBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  deletingModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  deletingModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 28,
    paddingHorizontal: 24,
    alignItems: 'center',
    width: '100%',
    maxWidth: 320,
  },
  deletingModalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 16,
  },
  deletingModalSub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
});
