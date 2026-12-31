import csv
import json
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any


ALLOWED_SPLITS = {"train", "validation", "test"}


@dataclass(frozen=True)
class DatasetProvenance:
    name: str
    source: str
    source_repository: str
    version: str
    download_date: str
    license: str
    license_url: str
    attribution: str
    attribution_requirements: str
    permitted_use: str
    commercial_use_status: str
    modification_permissions: str
    redistribution_conditions: str
    citation: str
    review_status: str
    crop_classes: list[str]
    disease_classes: list[str]
    limitations: list[str]
    provenance_reviewed: bool
    license_reviewed: bool
    reviewed_by: str | None
    reviewed_at: str | None


@dataclass(frozen=True)
class Sample:
    image_path: Path
    relative_path: str
    class_name: str
    crop_code: str
    split: str
    group_id: str


def load_provenance(path: Path, *, require_reviewed: bool = True) -> DatasetProvenance:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("Dataset provenance must be a JSON object")
    required_strings = (
        "name",
        "source",
        "sourceRepository",
        "version",
        "downloadDate",
        "license",
        "licenseUrl",
        "attribution",
        "attributionRequirements",
        "permittedUse",
        "commercialUseStatus",
        "modificationPermissions",
        "redistributionConditions",
        "citation",
        "reviewStatus",
    )
    for key in required_strings:
        if not isinstance(payload.get(key), str) or not payload[key].strip():
            raise ValueError(f"Dataset provenance {key} is required")
    for key in ("cropClasses", "diseaseClasses", "limitations"):
        value = payload.get(key)
        if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
            raise ValueError(f"Dataset provenance {key} must be a list of strings")
    reviewed = payload.get("provenanceReviewed") is True
    license_reviewed = payload.get("licenseReviewed") is True
    if require_reviewed and not reviewed:
        raise ValueError("Dataset provenance has not been reviewed and approved")
    if require_reviewed and not license_reviewed:
        raise ValueError("Dataset license has not been reviewed and approved")
    return DatasetProvenance(
        name=payload["name"].strip(),
        source=payload["source"].strip(),
        source_repository=payload["sourceRepository"].strip(),
        version=payload["version"].strip(),
        download_date=payload["downloadDate"].strip(),
        license=payload["license"].strip(),
        license_url=payload["licenseUrl"].strip(),
        attribution=payload["attribution"].strip(),
        attribution_requirements=payload["attributionRequirements"].strip(),
        permitted_use=payload["permittedUse"].strip(),
        commercial_use_status=payload["commercialUseStatus"].strip(),
        modification_permissions=payload["modificationPermissions"].strip(),
        redistribution_conditions=payload["redistributionConditions"].strip(),
        citation=payload["citation"].strip(),
        review_status=payload["reviewStatus"].strip(),
        crop_classes=payload["cropClasses"],
        disease_classes=payload["diseaseClasses"],
        limitations=payload["limitations"],
        provenance_reviewed=reviewed,
        license_reviewed=license_reviewed,
        reviewed_by=payload.get("reviewedBy"),
        reviewed_at=payload.get("reviewedAt"),
    )


def load_samples(
    path: Path,
    dataset_root: Path,
    class_definitions: set[str] | dict[str, str],
    *,
    required_splits: set[str] | None = None,
) -> list[Sample]:
    root = dataset_root.resolve()
    class_names = set(class_definitions)
    samples: list[Sample] = []
    with path.open("r", encoding="utf-8", newline="") as source:
        reader = csv.DictReader(source)
        required = {"relative_path", "class_name", "crop_code", "split", "group_id"}
        if not reader.fieldnames or not required.issubset(reader.fieldnames):
            raise ValueError("Sample manifest columns are incomplete")
        for line_number, row in enumerate(reader, start=2):
            relative_path = (row.get("relative_path") or "").strip().replace("\\", "/")
            class_name = (row.get("class_name") or "").strip()
            crop_code = (row.get("crop_code") or "").strip().upper()
            split = (row.get("split") or "").strip().lower()
            group_id = (row.get("group_id") or "").strip()
            if not relative_path or not crop_code or not group_id:
                raise ValueError(f"Sample manifest line {line_number} is incomplete")
            if class_name not in class_names:
                raise ValueError(f"Unknown class {class_name} on line {line_number}")
            if (
                isinstance(class_definitions, dict)
                and class_definitions[class_name] != crop_code
            ):
                raise ValueError(f"Crop code does not match class metadata on line {line_number}")
            if split not in ALLOWED_SPLITS:
                raise ValueError(f"Invalid split on line {line_number}")
            image_path = (root / relative_path).resolve()
            if root not in image_path.parents:
                raise ValueError(f"Sample path escapes the dataset root on line {line_number}")
            if not image_path.is_file():
                raise ValueError(f"Sample image is missing on line {line_number}: {relative_path}")
            samples.append(
                Sample(image_path, relative_path, class_name, crop_code, split, group_id)
            )
    if not samples:
        raise ValueError("Sample manifest is empty")
    present_splits = {sample.split for sample in samples}
    expected_splits = ALLOWED_SPLITS if required_splits is None else required_splits
    if not expected_splits or not expected_splits.issubset(ALLOWED_SPLITS):
        raise ValueError("Required sample splits are invalid")
    if present_splits != expected_splits:
        names = ", ".join(sorted(expected_splits))
        raise ValueError(f"Sample manifest must contain exactly these splits: {names}")
    _validate_group_isolation(samples)
    return samples


def distribution_report(samples: list[Sample]) -> dict[str, Any]:
    by_split: dict[str, Counter[str]] = defaultdict(Counter)
    for sample in samples:
        by_split[sample.split][sample.class_name] += 1
    all_classes = sorted({sample.class_name for sample in samples})
    splits = {
        split: {
            "total": sum(by_split[split].values()),
            "classes": {name: by_split[split][name] for name in all_classes},
        }
        for split in sorted(ALLOWED_SPLITS)
    }
    return {"total": len(samples), "classes": all_classes, "splits": splits}


def _validate_group_isolation(samples: list[Sample]) -> None:
    groups: dict[str, set[str]] = defaultdict(set)
    for sample in samples:
        groups[sample.group_id].add(sample.split)
    leaked = sorted(group for group, splits in groups.items() if len(splits) > 1)
    if leaked:
        raise ValueError(
            f"Data leakage detected: group IDs span multiple splits ({', '.join(leaked[:5])})"
        )
