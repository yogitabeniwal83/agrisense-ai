"""Compare frozen per-image field-validation results without tuning either model."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any


def _load(path: Path) -> dict[str, dict[str, Any]]:
    rows = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(rows, list):
        raise ValueError(f"Expected a list of results in {path}")
    indexed = {str(row["sampleId"]): row for row in rows}
    if len(indexed) != len(rows):
        raise ValueError(f"Duplicate sample IDs found in {path}")
    return indexed


def compare(v1_path: Path, v2_path: Path, output_path: Path) -> dict[str, Any]:
    v1 = _load(v1_path)
    v2 = _load(v2_path)
    if v1.keys() != v2.keys():
        raise ValueError("Frozen benchmark sample IDs differ between model results")

    fixed: list[str] = []
    introduced: list[str] = []
    persistent: list[str] = []
    both_correct: list[str] = []
    for sample_id in sorted(v1):
        was_correct = bool(v1[sample_id]["correct"])
        is_correct = bool(v2[sample_id]["correct"])
        if not was_correct and is_correct:
            fixed.append(sample_id)
        elif was_correct and not is_correct:
            introduced.append(sample_id)
        elif not was_correct and not is_correct:
            persistent.append(sample_id)
        else:
            both_correct.append(sample_id)

    def error_confidence(rows: dict[str, dict[str, Any]]) -> dict[str, int]:
        errors = [row for row in rows.values() if not bool(row["correct"])]
        return {
            "highAtOrAbove0_70": sum(float(row["confidence"]) >= 0.70 for row in errors),
            "lowBelow0_70": sum(float(row["confidence"]) < 0.70 for row in errors),
        }

    report = {
        "schemaVersion": 1,
        "sampleCount": len(v1),
        "errorsFixedByV2": {"count": len(fixed), "sampleIds": fixed},
        "errorsIntroducedByV2": {"count": len(introduced), "sampleIds": introduced},
        "persistentErrors": {"count": len(persistent), "sampleIds": persistent},
        "correctInBoth": len(both_correct),
        "cropConfusion": {
            "v1": sum(not bool(row["cropMatch"]) for row in v1.values()),
            "v2Effective": sum(not bool(row["cropMatch"]) for row in v2.values()),
            "v2RawGlobal": sum(
                not bool(row.get("rawGlobalCropMatch", row["cropMatch"]))
                for row in v2.values()
            ),
        },
        "errorConfidence": {"v1": error_confidence(v1), "v2": error_confidence(v2)},
        "visualCauseAssessment": "UNKNOWN",
        "note": "Softmax confidence is not a calibrated probability. This report is post-freeze analysis only and was not used to tune the v2 candidate.",
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--v1", type=Path, required=True)
    parser.add_argument("--v2", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(compare(args.v1, args.v2, args.output), indent=2))


if __name__ == "__main__":
    main()
