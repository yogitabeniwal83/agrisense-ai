"""Select one Prompt 008E candidate using development validation only."""

from __future__ import annotations

import argparse
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any


CRITICAL_CLASSES = ("Potato___Late_blight", "Potato___healthy")


def best_epoch(run_dir: Path) -> dict[str, Any]:
    history = json.loads((run_dir / "training-history.json").read_text(encoding="utf-8"))
    if not isinstance(history, list) or not history:
        raise ValueError(f"Training history is missing for {run_dir}")
    return max(history, key=lambda item: float(item["validation"]["cropAware"]["macroF1"]))


def candidate_record(experiment_id: str, run_dir: Path) -> dict[str, Any]:
    summary = json.loads((run_dir / "training-summary.json").read_text(encoding="utf-8"))
    epoch = best_epoch(run_dir)
    validation = epoch["validation"]
    crop_aware = validation["cropAware"]
    return {
        "experimentId": experiment_id,
        "architecture": summary["architecture"],
        "bestValidationEpoch": epoch["epoch"],
        "validation": validation,
        "selectionMacroF1": crop_aware["macroF1"],
        "criticalRecall": {
            name: crop_aware["perClass"][name]["recall"] for name in CRITICAL_CLASSES
        },
        "durationSeconds": summary["durationSeconds"],
        "device": summary["device"],
        "cudaAvailable": summary["cudaAvailable"],
        "checkpoint": summary["checkpoint"],
    }


def selection_key(candidate: dict[str, Any]) -> tuple[float, float, float, float]:
    return (
        float(candidate["selectionMacroF1"]),
        float(candidate["criticalRecall"]["Potato___Late_blight"]),
        float(candidate["criticalRecall"]["Potato___healthy"]),
        -float(candidate["validation"]["cropMismatchRate"]),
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
    document = {
        "schemaVersion": 1,
        "selectedAt": datetime.now(UTC).isoformat(),
        "dataUsedForSelection": "development validation only",
        "prompt008dBenchmarkUsedForSelection": False,
        "selectionRule": "highest crop-aware validation Macro F1; ties use Potato Late Blight recall, Potato Healthy recall, then lower raw crop-confusion rate",
        "baseline": baseline,
        "experiments": records,
        "selectedExperimentId": selected["experimentId"],
        "selectedArchitecture": selected["architecture"],
        "selectedCheckpoint": selected["checkpoint"],
        "reason": "Selected deterministically by the recorded development-only rule before any v2 candidate benchmark evaluation.",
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
    parser.add_argument(
        "--selected-metrics-output",
        type=Path,
        help="Optional path for the selected development-validation metrics",
    )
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
