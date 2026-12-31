# Prompt 008L qualified human review

This directory contains a local-only, blinded, append-only review workflow for
the frozen Prompt 008K evidence. It contains no human assessments because no
legitimate qualified reviewer input has been supplied.

## Review phases

1. Phase 1 shows only the authorized local asset reference, crop, and benchmark
   context. Ground truth, model prediction, and confidence remain hidden while
   the reviewer records an independent diagnosis.
2. Phase 2 reveals the immutable benchmark and model evidence so the reviewer
   can assess model behavior without overwriting the independent diagnosis.

The package contains local asset references only. It must not be uploaded or
exposed through public URLs.

## Importing real reviews

Run the training.prompt_008l import-reviews command with:

- the frozen Prompt 008K review-manifest.json;
- a JSON object containing an assessments array; and
- a dedicated append-only review-history.jsonl destination.

Every assessment must include the case evidence hash from
review-package-manifest.json. Corrections append a new record with
supersedesAssessmentId and revisionReason; prior records are never deleted.

Qualified production-review credit is limited to verified agronomists, plant
pathologists, and authorized domain experts. Dataset-curator, engineering,
unverified, synthetic, and test-only evidence is preserved but does not satisfy
the qualified-review gate.

Material reviewer disagreement requires separately imported qualified
adjudication through training.prompt_008l import-adjudications. Adjudication
never rewrites the original benchmark label and does not authorize production
promotion.

## Current status

- Real human assessments: 0
- Qualified reviewed cases: 0
- Mandatory cases: 501
- Frozen audit sample: 9
- Unavailable benchmark class: Potato Early Blight (no ground-truth case exists
  in the frozen Potato benchmark)
- Completion: BLOCKED
- Production model: v1
- v4-candidate: productionApproved=false

Prompt 008L performs no training, fine-tuning, benchmark inference, calibration,
threshold adjustment, or production promotion.
