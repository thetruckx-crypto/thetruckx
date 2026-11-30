# Database Architecture (`database` & `server/prisma`)

THE TRUCKX uses **PostgreSQL on Supabase** with **Row-Level Security (RLS)**, **Realtime subscriptions**, and **Prisma** schema definitions.

## Locations

- `database/migrations/`: 33 sequential SQL migration files (`20261004000001` through `20261130000033`) covering:
  - Admin users & RBAC permissions (`create_admin_users`, `production_admin_auth`)
  - OTP verification system (`auth_otp_system`, `fix_otp_verifications_permissions`)
  - Client, Vendor, Vehicle, and Driver registration & KYC approvals
  - Requirements, RFQs, Commercial Pricing & Margin Engine, Quotations, Bookings
  - Trips, Digital LR/Waybill, Realtime Tracking, ePOD, Weighbridge, Damage Claims, Invoicing & Settlements
  - Unified ID management and cross-role duplicate mobile/email prevention
- `database/seeds/dev_sample_data.sql`: Development seed script (not used in production).
- `server/prisma/schema.prisma`: Prisma schema file for `prisma generate` / `prisma db push`.
