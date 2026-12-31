"""Build Prompt 008L qualified-review workflow evidence without inference.

The module deliberately separates immutable machine evidence from append-only
human assessments. Preparing the workflow never performs model inference and
never creates a human assessment. Review imports are explicit CLI operations.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable

from training.prompt_008k import EXPECTED_HASHES, sha256_file


EXPECTED_008K_POLICY_SHA256 = (
    "dba0f6895ec198bb8ca49f3917eaefadb0aafd19a97438e617dc60187c22bd2c"
)
EXPECTED_008K_FREEZE_SHA256 = (
    "c303c0c02a8643336d7ebbc66f81038e5c2f39ab843b9d272fe862e8581b6d55"
)

REVIEWER_ROLES = {
    "AGRONOMIST",
    "PLANT_PATHOLOGIST",
    "AUTHORIZED_DOMAIN_EXPERT",
    "DATASET_CURATOR",
    "ENGINEERING_REVIEWER",
}
QUALIFIED_ROLES = {
    "AGRONOMIST",
    "PLANT_PATHOLOGIST",
    "AUTHORIZED_DOMAIN_EXPERT",
}
QUALIFICATION_STATUSES = {
    "QUALIFIED_VERIFIED",
    "QUALIFICATION_UNVERIFIED",
    "NOT_QUALIFIED",
}
VISUAL_QUALITY = {"ADEQUATE", "POOR", "UNUSABLE", "UNKNOWN"}
GROUND_TRUTH_ASSESSMENTS = {
    "CONFIRM_ORIGINAL",
    "QUESTION_ORIGINAL",
    "INCORRECT_ORIGINAL",
    "UNABLE_TO_DETERMINE",
}
DIAGNOSES = {
    "TOMATO_HEALTHY",
    "TOMATO_EARLY_BLIGHT",
    "TOMATO_LATE_BLIGHT",
    "POTATO_HEALTHY",
    "POTATO_EARLY_BLIGHT",
    "POTATO_LATE_BLIGHT",
    "OTHER",
    "AMBIGUOUS",
    "UNABLE_TO_DETERMINE",
}
MODEL_ASSESSMENTS = {
    "MODEL_CORRECT",
    "MODEL_INCORRECT",
    "MODEL_PARTIALLY_SUPPORTED",
    "UNABLE_TO_DETERMINE",
}
DOMAIN_ASSESSMENTS = {
    "IN_DOMAIN",
    "DOMAIN_SHIFT_SUSPECTED",
    "OUT_OF_DOMAIN",
    "UNKNOWN",
}
REVIEW_CONFIDENCE = {"HIGH", "MEDIUM", "LOW"}
CASE_STATUSES = {
    "PENDING",
    "IN_REVIEW",
    "REVIEWED",
    "DISAGREEMENT",
    "ESCALATED",
    "ADJUDICATED",
    "INSUFFICIENT_EVIDENCE",
}
ASSIGNMENT_STATUSES = {
    "UNASSIGNED",
    "ASSIGNED",
    "IN_PROGRESS",
    "SUBMITTED",
    "ESCALATED",
    "CLOSED",
}
ADJUDICATION_CONCLUSIONS = {
    "GROUND_TRUTH_SUPPORTED",
    "GROUND_TRUTH_QUESTIONED",
    "MODEL_ERROR_CONFIRMED",
    "MODEL_BEHAVIOR_ACCEPTABLE",
    "AMBIGUOUS_VISUAL_EVIDENCE",
    "OUT_OF_DOMAIN",
    "INSUFFICIENT_EVIDENCE",
    "REQUIRES_DATASET_GOVERNANCE",
}
IMMUTABLE_MACHINE_FIELDS = (
    "sampleId",
    "benchmark",
    "assetReference",
    "predictionArtifactReference",
    "crop",
    "originalGroundTruthClass",
    "predictedClass",
    "rawGlobalPredictedClass",
    "confidence",
    "correct",
    "reviewPriority",
    "severity",
    "highConfidenceError",
    "lowConfidence",
    "rawCropMismatch",
    "errorCategories",
)
EMPTY_SHA256 = hashlib.sha256(b"").hexdigest()


def write_json(path: Path, value: Any) -> None:
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def canonical_sha256(value: Any) -> str:
    payload = json.dumps(
        value, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    ).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def parse_timestamp(value: Any) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError("A non-empty ISO-8601 timestamp is required")
    normalized = value.replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError as error:
        raise ValueError("Invalid ISO-8601 timestamp") from error
    if parsed.tzinfo is None:
        raise ValueError("Review timestamps must include a timezone")
    return value


def machine_evidence(case: dict[str, Any]) -> dict[str, Any]:
    return {field: case[field] for field in IMMUTABLE_MACHINE_FIELDS}


def validate_asset_reference(value: Any) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Asset reference must be a non-empty local relative path")
    normalized = value.replace("\\", "/")
    if (
        "://" in normalized
        or normalized.lower().startswith("data:")
        or normalized.startswith("/")
        or (len(normalized) > 1 and normalized[1] == ":")
        or ".." in normalized.split("/")
    ):
        raise ValueError("Asset reference must remain local and relative")
    return value


def is_real_assessment(assessment: dict[str, Any]) -> bool:
    return not assessment.get("synthetic", False) and not assessment.get(
        "testOnly", False
    )


def is_qualified_assessment(assessment: dict[str, Any]) -> bool:
    return (
        is_real_assessment(assessment)
        and assessment["reviewerRole"] in QUALIFIED_ROLES
        and assessment["qualificationStatus"] == "QUALIFIED_VERIFIED"
    )


def verify_frozen_state(ai_root: Path, prompt_008k: Path) -> dict[str, Any]:
    policy_path = prompt_008k / "acceptance-policy.json"
    freeze_path = prompt_008k / "freeze.json"
    if sha256_file(policy_path) != EXPECTED_008K_POLICY_SHA256:
        raise ValueError("PROMPT_008L_008K_POLICY_MISMATCH")
    if sha256_file(freeze_path) != EXPECTED_008K_FREEZE_SHA256:
        raise ValueError("PROMPT_008L_008K_FREEZE_MISMATCH")

    freeze = json.loads(freeze_path.read_text(encoding="utf-8"))
    if any(item["status"] != "MATCH" for item in freeze["frozenInputs"]):
        raise ValueError("PROMPT_008L_008K_FROZEN_INPUT_MISMATCH")
    if freeze["benchmarkInferenceRerun"] or freeze["modelTrainingPerformed"]:
        raise ValueError("PROMPT_008L_008K_EXECUTION_BOUNDARY_CHANGED")

    coverage = json.loads(
        (prompt_008k / "review-coverage.json").read_text(encoding="utf-8")
    )
    expected_coverage = {
        "totalReviewable": 780,
        "mandatoryReviewCases": 501,
        "reviewed": 0,
        "pending": 780,
        "qualifiedReviewed": 0,
        "engineeringReviewed": 0,
        "unresolved": 780,
    }
    if any(coverage.get(key) != value for key, value in expected_coverage.items()):
        raise ValueError("PROMPT_008L_008K_COVERAGE_CHANGED")

    decision = json.loads(
        (prompt_008k / "acceptance-decision.json").read_text(encoding="utf-8")
    )
    if decision["decision"] != "REVIEW_INCOMPLETE":
        raise ValueError("PROMPT_008L_008K_DECISION_CHANGED")

    model_paths = {
        "v1": ai_root / "models/disease-model-v1/model.pt",
        "v2": ai_root / "models/disease-model-v2-candidate/model.pt",
        "v3": ai_root / "models/disease-model-v3-candidate/model.pt",
        "v4": ai_root / "models/disease-model-v4-candidate/model.pt",
    }
    v1_metadata = json.loads(
        (ai_root / "models/disease-model-v1/metadata.json").read_text(
            encoding="utf-8"
        )
    )
    v4_metadata = json.loads(
        (ai_root / "models/disease-model-v4-candidate/metadata.json").read_text(
            encoding="utf-8"
        )
    )
    for name, path in model_paths.items():
        if sha256_file(path) != EXPECTED_HASHES[name]:
            raise ValueError(f"PROMPT_008L_{name.upper()}_MISMATCH")
    for name in ("v2", "v3"):
        metadata = json.loads(
            (
                ai_root / f"models/disease-model-{name}-candidate/metadata.json"
            ).read_text(encoding="utf-8")
        )
        if (
            metadata["modelName"] != "agrisense-disease-model"
            or metadata["modelVersion"] != f"{name}-candidate"
            or metadata["productionApproved"] is not False
        ):
            raise ValueError(f"PROMPT_008L_{name.upper()}_IDENTITY_CHANGED")
    if v1_metadata["productionApproved"] is not True:
        raise ValueError("PROMPT_008L_PRODUCTION_V1_CHANGED")
    if (
        v4_metadata["modelName"] != "agrisense-disease-model"
        or v4_metadata["modelVersion"] != "v4-candidate"
        or v4_metadata["architecture"] != "resnet18"
        or v4_metadata["productionApproved"] is not False
    ):
        raise ValueError("PROMPT_008L_V4_IDENTITY_CHANGED")

    return {
        "prompt008kPolicySha256": EXPECTED_008K_POLICY_SHA256,
        "prompt008kFreezeSha256": EXPECTED_008K_FREEZE_SHA256,
        "prompt008kDecision": decision["decision"],
        "v1Sha256": EXPECTED_HASHES["v1"],
        "v2Sha256": EXPECTED_HASHES["v2"],
        "v3Sha256": EXPECTED_HASHES["v3"],
        "v4Sha256": EXPECTED_HASHES["v4"],
        "productionModel": "v1",
        "v4ProductionApproved": False,
    }


def reviewer_policy() -> dict[str, Any]:
    return {
        "schemaVersion": 1,
        "qualifiedRoles": sorted(QUALIFIED_ROLES),
        "nonQualifyingRoles": ["DATASET_CURATOR", "ENGINEERING_REVIEWER"],
        "qualificationStatuses": sorted(QUALIFICATION_STATUSES),
        "qualificationRule": (
            "A production-qualified assessment requires an allowed qualified role, "
            "QUALIFIED_VERIFIED status, reviewer ID, authority, attestation, and timestamp."
        ),
        "unverifiedRule": (
            "QUALIFICATION_UNVERIFIED evidence is preserved but never satisfies a "
            "qualified-review gate."
        ),
        "minimumPersonalData": [
            "reviewerId",
            "reviewerRole",
            "qualificationStatus",
            "organizationAuthority",
        ],
        "codexMayQualify": False,
    }


def review_schema() -> dict[str, Any]:
    return {
        "schemaVersion": 1,
        "appendOnly": True,
        "immutableMachineFields": list(IMMUTABLE_MACHINE_FIELDS),
        "assessmentRequiredFields": [
            "assessmentId",
            "caseId",
            "reviewerId",
            "reviewerRole",
            "qualificationStatus",
            "timestamp",
            "reviewSource",
            "importBatch",
            "visualQuality",
            "groundTruthAssessment",
            "reviewerDiagnosis",
            "modelAssessment",
            "domainAssessment",
            "confidenceInReview",
            "notes",
            "attestation",
            "synthetic",
            "testOnly",
            "caseEvidenceHash",
        ],
        "enums": {
            "reviewerRole": sorted(REVIEWER_ROLES),
            "qualificationStatus": sorted(QUALIFICATION_STATUSES),
            "visualQuality": sorted(VISUAL_QUALITY),
            "groundTruthAssessment": sorted(GROUND_TRUTH_ASSESSMENTS),
            "reviewerDiagnosis": sorted(DIAGNOSES),
            "modelAssessment": sorted(MODEL_ASSESSMENTS),
            "domainAssessment": sorted(DOMAIN_ASSESSMENTS),
            "confidenceInReview": sorted(REVIEW_CONFIDENCE),
            "caseStatus": sorted(CASE_STATUSES),
        },
        "originalGroundTruthImmutable": True,
        "reviewCannotRelabelBenchmark": True,
    }


def validate_assessment(
    submitted: dict[str, Any],
    case_lookup: dict[str, dict[str, Any]],
    existing: Iterable[dict[str, Any]] = (),
) -> dict[str, Any]:
    required = review_schema()["assessmentRequiredFields"]
    missing = [field for field in required if field not in submitted]
    if missing:
        raise ValueError(f"Missing review fields: {', '.join(missing)}")
    if any(field in submitted for field in IMMUTABLE_MACHINE_FIELDS):
        raise ValueError("Review imports cannot supply immutable machine fields")
    case_id = submitted["caseId"]
    if case_id not in case_lookup:
        raise ValueError("Unknown review case ID")
    if submitted["reviewerRole"] not in REVIEWER_ROLES:
        raise ValueError("Unsupported reviewer role")
    if submitted["qualificationStatus"] not in QUALIFICATION_STATUSES:
        raise ValueError("Unsupported qualification status")
    if submitted["qualificationStatus"] == "QUALIFIED_VERIFIED":
        if submitted["reviewerRole"] not in QUALIFIED_ROLES:
            raise ValueError("This reviewer role cannot be production-qualified")
        if not str(submitted.get("organizationAuthority", "")).strip():
            raise ValueError("Verified qualification requires an authority")
    if not str(submitted["reviewerId"]).strip():
        raise ValueError("Reviewer ID is required")
    if not str(submitted["assessmentId"]).strip():
        raise ValueError("Assessment ID is required")
    if not str(submitted["reviewSource"]).strip():
        raise ValueError("Review source is required")
    if not str(submitted["importBatch"]).strip():
        raise ValueError("Import batch is required")
    if not isinstance(submitted["notes"], str):
        raise ValueError("Review notes must be a string")
    parse_timestamp(submitted["timestamp"])
    for field, allowed in (
        ("visualQuality", VISUAL_QUALITY),
        ("groundTruthAssessment", GROUND_TRUTH_ASSESSMENTS),
        ("reviewerDiagnosis", DIAGNOSES),
        ("modelAssessment", MODEL_ASSESSMENTS),
        ("domainAssessment", DOMAIN_ASSESSMENTS),
        ("confidenceInReview", REVIEW_CONFIDENCE),
    ):
        if submitted[field] not in allowed:
            raise ValueError(f"Unsupported {field}")
    diagnosis = submitted["reviewerDiagnosis"]
    crop = case_lookup[case_id]["crop"]
    if diagnosis.startswith("TOMATO_") and crop != "TOMATO":
        raise ValueError("Reviewer diagnosis is incompatible with case crop")
    if diagnosis.startswith("POTATO_") and crop != "POTATO":
        raise ValueError("Reviewer diagnosis is incompatible with case crop")
    if submitted["attestation"] is not True:
        raise ValueError("Reviewer attestation is required")
    if not isinstance(submitted["synthetic"], bool) or not isinstance(
        submitted["testOnly"], bool
    ):
        raise ValueError("synthetic and testOnly must be booleans")
    if submitted["synthetic"] != submitted["testOnly"]:
        raise ValueError("Synthetic evidence must also be marked testOnly")
    if submitted["caseEvidenceHash"] != canonical_sha256(
        machine_evidence(case_lookup[case_id])
    ):
        raise ValueError("Immutable machine-evidence hash mismatch")

    history = list(existing)
    if any(item["assessmentId"] == submitted["assessmentId"] for item in history):
        raise ValueError("Duplicate assessment ID")
    prior_by_reviewer = [
        item
        for item in history
        if item["caseId"] == case_id
        and item["reviewerId"] == submitted["reviewerId"]
    ]
    if prior_by_reviewer:
        supersedes = submitted.get("supersedesAssessmentId")
        if supersedes not in {item["assessmentId"] for item in prior_by_reviewer}:
            raise ValueError("Reviewer correction must supersede a prior assessment")
        if not str(submitted.get("revisionReason", "")).strip():
            raise ValueError("Reviewer correction requires a revision reason")
    elif submitted.get("supersedesAssessmentId") is not None:
        raise ValueError("Superseded assessment does not belong to this reviewer/case")
    return dict(submitted)


def read_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    return [
        json.loads(line)
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]


def effective_assessments(
    assessments: Iterable[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Return the latest append-only revisions without deleting history."""

    items = list(assessments)
    superseded = {
        item["supersedesAssessmentId"]
        for item in items
        if item.get("supersedesAssessmentId")
    }
    return [item for item in items if item["assessmentId"] not in superseded]


def append_review_batch(
    history_path: Path,
    submitted: list[dict[str, Any]],
    case_lookup: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    history = read_jsonl(history_path)
    accepted: list[dict[str, Any]] = []
    for item in submitted:
        normalized = validate_assessment(item, case_lookup, [*history, *accepted])
        accepted.append(normalized)
    history_path.parent.mkdir(parents=True, exist_ok=True)
    with history_path.open("a", encoding="utf-8", newline="\n") as stream:
        for item in accepted:
            stream.write(json.dumps(item, sort_keys=True) + "\n")
    return accepted


def validate_assignment(
    submitted: dict[str, Any],
    case_lookup: dict[str, dict[str, Any]],
    existing: Iterable[dict[str, Any]] = (),
) -> dict[str, Any]:
    required = {
        "assignmentId",
        "caseId",
        "assignedReviewerId",
        "assignedReviewerRole",
        "qualificationVerificationStatus",
        "assignmentTimestamp",
        "assignmentStatus",
        "assignmentNotes",
    }
    missing = sorted(required.difference(submitted))
    if missing:
        raise ValueError(f"Missing assignment fields: {', '.join(missing)}")
    if submitted["caseId"] not in case_lookup:
        raise ValueError("Unknown assignment case ID")
    if not str(submitted["assignmentId"]).strip():
        raise ValueError("Assignment ID is required")
    if not str(submitted["assignedReviewerId"]).strip():
        raise ValueError("Assigned reviewer ID is required")
    if submitted["assignedReviewerRole"] not in REVIEWER_ROLES:
        raise ValueError("Unsupported assigned reviewer role")
    if (
        submitted["qualificationVerificationStatus"]
        not in QUALIFICATION_STATUSES
    ):
        raise ValueError("Unsupported assignment qualification status")
    if (
        submitted["qualificationVerificationStatus"] == "QUALIFIED_VERIFIED"
        and submitted["assignedReviewerRole"] not in QUALIFIED_ROLES
    ):
        raise ValueError("This assigned role cannot satisfy qualified review")
    if submitted["assignmentStatus"] not in ASSIGNMENT_STATUSES:
        raise ValueError("Unsupported assignment status")
    if not isinstance(submitted["assignmentNotes"], str):
        raise ValueError("Assignment notes must be a string")
    parse_timestamp(submitted["assignmentTimestamp"])
    if submitted.get("reviewDueDate") is not None:
        parse_timestamp(submitted["reviewDueDate"])
    history = list(existing)
    if any(item["assignmentId"] == submitted["assignmentId"] for item in history):
        raise ValueError("Duplicate assignment ID")
    supersedes = submitted.get("supersedesAssignmentId")
    if supersedes is not None:
        prior = next(
            (
                item
                for item in history
                if item["assignmentId"] == supersedes
                and item["caseId"] == submitted["caseId"]
                and item["assignedReviewerId"] == submitted["assignedReviewerId"]
            ),
            None,
        )
        if prior is None:
            raise ValueError(
                "Superseded assignment must belong to the same case and reviewer"
            )
    return dict(submitted)


def append_assignment_batch(
    history_path: Path,
    submitted: list[dict[str, Any]],
    case_lookup: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    history = read_jsonl(history_path)
    accepted: list[dict[str, Any]] = []
    for item in submitted:
        accepted.append(
            validate_assignment(item, case_lookup, [*history, *accepted])
        )
    history_path.parent.mkdir(parents=True, exist_ok=True)
    with history_path.open("a", encoding="utf-8", newline="\n") as stream:
        for item in accepted:
            stream.write(json.dumps(item, sort_keys=True) + "\n")
    return accepted


def effective_assignments(
    assignments: Iterable[dict[str, Any]],
) -> list[dict[str, Any]]:
    items = list(assignments)
    superseded = {
        item["supersedesAssignmentId"]
        for item in items
        if item.get("supersedesAssignmentId")
    }
    return [item for item in items if item["assignmentId"] not in superseded]


def opaque_asset_handle(case: dict[str, Any]) -> str:
    return "asset-" + canonical_sha256(
        {"caseId": case["sampleId"], "benchmark": case["benchmark"]}
    )[:24]


def list_review_cases(
    cases: list[dict[str, Any]],
    assessments: list[dict[str, Any]],
    adjudications: list[dict[str, Any]],
    *,
    priorities: set[str] | None = None,
    mandatory_only: bool = False,
    tomato_healthy_only: bool = False,
    potato_regression_only: bool = False,
    cross_crop_only: bool = False,
    second_review_only: bool = False,
    disagreement_only: bool = False,
) -> list[dict[str, Any]]:
    mandatory = mandatory_case_ids(cases)
    rows: list[dict[str, Any]] = []
    for case in cases:
        items = [
            item for item in assessments if item["caseId"] == case["sampleId"]
        ]
        case_adjudications = [
            item for item in adjudications if item["caseId"] == case["sampleId"]
        ]
        status = case_status(case, items, case_adjudications)
        is_tomato_healthy = (
            case["crop"] == "TOMATO"
            and case["originalGroundTruthClass"] == "Tomato___healthy"
            and not case["correct"]
        )
        is_potato_regression = (
            "POTATO_V2_TO_V4_REGRESSION_CASE" in case["errorCategories"]
        )
        requires_second = requires_second_review(case, items)
        if priorities and case["reviewPriority"] not in priorities:
            continue
        if mandatory_only and case["sampleId"] not in mandatory:
            continue
        if tomato_healthy_only and not is_tomato_healthy:
            continue
        if potato_regression_only and not is_potato_regression:
            continue
        if cross_crop_only and not case["rawCropMismatch"]:
            continue
        if second_review_only and not requires_second:
            continue
        if disagreement_only and status not in {"DISAGREEMENT", "ESCALATED"}:
            continue
        rows.append(
            {
                "caseId": case["sampleId"],
                "crop": case["crop"],
                "priority": case["reviewPriority"],
                "severity": case["severity"],
                "status": status,
                "mandatory": case["sampleId"] in mandatory,
                "tomatoHealthyError": is_tomato_healthy,
                "potatoRegression": is_potato_regression,
                "crossCrop": bool(case["rawCropMismatch"]),
                "requiresSecondReview": requires_second,
                "qualifiedReviewerCount": len(
                    {
                        item["reviewerId"]
                        for item in effective_assessments(items)
                        if is_qualified_assessment(item)
                    }
                ),
            }
        )
    return sorted(rows, key=lambda item: (item["priority"], item["caseId"]))


def blinded_assignment_manifest(
    assignments: list[dict[str, Any]],
    case_lookup: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    rows = []
    for assignment in effective_assignments(assignments):
        case = case_lookup[assignment["caseId"]]
        rows.append(
            {
                "assignmentId": assignment["assignmentId"],
                "caseId": assignment["caseId"],
                "opaqueAssetHandle": opaque_asset_handle(case),
                "crop": case["crop"],
                "assignedReviewerId": assignment["assignedReviewerId"],
                "assignedReviewerRole": assignment["assignedReviewerRole"],
                "qualificationVerificationStatus": assignment[
                    "qualificationVerificationStatus"
                ],
                "assignmentTimestamp": assignment["assignmentTimestamp"],
                "assignmentStatus": assignment["assignmentStatus"],
                "reviewDueDate": assignment.get("reviewDueDate"),
                "assignmentNotes": assignment["assignmentNotes"],
                "phase1": {
                    "groundTruthHidden": True,
                    "modelPredictionHidden": True,
                    "confidenceHidden": True,
                    "errorCategoryHidden": True,
                    "sourceFilenameHidden": True,
                },
            }
        )
    return {
        "schemaVersion": 1,
        "localOnly": True,
        "publicUrlsAllowed": False,
        "assignmentsCountAsReviews": False,
        "assignments": sorted(rows, key=lambda item: item["assignmentId"]),
    }


def material_disagreement(assessments: list[dict[str, Any]]) -> bool:
    real = [
        item
        for item in effective_assessments(assessments)
        if is_real_assessment(item)
    ]
    ground_truth = {item["groundTruthAssessment"] for item in real}
    if "CONFIRM_ORIGINAL" in ground_truth and ground_truth.intersection(
        {"QUESTION_ORIGINAL", "INCORRECT_ORIGINAL"}
    ):
        return True
    diagnoses = {
        item["reviewerDiagnosis"]
        for item in real
        if item["reviewerDiagnosis"] not in {"AMBIGUOUS", "UNABLE_TO_DETERMINE"}
    }
    if len(diagnoses) > 1:
        return True
    model = {item["modelAssessment"] for item in real}
    return "MODEL_CORRECT" in model and "MODEL_INCORRECT" in model


def machine_risk_requires_second(case: dict[str, Any]) -> bool:
    truth_healthy = "healthy" in case["originalGroundTruthClass"].lower()
    predicted_healthy = "healthy" in case["predictedClass"].lower()
    return bool(case["highConfidenceError"] and truth_healthy != predicted_healthy)


def requires_second_review(
    case: dict[str, Any], assessments: list[dict[str, Any]]
) -> bool:
    real = [
        item
        for item in effective_assessments(assessments)
        if is_real_assessment(item)
    ]
    return bool(
        machine_risk_requires_second(case)
        or material_disagreement(real)
        or any(
            item["groundTruthAssessment"]
            in {"QUESTION_ORIGINAL", "INCORRECT_ORIGINAL", "UNABLE_TO_DETERMINE"}
            or item["reviewerDiagnosis"] in {"AMBIGUOUS", "UNABLE_TO_DETERMINE"}
            for item in real
        )
    )


def validate_adjudication(
    submitted: dict[str, Any],
    case_lookup: dict[str, dict[str, Any]],
    assessments: list[dict[str, Any]],
    existing: Iterable[dict[str, Any]] = (),
) -> dict[str, Any]:
    required = {
        "adjudicationId",
        "caseId",
        "adjudicatorId",
        "adjudicatorRole",
        "qualificationStatus",
        "organizationAuthority",
        "timestamp",
        "reviewedAssessmentIds",
        "adjudicatedConclusion",
        "evidenceQuality",
        "notes",
        "attestation",
    }
    missing = sorted(required.difference(submitted))
    if missing:
        raise ValueError(f"Missing adjudication fields: {', '.join(missing)}")
    if submitted["caseId"] not in case_lookup:
        raise ValueError("Unknown adjudication case ID")
    if not str(submitted["adjudicatorId"]).strip():
        raise ValueError("Adjudicator ID is required")
    if submitted["adjudicatorRole"] not in QUALIFIED_ROLES:
        raise ValueError("Adjudication requires a qualified domain role")
    if submitted["qualificationStatus"] != "QUALIFIED_VERIFIED":
        raise ValueError("Adjudicator qualification must be verified")
    if not str(submitted["organizationAuthority"]).strip():
        raise ValueError("Adjudicator authority is required")
    if submitted["adjudicatedConclusion"] not in ADJUDICATION_CONCLUSIONS:
        raise ValueError("Unsupported adjudication conclusion")
    if submitted["evidenceQuality"] not in {
        "ADEQUATE",
        "LIMITED",
        "INSUFFICIENT",
    }:
        raise ValueError("Unsupported adjudication evidence quality")
    if submitted["attestation"] is not True:
        raise ValueError("Adjudicator attestation is required")
    if not isinstance(submitted["notes"], str):
        raise ValueError("Adjudication notes must be a string")
    parse_timestamp(submitted["timestamp"])
    assessment_ids = {
        item["assessmentId"]
        for item in assessments
        if item["caseId"] == submitted["caseId"] and is_real_assessment(item)
    }
    reviewed = submitted["reviewedAssessmentIds"]
    if len(set(reviewed)) < 2 or not set(reviewed).issubset(assessment_ids):
        raise ValueError("Adjudication must reference two existing real assessments")
    if any(
        item["adjudicationId"] == submitted["adjudicationId"] for item in existing
    ):
        raise ValueError("Duplicate adjudication ID")
    return dict(submitted)


def append_adjudication_batch(
    history_path: Path,
    submitted: list[dict[str, Any]],
    case_lookup: dict[str, dict[str, Any]],
    assessments: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    history = read_jsonl(history_path)
    accepted: list[dict[str, Any]] = []
    for item in submitted:
        accepted.append(
            validate_adjudication(
                item, case_lookup, assessments, [*history, *accepted]
            )
        )
    history_path.parent.mkdir(parents=True, exist_ok=True)
    with history_path.open("a", encoding="utf-8", newline="\n") as stream:
        for item in accepted:
            stream.write(json.dumps(item, sort_keys=True) + "\n")
    return accepted


def case_status(
    case: dict[str, Any],
    assessments: list[dict[str, Any]],
    adjudications: list[dict[str, Any]],
) -> str:
    real = [
        item
        for item in effective_assessments(assessments)
        if is_real_assessment(item)
    ]
    if not real:
        return "PENDING"
    if any(item["caseId"] == case["sampleId"] for item in adjudications):
        return "ADJUDICATED"
    if material_disagreement(real):
        return "DISAGREEMENT"
    qualified = [item for item in real if is_qualified_assessment(item)]
    if not qualified:
        return "IN_REVIEW"
    if any(
        item["visualQuality"] == "UNUSABLE"
        or item["groundTruthAssessment"] == "UNABLE_TO_DETERMINE"
        or item["reviewerDiagnosis"] == "UNABLE_TO_DETERMINE"
        for item in qualified
    ):
        return "INSUFFICIENT_EVIDENCE"
    if requires_second_review(case, real) and len(
        {item["reviewerId"] for item in qualified}
    ) < 2:
        return "IN_REVIEW"
    return "REVIEWED"


def mandatory_case_ids(cases: list[dict[str, Any]]) -> set[str]:
    return {
        case["sampleId"]
        for case in cases
        if case["reviewPriority"] == "P0"
        or case["highConfidenceError"]
        or (
            case["crop"] == "TOMATO"
            and case["originalGroundTruthClass"] == "Tomato___healthy"
            and not case["correct"]
        )
    }


def select_audit_sample(cases: list[dict[str, Any]]) -> list[dict[str, Any]]:
    selected: list[dict[str, Any]] = []
    classes = sorted({case["originalGroundTruthClass"] for case in cases})
    for class_name in classes:
        class_cases = sorted(
            (
                case
                for case in cases
                if case["originalGroundTruthClass"] == class_name
            ),
            key=lambda item: (
                item["reviewPriority"] != "P3",
                item["sampleId"],
            ),
        )
        candidates = sorted(
            (
                case
                for case in class_cases
                if case["correct"]
            ),
            key=lambda item: (
                item["reviewPriority"] != "P3",
                item["sampleId"],
            ),
        )
        high = [case for case in candidates if case["confidence"] >= 0.95]
        lower = [case for case in candidates if case["confidence"] < 0.95]
        for stratum, pool in (
            ("HIGH_CONFIDENCE_CORRECT", high),
            ("LOWER_CONFIDENCE_CORRECT", lower),
        ):
            if pool:
                case = pool[0]
                selected.append(
                    {
                        "sampleId": case["sampleId"],
                        "crop": case["crop"],
                        "benchmark": case["benchmark"],
                        "class": class_name,
                        "stratum": stratum,
                        "correct": True,
                        "assetReference": case["assetReference"],
                        "frozenBeforeReview": True,
                    }
                )
        if not candidates and class_cases:
            case = class_cases[0]
            selected.append(
                {
                    "sampleId": case["sampleId"],
                    "crop": case["crop"],
                    "benchmark": case["benchmark"],
                    "class": class_name,
                    "stratum": "NO_CORRECT_CASE_AVAILABLE",
                    "correct": False,
                    "assetReference": case["assetReference"],
                    "frozenBeforeReview": True,
                }
            )
    return selected


def progress_metrics(
    cases: list[dict[str, Any]],
    assessments: list[dict[str, Any]],
    adjudications: list[dict[str, Any]],
    audit_ids: set[str],
) -> dict[str, Any]:
    by_case = {
        case["sampleId"]: effective_assessments(
            [
                item
                for item in assessments
                if item["caseId"] == case["sampleId"]
            ]
        )
        for case in cases
    }
    states = {
        case["sampleId"]: case_status(
            case,
            by_case[case["sampleId"]],
            [item for item in adjudications if item["caseId"] == case["sampleId"]],
        )
        for case in cases
    }
    mandatory = mandatory_case_ids(cases)
    effective = effective_assessments(assessments)
    real = [item for item in effective if is_real_assessment(item)]
    synthetic = [item for item in effective if not is_real_assessment(item)]

    def complete(case: dict[str, Any]) -> bool:
        items = by_case[case["sampleId"]]
        qualified = [item for item in items if is_qualified_assessment(item)]
        if not qualified:
            return False
        if requires_second_review(case, items) and len(
            {item["reviewerId"] for item in qualified}
        ) < 2:
            return False
        if material_disagreement(items) and states[case["sampleId"]] != "ADJUDICATED":
            return False
        return states[case["sampleId"]] in {
            "REVIEWED",
            "ADJUDICATED",
            "INSUFFICIENT_EVIDENCE",
        }

    def percentage(ids: set[str]) -> float:
        if not ids:
            return 100.0
        complete_count = sum(
            complete(case) for case in cases if case["sampleId"] in ids
        )
        return round(100 * complete_count / len(ids), 6)

    tomato_healthy = {
        case["sampleId"]
        for case in cases
        if case["crop"] == "TOMATO"
        and case["originalGroundTruthClass"] == "Tomato___healthy"
        and not case["correct"]
    }
    potato_regression = {
        case["sampleId"]
        for case in cases
        if "POTATO_V2_TO_V4_REGRESSION_CASE" in case["errorCategories"]
    }
    p0 = {case["sampleId"] for case in cases if case["reviewPriority"] == "P0"}
    p1 = {case["sampleId"] for case in cases if case["reviewPriority"] == "P1"}
    counts = Counter(states.values())
    qualified_by_case = {
        case_id: {
            item["reviewerId"]
            for item in items
            if is_qualified_assessment(item)
        }
        for case_id, items in by_case.items()
    }
    return {
        "schemaVersion": 1,
        "totalCases": len(cases),
        "mandatoryCases": len(mandatory),
        "auditCases": len(audit_ids),
        "statuses": {
            status: counts.get(status, 0) for status in sorted(CASE_STATUSES)
        },
        "qualifiedFirstPassCount": sum(bool(ids) for ids in qualified_by_case.values()),
        "qualifiedSecondReviewCount": sum(
            len(ids) >= 2 for ids in qualified_by_case.values()
        ),
        "qualifiedAdjudicatedCount": len(
            {
                item["caseId"]
                for item in adjudications
                if item["qualificationStatus"] == "QUALIFIED_VERIFIED"
            }
        ),
        "mandatoryCompletionPercent": percentage(mandatory),
        "p0CompletionPercent": percentage(p0),
        "p1CompletionPercent": percentage(p1),
        "tomatoHealthyMandatoryCompletionPercent": percentage(tomato_healthy),
        "potatoRegressionCompletionPercent": percentage(potato_regression),
        "auditCompletionPercent": percentage(audit_ids),
        "realHumanAssessments": len(real),
        "syntheticTestAssessments": len(synthetic),
        "syntheticCountsTowardCoverage": False,
    }


def completion_policy() -> dict[str, Any]:
    return {
        "schemaVersion": 1,
        "frozenBeforeHumanReview": True,
        "allRequirementsMustPass": True,
        "requirements": {
            "MANDATORY_FIRST_PASS": (
                "All 501 frozen mandatory cases have a verified qualified "
                "first-pass review."
            ),
            "SECOND_REVIEW": (
                "Every machine-risk or reviewer-triggered second-review case has "
                "two independent verified qualified reviewers."
            ),
            "DISAGREEMENT": (
                "Every material disagreement is qualified-adjudicated or remains "
                "explicitly unresolved and blocks completion."
            ),
            "POTATO_REGRESSION": (
                "All 32 frozen v2-correct/v4-wrong cases are qualified-reviewed."
            ),
            "TOMATO_HEALTHY": (
                "All 118 misclassified Tomato Healthy cases are qualified-reviewed."
            ),
            "AUDIT_SAMPLE": (
                "The frozen deterministic stratified audit sample is qualified-reviewed."
            ),
            "SYNTHETIC_ISOLATION": (
                "No synthetic/test fixture contributes to real coverage."
            ),
            "QUALIFICATION": (
                "Every counting assessment has verified qualification and an "
                "allowed qualified role."
            ),
            "EVIDENCE_INTEGRITY": (
                "Frozen workflow hashes and append-only evidence snapshot integrity pass."
            ),
        },
        "productionPromotionAuthorized": False,
    }


def import_schema() -> dict[str, Any]:
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "title": "Prompt 008L append-only review import",
        "type": "object",
        "required": ["assessments"],
        "properties": {
            "assessments": {
                "type": "array",
                "items": {
                    "type": "object",
                    "required": review_schema()["assessmentRequiredFields"],
                    "additionalProperties": True,
                },
            }
        },
        "immutableMachineFieldsRejected": list(IMMUTABLE_MACHINE_FIELDS),
        "duplicatePolicy": (
            "Reject duplicate assessmentId; corrections append with "
            "supersedesAssessmentId and revisionReason."
        ),
    }


def prepare(ai_root: Path, prompt_008k: Path, output: Path) -> dict[str, Any]:
    frozen = verify_frozen_state(ai_root, prompt_008k)
    manifest = json.loads(
        (prompt_008k / "review-manifest.json").read_text(encoding="utf-8")
    )
    cases = manifest["cases"]
    if len(cases) != 780:
        raise ValueError("PROMPT_008L_CASE_COUNT_CHANGED")
    for case in cases:
        validate_asset_reference(case["assetReference"])
    output.mkdir(parents=True, exist_ok=True)

    mandatory = mandatory_case_ids(cases)
    if len(mandatory) != 501:
        raise ValueError("PROMPT_008L_MANDATORY_SET_CHANGED")
    audit = select_audit_sample(cases)
    audit_ids = {item["sampleId"] for item in audit}
    requested_audit_classes = [
        "Tomato___healthy",
        "Tomato___Early_blight",
        "Tomato___Late_blight",
        "Potato___healthy",
        "Potato___Early_blight",
        "Potato___Late_blight",
    ]
    available_audit_classes = sorted(
        {case["originalGroundTruthClass"] for case in cases}
    )

    package_cases = []
    for case in cases:
        package_cases.append(
            {
                "caseId": case["sampleId"],
                "phase1Blinded": {
                    "assetReference": case["assetReference"],
                    "crop": case["crop"],
                    "benchmark": case["benchmark"],
                    "modelPredictionHidden": True,
                    "modelConfidenceHidden": True,
                    "groundTruthHidden": True,
                },
                "phase2ModelComparison": {
                    "originalGroundTruthClass": case["originalGroundTruthClass"],
                    "predictedClass": case["predictedClass"],
                    "confidence": case["confidence"],
                    "priority": case["reviewPriority"],
                    "severity": case["severity"],
                    "errorCategories": case["errorCategories"],
                },
                "caseEvidenceHash": canonical_sha256(machine_evidence(case)),
                "mandatory": case["sampleId"] in mandatory,
                "auditSample": case["sampleId"] in audit_ids,
                "machineRiskSecondReviewRequired": machine_risk_requires_second(case),
                "status": "PENDING",
            }
        )

    tomato_healthy = [
        {
            "caseId": case["sampleId"],
            "assetReference": case["assetReference"],
            "originalGroundTruthClass": case["originalGroundTruthClass"],
            "v4Prediction": case["predictedClass"],
            "confidence": case["confidence"],
            "humanOutcome": "PENDING_HUMAN_REVIEW",
            "allowedHumanOutcomes": [
                "MODEL_FALSE_POSITIVE_CONFIRMED",
                "GROUND_TRUTH_QUESTIONED",
                "AMBIGUOUS",
                "OUT_OF_DOMAIN",
                "IMAGE_QUALITY_PROBLEM",
                "OTHER",
            ],
        }
        for case in cases
        if case["crop"] == "TOMATO"
        and case["originalGroundTruthClass"] == "Tomato___healthy"
        and not case["correct"]
    ]
    potato_regression = [
        {
            "caseId": case["sampleId"],
            "assetReference": case["assetReference"],
            "originalGroundTruthClass": case["originalGroundTruthClass"],
            "frozenV4Prediction": case["predictedClass"],
            "frozenV4Confidence": case["confidence"],
            "frozenV2EvidenceReference": (
                "prompt-008k frozen per-sample comparison"
            ),
            "humanReviewStatus": "PENDING",
            "adjudicationStatus": "PENDING",
        }
        for case in cases
        if "POTATO_V2_TO_V4_REGRESSION_CASE" in case["errorCategories"]
    ]
    cross_crop = [
        {
            "caseId": case["sampleId"],
            "crop": case["crop"],
            "assetReference": case["assetReference"],
            "rawGlobalPredictedClass": case["rawGlobalPredictedClass"],
            "cropMaskedPrediction": case["predictedClass"],
            "morphology": "UNKNOWN",
            "diseasePatternSimilarity": "UNKNOWN",
            "imageQuality": "UNKNOWN",
            "framingBackground": "UNKNOWN",
            "domainShift": "UNKNOWN",
        }
        for case in cases
        if case["rawCropMismatch"]
    ]
    progress = progress_metrics(cases, [], [], audit_ids)
    policy = completion_policy()

    artifacts: dict[str, Any] = {
        "reviewer-policy.json": reviewer_policy(),
        "review-schema.json": review_schema(),
        "review-package-manifest.json": {
            "schemaVersion": 1,
            "localOnly": True,
            "externalUploadAllowed": False,
            "publicUrlsAllowed": False,
            "blindedFirstPass": True,
            "phaseOrder": [
                "PHASE_1_INDEPENDENT_DIAGNOSIS",
                "PHASE_2_MODEL_COMPARISON",
            ],
            "machineEvidenceImmutable": True,
            "cases": package_cases,
        },
        "audit-sample.json": {
            "schemaVersion": 1,
            "selectionRule": (
                "Prefer P3, then choose the lexicographically first correct case "
                "per class in each available >=0.95 and <0.95 confidence stratum; "
                "if a class has no correct frozen case, include one explicit "
                "NO_CORRECT_CASE_AVAILABLE fallback."
            ),
            "frozenBeforeHumanReview": True,
            "requestedClasses": requested_audit_classes,
            "availableBenchmarkClasses": available_audit_classes,
            "unavailableBenchmarkClasses": sorted(
                set(requested_audit_classes).difference(available_audit_classes)
            ),
            "cases": audit,
        },
        "review-import-schema.json": import_schema(),
        "adjudication-schema.json": {
            "schemaVersion": 1,
            "appendOnly": True,
            "qualifiedRoles": sorted(QUALIFIED_ROLES),
            "conclusions": sorted(ADJUDICATION_CONCLUSIONS),
            "originalGroundTruthImmutable": True,
            "productionApprovalImplied": False,
        },
        "completion-policy.json": policy,
        "tomato-healthy-review.json": {
            "schemaVersion": 1,
            "knownTotalHealthy": 132,
            "knownCorrect": 14,
            "knownMisclassified": len(tomato_healthy),
            "knownRecall": 0.106061,
            "allMisclassifiedMandatory": True,
            "cases": tomato_healthy,
        },
        "potato-regression-review.json": {
            "schemaVersion": 1,
            "v2MacroF1": 0.840378,
            "v4MacroF1": 0.755985,
            "allCasesRequireQualifiedReview": True,
            "cases": potato_regression,
        },
        "cross-crop-review.json": {
            "schemaVersion": 1,
            "humanFieldsDefaultUnknown": True,
            "tomatoToPotatoCount": sum(
                case["crop"] == "TOMATO" for case in cross_crop
            ),
            "potatoToTomatoCount": sum(
                case["crop"] == "POTATO" for case in cross_crop
            ),
            "cases": cross_crop,
        },
        "review-progress.json": progress,
        "completion-status.json": {
            "schemaVersion": 1,
            "status": "BLOCKED",
            "reason": "No legitimate qualified human review evidence exists.",
            "mandatoryReviewed": 0,
            "mandatoryRequired": 501,
            "auditSampleReviewed": 0,
            "auditSampleRequired": len(audit),
            "productionPromotionAuthorized": False,
            "nextMilestoneWhenComplete": (
                "Prompt 008M - Production Acceptance Reassessment & "
                "Controlled Promotion Gate"
            ),
        },
        "human-evidence-snapshot.json": {
            "schemaVersion": 1,
            "evidenceVersion": 0,
            "reviewEntryCount": 0,
            "adjudicationEntryCount": 0,
            "lastTimestamp": None,
            "reviewHistorySha256": EMPTY_SHA256,
            "adjudicationHistorySha256": EMPTY_SHA256,
            "realHumanEvidencePresent": False,
            "historyFilesCreated": False,
            "note": (
                "No empty history files were created; future imports create "
                "append-only JSONL histories."
            ),
        },
    }
    for name, value in artifacts.items():
        write_json(output / name, value)

    policy_hash = sha256_file(output / "completion-policy.json")
    workflow_hashes = {name: sha256_file(output / name) for name in artifacts}
    freeze = {
        "schemaVersion": 1,
        "milestone": "Prompt 008L",
        "modelTrainingPerformed": False,
        "fineTuningPerformed": False,
        "benchmarkInferenceRerun": False,
        "modelWeightsModified": False,
        "benchmarkLabelsModified": False,
        "frozenPrompt008K": frozen,
        "frozenWorkflowArtifacts": workflow_hashes,
        "versionedHumanEvidence": {
            "evidenceVersion": 0,
            "reviewEntryCount": 0,
            "adjudicationEntryCount": 0,
            "lastTimestamp": None,
            "reviewHistorySha256": EMPTY_SHA256,
            "adjudicationHistorySha256": EMPTY_SHA256,
        },
    }
    write_json(output / "freeze.json", freeze)
    return {
        "totalCases": len(cases),
        "mandatoryCases": len(mandatory),
        "auditCases": len(audit),
        "tomatoHealthyCases": len(tomato_healthy),
        "potatoRegressionCases": len(potato_regression),
        "crossCropCases": len(cross_crop),
        "realHumanReviews": 0,
        "completionStatus": "BLOCKED",
        "completionPolicySha256": policy_hash,
        "freezeSha256": sha256_file(output / "freeze.json"),
    }


def case_lookup_from_manifest(path: Path) -> dict[str, dict[str, Any]]:
    manifest = json.loads(path.read_text(encoding="utf-8"))
    return {case["sampleId"]: case for case in manifest["cases"]}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)

    prepare_parser = subparsers.add_parser("prepare")
    prepare_parser.add_argument("--ai-root", type=Path, required=True)
    prepare_parser.add_argument("--prompt-008k", type=Path, required=True)
    prepare_parser.add_argument("--output", type=Path, required=True)

    review_parser = subparsers.add_parser("import-reviews")
    review_parser.add_argument("--manifest", type=Path, required=True)
    review_parser.add_argument("--input", type=Path, required=True)
    review_parser.add_argument("--history", type=Path, required=True)

    adjudication_parser = subparsers.add_parser("import-adjudications")
    adjudication_parser.add_argument("--manifest", type=Path, required=True)
    adjudication_parser.add_argument("--reviews", type=Path, required=True)
    adjudication_parser.add_argument("--input", type=Path, required=True)
    adjudication_parser.add_argument("--history", type=Path, required=True)

    assignment_parser = subparsers.add_parser("import-assignments")
    assignment_parser.add_argument("--manifest", type=Path, required=True)
    assignment_parser.add_argument("--input", type=Path, required=True)
    assignment_parser.add_argument("--history", type=Path, required=True)

    export_parser = subparsers.add_parser("export-assignments")
    export_parser.add_argument("--manifest", type=Path, required=True)
    export_parser.add_argument("--assignments", type=Path, required=True)
    export_parser.add_argument("--output", type=Path, required=True)

    list_parser = subparsers.add_parser("list-cases")
    list_parser.add_argument("--manifest", type=Path, required=True)
    list_parser.add_argument("--reviews", type=Path)
    list_parser.add_argument("--adjudications", type=Path)
    list_parser.add_argument("--priority", action="append", choices=["P0", "P1", "P2", "P3"])
    list_parser.add_argument("--mandatory-only", action="store_true")
    list_parser.add_argument("--tomato-healthy-only", action="store_true")
    list_parser.add_argument("--potato-regression-only", action="store_true")
    list_parser.add_argument("--cross-crop-only", action="store_true")
    list_parser.add_argument("--second-review-only", action="store_true")
    list_parser.add_argument("--disagreement-only", action="store_true")

    progress_parser = subparsers.add_parser("progress")
    progress_parser.add_argument("--manifest", type=Path, required=True)
    progress_parser.add_argument("--audit-sample", type=Path, required=True)
    progress_parser.add_argument("--reviews", type=Path)
    progress_parser.add_argument("--adjudications", type=Path)

    args = parser.parse_args()
    if args.command == "prepare":
        result = prepare(args.ai_root, args.prompt_008k, args.output)
    elif args.command == "import-reviews":
        payload = json.loads(args.input.read_text(encoding="utf-8"))
        accepted = append_review_batch(
            args.history,
            payload["assessments"],
            case_lookup_from_manifest(args.manifest),
        )
        result = {"accepted": len(accepted), "history": str(args.history)}
    elif args.command == "import-adjudications":
        payload = json.loads(args.input.read_text(encoding="utf-8"))
        accepted = append_adjudication_batch(
            args.history,
            payload["adjudications"],
            case_lookup_from_manifest(args.manifest),
            read_jsonl(args.reviews),
        )
        result = {"accepted": len(accepted), "history": str(args.history)}
    elif args.command == "import-assignments":
        payload = json.loads(args.input.read_text(encoding="utf-8"))
        accepted = append_assignment_batch(
            args.history,
            payload["assignments"],
            case_lookup_from_manifest(args.manifest),
        )
        result = {"accepted": len(accepted), "history": str(args.history)}
    elif args.command == "export-assignments":
        result = blinded_assignment_manifest(
            read_jsonl(args.assignments),
            case_lookup_from_manifest(args.manifest),
        )
        write_json(args.output, result)
        result = {
            "exported": len(result["assignments"]),
            "output": str(args.output),
            "blinded": True,
        }
    elif args.command == "list-cases":
        case_lookup = case_lookup_from_manifest(args.manifest)
        result = {
            "cases": list_review_cases(
                list(case_lookup.values()),
                read_jsonl(args.reviews) if args.reviews else [],
                read_jsonl(args.adjudications) if args.adjudications else [],
                priorities=set(args.priority) if args.priority else None,
                mandatory_only=args.mandatory_only,
                tomato_healthy_only=args.tomato_healthy_only,
                potato_regression_only=args.potato_regression_only,
                cross_crop_only=args.cross_crop_only,
                second_review_only=args.second_review_only,
                disagreement_only=args.disagreement_only,
            )
        }
        result["count"] = len(result["cases"])
    else:
        case_lookup = case_lookup_from_manifest(args.manifest)
        audit = json.loads(args.audit_sample.read_text(encoding="utf-8"))
        result = progress_metrics(
            list(case_lookup.values()),
            read_jsonl(args.reviews) if args.reviews else [],
            read_jsonl(args.adjudications) if args.adjudications else [],
            {item["sampleId"] for item in audit["cases"]},
        )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
