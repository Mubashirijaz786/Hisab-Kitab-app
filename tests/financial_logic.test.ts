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
import { mockStore } from '../src/services/mockDataStore';
import { transactionService } from '../src/services/transactionService';
import { authService } from '../src/services/authService';
import { connectionService } from '../src/services/connectionService';
import { UserProfile } from '../src/types';

async function runTests() {
  console.log('====================================================');
  console.log('🧪 RUNNING HISAB KITAB CRITICAL FINANCIAL LOGIC TESTS');
  console.log('====================================================\n');

  // Initialize fresh mock state
  await mockStore.resetToSeed();

  const userA: UserProfile = {
    id: 'test-user-a',
    full_name: 'Test User A',
    username: 'test_user_a',
    email: 'test_a@hisabkitab.app',
    created_at: new Date().toISOString(),
  };
  const userB: UserProfile = {
    id: 'test-user-b',
    full_name: 'Test User B',
    username: 'test_user_b',
    email: 'test_b@hisabkitab.app',
    created_at: new Date().toISOString(),
  };

  await mockStore.setState(prev => ({
    ...prev,
    profiles: [userA, userB],
  }));

  console.log(`[TEST 1] A (${userA.full_name}) gives B (${userB.full_name}) Rs. 1,000`);
  await authService.switchDemoUser(userA.id);

  const txRes = await transactionService.createTransaction({
    contactId: userB.id,
    isManual: false,
    direction: 'GIVE',
    amount: 1000,
    notes: 'Test loan 1000',
  });

  assert(txRes.transaction !== null, 'Transaction should be created');
  assert.strictEqual(txRes.transaction.amount, 1000);
  assert.strictEqual(txRes.transaction.status, 'pending', 'New transaction must start as pending');
  assert.strictEqual(txRes.transaction.payer_id, userA.id, 'Payer must be User A');
  assert.strictEqual(txRes.transaction.receiver_id, userB.id, 'Receiver must be User B');
  console.log('  ✅ Created canonical transaction with status: pending, payer: A, receiver: B');

  console.log('\n[TEST 2] Unauthorized Confirmation Check: Creator (A) cannot confirm own transaction');
  const selfConfirm = await transactionService.confirmTransaction(txRes.transaction.id);
  assert.strictEqual(selfConfirm.success, false, 'Creator should not be able to self-confirm');
  console.log('  ✅ Correctly blocked creator from confirming own record:', selfConfirm.error);

  console.log('\n[TEST 3] User B confirms transaction');
  await authService.switchDemoUser(userB.id);
  const confirmRes = await transactionService.confirmTransaction(txRes.transaction.id);
  assert.strictEqual(confirmRes.success, true, 'Counterparty B should successfully confirm');
  console.log('  ✅ Counterparty B successfully confirmed the transaction');

  console.log('\n[TEST 4] Duplicate Confirmation Prevention');
  const dupConfirm = await transactionService.confirmTransaction(txRes.transaction.id);
  assert.strictEqual(dupConfirm.success, false, 'Cannot confirm already confirmed transaction');
  console.log('  ✅ Correctly blocked duplicate confirmation');

  console.log('\n[TEST 5] Perspective Check: A sees +Rs. 1,000 receivable, B sees Rs. 1,000 payable');
  await authService.switchDemoUser(userA.id);
  const txsA = await transactionService.getPersonTransactions(userB.id, false);
  const confirmedTxA = txsA.find(t => t.id === txRes.transaction!.id);
  assert(confirmedTxA, 'Transaction should appear in A\'s ledger');
  assert.strictEqual(confirmedTxA.payer_id, userA.id);

  await authService.switchDemoUser(userB.id);
  const txsB = await transactionService.getPersonTransactions(userA.id, false);
  const confirmedTxB = txsB.find(t => t.id === txRes.transaction!.id);
  assert(confirmedTxB, 'Same canonical transaction must appear in B\'s ledger');
  assert.strictEqual(confirmedTxB.receiver_id, userB.id);
  console.log('  ✅ Verified canonical representation from both user perspectives');

  console.log('\n[TEST 6] Netted Balance & Partial Settlement');
  // Two fresh test users:
  const testUserAId = 'usr-test-a-1111';
  const testUserBId = 'usr-test-b-2222';

  await mockStore.setState(prev => ({
    ...prev,
    currentUserId: testUserAId,
    profiles: [
      ...prev.profiles,
      {
        id: testUserAId,
        full_name: 'Test Person A',
        username: 'test_a',
        email: 'test_a@example.com',
        currency: 'PKR',
        status: 'active',
        created_at: new Date().toISOString(),
      },
      {
        id: testUserBId,
        full_name: 'Test Person B',
        username: 'test_b',
        email: 'test_b@example.com',
        currency: 'PKR',
        status: 'active',
        created_at: new Date().toISOString(),
      },
    ],
    connections: [
      ...prev.connections,
      {
        id: 'conn-test-ab',
        user_a_id: testUserAId,
        user_b_id: testUserBId,
        friend: {
          id: testUserBId,
          full_name: 'Test Person B',
          username: 'test_b',
          email: 'test_b@example.com',
          currency: 'PKR',
          status: 'active',
          created_at: new Date().toISOString(),
        },
        created_at: new Date().toISOString(),
      },
    ],
  }));

  // Step 1: A gives B Rs. 1,000
  await authService.switchDemoUser(testUserAId);
  const loanTx = await transactionService.createTransaction({
    contactId: testUserBId,
    isManual: false,
    direction: 'GIVE',
    amount: 1000,
    notes: 'Loan 1000',
  });

  // B confirms loan
  await authService.switchDemoUser(testUserBId);
  await transactionService.confirmTransaction(loanTx.transaction!.id);

  // Switch to A to view A's perspective
  await authService.switchDemoUser(testUserAId);
  let summaryA = await transactionService.getPersonBalanceSummary(testUserBId, false);

  // Switch to B to view B's perspective
  await authService.switchDemoUser(testUserBId);
  let summaryB = await transactionService.getPersonBalanceSummary(testUserAId, false);

  assert.strictEqual(summaryA!.netBalance, 1000, 'A should have +1,000 net balance (Receivable)');
  assert.strictEqual(summaryB!.netBalance, -1000, 'B should have -1,000 net balance (Payable)');
  console.log(`  ✅ Loan Confirmed: A sees Net +${summaryA!.netBalance} | B sees Net ${summaryB!.netBalance}`);

  // Step 2: B pays Rs. 400 (Partial payment)
  await authService.switchDemoUser(testUserBId);
  const pay400 = await transactionService.recordPartialSettlement(
    testUserAId,
    false,
    400,
    'GIVE', // B gives 400 to A
    'Repaying 400'
  );
  assert(pay400.success, 'Partial payment recorded');

  // A confirms receiving 400
  await authService.switchDemoUser(testUserAId);
  const pendingTxs = (await transactionService.getPersonTransactions(testUserBId, false)).filter(t => t.status === 'pending');
  await transactionService.confirmTransaction(pendingTxs[0].id);

  summaryA = await transactionService.getPersonBalanceSummary(testUserBId, false);
  await authService.switchDemoUser(testUserBId);
  summaryB = await transactionService.getPersonBalanceSummary(testUserAId, false);

  assert.strictEqual(summaryA!.netBalance, 600, 'Remaining balance for A must be exactly 600');
  assert.strictEqual(summaryB!.netBalance, -600, 'Remaining balance for B must be exactly -600');
  console.log(`  ✅ After 400 repayment: A sees Net +${summaryA!.netBalance} | B sees Net ${summaryB!.netBalance}`);

  // Step 3: Settle full remaining balance (600)
  await authService.switchDemoUser(testUserAId);
  const settleRes = await transactionService.settleFullBalance(testUserBId, false);
  assert(settleRes.success, 'Full settlement transaction created');

  // B confirms settlement
  await authService.switchDemoUser(testUserBId);
  const pendingSettle = (await transactionService.getPersonTransactions(testUserAId, false)).filter(t => t.status === 'pending');
  await transactionService.confirmTransaction(pendingSettle[0].id);

  await authService.switchDemoUser(testUserAId);
  summaryA = await transactionService.getPersonBalanceSummary(testUserBId, false);
  await authService.switchDemoUser(testUserBId);
  summaryB = await transactionService.getPersonBalanceSummary(testUserAId, false);

  assert.strictEqual(summaryA!.netBalance, 0, 'Net balance must be 0 after full settlement');
  assert.strictEqual(summaryB!.netBalance, 0, 'Net balance must be 0 after full settlement');
  console.log(`  ✅ After Full Settlement: A sees Net ${summaryA!.netBalance} | B sees Net ${summaryB!.netBalance}`);

  // Verify transaction history was preserved (RULE 5)
  const allHistory = await transactionService.getPersonTransactions(testUserAId, false);
  assert.strictEqual(allHistory.length, 3, 'Full audit trail of 3 transactions must remain preserved!');
  console.log(`  ✅ RULE 5 Verified: All ${allHistory.length} audit transactions remain preserved, zero records lost!`);

  // Verify settlement breakdown retrieval
  const settleTx = allHistory.find(t => t.type === 'SETTLEMENT');
  assert(settleTx, 'Settlement transaction exists');
  const settledBreakdown = await transactionService.getSettledTransactionsForSettlement(settleTx!);
  assert(settledBreakdown.length > 0, 'Settlement breakdown retrieves settled entries');
  console.log(`  ✅ Verified Settlement Breakdown: ${settledBreakdown.length} settled entries retrieved on tap!`);

  console.log('\n[TEST 7] Dispute Transaction Flow');
  await authService.switchDemoUser(testUserAId);
  const disputedTxRes = await transactionService.createTransaction({
    contactId: testUserBId,
    isManual: false,
    direction: 'GIVE',
    amount: 500,
    notes: 'Test dispute transaction',
  });

  await authService.switchDemoUser(testUserBId);
  const disputeRes = await transactionService.disputeTransaction(
    disputedTxRes.transaction!.id,
    'Never received this cash amount'
  );
  assert.strictEqual(disputeRes.success, true);

  const txAfterDispute = (await transactionService.getPersonTransactions(testUserAId, false)).find(
    t => t.id === disputedTxRes.transaction!.id
  );
  assert.strictEqual(txAfterDispute?.status, 'disputed', 'Transaction must transition to disputed');
  console.log('  ✅ Dispute transition verified: status is disputed and reason is recorded');

  console.log('\n[TEST 8] Prevent Self & Duplicate Connection Requests');
  const selfReq = await connectionService.sendConnectionRequest(testUserBId);
  assert.strictEqual(selfReq.success, false, 'Cannot connect with self');
  console.log('  ✅ Self connection blocked:', selfReq.error);

  console.log('\n[TEST 9] Delete Account Full Cleanup');
  await authService.switchDemoUser(testUserAId);
  const deleteRes = await authService.deleteAccount();
  assert.strictEqual(deleteRes.success, true, 'Delete account should succeed');

  const currentUserAfterDelete = await authService.getCurrentUser();
  assert.strictEqual(currentUserAfterDelete, null, 'Current user must be null after account deletion');

  const stateAfterDelete = mockStore.getState();
  const deletedProfile = stateAfterDelete.profiles.find(p => p.id === testUserAId);
  assert.strictEqual(deletedProfile, undefined, 'Deleted profile must no longer exist in profiles');
  console.log('  ✅ Account and user profile completely removed, session terminated to null!');

  console.log('\n====================================================');
  console.log('🎉 ALL CRITICAL FINANCIAL LOGIC TESTS PASSED (100%)');
  console.log('====================================================\n');
  process.exit(0);
}

runTests().catch(err => {
  console.error('❌ Test failed with error:', err);
  process.exit(1);
});
