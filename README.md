# AgriSense AI

## Overview

AgriSense AI is an AI-powered smart agriculture SaaS platform. This repository is the production-
oriented foundation for three web portals, the core business API, and a separate AI service. Prompt
001 intentionally includes infrastructure, health endpoints, shared packages, tests, and developer
tooling—not business features.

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

Start PostgreSQL, then generate the client and create a named migration after adding a real model.

## Prisma

```bash
pnpm prisma:generate
pnpm prisma:migrate -- --name describe_your_change
pnpm prisma:studio
```

Prompt 001 deliberately contains no business tables, so there is no initial migration yet.

## Testing

```bash
pnpm test
cd apps/ai-service && pytest
```

The portal suites verify their initialized home experiences. The NestJS suite exercises
`GET /api/v1/health`; Pytest exercises `GET /health`.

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
| NestJS health   | http://localhost:4000/api/v1/health |
| Swagger         | http://localhost:4000/api/docs      |
| FastAPI health  | http://localhost:8000/health        |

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
