# Hisab Kitab - Advanced Digital Udhaar & Personal Ledger Application

A production-quality, modern, secure, cloud-based multi-user digital ledger system (Khata / Udhaar) built with React Native (Expo), TypeScript, and Supabase PostgreSQL.

---

## 1. Project Overview

Hisab Kitab transforms traditional personal debt and informal loan tracking into an auditable, synchronized digital ledger. When registered users transact (e.g. Mubashir lends Rs. 1,000 to Muzammil), the transaction is stored as **one canonical database record**:
- Mubashir sees: **"You will receive Rs. 1,000"** (Receivable asset).
- Muzammil sees: **"You have to pay Rs. 1,000"** (Payable debt).
- Balances are mathematically **NETTED**: If Muzammil later gives Mubashir Rs. 4,000, their net position is automatically calculated as Muzammil owing Mubashir Rs. 6,000, while preserving the complete audit history.
- Transactions require **counterparty confirmation** before becoming finalized.
- Offline/manual contacts (e.g., local shopkeepers) are also supported as private unilateral records.

---

## 2. Key Features

- **Canonical Relational Transactions**: Single source of truth. Zero duplicated mutable balances.
- **Perspective-Based Double-Entry Derivation**: Running balances computed dynamically from valid confirmed transactions.
- **Transaction Lifecycle & States**:
  - `pending` (awaiting counterparty confirmation)
  - `confirmed` (verified and active in net balance)
  - `disputed` (counterparty disputes amount or description with logged audit trail)
  - `rejected` (declined transaction)
  - `settled` (repayment event that brings debt balance toward zero without erasing history)
- **Settlement Engine**: One-tap full balance settlement automatically creates the exact opposite transaction to bring net balance to Rs. 0.
- **Offline / Manual Contacts**: Add and maintain private ledgers for local store owners or non-app users.
- **Ledger Statement Export**: Generates professional PDF statements (via `expo-print` & `expo-sharing`) with debit/credit columns, running balance, and account holder summary.
- **Social Connection System**: Search users by username/public ID, send/receive connection requests, accept/reject.
- **In-App Notification Center & Activity Feed**: Instant notifications for approvals, repayments, and reminders.
- **Instant Demo Account Switcher**: Seamlessly switch between demo accounts (Mubashir, Muzammil, Nouman, Areesha) to test multi-party approval workflows.
- **Dual-Mode Engine**: Runs in offline/demo mode out of the box, and seamlessly switches to live Supabase PostgreSQL when `.env` credentials are provided.

---

## 3. Technology Stack

- **Mobile Framework**: React Native (Expo SDK 54, React 19)
- **Language**: TypeScript (Strict typing)
- **Navigation**: React Navigation (Bottom Tabs & Native Stack)
- **Backend / Database**: Supabase (PostgreSQL, Row Level Security, Auth, Realtime, Storage)
- **Local Persistence & State**: `@react-native-async-storage/async-storage`
- **PDF & Sharing**: `expo-print`, `expo-sharing`
- **UI Design System**: Curated fintech palette (Navy/Emerald/Rose/Slate), custom cards, shadows, and badges.

---

## 4. Architecture & Design Principles

```
 ┌────────────────────────────────────────────────────────┐
 │                   React Native Client                  │
 │ (HomeScreen, PersonLedger, AddTransaction, Profile)    │
 └─────────────────────────┬──────────────────────────────┘
                           │
 ┌─────────────────────────▼──────────────────────────────┐
 │                      Data Layer                        │
 │  - authService.ts        - transactionService.ts       │
 │  - connectionService.ts  - manualContactService.ts     │
 └─────────────┬───────────────────────────┬──────────────┘
               │ (Live Mode)               │ (Offline / Demo Mode)
 ┌─────────────▼──────────────┐  ┌─────────▼──────────────┐
 │    Supabase PostgreSQL     │  │   MockDataStore &      │
 │  - Row Level Security (RLS)│  │   AsyncStorage State   │
 │  - PostgreSQL Triggers     │  │  (Zero network needed) │
 │  - Audit Events Log        │  │  (Instant testing)     │
 └────────────────────────────┘  └────────────────────────┘
```

### Critical Financial Invariants:
1. **Rule 1**: One transaction = One canonical record (`transactions` table).
2. **Rule 2**: Both users view their own perspective derived mathematically.
3. **Rule 3**: Creator cannot confirm their own pending transaction.
4. **Rule 4**: Settlement does not delete history.
5. **Rule 5**: Netting logic: If A gives B 10k and B gives A 4k, net position is B owes A 6k.

---

## 5. Folder Structure

```
hisab_kitab/
├── supabase/
│   ├── migrations/
│   │   └── 20261007000000_initial_schema.sql  # Complete PostgreSQL schema & RLS
│   └── seed.sql                               # Demo seed accounts & transactions
└── frontend/
    ├── assets/
    ├── src/
    │   ├── components/
    │   │   ├── BalanceCard.tsx
    │   │   ├── PersonCard.tsx
    │   │   ├── TransactionItem.tsx
    │   │   ├── FilterBar.tsx
    │   │   └── UserSwitcherModal.tsx
    │   ├── constants/
    │   │   ├── categories.ts
    │   │   └── theme.ts
    │   ├── context/
    │   │   └── AuthContext.tsx
    │   ├── navigation/
    │   │   ├── AppNavigator.tsx
    │   │   └── types.ts
    │   ├── screens/
    │   │   ├── HomeScreen.tsx
    │   │   ├── PersonLedgerScreen.tsx
    │   │   ├── AddTransactionScreen.tsx
    │   │   ├── SearchUserScreen.tsx
    │   │   ├── ConnectionRequestsScreen.tsx
    │   │   ├── UniversalLedgerScreen.tsx
    │   │   ├── NotificationsScreen.tsx
    │   │   ├── AnalyticsScreen.tsx
    │   │   ├── ProfileScreen.tsx
    │   │   ├── LoginScreen.tsx
    │   │   ├── RegisterScreen.tsx
    │   │   └── ForgotPasswordScreen.tsx
    │   ├── services/
    │   │   ├── authService.ts
    │   │   ├── connectionService.ts
    │   │   ├── exportService.ts
    │   │   ├── manualContactService.ts
    │   │   ├── mockDataStore.ts
    │   │   ├── notificationService.ts
    │   │   ├── reportService.ts
    │   │   ├── supabase.ts
    │   │   └── transactionService.ts
    │   ├── types/
    │   │   └── index.ts
    │   └── utils/
    │       └── helpers.ts
    ├── tests/
    │   └── financial_logic.test.ts
    ├── App.tsx
    ├── package.json
    └── tsconfig.json
```

---

## 6. Database Setup & Supabase Migration

### Step 1: Create a Free Supabase Project
1. Go to [supabase.com](https://supabase.com) and create a project.
2. In the Supabase Dashboard, open the **SQL Editor**.

### Step 2: Apply Migration
Copy and execute `supabase/migrations/20261007000000_initial_schema.sql`.
This sets up:
- `categories`, `profiles`, `connections`, `connection_requests`, `manual_contacts`, `transactions`, `transaction_events`, `disputes`, `notifications`.
- Full Row Level Security (RLS) policies.
- Auto-profile trigger on signup (`handle_new_user`).
- Audit event logging trigger (`log_transaction_event`).

### Step 3: (Optional) Apply Demo Seed Data
Execute `supabase/seed.sql` in the SQL Editor to seed the test accounts (Mubashir, Muzammil, Nouman, Areesha).

---

## 7. Environment Variables

Create a `.env` file in `hisab_kitab/frontend`:

```bash
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
```

*(Note: If `.env` is omitted, the app will run in local demo mode automatically!)*

---

## 8. Installation & Development

```bash
cd hisab_kitab/frontend
npm install
npx expo start
```

- Press `a` for Android Emulator.
- Press `i` for iOS Simulator.
- Press `w` for Web Browser.

---

## 9. Running Automated Tests

Run the critical financial logic test suite:

```bash
cd hisab_kitab/frontend
npm test
```

This verifies all 15 financial invariants, netting calculations, settlement preservation, unauthorized confirmation prevention, and dispute flows.
