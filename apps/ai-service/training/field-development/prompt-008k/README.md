# Prompt 008K human-review package

This directory contains evidence-only review artifacts derived from the frozen
Prompt 008J per-sample benchmark predictions. Prompt 008K did not run model
inference, train a model, alter benchmark labels, or copy image bytes.

## Review workflow

1. Work through `review-queue.json` in P0, P1, P2, P3 order.
2. Preserve the original benchmark label and every prior reviewer assessment.
3. Record reviewer identity, role, assessment, notes, and timestamp.
4. `GROUND_TRUTH_QUESTIONED` records a concern only; it never changes the
   benchmark automatically.
5. Conflicting assessments must be retained, marked `DISAGREEMENT`, and
   escalated.
6. Engineering review does not satisfy the agronomic correctness gate.
7. Dataset corrections, model changes, and production promotion require
   separate explicitly authorized milestones.

The current frozen decision is `REVIEW_INCOMPLETE`. Production remains v1 and
v4-candidate remains unapproved.
