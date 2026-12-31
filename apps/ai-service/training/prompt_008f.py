"""Evidence-only tooling for Prompt 008F disease-model acceptance review.

This module never trains, tunes, exports, or promotes a model. It creates a
human-review queue for the frozen 008D errors and performs a two-phase audit /
evaluation of an independently sourced Tomato field dataset.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import statistics
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from typing import Any, Iterable

from PIL import Image, UnidentifiedImageError

from app.disease.image import image_quality
from app.disease.metadata import load_and_validate_metadata
from app.disease.preprocessing import preprocess_for_torch
from training.field_validation import (
    difference_hash,
    field_metrics,
    hamming_distance,
    image_paths,
    sha256_file,
)


V2_CANDIDATE_SHA256 = "10052a973087c2f07a785e2dde9637955487c3b79b91755339e157800ddacf46"
REVIEW_STATUSES = (
    "PENDING",
    "CONFIRMED_GROUND_TRUTH",
    "QUESTIONABLE_GROUND_TRUTH",
    "AMBIGUOUS_IMAGE",
    "POSSIBLE_MIXED_SYMPTOMS",
    "UNSUPPORTED_VISUAL_CONDITION",
    "REVIEW_EXCLUDED",
)


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def build_human_review_manifest(
    validation_manifest: dict[str, Any],
    results: list[dict[str, Any]],
    *,
    dataset_reference: str,
) -> dict[str, Any]:
    samples = {sample["sampleId"]: sample for sample in validation_manifest["samples"]}
    errors: list[dict[str, Any]] = []
    for result in results:
        if result["correct"]:
            continue
        sample = samples[result["sampleId"]]
        errors.append(
            {
                "sampleId": result["sampleId"],
                "datasetReference": dataset_reference,
                "crop": sample["cropCode"],
                "originalGroundTruth": result["groundTruthClass"],
                "modelPrediction": result["predictedClass"],
                "modelConfidence": result["confidence"],
                "lowConfidence": result["lowConfidence"],
                "imageReference": sample["imagePath"],
                "originalAnnotationSource": sample["annotationSource"],
                "reviewStatus": "PENDING",
                "humanReviewDecision": None,
                "reviewerName": None,
                "reviewerRole": None,
                "reviewedAt": None,
                "reviewNotes": None,
            }
        )
    return {
        "schemaVersion": 1,
        "purpose": "Qualified agronomic review queue; not model training or automatic relabeling",
        "allowedReviewStatuses": list(REVIEW_STATUSES),
        "originalGroundTruthImmutable": True,
        "qualifiedReviewerAvailable": False,
        "reviewCounts": {"PENDING": len(errors)},
        "errors": errors,
    }


def class_for_path(path: Path, mappings: dict[str, dict[str, str]]) -> dict[str, str] | None:
    matches = [mapping for folder, mapping in mappings.items() if folder in path.parts]
    if len(matches) > 1:
        raise ValueError(f"Ambiguous documented class folders for {path.as_posix()}")
    return matches[0] if matches else None


def _reference_hashes(roots: Iterable[Path]) -> tuple[set[str], list[tuple[str, int]]]:
    references: list[tuple[Path, Path]] = []
    for root in roots:
        if not root.exists():
            continue
        for path in image_paths(root):
            references.append((root, path))

    def inspect(reference: tuple[Path, Path]) -> tuple[str, str, int] | None:
        root, path = reference
        try:
            with Image.open(path) as source:
                perceptual = difference_hash(source)
            return (
                sha256_file(path),
                f"{root.name}/{path.relative_to(root).as_posix()}",
                perceptual,
            )
        except (UnidentifiedImageError, OSError, ValueError):
            return None

    with ThreadPoolExecutor(max_workers=8) as executor:
        inspected = [item for item in executor.map(inspect, references) if item is not None]
    exact = {item[0] for item in inspected}
    perceptual = [(item[1], item[2]) for item in inspected]
    return exact, perceptual


def audit_tomato_dataset(
    dataset_root: Path,
    provenance: dict[str, Any],
    reference_roots: list[Path],
    near_duplicate_distance: int,
) -> tuple[dict[str, Any], dict[str, Any]]:
    mappings = provenance["documentedClassFolders"]
    samples: list[dict[str, Any]] = []
    corrupt: list[str] = []
    ignored_unsupported: list[str] = []
    formats: Counter[str] = Counter()
    dimensions: Counter[str] = Counter()
    for path in image_paths(dataset_root):
        relative = path.relative_to(dataset_root).as_posix()
        mapping = class_for_path(path.relative_to(dataset_root), mappings)
        if mapping is None:
            ignored_unsupported.append(relative)
            continue
        try:
            with Image.open(path) as source:
                source.load()
                image = source.convert("RGB")
            digest = sha256_file(path)
            relative_digest = hashlib.sha256(relative.encode("utf-8")).hexdigest()
            samples.append(
                {
                    "sampleId": f"tomato-pakistan-v2-{digest[:12]}-{relative_digest[:8]}",
                    "imagePath": relative,
                    "source": provenance["source"],
                    "cropCode": "TOMATO",
                    "groundTruthClass": mapping["className"],
                    "groundTruthDiseaseCode": mapping["diseaseCode"],
                    "annotationSource": provenance["annotationSource"],
                    "provenanceReference": provenance["doi"],
                    "splitRole": "INDEPENDENT_FIELD_VALIDATION",
                    "sha256": digest,
                    "differenceHash": f"{difference_hash(image):016x}",
                    "width": image.width,
                    "height": image.height,
                    "format": path.suffix.lower(),
                    "imageQuality": image_quality(image),
                    "eligible": True,
                    "exclusionReason": None,
                }
            )
            formats[path.suffix.lower()] += 1
            dimensions[f"{image.width}x{image.height}"] += 1
        except (UnidentifiedImageError, OSError, ValueError):
            corrupt.append(relative)

    exact_reference, perceptual_reference = _reference_hashes(reference_roots)
    within_near_duplicates: list[dict[str, Any]] = []
    for index, left in enumerate(samples):
        left_hash = int(left["differenceHash"], 16)
        for right in samples[index + 1 :]:
            distance = hamming_distance(left_hash, int(right["differenceHash"], 16))
            if distance <= near_duplicate_distance:
                within_near_duplicates.append(
                    {
                        "leftSampleId": left["sampleId"],
                        "rightSampleId": right["sampleId"],
                        "distance": distance,
                    }
                )
    seen_exact: dict[str, str] = {}
    exact_duplicate_groups: dict[str, list[str]] = {}
    cross_exact: list[dict[str, str]] = []
    cross_near: list[dict[str, Any]] = []
    for sample in samples:
        prior = seen_exact.get(sample["sha256"])
        if prior:
            sample["eligible"] = False
            sample["exclusionReason"] = "WITHIN_DATASET_EXACT_DUPLICATE"
            exact_duplicate_groups.setdefault(sample["sha256"], [prior]).append(sample["sampleId"])
        else:
            seen_exact[sample["sha256"]] = sample["sampleId"]
        if sample["sha256"] in exact_reference:
            sample["eligible"] = False
            sample["exclusionReason"] = "DEVELOPMENT_DATA_EXACT_OVERLAP"
            cross_exact.append({"sampleId": sample["sampleId"], "sha256": sample["sha256"]})
            continue
        sample_hash = int(sample["differenceHash"], 16)
        for reference, reference_hash in perceptual_reference:
            distance = hamming_distance(sample_hash, reference_hash)
            if distance <= near_duplicate_distance:
                sample["eligible"] = False
                sample["exclusionReason"] = "DEVELOPMENT_DATA_NEAR_OVERLAP"
                cross_near.append(
                    {"sampleId": sample["sampleId"], "reference": reference, "distance": distance}
                )
                break

    eligible = [sample for sample in samples if sample["eligible"]]
    manifest = {
        "schemaVersion": 1,
        "createdOn": date.today().isoformat(),
        "frozenBeforeInference": True,
        "dataset": provenance,
        "samples": samples,
    }
    integrity = {
        "totalTargetClassFiles": len(samples) + len(corrupt),
        "readableTargetClassImages": len(samples),
        "eligibleUniqueImages": len(eligible),
        "imagesPerClass": dict(sorted(Counter(s["groundTruthClass"] for s in samples).items())),
        "eligiblePerClass": dict(sorted(Counter(s["groundTruthClass"] for s in eligible).items())),
        "formats": dict(sorted(formats.items())),
        "dimensions": dict(sorted(dimensions.items())),
        "corruptImages": corrupt,
        "unsupportedClassImagesNotEvaluated": len(ignored_unsupported),
        "annotationCompleteForEvaluatedImages": all(s["groundTruthClass"] for s in samples),
        "withinDatasetExactDuplicateGroups": list(exact_duplicate_groups.values()),
        "withinDatasetNearDuplicateThreshold": near_duplicate_distance,
        "withinDatasetNearDuplicatePairs": within_near_duplicates,
        "crossDatasetExactOverlaps": cross_exact,
        "crossDatasetNearOverlapThreshold": near_duplicate_distance,
        "crossDatasetNearOverlaps": cross_near,
        "referenceImagesChecked": len(perceptual_reference),
    }
    return manifest, integrity


def freeze_manifest(path: Path, manifest: dict[str, Any]) -> str:
    write_json(path, manifest)
    fingerprint = sha256_file(path)
    path.with_suffix(path.suffix + ".sha256").write_text(
        f"{fingerprint}  {path.name}\n", encoding="utf-8"
    )
    return fingerprint


def verify_frozen_manifest(path: Path) -> str:
    checksum_path = path.with_suffix(path.suffix + ".sha256")
    expected = checksum_path.read_text(encoding="utf-8").split()[0]
    actual = sha256_file(path)
    if actual != expected:
        raise ValueError("TOMATO_VALIDATION_BLOCKED_FROZEN_MANIFEST_CHANGED")
    return actual


def evaluate_tomato(
    samples: list[dict[str, Any]],
    model_path: Path,
    metadata_path: Path,
    confidence_threshold: float,
    expected_model_name: str = "agrisense-disease-model",
    expected_model_version: str = "v2-candidate",
    expected_model_checksum: str = V2_CANDIDATE_SHA256,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    import torch

    if sha256_file(model_path) != expected_model_checksum:
        raise ValueError("TOMATO_VALIDATION_BLOCKED_MODEL_CHANGED")
    metadata = load_and_validate_metadata(
        metadata_path, model_path, require_production_approval=False
    )
    if (
        metadata["modelName"] != expected_model_name
        or metadata["modelVersion"] != expected_model_version
    ):
        raise ValueError("TOMATO_VALIDATION_BLOCKED_MODEL_IDENTITY_CHANGED")
    if (
        metadata.get("predictionPolicy") != "crop-masked"
        or metadata.get("productionApproved") is not False
    ):
        raise ValueError("PROMPT_008F_BLOCKED_V2_CANDIDATE_METADATA_CHANGED")
    classes = [str(item["className"]) for item in metadata["classes"]]
    class_crops = {str(item["className"]): str(item["cropCode"]) for item in metadata["classes"]}
    tomato_classes = [name for name in classes if class_crops[name] == "TOMATO"]
    model = torch.jit.load(str(model_path), map_location="cpu")
    model.eval()
    results: list[dict[str, Any]] = []
    dataset_root = Path(samples[0]["_datasetRoot"])
    with torch.inference_mode():
        for sample in samples:
            with Image.open(dataset_root / sample["imagePath"]) as source:
                tensor = preprocess_for_torch(source.convert("RGB"), metadata["input"], "cpu")
            probabilities = torch.softmax(model(tensor)[0], dim=0).tolist()
            global_index = max(range(len(classes)), key=probabilities.__getitem__)
            eligible_indices = [classes.index(name) for name in tomato_classes]
            predicted_index = max(eligible_indices, key=probabilities.__getitem__)
            confidence = probabilities[predicted_index] / sum(
                probabilities[i] for i in eligible_indices
            )
            predicted = classes[predicted_index]
            global_predicted = classes[global_index]
            results.append(
                {
                    "sampleId": sample["sampleId"],
                    "groundTruthClass": sample["groundTruthClass"],
                    "predictedClass": predicted,
                    "confidence": round(float(confidence), 6),
                    "correct": predicted == sample["groundTruthClass"],
                    "lowConfidence": confidence < confidence_threshold,
                    "highConfidenceError": confidence >= confidence_threshold
                    and predicted != sample["groundTruthClass"],
                    "cropMatch": True,
                    "rawGlobalPredictedClass": global_predicted,
                    "rawGlobalCropMatch": class_crops[global_predicted] == "TOMATO",
                    "rejectionStatus": None,
                    "errorCause": None if predicted == sample["groundTruthClass"] else "UNKNOWN",
                }
            )
    metrics = field_metrics(results, tomato_classes, classes)
    metrics.update(
        {
            "lowConfidenceThreshold": confidence_threshold,
            "lowConfidenceCount": sum(r["lowConfidence"] for r in results),
            "lowConfidenceRate": round(sum(r["lowConfidence"] for r in results) / len(results), 6),
            "highConfidenceErrorCount": sum(r["highConfidenceError"] for r in results),
            "highConfidenceErrorRate": round(
                sum(r["highConfidenceError"] for r in results) / len(results), 6
            ),
            "rejectionCount": 0,
            "rejectionRate": 0.0,
            "cropMismatchCount": 0,
            "cropMismatchRate": 0.0,
            "rawGlobalCropMismatchCount": sum(not r["rawGlobalCropMatch"] for r in results),
            "rawGlobalCropMismatchRate": round(
                sum(not r["rawGlobalCropMatch"] for r in results) / len(results), 6
            ),
            "predictionPolicy": "crop-masked",
        }
    )
    return results, metrics


def summarize_confidence(results: list[dict[str, Any]]) -> dict[str, Any]:
    def values(correct: bool) -> dict[str, float | int | None]:
        items = [float(r["confidence"]) for r in results if bool(r["correct"]) is correct]
        if not items:
            return {"count": 0, "minimum": None, "maximum": None, "mean": None, "median": None}
        return {
            "count": len(items),
            "minimum": round(min(items), 6),
            "maximum": round(max(items), 6),
            "mean": round(statistics.mean(items), 6),
            "median": round(statistics.median(items), 6),
        }

    return {"correct": values(True), "incorrect": values(False)}


def main() -> None:
    parser = argparse.ArgumentParser(description="Prompt 008F evidence-only review tooling")
    sub = parser.add_subparsers(dest="command", required=True)
    review = sub.add_parser("human-review")
    review.add_argument("--manifest", type=Path, required=True)
    review.add_argument("--results", type=Path, required=True)
    review.add_argument("--dataset-reference", required=True)
    review.add_argument("--output", type=Path, required=True)

    audit = sub.add_parser("audit-tomato")
    audit.add_argument("--dataset-root", type=Path, required=True)
    audit.add_argument("--provenance", type=Path, required=True)
    audit.add_argument("--reference-root", type=Path, action="append", default=[])
    audit.add_argument("--output", type=Path, required=True)
    audit.add_argument("--near-duplicate-distance", type=int, default=4)

    evaluate = sub.add_parser("evaluate-tomato")
    evaluate.add_argument("--dataset-root", type=Path, required=True)
    evaluate.add_argument("--manifest", type=Path, required=True)
    evaluate.add_argument("--model", type=Path, required=True)
    evaluate.add_argument("--metadata", type=Path, required=True)
    evaluate.add_argument("--output", type=Path, required=True)
    evaluate.add_argument("--confidence-threshold", type=float, default=0.7)
    evaluate.add_argument("--expected-model-name", default="agrisense-disease-model")
    evaluate.add_argument("--expected-model-version", default="v2-candidate")
    evaluate.add_argument("--expected-checksum", default=V2_CANDIDATE_SHA256)
    args = parser.parse_args()

    if args.command == "human-review":
        document = build_human_review_manifest(
            json.loads(args.manifest.read_text(encoding="utf-8")),
            json.loads(args.results.read_text(encoding="utf-8")),
            dataset_reference=args.dataset_reference,
        )
        write_json(args.output, document)
        print(json.dumps({"reviewErrors": len(document["errors"]), "status": "PENDING"}))
        return
    if args.command == "audit-tomato":
        provenance = json.loads(args.provenance.read_text(encoding="utf-8"))
        manifest, integrity = audit_tomato_dataset(
            args.dataset_root, provenance, args.reference_root, args.near_duplicate_distance
        )
        fingerprint = freeze_manifest(
            args.output / "tomato-field-validation-manifest.json", manifest
        )
        write_json(args.output / "tomato-field-integrity.json", integrity)
        print(json.dumps({"manifestSha256": fingerprint, **integrity}))
        return

    fingerprint = verify_frozen_manifest(args.manifest)
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    samples = []
    for sample in manifest["samples"]:
        if sample["eligible"]:
            samples.append({**sample, "_datasetRoot": str(args.dataset_root)})
    results, metrics = evaluate_tomato(
        samples,
        args.model,
        args.metadata,
        args.confidence_threshold,
        args.expected_model_name,
        args.expected_model_version,
        args.expected_checksum,
    )
    metrics["confidence"] = summarize_confidence(results)
    args.output.mkdir(parents=True, exist_ok=True)
    write_json(args.output / "tomato-field-validation-results.json", results)
    write_json(
        args.output / "tomato-field-validation-metrics.json",
        {
            "schemaVersion": 1,
            "frozenManifestSha256": fingerprint,
            "model": {
                "name": args.expected_model_name,
                "version": args.expected_model_version,
                "sha256": args.expected_checksum,
                "productionApproved": False,
            },
            "metrics": metrics,
        },
    )
    write_json(
        args.output / "tomato-field-misclassifications.json",
        [result for result in results if not result["correct"]],
    )
    write_json(args.output / "tomato-field-confusion-matrix.json", metrics["confusionMatrix"])
    summary = (
        "# Prompt 008F Tomato Field Validation\n\n"
        f"- Frozen manifest: `{fingerprint}`\n"
        f"- Frozen model: `{args.expected_checksum}`\n"
        f"- Images: {metrics['sampleCount']}\n"
        f"- Accuracy: {metrics['accuracy']:.6f}\n"
        f"- Macro F1: {metrics['macroF1']:.6f}\n"
        "- Production status: AWAITING_HUMAN_PRODUCTION_ACCEPTANCE\n\n"
        "No training, tuning, threshold change, class remapping, or production promotion was "
        "performed.\n"
    )
    (args.output / "tomato-field-validation-summary.md").write_text(summary, encoding="utf-8")
    print(json.dumps({"sampleCount": metrics["sampleCount"], "macroF1": metrics["macroF1"]}))


if __name__ == "__main__":
    main()
