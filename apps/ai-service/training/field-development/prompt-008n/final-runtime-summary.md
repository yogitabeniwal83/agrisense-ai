# Prompt 008N-B final runtime summary

## Verified path

The isolated browser completed the authenticated path from the Farmer Portal through
NestJS and the protected FastAPI service to PostgreSQL. Detection
`cfd69f67-5141-42ca-a209-41c59a68e598` persisted as `COMPLETED`, used
`agrisense-disease-model / v1`, and recorded confidence `0.88945` for Late blight.

The detail page survived a full browser reload. Logout removed protected-route access.
PostgreSQL contained matching detection and audit records, and the private stored copy
of the synthetic PNG matched the source SHA-256.

## Regression fix

An unsupported-crop API error remained visible after the user changed scan inputs. The
Farmer Web now resets mutation feedback when farm, field, crop cycle, or image changes.
This is client-state cleanup only; it does not delete or rewrite persisted detections.
Browser verification confirmed that switching from Wheat to Tomato clears the stale
error while keeping the valid image preview and enabled Analyze button.

## Validation

- Farmer Web disease tests: 2 files, 5 tests passed.
- NestJS disease tests: 4 suites, 15 tests passed.
- FastAPI disease tests: 17 tests passed.
- Farmer Web typecheck: passed.
- Farmer Web production build: passed (existing Vite large-chunk advisory only).
- Focused Prettier check: passed.
- `git diff --check`: passed; Git printed Windows LF/CRLF conversion warnings only.

## Limitations

No browser screenshot, HAR, or raw HTTP transcript was captured, so none is claimed.
Empty/corrupt browser uploads, in-flight reload, and browser behavior with the API or AI
service offline were not repeated. Existing automated/API evidence covers relevant
validation and availability behavior, and those cases are labeled separately in the
matrix.

## Safety

No credential, JWT, cookie, secret, private image, or model weight is included. No model
training, benchmark inference, model modification, or production promotion occurred.
v1 remains approved and loaded; v4-candidate remains unapproved.

Recommended next milestone: review this evidence package and the existing Prompt 008
working tree, then commit only after explicit authorization. Qualified human review
remains a separate production-readiness gate.
