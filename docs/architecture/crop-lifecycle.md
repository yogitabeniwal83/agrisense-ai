# Crop lifecycle architecture

```text
Organization → Farm → Field → CropCycle
Crop → CropVariety
Crop → CropStageDefinition
CropCycle → CropCycleStage
CropCycle → CropActivity
```

`Crop`, `CropVariety`, and `CropStageDefinition` are global reference records. `CropCycle`, its stage history, and activities are tenant-owned operational records.

## Stage order and timing

- `CropStageDefinition.sequence` is the deterministic lifecycle order used by Start Crop and manual next-stage validation.
- `CropStageDefinition.typicalStartDay` and `typicalEndDay` are optional reference metadata for expected timing. They may remain `null` when no reviewed agronomic source has supplied them.
- `CropCycleStage.startedAt` and `endedAt` are the observed, actual stage history recorded for a crop cycle.
- `CropCycle.currentStageDefinitionId` points to the current actual stage.

Typical timing never advances a crop automatically. Starting a crop and advancing stages remain explicit actions, and harvesting remains a separate terminal action even after the configured Harvest stage is reached.

The API derives organization ownership from `AuthContext`. Field and farm relationships are verified rather than accepted from request bodies. Lifecycle transitions are centralized in `CropCyclesService`; stage changes and their audit record execute atomically. Allocation checks use the existing area conversion utilities and serializable transaction retry mechanism.

The farmer portal uses TanStack Query keys rooted at `crop-master`, `crop-cycles`, and `crop-cycle`. Mutations invalidate crop lists/details along with affected farm, field, and dashboard queries.
