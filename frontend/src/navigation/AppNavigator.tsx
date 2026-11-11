import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';

import { RootStackParamList } from './types';
import { useAuth } from '../context/AuthContext';
import { COLORS } from '../constants/theme';

// Screens
import { HomeScreen } from '../screens/HomeScreen';
import { PersonLedgerScreen } from '../screens/PersonLedgerScreen';
import { UniversalLedgerScreen } from '../screens/UniversalLedgerScreen';
import { AddTransactionScreen } from '../screens/AddTransactionScreen';
import { AddLoanScreen } from '../screens/AddLoanScreen';
import { RecordRepaymentScreen } from '../screens/RecordRepaymentScreen';
import { NotificationsScreen } from '../screens/NotificationsScreen';
import { AnalyticsScreen } from '../screens/AnalyticsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';

// Auth Screens
import { LoginScreen } from '../screens/LoginScreen';
import { ForgotPasswordScreen } from '../screens/ForgotPasswordScreen';

const Stack = createStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator();

// Empty component for middle tab button placeholder
const EmptyComponent = () => null;

const MainTabNavigator = () => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: COLORS.cardBorder,
          height: 60,
          paddingBottom: 8,
          paddingTop: 8,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
      }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeScreen}
        options={{
          tabBarLabel: isSuperAdmin ? 'Office' : 'Dashboard',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home-outline" size={size} color={color} />
          ),
        }}
      />

      <Tab.Screen
        name="LedgerTab"
        component={UniversalLedgerScreen}
        options={{
          tabBarLabel: isSuperAdmin ? 'Family Ledger' : 'My Ledger',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="receipt-outline" size={size} color={color} />
          ),
        }}
      />

      {/* Visually Emphasized Add Button - ONLY for Super Admin */}
      {isSuperAdmin && (
        <Tab.Screen
          name="AddTab"
          component={EmptyComponent}
          options={({ navigation }) => ({
            tabBarLabel: '',
            tabBarIcon: () => (
              <TouchableOpacity
                style={styles.fabButton}
                onPress={() => navigation.navigate('AddLoan', {})}
                activeOpacity={0.85}
              >
                <Ionicons name="add" size={28} color="#FFFFFF" />
              </TouchableOpacity>
            ),
          })}
          listeners={({ navigation }) => ({
            tabPress: e => {
              e.preventDefault();
              navigation.navigate('AddLoan', {});
            },
          })}
        />
      )}

      {isSuperAdmin && (
        <Tab.Screen
          name="ActivityTab"
          component={NotificationsScreen}
          options={{
            tabBarLabel: 'Activity',
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="notifications-outline" size={size} color={color} />
            ),
          }}
        />
      )}

      <Tab.Screen
        name="ProfileTab"
        component={ProfileScreen}
        options={{
          tabBarLabel: 'Profile',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-outline" size={size} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
};

export const AppNavigator = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return null; // Safe container loading
  }

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {!user ? (
          // Auth Stack (No public registration)
          <>
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
          </>
        ) : (
          // Authenticated App Stack
          <>
            <Stack.Screen name="MainTabs" component={MainTabNavigator} />
            <Stack.Screen name="PersonLedger" component={PersonLedgerScreen} />
            <Stack.Screen
              name="AddTransaction"
              component={AddTransactionScreen}
              options={{ presentation: 'modal' }}
            />
            <Stack.Screen
              name="AddLoan"
              component={AddLoanScreen}
              options={{ presentation: 'modal' }}
            />
            <Stack.Screen
              name="RecordRepayment"
              component={RecordRepaymentScreen}
              options={{ presentation: 'modal' }}
            />
            <Stack.Screen name="Notifications" component={NotificationsScreen} />
            <Stack.Screen name="Analytics" component={AnalyticsScreen} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  fabButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
});

export default AppNavigator;
