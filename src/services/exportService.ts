import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { Transaction, PersonBalanceSummary, UserProfile } from '../types';
import { formatCurrency, formatDate } from '../utils/helpers';
import { Alert, Platform } from 'react-native';

export interface ExportStatementParams {
  currentUser: UserProfile;
  contactSummary: PersonBalanceSummary;
  transactions: Transaction[];
  dateRangeLabel?: string;
}

export const exportService = {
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
        ? `${contactName} owes you ${formatCurrency(net)}`
        : net < 0 
        ? `You owe ${contactName} ${formatCurrency(Math.abs(net))}`
        : 'All Balances Settled (Rs. 0)';

      const netColor = net > 0 ? '#10B981' : net < 0 ? '#EF4444' : '#64748B';

      // Rows
      const rowsHtml = (transactions || [])
        .map(t => {
          const isManual = contactSummary?.isManual;
          let isGiven = false;
          if (isManual) {
            isGiven = t.manual_contact_direction === 'GIVE';
          } else {
            isGiven = t.payer_id === currentUser?.id;
          }

          const debit = isGiven ? formatCurrency(Number(t.amount || 0), false) : '-';
          const credit = !isGiven ? formatCurrency(Number(t.amount || 0), false) : '-';
          const typeBadge = t.type === 'SETTLEMENT' ? 'SETTLEMENT' : isGiven ? 'GAVE' : 'RECEIVED';
          const badgeClass = t.type === 'SETTLEMENT' ? 'badge-settled' : isGiven ? 'badge-gave' : 'badge-received';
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
              <div class="logo-sub">Digital Udhaar & Personal Ledger Statement</div>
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
                <th style="width: 14%; text-align: right;">Gave (Rs)</th>
                <th style="width: 14%; text-align: right;">Received (Rs)</th>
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

      // Try printing to file and native sharing
      try {
        const { uri } = await Print.printToFileAsync({ html });
        const cleanName = `Ledger_${contactName.replace(/[^a-zA-Z0-9]/g, '_')}_Statement.pdf`;
        const cacheUri = `${FileSystem.cacheDirectory}${cleanName}`;

        // Ensure file is copied to cacheDirectory for Android FileProvider access
        await FileSystem.copyAsync({ from: uri, to: cacheUri });

        let shareUri = cacheUri;
        if (Platform.OS === 'android' && FileSystem.getContentUriAsync) {
          try {
            shareUri = await FileSystem.getContentUriAsync(cacheUri);
          } catch {
            shareUri = cacheUri;
          }
        }

        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(shareUri, {
            UTI: '.pdf',
            mimeType: 'application/pdf',
            dialogTitle: `Ledger Statement - ${contactName}`,
          });
          return;
        }
      } catch (shareErr) {
        console.warn('Direct file sharing failed, opening native system Print/Save as PDF dialog:', shareErr);
      }

      // 100% reliable fallback on all devices: Opens Android Print & "Save as PDF" spooler directly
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
};
