"""Validate Prompt 008O portal exports against the frozen Prompt 008L rules.

This adapter performs no inference and never mutates frozen evidence. It fails
closed if portal evidence is incompatible with the canonical 008L validators.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from training.prompt_008l import (
    case_lookup_from_manifest,
    validate_adjudication,
    validate_assignment,
    validate_assessment,
)


def validate_portal_export(payload: dict[str, Any], manifest: Path) -> dict[str, Any]:
    if payload.get("schemaVersion") != 1:
        raise ValueError("Unsupported portal evidence schema")
    cases = case_lookup_from_manifest(manifest)
    assignments: list[dict[str, Any]] = []
    for row in payload.get("assignments", []):
        assignments.append(validate_assignment(row, cases, assignments))
    assessments: list[dict[str, Any]] = []
    for row in payload.get("assessments", []):
        assessments.append(validate_assessment(row, cases, assessments))
    adjudications: list[dict[str, Any]] = []
    for row in payload.get("adjudications", []):
        adjudications.append(
            validate_adjudication(row, cases, assessments, adjudications)
        )
    real = [
        row
        for row in assessments
        if not row["synthetic"] and not row["testOnly"]
    ]
    return {
        "schemaVersion": 1,
        "valid": True,
        "assignmentCount": len(assignments),
        "assessmentCount": len(assessments),
        "adjudicationCount": len(adjudications),
        "realHumanAssessmentCount": len(real),
        "syntheticTestAssessmentCount": len(assessments) - len(real),
        "syntheticCountsTowardCoverage": False,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--input", type=Path, required=True)
    args = parser.parse_args()
    payload = json.loads(args.input.read_text(encoding="utf-8"))
    print(json.dumps(validate_portal_export(payload, args.manifest), sort_keys=True))


if __name__ == "__main__":
    main()
