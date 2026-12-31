import hashlib
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from PIL import Image

from app.disease.metadata import load_and_validate_metadata
from app.disease.preprocessing import preprocess_for_torch


@dataclass(frozen=True)
class ClassDefinition:
    class_name: str
    disease_code: str | None
    disease_name: str | None
    is_healthy: bool
    crop_code: str

    @classmethod
    def from_metadata(cls, value: dict[str, object]) -> "ClassDefinition":
        return cls(
            class_name=str(value["className"]),
            disease_code=value["diseaseCode"] if isinstance(value["diseaseCode"], str) else None,
            disease_name=value["diseaseName"] if isinstance(value["diseaseName"], str) else None,
            is_healthy=bool(value["isHealthy"]),
            crop_code=str(value["cropCode"]),
        )


MOCK_CLASSES = {
    "TOMATO": [
        ClassDefinition("Tomato___healthy", "HEALTHY", "Healthy leaf", True, "TOMATO"),
        ClassDefinition(
            "Tomato___Early_blight",
            "TOMATO_EARLY_BLIGHT",
            "Early blight",
            False,
            "TOMATO",
        ),
    ],
    "POTATO": [
        ClassDefinition("Potato___healthy", "HEALTHY", "Healthy leaf", True, "POTATO"),
        ClassDefinition(
            "Potato___Late_blight",
            "POTATO_LATE_BLIGHT",
            "Late blight",
            False,
            "POTATO",
        ),
    ],
}


class ModelUnavailableError(RuntimeError):
    pass


class UnsupportedCropError(ValueError):
    pass


class CropMismatchError(ValueError):
    pass


class DiseaseModelRuntime:
    def __init__(self) -> None:
        self.backend = os.getenv("DISEASE_MODEL_BACKEND", "unavailable").lower()
        self.environment = os.getenv("APP_ENV", "production").lower()
        self.artifact_path = Path(os.getenv("DISEASE_MODEL_PATH", "/models/disease-model.pt"))
        self.metadata_path = Path(
            os.getenv("DISEASE_MODEL_METADATA_PATH", "/models/disease-model.metadata.json")
        )
        self.device_preference = os.getenv("DISEASE_MODEL_DEVICE", "cpu").lower()
        self.device = "cpu"
        self.model: Any = None
        self.metadata: dict[str, Any] = {}
        self.error: str | None = None
        self.load()

    def load(self) -> None:
        self.model = None
        self.metadata = {}
        self.error = None
        self.device = "cpu"
        if self.backend == "mock":
            if self.environment not in {"development", "test"}:
                self.error = "The deterministic mock backend is disabled outside development/test"
            return
        if self.backend != "torchscript":
            self.error = "No reviewed disease model backend is configured"
            return
        try:
            self.metadata = load_and_validate_metadata(
                self.metadata_path,
                self.artifact_path,
                require_production_approval=self.environment == "production",
            )
            import torch

            self.device = self._resolve_device(torch)
            self.model = torch.jit.load(str(self.artifact_path), map_location=self.device)
            self.model.eval()
        except Exception as error:  # model/package/files are deployment concerns
            self.error = f"Disease model could not be loaded: {type(error).__name__}"

    @property
    def ready(self) -> bool:
        if self.backend == "mock":
            return self.environment in {"development", "test"} and self.error is None
        return self.model is not None and self.error is None

    @property
    def supported_crops(self) -> list[str]:
        if self.backend == "mock":
            return sorted(MOCK_CLASSES)
        classes = self.metadata.get("classes", [])
        return sorted({str(item["cropCode"]) for item in classes})

    @property
    def info(self) -> dict[str, str]:
        if self.backend == "mock":
            return {
                "name": "agrisense-deterministic-development-model",
                "version": "dev-1",
                "backend": "mock",
            }
        return {
            "name": str(self.metadata.get("modelName", "unavailable")),
            "version": str(self.metadata.get("modelVersion", "unavailable")),
            "backend": self.backend,
        }

    def predict(self, image: Image.Image, crop_code: str) -> list[dict[str, object]]:
        crop_code = crop_code.upper()
        if not self.ready:
            raise ModelUnavailableError(self.error or "Disease model is unavailable")
        if crop_code not in self.supported_crops:
            raise UnsupportedCropError(f"Crop {crop_code} is not supported by this model")
        if self.backend == "mock":
            return self._mock_predict(image, crop_code)
        return self._torch_predict(image, crop_code)

    def _mock_predict(self, image: Image.Image, crop_code: str) -> list[dict[str, object]]:
        classes = MOCK_CLASSES[crop_code]
        selected = hashlib.sha256(image.tobytes()).digest()[0] % len(classes)
        scores = [0.12 for _ in classes]
        scores[selected] = 0.88
        return [self._present(definition, score) for definition, score in zip(classes, scores)]

    def _torch_predict(self, image: Image.Image, crop_code: str) -> list[dict[str, object]]:
        import torch

        tensor = preprocess_for_torch(image, self.metadata["input"], self.device)
        with torch.inference_mode():
            output = self.model(tensor)
            logits = output[0] if getattr(output, "ndim", 0) == 2 else output
            probabilities = torch.softmax(logits, dim=0).detach().cpu().tolist()
        classes = [ClassDefinition.from_metadata(item) for item in self.metadata["classes"]]
        return rank_crop_predictions(
            classes,
            probabilities,
            crop_code,
            str(self.metadata.get("predictionPolicy", "global-crop-match")),
        )

    def _resolve_device(self, torch: Any) -> str:
        if self.device_preference == "auto":
            return "cuda" if torch.cuda.is_available() else "cpu"
        if self.device_preference == "cuda":
            if not torch.cuda.is_available():
                raise ModelUnavailableError("CUDA was requested but is unavailable")
            return "cuda"
        if self.device_preference != "cpu":
            raise ModelUnavailableError("DISEASE_MODEL_DEVICE must be cpu, cuda, or auto")
        return "cpu"

    @staticmethod
    def _present(definition: ClassDefinition, confidence: float) -> dict[str, object]:
        return {
            "className": definition.class_name,
            "diseaseCode": definition.disease_code,
            "diseaseName": definition.disease_name,
            "isHealthy": definition.is_healthy,
            "confidence": round(float(confidence), 6),
        }


def rank_crop_predictions(
    classes: list[ClassDefinition],
    probabilities: list[float],
    crop_code: str,
    prediction_policy: str = "global-crop-match",
) -> list[dict[str, object]]:
    if len(classes) != len(probabilities):
        raise ModelUnavailableError("Model output size does not match class metadata")
    eligible = [
        index for index, definition in enumerate(classes) if definition.crop_code == crop_code
    ]
    if not eligible:
        raise UnsupportedCropError(f"Crop {crop_code} is not supported by this model")
    if prediction_policy not in {"global-crop-match", "crop-masked"}:
        raise ModelUnavailableError("Model prediction policy is invalid")
    global_index = max(range(len(probabilities)), key=probabilities.__getitem__)
    if prediction_policy == "global-crop-match" and classes[global_index].crop_code != crop_code:
        raise CropMismatchError(
            f"The strongest model class does not belong to the requested crop {crop_code}"
        )
    denominator = sum(probabilities[index] for index in eligible)
    if denominator <= 0:
        raise ModelUnavailableError("Model crop probabilities are invalid")
    relevant = [
        DiseaseModelRuntime._present(
            definition,
            probabilities[index]
            if prediction_policy == "global-crop-match"
            else probabilities[index] / denominator,
        )
        for index, definition in enumerate(classes)
        if index in eligible
    ]
    return sorted(relevant, key=lambda item: float(item["confidence"]), reverse=True)
