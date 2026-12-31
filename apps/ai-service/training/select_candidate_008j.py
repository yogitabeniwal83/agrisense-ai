"""Select at most one Prompt 008J candidate using development metrics only."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from typing import Any


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def guardrail_failures(
    metrics: dict[str, Any], guardrails: dict[str, float]
) -> list[str]:
    checks = {
        "minimumBalancedFieldCropMacroF1": metrics[
            "balancedFieldCropMacroF1"
        ],
        "minimumBalancedCropMacroF1": metrics["balancedCropMacroF1"],
        "minimumTomatoMacroF1": metrics["perCrop"]["TOMATO"]["macroF1"],
        "minimumPotatoMacroF1": metrics["perCrop"]["POTATO"]["macroF1"],
        "minimumFieldTomatoMacroF1": metrics["fieldPerCrop"]["TOMATO"][
            "macroF1"
        ],
        "minimumFieldPotatoMacroF1": metrics["fieldPerCrop"]["POTATO"][
            "macroF1"
        ],
    }
    failures = [
        f"{name}:{value}<{guardrails[name]}"
        for name, value in checks.items()
        if float(value) < float(guardrails[name])
    ]
    mismatch = float(metrics["overall"]["cropMismatchRate"])
    if mismatch > float(guardrails["maximumRawCropMismatchRate"]):
        failures.append(
            "maximumRawCropMismatchRate:"
            f"{mismatch}>{guardrails['maximumRawCropMismatchRate']}"
        )
    return failures


def select(
    policy_path: Path,
    experiments: list[tuple[str, Path]],
    output_path: Path,
    selected_metrics_path: Path | None = None,
) -> dict[str, Any]:
    policy = json.loads(policy_path.read_text(encoding="utf-8"))
    if policy.get("declaredBeforeTraining") is not True:
        raise ValueError("Prompt 008J policy was not predeclared")
    if policy.get("benchmarkInferenceUsed") is not False:
        raise ValueError("Prompt 008J selector cannot consume benchmark evidence")
    candidates: list[dict[str, Any]] = []
    for experiment_id, run_dir in experiments:
        history = json.loads(
            (run_dir / "training-history.json").read_text(encoding="utf-8")
        )
        summary = json.loads(
            (run_dir / "training-summary.json").read_text(encoding="utf-8")
        )
        checkpoint = run_dir / "best-validation-checkpoint.pt"
        best_epoch = int(summary["bestEpoch"])
        metrics = next(
            item["validation"] for item in history if item["epoch"] == best_epoch
        )
        failures = guardrail_failures(metrics, policy["guardrails"])
        candidates.append(
            {
                "experimentId": experiment_id,
                "architecture": summary["architecture"],
                "bestEpoch": best_epoch,
                "metrics": metrics,
                "guardrailFailures": failures,
                "eligible": not failures,
                "checkpoint": str(checkpoint.resolve()),
                "checkpointSha256": sha256_file(checkpoint),
                "durationSeconds": summary["durationSeconds"],
            }
        )
    eligible = [candidate for candidate in candidates if candidate["eligible"]]
    selected = max(
        eligible,
        key=lambda item: (
            float(item["metrics"]["balancedFieldCropMacroF1"]),
            float(item["metrics"]["balancedCropMacroF1"]),
            -float(item["metrics"]["overall"]["cropMismatchRate"]),
        ),
        default=None,
    )
    result = {
        "schemaVersion": 1,
        "policySha256": sha256_file(policy_path),
        "dataUsedForSelection": "Prompt 008I DEVELOPMENT validation only",
        "prompt008dBenchmarkUsedForSelection": False,
        "prompt008fBenchmarkUsedForSelection": False,
        "candidates": candidates,
        "eligibleCandidateCount": len(eligible),
        "selectedExperimentId": selected["experimentId"] if selected else None,
        "selectedArchitecture": selected["architecture"] if selected else None,
        "selectedCheckpoint": selected["checkpoint"] if selected else None,
        "selectedCheckpointSha256": (
            selected["checkpointSha256"] if selected else None
        ),
        "selectionBlocked": selected is None,
        "benchmarkGateOpen": selected is not None,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    if selected is not None and selected_metrics_path is not None:
        selected_metrics_path.write_text(
            json.dumps(selected["metrics"], indent=2) + "\n", encoding="utf-8"
        )
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--policy", type=Path, required=True)
    parser.add_argument(
        "--experiment",
        action="append",
        nargs=2,
        metavar=("ID", "RUN_DIR"),
        required=True,
    )
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--selected-metrics", type=Path)
    args = parser.parse_args()
    result = select(
        args.policy,
        [(item[0], Path(item[1])) for item in args.experiment],
        args.output,
        args.selected_metrics,
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
