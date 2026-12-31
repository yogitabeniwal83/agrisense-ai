"""Build the Prompt 008G v2-versus-v3 field benchmark comparison."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any


SCALARS = (
    "accuracy",
    "macroPrecision",
    "macroRecall",
    "macroF1",
    "lowConfidenceRate",
    "rawGlobalCropMismatchRate",
    "cropMismatchRate",
)


def load_metrics(path: Path) -> dict[str, Any]:
    document = json.loads(path.read_text(encoding="utf-8"))
    metrics = document.get("metrics")
    if not isinstance(metrics, dict):
        raise ValueError(f"Metrics document is invalid: {path}")
    return metrics


def domain_comparison(
    baseline: dict[str, Any], candidate: dict[str, Any]
) -> dict[str, Any]:
    scalar_keys = [key for key in SCALARS if key in baseline and key in candidate]
    return {
        "v2": baseline,
        "v3": candidate,
        "difference": {
            key: round(float(candidate[key]) - float(baseline[key]), 6)
            for key in scalar_keys
        },
        "perClassRecallDifference": {
            name: round(
                float(candidate["perClass"][name]["recall"])
                - float(baseline["perClass"][name]["recall"]),
                6,
            )
            for name in baseline["perClass"]
            if name in candidate["perClass"]
        },
    }


def compare(
    tomato_v2_path: Path,
    tomato_v3_path: Path,
    potato_v2_path: Path,
    potato_v3_path: Path,
    output_path: Path,
) -> dict[str, Any]:
    result = {
        "schemaVersion": 1,
        "selectionData": "Prompt 008G development validation only",
        "benchmarkEvaluatedAfterCandidateFreeze": True,
        "postBenchmarkTuningPerformed": False,
        "tomato": domain_comparison(
            load_metrics(tomato_v2_path), load_metrics(tomato_v3_path)
        ),
        "potato": domain_comparison(
            load_metrics(potato_v2_path), load_metrics(potato_v3_path)
        ),
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tomato-v2", type=Path, required=True)
    parser.add_argument("--tomato-v3", type=Path, required=True)
    parser.add_argument("--potato-v2", type=Path, required=True)
    parser.add_argument("--potato-v3", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = compare(
        args.tomato_v2,
        args.tomato_v3,
        args.potato_v2,
        args.potato_v3,
        args.output,
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
