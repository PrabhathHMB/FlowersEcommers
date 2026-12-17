# Phase 1–2 verification log (2026-12-16)

| Check | Result |
|---|---|
| Docker daemon reachable | ✅ Docker 29.9.3 |
| `docker compose config` | ✅ valid |
| MySQL 8.0 container `bloom-mysql` | ✅ healthy (host port 3307, volume `mysql_data`) |
| Backend `npm run build`, `lint`, `typecheck` | ✅ |
| Frontend `npm run build`, `lint` | ✅ |
| `prisma validate` / `generate` | ✅ Prisma 6.19.3 |
| Migration `20261216060021_init` applied | ✅ 33 tables (incl. `_migrations`), 11 CHECK constraints |
| CHECK enforcement test (`reserved > onHand`) | ✅ rejected with error 3819 |
| Seed run twice (idempotent) | ✅ 10 categories, 32 products, 93 variants, 64 images, 4 zones, 4 slots, 3 coupons |
| Seed image URLs | ✅ 49 Wikimedia Commons thumbnails returned HTTP 200 `image/*` (sources/licences in `backend/prisma/seed-images.json`) |

## Not verified / known limits
- Backend and frontend **Docker images were not built or run** (only `mysql` service started). Compose file validated only.
- Seed images are dev placeholders from Wikimedia Commons (CC licences – attribution needed if used publicly). Replace with Cloudinary photography.
- Stock-reservation auto-release is schema-only (`StockReservation.expiresAt`, index `(status, expiresAt)`); no scheduler yet.
- `npm audit` reports 24 backend vulnerabilities (mostly dev-tooling); to be triaged in Phase 9.
- Prisma warns `package.json#prisma` is deprecated; migrate to `prisma.config.ts` before Prisma 7.
