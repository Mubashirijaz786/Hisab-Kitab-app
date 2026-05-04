import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import HomeScreen from '../screens/HomeScreen';
import PersonProfileScreen from '../screens/PersonProfileScreen';

export type RootStackParamList = {
  Home: undefined;
  PersonProfile: { userId: string; userName: string };
};

const Stack = createStackNavigator<RootStackParamList>();

const AppNavigator = () => {
  return (
    <NavigationContainer>
      <Stack.Navigator 
        initialRouteName="Home"
        screenOptions={{
          headerStyle: { backgroundColor: '#2196F3' },
          headerTintColor: '#fff',
          headerTitleStyle: { fontWeight: 'bold' },
        }}
      >
        <Stack.Screen 
          name="Home" 
          component={HomeScreen} 
          options={{ title: 'Hisab Kitab' }} 
        />
        <Stack.Screen 
          name="PersonProfile" 
          component={PersonProfileScreen} 
          options={({ route }) => ({ title: route.params.userName })} 
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
};

export default AppNavigator;
