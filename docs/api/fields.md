# Field API

Fields are organization-owned plots inside a farm. Every operation checks both the authenticated organization and farm ownership.

| Method | Route                   | Permission     | Purpose                           |
| ------ | ----------------------- | -------------- | --------------------------------- |
| POST   | `/farms/:farmId/fields` | `field.create` | Create a field in an active farm  |
| GET    | `/farms/:farmId/fields` | `field.read`   | Paginated farm field list         |
| GET    | `/fields`               | `field.read`   | Paginated organization field list |
| GET    | `/fields/:fieldId`      | `field.read`   | Field and farm summary            |
| PATCH  | `/fields/:fieldId`      | `field.update` | Update mutable field data         |
| DELETE | `/fields/:fieldId`      | `field.delete` | Soft-archive a field              |

List filters include `page`, `limit`, `search`, `status`, `soilType`, and optional `farmId`. Field codes are unique per farm. Area checks normalize acres and hectares with the exact decimal conversion `1 hectare = 2.47105381 acres`.

Allocation-changing writes run in PostgreSQL serializable transactions with bounded retry. Concurrent requests therefore cannot make active field allocation exceed farm capacity. Cross-tenant IDs return `FARM_NOT_FOUND` or `FIELD_NOT_FOUND`.
