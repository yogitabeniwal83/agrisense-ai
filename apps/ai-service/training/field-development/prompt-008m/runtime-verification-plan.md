# Prompt 008M runtime verification plan

Status: **PENDING - NOT EXECUTED**

Use only local development users, local Docker services, and non-sensitive test
images. Never bypass authentication or tenant authorization.

1. Start PostgreSQL, FastAPI, NestJS, and Farmer Web from the current source.
2. Verify /ready on FastAPI without exposing its protected prediction route.
3. Log in through the normal Farmer Web flow using an authorized local fixture.
4. Confirm the user belongs to the intended organization and has
   disease_detection.create and disease_detection.read.
5. Select an ACTIVE crop cycle owned by that organization.
6. Submit an authorized synthetic/non-private JPEG, PNG, or WebP leaf fixture.
7. Confirm private storage uses the organization-scoped storage key and that the
   image is retrievable only through the authenticated tenant-scoped API.
8. Confirm NestJS sends the protected internal request to FastAPI and persists
   the resulting status, model identity, prediction, and timestamps.
9. Reload history and detail routes to verify PostgreSQL persistence.
10. Attempt cross-organization history, detail, and image access; require
    not-found/forbidden behavior without leaking existence.
11. Submit invalid MIME/signature, corrupt, too-small, and oversized fixtures;
    require DISEASE_IMAGE_INVALID.
12. Stop or misconfigure only the local FastAPI service and verify safe
    DISEASE_AI_UNAVAILABLE handling without orphaned private files.

Record exact commands, fixture identities, organization IDs, HTTP statuses, and
cleanup actions in a future versioned runtime evidence artifact. No successful
result is claimed by this plan.
