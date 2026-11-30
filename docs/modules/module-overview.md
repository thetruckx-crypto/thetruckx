# Module Overview

## Admin Portal Sidebar Workflow (5 Groups)

1. **OVERVIEW**
   - `Dashboard` (`components/dashboard/DashboardScreen.tsx`): Live KPIs, pending actions, and quick navigation.
2. **DEMAND & BOOKINGS**
   - `Clients` (`components/clients/`): B2B client directory, KYC review, creation, and profiles.
   - `Requirements & RFQs` (`components/requirements/`): Inbound client transport requirements and RFQ dispatch.
   - `Quotations & Pricing` (`components/pricing/`, `components/quotations/`): Lane pricing, margin engine, and client proposals.
   - `Bookings & Trips` (`components/bookings/`): Booking confirmations, fleet/driver assignment, and lifecycle tracking.
   - `Client Payments` (`components/payments/`): Client invoicing and payment tracking.
3. **SUPPLY & VERIFICATION**
   - `Vendors` (`components/vendors/VendorDirectory.tsx`, `VendorProfile.tsx`): Transporter directory and profiles.
   - `Document Verification` (`components/vendors/VendorDocumentApprovals.tsx`): Vendor-centric grouped KYC/Company/Bank/Vehicle/Driver document workspace.
   - `Vendor Onboarding` (`components/vendors/VendorVerificationRequests.tsx`): Multi-step vendor onboarding approvals.
   - `Sourcing & Quotes` (`components/quotations/`): Vendor RFQ bidding and rate comparison.
   - `Vehicles` (`components/fleet/`): Shared vehicle master directory, compliance, and tie-ups.
   - `Drivers` (`components/drivers/`): Driver verification queue and DL audit.
   - `Vendor Settlements` (`components/payments/`): Transporter payouts and settlements.
4. **TRIP EXECUTION**
   - `Pre-Trip Clearance` (`components/documents/`): Gate passes, transit permits, and pre-trip checks.
   - `Trip Tracking` (`components/tracking/`): Live GPS telemetry and milestone timeline.
   - `Weighbridge & Bills` (`components/weighbridge/`): Tare/gross weight slips and tolerance checks.
   - `POD & Closure` (`components/pod/`): Proof of Delivery verification and trip closure.
   - `Communications` (`components/communications/`): Operational messaging.
5. **REPORTS & SYSTEM**
   - `Reports & Analytics` (`components/reports/`): Operational and commercial reports.
   - `Users & Roles` (`components/superadmin/SuperAdminModules.tsx` -> `AdminUserManagement`): Admin staff management (Super Admin only).
   - `System Settings` (`components/settings/`): Platform parameters and hub configuration (Super Admin only).
