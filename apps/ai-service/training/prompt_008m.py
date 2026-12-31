"""Build Prompt 008M production-readiness evidence without promotion or inference."""

from __future__ import annotations

import argparse
import json
import subprocess
from collections import Counter
from pathlib import Path
from typing import Any

from training.prompt_008k import sha256_file
from training.prompt_008l import (
    EMPTY_SHA256,
    EXPECTED_008K_POLICY_SHA256,
    QUALIFIED_ROLES,
    blinded_assignment_manifest,
    case_status,
    effective_assessments,
    effective_assignments,
    is_qualified_assessment,
    mandatory_case_ids,
    material_disagreement,
    progress_metrics,
    read_jsonl,
    requires_second_review,
    validate_adjudication,
    validate_assignment,
    validate_assessment,
    verify_frozen_state,
    write_json,
)


EXPECTED_008L_FREEZE_SHA256 = (
    "67992aa2ca08a2f02288bd9f4ab373683c0bb6081b6a4630d25b30ebfdc8bb7e"
)
EXPECTED_008L_COMPLETION_POLICY_SHA256 = (
    "089d9fad5977678341403c622e4a35aa116acb56300da7cb7dcf192c79236175"
)


def verify_frozen_008l(
    ai_root: Path, prompt_008k: Path, prompt_008l: Path
) -> dict[str, Any]:
    if sha256_file(prompt_008l / "freeze.json") != EXPECTED_008L_FREEZE_SHA256:
        raise ValueError("PROMPT_008M_008L_FREEZE_MISMATCH")
    if (
        sha256_file(prompt_008l / "completion-policy.json")
        != EXPECTED_008L_COMPLETION_POLICY_SHA256
    ):
        raise ValueError("PROMPT_008M_008L_COMPLETION_POLICY_MISMATCH")
    if (
        sha256_file(prompt_008k / "acceptance-policy.json")
        != EXPECTED_008K_POLICY_SHA256
    ):
        raise ValueError("PROMPT_008M_008K_ACCEPTANCE_POLICY_MISMATCH")

    inherited = verify_frozen_state(ai_root, prompt_008k)
    freeze = json.loads((prompt_008l / "freeze.json").read_text(encoding="utf-8"))
    for name, expected in freeze["frozenWorkflowArtifacts"].items():
        if sha256_file(prompt_008l / name) != expected:
            raise ValueError(f"PROMPT_008M_008L_ARTIFACT_MISMATCH:{name}")
    if (
        freeze["modelTrainingPerformed"]
        or freeze["fineTuningPerformed"]
        or freeze["benchmarkInferenceRerun"]
        or freeze["modelWeightsModified"]
        or freeze["benchmarkLabelsModified"]
    ):
        raise ValueError("PROMPT_008M_008L_EXECUTION_BOUNDARY_CHANGED")
    return {
        "prompt008lFreezeSha256": EXPECTED_008L_FREEZE_SHA256,
        "prompt008lCompletionPolicySha256": (
            EXPECTED_008L_COMPLETION_POLICY_SHA256
        ),
        "prompt008kAcceptancePolicySha256": EXPECTED_008K_POLICY_SHA256,
        "productionModel": inherited["productionModel"],
        "v4ProductionApproved": inherited["v4ProductionApproved"],
        "modelHashes": {
            name: inherited[f"{name}Sha256"] for name in ("v1", "v2", "v3", "v4")
        },
    }


def validate_versioned_evidence(
    cases: list[dict[str, Any]],
    reviews: list[dict[str, Any]],
    adjudications: list[dict[str, Any]],
    assignments: list[dict[str, Any]],
) -> None:
    lookup = {case["sampleId"]: case for case in cases}
    accepted_reviews: list[dict[str, Any]] = []
    for review in reviews:
        accepted_reviews.append(
            validate_assessment(review, lookup, accepted_reviews)
        )
    accepted_adjudications: list[dict[str, Any]] = []
    for adjudication in adjudications:
        accepted_adjudications.append(
            validate_adjudication(
                adjudication,
                lookup,
                accepted_reviews,
                accepted_adjudications,
            )
        )
    accepted_assignments: list[dict[str, Any]] = []
    for assignment in assignments:
        accepted_assignments.append(
            validate_assignment(assignment, lookup, accepted_assignments)
        )


def workload(
    cases: list[dict[str, Any]],
    reviews: list[dict[str, Any]],
    adjudications: list[dict[str, Any]],
    assignments: list[dict[str, Any]],
    audit_ids: set[str],
) -> dict[str, Any]:
    mandatory = mandatory_case_ids(cases)
    by_case = {
        case["sampleId"]: effective_assessments(
            [item for item in reviews if item["caseId"] == case["sampleId"]]
        )
        for case in cases
    }
    adjudicated = {item["caseId"] for item in adjudications}
    qualified_ids = {
        case_id: {
            item["reviewerId"]
            for item in items
            if is_qualified_assessment(item)
        }
        for case_id, items in by_case.items()
    }
    first_pass = {
        case_id for case_id in mandatory if not qualified_ids[case_id]
    }
    second_review = {
        case["sampleId"]
        for case in cases
        if requires_second_review(case, by_case[case["sampleId"]])
        and len(qualified_ids[case["sampleId"]]) < 2
    }
    disagreements = {
        case_id
        for case_id, items in by_case.items()
        if material_disagreement(items)
    }
    adjudication = disagreements.difference(adjudicated)
    audit = {case_id for case_id in audit_ids if not qualified_ids[case_id]}
    outstanding = first_pass | second_review | adjudication | audit
    case_lookup = {case["sampleId"]: case for case in cases}

    def group(field: str) -> dict[str, int]:
        return dict(
            sorted(
                Counter(case_lookup[case_id][field] for case_id in outstanding).items()
            )
        )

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
    cross_crop = {
        case["sampleId"] for case in cases if case["rawCropMismatch"]
    }
    latest_assignments = effective_assignments(assignments)
    assigned_case_ids = {
        item["caseId"]
        for item in latest_assignments
        if item["assignmentStatus"] not in {"UNASSIGNED", "CLOSED"}
    }
    return {
        "schemaVersion": 1,
        "remaining": {
            "qualifiedFirstPass": len(first_pass),
            "independentSecondReview": len(second_review),
            "adjudication": len(adjudication),
            "audit": len(audit),
            "uniqueCases": len(outstanding),
        },
        "outstandingCaseIds": sorted(outstanding),
        "byCrop": group("crop"),
        "bySeverity": group("severity"),
        "byPriority": group("reviewPriority"),
        "byAssignmentStatus": dict(
            sorted(Counter(item["assignmentStatus"] for item in latest_assignments).items())
        ),
        "unassignedOutstandingCases": len(outstanding.difference(assigned_case_ids)),
        "overlap": {
            "tomatoHealthy": len(tomato_healthy),
            "potatoRegression": len(potato_regression),
            "crossCrop": len(cross_crop),
            "mandatoryUnion": len(mandatory),
            "allSpecialSubsetUnion": len(
                tomato_healthy | potato_regression | cross_crop
            ),
            "tomatoHealthyAndCrossCrop": len(tomato_healthy & cross_crop),
            "potatoRegressionAndCrossCrop": len(potato_regression & cross_crop),
            "countsAreNotAdditive": True,
        },
        "assignmentCountsAsReview": False,
        "durationEstimateProvided": False,
    }


def assignment_schema() -> dict[str, Any]:
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "title": "Prompt 008M append-only reviewer assignment event",
        "type": "object",
        "required": [
            "assignmentId",
            "caseId",
            "assignedReviewerId",
            "assignedReviewerRole",
            "qualificationVerificationStatus",
            "assignmentTimestamp",
            "assignmentStatus",
            "assignmentNotes",
        ],
        "assignmentStatuses": [
            "UNASSIGNED",
            "ASSIGNED",
            "IN_PROGRESS",
            "SUBMITTED",
            "ESCALATED",
            "CLOSED",
        ],
        "qualifiedRoles": sorted(QUALIFIED_ROLES),
        "assignmentCountsAsReview": False,
        "blindedExportExcludes": [
            "assetReference",
            "sourceFilename",
            "originalGroundTruthClass",
            "predictedClass",
            "confidence",
            "errorCategories",
        ],
        "correctionRule": (
            "Assignment state changes append a new event with "
            "supersedesAssignmentId; prior events are retained."
        ),
    }


def reassess_gates(
    integrity: dict[str, Any],
    progress: dict[str, Any],
    current_workload: dict[str, Any],
) -> dict[str, Any]:
    mandatory_complete = progress["mandatoryCompletionPercent"] == 100.0
    qualified_complete = (
        current_workload["remaining"]["qualifiedFirstPass"] == 0
        and current_workload["remaining"]["independentSecondReview"] == 0
        and current_workload["remaining"]["adjudication"] == 0
    )
    gates = [
        {
            "id": "A",
            "name": "Artifact integrity",
            "status": "PASS",
            "evidenceReference": "Prompt 008K/008L frozen hashes and Prompt 008M verification",
            "missingRequirement": None,
            "responsibleCategory": "ENGINEERING_REVIEWER",
            "nextAction": "Continue preserving frozen artifacts.",
        },
        {
            "id": "B",
            "name": "Reproducibility",
            "status": "PASS",
            "evidenceReference": "Frozen Prompt 008J replay evidence inherited through 008K/008L",
            "missingRequirement": None,
            "responsibleCategory": "ENGINEERING_REVIEWER",
            "nextAction": "Retain current checksums and replay evidence.",
        },
        {
            "id": "C",
            "name": "Mandatory human review completion",
            "status": "PASS" if mandatory_complete else "BLOCKED",
            "evidenceReference": "review-progress.json and review-workload.json",
            "missingRequirement": (
                None
                if mandatory_complete
                else f"{current_workload['remaining']['qualifiedFirstPass']} mandatory first-pass reviews remain."
            ),
            "responsibleCategory": "QUALIFIED_DOMAIN_REVIEWERS",
            "nextAction": "Complete qualified first-pass, second-review, audit, and adjudication work.",
        },
        {
            "id": "D",
            "name": "Qualified domain review",
            "status": "PASS" if qualified_complete else "BLOCKED",
            "evidenceReference": "Versioned append-only review and adjudication histories",
            "missingRequirement": (
                None
                if qualified_complete
                else "Verified agronomist/plant-pathologist/domain-expert evidence is incomplete."
            ),
            "responsibleCategory": "AGRONOMIST_OR_PLANT_PATHOLOGIST",
            "nextAction": "Assign legitimate verified reviewers without fabricating identities.",
        },
        {
            "id": "E",
            "name": "Tomato safety and performance",
            "status": "BLOCKED",
            "evidenceReference": "008K Tomato Macro F1 0.463214, Healthy recall 0.106061, 98 high-confidence errors",
            "missingRequirement": "Qualified review and mitigation decision for all 118 Tomato Healthy errors and other critical Tomato cases.",
            "responsibleCategory": "PLANT_PATHOLOGIST",
            "nextAction": "Review the frozen Tomato Healthy subset and document legitimate outcomes.",
        },
        {
            "id": "F",
            "name": "Potato regression",
            "status": "BLOCKED",
            "evidenceReference": "008K v4 Potato F1 0.755985 versus v2 0.840378 and 32 per-sample regressions",
            "missingRequirement": "Qualified review of all 32 v2-correct/v4-wrong cases.",
            "responsibleCategory": "QUALIFIED_DOMAIN_REVIEWERS",
            "nextAction": "Complete the frozen Potato regression review subset.",
        },
        {
            "id": "G",
            "name": "Cross-crop robustness",
            "status": "BLOCKED",
            "evidenceReference": "008K raw mismatch: Tomato->Potato 329; Potato->Tomato 97",
            "missingRequirement": "Qualified morphology/domain review and explicit risk disposition.",
            "responsibleCategory": "QUALIFIED_DOMAIN_REVIEWERS",
            "nextAction": "Review cross-crop cases while preserving crop-masked and raw evidence separately.",
        },
        {
            "id": "H",
            "name": "Runtime integration",
            "status": "BLOCKED",
            "evidenceReference": "FastAPI/DiseaseAiClient automated evidence exists; full authenticated persistence flow is unverified",
            "missingRequirement": "Authenticated Farmer Web -> NestJS -> FastAPI -> PostgreSQL manual verification with safe local fixtures.",
            "responsibleCategory": "ENGINEERING_AND_QA",
            "nextAction": "Execute runtime-verification-plan.md when authorized test users and local fixtures are available.",
        },
        {
            "id": "I",
            "name": "Rollback readiness",
            "status": "PASS",
            "evidenceReference": f"Production {integrity['productionModel']}; frozen v1 hash preserved",
            "missingRequirement": None,
            "responsibleCategory": "ENGINEERING_AND_OPERATIONS",
            "nextAction": "Keep v1 artifact and rollback procedure available.",
        },
        {
            "id": "J",
            "name": "Explicit human production acceptance",
            "status": "BLOCKED",
            "evidenceReference": "No explicit qualified human production decision exists",
            "missingRequirement": "Human acceptance decision after all preceding mandatory gates pass.",
            "responsibleCategory": "AUTHORIZED_HUMAN_DECISION_MAKER",
            "nextAction": "Do not request acceptance until review, safety, and runtime blockers are resolved.",
        },
    ]
    return {
        "schemaVersion": 1,
        "reassessmentOnly": True,
        "productionApprovalGranted": False,
        "frozen008KDecisionModified": False,
        "gates": gates,
    }


def readiness_decision(
    gates: dict[str, Any], current_workload: dict[str, Any]
) -> dict[str, Any]:
    blocked = [gate for gate in gates["gates"] if gate["status"] != "PASS"]
    blockers = [
        {
            "gate": gate["id"],
            "name": gate["name"],
            "status": gate["status"],
            "missingRequirement": gate["missingRequirement"],
        }
        for gate in blocked
    ]
    if current_workload["remaining"]["qualifiedFirstPass"] > 0:
        decision = "HUMAN_REVIEW_PENDING"
        primary = "Mandatory qualified human review remains incomplete."
    elif any(gate["id"] in {"E", "F", "G"} for gate in blocked):
        decision = "SAFETY_EVIDENCE_INSUFFICIENT"
        primary = "Agronomic safety evidence remains insufficient."
    elif any(gate["id"] == "H" for gate in blocked):
        decision = "RUNTIME_VERIFICATION_PENDING"
        primary = "Full authenticated runtime verification remains pending."
    elif blocked:
        decision = "SAFETY_EVIDENCE_INSUFFICIENT"
        primary = "One or more mandatory readiness gates remain blocked."
    else:
        decision = "READY_FOR_ACCEPTANCE_REVIEW"
        primary = "All readiness prerequisites are satisfied; production approval remains a separate human decision."
    return {
        "schemaVersion": 1,
        "decision": decision,
        "primaryReason": primary,
        "blockers": blockers,
        "productionApproval": False,
        "productionModel": "v1",
        "v4ProductionApproved": False,
    }


def classify_git_path(path: str) -> tuple[str, str]:
    normalized = path.replace("\\", "/")
    lower = normalized.lower()
    name = Path(normalized).name.lower()
    if (
        name in {".env", ".env.local"}
        or (name.startswith(".env.") and not name.endswith(".example"))
        or any(token in lower for token in ("credential", "private-key", "secret-key"))
    ):
        return "Secrets/configuration", "NEVER_COMMIT"
    if (
        lower.startswith("apps/ai-service/models/")
        or lower.startswith("apps/ai-service/datasets/")
        and not lower.endswith("/readme.md")
        or lower.startswith("apps/ai-service/training/runs/")
        or Path(lower).suffix in {".pt", ".pth", ".ckpt", ".onnx", ".h5"}
    ):
        return "Model binaries or dataset files", "NEVER_COMMIT"
    if any(
        token in lower
        for token in (
            "__pycache__",
            ".pytest_cache",
            "node_modules/",
            ".turbo/",
            "/dist/",
            "/coverage/",
            ".tmp",
        )
    ):
        return "Temporary/generated cache", "IGNORED"
    if lower.startswith("apps/api/prisma/"):
        return "Database/schema/migrations", "TRACKED"
    if "/test" in lower or ".test." in lower or ".spec." in lower:
        return "Tests", "TRACKED"
    if lower.startswith("apps/ai-service/training/field-development/"):
        return "Generated evidence", "REVIEW_REQUIRED"
    if lower.startswith("apps/ai-service/training/"):
        return "Training and evaluation scripts", "TRACKED"
    if lower.startswith("apps/ai-service/"):
        return "AI-service code", "TRACKED"
    if lower.startswith("docs/") or lower.endswith(".md"):
        return "Documentation", "TRACKED"
    if lower.startswith("apps/") or lower.startswith("packages/"):
        return "Application source code", "TRACKED"
    if name.endswith(".example"):
        return "Safe example configuration", "TRACKED"
    return "Repository configuration", "REVIEW_REQUIRED"


def git_inventory(repository: Path, excluded_prefix: str) -> dict[str, Any]:
    result = subprocess.run(
        ["git", "status", "--porcelain=v1", "-uall"],
        cwd=repository,
        capture_output=True,
        text=True,
        check=True,
    )
    entries = []
    for line in result.stdout.splitlines():
        if not line:
            continue
        status = line[:2]
        path = line[3:].split(" -> ")[-1].replace("\\", "/")
        if path.startswith(excluded_prefix):
            continue
        category, action = classify_git_path(path)
        entries.append(
            {
                "status": status,
                "path": path,
                "category": category,
                "recommendedAction": action,
            }
        )

    def exists_and_ignored(relative: str) -> dict[str, Any]:
        exists = (repository / relative).exists()
        ignored = (
            subprocess.run(
                ["git", "check-ignore", "-q", "--no-index", relative],
                cwd=repository,
                check=False,
            ).returncode
            == 0
        )
        return {"path": relative, "exists": exists, "ignored": ignored}

    action_counts = Counter(item["recommendedAction"] for item in entries)
    category_counts = Counter(item["category"] for item in entries)
    dataset_root = repository / "apps/ai-service/datasets"
    dataset_sample = next(
        (
            path
            for path in sorted(dataset_root.rglob("*"))
            if path.is_file() and path.name.lower() != "readme.md"
        ),
        None,
    )
    sensitive_checks = [
        exists_and_ignored(".env"),
        exists_and_ignored("apps/api/.env"),
        exists_and_ignored(
            "apps/ai-service/models/disease-model-v4-candidate/model.pt"
        ),
        exists_and_ignored("apps/ai-service/training/runs"),
        exists_and_ignored(".data/disease-images"),
    ]
    if dataset_sample is not None:
        sensitive_checks.append(
            exists_and_ignored(
                dataset_sample.relative_to(repository).as_posix()
            )
        )
    return {
        "schemaVersion": 1,
        "entries": entries,
        "entryCount": len(entries),
        "trackedModifiedCount": sum(item["status"] != "??" for item in entries),
        "untrackedFileCount": sum(item["status"] == "??" for item in entries),
        "stagedCount": sum(
            item["status"] != "??" and item["status"][0] != " "
            for item in entries
        ),
        "actionCounts": dict(sorted(action_counts.items())),
        "categoryCounts": dict(sorted(category_counts.items())),
        "sensitiveAndLargePathChecks": sensitive_checks,
        "noFilesStagedByAudit": True,
    }


def runtime_plan_markdown() -> str:
    return """# Prompt 008M runtime verification plan

Status: **PENDING - NOT EXECUTED**

Use only local development users, local Docker services, and non-sensitive test
images. Never bypass authentication or tenant authorization.

1. Start PostgreSQL, FastAPI, NestJS, and Farmer Web from the current source.
2. Verify /ready on FastAPI without exposing its protected prediction route.
3. Log in through the normal Farmer Web flow using an authorized local fixture.
4. Confirm the user belongs to the intended organization and has
   disease_detection.create and disease_detection.read.
5. Select an ACTIVE crop cycle owned by that organization.
6. Submit an authorized synthetic/non-private JPEG, PNG, or WebP leaf fixture.
7. Confirm private storage uses the organization-scoped storage key and that the
   image is retrievable only through the authenticated tenant-scoped API.
8. Confirm NestJS sends the protected internal request to FastAPI and persists
   the resulting status, model identity, prediction, and timestamps.
9. Reload history and detail routes to verify PostgreSQL persistence.
10. Attempt cross-organization history, detail, and image access; require
    not-found/forbidden behavior without leaking existence.
11. Submit invalid MIME/signature, corrupt, too-small, and oversized fixtures;
    require DISEASE_IMAGE_INVALID.
12. Stop or misconfigure only the local FastAPI service and verify safe
    DISEASE_AI_UNAVAILABLE handling without orphaned private files.

Record exact commands, fixture identities, organization IDs, HTTP statuses, and
cleanup actions in a future versioned runtime evidence artifact. No successful
result is claimed by this plan.
"""


def progress_markdown(
    progress: dict[str, Any], current_workload: dict[str, Any]
) -> str:
    remaining = current_workload["remaining"]
    return f"""# Prompt 008M review progress

- Total cases: {progress['totalCases']}
- Mandatory cases: {progress['mandatoryCases']}
- Qualified first-pass completed: {progress['qualifiedFirstPassCount']}
- Remaining qualified first-pass: {remaining['qualifiedFirstPass']}
- Remaining independent second reviews: {remaining['independentSecondReview']}
- Remaining adjudications: {remaining['adjudication']}
- Remaining audit reviews: {remaining['audit']}
- Unique outstanding cases: {remaining['uniqueCases']}
- Mandatory completion: {progress['mandatoryCompletionPercent']}%
- P0 completion: {progress['p0CompletionPercent']}%
- P1 completion: {progress['p1CompletionPercent']}%
- Tomato Healthy completion: {progress['tomatoHealthyMandatoryCompletionPercent']}%
- Potato regression completion: {progress['potatoRegressionCompletionPercent']}%
- Audit completion: {progress['auditCompletionPercent']}%
- Real human assessments: {progress['realHumanAssessments']}
- Synthetic test assessments counted: no

Subset and requirement counts overlap. They must not be added together as
unique-case totals.
"""


def git_audit_markdown(audit: dict[str, Any]) -> str:
    lines = [
        "# Prompt 008M Git checkpoint audit",
        "",
        "No files were staged, committed, pushed, reset, stashed, or discarded.",
        "",
        f"- Classified entries: {audit['entryCount']}",
        f"- Modified tracked entries: {audit['trackedModifiedCount']}",
        f"- Untracked files (expanded): {audit['untrackedFileCount']}",
        "",
        "## Classification summary",
        "",
    ]
    for category, count in audit["categoryCounts"].items():
        lines.append(f"- {category}: {count}")
    lines.extend(["", "## Recommended action summary", ""])
    for action, count in audit["actionCounts"].items():
        lines.append(f"- {action}: {count}")
    lines.extend(
        [
            "",
            "Real .env files, private images, downloaded datasets, model weights,",
            "training runs, caches, and credentials are NEVER_COMMIT even when Git",
            "ignore rules already protect them.",
            "",
            "The detailed per-path classification is in git-checkpoint-audit.json.",
        ]
    )
    return "\n".join(lines) + "\n"


def commit_plan_markdown() -> str:
    return """# Proposed future Git checkpoint plan

This is a proposal only. Nothing is staged or committed.

1. **Disease database and authorization** - Prisma schema/migration, seed data,
   RBAC constants, NestJS module registration, and matching backend tests.
2. **Disease API and private storage** - NestJS controller/service/client,
   validation, private image storage, configuration examples, and API docs.
3. **AI inference runtime** - FastAPI disease modules, safe dependency manifests,
   Docker configuration, metadata example, and runtime tests.
4. **Farmer disease UI** - routes, scanner/detail/history components, hooks,
   shared types/validation, and frontend tests.
5. **Training and evaluation tooling** - source scripts and tests only; exclude
   downloaded datasets, runs, checkpoints, and model binaries.
6. **Governance evidence** - Prompt 008D-008M policies, manifests, reports, and
   checksums after a dedicated artifact review.
7. **Documentation and safe examples** - architecture/API docs and placeholder
   .env.example files after secret scanning.

Never commit real .env, credentials, API keys, farmer images, datasets,
TorchScript/checkpoint binaries, training-run output, caches, logs, or temp files.
"""


def prepare(
    repository: Path,
    ai_root: Path,
    prompt_008k: Path,
    prompt_008l: Path,
    output: Path,
) -> dict[str, Any]:
    integrity = verify_frozen_008l(ai_root, prompt_008k, prompt_008l)
    manifest = json.loads(
        (prompt_008k / "review-manifest.json").read_text(encoding="utf-8")
    )
    cases = manifest["cases"]
    audit = json.loads(
        (prompt_008l / "audit-sample.json").read_text(encoding="utf-8")
    )
    audit_ids = {item["sampleId"] for item in audit["cases"]}
    review_history = prompt_008l / "review-history.jsonl"
    adjudication_history = prompt_008l / "adjudication-history.jsonl"
    assignment_history = prompt_008l / "assignment-history.jsonl"
    reviews = read_jsonl(review_history)
    adjudications = read_jsonl(adjudication_history)
    assignments = read_jsonl(assignment_history)
    validate_versioned_evidence(cases, reviews, adjudications, assignments)

    progress = progress_metrics(
        cases, reviews, adjudications, audit_ids
    )
    current_workload = workload(
        cases, reviews, adjudications, assignments, audit_ids
    )
    gates = reassess_gates(integrity, progress, current_workload)
    decision = readiness_decision(gates, current_workload)
    case_lookup = {case["sampleId"]: case for case in cases}
    assignment_export = blinded_assignment_manifest(assignments, case_lookup)

    excluded = "apps/ai-service/training/field-development/prompt-008m/"
    audit_result = git_inventory(repository, excluded)
    output.mkdir(parents=True, exist_ok=True)
    evidence_snapshot = {
        "schemaVersion": 1,
        "reviewHistory": {
            "exists": review_history.exists(),
            "entryCount": len(reviews),
            "sha256": sha256_file(review_history)
            if review_history.exists()
            else EMPTY_SHA256,
        },
        "adjudicationHistory": {
            "exists": adjudication_history.exists(),
            "entryCount": len(adjudications),
            "sha256": sha256_file(adjudication_history)
            if adjudication_history.exists()
            else EMPTY_SHA256,
        },
        "assignmentHistory": {
            "exists": assignment_history.exists(),
            "entryCount": len(assignments),
            "sha256": sha256_file(assignment_history)
            if assignment_history.exists()
            else EMPTY_SHA256,
        },
        "realQualifiedReviewCount": progress["qualifiedFirstPassCount"],
        "syntheticEvidenceExcluded": True,
    }
    artifacts: dict[str, Any] = {
        "readiness-assessment.json": {
            "schemaVersion": 1,
            "milestone": "Prompt 008M",
            "integrity": integrity,
            "decision": decision,
            "productionReadinessIsNotProductionApproval": True,
            "productionPromotionPerformed": False,
            "modelTrainingPerformed": False,
            "benchmarkInferenceRerun": False,
        },
        "acceptance-gates.json": gates,
        "review-workload.json": current_workload,
        "review-assignments-schema.json": assignment_schema(),
        "review-assignment-manifest.json": assignment_export,
        "review-progress.json": {
            **progress,
            "assignmentStatusCounts": current_workload["byAssignmentStatus"],
            "unassignedOutstandingCases": current_workload[
                "unassignedOutstandingCases"
            ],
        },
        "human-evidence-snapshot.json": evidence_snapshot,
        "git-checkpoint-audit.json": audit_result,
    }
    for name, value in artifacts.items():
        write_json(output / name, value)

    markdown = {
        "review-progress.md": progress_markdown(progress, current_workload),
        "runtime-verification-plan.md": runtime_plan_markdown(),
        "git-checkpoint-audit.md": git_audit_markdown(audit_result),
        "commit-plan.md": commit_plan_markdown(),
        "README.md": f"""# Prompt 008M production-readiness reassessment

This local-only milestone reuses frozen Prompt 008K/008L evidence. It adds
review operations, workload planning, acceptance-gate reassessment, a runtime
verification plan, and a Git checkpoint audit.

- Decision: {decision['decision']}
- Mandatory cases: {progress['mandatoryCases']}
- Qualified first-pass completed: {progress['qualifiedFirstPassCount']}
- Remaining first-pass: {current_workload['remaining']['qualifiedFirstPass']}
- Remaining second reviews: {current_workload['remaining']['independentSecondReview']}
- Remaining adjudications: {current_workload['remaining']['adjudication']}
- Production model: v1
- v4 production approved: false

Use the existing training.prompt_008l CLI for list-cases, progress,
import-assignments, export-assignments, import-reviews, and
import-adjudications. Assignment exports remain blinded and never count as
reviews.

No model training, benchmark inference, production approval, deployment, Git
staging, commit, or push is performed by this milestone.
""",
    }
    for name, value in markdown.items():
        (output / name).write_text(value, encoding="utf-8", newline="\n")

    checksum_names = [*artifacts, *markdown]
    freeze = {
        "schemaVersion": 1,
        "milestone": "Prompt 008M",
        "frozenInputs": {
            "prompt008lFreezeSha256": EXPECTED_008L_FREEZE_SHA256,
            "prompt008lCompletionPolicySha256": (
                EXPECTED_008L_COMPLETION_POLICY_SHA256
            ),
            "prompt008kAcceptancePolicySha256": EXPECTED_008K_POLICY_SHA256,
        },
        "modelTrainingPerformed": False,
        "benchmarkInferenceRerun": False,
        "modelWeightsModified": False,
        "productionPromotionPerformed": False,
        "checksumBoundArtifacts": {
            name: sha256_file(output / name) for name in checksum_names
        },
        "versionedOperationalEvidence": evidence_snapshot,
    }
    write_json(output / "freeze.json", freeze)
    return {
        "decision": decision["decision"],
        "blockers": len(decision["blockers"]),
        "totalCases": progress["totalCases"],
        "mandatoryCases": progress["mandatoryCases"],
        "qualifiedReviews": progress["qualifiedFirstPassCount"],
        "remainingFirstPass": current_workload["remaining"][
            "qualifiedFirstPass"
        ],
        "remainingSecondReview": current_workload["remaining"][
            "independentSecondReview"
        ],
        "remainingAdjudication": current_workload["remaining"]["adjudication"],
        "auditCases": len(audit_ids),
        "freezeSha256": sha256_file(output / "freeze.json"),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repository", type=Path, required=True)
    parser.add_argument("--ai-root", type=Path, required=True)
    parser.add_argument("--prompt-008k", type=Path, required=True)
    parser.add_argument("--prompt-008l", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    print(
        json.dumps(
            prepare(
                args.repository,
                args.ai_root,
                args.prompt_008k,
                args.prompt_008l,
                args.output,
            ),
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
