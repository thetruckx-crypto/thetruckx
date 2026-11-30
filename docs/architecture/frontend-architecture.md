# Frontend Architecture (`apps/admin`)

The Admin Portal is built with **React 18**, **TypeScript**, **React Router DOM v7**, **Vite 6**, **Lucide React**, and **pure CSS** (`src/styles/index.css` and `src/styles/theme.css`).

## Directory Structure

```text
apps/admin/
├── public/                 # Static public assets & firebase-messaging-sw.js
├── src/
│   ├── assets/images/      # Branded logos and barrel exports (index.ts)
│   ├── components/         # Domain-grouped feature modules & shared UI
│   │   ├── auth/           # LoginScreen, TwoFactorScreen, auth tests
│   │   ├── bookings/       # BookingsModule, CreateBooking
│   │   ├── clients/        # ClientDirectory, ClientProfile, CreateClient, EditClientModal
│   │   ├── common/         # BrandLogo, DateRangePicker, DocumentPreviewModal, GlobalSearchModal, NotificationsDrawer, Skeleton, ToastContainer
│   │   ├── communications/ # CommunicationsModule
│   │   ├── dashboard/      # DashboardScreen & tests
│   │   ├── documents/      # DocumentClearanceModule
│   │   ├── drivers/        # DriverVerificationQueue, DriverDetailsDrawer, DriverLicenceAudit
│   │   ├── exceptions/     # ExceptionsModule, ExceptionDetailView
│   │   ├── fleet/          # SharedVehicleMasterDirectory, CreateSharedVehicle, VehicleVerificationScreen, VehicleComplianceWorkspace, VendorVehicleTieupApproval
│   │   ├── payments/       # PaymentsModule, PaymentHistoryView
│   │   ├── pod/            # PODModule
│   │   ├── pricing/        # PricingModule
│   │   ├── quotations/     # QuotationsModule, VendorQuotationsModule
│   │   ├── reports/        # ReportsModule
│   │   ├── requirements/   # RequirementsModule, CreateRequirement
│   │   ├── settings/       # SettingsModule
│   │   ├── superadmin/     # AdminUserManagement, RBACManagement, CommercialAnalytics, AuditLogs, SystemParameters
│   │   ├── tracking/       # TrackingModule, TripDetailView
│   │   ├── vendors/        # VendorDirectory, VendorProfile, VendorDocumentApprovals, VendorVerificationRequests, InviteVendor, EditVendorModal, VendorMobileRegistrationModal
│   │   └── weighbridge/    # WeighbridgeModule
│   ├── config/             # Branding tokens (branding.ts)
│   ├── context/            # AuthContext.tsx, ToastContext.tsx
│   ├── services/           # draftService.ts, firebase.ts, pincodeService.ts, vehicleService.ts
│   ├── styles/             # index.css, theme.css
│   ├── utils/              # api.ts, fileCompressor.ts, idGenerator.ts, supabase.ts, vendorDocHelpers.ts
│   ├── App.tsx             # Shell, 5-group workflow sidebar, lazy-loaded routes, RBAC guards
│   └── main.tsx            # React root mount & stylesheet imports
├── package.json
├── tsconfig.json
├── vite.config.ts
└── vitest.config.ts
```

## Key Patterns

- **Lazy Route Loading**: All domain modules in `App.tsx` are loaded via `React.lazy()` wrapped in `<Suspense>` and `<ModuleErrorBoundary>`.
- **RBAC Enforcement**: `RequirePermission` and `RequireSuperAdmin` enforce role-based and action-level access via `AuthContext`.
- **Styling**: Custom CSS variables and classes in `src/styles/theme.css` and `src/styles/index.css` (Tailwind CSS is not installed).
