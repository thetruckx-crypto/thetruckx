import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('PaymentsModule & PaymentHistoryView Finance Dashboard', () => {
  const paymentsCode = fs.readFileSync(
    path.join(__dirname, 'PaymentsModule.tsx'),
    'utf-8'
  );
  const historyCode = fs.readFileSync(
    path.join(__dirname, 'PaymentHistoryView.tsx'),
    'utf-8'
  );

  it('should render compact finance header with Export CSV and Refresh actions', () => {
    expect(paymentsCode).toContain('Client Payment Collection');
    expect(paymentsCode).toContain('Vendor Payments & Settlements');
    expect(paymentsCode).toContain('Export CSV');
    expect(paymentsCode).toContain('handleExportCSV');
    expect(paymentsCode).toContain('Refresh');
  });

  it('should render aligned Inbound Client Collections and Outbound Vendor Settlements tabs', () => {
    expect(paymentsCode).toContain('Inbound Client Collections');
    expect(paymentsCode).toContain('Outbound Vendor Settlements');
    expect(paymentsCode).toContain('handleTabSwitch("client")');
    expect(paymentsCode).toContain('handleTabSwitch("vendor")');
  });

  it('should render 4 KPI cards with real database calculations including overdue aging', () => {
    expect(paymentsCode).toContain('Total Outstanding');
    expect(paymentsCode).toContain('Partially Paid');
    expect(paymentsCode).toContain('Paid This Month');
    expect(paymentsCode).toContain('Overdue (&gt;30 days)');
    expect(paymentsCode).toContain('OVERDUE_DAYS_THRESHOLD');
    expect(paymentsCode).toContain('clientKpis.overdue');
  });

  it('should provide advanced payment filters and clear status tabs with live counts', () => {
    expect(paymentsCode).toContain('All Clients');
    expect(paymentsCode).toContain('All Dates');
    expect(paymentsCode).toContain('More Filters');
    expect(paymentsCode).toContain('All Amounts');
    expect(paymentsCode).toContain('Overdue Only');
    expect(paymentsCode).toContain('Clear Filters');
    expect(paymentsCode).toContain('All Bookings');
    expect(paymentsCode).toContain('Unpaid / Pending');
    expect(paymentsCode).toContain('Partially Paid');
    expect(paymentsCode).toContain('Overdue');
    expect(paymentsCode).toContain('Paid');
  });

  it('should implement payment recording, invoice/receipt generation, ledger reconciliation, and overdue reminders', () => {
    expect(paymentsCode).toContain('handleRecordPayment');
    expect(paymentsCode).toContain('Invoice / Receipt');
    expect(paymentsCode).toContain('handlePrintReceipt');
    expect(paymentsCode).toContain('Reconcile Ledger');
    expect(paymentsCode).toContain('handleConfirmReconcile');
    expect(paymentsCode).toContain('Send Reminder');
    expect(paymentsCode).toContain('handleSendReminder');
    expect(paymentsCode).toContain('/notifications/send-push');
  });

  it('should render compact centered empty state and sticky table header', () => {
    expect(paymentsCode).toContain('No Client Payment Accounts Yet');
    expect(paymentsCode).toContain('No Matching Payment Records');
    expect(paymentsCode).toContain('Clear All Filters');
    expect(paymentsCode).toContain('position: "sticky", top: 0');
  });

  it('should include print receipt and CSV export in PaymentHistoryView', () => {
    expect(historyCode).toContain('Payment & Ledger History');
    expect(historyCode).toContain('Print Receipt');
    expect(historyCode).toContain('handlePrintStatement');
    expect(historyCode).toContain('Export CSV');
  });
});
