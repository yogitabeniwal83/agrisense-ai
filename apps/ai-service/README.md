# AgriSense AI Service

Independent FastAPI service for machine-learning inference, computer vision, prediction,
embeddings, RAG, and AI-specific processing. Business APIs, authentication, tenant checks, storage,
and persistence remain in the NestJS application.

## Local development

```bash
python -m venv .venv
.venv/Scripts/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
pytest
```

For local crop-disease testing, copy `.env.example` values into your untracked environment and set
`APP_ENV=development` with `DISEASE_MODEL_BACKEND=mock`. That backend is deterministic, explicitly
identified in every response, and refuses to run in production. A production deployment must use
`DISEASE_MODEL_BACKEND=torchscript`, mount a reviewed artifact and its metadata, install the matching
PyTorch runtime, and document dataset provenance and evaluation. `/health` checks the process;
`/ready` confirms the model is loaded and lists its supported crops.

`POST /api/v1/disease/predict` is protected by `Authorization: Bearer <AI_INTERNAL_TOKEN>`.
Docker Compose reads the token from the untracked root `.env`; a NestJS API running directly on the
host reads it from `apps/api/.env`. Use the same non-empty value in both places and restart both
services after changing it. `/ready` intentionally does not require the token.

The real-model candidate pipeline lives in `training/`. It requires an explicitly supplied and
reviewed dataset, keeps train/validation/test responsibilities separate, exports only after an
explicit reviewed acceptance gate passes, and produces a checksummed TorchScript package. No real
dataset or production-approved model is included in this repository.

The default Docker image intentionally omits the large optional Torch runtime used only by the
TorchScript backend. Build a production candidate image with
`docker compose build --build-arg DISEASE_INSTALL_TORCH=true ai-service`, mount the reviewed
`model.pt` and `metadata.json` read-only under `/models`, and set `DISEASE_MODEL_BACKEND=torchscript`.
FastAPI will remain unready if approval metadata, versions, or the artifact checksum are invalid.

For explicit Prompt 008G review, use the ignored
`models/disease-model-v3-candidate/model.pt` and matching `metadata.json` paths with
`APP_ENV=development`. `/ready` must then report `agrisense-disease-model`, `v3-candidate`, and
`torchscript`. This candidate is deliberately `productionApproved=false`; it is never a production
default or fallback.
