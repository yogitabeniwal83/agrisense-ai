"""Build Prompt 008K human-review and production-gate evidence without inference."""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any


EXPECTED_HASHES = {
    "v1": "212f8ddeac5181a21f55d43ea052fa8d6d9a07c494dc3f739ee89ef4246da28c",
    "v2": "10052a973087c2f07a785e2dde9637955487c3b79b91755339e157800ddacf46",
    "v3": "61f3277ae4363c9481d8145911d6c25860976c3610d3d7022ae9c11f7a0fb088",
    "v4": "35af9c498294d93a03a6a8b3d4e2209dc5237d9e87b677629da003d66af329fa",
    "v4Metadata": "7c8102161540b11e724244e9a257b1b66cb9f14e5925518c9dd7a070cfe3eaba",
    "prompt008iManifest": "151b0a1ec7066f3f33bd7eda37e4f4cc987ab61830de222ac685da628059ff71",
    "prompt008jSelection": "c4f1ff003adc0392f567bb0f3f4f6675855602fc4ee998c855acff483a17f432",
    "prompt008jReplay": "336a07be76b8d96977a9ad64a384c7dec65995b7051af60e5f6026c7ff29872a",
    "tomatoMetrics": "b0231c7a20c28a9426bc942fb8e72117cb68d514ea297e97e2ba56b66abf6d9a",
    "potatoMetrics": "31597092524a9151949bbc51d796a0045dae6133d9a0d20144e8354643670c45",
}
QUALIFIED_ROLES = {"AGRONOMIST", "PLANT_PATHOLOGIST", "DOMAIN_EXPERT"}
REVIEW_STATUSES = (
    "PENDING",
    "IN_REVIEW",
    "CONFIRMED_GROUND_TRUTH",
    "MODEL_ERROR",
    "GROUND_TRUTH_QUESTIONED",
    "AMBIGUOUS",
    "INSUFFICIENT_VISUAL_EVIDENCE",
    "ESCALATED",
    "REVIEW_COMPLETE",
)
BUCKETS = ((0.0, 0.5, "0.00-0.49"), (0.5, 0.7, "0.50-0.69"), (0.7, 0.85, "0.70-0.84"), (0.85, 0.95, "0.85-0.94"), (0.95, 1.000001, "0.95-1.00"))


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_json(path: Path, value: Any) -> None:
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def confidence_bucket(value: float) -> str:
    for minimum, maximum, label in BUCKETS:
        if minimum <= value < maximum:
            return label
    raise ValueError(f"Confidence outside [0, 1]: {value}")


def error_categories(case: dict[str, Any], v2_result: dict[str, Any] | None) -> list[str]:
    crop = case["crop"]
    truth = case["originalGroundTruthClass"]
    predicted = case["predictedClass"]
    categories: list[str] = []
    if crop == "TOMATO":
        if truth == "Tomato___healthy" and predicted == "Tomato___Early_blight":
            categories.append("TOMATO_HEALTHY_AS_EARLY_BLIGHT")
        elif truth == "Tomato___healthy" and predicted == "Tomato___Late_blight":
            categories.append("TOMATO_HEALTHY_AS_LATE_BLIGHT")
        elif truth == "Tomato___Early_blight" and predicted == "Tomato___Late_blight":
            categories.append("TOMATO_EARLY_AS_LATE")
        elif truth == "Tomato___Late_blight" and predicted == "Tomato___Early_blight":
            categories.append("TOMATO_LATE_AS_EARLY")
        elif "healthy" not in truth.lower() and "healthy" in predicted.lower():
            categories.append("TOMATO_DISEASE_AS_HEALTHY")
        if case["highConfidenceError"]:
            categories.append("TOMATO_HIGH_CONFIDENCE_ERROR")
        elif not case["correct"]:
            categories.append("TOMATO_LOW_CONFIDENCE_ERROR")
        if case["rawCropMismatch"]:
            categories.append("TOMATO_CROP_MISMATCH")
        if not case["correct"]:
            categories.extend(["TOMATO_POSSIBLE_LABEL_AMBIGUITY", "TOMATO_DOMAIN_SHIFT"])
    else:
        if truth == "Potato___healthy" and predicted == "Potato___Late_blight":
            categories.append("POTATO_HEALTHY_AS_LATE_BLIGHT")
        elif truth == "Potato___healthy" and predicted == "Potato___Early_blight":
            categories.append("POTATO_HEALTHY_AS_EARLY_BLIGHT")
        elif truth == "Potato___Late_blight" and predicted == "Potato___healthy":
            categories.append("POTATO_LATE_AS_HEALTHY")
        elif truth == "Potato___Late_blight" and predicted == "Potato___Early_blight":
            categories.append("POTATO_LATE_AS_EARLY")
        if case["highConfidenceError"]:
            categories.append("POTATO_HIGH_CONFIDENCE_ERROR")
        elif not case["correct"]:
            categories.append("POTATO_LOW_CONFIDENCE_ERROR")
        if case["rawCropMismatch"]:
            categories.append("POTATO_CROP_MISMATCH")
        if v2_result and v2_result.get("correct") and not case["correct"]:
            categories.append("POTATO_V2_TO_V4_REGRESSION_CASE")
        if not case["correct"]:
            categories.extend(["POTATO_POSSIBLE_LABEL_AMBIGUITY", "POTATO_DOMAIN_SHIFT"])
    if categories:
        return categories
    return [f"{crop}_CORRECT_AUDIT"] if case["correct"] else [f"{crop}_UNRESOLVED"]


def severity(case: dict[str, Any]) -> str:
    truth_healthy = "healthy" in case["originalGroundTruthClass"].lower()
    predicted_healthy = "healthy" in case["predictedClass"].lower()
    if case["rawCropMismatch"]:
        return "CRITICAL"
    if case["highConfidenceError"] and truth_healthy != predicted_healthy:
        return "CRITICAL"
    if case["highConfidenceError"]:
        return "HIGH"
    if not case["correct"]:
        return "MEDIUM"
    if case["lowConfidence"]:
        return "LOW"
    return "AUDIT"


def priority(case: dict[str, Any]) -> str:
    if severity(case) == "CRITICAL" or case["highConfidenceError"]:
        return "P0"
    if (
        case["crop"] == "TOMATO"
        and case["originalGroundTruthClass"] == "Tomato___healthy"
        and not case["correct"]
    ) or "POTATO_V2_TO_V4_REGRESSION_CASE" in case["errorCategories"]:
        return "P1"
    if case["correct"] and case["lowConfidence"]:
        return "P1"
    if not case["correct"] or case["lowConfidence"]:
        return "P2"
    return "P3"


def record_assessment(
    case: dict[str, Any],
    *,
    reviewer_name: str,
    reviewer_role: str,
    assessment: str,
    notes: str,
    reviewed_at: str,
) -> dict[str, Any]:
    """Append review evidence while preserving every prior assessment."""

    if reviewer_role not in {
        "AGRONOMIST",
        "PLANT_PATHOLOGIST",
        "DOMAIN_EXPERT",
        "DATASET_CURATOR",
        "ENGINEERING_REVIEWER",
    }:
        raise ValueError("Unsupported Prompt 008K reviewer role")
    assessments = list(case.get("reviewerAssessments", []))
    assessments.append(
        {
            "reviewerName": reviewer_name,
            "reviewerRole": reviewer_role,
            "assessment": assessment,
            "notes": notes,
            "reviewedAt": reviewed_at,
        }
    )
    updated = {**case, "reviewerAssessments": assessments}
    unique = {item["assessment"] for item in assessments}
    if len(unique) > 1:
        updated["disagreementStatus"] = "DISAGREEMENT"
        updated["reviewStatus"] = "ESCALATED"
    else:
        updated["disagreementStatus"] = "NONE"
        updated["reviewStatus"] = "IN_REVIEW"
    return updated


def build_cases(
    tomato_results: list[dict[str, Any]],
    potato_results: list[dict[str, Any]],
    tomato_manifest: dict[str, Any],
    potato_manifest: dict[str, Any],
    v2_potato_results: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    references = {
        item["sampleId"]: item["imagePath"]
        for item in [*tomato_manifest["samples"], *potato_manifest["samples"]]
    }
    v2_by_id = {item["sampleId"]: item for item in v2_potato_results}
    cases: list[dict[str, Any]] = []
    for crop, source, results in (
        ("TOMATO", "PROMPT_008F_TOMATO_351", tomato_results),
        ("POTATO", "PROMPT_008D_POTATO_429", potato_results),
    ):
        for result in results:
            confidence = float(result["confidence"])
            case = {
                "sampleId": result["sampleId"],
                "crop": crop,
                "benchmark": source,
                "assetReference": references[result["sampleId"]],
                "predictionArtifactReference": (
                    "training/runs/tomato-field-validation-v4-candidate/"
                    "tomato-field-validation-results.json"
                    if crop == "TOMATO"
                    else "training/runs/field-validation-v4-candidate/field-validation-results.json"
                ),
                "originalGroundTruthClass": result["groundTruthClass"],
                "predictedClass": result["predictedClass"],
                "rawGlobalPredictedClass": result["rawGlobalPredictedClass"],
                "confidence": confidence,
                "confidenceBucket": confidence_bucket(confidence),
                "correct": bool(result["correct"]),
                "lowConfidence": bool(result["lowConfidence"]),
                "highConfidenceError": bool(not result["correct"] and not result["lowConfidence"]),
                "rawCropMismatch": not bool(result["rawGlobalCropMatch"]),
                "reviewStatus": "PENDING",
                "reviewerAssessments": [],
                "reviewerRole": None,
                "reviewerAssessment": None,
                "reviewerNotes": None,
                "disagreementStatus": "NONE",
                "reviewedAt": None,
            }
            case["errorCategories"] = error_categories(case, v2_by_id.get(result["sampleId"]))
            case["severity"] = severity(case)
            case["reviewPriority"] = priority(case)
            cases.append(case)
    return sorted(cases, key=lambda item: (item["sampleId"], item["crop"]))


def confidence_analysis(cases: list[dict[str, Any]]) -> dict[str, Any]:
    def summarize(items: list[dict[str, Any]]) -> dict[str, Any]:
        return {
            "count": len(items),
            "correct": sum(item["correct"] for item in items),
            "errors": sum(not item["correct"] for item in items),
            "accuracy": round(sum(item["correct"] for item in items) / len(items), 6) if items else None,
            "classComposition": dict(sorted(Counter(item["originalGroundTruthClass"] for item in items).items())),
        }

    return {
        "warning": "Softmax confidence is descriptive and is not a calibrated correctness probability.",
        "overallBuckets": {label: summarize([c for c in cases if c["confidenceBucket"] == label]) for *_bounds, label in BUCKETS},
        "byCrop": {crop: {label: summarize([c for c in cases if c["crop"] == crop and c["confidenceBucket"] == label]) for *_bounds, label in BUCKETS} for crop in ("TOMATO", "POTATO")},
        "byCorrectness": {"correct": summarize([c for c in cases if c["correct"]]), "incorrect": summarize([c for c in cases if not c["correct"]])},
        "bySeverity": {name: summarize([c for c in cases if c["severity"] == name]) for name in ("CRITICAL", "HIGH", "MEDIUM", "LOW", "AUDIT")},
    }


def cross_crop_analysis(cases: list[dict[str, Any]]) -> dict[str, Any]:
    by_crop = {}
    for crop, other in (("TOMATO", "Potato___"), ("POTATO", "Tomato___")):
        items = [case for case in cases if case["crop"] == crop]
        mismatches = [case for case in items if case["rawGlobalPredictedClass"].startswith(other)]
        by_crop[f"{crop}To{'POTATO' if crop == 'TOMATO' else 'TOMATO'}"] = {
            "count": len(mismatches),
            "rate": round(len(mismatches) / len(items), 6),
            "rawPredictedClassCounts": dict(sorted(Counter(case["rawGlobalPredictedClass"] for case in mismatches).items())),
            "cropMaskedUnsupportedOutputs": 0,
        }
    return {
        "analysis": by_crop,
        "interpretation": "Crop masking prevents unsupported-crop output when trusted crop context is known, but raw mismatches remain representation/generalization evidence.",
        "thresholdChanged": False,
    }


def review_coverage(cases: list[dict[str, Any]]) -> dict[str, Any]:
    required = [
        case for case in cases
        if case["reviewPriority"] == "P0"
        or case["highConfidenceError"]
        or (case["crop"] == "TOMATO" and case["originalGroundTruthClass"] == "Tomato___healthy" and not case["correct"])
    ]
    reviewed = [case for case in cases if case["reviewStatus"] != "PENDING"]
    qualified = [case for case in reviewed if case["reviewerRole"] in QUALIFIED_ROLES]
    engineering = [case for case in reviewed if case["reviewerRole"] == "ENGINEERING_REVIEWER"]
    return {
        "totalReviewable": len(cases),
        "mandatoryReviewCases": len({case["sampleId"] for case in required}),
        "reviewed": len(reviewed),
        "pending": len(cases) - len(reviewed),
        "qualifiedReviewed": len(qualified),
        "engineeringReviewed": len(engineering),
        "unresolved": sum(case["reviewStatus"] not in {"CONFIRMED_GROUND_TRUTH", "MODEL_ERROR", "REVIEW_COMPLETE"} for case in cases),
        "allP0Required": True,
        "allHighConfidenceErrorsRequired": True,
        "allTomatoHealthyErrorsRequired": True,
        "representativeCorrectPerClassRequired": True,
        "complete": False,
    }


def build_acceptance_policy() -> dict[str, Any]:
    return {
        "schemaVersion": 1,
        "declaredBeforeDecision": True,
        "allMandatoryGatesMustPass": True,
        "qualifiedRoles": sorted(QUALIFIED_ROLES),
        "nonQualifyingRoles": ["DATASET_CURATOR", "ENGINEERING_REVIEWER"],
        "gates": {
            "A_ARTIFACT_INTEGRITY": "All frozen model, data, selection, replay, and benchmark hashes match.",
            "B_REPRODUCIBILITY": "Existing v4 checkpoint/TorchScript repeated replay remains exact.",
            "C_REVIEW_COMPLETION": "All P0, high-confidence errors, Tomato Healthy errors, representative confusion pairs, and representative correct samples are reviewed.",
            "D_QUALIFIED_DOMAIN_REVIEW": "Required cases have assessment from an explicitly authorized agronomist, plant pathologist, or domain expert; disagreement is escalated.",
            "E_TOMATO_SAFETY_PERFORMANCE": "Qualified reviewers explicitly accept or mitigate Tomato Macro F1 0.463214, Healthy recall 0.106061, and 98 high-confidence errors.",
            "F_POTATO_REGRESSION": "Qualified reviewers explicitly accept or mitigate v4 Macro F1 0.755985 versus v2 0.840378 and review per-sample regressions.",
            "G_CROSS_CROP_ROBUSTNESS": "Raw cross-crop confusion is reviewed and an explicit acceptable-risk/mitigation decision exists; crop masking alone is insufficient evidence.",
            "H_RUNTIME_INTEGRATION": "FastAPI and DiseaseAiClient evidence passes and a full authenticated Farmer/Nest/PostgreSQL persistence flow is verified.",
            "I_ROLLBACK_READINESS": "Production v1 remains available with documented identity/procedure and no rollback-blocking database change.",
            "J_HUMAN_ACCEPTANCE": "An explicit qualified human production decision approves promotion. Codex approval is prohibited."
        },
        "allowedDecisions": ["APPROVED_FOR_PROMOTION", "REVIEW_INCOMPLETE", "REJECTED_FOR_PRODUCTION", "REPRODUCIBILITY_FAILURE"],
    }


def prepare(args: argparse.Namespace) -> dict[str, Any]:
    inputs = {
        "v1": args.v1,
        "v2": args.v2,
        "v3": args.v3,
        "v4": args.v4,
        "v4Metadata": args.v4_metadata,
        "prompt008iManifest": args.prompt008i_manifest,
        "prompt008jSelection": args.selection,
        "prompt008jReplay": args.replay,
        "tomatoMetrics": args.tomato_metrics,
        "potatoMetrics": args.potato_metrics,
    }
    integrity = []
    for name, path in inputs.items():
        current = sha256_file(path)
        expected = EXPECTED_HASHES[name]
        integrity.append({"artifact": name, "expectedSha256": expected, "currentSha256": current, "status": "MATCH" if current == expected else "MISMATCH"})
    if any(item["status"] != "MATCH" for item in integrity):
        raise ValueError("PROMPT_008K_FROZEN_INPUT_MISMATCH")

    metadata = json.loads(args.v4_metadata.read_text(encoding="utf-8"))
    if metadata["modelName"] != "agrisense-disease-model" or metadata["modelVersion"] != "v4-candidate" or metadata["architecture"] != "resnet18" or metadata["productionApproved"] is not False:
        raise ValueError("PROMPT_008K_V4_IDENTITY_CHANGED")
    tomato_results = json.loads(args.tomato_results.read_text(encoding="utf-8"))
    potato_results = json.loads(args.potato_results.read_text(encoding="utf-8"))
    cases = build_cases(
        tomato_results,
        potato_results,
        json.loads(args.tomato_manifest.read_text(encoding="utf-8")),
        json.loads(args.potato_manifest.read_text(encoding="utf-8")),
        json.loads(args.v2_potato_results.read_text(encoding="utf-8")),
    )
    args.output.mkdir(parents=True, exist_ok=True)
    manifest = {
        "schemaVersion": 1,
        "purpose": "Human-review evidence; never automatic benchmark relabeling",
        "benchmarkInferenceRerun": False,
        "originalGroundTruthImmutable": True,
        "reviewStatuses": list(REVIEW_STATUSES),
        "reviewerRoles": ["AGRONOMIST", "PLANT_PATHOLOGIST", "DOMAIN_EXPERT", "DATASET_CURATOR", "ENGINEERING_REVIEWER"],
        "qualifiedRoles": sorted(QUALIFIED_ROLES),
        "cases": cases,
    }
    queue = {
        "schemaVersion": 1,
        "ordering": ["P0", "P1", "P2", "P3"],
        "counts": dict(sorted(Counter(case["reviewPriority"] for case in cases).items())),
        "items": [{"sampleId": case["sampleId"], "priority": case["reviewPriority"], "severity": case["severity"], "crop": case["crop"], "categories": case["errorCategories"]} for case in sorted(cases, key=lambda item: (int(item["reviewPriority"][1]), item["sampleId"]))],
    }
    taxonomy_counts = Counter(category for case in cases for category in case["errorCategories"])
    taxonomy = {
        "schemaVersion": 1,
        "counts": dict(sorted(taxonomy_counts.items())),
        "suspectedOnly": ["TOMATO_POSSIBLE_LABEL_AMBIGUITY", "TOMATO_DOMAIN_SHIFT", "POTATO_POSSIBLE_LABEL_AMBIGUITY", "POTATO_DOMAIN_SHIFT"],
        "warning": "Label ambiguity and domain shift are suspected review hypotheses, not findings without qualified evidence.",
        "perSampleV2RegressionComparison": "AVAILABLE_FROM_FROZEN_RESULTS",
    }
    severity_policy = {
        "schemaVersion": 1,
        "frozenBeforeDecision": True,
        "rules": {
            "CRITICAL": "Raw cross-crop prediction, or high-confidence Healthy↔disease error.",
            "HIGH": "Other high-confidence wrong class.",
            "MEDIUM": "Incorrect prediction below the high-confidence threshold.",
            "LOW": "Low-confidence correct case already suitable for escalation.",
            "AUDIT": "Representative correct prediction."
        },
        "agriculturalDecisionSupportOnly": True,
    }
    generalization = {
        "schemaVersion": 1,
        "tomato": {"developmentMacroF1": 0.961699, "benchmarkMacroF1": 0.463214, "absoluteGap": 0.498485},
        "potato": {"developmentMacroF1": 0.986393, "benchmarkMacroF1": 0.755985, "absoluteGap": 0.230408},
        "balanced": {"developmentFieldMacroF1": 0.947822, "benchmarkMacroF1": 0.6096, "absoluteGap": 0.338222},
        "interpretation": "Large independent-domain generalization gaps; development validation is not equivalent to field benchmark performance.",
    }
    coverage = review_coverage(cases)
    policy = build_acceptance_policy()

    artifacts = {
        "review-manifest.json": manifest,
        "review-queue.json": queue,
        "error-taxonomy.json": taxonomy,
        "severity-policy.json": severity_policy,
        "confidence-analysis.json": confidence_analysis(cases),
        "cross-crop-analysis.json": cross_crop_analysis(cases),
        "generalization-gap.json": generalization,
        "review-coverage.json": coverage,
        "acceptance-policy.json": policy,
    }
    for name, value in artifacts.items():
        write_json(args.output / name, value)
    policy_hash = sha256_file(args.output / "acceptance-policy.json")
    decision = {
        "schemaVersion": 1,
        "acceptancePolicySha256": policy_hash,
        "decision": "REVIEW_INCOMPLETE",
        "productionModel": "v1",
        "v4ProductionApproved": False,
        "explicitHumanApprovalPresent": False,
        "qualifiedReviewerEvidencePresent": False,
        "gates": {
            "A_ARTIFACT_INTEGRITY": {"status": "PASS", "evidence": "All frozen input hashes matched."},
            "B_REPRODUCIBILITY": {"status": "PASS", "evidence": "Prompt 008J replay hashes matched with zero logit divergence."},
            "C_REVIEW_COMPLETION": {"status": "BLOCKED", "evidence": f"0 of {coverage['mandatoryReviewCases']} mandatory cases reviewed."},
            "D_QUALIFIED_DOMAIN_REVIEW": {"status": "BLOCKED", "evidence": "No qualified agronomist/plant-pathologist/domain-expert assessment exists."},
            "E_TOMATO_SAFETY_PERFORMANCE": {"status": "BLOCKED", "evidence": "Macro F1 0.463214, Healthy recall 0.106061, and 98 high-confidence errors require qualified review."},
            "F_POTATO_REGRESSION": {"status": "BLOCKED", "evidence": "v4 0.755985 remains below v2 0.840378; per-sample regressions require review."},
            "G_CROSS_CROP_ROBUSTNESS": {"status": "BLOCKED", "evidence": "Raw cross-crop mismatches remain high despite crop masking."},
            "H_RUNTIME_INTEGRATION": {"status": "BLOCKED", "evidence": "FastAPI/DiseaseAiClient passed; authenticated Farmer/Nest/PostgreSQL persistence was not manually verified."},
            "I_ROLLBACK_READINESS": {"status": "PASS", "evidence": "Production v1 artifact is available and unchanged; no model-specific database migration blocks rollback."},
            "J_HUMAN_ACCEPTANCE": {"status": "BLOCKED", "evidence": "No explicit qualified human production decision exists."},
        },
        "automaticPromotionPerformed": False,
    }
    write_json(args.output / "acceptance-decision.json", decision)
    final_names = [*artifacts, "acceptance-decision.json"]
    freeze = {
        "schemaVersion": 1,
        "milestone": "Prompt 008K",
        "benchmarkInferenceRerun": False,
        "modelTrainingPerformed": False,
        "modelWeightsModified": False,
        "frozenInputs": integrity,
        "artifacts": {name: sha256_file(args.output / name) for name in final_names},
    }
    write_json(args.output / "freeze.json", freeze)
    return {
        "cases": len(cases),
        "correct": sum(case["correct"] for case in cases),
        "incorrect": sum(not case["correct"] for case in cases),
        "highConfidenceErrors": sum(case["highConfidenceError"] for case in cases),
        "lowConfidence": sum(case["lowConfidence"] for case in cases),
        "queueCounts": queue["counts"],
        "mandatoryReviewCases": coverage["mandatoryReviewCases"],
        "decision": decision["decision"],
        "policySha256": policy_hash,
        "freezeSha256": sha256_file(args.output / "freeze.json"),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("v1", "v2", "v3", "v4", "v4_metadata", "prompt008i_manifest", "selection", "replay", "tomato_metrics", "potato_metrics", "tomato_results", "potato_results", "tomato_manifest", "potato_manifest", "v2_potato_results", "output"):
        parser.add_argument(f"--{name.replace('_', '-')}", dest=name, type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(prepare(args), indent=2))


if __name__ == "__main__":
    main()
