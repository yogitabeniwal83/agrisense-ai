"""Verify v4 checkpoint/TorchScript equivalence on development validation."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image

from app.disease.metadata import load_and_validate_metadata
from app.disease.preprocessing import preprocess_for_torch
from training.config import TrainingConfig
from training.manifest import load_samples
from training.model_factory import build_model, load_checkpoint


def replay(
    model_path: Path,
    metadata_path: Path,
    checkpoint_path: Path,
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
    samples = load_samples(
        config.samples_manifest,
        config.dataset_root,
        class_crops,
        required_splits={"train", "validation"},
    )
    validation = [sample for sample in samples if sample.split == "validation"]
    checkpoint_model = build_model(
        config.architecture, len(class_names), pretrained=False
    )
    load_checkpoint(checkpoint_model, checkpoint_path, "cpu")
    checkpoint_model.eval()
    scripted = torch.jit.load(str(model_path), map_location="cpu")
    scripted.eval()
    checkpoint_digest = hashlib.sha256()
    scripted_first_digest = hashlib.sha256()
    scripted_second_digest = hashlib.sha256()
    maximum_difference = 0.0
    with torch.inference_mode():
        for sample in validation:
            with Image.open(sample.image_path) as source:
                tensor = preprocess_for_torch(
                    source.convert("RGB"), metadata["input"], "cpu"
                )
            checkpoint_logits = checkpoint_model(tensor).cpu().contiguous()
            first_logits = scripted(tensor).cpu().contiguous()
            second_logits = scripted(tensor).cpu().contiguous()
            maximum_difference = max(
                maximum_difference,
                float((checkpoint_logits - first_logits).abs().max()),
                float((first_logits - second_logits).abs().max()),
            )
            checkpoint_digest.update(checkpoint_logits.numpy().tobytes())
            scripted_first_digest.update(first_logits.numpy().tobytes())
            scripted_second_digest.update(second_logits.numpy().tobytes())
    result = {
        "schemaVersion": 1,
        "dataset": "Prompt 008I DEVELOPMENT validation only",
        "sampleCount": len(validation),
        "modelName": metadata["modelName"],
        "modelVersion": metadata["modelVersion"],
        "productionApproved": metadata["productionApproved"],
        "checkpointOutputSha256": checkpoint_digest.hexdigest(),
        "torchscriptFirstReplaySha256": scripted_first_digest.hexdigest(),
        "torchscriptSecondReplaySha256": scripted_second_digest.hexdigest(),
        "maximumAbsoluteLogitDifference": maximum_difference,
        "checkpointMatchesTorchscript": maximum_difference <= 1e-6,
        "repeatedTorchscriptDeterministic": (
            scripted_first_digest.hexdigest() == scripted_second_digest.hexdigest()
        ),
        "benchmarkInferenceUsed": False,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    if not result["checkpointMatchesTorchscript"]:
        raise ValueError("V4 checkpoint and TorchScript outputs diverged")
    if not result["repeatedTorchscriptDeterministic"]:
        raise ValueError("V4 TorchScript replay was not deterministic")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--metadata", type=Path, required=True)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    print(
        json.dumps(
            replay(
                args.model,
                args.metadata,
                args.checkpoint,
                args.config,
                args.output,
            ),
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
