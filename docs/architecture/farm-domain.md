# Farm domain architecture

```text
User ── one-to-one ── FarmerProfile

Organization
  └── Farm
       └── Field
```

`FarmerProfile` stores agriculture-specific profile attributes without duplicating core identity data. Profile completion is derived from first name, last name, phone, state, district, and preferred language.

Both `Farm` and `Field` carry `organizationId`. Although a field tenant can be inferred through its farm, the explicit key makes authorization, indexing, and reporting direct. Normal APIs never accept ownership fields; they derive them from `AuthContext`. Every lookup includes the current tenant, so a UUID from another organization behaves as not found.

Farm and field archival sets status to `ARCHIVED` and `deletedAt`; records are retained for future crop history. Restore endpoints and GeoJSON/PostGIS field boundaries are intentionally deferred.

Area is stored as PostgreSQL `numeric`, handled with Prisma `Decimal`, and transported as strings. Field creation/update and farm-capacity changes use serializable transactions and retry PostgreSQL write conflicts. Dashboard totals use database counts and grouped sums rather than loading complete tables.
