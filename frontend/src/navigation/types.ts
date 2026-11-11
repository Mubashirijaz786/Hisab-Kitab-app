export type RootStackParamList = {
  // Auth Screens
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;

  // Main Flow
  MainTabs: undefined;
  Home: undefined;
  PersonLedger: {
    contactId: string;
    isManual?: boolean;
    name?: string;
    contactName?: string;
    memberAId?: string;
    memberBId?: string;
    relationshipId?: string;
  };
  AddTransaction: {
    contactId?: string;
    isManual?: boolean;
    contactName?: string;
    defaultDirection?: 'GIVE' | 'RECEIVE';
    initialType?: 'LOAN' | 'REPAYMENT';
  };
  AddLoan: {
    contactId?: string;
    contactName?: string;
    defaultLenderId?: string;
    defaultBorrowerId?: string;
    initialDirection?: 'GIVE' | 'TAKE';
  };
  RecordRepayment: {
    contactId?: string;
    contactName?: string;
    defaultLenderId?: string;
    defaultBorrowerId?: string;
    parentLoanId?: string;
  };
  SearchUser: undefined;
  ConnectionRequests: undefined;
  Notifications: undefined;
  Analytics: undefined;
};

