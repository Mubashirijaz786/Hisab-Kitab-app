import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { connectionService } from '../services/connectionService';
import { ConnectionRequest } from '../types';
import { COLORS, SHADOWS } from '../constants/theme';
import { getInitials } from '../utils/helpers';
import { mockStore } from '../services/mockDataStore';

export const ConnectionRequestsScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();

  const [loading, setLoading] = useState(true);
  const [incoming, setIncoming] = useState<ConnectionRequest[]>([]);

  const loadRequests = async () => {
    try {
      setLoading(true);
      const data = await connectionService.getIncomingRequests();
      setIncoming(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();

    const unsubscribe = mockStore.subscribe(() => {
      loadRequests();
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const [processingMap, setProcessingMap] = useState<Record<string, boolean>>({});

  const handleAccept = async (reqId: string) => {
    if (processingMap[reqId]) return;
    try {
      setProcessingMap(prev => ({ ...prev, [reqId]: true }));
      const res = await connectionService.acceptRequest(reqId);
      if (res.success) {
        Alert.alert('Connected', 'You are now connected! You can maintain synchronized ledgers.');
        loadRequests();
      } else {
        Alert.alert('Error', res.error || 'Failed to accept request');
      }
    } finally {
      setProcessingMap(prev => ({ ...prev, [reqId]: false }));
    }
  };

  const handleReject = async (reqId: string) => {
    if (processingMap[reqId]) return;
    try {
      setProcessingMap(prev => ({ ...prev, [reqId]: true }));
      await connectionService.rejectRequest(reqId);
      loadRequests();
    } finally {
      setProcessingMap(prev => ({ ...prev, [reqId]: false }));
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Navbar */}
      <View style={styles.navBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>Connection Requests</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={incoming}
          keyExtractor={item => item.id}
          renderItem={({ item }) => {
            const isProcessing = !!processingMap[item.id];
            return (
              <View style={[styles.card, SHADOWS.sm]}>
                <View style={styles.avatarWrap}>
                  <Text style={styles.avatarText}>
                    {getInitials(item.sender?.full_name || 'U')}
                  </Text>
                </View>

                <View style={styles.metaCol}>
                  <Text style={styles.nameText}>{item.sender?.full_name}</Text>
                  <Text style={styles.subText}>@{item.sender?.username} sent you a request</Text>
                </View>

                <View style={styles.btnRow}>
                  <TouchableOpacity
                    style={[styles.acceptBtn, isProcessing && { opacity: 0.6 }]}
                    onPress={() => handleAccept(item.id)}
                    disabled={isProcessing}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                    <Text style={styles.acceptBtnText}>Accept</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.rejectBtn, isProcessing && { opacity: 0.6 }]}
                    onPress={() => handleReject(item.id)}
                    disabled={isProcessing}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="close" size={16} color="#DC2626" />
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.centerContainer}>
              <Ionicons name="mail-open-outline" size={54} color="#CBD5E1" />
              <Text style={styles.emptyTitle}>No Pending Requests</Text>
              <Text style={styles.emptySub}>
                When another user invites you to connect, their request will appear here.
              </Text>
            </View>
          }
          contentContainerStyle={{ padding: 16 }}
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
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  avatarWrap: {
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
  metaCol: {
    flex: 1,
  },
  nameText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  subText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  acceptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.receivable,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  acceptBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  rejectBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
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
