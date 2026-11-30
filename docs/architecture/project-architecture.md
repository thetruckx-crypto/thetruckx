# THE TRUCKX — Project Architecture

THE TRUCKX is a B2B Lorry Transport Brokerage & Operations Management Platform organized as a monorepo with three primary applications plus shared database migrations and operational scripts.

## Repository Layout

```text
THETRUCKX/
├── apps/
│   ├── admin/          # React 18 + Vite + TypeScript Web Admin Portal
│   └── mobile/         # React Native (Expo SDK 51) Mobile App (Client, Vendor, Driver)
├── server/             # Node.js + Express + TypeScript Backend API & Notification Service
├── database/           # SQL migrations, schemas, seeds, and RLS policies
├── document/           # Product Requirements Document (THE_TRUCKX_PRD.md)
├── docs/               # Architecture, module, development, and audit documentation
├── scripts/            # Database SQL helpers, icon generators, and E2E validation scripts
└── _cleanup_review/    # Quarantined unused/duplicate/stale files (excluded from builds)
```

## Core System Interactions

1. **Admin Portal (`apps/admin`)**: Connects directly to Supabase (with RLS) for operational queries/realtime updates and calls `server` REST endpoints (`/admin/*`, `/api/*`, `/database/*`) via `src/utils/api.ts` for privileged operations (user deletion, OTP, notifications, booking creation).
2. **Mobile App (`apps/mobile`)**: Single Expo React Native app serving three roles (`CLIENT`, `VENDOR`, `DRIVER`) routed through `App.tsx`, backed by `authService.ts`, `clientService.ts`, `vendorService.ts`, `driverService.ts`, and `notificationService.ts`.
3. **Backend Server (`server`)**: Express server (`src/index.ts`) using Supabase Service Role, Prisma schema (`prisma/schema.prisma`), Firebase Admin SDK (`firebase-admin`) for push notifications, and configurable OTP providers (`MockOTPProvider`, `SMSGatewayProvider`, `FCMOTPProvider`).
4. **Database (`database/` & Supabase)**: PostgreSQL with Row-Level Security (RLS) policies, Supabase Realtime subscriptions, and sequential migrations (`20261004000001` through `20261130000033`).
