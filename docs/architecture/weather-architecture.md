# Weather intelligence architecture

```text
Farmer portal
    │
    ▼
WeatherController ── tenant/RBAC guards
    │
    ▼
WeatherService ── location resolution ── crop context
    │                    │
    ├── WeatherCacheService ── Redis (memory fallback)
    ├── WeatherProvider ── Open-Meteo adapter
    ├── WeatherIntelligenceService
    ├── WeatherAlertsService
    └── Prisma snapshots / forecasts / alerts
```

The provider boundary returns a normalized weather bundle, so controllers and UI contracts do not
depend on Open-Meteo field names. Provider API keys, if a future adapter needs one, remain backend
environment variables and are never returned to browsers.

Cache keys contain data kind plus normalized latitude and longitude. Current, hourly, and daily data
have separate configurable TTLs. The stale window is longer than the fresh TTL and is always exposed
to the caller through an explicit flag. Redis failures degrade to a process-local cache; they do not
bypass tenant checks or change location selection.

`WeatherSyncService` periodically selects active, non-deleted farms with coordinates. It refreshes
each farm independently with `Promise.allSettled`, while the service deduplicates simultaneous
provider calls for the same coordinate pair. One provider or farm failure therefore cannot abort the
remaining refreshes. Set `WEATHER_SYNC_ENABLED=true` to enable the in-process MVP scheduler.

The current scheduler is intentionally an MVP. In a horizontally scaled deployment, replace it with
a single-owner distributed scheduler or queue worker while keeping `WeatherService.refreshFarm` as
the job boundary.
