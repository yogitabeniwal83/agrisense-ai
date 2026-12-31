import json
from pathlib import Path

import pytest

from training.prompt_008k import sha256_file
from training.prompt_008l import (
    blinded_assignment_manifest,
    canonical_sha256,
    list_review_cases,
    machine_evidence,
    progress_metrics,
    validate_assignment,
)
from training.prompt_008m import (
    EXPECTED_008L_COMPLETION_POLICY_SHA256,
    EXPECTED_008L_FREEZE_SHA256,
    classify_git_path,
    readiness_decision,
    reassess_gates,
    verify_frozen_008l,
    workload,
)


ROOT = Path(__file__).parents[1]
PROMPT_008K = ROOT / "training/field-development/prompt-008k"
PROMPT_008L = ROOT / "training/field-development/prompt-008l"
OUTPUT = ROOT / "training/field-development/prompt-008m"


def cases() -> list[dict]:
    return json.loads(
        (PROMPT_008K / "review-manifest.json").read_text(encoding="utf-8")
    )["cases"]


def audit_ids() -> set[str]:
    audit = json.loads(
        (PROMPT_008L / "audit-sample.json").read_text(encoding="utf-8")
    )
    return {item["sampleId"] for item in audit["cases"]}


def qualified_review(case: dict, *, synthetic: bool = False) -> dict:
    diagnosis = (
        "TOMATO_HEALTHY" if case["crop"] == "TOMATO" else "POTATO_HEALTHY"
    )
    return {
        "assessmentId": "review-1",
        "caseId": case["sampleId"],
        "reviewerId": "qualified-reviewer-1",
        "reviewerRole": "AGRONOMIST",
        "qualificationStatus": "QUALIFIED_VERIFIED",
        "organizationAuthority": "Authorized review organization",
        "timestamp": "2026-11-04T10:00:00+05:30",
        "reviewSource": "LOCAL_AUTHORIZED_REVIEW",
        "importBatch": "prompt-008m-test",
        "visualQuality": "ADEQUATE",
        "groundTruthAssessment": "CONFIRM_ORIGINAL",
        "reviewerDiagnosis": diagnosis,
        "modelAssessment": "MODEL_INCORRECT",
        "domainAssessment": "IN_DOMAIN",
        "confidenceInReview": "HIGH",
        "notes": "Synthetic fixture" if synthetic else "Qualified review fixture",
        "attestation": True,
        "synthetic": synthetic,
        "testOnly": synthetic,
        "caseEvidenceHash": canonical_sha256(machine_evidence(case)),
    }


def assignment(case: dict, **overrides) -> dict:
    value = {
        "assignmentId": "assignment-1",
        "caseId": case["sampleId"],
        "assignedReviewerId": "reviewer-1",
        "assignedReviewerRole": "AGRONOMIST",
        "qualificationVerificationStatus": "QUALIFIED_VERIFIED",
        "assignmentTimestamp": "2026-11-04T10:00:00+05:30",
        "assignmentStatus": "ASSIGNED",
        "reviewDueDate": None,
        "assignmentNotes": "Local assignment fixture",
    }
    value.update(overrides)
    return value


@pytest.mark.local_evidence
def test_frozen_008l_integrity_and_production_model() -> None:
    result = verify_frozen_008l(ROOT, PROMPT_008K, PROMPT_008L)
    assert result["prompt008lFreezeSha256"] == EXPECTED_008L_FREEZE_SHA256
    assert (
        result["prompt008lCompletionPolicySha256"]
        == EXPECTED_008L_COMPLETION_POLICY_SHA256
    )
    assert result["productionModel"] == "v1"
    assert result["v4ProductionApproved"] is False


@pytest.mark.local_evidence
def test_zero_review_workload_deduplicates_overlapping_subsets() -> None:
    result = workload(cases(), [], [], [], audit_ids())
    assert result["remaining"] == {
        "qualifiedFirstPass": 501,
        "independentSecondReview": 130,
        "adjudication": 0,
        "audit": 9,
        "uniqueCases": 509,
    }
    assert result["overlap"]["tomatoHealthy"] == 118
    assert result["overlap"]["potatoRegression"] == 32
    assert result["overlap"]["crossCrop"] == 426
    assert result["overlap"]["countsAreNotAdditive"] is True
    assert result["remaining"]["uniqueCases"] < (
        501 + 130 + 9
    )


@pytest.mark.local_evidence
def test_assignment_validation_and_qualification_enforcement() -> None:
    case = cases()[0]
    lookup = {case["sampleId"]: case}
    assert validate_assignment(assignment(case), lookup)["assignmentStatus"] == "ASSIGNED"
    invalid = assignment(
        case,
        assignedReviewerRole="ENGINEERING_REVIEWER",
        qualificationVerificationStatus="QUALIFIED_VERIFIED",
    )
    with pytest.raises(ValueError, match="cannot satisfy qualified review"):
        validate_assignment(invalid, lookup)


@pytest.mark.local_evidence
def test_assignment_export_remains_blinded_and_does_not_count_as_review() -> None:
    case = cases()[0]
    exported = blinded_assignment_manifest(
        [assignment(case)], {case["sampleId"]: case}
    )
    row = exported["assignments"][0]
    serialized = json.dumps(row)
    assert "originalGroundTruthClass" not in serialized
    assert "predictedClass" not in serialized
    assert "confidence" not in row
    assert "confidence" not in row["phase1"]
    assert "errorCategories" not in serialized
    assert "assetReference" not in serialized
    assert row["phase1"]["sourceFilenameHidden"] is True
    assert exported["assignmentsCountAsReviews"] is False


@pytest.mark.local_evidence
def test_case_filters_use_frozen_subsets() -> None:
    frozen = cases()
    tomato = list_review_cases(
        frozen, [], [], tomato_healthy_only=True
    )
    potato = list_review_cases(
        frozen, [], [], potato_regression_only=True
    )
    cross_crop = list_review_cases(
        frozen, [], [], cross_crop_only=True
    )
    second = list_review_cases(
        frozen, [], [], second_review_only=True
    )
    assert len(tomato) == 118
    assert len(potato) == 32
    assert len(cross_crop) == 426
    assert len(second) == 130


@pytest.mark.local_evidence
def test_assignment_never_changes_human_review_progress() -> None:
    case = cases()[0]
    before = progress_metrics([case], [], [], set())
    exported = blinded_assignment_manifest(
        [assignment(case)], {case["sampleId"]: case}
    )
    after = progress_metrics([case], [], [], set())
    assert exported["assignments"]
    assert before == after
    assert after["qualifiedFirstPassCount"] == 0


@pytest.mark.local_evidence
def test_synthetic_evidence_is_excluded_from_readiness_progress() -> None:
    frozen = cases()
    case = next(item for item in frozen if item["reviewPriority"] == "P0")
    synthetic = qualified_review(case, synthetic=True)
    progress = progress_metrics(frozen, [synthetic], [], audit_ids())
    current = workload(frozen, [synthetic], [], [], audit_ids())
    assert progress["realHumanAssessments"] == 0
    assert progress["syntheticTestAssessments"] == 1
    assert current["remaining"]["qualifiedFirstPass"] == 501


@pytest.mark.local_evidence
def test_acceptance_reassessment_preserves_multiple_blockers() -> None:
    frozen = cases()
    progress = progress_metrics(frozen, [], [], audit_ids())
    current = workload(frozen, [], [], [], audit_ids())
    gates = reassess_gates(
        {"productionModel": "v1", "v4ProductionApproved": False},
        progress,
        current,
    )
    statuses = {item["id"]: item["status"] for item in gates["gates"]}
    assert statuses["A"] == "PASS"
    assert statuses["B"] == "PASS"
    assert statuses["I"] == "PASS"
    assert statuses["C"] == "BLOCKED"
    assert statuses["D"] == "BLOCKED"
    assert statuses["H"] == "BLOCKED"
    decision = readiness_decision(gates, current)
    assert decision["decision"] == "HUMAN_REVIEW_PENDING"
    assert len(decision["blockers"]) == 7
    assert decision["productionApproval"] is False


def test_git_classification_protects_sensitive_and_large_files() -> None:
    assert classify_git_path("apps/api/.env") == (
        "Secrets/configuration",
        "NEVER_COMMIT",
    )
    assert classify_git_path("apps/ai-service/models/model.pt")[1] == "NEVER_COMMIT"
    assert (
        classify_git_path("apps/ai-service/datasets/private/image.jpg")[1]
        == "NEVER_COMMIT"
    )
    assert (
        classify_git_path("apps/ai-service/training/field-development/prompt-008m/freeze.json")[1]
        == "REVIEW_REQUIRED"
    )
    assert classify_git_path("apps/api/src/app.ts")[1] == "TRACKED"


@pytest.mark.local_evidence
def test_generated_readiness_artifacts_are_frozen_and_unapproved() -> None:
    freeze = json.loads((OUTPUT / "freeze.json").read_text(encoding="utf-8"))
    assessment = json.loads(
        (OUTPUT / "readiness-assessment.json").read_text(encoding="utf-8")
    )
    for name, expected in freeze["checksumBoundArtifacts"].items():
        assert sha256_file(OUTPUT / name) == expected
    assert freeze["modelTrainingPerformed"] is False
    assert freeze["benchmarkInferenceRerun"] is False
    assert freeze["productionPromotionPerformed"] is False
    assert assessment["decision"]["decision"] == "HUMAN_REVIEW_PENDING"
    assert assessment["decision"]["v4ProductionApproved"] is False
