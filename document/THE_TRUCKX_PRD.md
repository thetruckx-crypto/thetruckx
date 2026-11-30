# THE TRUCKX (NECL) — Product Requirements Document (PRD)

**Product Title**: THE TRUCKX (Commercial Freight & Logistics Network)  
**Operating Entity**: North Eastern Carriers Logistics (NECL)  
**Document Version**: 2.0 (Complete Codebase & Workflow Specification)  
**Last Updated**: 2026-11-30  
**Scope**: Admin Web Portal (`apps/admin`), Universal Mobile App (`apps/mobile`), Backend Express API (`server`), and Supabase PostgreSQL Database (`database`).

---

## Table of Contents

1. [Executive Summary & Business Objectives](#1-executive-summary--business-objectives)
2. [System Architecture & Technology Stack](#2-system-architecture--technology-stack)
3. [User Personas & Role-Based Access Control (RBAC)](#3-user-personas--role-based-access-control-rbac)
4. [Master End-to-End Business Lifecycle (16-Step Flow)](#4-master-end-to-end-business-lifecycle-16-step-flow)
5. [Detailed Functional Module Specifications](#5-detailed-functional-module-specifications)
   - [5.1 Authentication, OTP & Session Management](#51-authentication-otp--session-management)
   - [5.2 Client Onboarding, KYC & Admin Approval](#52-client-onboarding-kyc--admin-approval)
   - [5.3 Vendor (Transporter) 11-Step Onboarding & Regional Hubs](#53-vendor-transporter-11-step-onboarding--regional-hubs)
   - [5.4 Shared Fleet Master & Vehicle Tie-Up Verification](#54-shared-fleet-master--vehicle-tie-up-verification)
   - [5.5 Driver Onboarding & License Audit](#55-driver-onboarding--license-audit)
   - [5.6 Admin Registration Drafts](#56-admin-registration-drafts)
   - [5.7 Freight Requirements Creation & Admin Review](#57-freight-requirements-creation--admin-review)
   - [5.8 Vendor Sourcing, RFQ Dispatch & Isolated Bidding](#58-vendor-sourcing-rfq-dispatch--isolated-bidding)
   - [5.9 Commercial Margin Engine & Client Quotation Generation](#59-commercial-margin-engine--client-quotation-generation)
   - [5.10 Quotation Acceptance, Booking Creation & Emergency Bypass](#510-quotation-acceptance-booking-creation--emergency-bypass)
   - [5.11 Fleet Allocation, Conflict Guards & Trip Generation](#511-fleet-allocation-conflict-guards--trip-generation)
   - [5.12 Driver Dispatch, Digital LR & 12-Digit e-Waybill](#512-driver-dispatch-digital-lr--12-digit-e-waybill)
   - [5.13 Real-Time GPS Tracking, Geofencing & Milestones](#513-real-time-gps-tracking-geofencing--milestones)
   - [5.14 Weighbridge Operations & 0.2 MT Tolerance Compliance](#514-weighbridge-operations--02-mt-tolerance-compliance)
   - [5.15 Electronic Proof of Delivery (e-POD) & Document Clearance](#515-electronic-proof-of-delivery-e-pod--document-clearance)
   - [5.16 Damage, Shortage & Demurrage Claims Gate](#516-damage-shortage--demurrage-claims-gate)
   - [5.17 Client GST Invoicing & Receivables](#517-client-gst-invoicing--receivables)
   - [5.18 Transporter Payout Settlement & Section 194C TDS Engine](#518-transporter-payout-settlement--section-194c-tds-engine)
   - [5.19 In-Transit Exceptions, Push Notifications & Communications](#519-in-transit-exceptions-push-notifications--communications)
   - [5.20 Super Admin Governance, Global Search & Audit Logs](#520-super-admin-governance-global-search--audit-logs)
6. [Application Module & Screen Inventory](#6-application-module--screen-inventory)
7. [Backend REST API Inventory (`server/src/index.ts`)](#7-backend-rest-api-inventory-serversrcindexts)
8. [Database Architecture & Relational Schema](#8-database-architecture--relational-schema)
9. [Commercial Confidentiality & Security Isolation Matrix](#9-commercial-confidentiality--security-isolation-matrix)

---

## 1. Executive Summary & Business Objectives

### 1.1 Product Vision
**THE TRUCKX** (operated by **NECL**) is a B2B commercial freight brokerage, digital logistics execution, and fleet management platform built for Northeast India and national freight corridors. It connects **Enterprise Clients (Consignors)**, **Commercial Transporters (Vendors)**, and **Commercial Drivers** under the centralized operational and financial governance of **NECL Operations & Super Admin** teams.

### 1.2 Core Business Objectives
1. **Digitized Freight Brokerage**: Replace manual phone-based freight sourcing with structured RFQs, competitive vendor bidding, automated margin calculation, and auditable bookings.
2. **Zero Price Leakage (Commercial Isolation)**:
   - Clients never see `vendor_base_cost`, `admin_margin`, or competing vendor bids.
   - Vendors never see client-facing grand totals or platform margins.
   - Drivers have zero visibility into freight pricing, invoices, or payouts.
3. **Statutory Indian Tax & Transport Compliance**:
   - Automated **GST** computation (Intrastate `9% CGST + 9% SGST` vs. Interstate `18% IGST`).
   - Automated **Section 194C TDS** calculation (`1%` Individual/HUF, `2%` Company/Firm, `20%` Section 206AA penal rate for missing/invalid PAN).
   - Mandatory **12-digit e-Waybill** validation and **Digital Lorry Receipt (LR)** generation.
4. **Operational Control & Settlement Integrity**:
   - Haversine geofencing (`< 1.0 km`) for automated pickup/delivery gate status transitions.
   - Weighbridge net-weight tolerance enforcement (`0.2 MT` / `0.5%`).
   - Consignee-stamped e-POD verification and an active Claims Gate that blocks trip closure (`COMPLETED`) until disputes are resolved.

---

## 2. System Architecture & Technology Stack

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              CLIENT INTERFACES                                  │
├───────────────────────────────────┬─────────────────────────────────────────────┤
│      ADMIN OPERATIONS PORTAL      │          UNIVERSAL MOBILE APP               │
│   (React 18.3, Vite 6, TS 5.7)    │    (React Native 0.74, Expo 51, TS 5.3)     │
│   • Operations & Compliance       │    • B2B Clients (Consignors)               │
│   • Margin & Commercial Pricing   │    • Transporters (Vendors)                 │
│   • Tracking, POD & Settlements   │    • Commercial Drivers (Pilots)            │
└─────────────────┬─────────────────┴──────────────────────┬──────────────────────┘
                  │                                        │
                  ▼                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                          BACKEND EXPRESS API ENGINE                             │
│                     (Node.js, Express 4.21, TypeScript 5.7)                     │
│  • JWT Auth & RBAC Middleware     • Margin, GST & Section 194C TDS Engine       │
│  • Custom 6-Digit OTP Engine      • Haversine Geofencing & Mileage Telemetry    │
│  • Idempotency Guards             • FCM Push Notification Dispatcher            │
└─────────────────────────────────────┬───────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                           DATA & PERSISTENCE LAYER                              │
│                    (Supabase PostgreSQL 15 + Prisma 5.22)                       │
│  • 32+ Sequential SQL Migrations  • Row-Level Security (RLS) Policies           │
│  • Supabase Storage Buckets       • Realtime Subscriptions & Audit Logs         │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### 2.1 Component Breakdown
| Layer | Location | Key Technologies | Purpose |
| :--- | :--- | :--- | :--- |
| **Admin Web Portal** | `apps/admin` | React 18, Vite 6, TypeScript, React Router, TailwindCSS, Lucide, Supabase JS | Centralized command center for approvals, RFQs, pricing, dispatch, tracking, weighbridge, POD, invoicing, and settlements. |
| **Universal Mobile App** | `apps/mobile` | React Native 0.74, Expo SDK 51, TypeScript, React Navigation 6, Expo Camera/ImagePicker | Role-switching mobile application for Clients, Vendors, and Drivers. |
| **Backend Server** | `server` | Node.js, Express 4.21, TypeScript, Prisma 5.22, Supabase Admin Client, FCM | Secured business logic API, OTP verification, trip generation, LR/e-Waybill, geofencing, invoicing, and payouts. |
| **Database & Migrations** | `database` | PostgreSQL 15 (Supabase), 32 SQL migrations, Storage (`documents`, `kyc`, `pod`, `slips`) | Relational persistence, atomic ID sequences, RLS isolation, and immutable audit trails. |

---

## 3. User Personas & Role-Based Access Control (RBAC)

| Role | Interface | Auth Method | Core Responsibilities |
| :--- | :--- | :--- | :--- |
| **SUPER_ADMIN** | Admin Web Portal | Email + Password + 2FA | Full governance: manage admin staff & per-module permissions, emergency direct booking bypass, financial reconciliation, and immutable audit logs. |
| **ADMIN** | Admin Web Portal | Email + Password | Audit Client/Vendor/Driver KYC, review freight requirements, dispatch RFQs, build client quotes with margins, verify PODs/weighbridge slips, resolve claims, and process invoices/payouts. |
| **CLIENT** | Mobile App | Phone + 6-digit OTP | Enterprise onboarding, post freight requirements, compare sanitized quotes, accept quotes into bookings, track live shipments, view/download Digital LRs, e-PODs, and GST invoices. |
| **VENDOR** | Mobile App | Phone + 6-digit OTP | 11-step transporter onboarding, manage vehicles & tie-up proofs, manage drivers, respond to lane RFQs with bids, assign approved vehicles/drivers to awarded bookings, and track payouts. |
| **DRIVER** | Mobile App | Phone + 6-digit OTP | Registration with DL details, acknowledge trip dispatches, transmit GPS pings, record loading/unloading weighments, report in-transit exceptions, and capture consignee-stamped e-PODs. |

---

## 4. Master End-to-End Business Lifecycle (16-Step Flow)

```mermaid
sequenceDiagram
    autonumber
    actor C as B2B Client
    actor A as NECL Admin
    actor V as Transporter (Vendor)
    actor D as Driver
    participant S as Server / Supabase DB

    Note over C,A: Phase 1 — Onboarding & KYC
    C->>S: Register Company & Upload KYC (PAN, GSTIN)
    A->>S: Review & Approve Client (Upsert client_users, Status: ACTIVE)
    V->>S: Complete 11-Step Registration + Regional Hubs + Fleet/Drivers
    A->>S: Verify Compliance & Approve Vendor / Vehicles / Drivers

    Note over C,V: Phase 2 — Requirement & Sourcing
    C->>S: Post Freight Requirement (REQ-YYYYMMDD-####)
    A->>S: Review Requirement & Dispatch RFQs to Hub-Matched Vendors
    V->>S: Submit Isolated Rate Bid (vendor_quotations)

    Note over A,C: Phase 3 — Margin Engine & Booking
    A->>S: Select Winning Bid, Apply Margin + GST -> Client Quote
    C->>S: Accept Quote -> Generate Booking (BOOK-YYYYMMDD-####) & Supersede Others

    Note over V,D: Phase 4 — Fleet Allocation & Dispatch
    V->>S: Assign Verified Vehicle & Licensed Driver (Conflict Guard Check)
    S->>S: Generate Trip (TRP-YYYYMMDD-####)
    A->>S: Generate Digital LR (LR-YYYYMMDD-####) & Link 12-Digit e-Waybill
    D->>S: Acknowledge Dispatch -> DISPATCHED

    Note over D,A: Phase 5 — Transit, Weighbridge & e-POD
    D->>S: Send GPS Pings -> Geofence (<1.0 km) Auto-Transitions (AT_LOADING / AT_UNLOADING)
    D->>S: Submit Loading & Unloading Weighments (0.2 MT Tolerance Check)
    D->>S: Upload Stamped e-POD & Receiver Details
    A->>S: Verify e-POD & Resolve Any Claims (CLM-YYYYMMDD-####) -> COMPLETED

    Note over A,V: Phase 6 — Invoicing & Settlement
    A->>S: Generate Client GST Invoice (INV-YYYYMMDD-####) & Record Payment UTR
    A->>S: Generate Transporter Payout (Section 194C TDS) & Record Disbursal UTR
```

### Standard Entity ID Formats
| Entity | ID Format | Example |
| :--- | :--- | :--- |
| Client | `TRUCKX-CL-YYYYMMDD-######` | `TRUCKX-CL-20261120-247209` |
| Vendor | `TRUCKX-VN-YYYYMMDD-######` | `TRUCKX-VN-20261120-104812` |
| Driver | `TRUCKX-DR-YYYYMMDD-######` | `TRUCKX-DR-20261120-339104` |
| Requirement | `REQ-YYYYMMDD-####` | `REQ-20261120-0001` |
| Booking | `BOOK-YYYYMMDD-####` | `BOOK-20261120-0001` |
| Trip | `TRP-YYYYMMDD-####` | `TRP-20261120-0001` |
| Digital LR | `LR-YYYYMMDD-####` | `LR-20261120-0001` |
| Claim | `CLM-YYYYMMDD-####` | `CLM-20261120-0001` |
| Client Invoice | `INV-YYYYMMDD-####` | `INV-20261120-0001` |

---

## 5. Detailed Functional Module Specifications

### 5.1 Authentication, OTP & Session Management
- **Admin Web Login**: Email + password validated via `/api/auth/admin-login`, issuing JWT tokens, with optional 2FA (`TwoFactorScreen.tsx`) and permission hydration (`/api/admin/current-user-permissions`).
- **Mobile Passwordless OTP**:
  - Endpoint `/api/auth/send-otp` generates a 6-digit OTP stored in `otp_verifications` with **300-second TTL** and **max 3 verification attempts**.
  - Endpoint `/api/auth/verify-otp` enforces anti-replay (`is_verified = true` invalidates reuse).
- **Client Login Lookup & Self-Healing Fallback** (`apps/mobile/src/services/authService.ts` & `server/src/index.ts`):
  - Checks `client_users` by normalized phone number; if not found, falls back to `client_companies.company_phone`.
  - Automatically provisions/links the `client_users` record for approved companies so approved clients can always sign in without hitting false `"Not Registered"` errors.
- **Mobile RLS Session Reliability** (`apps/mobile/src/supabase.ts`):
  - `ensureMobileSession()` prioritizes authenticated system credentials (`admin@necl.com`) over unprivileged anonymous sessions, preventing RLS (`42501`) failures during mobile registration writes.
  - `vendorService.ts` and `driverService.ts` include automatic `42501` catch-and-retry recovery.

### 5.2 Client Onboarding, KYC & Admin Approval
- **Mobile 5-Step Flow**:
  1. `ClientProfileSetupScreen`: Company name, trade name, contact person, phone, email.
  2. `ClientBusinessDetailsScreen`: Registered address, city, state, PIN code, GSTIN/PAN.
  3. `ClientDocumentUploadScreen`: Upload PAN, GSTIN Certificate, and Incorporation/Partnership Deed to `kyc` bucket.
  4. `ClientRegistrationReviewScreen`: Review all details before submission.
  5. `ClientRegistrationConfirmationScreen`: Submits registration (`PENDING_APPROVAL`).
- **Admin Verification (`ClientDirectory.tsx`, `ClientProfile.tsx`)**:
  - Super Admin / Operations Admin inspects KYC documents and approves or rejects (`/api/auth/admin-review-client`).
  - Approval sets `client_companies` to `APPROVED`/`ACTIVE` and executes an **active `upsert`** on `client_users` (`is_primary_contact: true`, `status: 'APPROVED'`).

### 5.3 Vendor (Transporter) 11-Step Onboarding & Regional Hubs
- **Mobile Onboarding Screens (`apps/mobile/src/screens/vendor/registration/`)**:
  1. `VendorRegistrationScreen` (Entry & Basics)
  2. `VendorBusinessInfoScreen` (Entity type, PAN, GSTIN)
  3. `VendorAddressContactScreen` (Head office & contact details)
  4. `VendorOperatingLocationsScreen` (Regional Hub subscriptions: Guwahati, Siliguri, Shillong, Dimapur, Agartala, Dibrugarh, Jorhat, Tezpur, Imphal, Aizawl)
  5. `VendorFleetInfoScreen` (Fleet size & truck classes)
  6. `VendorTransportServicesScreen` (FTL, PTL, Express, ODC capabilities)
  7. `VendorDocumentUploadScreen` (PAN, GSTIN, Cancelled Cheque, Association Cert)
  8. `VendorApplicationReviewScreen` (Final pre-submit verification)
  9. `VendorSubmissionConfirmationScreen` (Persists to `vendor_companies` with `PENDING` status)
  10. `VendorVerificationStatusScreen` (Live KYC audit status)
  11. `VendorDocumentCorrectionScreen` (Re-upload rejected documents)
- **Regional Hubs Management**: Admin manages master hubs via `/api/regional-hubs` (`GET`, `POST`, `PUT`, `DELETE`).

### 5.4 Shared Fleet Master & Vehicle Tie-Up Verification
- **Unified Vehicle Registry (`vehicles`)**: Prevents duplicate registration numbers across transporters; tracks vehicle class (`32FT MXL`, `32FT SXL`, `20FT`, `40FT Trailer`, etc.), rated capacity (MT), and compliance expiry dates (RC, Insurance, Fitness, Permit).
- **Vendor-Vehicle Tie-Up (`vendor_vehicle_links`)**: Links leased or attached vehicles to transporters. If the RC owner differs from the vendor entity, a **Tie-Up Proof / Authorization Letter** is required and verified by Admin before `eligible_for_operations = true`.

### 5.5 Driver Onboarding & License Audit
- **Mobile Screens (`apps/mobile/src/screens/driver/registration/`)**:
  - Captures driver personal info, emergency contact, Commercial Driving License (DL) number, DL expiry date, primary vendor association (`primary_vendor_id`), and DL front/back photos.
  - Supports both streamlined single-screen (`DriverRegistrationScreen`) and guided multi-step flows, plus `DriverDocumentCorrectionScreen` for rejected docs.
- **Compliance Gate**: Drivers with expired DLs or `PENDING`/`REJECTED` verification cannot be assigned to trips.

### 5.6 Admin Registration Drafts
- Admins can save incomplete Client, Vendor, or Driver onboarding forms in `admin_registration_drafts` (`/api/admin/drafts`), resume them later, or convert them to completed registrations (`/api/admin/drafts/:id/complete`).

### 5.7 Freight Requirements Creation & Admin Review
- **Client 5-Step Posting Flow (`apps/mobile/src/screens/client/requirements/`)**:
  1. `CreateTransportRequirementScreen` (Route, origin/destination PINs, loading datetime)
  2. `CargoDetailsScreen` (Material category, packaging type, quantity, unit `MT`/`KG`/`PIECES`/`BOXES`/`PALLETS`/`LITERS`, required truck capacity)
  3. `PickupDeliveryDetailsScreen` (Consignor/consignee gate contacts)
  4. `RequirementReviewScreen` (Summary & special instructions)
  5. `RequirementConfirmationScreen` (Generates `REQ-YYYYMMDD-####`)
- **Admin Review (`RequirementsModule.tsx`)**: Admin validates load feasibility, requests corrections if needed (`CORRECTIONS_REQUESTED`), or approves for sourcing (`UNDER_REVIEW`).

### 5.8 Vendor Sourcing, RFQ Dispatch & Isolated Bidding
- **Hub-Based RFQ Fan-Out**: Admin batches and dispatches `vendor_requests` to approved transporters covering the origin/destination regional hubs with a bidding deadline (default +48h).
- **Isolated Bidding (`apps/mobile/src/screens/vendor/rfqs/`)**:
  - Vendors only see RFQs assigned to them.
  - Vendors submit bids (`/api/vendor/submit-quotation`) with proposed rate, vehicle, driver, and transit ETA, or decline with a structured reason.
  - Submissions after deadline are rejected (`DEADLINE_EXPIRED`).

### 5.9 Commercial Margin Engine & Client Quotation Generation
- **Admin Rate Comparison (`VendorQuotationsModule.tsx` & `PricingModule.tsx`)**:
  - Side-by-side comparison of vendor bids (`vendor_base_cost`).
  - Admin applies NECL margin (percentage `%` or fixed `₹`) and optional accessorial surcharges (detention, tarpaulin, tolls):
    $$\text{Taxable Subtotal} = \text{Vendor Base Cost} + \text{Admin Margin} + \text{Billable Surcharges}$$
  - **GST Engine**:
    - Intrastate (same state): `9% CGST + 9% SGST`
    - Interstate (cross-state): `18% IGST`
    $$\text{Grand Total} = \text{Taxable Subtotal} + \text{GST Amount}$$
  - Quotes are issued via `/api/pricing/create-client-quote` with `validity_expires_at` and optional margin override (`/api/pricing/override-margin`).

### 5.10 Quotation Acceptance, Booking Creation & Emergency Bypass
- **Client Acceptance (`QuotationDetailsScreen.tsx`, `/api/client/quotes/:quoteId/accept`)**:
  - Atomically sets the chosen quote to `ACCEPTED`, marks competing quotes for the requirement as `SUPERSEDED`, updates requirement status to `BOOKED`, and creates `BOOK-YYYYMMDD-####`.
  - Clients can also reject quotes (`/api/client/quotes/:quoteId/reject`).
- **Super Admin Emergency Direct Booking**:
  - `/api/bookings/emergency-direct-create` allows Super Admin to create a confirmed booking directly without RFQ bidding, requiring an executive justification ($\ge 10$ chars) logged to the audit trail.

### 5.11 Fleet Allocation, Conflict Guards & Trip Generation
- **Trip Initialization (`/api/trips/generate-from-booking`)**: Idempotent endpoint creating `TRP-YYYYMMDD-####` from a confirmed booking.
- **Vehicle & Driver Assignment (`/api/trips/:tripId/assign`, `VendorAssignVehicleScreen.tsx`, `VendorAssignDriverScreen.tsx`)**:
  - Verifies vehicle belongs to the awarded vendor (`vendor_vehicle_links`) and `eligible_for_operations = true`.
  - Verifies driver belongs to the awarded vendor (`DRIVER_VENDOR_MISMATCH` guard) and holds a valid, unexpired DL.
  - **Double-Dispatch Conflict Guard (HTTP 409)**: Blocks assigning any vehicle or driver currently active in `DISPATCHED`, `AT_LOADING`, `IN_TRANSIT`, or `AT_UNLOADING` trips.

### 5.12 Driver Dispatch, Digital LR & 12-Digit e-Waybill
- **Dispatch Acknowledgment (`/api/driver/trips/:tripId/acknowledge-dispatch`)**: Transitions trip from `LORRY_ASSIGNED` to `DISPATCHED`.
- **Digital Lorry Receipt (`/api/trips/:tripId/generate-lr`)**: Idempotently generates `LR-YYYYMMDD-####` containing consignor, consignee, route, vehicle, driver, cargo weight, and value, stored under `TRIP` / `DIGITAL_LR`.
- **12-Digit e-Waybill (`/api/trips/:tripId/link-ewaybill`)**: Strictly validates `^\d{12}$` format before linking to the trip.

### 5.13 Real-Time GPS Tracking, Geofencing & Milestones
- **Telemetry Ingestion (`/api/trips/:tripId/location-ping`)**: Records `lat`, `lng`, `speed`, `heading`, and updates `trip_location_logs` and cached trip coordinates.
- **Haversine Geofence Engine (`/api/trips/:tripId/geofence-check`)**:
  - Uses $1.0\text{ km}$ radius around origin and destination coordinates:
    - Entering pickup geofence: `DISPATCHED` $\to$ `AT_LOADING` (`GEOFENCE_ENTER_PICKUP`).
    - Entering delivery geofence: `IN_TRANSIT` $\to$ `AT_UNLOADING` (`GEOFENCE_ENTER_DESTINATION`).
- **Strict State Machine (`/api/trips/:tripId/milestone`)**:
  `LORRY_ASSIGNED` $\to$ `DISPATCHED` $\to$ `AT_LOADING` $\to$ `IN_TRANSIT` $\to$ `AT_UNLOADING` $\to$ `DELIVERED` $\to$ `COMPLETED`.

### 5.14 Weighbridge Operations & 0.2 MT Tolerance Compliance
- **Weighments (`/api/trips/:tripId/weighbridge`, `WeighbridgeModule`)**:
  - Captures Loading and Unloading Gross Weight, Tare Weight, Net Weight ($\text{Gross} - \text{Tare}$), and weighbridge slip photo.
  - **Tolerance Rule**: Compares $|\text{Net}_{\text{Loading}} - \text{Net}_{\text{Unloading}}|$ against **0.2 MT (200 kg)** (or 0.5%).
    - Within tolerance $\to$ `TOLERANCE_ACCEPTED`.
    - Exceeds tolerance $\to$ `DISCREPANCY` and flags trip `has_weight_discrepancy = true`.

### 5.15 Electronic Proof of Delivery (e-POD) & Document Clearance
- **Driver Upload (`DriverPodUploadScreen.tsx`, `POST /api/trips/:tripId/pod`)**: Uploads physical consignee-stamped POD photo, receiver name, delivery condition (`CLEAN`, `DAMAGED`, `SHORTAGE`), stamp confirmation, and remarks.
- **Admin Verification (`PODModule.tsx`, `POST /api/trips/:tripId/pod/review`)**: Admin verifies signature/stamp legibility (`VERIFIED`) or rejects with mandatory `rejectionReason`.

### 5.16 Damage, Shortage & Demurrage Claims Gate
- **Claim Filing (`POST /api/trips/:tripId/claims`)**: Generates `CLM-YYYYMMDD-####` with type (`DAMAGE`, `SHORTAGE`, `DELAY_PENALTY`), claimed amount, description, and evidence.
- **Completion Gate**: Trips with unresolved claims (`has_active_claims = true`) remain locked at `DELIVERED` and **cannot transition to `COMPLETED`** until resolved via `POST /api/claims/:claimId/resolve`.

### 5.17 Client GST Invoicing & Receivables
- **Invoice Generation (`POST /api/invoices/client/generate`)**: Idempotent generation of `INV-YYYYMMDD-####` with Net-30 due date, sanitized client freight + accessorials + GST (CGST+SGST or IGST).
- **Payment Recording (`POST /api/invoices/client/:invoiceId/record-payment`)**: Captures NEFT/RTGS/IMPS UTR reference and transitions status `ISSUED` $\to$ `PARTIALLY_PAID` $\to$ `PAID`, syncing booking payment status.

### 5.18 Transporter Payout Settlement & Section 194C TDS Engine
- **Payout Generation (`POST /api/payouts/transporter/generate`)**:
  - Computes **Section 194C TDS** from Vendor PAN 4th character:
    - `'P'` (Individual / Sole Proprietor / HUF): **1.0% TDS**
    - `'C'`, `'F'`, `'T'` (Company / Firm / Trust): **2.0% TDS**
    - Missing / Invalid / Unverified PAN (**Section 206AA**): **20.0% TDS**
  - Net Payable calculation:
    $$\text{Net Payable} = \text{Gross Vendor Rate} - \text{TDS Amount} - \text{Advances} - \text{Claim Penalties} - \text{Other Deductions}$$
- **Disbursal (`POST /api/payouts/transporter/:payoutId/record-disbursal`)**: Records bank UTR and marks payout `DISBURSED`.
- **Reconciliation (`GET /api/finance/reconciliation`)**: Consolidated ledger view for Super Admin / Finance.

### 5.19 In-Transit Exceptions, Push Notifications & Communications
- **Exceptions (`apps/admin/src/components/exceptions/`)**: Handles breakdowns, accidents, road blockages, weather delays, and police interceptions.
- **Push Notifications (FCM)**: Device token registration (`/api/notifications/register-token`), push dispatch (`/api/notifications/send-push`), in-app notifications drawer (`NotificationsDrawer.tsx`), and read-state tracking.
- **Communications (`apps/admin/src/components/communications/`)**: Role-isolated chat threads between Admin and Client/Vendor/Driver.

### 5.20 Super Admin Governance, Global Search & Audit Logs
- **User & RBAC Management (`apps/admin/src/components/superadmin/`)**: Create/deactivate admin users and configure module-level permissions.
- **Global Search (`GlobalSearchModal.tsx`, `/api/search`)**: Instant search across clients, vendors, vehicles, drivers, requirements, quotes, bookings, and trips.
- **Immutable Audit Logs (`/api/admin/audit-logs`)**: Records actor, role, action, entity, before/after state, and timestamp.

---

## 6. Application Module & Screen Inventory

### 6.1 Admin Web Portal (`apps/admin/src/components/`)
| Folder / Component | Functional Scope |
| :--- | :--- |
| `DashboardScreen.tsx`, `GlobalSearchModal.tsx`, `NotificationsDrawer.tsx` | KPI overview, global search, notification center |
| `LoginScreen.tsx`, `TwoFactorScreen.tsx` | Admin authentication & 2FA |
| `clients/` (`ClientDirectory.tsx`, `ClientProfile.tsx`) | Client directory, KYC review, approval & user upsert |
| `vendors/` (`VendorVerificationRequests.tsx`, etc.) | Vendor directory, 11-step compliance review, regional hubs |
| `fleet/` & `drivers/` | Shared vehicle master, tie-up proof verification, DL audit |
| `requirements/` (`RequirementsModule.tsx`) | Client freight requirements review & RFQ dispatch |
| `quotations/` (`VendorQuotationsModule.tsx`) | Vendor bid comparison & management |
| `pricing/` (`PricingModule.tsx`) | NECL Margin Engine & client quotation builder |
| `bookings/` (`BookingsModule.tsx`) | Confirmed bookings & emergency direct creation |
| `tracking/` (`TripDetailView.tsx`, etc.) | Live trip tracking, geofence events & telemetry |
| `weighbridge/` & `pod/` (`PODModule.tsx`) | Weighbridge tolerance review, e-POD clearance & claims |
| `payments/` | Client GST invoices, receivables, vendor payouts & TDS |
| `documents/`, `exceptions/`, `communications/`, `reports/`, `settings/`, `superadmin/` | Document vault, incident handling, chat, analytics, RBAC & audit logs |

### 6.2 Universal Mobile App (`apps/mobile/src/screens/`)
| Domain | Screen Count / Key Screens |
| :--- | :--- |
| **Auth** (`auth/`) | `ChooseAccountTypeScreen`, `LoginScreen`, `OtpScreen`, `RegistrationScreen`, `RegistrationStatusScreen`, Password recovery screens |
| **Client** (`client/`) | `ClientDashboardScreen`, 5 onboarding screens, 7 requirement screens, 3 quotation screens, 3 booking screens, shipment tracking, `ShipmentDocumentsScreen`, `ProofOfDeliveryScreen` |
| **Vendor** (`vendor/`) | `VendorDashboardScreen`, 11 registration/KYC screens, 7 operational hubs, 6 RFQ/bidding screens, 5 booking/fleet-assignment screens, 3 trip screens, `VendorFleetManagementScreen`, `VendorDriverManagementScreen` |
| **Driver** (`driver/`) | `DriverDashboardScreen`, `DriverDocumentsScreen`, 9 registration/onboarding/status screens, 8 trip execution screens (`DriverAssignedTripsScreen`, `DriverPickupConfirmationScreen`, `DriverTripProgressScreen`, `DriverDeliveryConfirmationScreen`, `DriverPodUploadScreen`, `DriverTripCompletionScreen`, `DriverTripDetailsScreen`, `DriverTripHistoryScreen`) |

---

## 7. Backend REST API Inventory (`server/src/index.ts`)

| Domain | Endpoints |
| :--- | :--- |
| **Auth & Registration** | `POST /api/auth/admin-login`, `POST /api/auth/check-registration`, `POST /api/auth/register-sync`, `POST /api/auth/send-otp`, `POST /api/auth/verify-otp`, `GET /api/auth/registration-status`, `GET /api/auth/me` |
| **Client** | `POST /api/client/submit-registration`, `GET /api/client/status/:identifier`, `POST /api/auth/admin-review-client`, `POST /api/client/admin-review` |
| **Vendor & Hubs** | `GET/POST/PUT/DELETE /api/regional-hubs`, `POST /api/vendor/submit-registration`, `GET /api/vendor/status/:identifier`, `GET /api/vendors`, `POST /api/admin/vendor-approval`, `GET /api/vendor/dashboard-data` |
| **Driver** | `POST /api/driver/submit-registration`, `GET /api/driver/status/:identifier`, `GET /api/admin/drivers`, `GET /api/drivers`, `POST /api/admin/driver-approval`, `GET /api/driver/dashboard-data` |
| **Admin Governance & Drafts** | `GET/POST /api/admin/users`, `PATCH /api/admin/users/:id/status`, `GET/PUT /api/admin/users/:id/permissions`, `GET /api/admin/current-user-permissions`, `POST /api/admin/delete-user`, `GET/POST/DELETE /api/admin/drafts`, `POST /api/admin/drafts/:id/complete`, `GET /api/admin/audit-logs`, `GET /api/audit-logs` |
| **Database Read & Search** | `GET /api/health`, `GET /api/database/status`, `GET /api/database/{clients,vendors,vehicles,requirements,vendor-quotations,client-quotes,bookings}`, `GET /api/dashboard/stats`, `GET /api/search`, `POST /api/search/recent/clear` |
| **Notifications** | `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`, `POST /api/notifications/register-token`, `POST /api/notifications/send-push`, `GET /api/notifications/device-tokens` |
| **Pricing, Quotes & Bookings** | `POST /api/pricing/create-client-quote`, `POST /api/pricing/override-margin`, `GET /api/client/quotes/:requirementId`, `GET /api/vendor/quotes/:requirementId`, `POST /api/vendor/submit-quotation`, `POST /api/client/quotes/:quoteId/{accept,reject}`, `POST /api/quick-actions/create-booking`, `POST /api/bookings/emergency-direct-create`, `GET /api/bookings/:bookingId` |
| **Trips, LR & Telemetry** | `POST /api/trips/generate-from-booking`, `POST /api/trips/:tripId/assign`, `GET /api/vendor/trips`, `GET /api/driver/trips`, `GET /api/trips/:tripId`, `POST /api/driver/trips/:tripId/acknowledge-dispatch`, `POST /api/trips/:tripId/generate-lr`, `POST /api/trips/:tripId/link-ewaybill`, `GET /api/trips/:tripId/lr`, `POST /api/trips/:tripId/location-ping`, `POST /api/trips/:tripId/milestone`, `POST /api/trips/:tripId/geofence-check`, `GET /api/trips/:tripId/tracking` |
| **Weighbridge, e-POD & Claims** | `GET/POST /api/trips/:tripId/weighbridge`, `GET/POST /api/trips/:tripId/pod`, `POST /api/trips/:tripId/pod/review`, `GET/POST /api/trips/:tripId/claims`, `POST /api/claims/:claimId/resolve` |
| **Invoicing, Payouts & Finance** | `POST /api/invoices/client/generate`, `GET /api/invoices/client/:invoiceId`, `POST /api/invoices/client/:invoiceId/record-payment`, `POST /api/payouts/transporter/generate`, `GET /api/payouts/transporter/:payoutId`, `POST /api/payouts/transporter/:payoutId/record-disbursal`, `GET /api/finance/reconciliation` |

---

## 8. Database Architecture & Relational Schema

```mermaid
erDiagram
    client_companies ||--o{ client_users : "employs"
    client_companies ||--o{ requirements : "submits"
    client_companies ||--o{ bookings : "contracts"
    client_companies ||--o{ client_invoices : "billed_to"

    vendor_companies ||--o{ vendor_users : "employs"
    vendor_companies ||--o{ vendor_vehicle_links : "operates"
    vendor_companies ||--o{ drivers : "employs"
    vendor_companies ||--o{ vendor_requests : "receives"
    vendor_companies ||--o{ trips : "executes"
    vendor_companies ||--o{ transporter_payouts : "settled_via"

    vehicles ||--o{ vendor_vehicle_links : "associated_with"
    vehicles ||--o{ vendor_quotations : "quoted_with"
    vehicles ||--o{ trips : "dispatched_on"

    drivers ||--o{ vendor_quotations : "assigned_in"
    drivers ||--o{ trips : "pilots"

    requirements ||--o{ vendor_requests : "fans_out"
    requirements ||--o{ client_quotes : "priced_into"
    requirements ||--o{ bookings : "originates"

    vendor_requests ||--o{ vendor_quotations : "responds_with"
    client_quotes ||--o{ bookings : "accepted_as"

    bookings ||--o{ trips : "dispatches"
    bookings ||--o{ charge_lines : "incurs"
    bookings ||--o{ payment_records : "cleared_by"
    bookings ||--o{ client_invoices : "billed_by"

    trips ||--o{ weighments : "weighed_at"
    trips ||--o{ trip_location_logs : "pings"
    trips ||--o{ trip_waypoint_events : "triggers"
    trips ||--o{ trip_pod_submissions : "delivers_via"
    trips ||--o{ trip_claims : "incurs"
    trips ||--o{ transporter_payouts : "compensates"
```

---

## 9. Commercial Confidentiality & Security Isolation Matrix

| Rule ID | Source | Target | Hidden / Isolated Fields | Enforcement |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-CONF-01** | Vendors | Clients | `vendor_base_cost`, `admin_margin`, vendor identities, competing bids | Sanitized SQL projections on `client_quotes` & API serializers |
| **SEC-CONF-02** | Clients | Vendors | Client grand total, client billing rate, platform margin | Sanitized projections on `vendor_requests` & `vendor_quotations` |
| **SEC-CONF-03** | Operations | Drivers | All vendor rates, client rates, margins, invoices, payouts | Driver trip endpoints omit all financial columns |
| **SEC-CONF-04** | Vendor A | Vendor B | Competing quotes, fleet assignments, bidder counts | RLS & API filtering by authenticated `vendor_id` |
| **SEC-CONF-05** | Client A | Client B | Requirements, quotes, bookings, invoices | RLS & API filtering by authenticated `client_id` |
