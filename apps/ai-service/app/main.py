import os
import secrets

from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile, status

from app.disease.image import InvalidImageError, decode_image, image_quality
from app.disease.model import (
    CropMismatchError,
    DiseaseModelRuntime,
    ModelUnavailableError,
    UnsupportedCropError,
)
from app.disease.schemas import DiseasePredictionResponse

app = FastAPI(
    title="AgriSense AI Service",
    description="AI and machine-learning boundary for AgriSense AI",
    version="0.1.0",
)
runtime = DiseaseModelRuntime()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "agrisense-ai"}


@app.get("/ready")
def ready() -> dict[str, object]:
    if not runtime.ready:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "DISEASE_MODEL_UNAVAILABLE", "message": runtime.error},
        )
    return {
        "status": "ready",
        "model": runtime.info,
        "supportedCrops": runtime.supported_crops,
    }


@app.post(
    "/api/v1/disease/predict",
    response_model=DiseasePredictionResponse,
    response_model_by_alias=True,
)
async def predict(
    crop_code: str = Form(..., min_length=2, max_length=60),
    image: UploadFile = File(...),
    authorization: str | None = Header(default=None),
) -> DiseasePredictionResponse:
    _authorize(authorization)
    if image.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        _problem(415, "DISEASE_IMAGE_INVALID", "Upload a JPEG, PNG, or WebP image")
    content = await image.read(8 * 1024 * 1024 + 1)
    if not content or len(content) > 8 * 1024 * 1024:
        _problem(400, "DISEASE_IMAGE_INVALID", "Image must be between 1 byte and 8 MB")
    try:
        decoded = decode_image(content)
        quality = image_quality(decoded)
        predictions = runtime.predict(decoded, crop_code)
    except InvalidImageError as error:
        _problem(400, "DISEASE_IMAGE_INVALID", str(error))
    except UnsupportedCropError as error:
        _problem(422, "DISEASE_CROP_UNSUPPORTED", str(error))
    except CropMismatchError:
        _problem(
            422,
            "DISEASE_CROP_MISMATCH",
            "The image does not match the crop selected for this scan",
        )
    except ModelUnavailableError:
        _problem(503, "DISEASE_MODEL_UNAVAILABLE", "Disease model is not ready")
    ranked = sorted(predictions, key=lambda item: float(item["confidence"]), reverse=True)
    best = ranked[0]
    return DiseasePredictionResponse.model_validate(
        {
            "model": runtime.info,
            "crop_code": crop_code.upper(),
            "predicted_class": best["className"],
            "disease_code": best["diseaseCode"],
            "disease_name": best["diseaseName"],
            "is_healthy": best["isHealthy"],
            "confidence": best["confidence"],
            "top_predictions": [
                {
                    "class_name": item["className"],
                    "disease_code": item["diseaseCode"],
                    "confidence": item["confidence"],
                }
                for item in ranked[:3]
            ],
            "image_quality": quality,
        }
    )


def _authorize(authorization: str | None) -> None:
    expected = os.getenv("AI_INTERNAL_TOKEN", "").strip()
    if not expected:
        _problem(503, "AI_INTERNAL_AUTH_UNCONFIGURED", "Internal service auth is unavailable")
    scheme, separator, credential = (authorization or "").partition(" ")
    if (
        separator != " "
        or scheme.lower() != "bearer"
        or not credential
        or not secrets.compare_digest(credential.encode("utf-8"), expected.encode("utf-8"))
    ):
        _problem(401, "AI_UNAUTHORIZED", "Internal service authorization failed")


def _problem(http_status: int, code: str, message: str) -> None:
    raise HTTPException(status_code=http_status, detail={"code": code, "message": message})
