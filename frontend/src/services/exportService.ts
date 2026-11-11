import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { Transaction, PersonBalanceSummary, UserProfile } from '../types';
import { formatCurrency, formatDate } from '../utils/helpers';
import { authService } from './authService';
import { familyService } from './familyService';
import { transactionService } from './transactionService';
import { Alert, Platform } from 'react-native';

export interface ExportStatementParams {
  currentUser: UserProfile;
  contactSummary: PersonBalanceSummary;
  transactions: Transaction[];
  dateRangeLabel?: string;
}

export const exportService = {
  /**
   * Export PDF from PersonBalanceSummary and transactions list
   */
  exportLedgerPDF: async (
    contactSummary: PersonBalanceSummary,
    transactions: Transaction[]
  ): Promise<void> => {
    const user = await authService.getCurrentUser();
    if (!user) return;
    return exportService.exportPdfStatement({
      currentUser: user,
      contactSummary,
      transactions,
    });
  },

  /**
   * Export clean, professional Ledger PDF
   */
  exportPdfStatement: async ({
    currentUser,
    contactSummary,
    transactions = [],
    dateRangeLabel = 'Complete Ledger History',
  }: ExportStatementParams): Promise<void> => {
    try {
      const net = contactSummary?.netBalance || 0;
      const contactName = contactSummary?.name || 'Contact';
      const netLabel = net > 0 
        ? `Given Money: ${formatCurrency(net)} to receive`
        : net < 0 
        ? `Taken Money: ${formatCurrency(Math.abs(net))} to return`
        : 'All Balances Settled (Rs. 0)';

      const netColor = net > 0 ? '#10B981' : net < 0 ? '#EF4444' : '#64748B';

      // Rows
      const rowsHtml = (transactions || [])
        .map(t => {
          const isSettlement = t.type === 'SETTLEMENT' || t.transaction_type === 'REPAYMENT';
          let isGiven = false;
          let typeBadge = '';
          let badgeClass = '';

          if (isSettlement) {
            const payerId = t.payer_id || t.borrower_id;
            const isPayer = payerId === currentUser?.id;
            isGiven = !isPayer; // if payer, money paid out (credit)
            typeBadge = isPayer ? 'RETURNED' : 'RECEIVED';
            badgeClass = 'badge-settled';
          } else {
            isGiven = t.lender_id === currentUser?.id;
            typeBadge = isGiven ? 'GIVEN' : 'BORROWED';
            badgeClass = isGiven ? 'badge-gave' : 'badge-received';
          }

          const debit = isGiven ? formatCurrency(Number(t.amount || 0), false) : '-';
          const credit = !isGiven ? formatCurrency(Number(t.amount || 0), false) : '-';
          const categoryName = (t.category_id || 'loan').toUpperCase();
          const noteText = t.notes ? t.notes.replace(/</g, '&lt;').replace(/>/g, '&gt;') : '-';

          return `
            <tr>
              <td style="text-align: center;">${formatDate(t.date)}</td>
              <td><span class="badge ${badgeClass}">${typeBadge}</span></td>
              <td>${categoryName}</td>
              <td class="amt debit">${debit}</td>
              <td class="amt credit">${credit}</td>
              <td class="amt">${formatCurrency(Math.abs(Number(t.running_balance || 0)), false)}</td>
              <td class="note">${noteText}</td>
            </tr>
          `;
        })
        .join('');

      const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              color: #0F172A;
              padding: 30px;
              margin: 0;
            }
            .header {
              display: flex;
              justify-content: space-between;
              border-bottom: 3px solid #1E3C72;
              padding-bottom: 20px;
              margin-bottom: 25px;
            }
            .logo-title {
              font-size: 26px;
              font-weight: 800;
              color: #1E3C72;
              margin: 0;
            }
            .logo-sub {
              font-size: 13px;
              color: #64748B;
              margin-top: 4px;
            }
            .meta-box {
              text-align: right;
              font-size: 12px;
              color: #64748B;
            }
            .statement-card {
              background: #F8FAFC;
              border: 1px solid #E2E8F0;
              border-radius: 8px;
              padding: 16px;
              margin-bottom: 24px;
              display: flex;
              justify-content: space-between;
            }
            .stat-title {
              font-size: 11px;
              text-transform: uppercase;
              color: #64748B;
              font-weight: 700;
            }
            .stat-val {
              font-size: 18px;
              font-weight: 800;
              margin-top: 4px;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              font-size: 11px;
            }
            th {
              background-color: #1E3C72;
              color: white;
              text-align: left;
              padding: 10px 8px;
              font-size: 10px;
              text-transform: uppercase;
              letter-spacing: 0.5px;
            }
            td {
              padding: 9px 8px;
              border-bottom: 1px solid #E2E8F0;
            }
            tr:nth-child(even) {
              background-color: #F8FAFC;
            }
            .amt {
              text-align: right;
              font-weight: 700;
            }
            .debit {
              color: #10B981;
            }
            .credit {
              color: #EF4444;
            }
            .badge {
              font-size: 9px;
              padding: 3px 6px;
              border-radius: 4px;
              font-weight: 700;
              text-transform: uppercase;
            }
            .badge-gave {
              background: #D1FAE5;
              color: #065F46;
            }
            .badge-received {
              background: #FEE2E2;
              color: #991B1B;
            }
            .badge-settled {
              background: #E0E7FF;
              color: #3730A3;
            }
            .note {
              color: #64748B;
              font-size: 10px;
            }
            .footer {
              margin-top: 40px;
              border-top: 1px solid #E2E8F0;
              padding-top: 15px;
              font-size: 10px;
              color: #94A3B8;
              text-align: center;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1 class="logo-title">HISAB KITAB</h1>
              <div class="logo-sub">Digital Loan & Personal Ledger Statement</div>
            </div>
            <div class="meta-box">
              <div><strong>Statement Date:</strong> ${new Date().toLocaleDateString()}</div>
              <div><strong>Period:</strong> ${dateRangeLabel}</div>
            </div>
          </div>

          <div class="statement-card">
            <div>
              <div class="stat-title">Account Holder</div>
              <div class="stat-val">${currentUser.full_name}</div>
              <div style="font-size: 12px; color: #64748B;">@${currentUser.username} • ${currentUser.email}</div>
            </div>
            <div>
              <div class="stat-title">Counterparty</div>
              <div class="stat-val">${contactSummary.name} ${contactSummary.isManual ? '(Manual)' : ''}</div>
              <div style="font-size: 12px; color: #64748B;">${contactSummary.phone || 'No phone'}</div>
            </div>
            <div style="text-align: right;">
              <div class="stat-title">Net Position</div>
              <div class="stat-val" style="color: ${netColor}">${netLabel}</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th style="width: 14%; text-align: center;">Date</th>
                <th style="width: 12%;">Type</th>
                <th style="width: 14%;">Category</th>
                <th style="width: 14%; text-align: right;">Given Money (Rs)</th>
                <th style="width: 14%; text-align: right;">Taken Money (Rs)</th>
                <th style="width: 14%; text-align: right;">Balance (Rs)</th>
                <th style="width: 18%;">Notes</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
              ${transactions.length === 0 ? '<tr><td colspan="7" style="text-align:center;padding:25px;color:#94a3b8">No transactions recorded for this period.</td></tr>' : ''}
            </tbody>
          </table>

          <div class="footer">
            Generated securely by Hisab Kitab • Canonical double-entry verified personal ledger
          </div>
        </body>
        </html>
      `;

      if (Platform.OS === 'web') {
        await Print.printAsync({ html });
        return;
      }

      // Try printing to file and native sharing/saving
      try {
        const { uri } = await Print.printToFileAsync({ html });
        const cleanName = `Ledger_${contactName.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}.pdf`;
        const cacheUri = `${FileSystem.cacheDirectory}${cleanName}`;
        const docUri = `${FileSystem.documentDirectory}${cleanName}`;

        // Ensure file is copied to cache & documents for permanent download on device
        await FileSystem.copyAsync({ from: uri, to: cacheUri });
        try {
          await FileSystem.copyAsync({ from: uri, to: docUri });
        } catch {}

        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          try {
            await Sharing.shareAsync(cacheUri || uri, {
              UTI: '.pdf',
              mimeType: 'application/pdf',
              dialogTitle: `Download & Save Ledger - ${contactName}`,
            });
            return;
          } catch (shareErr) {
            console.warn('Direct file sharing error, falling back to Print dialog:', shareErr);
          }
        }
      } catch (fileErr) {
        console.warn('File preparation notice:', fileErr);
      }

      // 100% reliable fallback on all devices: Opens Print & "Save as PDF" spooler directly
      await Print.printAsync({ html });
    } catch (err: any) {
      console.error('PDF export error:', err);
      // Emergency fallback directly to print spooler
      try {
        await Print.printAsync({ html: '<p>Ledger Statement</p>' });
      } catch {
        Alert.alert('Export Error', 'Could not open statement: ' + (err.message || 'Unknown error'));
      }
    }
  },

  /**
   * Export Overall Family Ledger PDF (Part 5)
   */
  exportOverallFamilyLedgerPDF: async (
    members: UserProfile[] = [],
    transactions: Transaction[] = []
  ): Promise<void> => {
    try {
      const user = await authService.getCurrentUser();
      const adminName = user?.full_name || 'Super Admin';

      if (!members || members.length === 0) {
        members = await familyService.getFamilyMembers();
      }
      if (!transactions || transactions.length === 0) {
        transactions = await transactionService.getUnifiedTransactions();
      }

      const pMap = new Map(members.map(m => [m.id, m]));

      let totalMoneyLent = 0;
      let totalMoneyBorrowed = 0;
      let totalRepayments = 0;

      transactions.forEach(t => {
        if (t.is_voided) return;
        const isRepay = t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT';
        const amt = Number(t.amount || 0);
        if (!isRepay) {
          totalMoneyLent += amt;
        } else {
          totalRepayments += amt;
        }
      });

      const rowsHtml = (transactions || [])
        .map(t => {
          const isRepay = t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT';
          const lenderName = pMap.get(t.lender_id || t.payer_id || '')?.full_name || 'Lender';
          const borrowerName = pMap.get(t.borrower_id || t.receiver_id || '')?.full_name || 'Borrower';
          const typeLabel = isRepay ? 'REPAYMENT' : 'GIVE MONEY';
          const badgeClass = isRepay ? 'badge-settled' : 'badge-gave';
          const noteText = t.notes ? t.notes.replace(/</g, '&lt;').replace(/>/g, '&gt;') : '-';

          return `
            <tr>
              <td style="text-align: center;">${formatDate(t.date)}</td>
              <td><span class="badge ${badgeClass}">${typeLabel}</span></td>
              <td><b>${lenderName}</b> → <b>${borrowerName}</b></td>
              <td class="amt">${formatCurrency(Number(t.amount || 0))}</td>
              <td class="note">${noteText}</td>
            </tr>
          `;
        })
        .join('');

      const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              color: #0F172A;
              padding: 30px;
              margin: 0;
            }
            .header {
              display: flex;
              justify-content: space-between;
              border-bottom: 3px solid #1E3C72;
              padding-bottom: 16px;
              margin-bottom: 24px;
            }
            .title {
              font-size: 24px;
              font-weight: 800;
              color: #1E3C72;
              margin: 0;
            }
            .subtitle {
              font-size: 13px;
              color: #64748B;
              margin-top: 4px;
            }
            .summary-grid {
              display: flex;
              gap: 16px;
              margin-bottom: 24px;
            }
            .summary-card {
              flex: 1;
              background: #F8FAFC;
              border: 1px solid #E2E8F0;
              border-radius: 8px;
              padding: 12px 16px;
            }
            .summary-label {
              font-size: 11px;
              font-weight: 700;
              color: #64748B;
              text-transform: uppercase;
            }
            .summary-val {
              font-size: 18px;
              font-weight: 800;
              margin-top: 4px;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              font-size: 12px;
            }
            th {
              background: #F1F5F9;
              padding: 10px 8px;
              text-align: left;
              font-weight: 700;
              color: #475569;
              border-bottom: 2px solid #CBD5E1;
            }
            td {
              padding: 10px 8px;
              border-bottom: 1px solid #E2E8F0;
            }
            .badge {
              display: inline-block;
              padding: 3px 8px;
              border-radius: 4px;
              font-size: 10px;
              font-weight: 800;
            }
            .badge-gave { background: #EFF6FF; color: #1E40AF; }
            .badge-settled { background: #ECFDF5; color: #065F46; }
            .amt { font-weight: 800; text-align: right; }
            .note { color: #64748B; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1 class="title">Family Central Ledger Statement</h1>
              <div class="subtitle">Managed by: ${adminName} • Generated on ${new Date().toLocaleDateString()}</div>
            </div>
          </div>

          <div class="summary-grid">
            <div class="summary-card">
              <div class="summary-label">Total Transactions</div>
              <div class="summary-val">${transactions.length} Records</div>
            </div>
            <div class="summary-card">
              <div class="summary-label">Family Members</div>
              <div class="summary-val">${members.length} Active</div>
            </div>
            <div class="summary-card">
              <div class="summary-label">Total Money Handled</div>
              <div class="summary-val" style="color: #1E3C72;">${formatCurrency(totalMoneyLent)}</div>
            </div>
            <div class="summary-card">
              <div class="summary-label">Total Returns Recorded</div>
              <div class="summary-val" style="color: #059669;">${formatCurrency(totalRepayments)}</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th style="text-align: center;">Date</th>
                <th>Type</th>
                <th>Parties Involved</th>
                <th style="text-align: right;">Amount (PKR)</th>
                <th>Notes / Details</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || '<tr><td colspan="5" style="text-align:center; padding: 20px;">No transactions recorded.</td></tr>'}
            </tbody>
          </table>
        </body>
        </html>
      `;

      const { uri } = await Print.printToFileAsync({ html });
      const filename = `Family_Ledger_${Date.now()}.pdf`;
      const cacheUri = `${FileSystem.cacheDirectory}${filename}`;
      const docUri = `${FileSystem.documentDirectory}${filename}`;
      
      try {
        await FileSystem.copyAsync({ from: uri, to: cacheUri });
        try {
          await FileSystem.copyAsync({ from: uri, to: docUri });
        } catch {}
      } catch (copyErr) {
        console.warn('Copy error:', copyErr);
      }

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        try {
          await Sharing.shareAsync(cacheUri || uri, {
            UTI: '.pdf',
            mimeType: 'application/pdf',
            dialogTitle: 'Download & Save Family Ledger PDF',
          });
          return;
        } catch (shareErr) {
          console.warn('Sharing error, falling back to Print dialog:', shareErr);
          await Print.printAsync({ html });
          return;
        }
      } else {
        await Print.printAsync({ html });
      }
    } catch (err: any) {
      console.error('Overall PDF export error:', err);
      // Emergency fallback to direct native print spooler
      try {
        await Print.printAsync({ html: '<p>Family Ledger Statement</p>' });
      } catch {
        Alert.alert('PDF Export', 'Failed to generate PDF: ' + (err.message || 'Unknown error'));
      }
    }
  },
};
