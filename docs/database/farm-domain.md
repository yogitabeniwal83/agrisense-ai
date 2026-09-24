# Farm domain database

The `20260920063612_add_farmer_farm_field_management` migration adds:

- `farmer_profiles`: unique `userId` relationship, language and optional agriculture/profile address data.
- `farms`: tenant and creator foreign keys, exact area, location, soil, irrigation, lifecycle status, and soft deletion.
- `fields`: tenant, farm, and creator foreign keys, exact area, soil, coordinates, lifecycle status, and soft deletion.

Farm codes use a unique `(organizationId, code)` constraint; field codes use `(farmId, code)`. Tenant/status/deletion and farm/status/deletion indexes support scoped lists and dashboard aggregation. Creator and organization foreign keys use restrictive deletion so operational history cannot be orphaned.

Fields deliberately repeat `organizationId`. Application services verify it matches the owning farm and always derive both ownership keys from authenticated context.
