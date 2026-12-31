# Prompt 008I dataset freeze

Prompt 008I is a dataset-only milestone. It does not train a model, create a
v4 candidate, inspect benchmark images, or run benchmark inference.

The frozen development pool combines the unchanged Prompt 008H membership
with two additional licensed acquisition domains:

- Tomato Leaf and Fruit Disease Image Dataset, Mendeley Data V1,
  DOI `10.17632/swtt5wy2pr.1`, CC BY 4.0. Only Healthy Leaf, Early Blight
  Leaf, and Late Blight leaf are mapped. The publisher describes actual-field
  collection, while its metadata documents outdoor natural-light capture on a
  controlled white-paper background.
- Potato Leaf Disease Dataset, Mendeley Data V1,
  DOI `10.17632/d5b3fzpw3g.1`, CC BY 4.0. Only Healthy and Fungal Late Blight
  are mapped. The source documents natural field capture at BARI, Chattogram,
  Bangladesh.

The Ethiopia Potato archive (`10.17632/v4w72bsts5.2`) was acquired but is not
eligible development data: its files are the frozen Prompt 008D benchmark
distribution. The Pakistan Tomato archive (`10.17632/3mbnb82mxd.2`) is also
excluded because the distributed files mix camera, web-derived, and augmented
material without a safe file-level provenance boundary.

Generated archives, extracted images, and frozen JSON reports live under the
ignored `datasets/field-development/prompt-008i/` directory. The expected
artifact identities are recorded in `freeze.json`; rerun the `verify` command
before any future Prompt 008J use:

```powershell
.\.venv\Scripts\python.exe -m training.prompt_008i verify `
  --output datasets/field-development/prompt-008i/frozen
```

The deterministic split seed is `20261102`. Splits are allocated within
Crop × Class × Source, and exact/perceptual duplicate groups remain together.
Future training should use crop-balanced, source-balanced, and class-aware
sampling so PlantVillage does not dominate the learned representation.
