import json
from pathlib import Path

import pytest

from training.prompt_008k import sha256_file
from training.prompt_008l import (
    EXPECTED_008K_FREEZE_SHA256,
    EXPECTED_008K_POLICY_SHA256,
    QUALIFIED_ROLES,
    append_adjudication_batch,
    append_review_batch,
    canonical_sha256,
    case_status,
    machine_evidence,
    material_disagreement,
    progress_metrics,
    read_jsonl,
    requires_second_review,
    select_audit_sample,
    validate_assessment,
    verify_frozen_state,
)


ROOT = Path(__file__).parents[1]
PROMPT_008K = ROOT / "training/field-development/prompt-008k"
OUTPUT = ROOT / "training/field-development/prompt-008l"


def load_cases() -> list[dict]:
    manifest = json.loads(
        (PROMPT_008K / "review-manifest.json").read_text(encoding="utf-8")
    )
    return manifest["cases"]


def assessment(
    case: dict,
    *,
    assessment_id: str = "assessment-1",
    reviewer_id: str = "reviewer-1",
    reviewer_role: str = "AGRONOMIST",
    qualification_status: str = "QUALIFIED_VERIFIED",
    diagnosis: str | None = None,
    ground_truth: str = "CONFIRM_ORIGINAL",
    model: str = "MODEL_INCORRECT",
    synthetic: bool = False,
    **overrides,
) -> dict:
    crop = case["crop"]
    default_diagnosis = (
        "TOMATO_HEALTHY" if crop == "TOMATO" else "POTATO_HEALTHY"
    )
    value = {
        "assessmentId": assessment_id,
        "caseId": case["sampleId"],
        "reviewerId": reviewer_id,
        "reviewerRole": reviewer_role,
        "qualificationStatus": qualification_status,
        "organizationAuthority": "Qualified review organization",
        "timestamp": "2026-11-03T10:00:00Z",
        "reviewSource": "LOCAL_AUTHORIZED_REVIEW",
        "importBatch": "test-batch",
        "visualQuality": "ADEQUATE",
        "groundTruthAssessment": ground_truth,
        "reviewerDiagnosis": diagnosis or default_diagnosis,
        "modelAssessment": model,
        "domainAssessment": "IN_DOMAIN",
        "confidenceInReview": "HIGH",
        "notes": "Synthetic fixture only" if synthetic else "Qualified review note",
        "attestation": True,
        "synthetic": synthetic,
        "testOnly": synthetic,
        "caseEvidenceHash": canonical_sha256(machine_evidence(case)),
    }
    value.update(overrides)
    return value


@pytest.mark.local_evidence
def test_frozen_prompt_008k_integrity_and_model_state() -> None:
    frozen = verify_frozen_state(ROOT, PROMPT_008K)
    assert frozen["prompt008kPolicySha256"] == EXPECTED_008K_POLICY_SHA256
    assert frozen["prompt008kFreezeSha256"] == EXPECTED_008K_FREEZE_SHA256
    assert frozen["productionModel"] == "v1"
    assert frozen["v4ProductionApproved"] is False


def test_workflow_never_ran_training_or_benchmark_inference() -> None:
    freeze = json.loads((OUTPUT / "freeze.json").read_text(encoding="utf-8"))
    assert freeze["modelTrainingPerformed"] is False
    assert freeze["fineTuningPerformed"] is False
    assert freeze["benchmarkInferenceRerun"] is False
    assert freeze["modelWeightsModified"] is False
    assert freeze["benchmarkLabelsModified"] is False


@pytest.mark.local_evidence
def test_roles_and_qualification_rules() -> None:
    cases = load_cases()
    case = cases[0]
    assert QUALIFIED_ROLES == {
        "AGRONOMIST",
        "PLANT_PATHOLOGIST",
        "AUTHORIZED_DOMAIN_EXPERT",
    }
    invalid = assessment(
        case,
        reviewer_role="ENGINEERING_REVIEWER",
        qualification_status="QUALIFIED_VERIFIED",
    )
    with pytest.raises(ValueError, match="cannot be production-qualified"):
        validate_assessment(invalid, {case["sampleId"]: case})


@pytest.mark.local_evidence
def test_review_import_preserves_immutable_machine_evidence() -> None:
    case = load_cases()[0]
    modified = assessment(case)
    modified["originalGroundTruthClass"] = "changed"
    with pytest.raises(ValueError, match="immutable machine fields"):
        validate_assessment(modified, {case["sampleId"]: case})
    wrong_hash = assessment(case, caseEvidenceHash="0" * 64)
    with pytest.raises(ValueError, match="hash mismatch"):
        validate_assessment(wrong_hash, {case["sampleId"]: case})


@pytest.mark.local_evidence
def test_valid_import_is_append_only_and_duplicate_is_rejected(tmp_path: Path) -> None:
    case = load_cases()[0]
    history = tmp_path / "review-history.jsonl"
    first = assessment(case)
    append_review_batch(history, [first], {case["sampleId"]: case})
    assert read_jsonl(history) == [first]
    with pytest.raises(ValueError, match="Duplicate assessment ID"):
        append_review_batch(history, [first], {case["sampleId"]: case})
    assert read_jsonl(history) == [first]


@pytest.mark.local_evidence
def test_reviewer_revision_preserves_original_submission(tmp_path: Path) -> None:
    case = load_cases()[0]
    history = tmp_path / "review-history.jsonl"
    first = assessment(case)
    revision = assessment(
        case,
        assessment_id="assessment-2",
        supersedesAssessmentId="assessment-1",
        revisionReason="Corrected after independent reinspection",
        timestamp="2026-11-03T11:00:00Z",
    )
    append_review_batch(history, [first], {case["sampleId"]: case})
    append_review_batch(history, [revision], {case["sampleId"]: case})
    entries = read_jsonl(history)
    assert len(entries) == 2
    assert entries[0]["assessmentId"] == "assessment-1"
    assert entries[1]["supersedesAssessmentId"] == "assessment-1"


@pytest.mark.local_evidence
def test_material_disagreement_is_preserved_and_requires_adjudication() -> None:
    case = load_cases()[0]
    first = assessment(case, model="MODEL_CORRECT")
    second = assessment(
        case,
        assessment_id="assessment-2",
        reviewer_id="reviewer-2",
        reviewer_role="PLANT_PATHOLOGIST",
        ground_truth="INCORRECT_ORIGINAL",
        model="MODEL_INCORRECT",
    )
    assert material_disagreement([first, second]) is True
    assert case_status(case, [first, second], []) == "DISAGREEMENT"
    assert requires_second_review(case, [first, second]) is True


@pytest.mark.local_evidence
def test_qualified_adjudication_is_append_only(tmp_path: Path) -> None:
    case = load_cases()[0]
    reviews = [
        assessment(case, model="MODEL_CORRECT"),
        assessment(
            case,
            assessment_id="assessment-2",
            reviewer_id="reviewer-2",
            reviewer_role="PLANT_PATHOLOGIST",
            model="MODEL_INCORRECT",
        ),
    ]
    adjudication = {
        "adjudicationId": "adjudication-1",
        "caseId": case["sampleId"],
        "adjudicatorId": "adjudicator-1",
        "adjudicatorRole": "PLANT_PATHOLOGIST",
        "qualificationStatus": "QUALIFIED_VERIFIED",
        "organizationAuthority": "Qualified review organization",
        "timestamp": "2026-11-03T12:00:00Z",
        "reviewedAssessmentIds": ["assessment-1", "assessment-2"],
        "adjudicatedConclusion": "MODEL_ERROR_CONFIRMED",
        "evidenceQuality": "ADEQUATE",
        "notes": "Independent adjudication fixture",
        "attestation": True,
    }
    history = tmp_path / "adjudication-history.jsonl"
    append_adjudication_batch(
        history, [adjudication], {case["sampleId"]: case}, reviews
    )
    stored = read_jsonl(history)
    assert stored == [adjudication]
    assert case_status(case, reviews, stored) == "ADJUDICATED"


@pytest.mark.local_evidence
def test_synthetic_reviews_never_increment_real_coverage() -> None:
    case = load_cases()[0]
    synthetic = assessment(case, synthetic=True)
    progress = progress_metrics([case], [synthetic], [], set())
    assert progress["realHumanAssessments"] == 0
    assert progress["syntheticTestAssessments"] == 1
    assert progress["qualifiedFirstPassCount"] == 0
    assert progress["mandatoryCompletionPercent"] == 0.0


@pytest.mark.local_evidence
def test_audit_sample_is_deterministic_and_stratified() -> None:
    cases = load_cases()
    first = select_audit_sample(cases)
    second = select_audit_sample(list(reversed(cases)))
    assert first == second
    assert {item["class"] for item in first} == {
        "Tomato___healthy",
        "Tomato___Early_blight",
        "Tomato___Late_blight",
        "Potato___healthy",
        "Potato___Late_blight",
    }
    assert all(item["frozenBeforeReview"] for item in first)
    artifact = json.loads((OUTPUT / "audit-sample.json").read_text(encoding="utf-8"))
    assert artifact["unavailableBenchmarkClasses"] == ["Potato___Early_blight"]


@pytest.mark.local_evidence
def test_special_subsets_match_frozen_evidence() -> None:
    tomato = json.loads(
        (OUTPUT / "tomato-healthy-review.json").read_text(encoding="utf-8")
    )
    potato = json.loads(
        (OUTPUT / "potato-regression-review.json").read_text(encoding="utf-8")
    )
    cross_crop = json.loads(
        (OUTPUT / "cross-crop-review.json").read_text(encoding="utf-8")
    )
    assert tomato["knownMisclassified"] == 118
    assert len(tomato["cases"]) == 118
    assert len(potato["cases"]) == 32
    assert cross_crop["tomatoToPotatoCount"] == 329
    assert cross_crop["potatoToTomatoCount"] == 97
    assert all(item["morphology"] == "UNKNOWN" for item in cross_crop["cases"])


@pytest.mark.local_evidence
def test_zero_human_evidence_keeps_completion_blocked() -> None:
    progress = json.loads((OUTPUT / "review-progress.json").read_text(encoding="utf-8"))
    status = json.loads(
        (OUTPUT / "completion-status.json").read_text(encoding="utf-8")
    )
    evidence = json.loads(
        (OUTPUT / "human-evidence-snapshot.json").read_text(encoding="utf-8")
    )
    assert progress["mandatoryCases"] == 501
    assert progress["statuses"]["PENDING"] == 780
    assert progress["realHumanAssessments"] == 0
    assert status["status"] == "BLOCKED"
    assert evidence["realHumanEvidencePresent"] is False
    assert not (OUTPUT / "review-history.jsonl").exists()
    assert not (OUTPUT / "adjudication-history.jsonl").exists()


@pytest.mark.local_evidence
def test_blinded_review_package_hides_model_until_phase_two() -> None:
    package = json.loads(
        (OUTPUT / "review-package-manifest.json").read_text(encoding="utf-8")
    )
    first = package["cases"][0]
    assert package["localOnly"] is True
    assert package["externalUploadAllowed"] is False
    assert first["phase1Blinded"]["modelPredictionHidden"] is True
    assert "predictedClass" not in first["phase1Blinded"]
    assert "predictedClass" in first["phase2ModelComparison"]


@pytest.mark.local_evidence
def test_frozen_workflow_hashes_match() -> None:
    freeze = json.loads((OUTPUT / "freeze.json").read_text(encoding="utf-8"))
    for name, expected in freeze["frozenWorkflowArtifacts"].items():
        assert sha256_file(OUTPUT / name) == expected
    assert freeze["versionedHumanEvidence"]["reviewEntryCount"] == 0


@pytest.mark.local_evidence
def test_production_remains_v1_and_v4_unapproved() -> None:
    v1 = json.loads(
        (ROOT / "models/disease-model-v1/metadata.json").read_text(encoding="utf-8")
    )
    v4 = json.loads(
        (ROOT / "models/disease-model-v4-candidate/metadata.json").read_text(
            encoding="utf-8"
        )
    )
    completion = json.loads(
        (OUTPUT / "completion-policy.json").read_text(encoding="utf-8")
    )
    assert v1["productionApproved"] is True
    assert v4["productionApproved"] is False
    assert completion["productionPromotionAuthorized"] is False
