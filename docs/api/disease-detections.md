# Disease detection API

All farmer endpoints require access-token authentication, organization membership, and the matching
`disease_detection.*` permission.

- `POST /api/v1/disease-detections` — multipart fields `cropCycleId` and `image`; accepts JPEG, PNG,
  or WebP up to 8 MB. The crop cycle must be active and belong to the current organization.
- `GET /api/v1/disease-detections` — tenant-scoped paginated history; optional `farmId`, `fieldId`,
  `cropCycleId`, and `status` filters.
- `GET /api/v1/disease-detections/:id` — tenant-scoped result and reviewed knowledge.
- `GET /api/v1/disease-detections/:id/image` — authenticated private image stream.
- `DELETE /api/v1/disease-detections/:id` — soft archive; image is no longer accessible through the
  API.

The internal FastAPI endpoint is `POST /api/v1/disease/predict`. It always requires
`Authorization: Bearer <AI_INTERNAL_TOKEN>` and is not a browser API. Set the same non-empty
`AI_INTERNAL_TOKEN` in the untracked root `.env` used by Docker Compose and in
`apps/api/.env` when NestJS runs on the host. `/ready` remains public to internal health checks.
Responses include model name/version, crop code, top predictions, confidence,
healthy/disease semantics, and image-quality measurements.

Stable error codes include `DISEASE_IMAGE_INVALID`, `DISEASE_CROP_UNSUPPORTED`,
`DISEASE_CROP_MISMATCH`, `DISEASE_CROP_CYCLE_NOT_ACTIVE`, `DISEASE_AI_UNAVAILABLE`, and
`DISEASE_DETECTION_NOT_FOUND`.
