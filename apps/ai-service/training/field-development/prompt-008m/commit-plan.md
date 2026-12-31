# Proposed future Git checkpoint plan

This is a proposal only. Nothing is staged or committed.

1. **Disease database and authorization** - Prisma schema/migration, seed data,
   RBAC constants, NestJS module registration, and matching backend tests.
2. **Disease API and private storage** - NestJS controller/service/client,
   validation, private image storage, configuration examples, and API docs.
3. **AI inference runtime** - FastAPI disease modules, safe dependency manifests,
   Docker configuration, metadata example, and runtime tests.
4. **Farmer disease UI** - routes, scanner/detail/history components, hooks,
   shared types/validation, and frontend tests.
5. **Training and evaluation tooling** - source scripts and tests only; exclude
   downloaded datasets, runs, checkpoints, and model binaries.
6. **Governance evidence** - Prompt 008D-008M policies, manifests, reports, and
   checksums after a dedicated artifact review.
7. **Documentation and safe examples** - architecture/API docs and placeholder
   .env.example files after secret scanning.

Never commit real .env, credentials, API keys, farmer images, datasets,
TorchScript/checkpoint binaries, training-run output, caches, logs, or temp files.
