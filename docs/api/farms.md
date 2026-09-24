# Farm API

All routes are under `/api/v1`, require a bearer access token, and derive the tenant from the authenticated organization. Clients cannot set `organizationId` or `createdByUserId`.

| Method | Route            | Permission    | Purpose                     |
| ------ | ---------------- | ------------- | --------------------------- |
| POST   | `/farms`         | `farm.create` | Create a farm               |
| GET    | `/farms`         | `farm.read`   | Paginated tenant farm list  |
| GET    | `/farms/:farmId` | `farm.read`   | Farm summary and allocation |
| PATCH  | `/farms/:farmId` | `farm.update` | Update mutable farm data    |
| DELETE | `/farms/:farmId` | `farm.delete` | Soft-archive a farm         |

List filters are `page`, `limit`, `search`, `status`, `farmType`, `state`, `district`, `sortBy`, and `sortOrder`. The response uses `items` plus `{ page, limit, total, totalPages }`. Decimal values are serialized as strings.

A farm cannot be archived while it has active fields (`FARM_HAS_ACTIVE_FIELDS`). Its area cannot be reduced below active field allocation (`FARM_AREA_BELOW_ALLOCATED_FIELDS`). Cross-tenant IDs return `FARM_NOT_FOUND` without revealing resource existence.
