import json
from pathlib import Path

import pytest

from training.prompt_008k import (
    EXPECTED_HASHES,
    QUALIFIED_ROLES,
    confidence_bucket,
    cross_crop_analysis,
    priority,
    record_assessment,
    review_coverage,
    severity,
    sha256_file,
)


ROOT = Path(__file__).parents[1]
OUTPUT = ROOT / "training/field-development/prompt-008k"


def case(**overrides):
    value = {
        "sampleId": "sample",
        "crop": "TOMATO",
        "originalGroundTruthClass": "Tomato___healthy",
        "predictedClass": "Tomato___Early_blight",
        "rawGlobalPredictedClass": "Tomato___Early_blight",
        "correct": False,
        "lowConfidence": False,
        "highConfidenceError": True,
        "rawCropMismatch": False,
        "errorCategories": ["TOMATO_HEALTHY_AS_EARLY_BLIGHT"],
        "reviewStatus": "PENDING",
        "reviewerRole": None,
        "reviewerAssessments": [],
        "reviewPriority": "P0",
        "severity": "CRITICAL",
    }
    value.update(overrides)
    return value


@pytest.mark.local_evidence
def test_frozen_v4_integrity_and_approval_state() -> None:
    model = ROOT / "models/disease-model-v4-candidate/model.pt"
    metadata = json.loads(
        (ROOT / "models/disease-model-v4-candidate/metadata.json").read_text(
            encoding="utf-8"
        )
    )
    assert sha256_file(model) == EXPECTED_HASHES["v4"]
    assert metadata["productionApproved"] is False
    assert metadata["modelVersion"] == "v4-candidate"


@pytest.mark.local_evidence
def test_prompt_008k_reused_predictions_without_inference() -> None:
    manifest = json.loads((OUTPUT / "review-manifest.json").read_text(encoding="utf-8"))
    freeze = json.loads((OUTPUT / "freeze.json").read_text(encoding="utf-8"))
    assert manifest["benchmarkInferenceRerun"] is False
    assert freeze["benchmarkInferenceRerun"] is False
    assert freeze["modelTrainingPerformed"] is False
    assert len(manifest["cases"]) == 780


@pytest.mark.local_evidence
def test_review_manifest_and_queue_are_deterministic() -> None:
    freeze = json.loads((OUTPUT / "freeze.json").read_text(encoding="utf-8"))
    for name, expected in freeze["artifacts"].items():
        assert sha256_file(OUTPUT / name) == expected
    queue = json.loads((OUTPUT / "review-queue.json").read_text(encoding="utf-8"))
    assert queue["counts"] == {"P0": 496, "P1": 25, "P2": 3, "P3": 256}


def test_p0_high_confidence_and_tomato_healthy_rules() -> None:
    critical = case()
    assert severity(critical) == "CRITICAL"
    assert priority(critical) == "P0"
    lower = case(highConfidenceError=False, lowConfidence=True, rawCropMismatch=False)
    assert priority(lower) == "P1"


def test_potato_error_and_cross_crop_rules() -> None:
    potato = case(
        crop="POTATO",
        originalGroundTruthClass="Potato___Late_blight",
        predictedClass="Potato___healthy",
        rawGlobalPredictedClass="Tomato___Late_blight",
        rawCropMismatch=True,
    )
    assert severity(potato) == "CRITICAL"
    analysis = cross_crop_analysis([potato, case(correct=True, rawCropMismatch=False)])
    assert analysis["analysis"]["POTATOToTOMATO"]["count"] == 1
    assert analysis["thresholdChanged"] is False


def test_confidence_buckets_have_stable_edges() -> None:
    assert confidence_bucket(0.0) == "0.00-0.49"
    assert confidence_bucket(0.5) == "0.50-0.69"
    assert confidence_bucket(0.7) == "0.70-0.84"
    assert confidence_bucket(0.85) == "0.85-0.94"
    assert confidence_bucket(1.0) == "0.95-1.00"


def test_review_coverage_and_qualified_roles() -> None:
    coverage = review_coverage([case(), case(sampleId="correct", correct=True, highConfidenceError=False, reviewPriority="P3", severity="AUDIT")])
    assert coverage["mandatoryReviewCases"] == 1
    assert coverage["reviewed"] == 0
    assert coverage["qualifiedReviewed"] == 0
    assert "ENGINEERING_REVIEWER" not in QUALIFIED_ROLES


def test_disagreement_preserves_both_assessments_and_escalates() -> None:
    first = record_assessment(case(), reviewer_name="Reviewer A", reviewer_role="AGRONOMIST", assessment="MODEL_ERROR", notes="first", reviewed_at="2026-11-03T00:00:00Z")
    second = record_assessment(first, reviewer_name="Reviewer B", reviewer_role="PLANT_PATHOLOGIST", assessment="GROUND_TRUTH_QUESTIONED", notes="second", reviewed_at="2026-11-03T01:00:00Z")
    assert len(second["reviewerAssessments"]) == 2
    assert second["disagreementStatus"] == "DISAGREEMENT"
    assert second["reviewStatus"] == "ESCALATED"


def test_generalization_gaps_and_acceptance_are_frozen() -> None:
    gap = json.loads((OUTPUT / "generalization-gap.json").read_text(encoding="utf-8"))
    decision = json.loads((OUTPUT / "acceptance-decision.json").read_text(encoding="utf-8"))
    assert gap["tomato"]["absoluteGap"] == 0.498485
    assert gap["potato"]["absoluteGap"] == 0.230408
    assert decision["decision"] == "REVIEW_INCOMPLETE"
    assert decision["v4ProductionApproved"] is False
    assert decision["gates"]["C_REVIEW_COMPLETION"]["status"] == "BLOCKED"
    assert decision["gates"]["D_QUALIFIED_DOMAIN_REVIEW"]["status"] == "BLOCKED"
    assert decision["gates"]["J_HUMAN_ACCEPTANCE"]["status"] == "BLOCKED"


@pytest.mark.local_evidence
def test_production_remains_v1() -> None:
    v1 = json.loads((ROOT / "models/disease-model-v1/metadata.json").read_text(encoding="utf-8"))
    assert sha256_file(ROOT / "models/disease-model-v1/model.pt") == EXPECTED_HASHES["v1"]
    assert v1["productionApproved"] is True
