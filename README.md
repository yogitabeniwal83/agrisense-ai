# AgriSense AI

## Overview

AgriSense AI is an AI-powered smart agriculture SaaS platform. This repository is the production-
oriented foundation for three web portals, the core business API, and a separate AI service. The
farmer portal now includes secure authentication, user profiles, farmer organizations, team
invitations, multi-tenant isolation, and database-backed RBAC.
It also supports farmer profiles, tenant-scoped farms and fields, exact area allocation, and a live
farmer dashboard.

## Architecture

```text
React Farmer Portal ──┐
React Business Portal ├──────────────┐
React Admin Portal ───┘              │
                                     ▼
                               Node.js + NestJS
                                     │
                              ┌──────┴──────┐
                              │             │
                         PostgreSQL       Redis
                              │
                              └── future S3

NestJS ── HTTP ──> FastAPI AI Service
```

The Node.js/NestJS modular monolith owns business workflows. Python/FastAPI is reserved for ML
inference, computer vision, predictions, embeddings, RAG, and related AI processing. See
[`docs/architecture/system-overview.md`](docs/architecture/system-overview.md).

## Technology stack

- Frontend: React, TypeScript, Vite, React Router, Tailwind CSS, shadcn/ui foundation, TanStack Query,
  React Hook Form, Zod, Zustand, Axios, and Recharts
- Backend: Node.js, TypeScript, NestJS, REST, Swagger/OpenAPI, class-validator, and Prisma
- Data: PostgreSQL and Redis
- AI: Python, FastAPI, Pydantic, Uvicorn, and Pytest
- Tooling: pnpm workspaces, Turborepo, ESLint, Prettier, Vitest, Jest, Docker Compose, GitHub Actions

## Repository structure

```text
apps/
├── farmer-web/       # Farmer React SPA (port 3000)
├── business-web/     # Agricultural business React SPA (port 3001)
├── admin-web/        # Platform administration React SPA (port 3002)
├── api/              # NestJS business API (port 4000)
└── ai-service/       # FastAPI AI boundary (port 8000)
packages/
├── ui/               # Shared React primitives
├── types/            # Shared TypeScript contracts
├── validation/       # Shared Zod schemas
├── eslint-config/    # Shared lint foundation
└── tsconfig/         # Strict shared TypeScript configurations
infrastructure/       # Docker, AWS, Terraform, and Nginx boundaries
docs/                 # Product, architecture, API, database, AI, security, deployment
scripts/              # Cross-workspace automation
.github/workflows/    # Continuous integration
```

## Crop lifecycle

The farmer portal and NestJS API support global crop/variety reference data, tenant-scoped crop cycles, field-area allocation, lifecycle stage history, manual activities, harvest/failure completion, and crop-aware dashboard totals. See [crop lifecycle architecture](docs/architecture/crop-lifecycle.md) and [crop cycle APIs](docs/api/crop-cycles.md).

## Farm weather intelligence

The farmer portal exposes current conditions, hourly and daily forecasts, threshold-based insights,
and tenant-scoped weather alerts at `/weather`. The API uses farm or field coordinates, caches
normalized provider data in Redis, persists historical snapshots, and can serve explicitly labelled
stale data during provider outages. See the [weather API](docs/api/weather.md),
[weather architecture](docs/architecture/weather-architecture.md), and
[weather database model](docs/database/weather-intelligence.md).

## Farm accounting

Farm accounting is available at `/accounting` with tenant-scoped expense and income records,
payment tracking, counterparties, receipt attachments, CSV export, and farm/crop profitability.
Costs entered on crop activities are posted into the accounting ledger automatically and are not
counted twice. See the [accounting API](docs/api/accounting.md),
[report definitions](docs/api/accounting-reports.md), and
[accounting domain architecture](docs/architecture/accounting-domain.md).

## Agricultural market intelligence

Official latest-available mandi prices, comparable history, deterministic insights, target-price
watches, and crop-cycle value context are available at `/market-prices`. The implementation uses
explicit commodity mappings and never substitutes fabricated prices when the provider is not
configured. See the [market price API](docs/api/market-prices.md),
[market intelligence rules](docs/api/market-intelligence.md), and
[market architecture](docs/architecture/market-price-architecture.md).

## Prerequisites

- Node.js 20 or newer (Node.js 22 recommended)
- Corepack and pnpm 10
- Python 3.12 for local AI service development
- Docker Desktop with Compose for the complete stack

Enable the pinned pnpm version if needed:

```bash
corepack enable
corepack prepare pnpm@10.15.1 --activate
```

## Installation

```bash
pnpm install
```

## Environment setup

Copy the root and application example files without committing the resulting secrets:

```bash
cp .env.example .env
cp apps/farmer-web/.env.example apps/farmer-web/.env
cp apps/business-web/.env.example apps/business-web/.env
cp apps/admin-web/.env.example apps/admin-web/.env
cp apps/api/.env.example apps/api/.env
```

The checked-in defaults are suitable only for local development. Never put credentials in example
files or source code.

## Running with pnpm

Start all JavaScript/TypeScript applications:

```bash
pnpm dev
```

Start the AI service separately:

```bash
cd apps/ai-service
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Running with Docker

```bash
docker compose up --build
```

Stop the stack with `docker compose down`. Add `--volumes` only when you intentionally want to erase
the local PostgreSQL and Redis data volumes.

## Database setup

The local database URL defaults to:

```text
postgresql://postgres:postgres@localhost:5432/agrisense
```

Start PostgreSQL, apply the checked-in authentication migration, then seed the RBAC catalog.
The farm-domain migration preserves existing authentication and organization data.

## Prisma

```bash
pnpm prisma:generate
pnpm prisma:migrate
pnpm prisma:seed
pnpm prisma:studio
```

Optional demo data is separate from the production RBAC seed:

```bash
DEVELOPMENT_SEED_USER_EMAIL=farmer@example.com pnpm prisma:seed:development
```

Set `SEED_SUPER_ADMIN_EMAIL` and `SEED_SUPER_ADMIN_PASSWORD` only when an initial platform
administrator is intentionally required. The normal farmer registration flow never creates a super
administrator.

## Testing

```bash
pnpm test
cd apps/ai-service && pytest
```

The suites cover the protected farmer portal, token security primitives, the NestJS health endpoint,
and the FastAPI health endpoint. Authentication API behavior is also designed for database-backed
integration testing against an isolated PostgreSQL database.

## Linting

```bash
pnpm lint
pnpm format:check
```

## Building

```bash
pnpm typecheck
pnpm build
```

## Application URLs

| Application     | URL                                 |
| --------------- | ----------------------------------- |
| Farmer Portal   | http://localhost:3000               |
| Business Portal | http://localhost:3001               |
| Admin Portal    | http://localhost:3002               |
| NestJS health   | http://localhost:4100/api/v1/health |
| Swagger         | http://localhost:4100/api/docs      |
| FastAPI health  | http://localhost:8000/health        |

The farmer portal opens at `/login`; registration creates the user's farmer organization and signs
them in. Authentication and tenant rules are documented in [`docs/api/authentication.md`](docs/api/authentication.md),
[`docs/security/authentication-security.md`](docs/security/authentication-security.md),
[`docs/security/rbac.md`](docs/security/rbac.md), and [`docs/security/multi-tenancy.md`](docs/security/multi-tenancy.md).

Farm management is available at `/farms`, `/farms/new`, `/farms/:farmId`, and
`/farms/:farmId/edit`. Field management is available at `/fields`, `/fields/:fieldId`, and the
nested create route `/farms/:farmId/fields/new`. API details are in
[`docs/api/farms.md`](docs/api/farms.md) and [`docs/api/fields.md`](docs/api/fields.md).

## Troubleshooting

- If `pnpm` is unavailable, enable Corepack and activate the package-manager version above.
- If a port is occupied, stop the conflicting process; Vite uses strict ports to avoid silently
  serving a portal on the wrong URL.
- If the API cannot start, verify PostgreSQL is reachable and `DATABASE_URL` is correct.
- If Docker reports unhealthy dependencies, inspect them with `docker compose ps` and
  `docker compose logs <service>`.
- If Prisma environment resolution fails, ensure `apps/api/.env` or `DATABASE_URL` is present.

## Future roadmap

Development proceeds from authentication/RBAC through farm and crop management, intelligence and AI
features, marketplace/payments, richer portals, notifications, AWS deployment, and production
hardening. The complete sequence is in
[`docs/architecture/future-modules.md`](docs/architecture/future-modules.md).
