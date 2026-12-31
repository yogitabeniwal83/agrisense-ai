"""Prompt 008J development metrics split by crop and reviewed source."""

from __future__ import annotations

from statistics import median
from typing import Any

from training.manifest import Sample
from training.metrics import classification_metrics
from training.prompt_008j import source_for


def _subset_metrics(
    indexes: list[int],
    truth: list[int],
    predicted: list[int],
    probabilities: list[list[float]],
    class_names: list[str],
    included_classes: list[str],
) -> dict[str, Any]:
    if not indexes:
        raise ValueError("Prompt 008J metric subset is empty")
    global_indexes = [class_names.index(name) for name in included_classes]
    global_to_local = {value: index for index, value in enumerate(global_indexes)}
    local_truth = [global_to_local[truth[index]] for index in indexes]
    local_predicted = [global_to_local[predicted[index]] for index in indexes]
    local_probabilities = [
        [probabilities[index][global_index] for global_index in global_indexes]
        for index in indexes
    ]
    result = classification_metrics(
        local_truth, local_predicted, included_classes, local_probabilities
    )
    confidences = [max(row) for row in local_probabilities]
    result["lowConfidenceThreshold"] = 0.7
    result["lowConfidenceCount"] = sum(value < 0.7 for value in confidences)
    result["lowConfidenceRate"] = round(
        int(result["lowConfidenceCount"]) / len(confidences), 6
    )
    result["confidenceDistribution"] = {
        "minimum": round(min(confidences), 6),
        "maximum": round(max(confidences), 6),
        "mean": round(sum(confidences) / len(confidences), 6),
        "median": round(median(confidences), 6),
    }
    return result


def multi_source_metrics(
    truth: list[int],
    predicted: list[int],
    crop_aware_predicted: list[int],
    probabilities: list[list[float]],
    samples: list[Sample],
    class_names: list[str],
    class_crops: dict[str, str],
) -> dict[str, Any]:
    if not (
        len(truth)
        == len(predicted)
        == len(crop_aware_predicted)
        == len(probabilities)
        == len(samples)
    ):
        raise ValueError("Prompt 008J evaluation inputs are not aligned")
    overall = classification_metrics(truth, predicted, class_names, probabilities)
    overall["cropMismatchCount"] = sum(
        class_crops[class_names[actual]] != class_crops[class_names[prediction]]
        for actual, prediction in zip(truth, predicted)
    )
    overall["cropMismatchRate"] = round(
        int(overall["cropMismatchCount"]) / len(truth), 6
    )
    overall["cropAware"] = classification_metrics(
        truth, crop_aware_predicted, class_names, probabilities
    )
    raw_confidences = [max(row) for row in probabilities]
    overall["lowConfidenceThreshold"] = 0.7
    overall["lowConfidenceCount"] = sum(value < 0.7 for value in raw_confidences)
    overall["lowConfidenceRate"] = round(
        int(overall["lowConfidenceCount"]) / len(raw_confidences), 6
    )
    overall["confidenceDistribution"] = {
        "minimum": round(min(raw_confidences), 6),
        "maximum": round(max(raw_confidences), 6),
        "mean": round(sum(raw_confidences) / len(raw_confidences), 6),
        "median": round(median(raw_confidences), 6),
    }

    per_crop: dict[str, dict[str, Any]] = {}
    field_per_crop: dict[str, dict[str, Any]] = {}
    per_source: dict[str, dict[str, Any]] = {}
    for crop in ("TOMATO", "POTATO"):
        included = [name for name in class_names if class_crops[name] == crop]
        crop_indexes = [
            index for index, sample in enumerate(samples) if sample.crop_code == crop
        ]
        field_indexes = [
            index
            for index in crop_indexes
            if source_for(samples[index].relative_path) != "plantvillage"
        ]
        per_crop[crop] = _subset_metrics(
            crop_indexes,
            truth,
            crop_aware_predicted,
            probabilities,
            class_names,
            included,
        )
        field_per_crop[crop] = _subset_metrics(
            field_indexes,
            truth,
            crop_aware_predicted,
            probabilities,
            class_names,
            included,
        )

    for source in sorted({source_for(sample.relative_path) for sample in samples}):
        indexes = [
            index
            for index, sample in enumerate(samples)
            if source_for(sample.relative_path) == source
        ]
        source_crop = samples[indexes[0]].crop_code
        if source == "plantvillage":
            for crop in ("TOMATO", "POTATO"):
                crop_indexes = [
                    index for index in indexes if samples[index].crop_code == crop
                ]
                included = [
                    name for name in class_names if class_crops[name] == crop
                ]
                per_source[f"plantvillage-{crop.lower()}"] = _subset_metrics(
                    crop_indexes,
                    truth,
                    crop_aware_predicted,
                    probabilities,
                    class_names,
                    included,
                )
        else:
            included = [
                name for name in class_names if class_crops[name] == source_crop
            ]
            per_source[source] = _subset_metrics(
                indexes,
                truth,
                crop_aware_predicted,
                probabilities,
                class_names,
                included,
            )

    balanced = sum(float(per_crop[crop]["macroF1"]) for crop in per_crop) / 2
    balanced_field = sum(
        float(field_per_crop[crop]["macroF1"]) for crop in field_per_crop
    ) / 2
    return {
        "overall": overall,
        "perCrop": per_crop,
        "fieldPerCrop": field_per_crop,
        "perSource": per_source,
        "balancedCropMacroF1": round(balanced, 6),
        "balancedFieldCropMacroF1": round(balanced_field, 6),
    }
