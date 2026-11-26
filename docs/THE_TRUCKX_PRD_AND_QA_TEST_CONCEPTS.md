# THE TRUCKX (NECL) B2B LOGISTICS PLATFORM
# Comprehensive Product Requirements Document (PRD) & QA Test Concepts Matrix

---

## Document Control & Executive Summary
* **Product Title**: THE TRUCKX (Commercial Freight & Logistics Network)
* **Operating Entity**: North Eastern Carriers Logistics (NECL)
* **Document Type**: Comprehensive Product Requirements Document (PRD) & QA Test Concepts Framework
* **Target Audience**: Product Managers, Software Engineers, QA Leads, Operations Directors, and Test Automation Engineers
* **Primary Objective**: Provide an exhaustive technical and business specification of all system modules, 16-step operational lifecycle, database interactions, role-based boundaries, and statutory compliance rules, accompanied by a complete test concepts and scenarios catalog designed specifically for structuring comprehensive test cases in Microsoft Excel.

---

## 📖 Master Table of Contents

- [PART I: PRODUCT REQUIREMENTS DOCUMENT (PRD)](#part-i-product-requirements-document-prd)
  - [1. Executive Summary & Platform Overview](#1-executive-summary--platform-overview)
  - [2. System Architecture & Tech Ecosystem](#2-system-architecture--tech-ecosystem)
  - [3. User Personas & Role-Based Access Control (RBAC)](#3-user-personas--role-based-access-control-rbac)
  - [4. Master 16-Step End-to-End Business Lifecycle](#4-master-16-step-end-to-end-business-lifecycle)
  - [5. Detailed Functional Module Specifications](#5-detailed-functional-module-specifications)
    - [5.1 Authentication, OTP & Identity Management](#51-authentication-otp--identity-management)
    - [5.2 Client Onboarding, KYC & Entity Management](#52-client-onboarding-kyc--entity-management)
    - [5.3 Vendor (Transporter) Onboarding, Compliance & Regional Hubs](#53-vendor-transporter-onboarding-compliance--regional-hubs)
    - [5.4 Shared Fleet Master & Vehicle Tie-Up Verification](#54-shared-fleet-master--vehicle-tie-up-verification)
    - [5.5 Driver Onboarding & License Audit Lifecycle](#55-driver-onboarding--license-audit-lifecycle)
    - [5.6 Freight Requirements & RFQ Creation Module](#56-freight-requirements--rfq-creation-module)
    - [5.7 Vendor Sourcing, RFQ Batching & Isolated Bidding](#57-vendor-sourcing-rfq-batching--isolated-bidding)
    - [5.8 Admin Quotation Comparison & Commercial Margin Engine](#58-admin-quotation-comparison--commercial-margin-engine)
    - [5.9 Client Quotation Delivery, Expiry & Booking Generation](#59-client-quotation-delivery-expiry--booking-generation)
    - [5.10 Fleet Allocation, Conflict Guards & Trip Initialization](#510-fleet-allocation-conflict-guards--trip-initialization)
    - [5.11 Driver Dispatch, Digital Lorry Receipt (LR) & e-Waybill Engine](#511-driver-dispatch-digital-lorry-receipt-lr--e-waybill-engine)
    - [5.12 Real-Time GPS Tracking, Geofencing & Telemetry Engine](#512-real-time-gps-tracking-geofencing--telemetry-engine)
    - [5.13 Weighbridge Operations & Industrial Tolerance Compliance](#513-weighbridge-operations--industrial-tolerance-compliance)
    - [5.14 Electronic Proof of Delivery (e-POD) & Document Clearance](#514-electronic-proof-of-delivery-e-pod--document-clearance)
    - [5.15 Damage, Shortage & Demurrage Claims Management](#515-damage-shortage--demurrage-claims-management)
    - [5.16 Commercial Invoicing, GST Engine & Client Receivables](#516-commercial-invoicing-gst-engine--client-receivables)
    - [5.17 Transporter Payout Settlement & Section 194C TDS Engine](#517-transporter-payout-settlement--section-194c-tds-engine)
    - [5.18 In-Transit Exceptions, SOS & Multi-Channel Communications](#518-in-transit-exceptions-sos--multi-channel-communications)
    - [5.19 Super Admin Governance, Analytics & System Parameters](#519-super-admin-governance-analytics--system-parameters)
  - [6. Database Architecture, Relational Schema & Integrity](#6-database-architecture-relational-schema--integrity)
  - [7. Commercial Confidentiality & Data Isolation Boundaries](#7-commercial-confidentiality--data-isolation-boundaries)
- [PART II: QA CONCEPTS & TEST SCENARIOS MATRIX (FOR EXCEL GENERATION)](#part-ii-qa-concepts--test-scenarios-matrix-for-excel-generation)
  - [1. QA Strategy, Scope & Excel Architecture Guidance](#1-qa-strategy-scope--excel-architecture-guidance)
  - [2. Recommended Excel Column Structure & Formatting](#2-recommended-excel-column-structure--formatting)
  - [3. Core Testing Dimensions & Conceptual Matrix](#3-core-testing-dimensions--conceptual-matrix)
  - [4. Comprehensive Test Scenarios Catalog (21 Test Suites)](#4-comprehensive-test-scenarios-catalog-21-test-suites)
    - [Suite 1: Authentication, OTP & Identity Security](#suite-1-authentication-otp--identity-security)
    - [Suite 2: Client Onboarding, KYC Auditing & Approval](#suite-2-client-onboarding-kyc-auditing--approval)
    - [Suite 3: Vendor 11-Step Onboarding, Compliance & Hub Coverage](#suite-3-vendor-11-step-onboarding-compliance--hub-coverage)
    - [Suite 4: Shared Fleet Master, Vehicle Verification & Tie-Up](#suite-4-shared-fleet-master-vehicle-verification--tie-up)
    - [Suite 5: Driver Registration, DL Audit & Transporter Association](#suite-5-driver-registration-dl-audit--transporter-association)
    - [Suite 6: Freight Requirement Ingestion & Validation](#suite-6-freight-requirement-ingestion--validation)
    - [Suite 7: Multi-Vendor RFQ Dispatch & Sourcing Isolation](#suite-7-multi-vendor-rfq-dispatch--sourcing-isolation)
    - [Suite 8: Vendor Bidding, Revision & Quota Locking](#suite-8-vendor-bidding-revision--quota-locking)
    - [Suite 9: Admin Rate Comparison & NECL Margin Engine](#suite-9-admin-rate-comparison--necl-margin-engine)
    - [Suite 10: Client Quotation Issuance, Expiry & Acceptance](#suite-10-client-quotation-issuance-expiry--acceptance)
    - [Suite 11: Confirmed Booking Generation & Emergency Bypass](#suite-11-confirmed-booking-generation--emergency-bypass)
    - [Suite 12: Fleet Allocation, Roster Match & Conflict Guards](#suite-12-fleet-allocation-roster-match--conflict-guards)
    - [Suite 13: Driver Dispatch, Digital LR & 12-Digit e-Waybill](#suite-13-driver-dispatch-digital-lr--12-digit-e-waybill)
    - [Suite 14: GPS Telemetry, Haversine Geofencing & Milestone Sequence](#suite-14-gps-telemetry-haversine-geofencing--milestone-sequence)
    - [Suite 15: Weighbridge Scale Ingestion & Industrial Tolerance](#suite-15-weighbridge-scale-ingestion--industrial-tolerance)
    - [Suite 16: Electronic POD Ingestion, Consignee Stamp & Document Clearance](#suite-16-electronic-pod-ingestion-consignee-stamp--document-clearance)
    - [Suite 17: Damage & Shortage Claim Filing & Settlement Gates](#suite-17-damage--shortage-claim-filing--settlement-gates)
    - [Suite 18: Commercial Tax Invoicing (GST) & Payment Ingestion](#suite-18-commercial-tax-invoicing-gst--payment-ingestion)
    - [Suite 19: Transporter Payout Settlement & Section 194C TDS Engine](#suite-19-transporter-payout-settlement--section-194c-tds-engine)
    - [Suite 20: Strict Commercial Confidentiality & Zero Data Leak](#suite-20-strict-commercial-confidentiality--zero-data-leak)
    - [Suite 21: Full 16-Step Master E2E Lifecycle Integration](#suite-21-full-16-step-master-e2e-lifecycle-integration)
  - [5. Guidelines for Excel Test Case Authoring & Execution](#5-guidelines-for-excel-test-case-authoring--execution)

---

# PART I: PRODUCT REQUIREMENTS DOCUMENT (PRD)

---

## 1. Executive Summary & Platform Overview

### 1.1 Product Vision
**THE TRUCKX** (operating under North Eastern Carriers Logistics - **NECL**) is a B2B transport brokerage, digital logistics execution, and fleet management ecosystem. Specifically engineered for the demanding commercial freight corridors of Northeast India (Assam, Meghalaya, Tripura, Nagaland, Arunachal Pradesh, Mizoram, Manipur) and cross-country arterial lanes (e.g., Guwahati to Siliguri/Kolkata), the platform connects three core external stakeholders—Enterprise Consignors (Clients), Commercial Transporters (Vendors), and Heavy Vehicle Pilots (Drivers)—under the strict operational control and financial governance of NECL Administrative Personnel.

### 1.2 Core Business Objectives
1. **Digitize Freight Sourcing & Eliminate Brokerage Leakage**: Replace unorganized phone call bargaining with auditable digital RFQs, systematic rate bids, and automated margin calculations.
2. **Strict Commercial Confidentiality (Zero Price Leakage)**: Prevent margin exposure and direct client-transporter disintermediation. Transporter purchase rates must never be disclosed to clients; client billing rates must never be disclosed to transporters; and drivers must never see financial details.
3. **Statutory Indian Tax & Transport Compliance**: Complete automation of Section 194C Income Tax TDS calculations (1% for Individuals/HUFs, 2% for Corporates/Firms, 20% Section 206AA penal rate), GST tax invoicing (Intrastate 9% CGST + 9% SGST vs. Interstate 18% IGST), and mandatory 12-digit e-Waybill validation.
4. **End-to-End Operational Integrity**: Automated geofencing checkpoints (<1.0 km radius), weighbridge gross/tare/net validation with a 0.2 MT tolerance rule, physical consignee-stamped POD verification, and an active damage claim gate that prevents trip closure until disputes are formally resolved.

---

## 2. System Architecture & Tech Ecosystem

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              CLIENT INTERFACES                                  │
├───────────────────────────────────┬─────────────────────────────────────────────┤
│      ADMIN OPERATIONS PORTAL      │          UNIVERSAL MOBILE APP               │
│   (React 18.3, Vite 6, TS 5.7)    │    (React Native 0.74, Expo 51, TS 5.3)     │
│   • Operations Dispatchers        │    • B2B Clients (Consignors)               │
│   • Margin & Commercial Pricing   │    • Transporters (Fleet Vendors)           │
│   • Document Clearance & Accounts │    • Commercial Drivers (Pilots)            │
└─────────────────┬─────────────────┴──────────────────────┬──────────────────────┘
                  │                                        │
                  ▼                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                               BACKEND API ENGINE                                │
│                     (Node.js, Express 4.21, TypeScript 5.7)                     │
│  • RBAC & Security Middleware     • Margin & Tax Calculation Engine             │
│  • Supabase Custom Auth / OTP     • Geofencing & Haversine Distance Engine      │
│  • ID Generation Sequences        • Document Storage & S3 Link Pipelines        │
└─────────────────────────────────────┬───────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                           DATA & PERSISTENCE LAYER                              │
│                    (Supabase PostgreSQL 15 + Prisma 5.22)                       │
│  • 21+ Production Tables          • Row-Level Security (RLS) Policies           │
│  • Supabase Realtime Channels     • Immutable Audit Trail (auth_audit_log)      │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### 2.1 Technology Stack Details
* **Admin Web Portal (`apps/admin`)**: Built on React 18.3, Vite 6.1, TypeScript 5.7, React Router 7.18, TailwindCSS/Lucide React, and Supabase JS 2.117. Provides 19 modular operational domains.
* **Universal Mobile App (`apps/mobile`)**: Built on React Native 0.74, Expo SDK 51, TypeScript 5.3, React Navigation 6, Expo Camera, and Expo ImagePicker. Contains 72 domain screens across Client, Vendor, Driver, Auth, and Common domains.
* **Backend API Service (`server`)**: Express 4.21 runtime, TypeScript 5.7, Prisma 5.22 ORM, Supabase Admin Client, custom JWT sessions, and notification dispatchers.
* **Database & Storage Layer (`database`)**: PostgreSQL 15 on Supabase, featuring Row-Level Security (RLS) policies, atomic ID sequence generators, database triggers, storage buckets (`documents`, `pod`, `kyc`, `slips`), and Supabase Realtime subscriptions.

---

## 3. User Personas & Role-Based Access Control (RBAC)

| Role Code | User Persona | Operating Interface | Auth Method | Functional Scope & Permissions |
| :--- | :--- | :--- | :--- | :--- |
| **SUPER_ADMIN** | Executive Director / System Head | Admin Web Portal | Email + Password + 2FA | Full system access. Creates administrative staff, configures RBAC permission matrices, executes direct booking emergency bypasses, accesses financial reconciliation ledgers, and reviews immutable audit logs. |
| **ADMIN** | Operations Manager / Brokerage Lead | Admin Web Portal | Email + Password | Audits Client/Vendor/Driver registrations, reviews freight requirements, batches and dispatches RFQs, evaluates margin models, approves weighbridge slips, verifies POD stamps, and generates tax invoices. |
| **CLIENT** | Enterprise Consignor (Shipper) | Universal Mobile App | Mobile + 6-digit OTP | Registers enterprise entity, submits freight requirements, reviews sanitized client quotations, accepts quotes into confirmed bookings, tracks live GPS transit, and downloads invoices/ePODs. |
| **VENDOR** | Commercial Transporter (Carrier) | Universal Mobile App | Mobile + 6-digit OTP | 11-step onboarding, registers trucks and licensed drivers, receives lane RFQs matching regional hubs, submits price bids, and allocates fleet assets to awarded bookings. |
| **DRIVER** | Commercial Pilot (Lorry Operator) | Universal Mobile App | Mobile + 6-digit OTP | Single-screen registration, receives load assignments, navigates transit legs, transmits GPS telemetry pings, confirms gate checkpoints, and captures physical consignee-stamped POD photos. |

---

## 4. Master 16-Step End-to-End Business Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor C as B2B Client
    actor A as NECL Admin
    actor V as Transporter (Vendor)
    actor D as Driver (Pilot)
    participant DB as Postgres DB / Server

    Note over C,A: 1. Registration & KYC
    C->>DB: Submit Profile & KYC (PAN/GSTIN/Cert)
    A->>DB: Audit & Approve Client (Status: ACTIVE)

    Note over C,A: 2. Requirement Ingestion
    C->>DB: Post Freight Requirement (REQ-YYYYMMDD-####)
    A->>DB: Review & Approve for Sourcing (UNDER_REVIEW)

    Note over A,V: 3. RFQ Batching & Isolated Bidding
    A->>DB: Dispatch RFQs to Regional Hub Transporters
    V->>DB: Submit Competitive Bid (Rate, Lorry, Driver)

    Note over A: 4. Cost Comparison & Margin Application
    A->>DB: Select Winning Vendor Bid & Apply NECL Margin
    A->>DB: Issue Sanitized Client Quotation (Taxable + GST)

    Note over C,A: 5. Booking Order Creation
    C->>DB: Accept Quotation
    DB->>DB: Generate Confirmed Booking (BOOK-YYYYMMDD-####)
    DB->>DB: Supersede Competing Quotations

    Note over V,D: 6. Fleet Allocation & Trip Dispatch
    V->>DB: Allocate Verified Vehicle & Licensed Driver
    DB->>DB: Initialize Trip (TRP-YYYYMMDD-####) & Conflict Guard Check
    A->>DB: Generate Digital LR (LR-YYYYMMDD-####) & Link 12-Digit e-Waybill
    D->>DB: Acknowledge Dispatch -> Status: DISPATCHED

    Note over D,DB: 7. Transit, Geofencing & Checkpoints
    D->>DB: GPS Location Telemetry Pings (Lat, Lng, Speed, Heading)
    DB->>DB: Haversine Geofence Trigger (<1.0 km) -> AT_LOADING
    D->>DB: Record Loading Weighment (Gross, Tare, Net)
    D->>DB: In-Transit Highway Progression -> IN_TRANSIT
    DB->>DB: Haversine Geofence Trigger (<1.0 km) -> AT_UNLOADING

    Note over D,A: 8. ePOD Clearance & Claims Gate
    D->>DB: Record Unloading Weighment (Check 0.2 MT Tolerance)
    D->>DB: Upload Physical Stamped POD Image & Receiver Details
    A->>DB: Document Clearance Audit (Consignee Seal/Stamp Verification)
    A->>DB: Clear Active Damage/Shortage Claims (CLM-YYYYMMDD-####)
    A->>DB: Mark Trip COMPLETED & Booking DELIVERED

    Note over A,C: 9. Commercial Invoicing & Payout Settlement
    A->>DB: Generate Client GST Tax Invoice (Intrastate 9+9% vs Interstate 18%)
    C->>DB: Settle Invoice via NEFT/RTGS (Record Bank UTR)
    A->>DB: Generate Transporter Payout (Section 194C TDS: 1% Indiv / 2% Corp)
    A->>DB: Disburse Payout with Bank UTR & Close Financial Ledger
```

---

## 5. Detailed Functional Module Specifications

### 5.1 Authentication, OTP & Identity Management
* **Dual Security Model**:
  * **Admin Panel**: Standard Email + bcrypt-hashed password credentials, Supabase Session JWT, optional Two-Factor Authentication (2FA), and inactivity session timeouts.
  * **Mobile App (Clients, Vendors, Drivers)**: Passwordless phone authentication powered by the custom `otp_verifications` engine.
* **OTP Engine Rules & Constraints**:
  * Generated OTP: 6-digit numeric string (`000000`–`999999`).
  * Time-To-Live (TTL): Exactly 300 seconds (5 minutes) from issuance.
  * Max Submission Attempts: Exactly 3 attempts before permanent invalidation (`is_expired = true`).
  * Anti-Replay Guard: Once verified (`is_verified = true`), the OTP token cannot be reused for authentication.
  * Database Tracking: Stores phone number, hashed OTP code, purpose (`LOGIN`, `REGISTRATION`), attempt count, expiration timestamp, and IP address.

### 5.2 Client Onboarding, KYC & Entity Management
* **Mobile Onboarding Flow (5 Steps)**:
  * **Step 1 (Profile & Company)**: Legal entity name, trade name, contact person name, mobile number, email address.
  * **Step 2 (Business Address)**: Registered physical address, city, state, automated PIN code resolution.
  * **Step 3 (Document Uploads)**: Mandatory upload of Enterprise PAN Card, GSTIN Registration Certificate, and Certificate of Incorporation/Partnership Deed to Supabase storage bucket `kyc`.
  * **Step 4 & 5 (Review & Submission)**: Consolidated review screen leading to submission confirmation. Default status: `PENDING_APPROVAL` (`client_companies`) and `PENDING_VERIFICATION` (`client_users`).
* **Admin Verification Action**:
  * Operations leads inspect company tax IDs against statutory formats (`^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$` for GSTIN).
  * Outcomes: `APPROVE` (transitions entity to `ACTIVE`, enabling freight requirement posting) or `REJECT` (requires mandatory rejection notes sent to client).

### 5.3 Vendor (Transporter) Onboarding, Compliance & Regional Hubs
* **11-Step Transporter Onboarding Architecture**:
  1. *Basic Info*: Company name, representative name, mobile number.
  2. *Legal Entity & Tax*: PAN, GSTIN, business constitution (Proprietorship, Partnership, Pvt Ltd).
  3. *Registered Office*: Physical address, branch offices, operational phone numbers.
  4. *Regional Hub Coverage*: Selection from Northeast regional master hubs (Guwahati, Siliguri, Shillong, Dimapur, Agartala, Dibrugarh, Jorhat, Tezpur, Imphal, Aizawl).
  5. *Fleet Strength*: Declared fleet count across vehicle classes (32FT MXL, 32FT SXL, 20FT, 40FT Trailer, etc.).
  6. *Transport Services*: Operating capabilities (FTL, PTL, Express, Over-Dimensional Cargo).
  7. *Compliance Document Upload*: Upload of Transporter PAN, GSTIN certificate, cancelled bank cheque (for NEFT bank payouts), and transport association membership.
  8. *Comprehensive Review*: Final pre-submission verification.
  9. *Submission Confirmation*: Idempotent persistence with initial status `PENDING`.
  10. *KYC Audit Cockpit*: Real-time verification tracker for the transporter.
  11. *Document Correction*: Dynamic re-upload pipeline for documents rejected by NECL Admin.

### 5.4 Shared Fleet Master & Vehicle Tie-Up Verification
* **Unified Vehicle Master Directory (`vehicles`)**:
  * Dedicated master repository preventing duplicate vehicle plate registration numbers across different transporters.
  * Captures vehicle registration number, vehicle class type, rated capacity in MT, and minimum capacity in MT.
* **Transporter-Vehicle Tie-Up Links (`vendor_vehicle_links`)**:
  * Represents an association between an operating transporter and a registered vehicle.
  * Requires mandatory **Tie-Up Proof / Lease Agreement / Owner Authorization Letter** if the vehicle owner on the Registration Certificate (RC) differs from the transporter company.
  * Admin verifies tie-up proof in the Fleet module before the vehicle is flagged as `eligible_for_operations = true`.

### 5.5 Driver Onboarding & License Audit Lifecycle
* **Streamlined Single-Screen & Multi-Step Registration**:
  * Captures full legal name, mobile number, emergency contact.
  * Captures Commercial Driving License (DL) number and explicit DL expiry date.
  * Mandatory linkage to a primary registered Transporter (`primary_vendor_id`).
  * Upload of DL front and rear photographs to Supabase bucket `documents`.
* **DL Expiry Auditing**:
  * Prevents drivers with expired licenses from being allocated to any active trips.

### 5.6 Freight Requirements & RFQ Creation Module
* **5-Step Consignor Posting Flow**:
  1. *Route & Timing*: Pickup PIN code/address, Destination PIN code/address, expected loading datetime.
  2. *Cargo Details*: Material category (Industrial Steel, FMCG, Agro, Cement, Chemicals), packaging mode (Bags, Drums, Pallets, Loose Coils, Bundles), Total Quantity numeric, Quantity Unit (`MT`, `KG`, `PIECES`, `BOXES`, `PALLETS`, `LITERS`), and Required capacity in MT.
  3. *Pickup & Delivery Details*: Gate contact person names and phone numbers.
  4. *Special Instructions*: Tarpaulin requirements, gate pass protocols, transit insurance notes.
  5. *Review & Post*: Ingests requirement with standardized ID format: `REQ-YYYYMMDD-####`.
* **Admin Review State**:
  * Admin reviews requirement. Can trigger `CORRECTIONS_REQUESTED` (with mandatory notes sent to client) or accept and mark as `UNDER_REVIEW` for sourcing.

### 5.7 Vendor Sourcing, RFQ Batching & Isolated Bidding
* **Regional Hub Matching Engine**:
  * Automatically matches requirement origin and destination against active vendors subscribed to those regional hubs.
  * Dispatches `vendor_requests` with a strict bidding countdown deadline (default: +48 hours).
* **Strict Transporter Isolation**:
  * Transporters only see RFQs dispatched directly to them.
  * Competing bids, vendor identities, and total number of bidders are strictly hidden from other vendors.
  * Vendors can decline an RFQ with structured reasons (`NO_LORRY_AVAILABLE`, `LANE_UNAVAILABLE`, `RATE_UNVIABLE`).
  * Expired RFQs automatically reject quotation submissions (`DEADLINE_EXPIRED`).

### 5.8 Admin Quotation Comparison & Commercial Margin Engine
* **Multi-Vendor Rate Evaluation Matrix**:
  * Side-by-side comparison of all submitted vendor quotations: Vendor name, Quoted purchase rate (`vendor_base_cost`), Assigned vehicle type, Driver name, Transit time.
* **Commercial Margin Computation Engine**:
  * Formula:
    $$\text{Taxable Subtotal} = \text{Vendor Base Cost} + \text{Admin Margin (Percentage \% or Fixed ₹)} + \text{Additional Billable Surcharges}$$
  * Billable Surcharges: Loading detention, Unloading detention, Special tarp covers, Transit toll allowances.
  * GST Calculation:
    * Intrastate (Origin & Destination in Assam): 9% CGST + 9% SGST.
    * Interstate (Across state boundaries): 18% IGST.
  * Total Client Amount:
    $$\text{Grand Total} = \text{Taxable Subtotal} + \text{GST Amount}$$
* **Quote Validity & Price Preservation**:
  * Quotes are issued with an expiry timestamp (`validity_expires_at`).
  * Once issued, historical margins and vendor costs are immutable.

### 5.9 Client Quotation Delivery, Expiry & Booking Generation
* **Confidentiality Sanitization**:
  * When client queries the quotation (`client_quotes`), `vendor_base_cost` and `admin_margin` are stripped completely by backend projections.
* **Client Acceptance & Competing Supersession**:
  * Client accepts valid quotation before expiration.
  * Database transaction atomically:
    1. Sets winning quote status to `ACCEPTED`.
    2. Automatically transitions all other competing quotes for the same requirement to `SUPERSEDED`.
    3. Generates confirmed booking with standardized ID: `BOOK-YYYYMMDD-####`.
    4. Synchronizes requirement status to `BOOKED`.
* **Emergency Direct Booking Bypass**:
  * Super Admin emergency override allowed without standard RFQ bidding only if accompanied by an executive justification string ($\ge 10$ characters), logged to `auth_audit_log`.

### 5.10 Fleet Allocation, Conflict Guards & Trip Initialization
* **Transporter Fleet Allocation**:
  * Winning vendor is awarded the booking and prompted to assign an approved vehicle and licensed driver.
* **Roster Validation & Double-Dispatch Conflict Guard**:
  * Transporter cannot assign a driver belonging to another vendor (`DRIVER_VENDOR_MISMATCH`).
  * Double-Dispatch Guard: Database check ensures the assigned vehicle or driver is not currently locked in an active trip (`DISPATCHED`, `AT_LOADING`, `IN_TRANSIT`, `AT_UNLOADING`). Violations throw HTTP 409 Conflict.
* **Trip Initialization**:
  * Generates trip with standardized ID: `TRP-YYYYMMDD-####`. Initial status: `LORRY_ASSIGNED`.

### 5.11 Driver Dispatch, Digital Lorry Receipt (LR) & e-Waybill Engine
* **Driver Dispatch Acknowledgment**:
  * Driver receives push notification and trip instructions in mobile cockpit.
  * Driver accepts load -> Status transitions to `DISPATCHED`.
* **Digital LR Generation (`LR-YYYYMMDD-####`)**:
  * Compiles complete consignment details: Consignor, Consignee, Origin/Destination addresses, Vehicle registration, Driver name & license, Cargo description, Weight, and Value.
  * Stored in `documents` table under category `TRIP` and type `DIGITAL_LR`. Idempotent generation guarantee.
* **12-Digit e-Waybill Verification**:
  * Mandatory validation of statutory 12-digit numeric e-Waybill number (`^\d{12}$`). Invalid formats are rejected with HTTP 400.

### 5.12 Real-Time GPS Tracking, Geofencing & Telemetry Engine
* **GPS Telemetry Ingestion (`/api/tracking/ping`)**:
  * Driver mobile app transmits periodic pings containing latitude, longitude, speed (km/h), heading (degrees), and accuracy.
  * Validates coordinates against realistic geographical boundaries. Updates cached location on trip record (`last_latitude`, `last_longitude`, `last_ping_at`).
* **Haversine Geofencing Engine**:
  * Automatically calculates distance to origin pickup coordinates and destination dropoff coordinates:
    $$d = 2R \arcsin \left(\sqrt{\sin^2\left(\frac{\Delta \phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta \lambda}{2}\right)}\right)$$
  * Geofence Radius: 1.0 km.
  * Automated State Transitions:
    * Ping within 1.0 km of pickup warehouse: Auto-transitions `DISPATCHED` $\to$ `AT_LOADING`. Logs waypoint `GEOFENCE_ENTER_PICKUP`.
    * Ping within 1.0 km of consignee warehouse: Auto-transitions `IN_TRANSIT` $\to$ `AT_UNLOADING`. Logs waypoint `GEOFENCE_ENTER_DESTINATION`.
* **Milestone State Machine Sequence**:
  * Strict progression enforced: `LORRY_ASSIGNED` $\to$ `DISPATCHED` $\to$ `AT_LOADING` $\to$ `IN_TRANSIT` $\to$ `AT_UNLOADING` $\to$ `DELIVERED` $\to$ `COMPLETED`. Illegal skip transitions are rejected with HTTP 400.

### 5.13 Weighbridge Operations & Industrial Tolerance Compliance
* **Weighment Capture Stages**:
  * **Loading Weighbridge**: Gross weight, Tare weight, Net weight ($\text{Net} = \text{Gross} - \text{Tare}$). Upload of loading weighbridge scale ticket. Status: `MATCHED`.
  * **Unloading Weighbridge**: Recorded upon destination arrival.
* **Industrial Tolerance Evaluation**:
  * Maximum acceptable weight discrepancy threshold: **0.2 MT (200 kg) or 0.5% of loading net weight**.
  * If $\left|\text{Net}_{\text{Loading}} - \text{Net}_{\text{Unloading}}\right| \le 0.2\text{ MT}$, record status set to `TOLERANCE_ACCEPTED`.
  * If discrepancy exceeds 0.2 MT, record flagged as `DISCREPANCY`, and trip record flagged with `has_weight_discrepancy = true`.

### 5.14 Electronic Proof of Delivery (e-POD) & Document Clearance
* **e-POD Ingestion**:
  * Driver uploads physical delivery receipt photo via camera.
  * Mandatory inputs: Receiver person name, delivered condition (`CLEAN`, `DAMAGED`, `SHORTAGE`), consignee physical stamp/seal confirmation checkbox, and optional remarks.
* **Admin Document Clearance Review**:
  * Document verification officers inspect the uploaded POD in the Admin POD Module.
  * Verifies legibility, consignee official signature, and rubber stamp impression.
  * Rejection mandates a structured `rejectionReason`. Approval marks document as `VERIFIED`.

### 5.15 Damage, Shortage & Demurrage Claims Management
* **Consignment Claim Filing**:
  * Can be filed by Client or flagged by Admin during POD review.
  * Generates claim ID: `CLM-YYYYMMDD-####`. Requires claim type (`DAMAGE`, `SHORTAGE`, `DELAY_PENALTY`), claimed monetary amount, itemized description, and photographic evidence.
* **Trip Completion Gate**:
  * If a trip has active claims (`has_active_claims = true`), approving the ePOD holds the trip at `DELIVERED` and strictly **blocks transition to `COMPLETED`** until the claim is formally resolved with an approved settlement amount.

### 5.16 Commercial Invoicing, GST Engine & Client Receivables
* **Client Commercial Invoice Generation**:
  * Invoiced upon trip reaching delivery milestone.
  * Invoice ID format: `INV-YYYYMMDD-####`.
  * Payment terms: Net-30 credit period. Due date calculated automatically ($\text{Created Date} + 30\text{ days}$).
* **Commercial Confidentiality Boundary**:
  * Invoices strictly display client billing freight, billable accessorial charges, and GST. Transporter purchase rates and NECL profit margins are strictly omitted.
* **Payment Ingestion & Status Tracking**:
  * Records payment with bank UTR reference, payment date, payment method (NEFT, RTGS, IMPS), and receipt slip.
  * Status transitions: `ISSUED` $\to$ `PARTIALLY_PAID` $\to$ `PAID`.
  * Booking payment status synchronized to `PAYMENT_COMPLETED`.

### 5.17 Transporter Payout Settlement & Section 194C TDS Engine
* **Transporter Payout Slip Generation**:
  * Generates payout record linked to trip and vendor.
  * Gross vendor purchase rate retrieved from awarded quote.
* **Statutory Section 194C TDS Rules**:
  * **Individual / Sole Proprietor / HUF** (PAN 4th character is `'P'`): **1.0% TDS**.
  * **Company / Firm / Corporate Entity** (PAN 4th character is `'C'`, `'F'`, `'T'`): **2.0% TDS**.
  * **Section 206AA Penal Rate** (Missing, Invalid, or Unverified PAN): **20.0% TDS**.
* **Settlement Deductions**:
  * Diesel/Cash advances disbursed prior to trip.
  * Phase 10 Damage/Shortage claim liabilities deducted from transporter payout.
  * Net Payable Formula:
    $$\text{Net Payable} = \text{Gross Vendor Rate} - \text{TDS Amount} - \text{Advance Disbursed} - \text{Claim Penalties} - \text{Other Deductions}$$
* **Bank Disbursal**:
  * Finance manager inputs bank disbursement UTR reference. Payout status transitions to `DISBURSED`.

### 5.18 In-Transit Exceptions, SOS & Multi-Channel Communications
* **In-Transit Exceptions**:
  * Driver or Transporter can trigger incident reports: `BREAKDOWN`, `ACCIDENT`, `ROAD_BLOCKAGE`, `WEATHER_DELAY`, `POLICE_INTERCEPTION`.
  * Alerts highlighted on Admin Live Tracking Tower.
* **Role-Isolated Chat Architecture**:
  * Direct communication threads between Client $\leftrightarrow$ Admin, Vendor $\leftrightarrow$ Admin, and Driver $\leftrightarrow$ Admin.
  * File attachments in chat can be directly converted into official operational documents (`documents` table).

### 5.19 Super Admin Governance, Analytics & System Parameters
* **RBAC & Staff Account Management**:
  * Super Admin creates and manages operational staff accounts, assigning granular permissions per module.
* **Immutable Audit Trail (`auth_audit_log`, `audit_logs`)**:
  * Captures user ID, user role, action string, entity type, entity ID, previous payload state, updated payload state, IP address, and timestamp.
  * Immutable table protected against UPDATE and DELETE operations.

---

## 6. Database Architecture, Relational Schema & Integrity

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

## 7. Commercial Confidentiality & Data Isolation Boundaries

| Boundary Rule ID | Source Persona | Target Persona | Isolated / Stripped Data Attributes | Implementation Mechanism |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-CONF-01** | Transporters | Clients | `vendor_base_cost`, `admin_margin`, Transporter identity, Transporter bid rankings. | Sanitized SQL projection on `client_quotes` and backend API response serializers. |
| **SEC-CONF-02** | Clients | Transporters | Client grand total price, Client billing rate, Platform margin. | Sanitized SQL projection on `vendor_requests` and `vendor_quotations`. |
| **SEC-CONF-03** | Operations | Drivers | Transporter purchase rates, Client billing rates, Platform margins. | Telemetry and trip query endpoints strictly omit all financial columns. |
| **SEC-CONF-04** | Transporter A | Transporter B | Bids submitted, fleet allocated, quotes awarded, participating vendor list. | Database Row-Level Security (RLS) on `vendor_requests` filtered by `auth.uid() = vendor_id`. |
| **SEC-CONF-05** | Consignor A | Consignor B | Requirements, booking history, contracted freight rates. | RLS policies on `requirements` and `bookings` filtered by `auth.uid() = client_id`. |

---
---

# PART II: QA CONCEPTS & TEST SCENARIOS MATRIX (FOR EXCEL GENERATION)

---

## 1. QA Strategy, Scope & Excel Architecture Guidance

### 1.1 Objective
The purpose of this framework is to equip quality assurance engineers, SDETs, and manual testers with the complete conceptual foundation required to author comprehensive test cases in Microsoft Excel. It translates the PRD's business rules, technical workflows, validation boundaries, and edge cases into structured test scenarios.

### 1.2 Scope of Quality Assurance
* **Functional Business Flow Verification**: Validating correct state transitions across the 16-step operational lifecycle.
* **Input Validation & Boundary Testing**: Testing boundary conditions on MT capacities, PIN codes, 12-digit e-waybills, and GSTIN/PAN patterns.
* **Negative & Exception Testing**: Simulating invalid transitions, expired tokens, double bookings, and unauthorized access attempts.
* **Statutory & Mathematical Accuracy**: Validating GST calculations (CGST/SGST/IGST) and Section 194C TDS across PAN classifications.
* **Commercial Confidentiality Auditing**: Verifying zero leakage of confidential financial data across user roles.

---

## 2. Recommended Excel Column Structure & Formatting

To prepare your test cases in Excel, create a workbook titled `THE_TRUCKX_Comprehensive_Test_Plan.xlsx` using the following column layout:

| Col # | Column Header | Data Type | Purpose & Excel Formatting Advice | Example Value |
| :--- | :--- | :--- | :--- | :--- |
| **A** | `TC_ID` | String | Unique hierarchical Test Case Identifier. Format: `TC-[MODULE]-[SUITE]-[000]`. | `TC-AUTH-OTP-003` |
| **B** | `Module` | Dropdown | Primary architectural module name. | `Authentication & Security` |
| **C** | `Sub_Module` | String | Feature area, screen, or endpoint under test. | `Mobile OTP Engine` |
| **D** | `Scenario_Ref` | String | Scenario ID linking back to this PRD document. | `SC-AUTH-03` |
| **E** | `User_Role` | Dropdown | Persona executing the action (`SUPER_ADMIN`, `ADMIN`, `CLIENT`, `VENDOR`, `DRIVER`). | `CLIENT / VENDOR` |
| **F** | `Test_Type` | Dropdown | `Functional`, `Negative`, `Boundary`, `Security`, `Statutory`, `Integration`. | `Security / Negative` |
| **G** | `Priority` | Dropdown | `P0 (Blocker)`, `P1 (Critical)`, `P2 (Major)`, `P3 (Minor)`. | `P0 (Blocker)` |
| **H** | `Preconditions` | Text | State prerequisites, database fixtures, or session requirements. | `Unverified phone, OTP code already dispatched` |
| **I** | `Test_Focus` | Text | Core technical or business rule being validated. | `Max attempt lockout and token invalidation` |
| **J** | `Scenario_Description` | Text | Concise explanation of the test objective. | `Verify OTP is permanently invalidated after 3 consecutive wrong attempts` |
| **K** | `Test_Steps` | Multiline | Step-by-step user or API actions. | `1. Enter phone\n2. Enter invalid OTP 3x\n3. Enter valid OTP` |
| **L** | `Test_Data` | Text | Exact parameters, payloads, or strings used. | `Phone: 9865111001, Inputs: 111111, 222222, 333333` |
| **M** | `Expected_Outcome` | Multiline | Expected UI message, HTTP code, DB state change. | `HTTP 400 'MAX_ATTEMPTS_EXCEEDED', is_expired = true` |
| **N** | `Execution_Status` | Dropdown | `Not Run`, `Pass`, `Fail`, `Blocked`, `In Progress` (color-coded). | `Not Run` |
| **O** | `Defect_ID` | String | Jira or Bug Tracker Issue Key. | `BUG-TX-104` |
| **P** | `Comments` | Text | Tester notes or environmental considerations. | `Automated via test-mobile-otp-flows.ts` |

---

## 3. Core Testing Dimensions & Conceptual Matrix

When expanding scenarios into individual test cases in Excel, apply these four orthogonal testing angles:

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                    TEST CASE EXPANSION DIMENSIONS                            │
├───────────────────────┬──────────────────────────────────────────────────────┤
│ 1. POSITIVE HAPPY PATH│ Valid inputs, standard operational transitions       │
│ 2. NEGATIVE BOUNDARY  │ Invalid formats, expired tokens, out-of-bounds data  │
│ 3. SECURITY ISOLATION │ Unauthorized roles, parameter tampering, data leaks  │
│ 4. STATUTORY AUDIT    │ Indian tax formulas, TDS rates, e-waybill compliance │
└───────────────────────┴──────────────────────────────────────────────────────┘
```

---

## 4. Comprehensive Test Scenarios Catalog (21 Test Suites)

### Suite 1: Authentication, OTP & Identity Security
* **SC-AUTH-01 (Happy Path OTP Generation)**: Valid 10-digit mobile number generates a 6-digit numeric OTP and stores hash in `otp_verifications`.
* **SC-AUTH-02 (OTP Expiration Boundary)**: Submitting a valid OTP after 300 seconds fails with `OTP_EXPIRED`.
* **SC-AUTH-03 (Max Attempt Lockout)**: Submitting 3 consecutive incorrect OTPs sets `is_expired = true` and rejects the 4th attempt with `MAX_ATTEMPTS_EXCEEDED`.
* **SC-AUTH-04 (Anti-Replay Protection)**: Reusing an already-verified OTP fails with `OTP_ALREADY_VERIFIED`.
* **SC-AUTH-05 (Admin Credentials Validation)**: Valid admin email and password return a signed JWT session; invalid credentials trigger HTTP 401 with rate-limited delays.
* **SC-AUTH-06 (Inactive Admin Block)**: Admin user with `is_active = false` is denied login even with valid credentials.
* **SC-AUTH-07 (Cross-Role App Partition Guard)**: A client user attempting to log into the vendor app partition is rejected with a role mismatch alert.

### Suite 2: Client Onboarding, KYC Auditing & Approval
* **SC-CLNT-01 (Happy Path Client Registration)**: Consignor completes 5-step registration with valid company details, address, and document uploads; status defaults to `PENDING_APPROVAL`.
* **SC-CLNT-02 (GSTIN Regex Validation)**: Non-compliant GSTIN strings (e.g., incorrect character length, missing state code, invalid checksum) are rejected.
* **SC-CLNT-03 (PAN Regex Validation)**: PAN strings not matching `^[A-Z]{5}[0-9]{4}[A-Z]{1}$` fail validation.
* **SC-CLNT-04 (Admin Approval Action)**: Admin approves client KYC; company status transitions to `ACTIVE`, enabling freight requirement posting.
* **SC-CLNT-05 (Admin Rejection Workflow)**: Admin rejects client KYC; requires mandatory rejection notes and updates status to `REJECTED`.
* **SC-CLNT-06 (Unapproved Client Gate)**: Client with status `PENDING_APPROVAL` attempting to post a freight requirement is blocked with an account unverified warning.

### Suite 3: Vendor 11-Step Onboarding, Compliance & Hub Coverage
* **SC-VND-01 (Complete 11-Step Submission)**: Transporter completes all 11 onboarding steps, selecting at least one regional hub and uploading compliance files; status defaults to `PENDING`.
* **SC-VND-02 (Regional Hub Duplication Guard)**: Attempting to select duplicate regional operating hubs does not create duplicate entries in database associations.
* **SC-VND-03 (Mandatory Cancelled Cheque)**: Omitting the bank cheque upload in Step 7 blocks progression to the review step.
* **SC-VND-04 (Admin KYC Verification)**: Admin audits and approves vendor credentials; status transitions to `APPROVED`.
* **SC-VND-05 (Document Correction Request)**: Admin flags a blurry GST certificate as `REJECTED`; vendor mobile app displays Step 11 Correction screen and allows re-upload.
* **SC-VND-06 (Suspended Vendor Restriction)**: Updating vendor status to `SUSPENDED` instantly revokes access to view new RFQs or submit quotations.

### Suite 4: Shared Fleet Master, Vehicle Verification & Tie-Up
* **SC-VEH-01 (New Vehicle Master Creation)**: Ingesting a new truck registration plate creates a record in `vehicles` with standard rated and minimum capacity.
* **SC-VEH-02 (Duplicate Vehicle Registration Guard)**: Ingesting an existing vehicle plate number attaches association to `vendor_vehicle_links` without creating a duplicate row in `vehicles`.
* **SC-VEH-03 (Tie-Up Proof Requirement)**: When a vendor associates a vehicle where owner name differs from vendor company, system mandates upload of a tie-up agreement.
* **SC-VEH-04 (Admin Tie-Up Verification)**: Admin reviews tie-up document in Fleet module; approving sets `vendor_vehicle_links.status = APPROVED` and unlocks vehicle for dispatch.
* **SC-VEH-05 (Capacity Boundary Validation)**: Entering minimum capacity greater than rated capacity is rejected with `INVALID_CAPACITY_VALUES`.

### Suite 5: Driver Registration, DL Audit & Transporter Association
* **SC-DRV-01 (Single-Screen Registration)**: Driver registers with mobile, full name, DL number, DL expiry date, primary vendor link, and DL photo; status defaults to `PENDING`.
* **SC-DRV-02 (Expired License Guard)**: Submitting a DL expiry date that is in the past fails validation with `LICENSE_ALREADY_EXPIRED`.
* **SC-DRV-03 (Primary Vendor Roster Association)**: Driver successfully links to an active transporter; appears in the transporter’s driver directory.
* **SC-DRV-04 (Admin DL Verification)**: Admin audits driver credentials and approves record; driver becomes eligible for trip allocation.
* **SC-DRV-05 (Unverified Driver Dispatch Guard)**: Attempting to allocate a driver with status `PENDING` throws a validation error during booking assignment.

### Suite 6: Freight Requirement Ingestion & Validation
* **SC-REQ-01 (Valid Requirement Ingestion)**: Client posts requirement with origin/destination PIN codes, cargo category, quantity, unit, and loading schedule; ID generated as `REQ-YYYYMMDD-####`.
* **SC-REQ-02 (Non-Existent Pincode Handling)**: Ingesting invalid 6-digit PIN codes prompts address lookup warning.
* **SC-REQ-03 (Loading Date in Past Guard)**: Setting a loading datetime earlier than current timestamp is rejected with `INVALID_LOADING_DATETIME`.
* **SC-REQ-04 (Admin Correction Request)**: Admin reviews requirement and requests revisions with notes; client receives notification and requirement status transitions to `CORRECTIONS_REQUESTED`.
* **SC-REQ-05 (Admin Approval for Sourcing)**: Admin approves requirement; status transitions to `UNDER_REVIEW`, unlocking RFQ dispatching.

### Suite 7: Multi-Vendor RFQ Dispatch & Sourcing Isolation
* **SC-RFQ-01 (Targeted Regional RFQ Fan-Out)**: Admin batches requirement and dispatches RFQ to vendors mapped to the origin/destination regional hubs with a +48h deadline.
* **SC-RFQ-02 (Duplicate Dispatch Guard)**: Attempting to dispatch the same requirement to the same vendor twice is rejected by database unique constraints.
* **SC-RFQ-03 (Strict Transporter Isolation)**: Vendor A and Vendor B can view the RFQ; uninvited Vendor C querying the endpoint receives an empty list.
* **SC-RFQ-04 (Vendor RFQ Decline)**: Vendor B declines RFQ citing `NO_LORRY_AVAILABLE`; RFQ status transitions to `DECLINED` without impacting Vendor A.
* **SC-RFQ-05 (Deadline Expiry Guard)**: Attempting to view or submit quotes on an RFQ whose `deadline_at` timestamp has passed is rejected with `DEADLINE_EXPIRED`.

### Suite 8: Vendor Bidding, Revision & Quota Locking
* **SC-BID-01 (Quotation Submission)**: Vendor submits quote with valid numeric rate, vehicle from approved fleet, and licensed driver; status set to `SUBMITTED`.
* **SC-BID-02 (Rate Revision & Versioning)**: Vendor updates rate before deadline; quote version increments to 2, preserving historical audit log.
* **SC-BID-03 (Non-Positive Rate Guard)**: Submitting a bid rate of ₹0 or negative values is rejected with `INVALID_BID_RATE`.
* **SC-BID-04 (Unapproved Vehicle Bidding Guard)**: Attempting to attach a vehicle with pending tie-up approval fails validation.

### Suite 9: Admin Rate Comparison & NECL Margin Engine
* **SC-PRC-01 (Multi-Vendor Comparison Matrix)**: Admin views all submitted bids sorted by lowest rate, evaluating vehicle type and driver validity.
* **SC-PRC-02 (Percentage Margin Computation)**: Admin selects ₹80,000 vendor bid and applies 10% margin; system computes ₹8,000 margin and ₹88,000 taxable subtotal.
* **SC-PRC-03 (Fixed Margin & Additional Surcharges)**: Adding ₹5,000 fixed margin + ₹2,000 tarpaulin fee + ₹1,500 loading detention correctly computes subtotal.
* **SC-PRC-04 (Intrastate GST Calculation)**: Assam-to-Assam transit route calculates 9% CGST + 9% SGST on taxable subtotal.
* **SC-PRC-05 (Interstate GST Calculation)**: Assam-to-West Bengal transit route calculates 18% IGST on taxable subtotal.
* **SC-PRC-06 (Currency Rounding Precision)**: All tax and margin calculations round to nearest integer without fractional paisa truncation errors.

### Suite 10: Client Quotation Issuance, Expiry & Acceptance
* **SC-CQ-01 (Quotation Delivery)**: Admin issues quotation to client; status transitions to `SENT`, and requirement status updates to `CLIENT_QUOTED`.
* **SC-CQ-02 (Confidentiality Protection Audit)**: Client queries quote details; verifying that `vendor_base_cost` and `admin_margin` fields are completely stripped from API payload.
* **SC-CQ-03 (Client Quote Acceptance)**: Client accepts valid quotation; system generates confirmed booking (`BOOK-YYYYMMDD-####`) and updates requirement to `BOOKED`.
* **SC-CQ-04 (Competing Quote Supersession)**: Accepting Quote A automatically transitions competing Quote B and Quote C to `SUPERSEDED`.
* **SC-CQ-05 (Expired Quote Acceptance Guard)**: Client attempting to accept a quotation after `validity_expires_at` is blocked with `QUOTE_EXPIRED`.
* **SC-CQ-06 (Double-Booking Prevention)**: Attempting to accept a second quote on an already-booked requirement throws HTTP 409 Conflict.

### Suite 11: Confirmed Booking Generation & Emergency Bypass
* **SC-BOK-01 (Standard Booking Creation)**: Booking generated with collision-resistant ID `BOOK-YYYYMMDD-####`; status initialized to `CLIENT_ACCEPTED`.
* **SC-BOK-02 (Emergency Direct Bypass Execution)**: Super Admin executes direct booking override with justification string $\ge 10$ characters; action audited in `auth_audit_log`.
* **SC-BOK-03 (Emergency Bypass Validation Guard)**: Executing direct booking override with empty or short justification (<10 chars) is rejected with HTTP 400.

### Suite 12: Fleet Allocation, Roster Match & Conflict Guards
* **SC-FLT-01 (Successful Fleet Allocation)**: Transporter assigns approved vehicle and licensed driver to awarded booking; trip initialized as `TRP-YYYYMMDD-####`.
* **SC-FLT-02 (Driver Vendor Mismatch Guard)**: Transporter attempts to allocate a driver employed by a different transporter; rejected with `DRIVER_VENDOR_MISMATCH`.
* **SC-FLT-03 (Active Vehicle Double-Dispatch Guard)**: Allocating a vehicle currently in `IN_TRANSIT` status on another trip is blocked with HTTP 409 Conflict.
* **SC-FLT-04 (Active Driver Double-Dispatch Guard)**: Allocating a driver currently in `DISPATCHED` status on another trip is blocked with HTTP 409 Conflict.

### Suite 13: Driver Dispatch, Digital LR & 12-Digit e-Waybill
* **SC-DSP-01 (Driver Dispatch Acknowledgment)**: Authorized driver accepts load in cockpit; status transitions from `LORRY_ASSIGNED` to `DISPATCHED`.
* **SC-DSP-02 (Unauthorized Driver Block)**: Driver B attempting to acknowledge Driver A’s trip is rejected with HTTP 403 `DRIVER_UNAUTHORIZED`.
* **SC-DSP-03 (Digital LR Generation)**: System generates collision-resistant `LR-YYYYMMDD-####` and persists record in `documents` under type `DIGITAL_LR`.
* **SC-DSP-04 (Digital LR Idempotency)**: Re-requesting digital LR returns existing document without creating duplicate rows.
* **SC-DSP-05 (12-Digit e-Waybill Validation)**: Valid 12-digit numeric e-Waybill (`^\d{12}$`) is accepted and linked to trip; non-numeric or 10-digit formats are rejected with HTTP 400.

### Suite 14: GPS Telemetry, Haversine Geofencing & Milestone Sequence
* **SC-TRK-01 (Location Telemetry Ingestion)**: Ingesting valid latitude, longitude, speed, and heading updates cached coordinates on trip record.
* **SC-TRK-02 (Out-of-Bounds Coordinate Guard)**: Ingesting coordinates outside latitude (-90 to +90) or longitude (-180 to +180) fails with `INVALID_COORDINATES`.
* **SC-TRK-03 (Pickup Geofence Arrival Trigger)**: Telemetry ping within 1.0 km radius of pickup coordinates auto-transitions status to `AT_LOADING` and logs waypoint event.
* **SC-TRK-04 (Destination Geofence Arrival Trigger)**: Telemetry ping within 1.0 km radius of delivery coordinates auto-transitions status to `AT_UNLOADING` and logs waypoint event.
* **SC-TRK-05 (Milestone Sequence Enforcement)**: Attempting to transition directly from `DISPATCHED` to `DELIVERED` without passing through intermediate milestones is rejected with `INVALID_MILESTONE_TRANSITION`.

### Suite 15: Weighbridge Scale Ingestion & Industrial Tolerance
* **SC-WB-01 (Loading Weighment Ingestion)**: Ingesting gross weight = 40.0 MT and tare weight = 12.0 MT correctly computes net weight = 28.0 MT; status set to `MATCHED`.
* **SC-WB-02 (Invalid Weight Logic Guard)**: Gross weight less than or equal to tare weight is rejected with `INVALID_WEIGHTS`.
* **SC-WB-03 (Unloading Weighment within Tolerance)**: Loading net = 28.0 MT, Unloading net = 27.85 MT (difference = 0.15 MT $\le$ 0.2 MT tolerance); status set to `TOLERANCE_ACCEPTED`.
* **SC-WB-04 (Weight Discrepancy Flagging)**: Loading net = 28.0 MT, Unloading net = 27.5 MT (difference = 0.5 MT > 0.2 MT tolerance); record flagged as `DISCREPANCY` and trip flagged with `has_weight_discrepancy = true`.

### Suite 16: Electronic POD Ingestion, Consignee Stamp & Document Clearance
* **SC-POD-01 (e-POD Submission)**: Driver uploads signed delivery receipt image, receiver name, clean condition, and consignee stamp verification; status set to `PENDING`.
* **SC-POD-02 (Missing Receiver Name Guard)**: Submitting e-POD without receiver name fails with HTTP 400 `RECEIVER_NAME_REQUIRED`.
* **SC-POD-03 (Admin POD Rejection)**: Admin rejects blurry POD without a rejection reason (blocked); providing a reason sets document status to `REJECTED` and alerts driver for re-upload.
* **SC-POD-04 (Admin POD Approval & Trip Completion)**: Admin approves clean POD with clear consignee stamp; document verified and trip transitions to `COMPLETED`.

### Suite 17: Damage & Shortage Claim Filing & Settlement Gates
* **SC-CLM-01 (Damage Claim Filing)**: Client/Admin files damage claim with photographic proof, item description, and ₹25,000 claimed amount; claim ID generated as `CLM-YYYYMMDD-####`.
* **SC-CLM-02 (Trip Completion Gate on Active Claim)**: Approving an e-POD on a trip with an open claim holds trip status at `DELIVERED` and strictly blocks `COMPLETED`.
* **SC-CLM-03 (Admin Claim Settlement Resolution)**: Admin resolves damage claim with approved settlement of ₹18,000; trip `has_active_claims` flag is cleared, unblocking trip completion.

### Suite 18: Commercial Tax Invoicing (GST) & Payment Ingestion
* **SC-INV-01 (Client Invoice Generation)**: Invoicing delivered booking generates `INV-YYYYMMDD-####` with Net-30 due date and correct GST breakdown.
* **SC-INV-02 (Confidentiality Audit on Invoice)**: Client invoice payload is audited to confirm transporter purchase rates and profit margins are completely omitted.
* **SC-INV-03 (Partial Payment Ingestion)**: Client records ₹50,000 payment against ₹100,000 invoice with valid bank UTR; status transitions to `PARTIALLY_PAID`.
* **SC-INV-04 (Full Balance Clearance)**: Subsequent ₹50,000 payment clears invoice balance; status transitions to `PAID`, and booking updates to `PAYMENT_COMPLETED`.
* **SC-INV-05 (Mandatory Bank UTR Guard)**: Recording a payment without a transaction UTR reference fails with HTTP 400 `UTR_REQUIRED`.

### Suite 19: Transporter Payout Settlement & Section 194C TDS Engine
* **SC-PAY-01 (Section 194C Individual 1% TDS)**: Transporter PAN has 4th char `'P'`; system calculates exactly 1.0% TDS on gross freight.
* **SC-PAY-02 (Section 194C Corporate 2% TDS)**: Transporter PAN has 4th char `'C'`; system calculates exactly 2.0% TDS on gross freight.
* **SC-PAY-03 (Section 206AA Penal 20% TDS)**: Transporter PAN is missing or unverified; system calculates 20.0% penal TDS.
* **SC-PAY-04 (Deduction Calculations)**: Gross rate ₹80,000 - 2% TDS (₹1,600) - Advance (₹20,000) - Settled Claim (₹5,000) correctly computes Net Payable = ₹53,400.
* **SC-PAY-05 (Bank Disbursal Recording)**: Finance manager inputs bank disbursement UTR; payout status transitions to `DISBURSED`.
* **SC-PAY-06 (Transporter Slip Confidentiality)**: Payout slip payload is audited to confirm client billing rate and platform margin are completely omitted.

### Suite 20: Strict Commercial Confidentiality & Zero Data Leak
* **SC-SEC-01 (Penetration Test: Client Querying Vendor Cost)**: Crafting client API requests attempting to project `vendor_base_cost` or `admin_margin` returns null/undefined.
* **SC-SEC-02 (Penetration Test: Vendor Querying Client Rate)**: Transporter querying RFQ or booking endpoints cannot access client freight amounts or platform margins.
* **SC-SEC-03 (Penetration Test: Driver Querying Commercial Rates)**: Driver mobile endpoints are verified to contain zero financial rates (only cargo type, weight, and route).
* **SC-SEC-04 (Cross-Vendor Data Breach Attempt)**: Vendor A attempting to access Vendor B's RFQ details via direct ID tampering receives HTTP 403 Forbidden.

### Suite 21: Full 16-Step Master E2E Lifecycle Integration
* **SC-E2E-01 (Master End-to-End Golden Flow)**: Complete unbroken execution:
  Client Registration & KYC $\to$ Requirement Submission $\to$ Admin Sourcing & RFQ Fan-Out $\to$ Vendor Bidding $\to$ Margin Engine & Client Quote $\to$ Client Acceptance & Booking $\to$ Fleet Allocation & Conflict Guard $\to$ Driver Dispatch & Digital LR $\to$ Geofencing Telemetry $\to$ Loading Weighment $\to$ Transit Milestones $\to$ Unloading Weighment $\to$ Consignee-Stamped ePOD Upload $\to$ Admin Document Clearance $\to$ Commercial Invoicing (GST) $\to$ Transporter Payout (Section 194C TDS) $\to$ Booking Closure & Ledger Reconciliation.

---

## 5. Guidelines for Excel Test Case Authoring & Execution

When your QA engineering team drafts individual test cases in Excel:
1. **One Assertion per Test Case**: Break compound scenarios into discrete test rows (e.g., separate test cases for verifying gross weight > tare weight, slip document URL upload, and tolerance acceptance status).
2. **Standardize Test Data Columns**: Explicitly document exact inputs such as test PANs (`AABCT1001A` vs `AABCV1001P`), sample coordinates (Beltola Inland Depot vs Siliguri Transport Nagar), and vehicle plate formats (`AS-01-E2E-1001`).
3. **Traceability Mapping**: Ensure the `Scenario_Ref` column strictly maps back to the corresponding Scenario ID in Section 4 of this PRD document for 100% requirements traceability.
4. **Automate via Regression Suites**: These scenarios can be cross-referenced with the automated test scripts located in `scripts/validation/` (`verify-master-e2e-workflow.js`, `test-phase4` through `test-phase11`).

---
*End of THE TRUCKX Platform PRD & QA Test Concepts Framework Document.*

