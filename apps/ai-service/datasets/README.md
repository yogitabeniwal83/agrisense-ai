# Local reviewed datasets

No dataset is bundled by this repository. Dataset content is Git-ignored. Place a legally reviewed
dataset at:

```text
apps/ai-service/datasets/<dataset-name>/
  dataset-metadata.json
  samples.csv
  images/...
```

Start from `training/examples/dataset-metadata.example.json` and
`training/examples/samples.example.csv`. Do not set `provenanceReviewed=true` until a responsible
reviewer has verified the canonical source, immutable version, license, attribution, permitted use,
classes, and limitations. Do not fabricate image counts; the pipeline calculates them from the
sample manifest.

Every sample needs an explicit train/validation/test split and a source `group_id` such as the plant,
field capture sequence, or original specimen identifier. The loader rejects group IDs that cross
splits. Duplicate and near-duplicate review is still required before training.

The PlantVillage Prompt 008C evaluation uses original color images for Tomato healthy, early blight,
and late blight plus Potato healthy, early blight, and late blight. The extra classes improve
within-crop discrimination; they do not automatically create or approve `DiseaseKnowledge`.
Treatment guidance remains available only for separately reviewed knowledge records.

PlantVillage licensing and provenance are approved for project evaluation. Production export remains
blocked unless the separate project acceptance criteria are reviewed and the measured model passes
the gate. A controlled-background leaf dataset alone does not prove field performance.
