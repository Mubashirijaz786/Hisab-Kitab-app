export type TransactionType = 'TRANSACTION' | 'SETTLEMENT';
export type FamilyTransactionType = 'LOAN' | 'REPAYMENT' | 'VOID_ADJUSTMENT';
export type TransactionStatus = 'pending' | 'confirmed' | 'rejected' | 'disputed' | 'cancelled';
export type ManualContactDirection = 'GIVE' | 'RECEIVE';
export type FamilyRole = 'super_admin' | 'family_member';

export interface FamilyWorkspace {
  id: string;
  name: string;
  admin_id: string;
  currency: string;
  created_at: string;
  updated_at?: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  username: string;
  email: string;
  phone?: string | null;
  avatar_url?: string | null;
  bio?: string | null;
  currency: string;
  status: 'active' | 'inactive' | 'suspended';
  role: FamilyRole;
  workspace_id?: string | null;
  is_active?: boolean;
  created_at: string;
  updated_at?: string;
}

export interface Connection {
  id: string;
  user_a_id: string;
  user_b_id: string;
  friend: UserProfile;
  created_at: string;
}

export interface FamilyRelationship {
  id: string;
  workspace_id: string;
  member_a_id: string;
  member_b_id: string;
  member_a?: UserProfile;
  member_b?: UserProfile;
  status: 'active' | 'archived';
  notes?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface ConnectionRequest {
  id: string;
  sender_id: string;
  receiver_id: string;
  sender?: UserProfile;
  receiver?: UserProfile;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
  created_at: string;
  updated_at: string;
}

export interface ManualContact {
  id: string;
  owner_id: string;
  name: string;
  phone?: string | null;
  notes?: string | null;
  claimed_by_user_id?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
}

export interface Transaction {
  id: string;
  creator_id: string;
  relationship_id?: string | null;
  payer_id?: string | null;
  receiver_id?: string | null;
  lender_id?: string | null;
  borrower_id?: string | null;
  payer?: UserProfile;
  receiver?: UserProfile;
  lender?: UserProfile;
  borrower?: UserProfile;
  manual_contact_id?: string | null;
  manual_contact?: ManualContact;
  manual_contact_direction?: ManualContactDirection | null;
  type: TransactionType;
  transaction_type?: FamilyTransactionType;
  parent_loan_id?: string | null;
  amount: number;
  currency: string;
  status: TransactionStatus;
  date: string;
  due_date?: string | null;
  category_id: string;
  notes?: string | null;
  attachment_url?: string | null;
  idempotency_key?: string | null;
  is_settled?: boolean;
  settled_at?: string | null;
  settled_tx_ids?: string[];
  settled_period_start?: string;
  settled_period_end?: string;
  is_edited?: boolean;
  is_voided?: boolean;
  void_reason?: string | null;
  voided_at?: string | null;
  voided_by_id?: string | null;
  created_at: string;
  updated_at?: string;
  running_balance?: number; // Computed for ledger history view
  repaid_amount?: number;
  remaining_amount?: number;
  loan_status?: 'PAID' | 'PARTIAL' | 'UNPAID';
}

export interface TransactionEvent {
  id: string;
  transaction_id: string;
  actor_id: string;
  actor?: UserProfile;
  action: 'created' | 'confirmed' | 'rejected' | 'disputed' | 'cancelled' | 'settled' | 'edited' | 'voided';
  previous_status?: string | null;
  new_status: string;
  notes?: string | null;
  created_at: string;
}

export interface FamilyAuditLog {
  id: string;
  workspace_id?: string;
  actor_id: string;
  actor?: UserProfile;
  action: string;
  entity_type: 'member' | 'relationship' | 'transaction' | 'workspace';
  entity_id: string;
  details: Record<string, any>;
  created_at: string;
}

export interface Dispute {
  id: string;
  transaction_id: string;
  raised_by_id: string;
  raised_by?: UserProfile;
  reason: string;
  status: 'open' | 'resolved' | 'withdrawn';
  resolution_notes?: string | null;
  created_at: string;
  resolved_at?: string | null;
}

export interface AppNotification {
  id: string;
  user_id: string;
  sender_id?: string | null;
  sender?: UserProfile;
  title: string;
  body: string;
  type: 'connection_request' | 'connection_accepted' | 'transaction_new' | 'transaction_confirmed' | 'transaction_rejected' | 'transaction_disputed' | 'payment_recorded' | 'reminder';
  data?: Record<string, any>;
  is_read: boolean;
  created_at: string;
}

export interface PersonBalanceSummary {
  id: string; // User ID or Manual Contact ID
  name: string;
  username?: string | null;
  isManual: boolean;
  phone?: string | null;
  avatarUrl?: string | null;
  receivable: number;
  payable: number;
  netBalance: number; // positive = You will receive, negative = You have to pay, 0 = Settled
  lastTransactionDate?: string;
  pendingCount: number;
  totalLent?: number;
  totalBorrowed?: number;
  totalRepayments?: number;
  connectionCount?: number;
}

export interface OverallBalanceSummary {
  totalReceivable: number;
  totalPayable: number;
  netBalance: number;
  pendingReceivable: number;
  pendingPayable: number;
  totalSettled: number;
}

export interface FamilyMemberSummary {
  id: string;
  name: string;
  username: string;
  role: FamilyRole;
  isActive: boolean;
  avatarUrl?: string | null;
  connectionCount: number;
  totalLent: number;
  totalBorrowed: number;
  outstandingReceivables: number;
  outstandingPayables: number;
  netBalance: number;
}

export interface FamilyRelationshipLedgerSummary {
  relationshipId: string;
  memberA: UserProfile;
  memberB: UserProfile;
  aLentToB: number;
  bRepaidToA: number;
  bLentToA: number;
  aRepaidToB: number;
  outstandingAToB: number; // A lent to B remaining
  outstandingBToA: number; // B lent to A remaining
  netBalance: number; // positive = B owes A net; negative = A owes B net
  transactions: Transaction[];
}

export interface FamilyAdminDashboardSummary {
  totalMembers: number;
  totalRelationships: number;
  totalMoneyLent: number;
  totalMoneyBorrowed: number;
  totalOutstandingReceivables: number;
  totalOutstandingPayables: number;
  netBalance: number;
  totalRepaymentsRecorded: number;
  recentTransactions: Transaction[];
  members: FamilyMemberSummary[];
  relationships: FamilyRelationship[];
}
