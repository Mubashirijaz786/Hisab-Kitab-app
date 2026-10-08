export type RootStackParamList = {
  // Auth Screens
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;

  // Main Flow
  MainTabs: undefined;
  Home: undefined;
  PersonLedger: { contactId: string; isManual: boolean; name: string };
  AddTransaction: {
    contactId?: string;
    isManual?: boolean;
    contactName?: string;
    defaultDirection?: 'GIVE' | 'RECEIVE';
  };
  SearchUser: undefined;
  ConnectionRequests: undefined;
  Notifications: undefined;
  Analytics: undefined;
};
