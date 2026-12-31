from typing import Any


def classification_metrics(
    y_true: list[int],
    y_pred: list[int],
    class_names: list[str],
    probabilities: list[list[float]] | None = None,
) -> dict[str, Any]:
    if not y_true or len(y_true) != len(y_pred):
        raise ValueError("Evaluation labels and predictions must be non-empty and aligned")
    size = len(class_names)
    matrix = [[0 for _ in range(size)] for _ in range(size)]
    for truth, predicted in zip(y_true, y_pred):
        if not 0 <= truth < size or not 0 <= predicted < size:
            raise ValueError("Evaluation class index is out of range")
        matrix[truth][predicted] += 1
    per_class: dict[str, dict[str, float | int]] = {}
    precisions: list[float] = []
    recalls: list[float] = []
    f1_values: list[float] = []
    for index, name in enumerate(class_names):
        true_positive = matrix[index][index]
        false_positive = sum(matrix[row][index] for row in range(size) if row != index)
        false_negative = sum(matrix[index][column] for column in range(size) if column != index)
        support = sum(matrix[index])
        precision = safe_divide(true_positive, true_positive + false_positive)
        recall = safe_divide(true_positive, true_positive + false_negative)
        f1 = safe_divide(2 * precision * recall, precision + recall)
        per_class[name] = {
            "precision": round(precision, 6),
            "recall": round(recall, 6),
            "f1": round(f1, 6),
            "support": support,
        }
        precisions.append(precision)
        recalls.append(recall)
        f1_values.append(f1)
    result: dict[str, Any] = {
        "sampleCount": len(y_true),
        "accuracy": round(sum(matrix[i][i] for i in range(size)) / len(y_true), 6),
        "macroPrecision": round(sum(precisions) / size, 6),
        "macroRecall": round(sum(recalls) / size, 6),
        "macroF1": round(sum(f1_values) / size, 6),
        "perClass": per_class,
        "confusionMatrix": {"labels": class_names, "values": matrix},
    }
    if probabilities is not None:
        if len(probabilities) != len(y_true) or any(len(row) != size for row in probabilities):
            raise ValueError("Evaluation probabilities are not aligned with classes")
        top_k = min(3, size)
        matches = 0
        confidences: list[float] = []
        for truth, row in zip(y_true, probabilities):
            ranked = sorted(range(size), key=row.__getitem__, reverse=True)
            matches += int(truth in ranked[:top_k])
            confidences.append(max(row))
        result["topK"] = top_k
        result["topKAccuracy"] = round(matches / len(y_true), 6)
        result["confidence"] = {
            "minimum": round(min(confidences), 6),
            "maximum": round(max(confidences), 6),
            "mean": round(sum(confidences) / len(confidences), 6),
        }
    return result


def safe_divide(numerator: float, denominator: float) -> float:
    return numerator / denominator if denominator else 0.0
