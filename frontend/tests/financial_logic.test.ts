// Mock browser globals for AsyncStorage in Node.js test environment
const storageMap: Record<string, string> = {};
const mockStorage = {
  getItem: (k: string) => storageMap[k] || null,
  setItem: (k: string, v: string) => { storageMap[k] = v; },
  removeItem: (k: string) => { delete storageMap[k]; },
  clear: () => {},
};
Object.defineProperty(global, 'window', { value: global, writable: true, configurable: true });
Object.defineProperty(global, 'localStorage', { value: mockStorage, writable: true, configurable: true });

import assert from 'node:assert';
import { mockStore, ALI_ID } from '../src/services/mockDataStore';
import { transactionService } from '../src/services/transactionService';
import { authService } from '../src/services/authService';
import { familyService } from '../src/services/familyService';
import { UserProfile } from '../src/types';

async function runEndToEndTests() {
  console.log('====================================================================');
  console.log('🧪 HISAB KITAB — COMPLETE 14 MANDATORY END-TO-END SCENARIO SUITE');
  console.log('====================================================================\n');

  // Reset store to fresh initial state
  await mockStore.resetToSeed();

  // Ensure current user is Super Admin Ali
  await authService.switchDemoUser(ALI_ID);
  const currentAdmin = await authService.getCurrentUser();
  assert(currentAdmin !== null, 'Super Admin must exist');
  assert.strictEqual(currentAdmin.role, 'super_admin', 'Ali must have super_admin role');
  console.log(`[SETUP] Active User is Super Admin: ${currentAdmin.full_name} (${currentAdmin.role})`);

  // Create Family Members: Mubashir, Muzammil, Mudassir, Shaista, Ahmed
  const memberSpecs = [
    { fullName: 'Mubashir', username: 'mubashir_e2e', phone: '+92 300 1111111' },
    { fullName: 'Muzammil', username: 'muzammil_e2e', phone: '+92 301 2222222' },
    { fullName: 'Mudassir', username: 'mudassir_e2e', phone: '+92 302 3333333' },
    { fullName: 'Shaista', username: 'shaista_e2e', phone: '+92 303 4444444' },
    { fullName: 'Ahmed', username: 'ahmed_e2e', phone: '+92 304 5555555' },
  ];

  const createdMembers: UserProfile[] = [];
  for (const m of memberSpecs) {
    const res = await familyService.createFamilyMember(m);
    assert(res.member !== null, `Failed to create member ${m.fullName}`);
    createdMembers.push(res.member);
  }
  const [mubashir, muzammil, mudassir, shaista, ahmed] = createdMembers;
  console.log(`[SETUP] Created ${createdMembers.length} family members successfully.`);

  // -------------------------------------------------------------------------
  // TEST 1 — Super Admin Direct Loan
  // Ali lends Mubashir Rs. 10,000 without creating a manual connection.
  // Expected: Transaction saves successfully, auto-creates or reuses shared ledger.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 1] Super Admin Direct Loan: Ali lends Mubashir Rs. 10,000 without manual connection');
  const directLoanRes = await transactionService.createFamilyLoan({
    lenderId: ALI_ID,
    borrowerId: mubashir.id,
    amount: 10000,
    notes: 'Direct loan from Ali to Mubashir',
  });
  assert(directLoanRes.transaction !== null, `Direct loan must succeed: ${directLoanRes.error}`);
  assert.strictEqual(directLoanRes.transaction.amount, 10000);
  assert.strictEqual(directLoanRes.transaction.lender_id, ALI_ID);
  assert.strictEqual(directLoanRes.transaction.borrower_id, mubashir.id);
  console.log('  ✅ Test 1 Passed: Super Admin direct loan created without manual connection.');

  // -------------------------------------------------------------------------
  // TEST 2 — Read-Only Visibility
  // Log in as Mubashir.
  // Expected: Ali's Rs. 10,000 loan appears correctly in Mubashir's dashboard and transaction history.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 2] Read-Only Visibility: Mubashir logs in and views dashboard & history');
  await authService.switchDemoUser(mubashir.id);
  const mubashirDash = await transactionService.getDashboardSummary();
  assert(mubashirDash.people.some(p => p.id === ALI_ID), 'Ali must appear in Mubashir\'s connected partners');
  assert.strictEqual(mubashirDash.overall.totalPayable, 10000, 'Mubashir overall payable must be 10,000');
  assert.strictEqual(mubashirDash.overall.netBalance, -10000, 'Mubashir net balance must be -10,000');

  const mubashirTxsWithAli = await transactionService.getPersonTransactions(ALI_ID);
  assert(mubashirTxsWithAli.length > 0, 'Transaction must be present in Mubashir\'s transaction history with Ali');
  assert.strictEqual(Number(mubashirTxsWithAli[0].amount), 10000);
  console.log('  ✅ Test 2 Passed: Mubashir sees Rs. 10,000 payable to Ali in dashboard & history.');

  // -------------------------------------------------------------------------
  // TEST 3 — Member-to-Member Loan
  // Ali connects Mubashir and Muzammil and records a Rs. 5,000 loan.
  // Expected: Both members can view the transaction from their own perspectives.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 3] Member-to-Member Loan: Mubashir lends Muzammil Rs. 5,000 after connection');
  await authService.switchDemoUser(ALI_ID);
  const relRes = await familyService.createFamilyRelationship(mubashir.id, muzammil.id);
  assert(relRes.relationship !== null, 'Connection between Mubashir and Muzammil created');

  const m2mLoanRes = await transactionService.createFamilyLoan({
    lenderId: mubashir.id,
    borrowerId: muzammil.id,
    amount: 5000,
    notes: 'Member-to-member loan for inventory',
  });
  assert(m2mLoanRes.transaction !== null, 'Loan between Mubashir and Muzammil created');

  // Check Mubashir perspective
  await authService.switchDemoUser(mubashir.id);
  const mubashirSumWithMuzammil = await transactionService.getPersonBalanceSummary(muzammil.id);
  assert.strictEqual(mubashirSumWithMuzammil?.receivable, 5000, 'Mubashir sees Rs. 5,000 receivable from Muzammil');
  assert.strictEqual(mubashirSumWithMuzammil?.netBalance, 5000);

  // Check Muzammil perspective
  await authService.switchDemoUser(muzammil.id);
  const muzammilSumWithMubashir = await transactionService.getPersonBalanceSummary(mubashir.id);
  assert.strictEqual(muzammilSumWithMubashir?.payable, 5000, 'Muzammil sees Rs. 5,000 payable to Mubashir');
  assert.strictEqual(muzammilSumWithMubashir?.netBalance, -5000);
  console.log('  ✅ Test 3 Passed: Both members view loan from their respective perspectives (+5,000 / -5,000).');

  // -------------------------------------------------------------------------
  // TEST 4 — Repayment Visibility
  // Ali records a Rs. 2,000 repayment from Muzammil to Mubashir.
  // Expected: Both accounts display the repayment and Rs. 3,000 outstanding balance.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 4] Repayment Visibility: Muzammil repays Rs. 2,000 to Mubashir');
  await authService.switchDemoUser(ALI_ID);
  const repayRes = await transactionService.createFamilyRepayment({
    lenderId: mubashir.id,
    borrowerId: muzammil.id,
    amount: 2000,
    parentLoanId: m2mLoanRes.transaction.id,
    notes: 'Partial loan return',
  });
  assert(repayRes.transaction !== null, 'Repayment created successfully');

  // Check remaining balance on the loan
  const remaining = await transactionService.calculateRemainingLoanBalance(m2mLoanRes.transaction.id);
  assert.strictEqual(remaining, 3000, 'Remaining balance on loan must be 3,000 (5000 - 2000)');

  // Verify in Mubashir's account
  await authService.switchDemoUser(mubashir.id);
  const mubashirAfterRepay = await transactionService.getPersonBalanceSummary(muzammil.id);
  assert.strictEqual(mubashirAfterRepay?.receivable, 3000, 'Mubashir remaining receivable must be 3,000');

  // Verify in Muzammil's account
  await authService.switchDemoUser(muzammil.id);
  const muzammilAfterRepay = await transactionService.getPersonBalanceSummary(mubashir.id);
  assert.strictEqual(muzammilAfterRepay?.payable, 3000, 'Muzammil remaining payable must be 3,000');
  console.log('  ✅ Test 4 Passed: Both accounts display repayment and Rs. 3,000 outstanding balance.');

  // -------------------------------------------------------------------------
  // TEST 5 — Super Admin Dashboard Filtering (Part 4)
  // Create unrelated transactions between family members.
  // Expected: Ali's personal dashboard totals do not change.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 5] Super Admin Dashboard Filtering: Personal records only');
  await authService.switchDemoUser(ALI_ID);
  // Connect Muzammil & Shaista and record an unrelated loan of Rs. 4,000
  await familyService.createFamilyRelationship(muzammil.id, shaista.id);
  await transactionService.createFamilyLoan({
    lenderId: muzammil.id,
    borrowerId: shaista.id,
    amount: 4000,
    notes: 'Unrelated family loan',
  });

  // Query Super Admin's dashboard summary
  const adminSummary = await familyService.getSuperAdminDashboardSummary();
  // Ali's personal position: Ali lent Rs. 10,000 to Mubashir (Test 1). Nothing else involving Ali.
  assert.strictEqual(adminSummary.totalMoneyLent, 10000, 'Ali personal total lent must be exactly 10,000');
  assert.strictEqual(adminSummary.totalMoneyBorrowed, 0, 'Ali personal total borrowed must be 0');
  assert.strictEqual(adminSummary.totalOutstandingReceivables, 10000, 'Ali personal receivables must be 10,000');
  assert.strictEqual(adminSummary.totalOutstandingPayables, 0, 'Ali personal payables must be 0');
  assert.strictEqual(adminSummary.netBalance, 10000, 'Ali personal net balance must be +10,000');
  console.log('  ✅ Test 5 Passed: Super Admin dashboard contains strictly Ali\'s personal totals (Rs. 10,000 net). Unrelated member-to-member loans excluded.');

  // -------------------------------------------------------------------------
  // TEST 6 — Member Overview (Level 3)
  // Open Mubashir's profile as Super Admin.
  // Expected: Mubashir's complete financial summary across all his relationships.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 6] Member Overview (Level 3): Mubashir across all his relationships');
  await authService.switchDemoUser(ALI_ID);
  const mubashirOverview = await transactionService.getPersonBalanceSummary(mubashir.id);
  assert(mubashirOverview !== null);
  // Mubashir lent Rs. 5,000 (to Muzammil) and has Rs. 3,000 receivable remaining.
  // Mubashir borrowed Rs. 10,000 (from Ali) and has Rs. 10,000 payable remaining.
  // Net balance for Mubashir = 3,000 - 10,000 = -7,000.
  assert.strictEqual(mubashirOverview.receivable, 3000, 'Mubashir gross receivable across all relationships');
  assert.strictEqual(mubashirOverview.payable, 10000, 'Mubashir gross payable across all relationships');
  assert.strictEqual(mubashirOverview.netBalance, -7000, 'Mubashir net balance across all relationships');
  assert.strictEqual(mubashirOverview.totalLent, 5000);
  assert.strictEqual(mubashirOverview.totalBorrowed, 10000);
  console.log('  ✅ Test 6 Passed: Super Admin sees Mubashir\'s complete cross-relationship summary (Receivable 3k, Payable 10k, Net -7k).');

  // -------------------------------------------------------------------------
  // TEST 7 — Pairwise Ledger (Level 4)
  // Open Mubashir ↔ Muzammil.
  // Expected: Only their shared financial transactions appear.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 7] Pairwise Ledger (Level 4): Mubashir ↔ Muzammil isolated');
  const pairTxs = await transactionService.getPersonTransactions(muzammil.id, false, {
    memberAId: mubashir.id,
    memberBId: muzammil.id,
  });
  // Should only have loan of 5,000 and repayment of 2,000
  assert(pairTxs.length === 2, `Expected 2 transactions between Mubashir and Muzammil, found ${pairTxs.length}`);
  assert(!pairTxs.some(t => t.lender_id === ALI_ID || t.borrower_id === ALI_ID), 'Ali\'s direct loan must not appear in pairwise ledger');
  console.log('  ✅ Test 7 Passed: Pairwise ledger contains strictly transactions between Mubashir and Muzammil.');

  // -------------------------------------------------------------------------
  // TEST 8 — Screen Navigation & Dedicated Forms Data
  // Verify dedicated getOutstandingLoansForPair helper for Record Repayment screen.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 8] Dedicated Forms: getOutstandingLoansForPair returns active unpaid loans');
  const outstandingLoans = await transactionService.getOutstandingLoansForPair(mubashir.id, muzammil.id);
  assert.strictEqual(outstandingLoans.length, 1, 'Exactly 1 outstanding loan exists from Mubashir to Muzammil');
  assert.strictEqual(outstandingLoans[0].originalAmount, 5000);
  assert.strictEqual(outstandingLoans[0].totalRepaid, 2000);
  assert.strictEqual(outstandingLoans[0].remainingBalance, 3000);
  console.log('  ✅ Test 8 Passed: Dedicated repayment helper provides exact loan selection with original, repaid, and remaining balance.');

  // -------------------------------------------------------------------------
  // TEST 9 — Account Switching
  // Switch between Ali, Mubashir, and Muzammil.
  // Expected: Every account displays its own correct financial data without stale cache.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 9] Account Switching: Cache isolation and clean context');
  // Switch to Ali
  await authService.switchDemoUser(ALI_ID);
  let user = await authService.getCurrentUser();
  assert.strictEqual(user?.id, ALI_ID);

  // Switch to Mubashir
  await authService.switchDemoUser(mubashir.id);
  user = await authService.getCurrentUser();
  assert.strictEqual(user?.id, mubashir.id);
  let dash = await transactionService.getDashboardSummary();
  assert.strictEqual(dash.overall.netBalance, -7000);

  // Switch to Muzammil
  await authService.switchDemoUser(muzammil.id);
  user = await authService.getCurrentUser();
  assert.strictEqual(user?.id, muzammil.id);
  dash = await transactionService.getDashboardSummary();
  // Muzammil owes Mubashir 3,000; Shaista owes Muzammil 4,000; Net = +1,000
  assert.strictEqual(dash.overall.netBalance, 1000);

  // Switch back to Ali
  await authService.switchDemoUser(ALI_ID);
  user = await authService.getCurrentUser();
  assert.strictEqual(user?.id, ALI_ID);
  console.log('  ✅ Test 9 Passed: Account switching safely isolates session and financial context.');

  // -------------------------------------------------------------------------
  // TEST 10 — Read-Only Security
  // Attempt to insert, update, or void a transaction using family member session.
  // Expected: Backend/service strictly rejects the operation.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 10] Read-Only Security: Block family member mutation attempts');
  await authService.switchDemoUser(mubashir.id);
  const fakeLoan = await transactionService.createFamilyLoan({
    lenderId: mubashir.id,
    borrowerId: muzammil.id,
    amount: 100,
  });
  assert.strictEqual(fakeLoan.transaction, null);
  assert(fakeLoan.error?.includes('Unauthorized'));

  const fakeRepay = await transactionService.createFamilyRepayment({
    lenderId: mubashir.id,
    borrowerId: muzammil.id,
    amount: 100,
  });
  assert.strictEqual(fakeRepay.transaction, null);
  assert(fakeRepay.error?.includes('Unauthorized'));

  const fakeVoid = await transactionService.voidTransaction(m2mLoanRes.transaction.id, 'Hacker attempt');
  assert.strictEqual(fakeVoid.success, false);
  assert(fakeVoid.error?.includes('Unauthorized'));
  console.log('  ✅ Test 10 Passed: Read-only accounts strictly prevented from creating, editing, or voiding transactions.');

  // -------------------------------------------------------------------------
  // TEST 11 — Privacy Isolation
  // Attempt to access a ledger involving two other family members.
  // Expected: Access is denied.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 11] Privacy: Access denied to unrelated member shared ledgers');
  await authService.switchDemoUser(ALI_ID);
  await familyService.createFamilyRelationship(shaista.id, ahmed.id);

  // Mubashir attempts to inspect Shaista's ledger
  await authService.switchDemoUser(mubashir.id);
  const deniedTxs = await transactionService.getPersonTransactions(shaista.id);
  assert.strictEqual(deniedTxs.length, 0, 'Mubashir must not see Shaista\'s transactions');
  console.log('  ✅ Test 11 Passed: Access denied to unrelated family members\' private ledgers.');

  // -------------------------------------------------------------------------
  // TEST 12 — Empty Ledger
  // Open a valid ledger with no transactions.
  // Expected: Zero balances and proper state.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 12] Empty Ledger: Zero balances returned');
  await authService.switchDemoUser(ALI_ID);
  const emptySummary = await transactionService.getPersonBalanceSummary(ahmed.id);
  assert(emptySummary !== null);
  assert.strictEqual(emptySummary.receivable, 0);
  assert.strictEqual(emptySummary.payable, 0);
  assert.strictEqual(emptySummary.netBalance, 0);
  console.log('  ✅ Test 12 Passed: Empty ledger displays zero balances.');

  // -------------------------------------------------------------------------
  // TEST 13 — Data Persistence
  // Simulate app reload and verify data integrity.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 13] Data Persistence: App reload consistency');
  await mockStore.initialize();
  const allTxsAfterInit = await transactionService.getUnifiedTransactions();
  assert(allTxsAfterInit.length >= 3, 'Persisted transactions retained across reload');
  console.log('  ✅ Test 13 Passed: Financial records persist across app initialization.');

  // -------------------------------------------------------------------------
  // TEST 14 — Financial Accuracy & Complex Settlement
  // Mudassir lends Ali Rs. 3,000.
  // Ali personal position: Lent 10,000, Borrowed 3,000 -> Net +7,000.
  // Reverse direction: Muzammil separately lends Rs. 1,000 to Mubashir.
  // -------------------------------------------------------------------------
  console.log('\n[TEST 14] Financial Accuracy & Directional Integrity');
  await authService.switchDemoUser(ALI_ID);
  await transactionService.createFamilyLoan({
    lenderId: mudassir.id,
    borrowerId: ALI_ID,
    amount: 3000,
    notes: 'Ali borrows Rs. 3,000 from Mudassir',
  });

  const finalAdminSummary = await familyService.getSuperAdminDashboardSummary();
  assert.strictEqual(finalAdminSummary.totalMoneyLent, 10000, 'Ali total lent: 10,000');
  assert.strictEqual(finalAdminSummary.totalMoneyBorrowed, 3000, 'Ali total borrowed: 3,000');
  assert.strictEqual(finalAdminSummary.totalOutstandingReceivables, 10000, 'Ali receivables: 10,000');
  assert.strictEqual(finalAdminSummary.totalOutstandingPayables, 3000, 'Ali payables: 3,000');
  assert.strictEqual(finalAdminSummary.netBalance, 7000, 'Ali net position: +7,000');

  // Reverse loan between Muzammil and Mubashir: Muzammil lends Rs. 1,000 to Mubashir
  await transactionService.createFamilyLoan({
    lenderId: muzammil.id,
    borrowerId: mubashir.id,
    amount: 1000,
    notes: 'Muzammil lends Rs. 1,000 to Mubashir (Reverse loan)',
  });

  // Verify reverse loan is not treated as a repayment:
  // Mubashir has gross receivable 3,000 (from loan 1) and gross payable 1,000 (from loan 2)
  await authService.switchDemoUser(mubashir.id);
  const mubashirDualSummary = await transactionService.getPersonBalanceSummary(muzammil.id);
  assert.strictEqual(mubashirDualSummary?.receivable, 3000, 'Mubashir gross receivable remains 3,000');
  assert.strictEqual(mubashirDualSummary?.payable, 1000, 'Mubashir gross payable is 1,000');
  assert.strictEqual(mubashirDualSummary?.netBalance, 2000, 'Mubashir net balance is +2,000');
  console.log('  ✅ Test 14 Passed: Directional loan balances and net calculations remain mathematically precise!');

  console.log('\n====================================================================');
  console.log('🎉 ALL 14 MANDATORY SPECIFICATION TESTS PASSED WITH 100% SUCCESS!');
  console.log('====================================================================\n');
}

runEndToEndTests().catch(err => {
  console.error('❌ Test failed with error:', err);
  process.exit(1);
});
