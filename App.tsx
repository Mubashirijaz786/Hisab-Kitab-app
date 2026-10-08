import 'react-native-gesture-handler';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/context/AuthContext';
import AppNavigator from './src/navigation/AppNavigator';
import { GlobalAlertModal } from './src/components/GlobalAlertModal';

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <AppNavigator />
        <GlobalAlertModal />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

