# Prompt 008N-B browser E2E evidence

This directory records the isolated local authenticated browser verification for the
AgriSense disease scanner. It is operational evidence, not model-training evidence and
not a production-approval decision.

The verified browser path was:

`Farmer Web -> authenticated NestJS API -> protected FastAPI inference -> PostgreSQL`

The browser used a non-private synthetic PNG and a local fixture organization. No
credential, JWT, refresh cookie, environment secret, private image, or model weight is
stored here. No screenshot or raw HTTP transcript was captured, so none is claimed.

Key result:

- Detection: `cfd69f67-5141-42ca-a209-41c59a68e598`
- State: `COMPLETED`
- Model: `agrisense-disease-model / v1`
- Confidence: `0.88945`
- Result: `Late blight`

The browser matrix, database reconciliation, runtime inventory, regression validation,
and Git audit are separate files. `freeze.json` binds this evidence package by SHA-256.

Safety boundaries remained unchanged: v1 is the approved production model, v4-candidate
is unapproved, no training or benchmark inference occurred, and no model was promoted.
