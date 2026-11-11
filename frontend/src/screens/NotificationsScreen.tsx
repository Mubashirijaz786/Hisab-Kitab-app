import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { notificationService } from '../services/notificationService';
import { transactionService } from '../services/transactionService';
import { AppNotification } from '../types';
import { COLORS, SHADOWS } from '../constants/theme';
import { formatDateTime } from '../utils/helpers';
import { mockStore } from '../services/mockDataStore';

export const NotificationsScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();

  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const loadNotifications = async () => {
    try {
      setLoading(true);
      const data = await notificationService.getNotifications();
      setNotifications(data);

      // Automatically mark all notifications as read upon opening the screen
      if (data.some(n => !n.is_read)) {
        await notificationService.markAllAsRead();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();

    const unsubscribe = mockStore.subscribe(() => {
      loadNotifications();
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const handleMarkAllRead = async () => {
    await notificationService.markAllAsRead();
    loadNotifications();
  };

  const handleAction = async (notif: AppNotification) => {
    await notificationService.markAsRead(notif.id);

    if (notif.type === 'connection_request') {
      navigation.navigate('ConnectionRequests');
    } else if (notif.data?.transaction_id) {
      // Prompt quick action
      Alert.alert(
        'Transaction Action',
        `${notif.body}\n\nWould you like to confirm or dispute this record?`,
        [
          {
            text: 'Confirm',
            onPress: async () => {
              const res = await transactionService.confirmTransaction(notif.data!.transaction_id);
              if (res.success) {
                Alert.alert('Confirmed', 'Transaction confirmed into the ledger.');
                loadNotifications();
              } else {
                Alert.alert('Error', res.error || 'Failed to confirm.');
              }
            },
          },
          {
            text: 'Dispute',
            style: 'destructive',
            onPress: async () => {
              const res = await transactionService.disputeTransaction(
                notif.data!.transaction_id,
                'Disputed via notification action'
              );
              if (res.success) {
                Alert.alert('Dispute Logged', 'Transaction marked as disputed.');
                loadNotifications();
              }
            },
          },
          { text: 'Close', style: 'cancel' },
        ]
      );
    }
  };

  const getNotifIcon = (type: AppNotification['type']) => {
    switch (type) {
      case 'connection_request':
        return { name: 'person-add', color: '#2563EB', bg: '#EFF6FF' };
      case 'connection_accepted':
        return { name: 'checkmark-circle', color: '#10B981', bg: '#DCFCE7' };
      case 'transaction_new':
        return { name: 'time', color: '#D97706', bg: '#FEF3C7' };
      case 'transaction_confirmed':
        return { name: 'shield-checkmark', color: '#10B981', bg: '#DCFCE7' };
      case 'transaction_disputed':
        return { name: 'alert-circle', color: '#DC2626', bg: '#FEE2E2' };
      case 'payment_recorded':
        return { name: 'wallet', color: '#8B5CF6', bg: '#F3E8FF' };
      default:
        return { name: 'notifications', color: COLORS.primary, bg: '#EFF6FF' };
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Navbar */}
      <View style={styles.navBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>Activity & Notifications</Text>
        <TouchableOpacity onPress={handleMarkAllRead}>
          <Text style={styles.readAllText}>Read All</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={item => item.id}
          renderItem={({ item }) => {
            const icon = getNotifIcon(item.type);
            return (
              <TouchableOpacity
                style={[styles.card, SHADOWS.sm, !item.is_read && styles.unreadCard]}
                onPress={() => handleAction(item)}
                activeOpacity={0.7}
              >
                <View style={[styles.iconWrap, { backgroundColor: icon.bg }]}>
                  <Ionicons name={icon.name as any} size={20} color={icon.color} />
                </View>

                <View style={styles.contentCol}>
                  <View style={styles.titleRow}>
                    <Text style={styles.titleText}>{item.title}</Text>
                    {!item.is_read && <View style={styles.unreadDot} />}
                  </View>
                  <Text style={styles.bodyText}>{item.body}</Text>
                  <Text style={styles.timeText}>{formatDateTime(item.created_at)}</Text>
                </View>
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={styles.centerContainer}>
              <Ionicons name="notifications-off-outline" size={54} color="#CBD5E1" />
              <Text style={styles.emptyTitle}>All Caught Up!</Text>
              <Text style={styles.emptySub}>
                You have no new alerts. Transaction requests and friend invites will appear here.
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
  readAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  unreadCard: {
    borderColor: '#BFDBFE',
    backgroundColor: '#F8FAFC',
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  contentCol: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#2563EB',
  },
  bodyText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 3,
    lineHeight: 17,
  },
  timeText: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 6,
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
