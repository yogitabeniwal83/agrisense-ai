# Reviewer portal architecture

Admin Web authenticates through the existing NestJS authentication system and calls the permission-gated `ai-governance/disease-reviews` module. Frozen 008K and 008L manifests remain the case source of truth. PostgreSQL stores reviewer qualification profiles, organization-scoped assignments, append-only assignment events, phased assessments, supersession relationships, and adjudications.

Phase 1 returns only case identity, crop context, priority metadata, and an authenticated image stream. The service does not return frozen ground truth, model prediction, confidence, error taxonomy, source filename, or previous reviewer conclusions. Only after a durable Phase 1 row exists does the case response include Phase 2 machine-comparison evidence.

Image access validates the authenticated reviewer, active case assignment, opaque manifest identity, approved dataset root, canonical real path, and containment after symlink resolution. Responses are private and no-store. Absolute paths are not returned or logged.

Portal evidence exports use the unchanged Prompt 008L schemas and validators. Completion uses the frozen 008L policy and cannot promote a model.
