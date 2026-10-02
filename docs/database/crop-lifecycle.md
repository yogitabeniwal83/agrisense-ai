# Crop lifecycle database

Migration `add_crop_lifecycle_management` adds:

- `crops`, `crop_varieties`, `crop_stage_definitions`
- `crop_cycles`, `crop_cycle_stages`, `crop_activities`
- enums for crop category/status, season, cycle status, and activity type

Indexes cover tenant/status lists, farm/field lists, allocation date lookups, crop/status filtering, stage history, and activity history. Crop-stage history and activities retain tenant IDs to make scoping explicit and efficient.

Reference data is seeded idempotently by `apps/api/prisma/seed.ts`. Stage identity uses the existing `(cropId, code)` unique key, while array order supplies deterministic sequence values. Re-running the seed updates reference metadata without replacing stage records, crop-cycle history, or current-stage foreign keys.

Stage seed objects support optional `typicalStartDay` and `typicalEndDay` values. These fields are expected timing metadata only and must be non-negative, with the end not preceding the start. They remain null unless backed by reliable agronomic reference data; no timing values are currently fabricated by the seed.

Actual lifecycle state is separate:

- `CropCycleStage.startedAt` and `endedAt` store observed stage dates.
- `CropCycle.currentStageDefinitionId` stores the current actual stage.
- `CropStageDefinition.sequence` controls configured order.
- Exactly the final definition in each seeded crop lifecycle is marked as the harvest stage.
