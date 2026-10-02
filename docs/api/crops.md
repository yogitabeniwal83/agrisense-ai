# Crop master API

Crop and crop-variety records are global reference data. Authenticated farmer users with `crop_cycle.read` can list active crops and retrieve their varieties and lifecycle stage definitions.

- `GET /api/v1/crops` supports `page`, `limit`, `search`, `category`, and `status`.
- `GET /api/v1/crops/:cropId`
- `GET /api/v1/crops/:cropId/varieties`
- `GET /api/v1/crops/:cropId/stages`

Normal farmer roles cannot modify crop master data. The master seed is idempotent and contains a small demo/reference catalogue. Stage timing fields are deliberately null where reliable agronomic timing has not been sourced.
