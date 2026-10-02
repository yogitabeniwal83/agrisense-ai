# Crop cycle API

A crop cycle is a tenant-owned growing season on a field. Organization, farm, field, and creator ownership are derived and verified server-side.

## Endpoints

- `POST /api/v1/fields/:fieldId/crop-cycles`
- `GET /api/v1/fields/:fieldId/crop-cycles`
- `GET /api/v1/farms/:farmId/crop-cycles`
- `GET /api/v1/crop-cycles`
- `GET/PATCH/DELETE /api/v1/crop-cycles/:cropCycleId`
- `POST /api/v1/crop-cycles/:cropCycleId/start`
- `POST /api/v1/crop-cycles/:cropCycleId/harvest`
- `POST /api/v1/crop-cycles/:cropCycleId/fail`
- `POST /api/v1/crop-cycles/:cropCycleId/cancel`
- `GET/POST /api/v1/crop-cycles/:cropCycleId/stages`

Lists support pagination plus farm, field, crop, status, season, season-year, and search filters.

## Lifecycle

`PLANNED → ACTIVE → HARVESTED|FAILED → ARCHIVED` and `PLANNED → CANCELLED → ARCHIVED`. Invalid transitions return `CROP_CYCLE_TRANSITION_INVALID`. Archival is soft and only permitted for terminal cycles.

Stage changes require an active cycle, the next configured stage for the same crop, and preserve every history record.

## Area allocation

Overlapping planned/active cycles are summed after conversion to acres. Allocation runs in a PostgreSQL `SERIALIZABLE` transaction with retry handling; requests exceeding field capacity return `CROP_AREA_EXCEEDS_FIELD`. Non-overlapping seasons do not consume each other's allocation.

Cross-tenant identifiers return 404.
