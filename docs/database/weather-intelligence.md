# Weather intelligence database

Migration `20261003090000_add_weather_intelligence` adds three tenant-owned tables:

- `weather_snapshots` stores normalized observed conditions plus the provider payload.
- `weather_forecast_snapshots` stores normalized hourly or daily forecast payloads and expiry.
- `weather_alerts` stores provider and rule-generated alert lifecycle state.

Every record includes `organizationId` and is related to a farm, with an optional field. Query indexes
cover organization/farm/field time-series access and alert status/severity. Alerts use a unique
`(organizationId, fingerprint)` key, making the database the final deduplication boundary.

Snapshot persistence is rate-limited separately from Redis cache TTLs to avoid writing on every page
view. Forecast rows retain their fetch and expiry timestamps. The provider raw payload is kept for
operational traceability, while API clients consume normalized shared contracts.

Apply the schema with the existing Prisma workflow:

```bash
pnpm --filter @agrisense/api prisma:generate
pnpm --filter @agrisense/api prisma:deploy
```

Production retention/partitioning is not introduced by this MVP. Establish retention limits before
high-frequency or large-fleet use.
