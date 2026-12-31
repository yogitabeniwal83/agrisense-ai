import hashlib
import json
from pathlib import Path
from typing import Any


METADATA_SCHEMA_VERSION = 1
ARTIFACT_FORMAT = "torchscript"
OUTPUT_CONTRACT = "classification-logits-v1"


class MetadataValidationError(ValueError):
    pass


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_and_validate_metadata(
    metadata_path: Path,
    artifact_path: Path,
    *,
    require_production_approval: bool,
) -> dict[str, Any]:
    try:
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise MetadataValidationError("Model metadata could not be read") from error
    validate_metadata(
        metadata,
        artifact_path,
        require_production_approval=require_production_approval,
    )
    return metadata


def validate_metadata(
    metadata: object,
    artifact_path: Path,
    *,
    require_production_approval: bool,
) -> None:
    if not isinstance(metadata, dict):
        raise MetadataValidationError("Model metadata must be a JSON object")
    required = {
        "schemaVersion",
        "modelName",
        "modelVersion",
        "architecture",
        "createdAt",
        "input",
        "classes",
        "dataset",
        "training",
        "evaluation",
        "artifact",
        "productionApproved",
        "acceptanceGate",
    }
    missing = sorted(required.difference(metadata))
    if missing:
        raise MetadataValidationError(f"Model metadata is missing: {', '.join(missing)}")
    if metadata["schemaVersion"] != METADATA_SCHEMA_VERSION:
        raise MetadataValidationError("Model metadata schema version is incompatible")
    for key in ("modelName", "modelVersion", "architecture", "createdAt"):
        if not isinstance(metadata[key], str) or not metadata[key].strip():
            raise MetadataValidationError(f"Model metadata {key} must be a non-empty string")
    _validate_input(metadata["input"])
    _validate_classes(metadata["classes"])
    _validate_reference(metadata["dataset"], "dataset", ("name", "version", "manifestSha256"))
    dataset = metadata["dataset"]
    if not isinstance(dataset.get("provenanceReviewed"), bool):
        raise MetadataValidationError("Dataset provenance review state is invalid")
    if not isinstance(dataset.get("licenseReviewed"), bool):
        raise MetadataValidationError("Dataset license review state is invalid")
    _validate_reference(metadata["training"], "training", ("configSha256",))
    _validate_reference(metadata["evaluation"], "evaluation", ("metricsSha256",))
    _validate_artifact(metadata["artifact"], artifact_path)
    gate = metadata["acceptanceGate"]
    if not isinstance(gate, dict) or not isinstance(gate.get("passed"), bool):
        raise MetadataValidationError("Model acceptance gate result is invalid")
    if not isinstance(gate.get("criteriaReviewed"), bool):
        raise MetadataValidationError("Model acceptance criteria review state is invalid")
    approved = metadata["productionApproved"]
    if not isinstance(approved, bool):
        raise MetadataValidationError("productionApproved must be a boolean")
    if approved and (not gate["passed"] or not gate["criteriaReviewed"]):
        raise MetadataValidationError("Production approval conflicts with the acceptance gate")
    if approved and not dataset["provenanceReviewed"]:
        raise MetadataValidationError(
            "Production approval requires reviewed dataset provenance"
        )
    if approved and not dataset["licenseReviewed"]:
        raise MetadataValidationError("Production approval requires a reviewed dataset license")
    if require_production_approval and not approved:
        raise MetadataValidationError("Model is not approved for production")
    prediction_policy = metadata.get("predictionPolicy", "global-crop-match")
    if prediction_policy not in {"global-crop-match", "crop-masked"}:
        raise MetadataValidationError("Model prediction policy is invalid")


def _validate_input(value: object) -> None:
    if not isinstance(value, dict):
        raise MetadataValidationError("Model input metadata is invalid")
    if value.get("colorMode") != "RGB" or value.get("resizeMode") not in {
        "resize",
        "center-crop",
    }:
        raise MetadataValidationError("Model image conversion metadata is invalid")
    for key in ("width", "height"):
        number = value.get(key)
        if not isinstance(number, int) or isinstance(number, bool) or number < 32:
            raise MetadataValidationError(f"Model input {key} is invalid")
    for key in ("mean", "std"):
        vector = value.get(key)
        if (
            not isinstance(vector, list)
            or len(vector) != 3
            or not all(isinstance(item, (int, float)) for item in vector)
        ):
            raise MetadataValidationError(f"Model input {key} must contain three numbers")
    if any(float(item) <= 0 for item in value["std"]):
        raise MetadataValidationError("Model input standard deviation must be positive")


def _validate_classes(value: object) -> None:
    if not isinstance(value, list) or len(value) < 2:
        raise MetadataValidationError("Model must define at least two classes")
    names: set[str] = set()
    for item in value:
        if not isinstance(item, dict):
            raise MetadataValidationError("Model class metadata is invalid")
        required = {"className", "diseaseCode", "diseaseName", "isHealthy", "cropCode"}
        if not required.issubset(item):
            raise MetadataValidationError("Model class metadata is incomplete")
        class_name = item["className"]
        crop_code = item["cropCode"]
        if not isinstance(class_name, str) or not class_name.strip() or class_name in names:
            raise MetadataValidationError("Model class names must be unique and non-empty")
        if (
            not isinstance(crop_code, str)
            or not crop_code.strip()
            or crop_code != crop_code.upper()
        ):
            raise MetadataValidationError("Model crop codes must be non-empty uppercase strings")
        if not isinstance(item["isHealthy"], bool):
            raise MetadataValidationError("Model class isHealthy must be a boolean")
        for key in ("diseaseCode", "diseaseName"):
            if item[key] is not None and not isinstance(item[key], str):
                raise MetadataValidationError(f"Model class {key} is invalid")
        names.add(class_name)


def _validate_reference(value: object, label: str, keys: tuple[str, ...]) -> None:
    if not isinstance(value, dict):
        raise MetadataValidationError(f"Model {label} reference is invalid")
    for key in keys:
        field = value.get(key)
        if not isinstance(field, str) or not field.strip():
            raise MetadataValidationError(f"Model {label} {key} is invalid")
        if key.lower().endswith("sha256") and not _is_sha256(field):
            raise MetadataValidationError(f"Model {label} {key} is not a SHA-256 digest")


def _validate_artifact(value: object, artifact_path: Path) -> None:
    if not isinstance(value, dict):
        raise MetadataValidationError("Model artifact metadata is invalid")
    if value.get("format") != ARTIFACT_FORMAT or value.get("outputContract") != OUTPUT_CONTRACT:
        raise MetadataValidationError("Model artifact contract is incompatible")
    expected = value.get("sha256")
    if not isinstance(expected, str) or not _is_sha256(expected):
        raise MetadataValidationError("Model artifact checksum is invalid")
    if not artifact_path.is_file():
        raise MetadataValidationError("Model artifact is missing")
    if sha256_file(artifact_path) != expected.lower():
        raise MetadataValidationError("Model artifact checksum does not match metadata")


def _is_sha256(value: str) -> bool:
    return len(value) == 64 and all(character in "0123456789abcdefABCDEF" for character in value)
