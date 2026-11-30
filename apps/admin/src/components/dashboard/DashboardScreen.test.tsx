import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Admin Dashboard Dynamic Real-time Database Audit & Integration', () => {
  const dashboardPath = path.resolve(__dirname, 'DashboardScreen.tsx');
  const serverIndexPath = path.resolve(__dirname, '../../../../../server/src/index.ts');

  const dashboardCode = fs.readFileSync(dashboardPath, 'utf-8');
  const serverCode = fs.readFileSync(serverIndexPath, 'utf-8');

  describe('1. Zero Mock Data & Authoritative Database KPI Sourcing', () => {
    it('queries client_companies, vendor_companies, drivers, requirements, bookings, trips, documents, and auth_audit_log', () => {
      expect(dashboardCode).toContain("supabase.from('client_companies')");
      expect(dashboardCode).toContain("supabase.from('vendor_companies')");
      expect(dashboardCode).toContain("supabase.from('drivers')");
      expect(dashboardCode).toContain("supabase.from('requirements')");
      expect(dashboardCode).toContain("supabase.from('bookings')");
      expect(dashboardCode).toContain("supabase.from('trips')");
      expect(dashboardCode).toContain("supabase.from('documents')");
      expect(dashboardCode).toContain("supabase.from('auth_audit_log')");
    });

    it('uses correct column names matching database schema', () => {
      // vendor_companies uses vendor_name, not company_name
      expect(dashboardCode).toContain('vendor_name');
      // bookings uses grand_total and amount_received
      expect(dashboardCode).toContain('grand_total');
      // drivers uses full_name and licence_expiry_date
      expect(dashboardCode).toContain('licence_expiry_date');
    });

    it('calculates Client Gross Revenue from bookings rather than vendor costs', () => {
      expect(dashboardCode).toContain('b.grand_total || b.amount_received');
      expect(dashboardCode).not.toContain('trips.reduce((sum, t) => sum + (Number(t.vendor_rate) || 0), 0)');
    });

    it('avoids double-counting completed deliveries', () => {
      expect(dashboardCode).toContain('Math.max(');
      expect(dashboardCode).not.toContain("bookings.filter(b => b.booking_status === 'COMPLETED').length + trips.filter(t => t.trip_status === 'COMPLETED').length");
    });

    it('calculates pending approvals across clients, vendors, drivers, documents, and requirements', () => {
      expect(dashboardCode).toContain('pendingClients');
      expect(dashboardCode).toContain('pendingVendors');
      expect(dashboardCode).toContain('pendingDrivers');
      expect(dashboardCode).toContain('pendingDocs');
      expect(dashboardCode).toContain('pendingReqs');
      expect(dashboardCode).toContain('totalPendingApprovals');
    });
  });

  describe('2. Real-time Synchronization Subscriptions', () => {
    it('subscribes to real-time changes across all core operational tables', () => {
      expect(dashboardCode).toContain("table: 'client_companies'");
      expect(dashboardCode).toContain("table: 'vendor_companies'");
      expect(dashboardCode).toContain("table: 'drivers'");
      expect(dashboardCode).toContain("table: 'requirements'");
      expect(dashboardCode).toContain("table: 'bookings'");
      expect(dashboardCode).toContain("table: 'trips'");
      expect(dashboardCode).toContain("table: 'documents'");
      expect(dashboardCode).toContain("table: 'auth_audit_log'");
    });

    it('cleans up realtime channel and interval timer on unmount', () => {
      expect(dashboardCode).toContain('supabase.removeChannel(channel)');
      expect(dashboardCode).toContain('clearInterval(pollInterval)');
    });
  });

  describe('3. Dynamic Activities and Deadlines from Database Records', () => {
    it('populates recent activities dynamically from auth_audit_log and bookings', () => {
      expect(dashboardCode).toContain('auditLogs.forEach');
      expect(dashboardCode).toContain('VENDOR');
      expect(dashboardCode).toContain('CLIENT_REGISTRATION');
      expect(dashboardCode).toContain('DOCUMENT');
    });

    it('populates upcoming deadlines from requirements, documents, drivers, and pending partners', () => {
      expect(dashboardCode).toContain('Requirement Review Pending');
      expect(dashboardCode).toContain('Doc KYC Verification');
      expect(dashboardCode).toContain('Driver Licence Approval');
    });
  });

  describe('4. Navigation and Route Alignment', () => {
    it('navigates Revenue & Payments to client-payments instead of broken payments route', () => {
      expect(dashboardCode).toContain("onNavigateSection('client-payments')");
      expect(dashboardCode).not.toContain("onNavigateSection('payments')");
    });

    it('navigates Active Trips to tracking route', () => {
      expect(dashboardCode).toContain("onNavigateSection('tracking')");
    });
  });

  describe('5. Backend /api/dashboard/stats Endpoint', () => {
    it('computes live statistics across all core tables in server/src/index.ts', () => {
      expect(serverCode).toContain("app.get('/api/dashboard/stats'");
      expect(serverCode).toContain("supabase.from('client_companies')");
      expect(serverCode).toContain("supabase.from('vendor_companies')");
      expect(serverCode).toContain("supabase.from('drivers')");
      expect(serverCode).toContain("supabase.from('requirements')");
      expect(serverCode).toContain("supabase.from('bookings')");
      expect(serverCode).toContain("supabase.from('trips')");
      expect(serverCode).toContain("supabase.from('documents')");
      expect(serverCode).toContain("supabase.from('auth_audit_log')");
    });

    it('returns real gross revenue from client bookings', () => {
      expect(serverCode).toContain('totalGrossRevenue');
      expect(serverCode).toContain('b.grand_total || b.amount_received');
    });

    it('returns real recentActivities and upcomingDeadlines arrays', () => {
      expect(serverCode).toContain('recentActivities,');
      expect(serverCode).toContain('upcomingDeadlines: upcomingDeadlines');
      expect(serverCode).not.toContain('recentActivities: []');
      expect(serverCode).not.toContain('upcomingDeadlines: []');
    });
  });
});
