# Crop disease detection

## Boundary and trust model

The farmer portal uploads a leaf image to the authenticated NestJS API. The browser never calls
FastAPI directly. NestJS validates the tenant-owned active crop cycle, checks the crop against the
deployed model support list, validates the image signature and dimensions, stores the image in
private server-side storage, and records the scan lifecycle. Only then does it call the internal
FastAPI inference endpoint.

Images are not stored in PostgreSQL and are never exposed through a public static directory. The
authenticated `GET /api/v1/disease-detections/:id/image` route checks organization scope before
reading the private storage key. Local and Docker development use a private filesystem volume;
production should replace that provider with private object storage without changing the domain
service contract.

## Scan lifecycle

`UPLOADED → PROCESSING → COMPLETED | REJECTED | FAILED`

- `REJECTED` means validation or image-quality checks made the image unsuitable.
- `FAILED` means the internal inference service was unavailable or returned an invalid response.
- A `COMPLETED` scan can still be explicitly uncertain when confidence is below the configured
  threshold. In that case no disease name or treatment guidance is asserted.

## Model safety

FastAPI supports a TorchScript artifact with required versioned metadata. Preprocessing size,
normalization, class-to-crop mapping, disease codes, and healthy labels come from that metadata;
they are not guessed in application code. `DISEASE_MODEL_BACKEND=mock` is a deterministic
development/CI backend and is refused outside `APP_ENV=development|test`. It must never be
presented as a trained production model.

The repository does not contain a trained model or licensed training dataset. Production readiness
therefore remains false until a reviewed artifact and metadata are mounted and the runtime has the
required PyTorch package. `/health` reports process health; `/ready` reports model readiness and
supported crop codes.

The reproducible training, held-out evaluation, acceptance, and export workflow is documented in
[`disease-model-lifecycle.md`](disease-model-lifecycle.md) and
`apps/ai-service/training/README.md`. Production loading validates the versioned metadata contract,
artifact checksum, and explicit approval result; it never falls back to the mock backend.

## Knowledge and recommendations

Inference returns model labels only. Reviewed, versioned `DiseaseKnowledge` records provide
symptoms, prevention, and conservative next steps. Recommendations never prescribe an unreviewed
chemical or dosage. Every result reminds the user to confirm with a local agronomist and follow
locally registered product labels.
