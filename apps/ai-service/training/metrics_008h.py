"""Prompt 008H development metrics separated by crop and field source."""

from __future__ import annotations

from statistics import median
from typing import Any

from training.manifest import Sample
from training.metrics import classification_metrics
from training.prompt_008h import source_for


def _subset_metrics(
    indexes: list[int],
    truth: list[int],
    predicted: list[int],
    probabilities: list[list[float]],
    class_names: list[str],
    included_classes: list[str],
) -> dict[str, Any]:
    global_to_local = {class_names.index(name): index for index, name in enumerate(included_classes)}
    local_truth = [global_to_local[truth[index]] for index in indexes]
    local_predicted = [global_to_local[predicted[index]] for index in indexes]
    local_probabilities = [
        [probabilities[index][class_names.index(name)] for name in included_classes]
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


def multi_crop_metrics(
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
        raise ValueError("Prompt 008H evaluation inputs are not aligned")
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

    per_crop: dict[str, dict[str, Any]] = {}
    field_per_crop: dict[str, dict[str, Any]] = {}
    for crop in ("TOMATO", "POTATO"):
        included = [name for name in class_names if class_crops[name] == crop]
        crop_indexes = [index for index, sample in enumerate(samples) if sample.crop_code == crop]
        field_indexes = [
            index
            for index in crop_indexes
            if source_for(samples[index].relative_path).endswith("field")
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
    balanced = sum(float(per_crop[crop]["macroF1"]) for crop in per_crop) / 2
    balanced_field = sum(
        float(field_per_crop[crop]["macroF1"]) for crop in field_per_crop
    ) / 2
    return {
        "overall": overall,
        "perCrop": per_crop,
        "fieldPerCrop": field_per_crop,
        "balancedCropMacroF1": round(balanced, 6),
        "balancedFieldCropMacroF1": round(balanced_field, 6),
    }
