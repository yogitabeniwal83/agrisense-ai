# System overview

AgriSense AI uses three React single-page applications, a Node.js modular monolith, and an
independent Python AI service. This separation keeps interactive portal delivery, transactional
business workflows, and compute-heavy AI workloads in boundaries suited to each concern.

```text
Farmer Web ─┐
Business Web ├── REST ──> NestJS API ──┬──> PostgreSQL
Admin Web ──┘                          ├──> Redis
                                      └── HTTP ──> FastAPI AI Service
```

## Why this shape

- React SPAs provide focused experiences for farmers, agricultural businesses, and platform
  administrators while sharing design primitives and contracts.
- The NestJS modular monolith keeps authentication, users, farms, crops, accounting, equipment,
  payments, subscriptions, notifications, and other business workflows transactional and easy to
  evolve without distributed-system overhead.
- The FastAPI service owns computer vision, machine learning, predictions, embeddings, RAG
  processing, and AI inference. It does not duplicate ordinary business APIs.

The architecture intentionally avoids premature microservices. Modules can be extracted only when
real scaling, ownership, or deployment constraints justify the operational cost.
