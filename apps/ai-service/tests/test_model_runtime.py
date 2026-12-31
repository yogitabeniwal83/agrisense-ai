import hashlib
import json
from pathlib import Path
import sys
from types import SimpleNamespace

from PIL import Image
import pytest

from app.disease.metadata import MetadataValidationError, validate_metadata
from app.disease.model import (
    ClassDefinition,
    CropMismatchError,
    DiseaseModelRuntime,
    rank_crop_predictions,
)
from app.disease.preprocessing import prepare_pil_image


def test_production_refuses_mock_backend(monkeypatch) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("DISEASE_MODEL_BACKEND", "mock")

    runtime = DiseaseModelRuntime()

    assert runtime.ready is False
    assert "disabled" in (runtime.error or "")


def test_missing_model_artifact_is_rejected(tmp_path: Path) -> None:
    missing = tmp_path / "missing.pt"
    metadata = valid_metadata("0" * 64)

    with pytest.raises(MetadataValidationError, match="missing"):
        validate_metadata(metadata, missing, require_production_approval=False)


def test_malformed_metadata_is_rejected(tmp_path: Path) -> None:
    artifact = tmp_path / "model.pt"
    artifact.write_bytes(b"model")

    with pytest.raises(MetadataValidationError, match="missing"):
        validate_metadata({}, artifact, require_production_approval=False)


def test_artifact_checksum_mismatch_is_rejected(tmp_path: Path) -> None:
    artifact = tmp_path / "model.pt"
    artifact.write_bytes(b"model")

    with pytest.raises(MetadataValidationError, match="checksum"):
        validate_metadata(valid_metadata("0" * 64), artifact, require_production_approval=False)


def test_unapproved_candidate_is_rejected_in_production(tmp_path: Path) -> None:
    artifact = tmp_path / "model.pt"
    artifact.write_bytes(b"model")
    checksum = hashlib.sha256(artifact.read_bytes()).hexdigest()

    with pytest.raises(MetadataValidationError, match="not approved"):
        validate_metadata(
            valid_metadata(checksum), artifact, require_production_approval=True
        )


def test_valid_candidate_metadata_loads_in_development(tmp_path: Path, monkeypatch) -> None:
    artifact = tmp_path / "model.pt"
    artifact.write_bytes(b"model")
    metadata = valid_metadata(hashlib.sha256(artifact.read_bytes()).hexdigest())
    metadata_path = tmp_path / "metadata.json"
    metadata_path.write_text(json.dumps(metadata), encoding="utf-8")
    fake_model = SimpleNamespace(eval=lambda: None)
    fake_torch = SimpleNamespace(
        jit=SimpleNamespace(load=lambda _path, map_location: fake_model),
        cuda=SimpleNamespace(is_available=lambda: False),
    )
    monkeypatch.setitem(sys.modules, "torch", fake_torch)
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("DISEASE_MODEL_BACKEND", "torchscript")
    monkeypatch.setenv("DISEASE_MODEL_PATH", str(artifact))
    monkeypatch.setenv("DISEASE_MODEL_METADATA_PATH", str(metadata_path))
    monkeypatch.setenv("DISEASE_MODEL_DEVICE", "cpu")

    runtime = DiseaseModelRuntime()

    assert runtime.ready is True
    assert runtime.info == {"name": "candidate", "version": "v1", "backend": "torchscript"}


def test_preprocessing_uses_metadata_dimensions_and_rgb() -> None:
    image = Image.new("L", (400, 200), 128)

    prepared = prepare_pil_image(
        image,
        {
            "width": 224,
            "height": 224,
            "colorMode": "RGB",
            "resizeMode": "center-crop",
            "mean": [0.485, 0.456, 0.406],
            "std": [0.229, 0.224, 0.225],
        },
    )

    assert prepared.size == (224, 224)
    assert prepared.mode == "RGB"


def test_global_prediction_for_another_crop_is_rejected() -> None:
    classes = [
        ClassDefinition("Tomato___healthy", "HEALTHY", "Healthy", True, "TOMATO"),
        ClassDefinition(
            "Potato___Late_blight", "POTATO_LATE_BLIGHT", "Late blight", False, "POTATO"
        ),
    ]

    with pytest.raises(CropMismatchError):
        rank_crop_predictions(classes, [0.1, 0.9], "TOMATO")


def test_crop_matched_predictions_retain_model_confidence() -> None:
    classes = [
        ClassDefinition("Tomato___healthy", "HEALTHY", "Healthy", True, "TOMATO"),
        ClassDefinition(
            "Tomato___Early_blight",
            "TOMATO_EARLY_BLIGHT",
            "Early blight",
            False,
            "TOMATO",
        ),
        ClassDefinition(
            "Potato___Late_blight", "POTATO_LATE_BLIGHT", "Late blight", False, "POTATO"
        ),
    ]

    predictions = rank_crop_predictions(classes, [0.1, 0.8, 0.1], "TOMATO")

    assert predictions[0]["diseaseCode"] == "TOMATO_EARLY_BLIGHT"
    assert predictions[0]["confidence"] == 0.8


def test_crop_masked_candidate_uses_trusted_crop_context() -> None:
    classes = [
        ClassDefinition(
            "Tomato___Late_blight",
            "TOMATO_LATE_BLIGHT",
            "Late blight",
            False,
            "TOMATO",
        ),
        ClassDefinition("Potato___healthy", "HEALTHY", "Healthy", True, "POTATO"),
        ClassDefinition(
            "Potato___Late_blight",
            "POTATO_LATE_BLIGHT",
            "Late blight",
            False,
            "POTATO",
        ),
    ]

    predictions = rank_crop_predictions(
        classes, [0.7, 0.1, 0.2], "POTATO", "crop-masked"
    )

    assert predictions[0]["diseaseCode"] == "POTATO_LATE_BLIGHT"
    assert predictions[0]["confidence"] == pytest.approx(2 / 3, abs=1e-6)


def valid_metadata(checksum: str) -> dict[str, object]:
    return json.loads(
        json.dumps(
            {
                "schemaVersion": 1,
                "modelName": "candidate",
                "modelVersion": "v1",
                "architecture": "resnet18",
                "createdAt": "2026-10-16T00:00:00+00:00",
                "input": {
                    "width": 224,
                    "height": 224,
                    "colorMode": "RGB",
                    "resizeMode": "resize",
                    "mean": [0.485, 0.456, 0.406],
                    "std": [0.229, 0.224, 0.225],
                },
                "classes": [
                    {
                        "className": "Tomato___healthy",
                        "diseaseCode": "HEALTHY",
                        "diseaseName": "Healthy leaf",
                        "isHealthy": True,
                        "cropCode": "TOMATO",
                    },
                    {
                        "className": "Tomato___Early_blight",
                        "diseaseCode": "TOMATO_EARLY_BLIGHT",
                        "diseaseName": "Early blight",
                        "isHealthy": False,
                        "cropCode": "TOMATO",
                    },
                ],
                "dataset": {
                    "name": "reviewed",
                    "version": "1",
                    "provenanceReviewed": True,
                    "licenseReviewed": True,
                    "manifestSha256": "1" * 64,
                },
                "training": {"configSha256": "2" * 64},
                "evaluation": {"metricsSha256": "3" * 64},
                "artifact": {
                    "format": "torchscript",
                    "outputContract": "classification-logits-v1",
                    "sha256": checksum,
                },
                "productionApproved": False,
                "acceptanceGate": {"passed": False, "criteriaReviewed": False},
            }
        )
    )
