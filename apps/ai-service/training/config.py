import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class TrainingConfig:
    source_path: Path
    dataset_root: Path
    samples_manifest: Path
    provenance_manifest: Path
    output_dir: Path
    architecture: str
    pretrained_weights: bool
    image_width: int
    image_height: int
    resize_mode: str
    mean: list[float]
    std: list[float]
    batch_size: int
    epochs: int
    learning_rate: float
    weight_decay: float
    early_stopping_patience: int
    seed: int
    device: str
    num_workers: int
    imbalance_ratio_threshold: float
    classes: list[dict[str, object]]

    @classmethod
    def load(cls, path: Path) -> "TrainingConfig":
        source = path.resolve()
        payload = json.loads(source.read_text(encoding="utf-8"))
        if not isinstance(payload, dict):
            raise ValueError("Training configuration must be a JSON object")
        base = source.parent
        image = required_object(payload, "image")
        optimization = required_object(payload, "optimization")
        classes = payload.get("classes")
        if not isinstance(classes, list) or len(classes) < 2:
            raise ValueError("Training configuration must define at least two classes")
        config = cls(
            source_path=source,
            dataset_root=resolve_path(base, payload, "datasetRoot"),
            samples_manifest=resolve_path(base, payload, "samplesManifest"),
            provenance_manifest=resolve_path(base, payload, "provenanceManifest"),
            output_dir=resolve_path(base, payload, "outputDir"),
            architecture=required_string(payload, "architecture"),
            pretrained_weights=bool(payload.get("pretrainedWeights", True)),
            image_width=positive_int(image, "width"),
            image_height=positive_int(image, "height"),
            resize_mode=required_string(image, "resizeMode"),
            mean=number_vector(image, "mean"),
            std=number_vector(image, "std"),
            batch_size=positive_int(optimization, "batchSize"),
            epochs=positive_int(optimization, "epochs"),
            learning_rate=positive_float(optimization, "learningRate"),
            weight_decay=non_negative_float(optimization, "weightDecay"),
            early_stopping_patience=positive_int(optimization, "earlyStoppingPatience"),
            seed=positive_int(payload, "seed"),
            device=required_string(payload, "device"),
            num_workers=non_negative_int(payload, "numWorkers"),
            imbalance_ratio_threshold=positive_float(payload, "imbalanceRatioThreshold"),
            classes=classes,
        )
        config.validate()
        return config

    def validate(self) -> None:
        if self.architecture not in {"resnet18", "mobilenet_v3_small", "efficientnet_b0"}:
            raise ValueError("Unsupported training architecture")
        if self.resize_mode not in {"resize", "center-crop"}:
            raise ValueError("resizeMode must be resize or center-crop")
        if self.device not in {"auto", "cpu", "cuda"}:
            raise ValueError("device must be auto, cpu, or cuda")
        if any(value <= 0 for value in self.std):
            raise ValueError("Normalization standard deviations must be positive")
        names: set[str] = set()
        for item in self.classes:
            if not isinstance(item, dict):
                raise ValueError("Class definitions must be objects")
            for key in ("className", "cropCode", "isHealthy", "diseaseCode", "diseaseName"):
                if key not in item:
                    raise ValueError(f"Class definition is missing {key}")
            name = item["className"]
            if not isinstance(name, str) or not name or name in names:
                raise ValueError("Class names must be unique non-empty strings")
            names.add(name)


def required_object(payload: dict[str, Any], key: str) -> dict[str, Any]:
    value = payload.get(key)
    if not isinstance(value, dict):
        raise ValueError(f"{key} must be an object")
    return value


def required_string(payload: dict[str, Any], key: str) -> str:
    value = payload.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{key} must be a non-empty string")
    return value.strip()


def resolve_path(base: Path, payload: dict[str, Any], key: str) -> Path:
    value = Path(required_string(payload, key))
    return value.resolve() if value.is_absolute() else (base / value).resolve()


def positive_int(payload: dict[str, Any], key: str) -> int:
    value = payload.get(key)
    if not isinstance(value, int) or isinstance(value, bool) or value <= 0:
        raise ValueError(f"{key} must be a positive integer")
    return value


def non_negative_int(payload: dict[str, Any], key: str) -> int:
    value = payload.get(key)
    if not isinstance(value, int) or isinstance(value, bool) or value < 0:
        raise ValueError(f"{key} must be a non-negative integer")
    return value


def positive_float(payload: dict[str, Any], key: str) -> float:
    value = payload.get(key)
    if not isinstance(value, (int, float)) or isinstance(value, bool) or float(value) <= 0:
        raise ValueError(f"{key} must be positive")
    return float(value)


def non_negative_float(payload: dict[str, Any], key: str) -> float:
    value = payload.get(key)
    if not isinstance(value, (int, float)) or isinstance(value, bool) or float(value) < 0:
        raise ValueError(f"{key} must be non-negative")
    return float(value)


def number_vector(payload: dict[str, Any], key: str) -> list[float]:
    value = payload.get(key)
    if (
        not isinstance(value, list)
        or len(value) != 3
        or not all(isinstance(item, (int, float)) for item in value)
    ):
        raise ValueError(f"{key} must contain three numbers")
    return [float(item) for item in value]
