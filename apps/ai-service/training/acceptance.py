import argparse
import json
from pathlib import Path
from typing import Any

from app.disease.metadata import METADATA_SCHEMA_VERSION
from training.config import TrainingConfig


def evaluate_acceptance(
    metrics: dict[str, Any],
    classes: list[dict[str, object]],
    criteria: dict[str, Any],
    *,
    provenance_reviewed: bool,
    license_reviewed: bool,
) -> dict[str, Any]:
    failures: list[str] = []
    reviewed = criteria.get("criteriaReviewed") is True
    if not reviewed:
        failures.append("Acceptance criteria have not been reviewed and approved")
    if not provenance_reviewed:
        failures.append("Dataset provenance has not been reviewed and approved")
    if not license_reviewed:
        failures.append("Dataset license has not been reviewed and approved")
    if criteria.get("metadataSchemaVersion") != METADATA_SCHEMA_VERSION:
        failures.append("Metadata schema version is incompatible")
    minimum_macro_f1 = number(criteria, "minimumMacroF1")
    if float(metrics.get("macroF1", 0)) < minimum_macro_f1:
        failures.append(
            "Macro F1 is below the configured project acceptance criterion"
        )
    by_disease = {
        str(item.get("diseaseCode")): str(item.get("className"))
        for item in classes
        if item.get("diseaseCode")
    }
    required = criteria.get("requiredDiseaseCodes")
    if not isinstance(required, list) or not all(isinstance(item, str) for item in required):
        raise ValueError("requiredDiseaseCodes must be a list of strings")
    per_class = metrics.get("perClass")
    if not isinstance(per_class, dict):
        raise ValueError("Metrics perClass is missing")
    recall_thresholds = criteria.get("minimumRecallByDiseaseCode")
    if not isinstance(recall_thresholds, dict):
        raise ValueError("minimumRecallByDiseaseCode must be an object")
    for disease_code in required:
        class_name = by_disease.get(disease_code)
        if not class_name:
            failures.append(f"Required disease class is missing: {disease_code}")
            continue
        threshold = recall_thresholds.get(disease_code)
        if not isinstance(threshold, (int, float)):
            failures.append(f"Recall criterion is missing: {disease_code}")
            continue
        class_metrics = per_class.get(class_name)
        recall = class_metrics.get("recall") if isinstance(class_metrics, dict) else None
        if not isinstance(recall, (int, float)) or float(recall) < float(threshold):
            failures.append(f"Recall is below the configured criterion: {disease_code}")
    return {
        "passed": not failures,
        "criteriaReviewed": reviewed,
        "result": (
            "MODEL APPROVED FOR PRODUCTION"
            if not failures
            else "MODEL NOT APPROVED FOR PRODUCTION"
        ),
        "failures": failures,
        "criteria": criteria,
    }


def number(payload: dict[str, Any], key: str) -> float:
    value = payload.get(key)
    if not isinstance(value, (int, float)):
        raise ValueError(f"{key} must be numeric")
    return float(value)


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate the disease-model production gate")
    parser.add_argument("--metrics", type=Path, required=True)
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--criteria", type=Path, required=True)
    parser.add_argument("--provenance", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    metrics = json.loads(args.metrics.read_text(encoding="utf-8"))
    classes = TrainingConfig.load(args.config).classes
    criteria = json.loads(args.criteria.read_text(encoding="utf-8"))
    provenance = json.loads(args.provenance.read_text(encoding="utf-8"))
    result = evaluate_acceptance(
        metrics,
        classes,
        criteria,
        provenance_reviewed=provenance.get("provenanceReviewed") is True,
        license_reviewed=provenance.get("licenseReviewed") is True,
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(result["result"])
    if not result["passed"]:
        raise SystemExit(2)


if __name__ == "__main__":
    main()
