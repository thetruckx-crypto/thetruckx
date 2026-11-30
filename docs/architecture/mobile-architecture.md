# Mobile Architecture (`apps/mobile`)

The Mobile App is built with **Expo (~51.0.38)**, **React Native (0.74.5)**, **TypeScript**, **Supabase JS**, and **React Native Firebase** (`@react-native-firebase/app`, `@react-native-firebase/messaging`).

## Directory Structure

```text
apps/mobile/
├── assets/                 # App icons, splash, hero/empty graphics, transparent brand logos
├── src/
│   ├── components/         # Reusable UI components (auth/, BrandLogoHeader, BottomNavBars, modals)
│   ├── config/             # branding.ts, firebase.ts
│   ├── screens/            # Role- and feature-organized screens with barrel index.ts exports
│   │   ├── auth/           # login/, otp/, password/, registration/
│   │   ├── client/         # bookings/, dashboard/, onboarding/, quotations/, requirements/, shipments/
│   │   ├── common/         # notifications/, onboarding/, profile/, settings/
│   │   ├── driver/         # dashboard/, documents/, registration/, trips/
│   │   └── vendor/         # bookings/, dashboard/, fleet/, hubs/, registration/, rfqs/, trips/
│   ├── services/           # authService.ts, clientService.ts, vendorService.ts, driverService.ts, documentWorkflowService.ts, notificationService.ts, notificationCatalog.ts
│   ├── utils/              # Mobile helpers & formatters
│   ├── supabase.ts         # Supabase client configured with AsyncStorage
│   ├── theme.ts            # Shared colors, spacing, and typography tokens
│   └── types.ts            # Shared TypeScript interfaces
├── App.tsx                 # Root navigation & role-based flow controller
├── app.json                # Expo configuration (com.thetruckx)
└── tsconfig.json           # TypeScript config (excludes scripts/ and *.test.*)
```
