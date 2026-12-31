import argparse
import json
from pathlib import Path

from training.config import TrainingConfig
from training.dataset import build_dataset
from training.manifest import load_provenance, load_samples
from training.metrics import classification_metrics
from training.model_factory import build_model, load_checkpoint, resolve_device
from training.transforms import build_transforms


def evaluate(config_path: Path, checkpoint_path: Path, output_path: Path) -> dict[str, object]:
    import torch

    config = TrainingConfig.load(config_path)
    provenance = load_provenance(config.provenance_manifest)
    class_names = [str(item["className"]) for item in config.classes]
    class_to_index = {name: index for index, name in enumerate(class_names)}
    class_crops = {str(item["className"]): str(item["cropCode"]) for item in config.classes}
    samples = load_samples(config.samples_manifest, config.dataset_root, class_crops)
    test_samples = [sample for sample in samples if sample.split == "test"]
    _, transform = build_transforms(config)
    dataset = build_dataset(test_samples, class_to_index, transform)
    loader = torch.utils.data.DataLoader(
        dataset, batch_size=config.batch_size, shuffle=False, num_workers=config.num_workers
    )
    device = resolve_device(config.device)
    model = build_model(config.architecture, len(class_names), pretrained=False).to(device)
    checkpoint = load_checkpoint(model, checkpoint_path, device)
    if checkpoint.get("classNames") != class_names:
        raise ValueError("Checkpoint class order does not match training configuration")
    model.eval()
    truth: list[int] = []
    predicted: list[int] = []
    probabilities: list[list[float]] = []
    misclassified: list[dict[str, object]] = []
    with torch.inference_mode():
        for images, labels, paths in loader:
            batch_probabilities = torch.softmax(model(images.to(device)), dim=1).cpu()
            batch_predictions = batch_probabilities.argmax(dim=1)
            truth.extend(labels.tolist())
            predicted.extend(batch_predictions.tolist())
            probabilities.extend(batch_probabilities.tolist())
            for path, actual, predicted_index, row in zip(
                paths, labels.tolist(), batch_predictions.tolist(), batch_probabilities.tolist()
            ):
                if actual != predicted_index:
                    misclassified.append(
                        {
                            "relativePath": path,
                            "actualClass": class_names[actual],
                            "predictedClass": class_names[predicted_index],
                            "confidence": round(max(row), 6),
                        }
                    )
    result = classification_metrics(truth, predicted, class_names, probabilities)
    result["dataset"] = {"name": provenance.name, "version": provenance.version}
    result["split"] = "test"
    result["checkpoint"] = {
        "epoch": checkpoint.get("epoch"),
        "validationMacroF1": checkpoint.get("validationMacroF1"),
    }
    result["misclassified"] = misclassified
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Evaluate a disease model on the held-out test set"
    )
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = evaluate(args.config, args.checkpoint, args.output)
    print(json.dumps({"accuracy": result["accuracy"], "macroF1": result["macroF1"]}))


if __name__ == "__main__":
    main()
