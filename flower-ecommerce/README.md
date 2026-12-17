# Bloom & Bliss – Fresh Flower E-Commerce (Sri Lanka)

> "Bloom & Bliss" is a **temporary brand name**. Business name, address, phone, e-mail, delivery charges
> and PayHere merchant details are all configuration (see `BusinessSetting`, `DeliveryZone`,
> `DeliverySlot` tables) – nothing is hardcoded.

Monorepo:

```
flower-ecommerce/
  frontend/            Next.js (App Router) + TypeScript + Tailwind + shadcn/ui
  backend/             Express + TypeScript + Prisma + MySQL 8
  docs/                Architecture, API and deployment docs
  docker-compose.yml   MySQL 8 (+ backend / frontend dev containers)
```

## Status

| Phase | Status |
|---|---|
| 1 Architecture & environment | ✅ scaffolded |
| 2 Database schema, migration, seed | ✅ (see verification notes in `docs/`) |
| 3 Authentication, Customer & Address APIs + Auth UI | ✅ verified |
| 4–10 | not started |

## Prerequisites
Node.js ≥ 20, npm, Docker Desktop.

## Local setup (development)

```powershell
# 1. Database (MySQL 8 on host port 3307, persistent volume `mysql_data`)
copy .env.example .env
docker compose up -d mysql
docker compose ps            # wait for "healthy"

# 2. Backend
cd backend
copy .env.example .env
npm install
npx prisma migrate deploy    # or `npm run prisma:migrate` while developing
npm run db:seed
npm run dev                  # http://localhost:4000/api/v1/health

# 3. Frontend
cd ../frontend
copy .env.example .env.local
npm install
npm run dev                  # http://localhost:3000
```

### Development-only admin account (seed)
Created by `npm run db:seed` from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` in `backend/.env`
(defaults in `.env.example`: `admin@bloomandbliss.local` / `ChangeMe!Dev123`).
**These are local development credentials only. Never seed or reuse them in production.**
The seed refuses to run when `NODE_ENV=production`.

## External services
Cloudinary, PayHere and SMTP credentials are supplied later via environment variables.
Until then those integrations run in mock/disabled mode and are **not** verified against live services.

## Stock model
`Inventory.onHand` / `reserved`; `available = onHand - reserved`. Database CHECK constraints enforce
`onHand >= 0`, `reserved >= 0`, `reserved <= onHand`. `StockReservation` rows carry an `expiresAt`;
an automatic release job is intentionally **not implemented yet** (the schema/index supports it).
