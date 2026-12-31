import argparse
import json
import platform
import random
import time
from collections import Counter
from pathlib import Path
from typing import Any

from training.config import TrainingConfig
from training.dataset import build_dataset
from training.manifest import distribution_report, load_provenance, load_samples
from training.metrics import classification_metrics
from training.model_factory import build_model, resolve_device
from training.transforms import build_transforms


def seed_everything(seed: int) -> None:
    import torch

    random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)
    torch.use_deterministic_algorithms(True, warn_only=True)


def train(config_path: Path) -> Path:
    import torch

    started_at = time.perf_counter()
    config = TrainingConfig.load(config_path)
    provenance = load_provenance(config.provenance_manifest)
    class_names = [str(item["className"]) for item in config.classes]
    class_crops = {str(item["className"]): str(item["cropCode"]) for item in config.classes}
    samples = load_samples(
        config.samples_manifest,
        config.dataset_root,
        class_crops,
        required_splits={"train", "validation"},
    )
    report = distribution_report(samples)
    config.output_dir.mkdir(parents=True, exist_ok=True)
    train_samples = [sample for sample in samples if sample.split == "train"]
    validation_samples = [sample for sample in samples if sample.split == "validation"]
    class_to_index = {name: index for index, name in enumerate(class_names)}
    seed_everything(config.seed)
    device = resolve_device(config.device)
    train_transform, evaluation_transform = build_transforms(config)
    train_dataset = build_dataset(train_samples, class_to_index, train_transform)
    validation_dataset = build_dataset(validation_samples, class_to_index, evaluation_transform)
    generator = torch.Generator().manual_seed(config.seed)
    train_loader = torch.utils.data.DataLoader(
        train_dataset,
        batch_size=config.batch_size,
        shuffle=True,
        generator=generator,
        num_workers=config.num_workers,
    )
    validation_loader = torch.utils.data.DataLoader(
        validation_dataset,
        batch_size=config.batch_size,
        shuffle=False,
        num_workers=config.num_workers,
    )
    model = build_model(
        config.architecture, len(class_names), config.pretrained_weights
    ).to(device)
    class_weights = imbalance_weights(
        train_samples, class_to_index, config.imbalance_ratio_threshold
    )
    training_counts = Counter(sample.class_name for sample in train_samples)
    ratio = max(training_counts.values()) / min(training_counts.values())
    report["imbalanceHandling"] = {
        "trainingMaxToMinRatio": round(ratio, 6),
        "configuredThreshold": config.imbalance_ratio_threshold,
        "strategy": "weighted-cross-entropy" if class_weights else "none",
        "classWeights": class_weights,
    }
    (config.output_dir / "class-distribution.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8"
    )
    criterion = torch.nn.CrossEntropyLoss(
        weight=torch.tensor(class_weights, dtype=torch.float32, device=device)
        if class_weights
        else None
    )
    optimizer = torch.optim.AdamW(
        model.parameters(), lr=config.learning_rate, weight_decay=config.weight_decay
    )
    best_macro_f1 = -1.0
    stale_epochs = 0
    checkpoint_path = config.output_dir / "best-validation-checkpoint.pt"
    history: list[dict[str, object]] = []
    for epoch in range(1, config.epochs + 1):
        model.train()
        total_loss = 0.0
        for images, labels, _ in train_loader:
            images, labels = images.to(device), labels.to(device)
            optimizer.zero_grad(set_to_none=True)
            loss = criterion(model(images), labels)
            loss.backward()
            optimizer.step()
            total_loss += float(loss.detach().cpu()) * labels.size(0)
        validation = evaluate_loader(
            model, validation_loader, device, class_names, class_crops
        )
        epoch_result = {
            "epoch": epoch,
            "trainingLoss": round(total_loss / len(train_dataset), 6),
            "validation": validation,
        }
        history.append(epoch_result)
        macro_f1 = float(validation["cropAware"]["macroF1"])
        if macro_f1 > best_macro_f1:
            best_macro_f1 = macro_f1
            stale_epochs = 0
            torch.save(
                {
                    "modelState": model.state_dict(),
                    "architecture": config.architecture,
                    "classNames": class_names,
                    "epoch": epoch,
                    "validationMacroF1": macro_f1,
                    "datasetName": provenance.name,
                    "datasetVersion": provenance.version,
                },
                checkpoint_path,
            )
        else:
            stale_epochs += 1
            if stale_epochs >= config.early_stopping_patience:
                break
    (config.output_dir / "training-history.json").write_text(
        json.dumps(history, indent=2) + "\n", encoding="utf-8"
    )
    (config.output_dir / "training-summary.json").write_text(
        json.dumps(
            {
                "architecture": config.architecture,
                "seed": config.seed,
                "epochsAttempted": config.epochs,
                "epochsCompleted": len(history),
                "batchSize": config.batch_size,
                "learningRate": config.learning_rate,
                "weightDecay": config.weight_decay,
                "optimizer": "AdamW",
                "device": device,
                "cudaAvailable": torch.cuda.is_available(),
                "platform": platform.platform(),
                "durationSeconds": round(time.perf_counter() - started_at, 3),
                "bestValidationMacroF1": round(best_macro_f1, 6),
                "selectionMetric": "cropAware.macroF1",
                "checkpoint": str(checkpoint_path.resolve()),
                "heldOutTestEvaluated": False,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    return checkpoint_path


def imbalance_weights(
    samples, class_to_index: dict[str, int], ratio_threshold: float
) -> list[float] | None:
    counts = Counter(sample.class_name for sample in samples)
    if not counts or any(counts[name] == 0 for name in class_to_index):
        raise ValueError("Every configured class must have training samples")
    if max(counts.values()) / min(counts.values()) < ratio_threshold:
        return None
    total = sum(counts.values())
    class_count = len(class_to_index)
    return [
        total / (class_count * counts[name])
        for name, _ in sorted(class_to_index.items(), key=lambda item: item[1])
    ]


def evaluate_loader(
    model: Any,
    loader: Any,
    device: str,
    class_names: list[str],
    class_crops: dict[str, str],
):
    import torch

    model.eval()
    truth: list[int] = []
    predicted: list[int] = []
    probabilities: list[list[float]] = []
    crop_aware_predicted: list[int] = []
    with torch.inference_mode():
        for images, labels, _ in loader:
            batch_probabilities = torch.softmax(model(images.to(device)), dim=1).cpu()
            probabilities.extend(batch_probabilities.tolist())
            batch_truth = labels.tolist()
            truth.extend(batch_truth)
            predicted.extend(batch_probabilities.argmax(dim=1).tolist())
            for truth_index, row in zip(batch_truth, batch_probabilities.tolist()):
                crop = class_crops[class_names[truth_index]]
                eligible = [
                    index
                    for index, name in enumerate(class_names)
                    if class_crops[name] == crop
                ]
                crop_aware_predicted.append(max(eligible, key=row.__getitem__))
    metrics = classification_metrics(truth, predicted, class_names, probabilities)
    metrics["cropMismatchCount"] = sum(
        class_crops[class_names[truth_index]] != class_crops[class_names[predicted_index]]
        for truth_index, predicted_index in zip(truth, predicted)
    )
    metrics["cropMismatchRate"] = round(
        metrics["cropMismatchCount"] / len(truth), 6
    )
    metrics["cropAware"] = classification_metrics(
        truth, crop_aware_predicted, class_names, probabilities
    )
    return metrics


def main() -> None:
    parser = argparse.ArgumentParser(description="Train an AgriSense crop-disease classifier")
    parser.add_argument("--config", type=Path, required=True)
    args = parser.parse_args()
    checkpoint = train(args.config)
    print(f"Best validation checkpoint: {checkpoint}")
    print("The held-out test set has not been evaluated by this command.")


if __name__ == "__main__":
    main()
