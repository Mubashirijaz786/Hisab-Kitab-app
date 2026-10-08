import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Alert,
  Image,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { connectionService } from '../services/connectionService';
import { COLORS, SHADOWS } from '../constants/theme';
import { getInitials } from '../utils/helpers';
import { UserProfile } from '../types';

export const SearchUserScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();

  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [availableUsers, setAvailableUsers] = useState<
    Pick<UserProfile, 'id' | 'full_name' | 'username' | 'avatar_url'>[]
  >([]);
  const [searchResults, setSearchResults] = useState<
    Pick<UserProfile, 'id' | 'full_name' | 'username' | 'avatar_url'>[]
  >([]);
  const [connectedMap, setConnectedMap] = useState<Record<string, boolean>>({});
  const [pendingMap, setPendingMap] = useState<Record<string, boolean>>({});

  const loadData = async (isPullRefresh = false) => {
    try {
      if (!isPullRefresh) setLoading(true);
      const [users, connected, pending] = await Promise.all([
        connectionService.getAvailableUsers(),
        connectionService.getConnectedUserIds(),
        connectionService.getOutgoingPendingUserIds(),
      ]);

      setAvailableUsers(users);

      const connMap: Record<string, boolean> = {};
      connected.forEach(id => {
        connMap[id] = true;
      });
      setConnectedMap(connMap);

      const pendMap: Record<string, boolean> = {};
      pending.forEach(id => {
        pendMap[id] = true;
      });
      setPendingMap(pendMap);
    } catch (e) {
      console.error('Error loading available users:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData(true);
  };

  const handleSearch = async (text: string) => {
    setQuery(text);
    if (!text.trim()) {
      setSearchResults([]);
      return;
    }
    setLoading(true);
    try {
      const data = await connectionService.searchUsers(text);
      setSearchResults(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleSendRequest = async (receiverId: string) => {
    const res = await connectionService.sendConnectionRequest(receiverId);
    if (res.success) {
      setPendingMap(prev => ({ ...prev, [receiverId]: true }));
      Alert.alert('Request Sent', 'Connection request sent successfully.');
    } else {
      Alert.alert('Error', res.error || 'Failed to send request.');
    }
  };

  const displayedUsers = query.trim() ? searchResults : availableUsers;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Navbar */}
      <View style={styles.navBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>Connect with People</Text>
        <TouchableOpacity
          style={styles.requestsBtn}
          onPress={() => navigation.navigate('ConnectionRequests')}
        >
          <Ionicons name="mail-outline" size={20} color={COLORS.primary} />
          <Text style={styles.requestsBtnText}>Requests</Text>
        </TouchableOpacity>
      </View>

      {/* Search Input */}
      <View style={styles.searchBar}>
        <Ionicons name="search" size={20} color={COLORS.textMuted} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search by username or name..."
          placeholderTextColor={COLORS.textMuted}
          value={query}
          onChangeText={handleSearch}
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => handleSearch('')}>
            <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {/* Results / Available Users List */}
      {loading && !refreshing ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={displayedUsers}
          keyExtractor={item => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[COLORS.primary]}
              tintColor={COLORS.primary}
            />
          }
          ListHeaderComponent={
            displayedUsers.length > 0 ? (
              <View style={styles.listHeaderRow}>
                <Text style={styles.listHeaderTitle}>
                  {query.trim()
                    ? `Search Results (${displayedUsers.length})`
                    : `Available Users (${displayedUsers.length})`}
                </Text>
                {!query.trim() && (
                  <Text style={styles.listHeaderSub}>Registered on Hisab Kitab</Text>
                )}
              </View>
            ) : null
          }
          renderItem={({ item }) => {
            const isConnected = !!connectedMap[item.id];
            const isPending = !!pendingMap[item.id];

            return (
              <View style={[styles.userCard, SHADOWS.sm]}>
                {item.avatar_url ? (
                  <Image source={{ uri: item.avatar_url }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarText}>{getInitials(item.full_name)}</Text>
                  </View>
                )}

                <View style={styles.userMeta}>
                  <Text style={styles.userName}>{item.full_name}</Text>
                  <Text style={styles.userHandle}>@{item.username}</Text>
                </View>

                <TouchableOpacity
                  style={[
                    styles.connectBtn,
                    isConnected && styles.connectBtnConnected,
                    isPending && styles.connectBtnPending,
                  ]}
                  onPress={() => !isConnected && !isPending && handleSendRequest(item.id)}
                  disabled={isConnected || isPending}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={
                      isConnected
                        ? 'checkmark-circle'
                        : isPending
                        ? 'time-outline'
                        : 'person-add'
                    }
                    size={15}
                    color={
                      isConnected
                        ? '#15803D'
                        : isPending
                        ? '#B45309'
                        : '#FFFFFF'
                    }
                  />
                  <Text
                    style={[
                      styles.connectBtnText,
                      isConnected && styles.connectBtnTextConnected,
                      isPending && styles.connectBtnTextPending,
                    ]}
                  >
                    {isConnected ? 'Friends' : isPending ? 'Pending' : 'Connect'}
                  </Text>
                </TouchableOpacity>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.centerContainer}>
              <Ionicons name="people-outline" size={54} color="#CBD5E1" />
              <Text style={styles.emptyTitle}>
                {query ? 'No matching users found' : 'No other users registered yet'}
              </Text>
              <Text style={styles.emptySub}>
                {query
                  ? 'Check spelling or search by full name.'
                  : 'Invite friends or add them as manual contacts to record transactions.'}
              </Text>
            </View>
          }
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        />
      )}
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
  backBtn: {
    padding: 6,
  },
  navTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  requestsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  requestsBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    marginHorizontal: 16,
    marginTop: 14,
    marginBottom: 8,
    borderRadius: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    height: 46,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  listHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    marginTop: 6,
    paddingHorizontal: 2,
  },
  listHeaderTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  listHeaderSub: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  userCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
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
    backgroundColor: '#DBEAFE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.primary,
  },
  userMeta: {
    flex: 1,
  },
  userName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  userHandle: {
    fontSize: 12,
    color: COLORS.primary,
    fontWeight: '600',
    marginTop: 2,
  },
  connectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  connectBtnConnected: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  connectBtnPending: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  connectBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  connectBtnTextConnected: {
    color: '#15803D',
  },
  connectBtnTextPending: {
    color: '#B45309',
  },
  centerContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 10,
  },
  emptySub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
});
