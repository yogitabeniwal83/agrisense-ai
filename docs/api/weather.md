# Weather API

All weather routes are authenticated, organization-scoped, and mounted below `/api/v1/weather`.
Farm routes require `weather.read`; alert lists require `weather_alert.read`; acknowledgement requires
`weather_alert.acknowledge`.

## Farm weather

- `GET /farms/:farmId/current`
- `GET /farms/:farmId/hourly?hours=24`
- `GET /farms/:farmId/daily?days=7`
- `GET /farms/:farmId/summary`
- `GET /farms/:farmId/insights`
- `GET /farms/:farmId/alerts`
- `GET /farms/:farmId/history?limit=50`

## Field weather

- `GET /fields/:fieldId/current`
- `GET /fields/:fieldId/hourly?hours=24`
- `GET /fields/:fieldId/daily?days=7`
- `GET /fields/:fieldId/insights`

A field uses its own complete latitude/longitude pair first and otherwise falls back to its farm's
complete pair. The API never guesses coordinates. If neither pair exists it returns
`WEATHER_LOCATION_UNAVAILABLE`.

## Alerts

- `GET /alerts`
- `POST /alerts/:alertId/acknowledge`

Alert queries and mutations always include the caller's organization ID. Acknowledgement records the
user and timestamp and writes an audit event. Provider and AgriSense-rule alerts retain distinct
sources. Repeated evaluations use stable fingerprints and upsert rather than creating duplicates.

## Response freshness

Weather envelopes include `provider`, `fetchedAt`, `location`, and `stale`. A fresh cache hit returns
immediately. If the provider is unavailable and usable stale data exists, the API returns it with
`stale: true`; otherwise it returns `WEATHER_PROVIDER_UNAVAILABLE`.
