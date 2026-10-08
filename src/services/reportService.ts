import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { exportService } from './exportService';

export interface ReportFilters {
  month: number | 'ALL';
  year: number;
  personId?: string | 'ALL';
  type?: 'ALL' | 'GIVEN' | 'TAKEN';
}

export const reportService = {
  generateLedgerReport: async (filters: ReportFilters) => {
    try {
      const html = `
        <html>
          <body style="font-family: sans-serif; padding: 30px;">
            <h1>Hisab Kitab - Ledger Summary</h1>
            <p>Generated on ${new Date().toLocaleDateString()}</p>
          </body>
        </html>
      `;
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri, {
        UTI: '.pdf',
        mimeType: 'application/pdf',
      });
    } catch (err) {
      console.error('Report error', err);
    }
  },
};
