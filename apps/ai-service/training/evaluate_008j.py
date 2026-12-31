"""Evaluate a frozen model on Prompt 008I development validation only."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from PIL import Image

from app.disease.metadata import load_and_validate_metadata
from app.disease.preprocessing import preprocess_for_torch
from training.config import TrainingConfig
from training.manifest import load_samples
from training.metrics_008j import multi_source_metrics


def evaluate(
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
        str(item["className"]): str(item["cropCode"])
        for item in metadata["classes"]
    }
    if class_names != [str(item["className"]) for item in config.classes]:
        raise ValueError("Model and Prompt 008J class ordering differ")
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
                tensor = preprocess_for_torch(
                    source.convert("RGB"), metadata["input"], "cpu"
                )
            output = model(tensor)
            logits = output[0] if getattr(output, "ndim", 0) == 2 else output
            row = torch.softmax(logits, dim=0).cpu().tolist()
            truth_index = class_names.index(sample.class_name)
            eligible = [
                index
                for index, name in enumerate(class_names)
                if class_crops[name] == sample.crop_code
            ]
            truth.append(truth_index)
            predicted.append(max(range(len(row)), key=row.__getitem__))
            crop_aware.append(max(eligible, key=row.__getitem__))
            probabilities.append(row)
    result = multi_source_metrics(
        truth,
        predicted,
        crop_aware,
        probabilities,
        validation,
        class_names,
        class_crops,
    )
    result["split"] = "validation"
    result["dataset"] = "Prompt 008I DEVELOPMENT validation"
    result["benchmarkInferenceUsed"] = False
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
    result = evaluate(args.model, args.metadata, args.config, args.output)
    print(
        json.dumps(
            {
                "model": result["model"],
                "balancedCropMacroF1": result["balancedCropMacroF1"],
                "balancedFieldCropMacroF1": result[
                    "balancedFieldCropMacroF1"
                ],
                "perCrop": result["perCrop"],
                "fieldPerCrop": result["fieldPerCrop"],
                "perSource": result["perSource"],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
