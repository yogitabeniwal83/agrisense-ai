# Docker infrastructure

Service Dockerfiles live beside each application. The root Compose file coordinates the local
development stack and uses health checks for PostgreSQL, Redis, NestJS, and FastAPI.
