from __future__ import annotations

import json
from pathlib import Path

import pytest

from training.prompt_008o import validate_portal_export


def _manifest(tmp_path: Path) -> tuple[Path, dict]:
    case = {
        "sampleId": "case-1",
        "benchmark": "PROMPT_008F_TOMATO_351",
        "assetReference": "Healthy/image.jpg",
        "predictionArtifactReference": "frozen.json",
        "crop": "TOMATO",
        "originalGroundTruthClass": "Tomato___healthy",
        "predictedClass": "Tomato___healthy",
        "rawGlobalPredictedClass": "Tomato___healthy",
        "confidence": 0.9,
        "correct": True,
        "reviewPriority": "P3",
        "severity": "LOW",
        "highConfidenceError": False,
        "lowConfidence": False,
        "rawCropMismatch": False,
        "errorCategories": [],
    }
    path = tmp_path / "manifest.json"
    path.write_text(json.dumps({"cases": [case]}), encoding="utf-8")
    return path, case


def test_empty_portal_export_is_008l_compatible(tmp_path: Path) -> None:
    manifest, _ = _manifest(tmp_path)
    result = validate_portal_export(
        {"schemaVersion": 1, "assignments": [], "assessments": [], "adjudications": []},
        manifest,
    )
    assert result["valid"] is True
    assert result["realHumanAssessmentCount"] == 0


def test_synthetic_evidence_never_counts_as_real(tmp_path: Path) -> None:
    manifest, case = _manifest(tmp_path)
    from training.prompt_008l import canonical_sha256, machine_evidence

    assessment = {
        "assessmentId": "assessment-1",
        "caseId": "case-1",
        "reviewerId": "synthetic-reviewer",
        "reviewerRole": "AGRONOMIST",
        "qualificationStatus": "QUALIFIED_VERIFIED",
        "organizationAuthority": "isolated-test-authority",
        "timestamp": "2026-11-11T00:00:00Z",
        "reviewSource": "isolated-test",
        "importBatch": "test-batch",
        "visualQuality": "ADEQUATE",
        "groundTruthAssessment": "CONFIRM_ORIGINAL",
        "reviewerDiagnosis": "TOMATO_HEALTHY",
        "modelAssessment": "MODEL_CORRECT",
        "domainAssessment": "IN_DOMAIN",
        "confidenceInReview": "HIGH",
        "notes": "Synthetic integration fixture only",
        "attestation": True,
        "synthetic": True,
        "testOnly": True,
        "caseEvidenceHash": canonical_sha256(machine_evidence(case)),
    }
    result = validate_portal_export(
        {"schemaVersion": 1, "assignments": [], "assessments": [assessment], "adjudications": []},
        manifest,
    )
    assert result["realHumanAssessmentCount"] == 0
    assert result["syntheticTestAssessmentCount"] == 1


def test_invalid_portal_export_fails_closed(tmp_path: Path) -> None:
    manifest, _ = _manifest(tmp_path)
    with pytest.raises(ValueError, match="Unsupported portal evidence schema"):
        validate_portal_export({"schemaVersion": 2}, manifest)
