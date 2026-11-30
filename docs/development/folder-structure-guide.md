# Folder Structure Guide

## Where to Add New Files

| Item Type | Admin (`apps/admin/src`) | Mobile (`apps/mobile/src`) | Backend (`server/src`) |
|---|---|---|---|
| Feature UI / Screen | `components/<domain>/` | `screens/<role>/<feature>/` | — |
| Shared UI Component | `components/common/` | `components/` | — |
| API / Domain Service | `services/` | `services/` | `services/` |
| Context / Provider | `context/` | — | — |
| Utilities & Helpers | `utils/` | `utils/` | `services/` |
| Stylesheets | `styles/` | `theme.ts` | — |
| Branding & Config | `config/` | `config/` | `config.ts` |
| Static Assets | `assets/images/` or `public/` | `assets/` | — |
| DB Migrations | — | — | `database/migrations/` |
