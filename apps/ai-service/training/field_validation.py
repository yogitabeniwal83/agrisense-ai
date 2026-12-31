import argparse
import hashlib
import json
import statistics
from collections import Counter
from datetime import date
from pathlib import Path
from typing import Any, Iterable

from PIL import Image, UnidentifiedImageError

from app.disease.image import image_quality
from app.disease.metadata import load_and_validate_metadata
from app.disease.preprocessing import preprocess_for_torch


IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp"}
POTATO_CLASSES = {
    "Healthy": "Potato___healthy",
    "Late Blight": "Potato___Late_blight",
}


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def difference_hash(image: Image.Image, size: int = 8) -> int:
    grayscale = image.convert("L").resize((size + 1, size))
    pixels = list(grayscale.getdata())
    bits = 0
    for row in range(size):
        offset = row * (size + 1)
        for column in range(size):
            bits = (bits << 1) | int(pixels[offset + column] > pixels[offset + column + 1])
    return bits


def hamming_distance(left: int, right: int) -> int:
    return (left ^ right).bit_count()


def image_paths(root: Path) -> list[Path]:
    return sorted(
        path for path in root.rglob("*") if path.is_file() and path.suffix.lower() in IMAGE_SUFFIXES
    )


def duplicate_groups(values: Iterable[tuple[str, str]]) -> list[dict[str, object]]:
    grouped: dict[str, list[str]] = {}
    for identifier, value in values:
        grouped.setdefault(value, []).append(identifier)
    return [
        {"sha256": value, "sampleIds": identifiers}
        for value, identifiers in sorted(grouped.items())
        if len(identifiers) > 1
    ]


def near_duplicate_pairs(
    hashes: list[tuple[str, int]], maximum_distance: int
) -> list[dict[str, object]]:
    pairs: list[dict[str, object]] = []
    for index, (left_id, left_hash) in enumerate(hashes):
        for right_id, right_hash in hashes[index + 1 :]:
            distance = hamming_distance(left_hash, right_hash)
            if distance <= maximum_distance:
                pairs.append({"left": left_id, "right": right_id, "distance": distance})
    return pairs


def build_manifest(
    dataset_root: Path, provenance: dict[str, object]
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    samples: list[dict[str, Any]] = []
    corrupt: list[str] = []
    formats: Counter[str] = Counter()
    dimensions: Counter[str] = Counter()
    for path in image_paths(dataset_root):
        relative = path.relative_to(dataset_root).as_posix()
        class_name = POTATO_CLASSES.get(path.parent.name)
        if class_name is None:
            continue
        try:
            with Image.open(path) as source:
                source.load()
                image = source.convert("RGB")
            digest = sha256_file(path)
            reference_digest = hashlib.sha256(relative.encode("utf-8")).hexdigest()
            sample_id = f"potato-local-v2-{digest[:12]}-{reference_digest[:8]}"
            quality = image_quality(image)
            formats[path.suffix.lower()] += 1
            dimensions[f"{image.width}x{image.height}"] += 1
            samples.append(
                {
                    "sampleId": sample_id,
                    "imagePath": relative,
                    "cropCode": "POTATO",
                    "groundTruthDiseaseCode": (
                        "HEALTHY" if class_name.endswith("healthy") else "POTATO_LATE_BLIGHT"
                    ),
                    "groundTruthClass": class_name,
                    "annotationSource": provenance["groundTruthSource"],
                    "datasetSource": provenance["source"],
                    "licenseReference": provenance["licenseReference"],
                    "captureType": "real potato farm; high-resolution camera or smartphone",
                    "sha256": digest,
                    "differenceHash": f"{difference_hash(image):016x}",
                    "width": image.width,
                    "height": image.height,
                    "format": path.suffix.lower(),
                    "imageQuality": quality,
                }
            )
        except (UnidentifiedImageError, OSError, ValueError):
            corrupt.append(relative)
    duplicates = duplicate_groups((sample["sampleId"], sample["sha256"]) for sample in samples)
    integrity = {
        "totalFiles": len(samples) + len(corrupt),
        "readableImages": len(samples),
        "corruptImages": corrupt,
        "formats": dict(sorted(formats.items())),
        "dimensions": dict(sorted(dimensions.items())),
        "imagesPerClass": dict(sorted(Counter(s["groundTruthClass"] for s in samples).items())),
        "exactDuplicateGroups": duplicates,
    }
    return samples, integrity


def load_plantvillage_hashes(root: Path) -> tuple[set[str], list[tuple[str, int]]]:
    exact: set[str] = set()
    perceptual: list[tuple[str, int]] = []
    for path in image_paths(root):
        exact.add(sha256_file(path))
        try:
            with Image.open(path) as source:
                perceptual.append((path.relative_to(root).as_posix(), difference_hash(source)))
        except (UnidentifiedImageError, OSError, ValueError):
            continue
    return exact, perceptual


def cross_dataset_leakage(
    samples: list[dict[str, Any]], plantvillage_root: Path, maximum_distance: int
) -> dict[str, Any]:
    exact, perceptual = load_plantvillage_hashes(plantvillage_root)
    exact_matches = [sample["sampleId"] for sample in samples if sample["sha256"] in exact]
    near_matches: list[dict[str, object]] = []
    for sample in samples:
        field_hash = int(sample["differenceHash"], 16)
        for reference, reference_hash in perceptual:
            distance = hamming_distance(field_hash, reference_hash)
            if distance <= maximum_distance:
                near_matches.append(
                    {
                        "sampleId": sample["sampleId"],
                        "plantVillageReference": reference,
                        "distance": distance,
                    }
                )
    return {
        "plantVillageImagesChecked": len(perceptual),
        "exactMatches": exact_matches,
        "nearMatchThreshold": maximum_distance,
        "nearMatches": near_matches,
    }


def field_metrics(
    results: list[dict[str, Any]], evaluated_classes: list[str], all_classes: list[str]
) -> dict[str, Any]:
    matrix = [[0 for _ in all_classes] for _ in evaluated_classes]
    truth_index = {name: index for index, name in enumerate(evaluated_classes)}
    prediction_index = {name: index for index, name in enumerate(all_classes)}
    for result in results:
        matrix[truth_index[result["groundTruthClass"]]][prediction_index[result["predictedClass"]]] += 1
    per_class: dict[str, dict[str, float | int]] = {}
    for class_name in evaluated_classes:
        row = truth_index[class_name]
        column = prediction_index[class_name]
        true_positive = matrix[row][column]
        false_negative = sum(matrix[row]) - true_positive
        false_positive = sum(matrix[index][column] for index in range(len(evaluated_classes))) - true_positive
        precision = true_positive / (true_positive + false_positive) if true_positive + false_positive else 0.0
        recall = true_positive / (true_positive + false_negative) if true_positive + false_negative else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        per_class[class_name] = {
            "precision": round(precision, 6),
            "recall": round(recall, 6),
            "f1": round(f1, 6),
            "support": sum(matrix[row]),
        }
    accuracy = sum(result["correct"] for result in results) / len(results)
    precision_values = [float(value["precision"]) for value in per_class.values()]
    recall_values = [float(value["recall"]) for value in per_class.values()]
    f1_values = [float(value["f1"]) for value in per_class.values()]
    correct_confidences = [result["confidence"] for result in results if result["correct"]]
    incorrect_confidences = [result["confidence"] for result in results if not result["correct"]]
    return {
        "sampleCount": len(results),
        "accuracy": round(accuracy, 6),
        "macroPrecision": round(statistics.mean(precision_values), 6),
        "macroRecall": round(statistics.mean(recall_values), 6),
        "macroF1": round(statistics.mean(f1_values), 6),
        "perClass": per_class,
        "confusionMatrix": {
            "groundTruthLabels": evaluated_classes,
            "predictionLabels": all_classes,
            "values": matrix,
        },
        "confidence": {
            "correct": summarize(correct_confidences),
            "incorrect": summarize(incorrect_confidences),
        },
    }


def summarize(values: list[float]) -> dict[str, float | int | None]:
    if not values:
        return {"count": 0, "minimum": None, "maximum": None, "mean": None, "median": None}
    return {
        "count": len(values),
        "minimum": round(min(values), 6),
        "maximum": round(max(values), 6),
        "mean": round(statistics.mean(values), 6),
        "median": round(statistics.median(values), 6),
    }


def evaluate(
    samples: list[dict[str, Any]],
    dataset_root: Path,
    model_path: Path,
    metadata_path: Path,
    confidence_threshold: float,
    require_production_approval: bool = True,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    import torch

    metadata = load_and_validate_metadata(
        metadata_path,
        model_path,
        require_production_approval=require_production_approval,
    )
    model = torch.jit.load(str(model_path), map_location="cpu")
    model.eval()
    classes = [str(item["className"]) for item in metadata["classes"]]
    class_crops = {str(item["className"]): str(item["cropCode"]) for item in metadata["classes"]}
    prediction_policy = str(metadata.get("predictionPolicy", "global-crop-match"))
    unique_by_sha: dict[str, dict[str, Any]] = {}
    for sample in samples:
        unique_by_sha.setdefault(sample["sha256"], sample)
    results: list[dict[str, Any]] = []
    with torch.inference_mode():
        for sample in unique_by_sha.values():
            with Image.open(dataset_root / sample["imagePath"]) as source:
                image = source.convert("RGB")
            tensor = preprocess_for_torch(image, metadata["input"], "cpu")
            logits = model(tensor)[0]
            probabilities = torch.softmax(logits, dim=0).tolist()
            global_index = max(range(len(probabilities)), key=probabilities.__getitem__)
            eligible = [
                index
                for index, class_name in enumerate(classes)
                if class_crops[class_name] == sample["cropCode"]
            ]
            predicted_index = (
                max(eligible, key=probabilities.__getitem__)
                if prediction_policy == "crop-masked"
                else global_index
            )
            predicted_class = classes[predicted_index]
            denominator = sum(probabilities[index] for index in eligible)
            confidence = float(probabilities[predicted_index])
            if prediction_policy == "crop-masked":
                confidence /= denominator
            acceptable = bool(sample["imageQuality"]["acceptable"])
            crop_match = class_crops[predicted_class] == sample["cropCode"]
            global_class = classes[global_index]
            result = {
                "sampleId": sample["sampleId"],
                "groundTruthClass": sample["groundTruthClass"],
                "predictedClass": predicted_class,
                "confidence": round(confidence, 6),
                "correct": predicted_class == sample["groundTruthClass"],
                "cropMatch": crop_match,
                "rawGlobalPredictedClass": global_class,
                "rawGlobalCropMatch": class_crops[global_class] == sample["cropCode"],
                "lowConfidence": confidence < confidence_threshold,
                "rejectedByImageQuality": not acceptable,
                "rejectionStatus": (
                    "IMAGE_QUALITY_REJECTED"
                    if not acceptable
                    else "CROP_MISMATCH"
                    if not crop_match
                    else None
                ),
                "imageQualityReasons": sample["imageQuality"]["reasons"],
            }
            results.append(result)
    metrics = field_metrics(results, sorted(POTATO_CLASSES.values()), classes)
    metrics["lowConfidenceThreshold"] = confidence_threshold
    metrics["lowConfidenceCount"] = sum(result["lowConfidence"] for result in results)
    metrics["lowConfidenceRate"] = round(metrics["lowConfidenceCount"] / len(results), 6)
    metrics["imageQualityRejectionCount"] = sum(
        result["rejectedByImageQuality"] for result in results
    )
    metrics["imageQualityRejectionRate"] = round(
        metrics["imageQualityRejectionCount"] / len(results), 6
    )
    metrics["rejectionCount"] = sum(result["rejectionStatus"] is not None for result in results)
    metrics["rejectionRate"] = round(metrics["rejectionCount"] / len(results), 6)
    metrics["cropMismatchCount"] = sum(not result["cropMatch"] for result in results)
    metrics["cropMismatchRate"] = round(metrics["cropMismatchCount"] / len(results), 6)
    metrics["rawGlobalCropMismatchCount"] = sum(
        not result["rawGlobalCropMatch"] for result in results
    )
    metrics["rawGlobalCropMismatchRate"] = round(
        metrics["rawGlobalCropMismatchCount"] / len(results), 6
    )
    metrics["predictionPolicy"] = prediction_policy
    return results, metrics


def write_outputs(
    output_root: Path,
    provenance: dict[str, Any],
    samples: list[dict[str, Any]],
    integrity: dict[str, Any],
    leakage: dict[str, Any],
    results: list[dict[str, Any]],
    metrics: dict[str, Any],
    baseline: dict[str, Any],
    model_checksum: str,
    model_metadata: dict[str, Any],
) -> None:
    output_root.mkdir(parents=True, exist_ok=True)
    eligible_ids = {result["sampleId"] for result in results}
    manifest = {
        "schemaVersion": 1,
        "createdOn": date.today().isoformat(),
        "dataset": provenance,
        "integrity": integrity,
        "leakage": leakage,
        "samples": samples,
    }
    misclassified = [result for result in results if not result["correct"]]
    baseline_metrics = baseline.get("metrics", baseline)
    comparison = {
        "baseline": {
            key: baseline_metrics[key]
            for key in ("accuracy", "macroPrecision", "macroRecall", "macroF1")
        },
        "fieldValidation": {
            key: metrics[key]
            for key in ("accuracy", "macroPrecision", "macroRecall", "macroF1")
        },
        "difference": {
            key: round(metrics[key] - baseline_metrics[key], 6)
            for key in ("accuracy", "macroPrecision", "macroRecall", "macroF1")
        },
    }
    metrics_document = {
        "schemaVersion": 1,
        "model": {
            "name": model_metadata["modelName"],
            "version": model_metadata["modelVersion"],
            "sha256": model_checksum,
            "frozen": True,
            "productionApproved": model_metadata["productionApproved"],
            "predictionPolicy": model_metadata.get(
                "predictionPolicy", "global-crop-match"
            ),
        },
        "eligibleEvaluatedImages": len(eligible_ids),
        "metrics": metrics,
        "domainShift": comparison,
        "fieldDeploymentCriteriaStatus": "FIELD_DEPLOYMENT_CRITERIA_NOT_YET_APPROVED",
    }
    documents = {
        "field-validation-manifest.json": manifest,
        "field-validation-results.json": results,
        "field-validation-metrics.json": metrics_document,
        "field-confusion-matrix.json": metrics["confusionMatrix"],
        "field-misclassifications.json": misclassified,
    }
    for name, document in documents.items():
        (output_root / name).write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")
    summary = [
        f"# Disease Model {model_metadata['modelVersion']} Independent Field Validation",
        "",
        f"- Dataset: {provenance['name']} ({provenance['version']})",
        f"- Eligible unique images: {len(results)}",
        f"- Accuracy: {metrics['accuracy']:.6f}",
        f"- Macro precision: {metrics['macroPrecision']:.6f}",
        f"- Macro recall: {metrics['macroRecall']:.6f}",
        f"- Macro F1: {metrics['macroF1']:.6f}",
        f"- Low-confidence rate: {metrics['lowConfidenceRate']:.6f}",
        f"- Runtime rejection rate: {metrics['rejectionRate']:.6f}",
        f"- Image-quality rejection rate: {metrics['imageQualityRejectionRate']:.6f}",
        f"- Baseline Macro F1: {baseline_metrics['macroF1']:.6f}",
        f"- Macro F1 difference: {comparison['difference']['macroF1']:.6f}",
        "- Field deployment criteria: FIELD_DEPLOYMENT_CRITERIA_NOT_YET_APPROVED",
        "",
        "This evidence-gathering run did not train, fine-tune, re-export, or tune the frozen model.",
    ]
    (output_root / "field-validation-summary.md").write_text("\n".join(summary) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate a frozen disease model on field images")
    parser.add_argument("--dataset-root", type=Path, required=True)
    parser.add_argument("--provenance", type=Path, required=True)
    parser.add_argument("--plantvillage-root", type=Path, required=True)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--metadata", type=Path, required=True)
    parser.add_argument("--baseline-metrics", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--confidence-threshold", type=float, default=0.7)
    parser.add_argument("--near-duplicate-distance", type=int, default=4)
    parser.add_argument("--expected-model-name", default="agrisense-disease-model")
    parser.add_argument("--expected-model-version", default="v1")
    parser.add_argument(
        "--expected-checksum",
        default="212f8ddeac5181a21f55d43ea052fa8d6d9a07c494dc3f739ee89ef4246da28c",
    )
    parser.add_argument("--allow-unapproved", action="store_true")
    args = parser.parse_args()
    provenance = json.loads(args.provenance.read_text(encoding="utf-8"))
    baseline = json.loads(args.baseline_metrics.read_text(encoding="utf-8"))
    model_checksum = sha256_file(args.model)
    metadata = load_and_validate_metadata(
        args.metadata,
        args.model,
        require_production_approval=not args.allow_unapproved,
    )
    if model_checksum != args.expected_checksum:
        raise ValueError("FIELD_VALIDATION_BLOCKED_MODEL_BASELINE_CHANGED")
    if (
        metadata["modelName"] != args.expected_model_name
        or metadata["modelVersion"] != args.expected_model_version
    ):
        raise ValueError("FIELD_VALIDATION_BLOCKED_MODEL_BASELINE_CHANGED")
    samples, integrity = build_manifest(args.dataset_root, provenance)
    within_near = near_duplicate_pairs(
        [(sample["sampleId"], int(sample["differenceHash"], 16)) for sample in samples],
        args.near_duplicate_distance,
    )
    integrity["nearDuplicateThreshold"] = args.near_duplicate_distance
    integrity["nearDuplicatePairs"] = within_near
    leakage = cross_dataset_leakage(samples, args.plantvillage_root, args.near_duplicate_distance)
    if leakage["exactMatches"] or leakage["nearMatches"]:
        overlap = set(leakage["exactMatches"])
        overlap.update(match["sampleId"] for match in leakage["nearMatches"])
        samples = [sample for sample in samples if sample["sampleId"] not in overlap]
    results, metrics = evaluate(
        samples,
        args.dataset_root,
        args.model,
        args.metadata,
        args.confidence_threshold,
        require_production_approval=not args.allow_unapproved,
    )
    write_outputs(
        args.output,
        provenance,
        samples,
        integrity,
        leakage,
        results,
        metrics,
        baseline,
        model_checksum,
        metadata,
    )
    print(
        json.dumps(
            {
                "eligibleImages": len(results),
                "accuracy": metrics["accuracy"],
                "macroF1": metrics["macroF1"],
                "crossDatasetExactMatches": len(leakage["exactMatches"]),
                "crossDatasetNearMatches": len(leakage["nearMatches"]),
            }
        )
    )


if __name__ == "__main__":
    main()
