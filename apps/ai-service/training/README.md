# Disease-model training pipeline

This directory contains the reproducible pipeline for training, evaluating, gating, and exporting
a crop-aware disease classifier. It does not include a dataset, trained weights, or evidence that a
model is production-ready.

## Required reviewed inputs

Place an approved dataset under `apps/ai-service/datasets/<dataset-name>/` as described in
`datasets/README.md`. Training refuses provenance whose `provenanceReviewed` value is not `true`.
The sample manifest must explicitly assign every image to `train`, `validation`, or `test` and must
include a plant/source `group_id`. A group cannot occur in more than one split, preventing images
from the same source plant or capture sequence from leaking across splits.

Copy the files in `training/examples/` outside Git and replace every placeholder. The example
acceptance values are unreviewed AgriSense project criteria—not agronomic, clinical, regulatory, or
industry guarantees. `criteriaReviewed` must remain `false` until an authorized reviewer approves
the criteria.

## Environment

Create an isolated Python 3.12 environment and install the pinned training dependencies:

```powershell
python -m venv .venv-training
.venv-training\Scripts\Activate.ps1
python -m pip install -r apps/ai-service/requirements-training.txt
```

Transfer-learning backbones may download their configured ImageNet weights on first use. For an
offline/reproducible run, pre-populate the PyTorch cache from an approved source and record its
checksum. Do not change to random initialization without documenting the impact.

## Pipeline

Run commands from `apps/ai-service`:

```powershell
python -m training.train --config training-config.json
python -m training.evaluate --config training-config.json --checkpoint training/runs/disease-model-v1/best-validation-checkpoint.pt --output training/runs/disease-model-v1/test-metrics.json
python -m training.acceptance --metrics training/runs/disease-model-v1/test-metrics.json --config training-config.json --criteria acceptance-criteria.json --provenance datasets/approved-disease-dataset/dataset-metadata.json --output training/runs/disease-model-v1/acceptance.json
python -m training.export --config training-config.json --checkpoint training/runs/disease-model-v1/best-validation-checkpoint.pt --metrics training/runs/disease-model-v1/test-metrics.json --gate training/runs/disease-model-v1/acceptance.json --output-dir models/disease-model-v1 --model-name agrisense-disease-model --model-version v1
```

- Training uses augmentation only for the training split and selects the checkpoint using validation
  macro F1. The held-out test split is never used for checkpoint selection.
- Class-weighted cross entropy is enabled only when the configured imbalance ratio is exceeded. The
  class-distribution report records why weighting was or was not used.
- Evaluation reports accuracy, macro precision/recall/F1, per-class precision/recall/F1/support,
  confusion matrix, top-k accuracy, confidence summary, and misclassified image metadata.
- Export is blocked unless provenance is reviewed and the explicit acceptance gate passes. The
  exported metadata and TorchScript artifact are checksummed.

## Deployment states

- **Development mock:** deterministic, identified as `agrisense-deterministic-development-model`,
  and permitted only with `APP_ENV=development|test`.
- **Trained candidate:** a checkpoint and held-out evaluation exist, but it cannot be deployed to
  production until provenance and acceptance criteria are reviewed and the gate passes.
- **Production-approved model:** exported TorchScript plus validated metadata with
  `productionApproved=true`, a matching checksum, reviewed provenance, and a passed gate.

## PlantVillage evaluation candidate

`training/plantvillage/` records the exact source revision, verified license, explicit six-class
Tomato/Potato mapping, deterministic training configurations, and unreviewed candidate project
criteria used by Prompt 008C. The raw archive, prepared images, manifests, inspection reports,
checkpoints, and evaluation results remain Git-ignored. Prepare the original color subset with:

```powershell
python -m training.prepare_plantvillage --archive datasets/plantvillage-hf-9e975998/data.zip --leaf-map datasets/plantvillage-hf-9e975998/leaf-map.json --class-mapping training/plantvillage/class-mapping.json --output-root datasets/plantvillage-hf-9e975998/prepared --source-revision 9e97599868962bd0079b8db4b7f1efa9185fa1e7
```

The preparer decodes every selected image, records actual formats and dimensions, hashes files for
exact duplicates, performs conservative difference-hash near-duplicate grouping, and combines
those relationships with the distribution's published physical-leaf mapping. All related images
receive one group ID before deterministic 70/15/15 assignment, and the loader rejects cross-split
group leakage.

The pipeline does not establish reliable out-of-distribution or non-leaf detection. Softmax
confidence is not proof that an image is in distribution. PlantVillage has controlled backgrounds
and is not representative of arbitrary farmer field imagery. Field-image validation and an approved
unknown-input strategy remain required before production approval.

## Independent field validation

`training.field_validation` evaluates an already frozen TorchScript artifact; it never imports the
training loop, changes weights, or tunes a threshold. The validation dataset, generated manifest,
per-image results, confusion matrix, and reports remain under Git-ignored dataset/run directories.
Its provenance JSON is reviewed separately from the PlantVillage training provenance.

Run the current Potato field benchmark from `apps/ai-service`:

```powershell
python -m training.field_validation --dataset-root datasets/field-validation/potato-local-v2/Local --provenance training/examples/field-validation-potato-local-v2.provenance.json --plantvillage-root datasets/plantvillage-hf-9e975998/prepared/images/raw/color --model models/disease-model-v1/model.pt --metadata models/disease-model-v1/metadata.json --baseline-metrics training/runs/plantvillage-resnet18/test-metrics.json --output training/runs/field-validation-v1
```

The tool verifies the frozen v1 checksum and production metadata, records image integrity, excludes
exact duplicate copies from inference, and checks exact SHA-256 plus conservative dHash overlap
against PlantVillage. Field metrics are evidence of domain shift, not a new production gate.
`FIELD_DEPLOYMENT_CRITERIA_NOT_YET_APPROVED` remains explicit until the project owner reviews
separate field-deployment criteria. Never move these benchmark images into model training data.

## Prompt 008E field-domain candidate

Prompt 008E keeps `models/disease-model-v1` immutable and treats the Prompt 008D Potato dataset as
a frozen final benchmark. Development uses PlantVillage train/validation images plus a deterministic
900-image subset of the expert-reviewed Irish potato field dataset from Zenodo record `8286529`,
distributed by Project-AgML at pinned revision
`2c55724837f1be24aafb67acb50c35e2ecc8210b`. The field source is CC BY 4.0; combined development
data must also satisfy PlantVillage's CC BY-SA 3.0 terms. Provenance and the fixed experiment plan
are stored under `training/field-development/`.

Run the development-only workflow from `apps/ai-service`:

```powershell
python -m training.field_development acquire-potato --output-root datasets/field-development/irish-potato-zenodo-8286529-project-agml-2c557248 --samples-per-class 300 --seed 20261029
python -m training.field_development prepare --datasets-root datasets --field-root datasets/field-development/irish-potato-zenodo-8286529-project-agml-2c557248 --plantvillage-root datasets/plantvillage-hf-9e975998/prepared --benchmark-root datasets/field-validation/potato-local-v2/Local --output-dir datasets/field-development/prompt-008e --seed 20261029 --near-duplicate-distance 4
python -m training.development_evaluation --model models/disease-model-v1/model.pt --metadata models/disease-model-v1/metadata.json --config training/field-development/training-config-resnet18.json --output training/runs/prompt-008e-v1-baseline/development-validation.json
python -m training.train --config training/field-development/training-config-resnet18.json
python -m training.train --config training/field-development/training-config-mobilenet-v3-small.json
python -m training.select_candidate --baseline training/runs/prompt-008e-v1-baseline/development-validation.json --candidate 008E-RESNET18-FT training/runs/prompt-008e-resnet18 --candidate 008E-MOBILENETV3S-FT training/runs/prompt-008e-mobilenet-v3-small --output training/runs/prompt-008e-candidate-selection.json --selected-metrics-output training/runs/prompt-008e-selected-development-validation.json
python -m training.export --config training/field-development/training-config-resnet18.json --checkpoint training/runs/prompt-008e-resnet18/best-validation-checkpoint.pt --metrics training/runs/prompt-008e-selected-development-validation.json --gate training/field-development/candidate-review-gate.json --output-dir models/disease-model-v2-candidate --model-name agrisense-disease-model --model-version v2-candidate --candidate --prediction-policy crop-masked
```

Preparation decodes every selected image, calculates SHA-256 and dHash, excludes conflicts and
cross-source near duplicates, groups related field samples before the deterministic split, and
records zero benchmark samples in development. Selection uses only crop-aware development
validation Macro F1. The selected candidate is frozen and checksummed before the single permitted
Prompt 008D evaluation; benchmark results must never drive retraining or threshold changes.

The candidate's explicit `crop-masked` policy uses the trusted CropCycle crop and renormalizes only
its eligible classes. Raw global crop confusion is still reported. This policy does not change the
default production v1 model. Candidate metadata remains `productionApproved=false` and may be loaded
only through explicit development artifact paths pending human review.

## Prompt 008F evidence and acceptance review

Prompt 008F is evidence-only: it does not train, tune, export, relabel, or promote either frozen
model. `training.prompt_008f human-review` creates an immutable-ground-truth review queue for the 46
remaining Prompt 008D errors. Without a qualified reviewer, every entry remains `PENDING` and the
reviewer's identity, diagnosis, and decision remain empty.

Independent Tomato evidence uses only the 830 original raw images in _Tomato Leaf Disease
Classification Dataset in Pakistan_, Mendeley Data V2, DOI `10.17632/3mbnb82mxd.2` (CC BY 4.0).
The source's separate 7,200-image augmented derivative is excluded. Its explicit source folders map
Healthy, Early Blight, and Late Blight to the existing Tomato classes; the other three source classes
are outside the model's documented scope. The source describes manual visible-symptom labeling and
label verification but does not document plant-pathologist or laboratory confirmation.

The pre-inference manifest contains 369 target-class raw files, excludes 18 exact duplicate copies,
and retains 351 eligible unique images (132 Healthy, 115 Early Blight, 104 Late Blight). SHA-256 and
dHash checks found no overlap with the 8,985 checked PlantVillage, Prompt 008D, Prompt 008E, or prior
Tomato development images. Manifest SHA-256 is
`ff876a49c7408d8633c89c922e4e700fa3414e23c70de243d9d879d0df3bc9cd`.

The exact frozen `v2-candidate` was evaluated once after manifest freeze. It achieved accuracy
`0.430199`, Macro Precision `0.286096`, Macro Recall `0.463127`, and Macro F1 `0.352793`. Per-class
recall was `0.000000` Healthy, `0.591304` Early Blight, and `0.798077` Late Blight. Effective crop
mismatch was 0/351 under crop masking, while 225/351 raw global outputs belonged to Potato. The
high-confidence error rate was `0.418803`; softmax scores are not calibrated probabilities.

These results do not satisfy an automatically approved production gate. Proposed evidence dimensions
are recorded in `training/field-review/production-acceptance-proposal.json`, with no invented numeric
thresholds. The candidate remains `productionApproved=false` and must not be promoted without
explicit project-owner and qualified agronomic review of the criteria, evidence, limitations, and
deployment scope.

## Prompt 008G Tomato field-development attempt

Prompt 008G used the independent Bangladesh Tomato field dataset from Mendeley Data V2, DOI
`10.17632/jttrv2w27r.2` (CC BY 4.0), as development data only. After checksum, decode, duplicate,
class-conflict, and cross-dataset leakage checks, 917 images remained eligible: 340 Healthy, 481
Early Blight, and 96 Late Blight. The deterministic grouped 734/183 train/validation split has
manifest SHA-256 `ff01f351098a0a1233a0c82571ea6dd5191b85760ebfe77702871e5025579c35`.
Neither frozen field benchmark participated in training, early stopping, model selection, or replay.

The frozen v2 development baseline crop-aware Macro F1 was `0.890892`. The predeclared ResNet-18
experiment scored `0.959822`; MobileNetV3-Small scored `0.958894`. ResNet-18 was selected by the
development-only rule and exported once as `agrisense-disease-model / v3-candidate`, SHA-256
`61f3277ae4363c9481d8145911d6c25860976c3610d3d7022ae9c11f7a0fb088`, with crop-masked prediction
and `productionApproved=false`.

Only after freezing and deterministic TorchScript replay was the candidate evaluated once on each
unchanged field benchmark. Tomato Macro F1 improved from `0.352793` to `0.424763`, but Potato Macro
F1 regressed from `0.840378` to `0.620431`. No post-benchmark training, tuning, threshold change,
preprocessing change, class remapping, reselection, or re-export was performed. The regression means
v3 is evidence only and is not suitable for production promotion.
