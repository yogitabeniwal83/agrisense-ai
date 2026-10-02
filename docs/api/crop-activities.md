# Crop activity API

Crop activities are manual operational records. They do not contain recommendations or AI-generated advice.

- `GET /api/v1/crop-cycles/:cropCycleId/activities`
- `POST /api/v1/crop-cycles/:cropCycleId/activities`
- `PATCH /api/v1/crop-activities/:activityId`
- `DELETE /api/v1/crop-activities/:activityId`

Lists support pagination, activity type, and date range. Deletes are soft. All reads and writes are scoped to the authenticated organization and audited.

New activities can only be recorded while a crop cycle is `ACTIVE`. Existing historical
activities may still be corrected after a cycle is `HARVESTED`, `FAILED`, or `CANCELLED`;
activities belonging to an `ARCHIVED` crop cycle cannot be edited.
