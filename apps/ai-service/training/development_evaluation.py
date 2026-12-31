"""Evaluate a frozen TorchScript model on the Prompt 008E development validation split."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from PIL import Image

from app.disease.metadata import load_and_validate_metadata
from app.disease.preprocessing import preprocess_for_torch
from training.config import TrainingConfig
from training.manifest import load_samples
from training.metrics import classification_metrics


def evaluate_development(
    model_path: Path,
    metadata_path: Path,
    config_path: Path,
    output_path: Path,
) -> dict[str, object]:
    import torch

    metadata = load_and_validate_metadata(
        metadata_path, model_path, require_production_approval=False
    )
    config = TrainingConfig.load(config_path)
    class_names = [str(item["className"]) for item in metadata["classes"]]
    class_crops = {
        str(item["className"]): str(item["cropCode"]) for item in metadata["classes"]
    }
    if class_names != [str(item["className"]) for item in config.classes]:
        raise ValueError("Model and development class ordering differ")
    samples = load_samples(
        config.samples_manifest,
        config.dataset_root,
        class_crops,
        required_splits={"train", "validation"},
    )
    validation = [sample for sample in samples if sample.split == "validation"]
    model = torch.jit.load(str(model_path), map_location="cpu")
    model.eval()
    truth: list[int] = []
    predicted: list[int] = []
    crop_aware: list[int] = []
    probabilities: list[list[float]] = []
    with torch.inference_mode():
        for sample in validation:
            with Image.open(sample.image_path) as source:
                tensor = preprocess_for_torch(source.convert("RGB"), metadata["input"], "cpu")
            output = model(tensor)
            logits = output[0] if getattr(output, "ndim", 0) == 2 else output
            row = torch.softmax(logits, dim=0).cpu().tolist()
            truth_index = class_names.index(sample.class_name)
            predicted_index = max(range(len(row)), key=row.__getitem__)
            eligible = [
                index
                for index, name in enumerate(class_names)
                if class_crops[name] == sample.crop_code
            ]
            truth.append(truth_index)
            predicted.append(predicted_index)
            crop_aware.append(max(eligible, key=row.__getitem__))
            probabilities.append(row)
    result = classification_metrics(truth, predicted, class_names, probabilities)
    result["cropMismatchCount"] = sum(
        class_crops[class_names[truth_index]] != class_crops[class_names[predicted_index]]
        for truth_index, predicted_index in zip(truth, predicted)
    )
    result["cropMismatchRate"] = round(
        int(result["cropMismatchCount"]) / len(truth), 6
    )
    result["cropAware"] = classification_metrics(
        truth, crop_aware, class_names, probabilities
    )
    result["split"] = "validation"
    result["model"] = {
        "name": metadata["modelName"],
        "version": metadata["modelVersion"],
        "architecture": metadata["architecture"],
        "predictionPolicy": metadata.get("predictionPolicy", "global-crop-match"),
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--metadata", type=Path, required=True)
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = evaluate_development(args.model, args.metadata, args.config, args.output)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
