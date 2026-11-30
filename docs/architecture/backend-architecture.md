# Backend Architecture (`server`)

The backend API server is built with **Node.js**, **Express 4**, **TypeScript**, **Supabase Admin Client**, **Prisma**, and **Firebase Admin SDK**.

## Directory Structure

```text
server/
├── prisma/
│   └── schema.prisma       # Prisma schema mirroring core database tables
├── src/
│   ├── middleware/
│   │   ├── auth.ts         # JWT & Supabase token auth, role guards, RBAC permission middleware
│   │   └── idempotency.ts  # Idempotency response cache middleware
│   ├── services/
│   │   ├── otp/            # OTPServiceFactory, MockOTPProvider, SMSGatewayProvider, FCMOTPProvider, types
│   │   ├── idGenerator.ts  # Server-side THE TRUCKX ID generation & display formatting
│   │   ├── notificationService.ts # Push (FCM) + DB notification dispatch
│   │   └── permissionService.ts   # Server-side RBAC permission resolution
│   ├── utils/
│   │   └── fileStorage.ts  # Persistent JSON file storage for user registry & admin drafts
│   ├── config.ts           # Environment & service configuration
│   ├── supabase.ts         # Supabase Service Role client
│   └── index.ts            # Express app setup, middleware, and REST API endpoints
├── package.json
└── tsconfig.json
```

## Notes
- `src/index.ts` serves as the single entrypoint (`npm run dev` via `tsx watch src/index.ts`, `npm run build` via `tsc`, `npm start` via `node dist/index.js`).
- `service-account.json` is gitignored; `service-account.example.json` documents the expected Firebase Admin credential structure.
