# Prompt 008O — Qualified Human Review Operations

This evidence package documents the internal Admin Web reviewer portal that operationalizes the frozen Prompt 008L workflow. It does not contain benchmark images, farmer uploads, credentials, reviewer documents, or fabricated human assessments.

## Operational routes

- `/ai-governance/disease-review`
- `/ai-governance/disease-review/queue`
- `/ai-governance/disease-review/cases/:caseId`
- `/ai-governance/disease-review/assignments`
- `/ai-governance/disease-review/adjudications`
- `/ai-governance/disease-review/progress`

Authentication uses the existing short-lived access token plus rotating HttpOnly refresh cookie. Authorization uses dedicated AI governance permissions. Qualification is a separately verified server-side profile; no browser field can confer qualified status.

## Evidence compatibility

Portal exports are validated by `training.prompt_008o`, which delegates assignment, assessment, and adjudication validation to the canonical `training.prompt_008l` functions. Synthetic isolated-test assessments are explicitly marked `synthetic=true` and `testOnly=true` and never count toward real coverage.

## Current gate

The portal is ready for authorized operations, but no legitimate qualified human assessment has been submitted. Production remains v1. Frozen v4 remains unapproved.
