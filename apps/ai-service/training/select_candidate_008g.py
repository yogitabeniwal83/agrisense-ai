"""Select the Prompt 008G candidate using development validation only."""

from __future__ import annotations

import argparse
import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any


TOMATO_CLASSES = (
    "Tomato___healthy",
    "Tomato___Early_blight",
    "Tomato___Late_blight",
)
POTATO_CLASSES = (
    "Potato___healthy",
    "Potato___Early_blight",
    "Potato___Late_blight",
)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def best_epoch(run_dir: Path) -> dict[str, Any]:
    history = json.loads((run_dir / "training-history.json").read_text(encoding="utf-8"))
    if not isinstance(history, list) or not history:
        raise ValueError(f"Training history is missing for {run_dir}")
    return max(history, key=lambda item: float(item["validation"]["cropAware"]["macroF1"]))


def crop_macro_f1(metrics: dict[str, Any], class_names: tuple[str, ...]) -> float:
    values = [float(metrics["perClass"][name]["f1"]) for name in class_names]
    return round(sum(values) / len(values), 6)


def candidate_record(experiment_id: str, run_dir: Path) -> dict[str, Any]:
    summary = json.loads((run_dir / "training-summary.json").read_text(encoding="utf-8"))
    epoch = best_epoch(run_dir)
    validation = epoch["validation"]
    crop_aware = validation["cropAware"]
    checkpoint = Path(summary["checkpoint"])
    if not checkpoint.is_absolute():
        checkpoint = (run_dir / checkpoint).resolve()
    if not checkpoint.is_file():
        raise ValueError(f"Candidate checkpoint is missing: {checkpoint}")
    return {
        "experimentId": experiment_id,
        "architecture": summary["architecture"],
        "bestValidationEpoch": epoch["epoch"],
        "validation": validation,
        "selectionMacroF1": crop_aware["macroF1"],
        "tomatoRecall": {
            name: crop_aware["perClass"][name]["recall"] for name in TOMATO_CLASSES
        },
        "potatoDevelopmentMacroF1": crop_macro_f1(crop_aware, POTATO_CLASSES),
        "rawCropConfusionRate": validation["cropMismatchRate"],
        "durationSeconds": summary["durationSeconds"],
        "device": summary["device"],
        "cudaAvailable": summary["cudaAvailable"],
        "checkpoint": str(checkpoint),
        "checkpointSha256": sha256_file(checkpoint),
    }


def selection_key(candidate: dict[str, Any]) -> tuple[float, float, float, float, float, float]:
    recall = candidate["tomatoRecall"]
    return (
        float(candidate["selectionMacroF1"]),
        float(recall["Tomato___healthy"]),
        float(recall["Tomato___Early_blight"]),
        float(recall["Tomato___Late_blight"]),
        float(candidate["potatoDevelopmentMacroF1"]),
        -float(candidate["rawCropConfusionRate"]),
    )


def select(
    baseline_path: Path,
    candidates: list[tuple[str, Path]],
    output_path: Path,
    selected_metrics_path: Path | None = None,
) -> dict[str, Any]:
    baseline = json.loads(baseline_path.read_text(encoding="utf-8"))
    records = [candidate_record(experiment_id, run_dir) for experiment_id, run_dir in candidates]
    selected = max(records, key=selection_key)
    baseline_macro_f1 = float(baseline["cropAware"]["macroF1"])
    selected_macro_f1 = float(selected["selectionMacroF1"])
    document = {
        "schemaVersion": 1,
        "selectedAt": datetime.now(UTC).isoformat(),
        "dataUsedForSelection": "Prompt 008G development validation only",
        "prompt008dBenchmarkUsedForSelection": False,
        "prompt008fBenchmarkUsedForSelection": False,
        "selectionRule": (
            "highest crop-aware development Macro F1; ties use Tomato Healthy, "
            "Tomato Early Blight, Tomato Late Blight recall, Potato development "
            "Macro F1, then lower raw crop-confusion rate"
        ),
        "baseline": baseline,
        "baselineSelectionMacroF1": baseline_macro_f1,
        "experiments": records,
        "selectedExperimentId": selected["experimentId"],
        "selectedArchitecture": selected["architecture"],
        "selectedCheckpoint": selected["checkpoint"],
        "selectedCheckpointSha256": selected["checkpointSha256"],
        "improvesFrozenV2DevelopmentBaseline": selected_macro_f1 > baseline_macro_f1,
        "reason": (
            "Selected deterministically by the predeclared development-only rule "
            "before either frozen field benchmark was accessed."
        ),
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")
    if selected_metrics_path is not None:
        selected_metrics_path.parent.mkdir(parents=True, exist_ok=True)
        selected_metrics_path.write_text(
            json.dumps(selected["validation"], indent=2) + "\n",
            encoding="utf-8",
        )
    return document


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path, required=True)
    parser.add_argument(
        "--candidate",
        nargs=2,
        action="append",
        metavar=("EXPERIMENT_ID", "RUN_DIR"),
        required=True,
    )
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--selected-metrics-output", type=Path)
    args = parser.parse_args()
    result = select(
        args.baseline,
        [(identifier, Path(run_dir)) for identifier, run_dir in args.candidate],
        args.output,
        args.selected_metrics_output,
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
