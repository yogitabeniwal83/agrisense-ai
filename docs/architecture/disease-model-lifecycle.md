# Disease model lifecycle

## Controlled path

```text
Reviewed dataset and provenance
  → explicit group-isolated train/validation/test manifest
  → transfer-learning training (train augmentation only)
  → validation checkpoint selection and early stopping
  → one held-out test evaluation
  → reviewed project acceptance gate
  → versioned TorchScript artifact and metadata checksum
  → FastAPI fail-closed loading
  → authenticated NestJS DiseaseAiClient
  → tenant-scoped Farmer Portal result
```

Dataset content, training runs, checkpoints, and model binaries are excluded from Git. Machine-
readable test metrics and acceptance results belong with the externally managed model package.

## Crop safety

NestJS passes the active crop cycle's crop code to FastAPI. The model metadata maps every output
class to exactly one crop. Under production v1's `global-crop-match` policy, the strongest global
class must belong to the requested crop; otherwise FastAPI returns `DISEASE_CROP_MISMATCH` and
NestJS records a rejected scan. An unsupported crop is rejected before inference.

The unapproved Prompt 008E candidate deliberately evaluates a second `crop-masked` policy because
crop identity comes from an authorized active CropCycle. It restricts and renormalizes scores to the
requested crop's reviewed classes. Evaluation still reports raw global crop mismatch so this
architectural effect remains visible. Production v1 retains `global-crop-match` unchanged.

## Fail-closed production loading

With `APP_ENV=production`, `DISEASE_MODEL_BACKEND=mock` is never ready. The TorchScript backend is
ready only when the artifact and metadata exist, metadata schema and output contract are compatible,
the artifact SHA-256 matches, provenance/evaluation references are present, and
`productionApproved=true` is consistent with a reviewed, passing acceptance gate. Production images
must include the pinned inference dependency by building with `DISEASE_INSTALL_TORCH=true`.

The browser never receives `AI_INTERNAL_TOKEN` and never contacts FastAPI. `/ready` remains available
to internal health checks; prediction requires the shared bearer credential.

## Limitations

Softmax confidence is not diagnostic certainty or robust out-of-distribution detection. Existing
image-quality rules catch decode failures, small images, extreme exposure, and some blur, but do not
prove that an image contains a leaf or resembles training data. A production approval requires a
reviewed dataset, held-out field-image evaluation, threshold review, bias/coverage analysis, and a
documented unknown-input strategy. Treatment content remains sourced only from reviewed
`DiseaseKnowledge` records.

The initial real-data evaluation uses a documented held-out PlantVillage subset. PlantVillage's
controlled capture conditions differ from farmer field images in background, lighting, camera,
occlusion, number of leaves, symptom severity, and visually similar disease presentation. This model
has been evaluated only on its documented held-out dataset; performance on real farmer field images
may differ because of domain shift. Field validation is required before relying on the model for
high-stakes agronomic decisions, and it does not replace an agronomist.

Prompt 008E's frozen `v2-candidate` improved the unchanged 429-image Prompt 008D benchmark Macro F1
from `0.470284` to `0.840378`. Potato Healthy recall changed from `0.511050` to `0.872928`; Potato
Late Blight recall changed from `0.208955` to `1.000000`. Effective crop mismatch is zero under the
trusted crop-masked policy, while raw global output still mismatched 17/429 images. These results are
human-review evidence, not production approval: the candidate remains `productionApproved=false`,
softmax scores remain uncalibrated, Tomato field-development data is absent, and 46 benchmark errors
remain.

## Prompt 008F acceptance evidence

Prompt 008F preserved v1 and `v2-candidate` byte-for-byte and loaded the existing Prompt 008D result
without rerunning that benchmark. A structured 46-error human-review queue preserves
`originalGroundTruth` separately from any future `humanReviewDecision`; all entries remain `PENDING`
because no qualified human reviewer was available.

The independent Tomato field evaluation uses the source's raw, non-augmented Pakistan field images
from Mendeley Data V2, DOI `10.17632/3mbnb82mxd.2` (CC BY 4.0). After exact-duplicate and development-
overlap checks, the frozen manifest contains 351 images: 132 Healthy, 115 Early Blight, and 104 Late
Blight. The frozen candidate's Tomato Macro F1 was `0.352793`; recall was `0.000000` Healthy,
`0.591304` Early Blight, and `0.798077` Late Blight. The 0/351 effective crop mismatch is an expected
effect of crop masking, while 225/351 raw global outputs still selected a Potato class. This is weak
field evidence and must not be represented as production readiness.

There are no approved AgriSense field-deployment thresholds. The criteria document is a proposal for
human review only. The supported scope under review is limited to Healthy, Early Blight, and Late
Blight for Potato and Tomato; it excludes other crops/diseases, mixed infections, nutrient disorders,
pest damage, and universal diagnosis. v1 remains the production-approved rollback artifact, and the
candidate remains `productionApproved=false` until explicit human acceptance is supplied.

## Prompt 008G Tomato field-development evidence

Prompt 008G acquired a separate, licensed Bangladesh Tomato field-development source and kept both
frozen field benchmarks behind a selection firewall. The final grouped development manifest contains
917 eligible Tomato source images and has SHA-256
`ff01f351098a0a1233a0c82571ea6dd5191b85760ebfe77702871e5025579c35`. ResNet-18 was selected over
MobileNetV3-Small using development validation only, then frozen as `v3-candidate` with SHA-256
`61f3277ae4363c9481d8145911d6c25860976c3610d3d7022ae9c11f7a0fb088` and
`productionApproved=false`.

The unchanged Tomato benchmark improved from v2 Macro F1 `0.352793` to v3 `0.424763`; Healthy recall
rose from `0.000000` to `0.053030` and Early Blight recall from `0.591304` to `0.834783`, while Late
Blight recall fell from `0.798077` to `0.653846`. The unchanged Potato benchmark regressed from Macro
F1 `0.840378` to `0.620431`, chiefly through Healthy recall falling from `0.872928` to `0.607735`.
These frozen results were preserved without post-benchmark tuning. The v3 candidate is not eligible
for production promotion; v1 and v2 remain unchanged.
