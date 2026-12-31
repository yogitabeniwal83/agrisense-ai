from io import BytesIO
import os

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
import pytest

from app.disease.model import CropMismatchError
from app.main import app, runtime

client = TestClient(app)
TEST_INTERNAL_TOKEN = "disease-test-internal-token"


@pytest.fixture(autouse=True)
def configure_internal_auth(monkeypatch) -> None:
    monkeypatch.setenv("AI_INTERNAL_TOKEN", TEST_INTERNAL_TOKEN)


def test_ready_remains_accessible_without_internal_credential(monkeypatch) -> None:
    monkeypatch.setenv("APP_ENV", "test")
    runtime.backend = "mock"
    runtime.environment = "test"
    runtime.load()

    response = client.get("/ready")

    assert response.status_code == 200
    assert response.json()["status"] == "ready"


def test_prediction_rejects_missing_internal_credential(monkeypatch) -> None:
    monkeypatch.setenv("APP_ENV", "test")
    runtime.backend = "mock"
    runtime.environment = "test"
    runtime.load()

    response = client.post(
        "/api/v1/disease/predict",
        data={"crop_code": "TOMATO"},
        files={"image": ("leaf.png", leaf_image(), "image/png")},
    )

    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "AI_UNAUTHORIZED"


def test_prediction_rejects_incorrect_internal_credential(monkeypatch) -> None:
    monkeypatch.setenv("APP_ENV", "test")
    runtime.backend = "mock"
    runtime.environment = "test"
    runtime.load()

    response = client.post(
        "/api/v1/disease/predict",
        data={"crop_code": "TOMATO"},
        files={"image": ("leaf.png", leaf_image(), "image/png")},
        headers={"Authorization": "Bearer incorrect-token"},
    )

    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "AI_UNAUTHORIZED"


def test_deterministic_development_prediction(monkeypatch) -> None:
    monkeypatch.setenv("APP_ENV", "test")
    runtime.backend = "mock"
    runtime.environment = "test"
    runtime.load()

    response = client.post(
        "/api/v1/disease/predict",
        data={"crop_code": "TOMATO"},
        files={"image": ("leaf.png", leaf_image(), "image/png")},
        headers=internal_headers(),
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["cropCode"] == "TOMATO"
    assert payload["model"]["backend"] == "mock"
    assert payload["model"]["name"] == "agrisense-deterministic-development-model"
    assert payload["topPredictions"]
    assert payload["imageQuality"]["acceptable"] is True


def test_rejects_unsupported_crop(monkeypatch) -> None:
    monkeypatch.setenv("APP_ENV", "test")
    runtime.backend = "mock"
    runtime.environment = "test"
    runtime.load()

    response = client.post(
        "/api/v1/disease/predict",
        data={"crop_code": "WHEAT"},
        files={"image": ("leaf.png", leaf_image(), "image/png")},
        headers=internal_headers(),
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "DISEASE_CROP_UNSUPPORTED"


def test_rejects_corrupt_image(monkeypatch) -> None:
    monkeypatch.setenv("APP_ENV", "test")
    runtime.backend = "mock"
    runtime.environment = "test"
    runtime.load()

    response = client.post(
        "/api/v1/disease/predict",
        data={"crop_code": "TOMATO"},
        files={"image": ("leaf.png", b"not-an-image", "image/png")},
        headers=internal_headers(),
    )

    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "DISEASE_IMAGE_INVALID"


def test_rejects_crop_mismatch(monkeypatch) -> None:
    monkeypatch.setenv("APP_ENV", "test")
    runtime.backend = "mock"
    runtime.environment = "test"
    runtime.load()
    monkeypatch.setattr(
        runtime,
        "predict",
        lambda _image, _crop_code: (_ for _ in ()).throw(CropMismatchError("mismatch")),
    )

    response = client.post(
        "/api/v1/disease/predict",
        data={"crop_code": "TOMATO"},
        files={"image": ("leaf.png", leaf_image(), "image/png")},
        headers=internal_headers(),
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "DISEASE_CROP_MISMATCH"


def leaf_image() -> bytes:
    image = Image.new("RGB", (320, 320), "#4f7d35")
    draw = ImageDraw.Draw(image)
    for offset in range(0, 320, 16):
        draw.line((0, offset, 319, 319 - offset), fill="#d5df7a", width=4)
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def internal_headers() -> dict[str, str]:
    token = os.environ["AI_INTERNAL_TOKEN"]
    return {"Authorization": f"Bearer {token}"}
