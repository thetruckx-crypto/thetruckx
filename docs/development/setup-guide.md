# Development Setup Guide

## Prerequisites
- Node.js 18+ and npm
- Supabase project credentials (`.env` in `apps/admin`, `apps/mobile`, `server`)
- Firebase service account (`server/service-account.json`) for push notifications

## Running Locally

### 1. Backend Server (port 5000)
```bash
npm --prefix server run dev
```

### 2. Admin Web Portal (port 5174)
```bash
npm --prefix apps/admin run dev
```

### 3. Mobile App (Expo)
```bash
npm --prefix apps/mobile run start
```

## Build & Validation Commands

```bash
# Build server
npm --prefix server run build

# Build admin portal
npm --prefix apps/admin run build

# Run admin Vitest suite
npm --prefix apps/admin test

# Typecheck mobile app
node apps/mobile/node_modules/typescript/bin/tsc --noEmit -p apps/mobile/tsconfig.json
```
