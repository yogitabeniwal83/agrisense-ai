# Backend architecture

The main API is a Node.js + TypeScript NestJS modular monolith. Public REST endpoints are versioned
under `/api/v1`; Swagger remains deliberately mounted at `/api/docs`.

Each future domain module should normally contain:

1. Controllers for HTTP transport and OpenAPI documentation.
2. DTOs using `class-validator` and `class-transformer`.
3. Services for application and domain behavior.
4. Repository interfaces/implementations for persistence.
5. Prisma-backed database access through the shared database boundary.
6. Explicit integrations for Redis, weather, markets, payments, AWS, or the AI service.

Controllers remain thin. Business rules stay in services, persistence details stay in repositories,
and external systems remain behind integration boundaries. Global validation rejects unexpected
fields and transforms valid inputs into typed DTOs.
