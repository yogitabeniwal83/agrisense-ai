"""Train Prompt 008J candidates with frozen hierarchical sampling."""

from __future__ import annotations

import argparse
import hashlib
import json
import platform
import random
import time
from pathlib import Path
from typing import Any

from training.config import TrainingConfig
from training.dataset import build_dataset
from training.manifest import distribution_report, load_provenance, load_samples
from training.metrics_008j import multi_source_metrics
from training.model_factory import build_model, resolve_device
from training.prompt_008j import hierarchical_sampling_weights
from training.transforms import build_transforms


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def seed_everything(seed: int) -> None:
    import torch

    random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)
    torch.use_deterministic_algorithms(True, warn_only=True)


def evaluate_loader(
    model: Any,
    loader: Any,
    device: str,
    sample_lookup: dict[str, Any],
    class_names: list[str],
    class_crops: dict[str, str],
) -> dict[str, Any]:
    import torch

    model.eval()
    truth: list[int] = []
    predicted: list[int] = []
    crop_aware: list[int] = []
    probabilities: list[list[float]] = []
    samples = []
    with torch.inference_mode():
        for images, labels, paths in loader:
            batch_probabilities = torch.softmax(model(images.to(device)), dim=1).cpu()
            rows = batch_probabilities.tolist()
            batch_truth = labels.tolist()
            truth.extend(batch_truth)
            predicted.extend(batch_probabilities.argmax(dim=1).tolist())
            probabilities.extend(rows)
            for truth_index, row, relative_path in zip(batch_truth, rows, paths):
                crop = class_crops[class_names[truth_index]]
                eligible = [
                    index
                    for index, name in enumerate(class_names)
                    if class_crops[name] == crop
                ]
                crop_aware.append(max(eligible, key=row.__getitem__))
                samples.append(sample_lookup[str(relative_path)])
    return multi_source_metrics(
        truth,
        predicted,
        crop_aware,
        probabilities,
        samples,
        class_names,
        class_crops,
    )


def train(config_path: Path) -> Path:
    import torch

    started_at = time.perf_counter()
    raw_config = json.loads(config_path.read_text(encoding="utf-8"))
    expected_strategy = "hierarchical-crop-source-available-class-balanced"
    if raw_config.get("samplingStrategy") != expected_strategy:
        raise ValueError("Prompt 008J hierarchical sampling contract changed")
    if raw_config.get("selectionMetric") != "balancedFieldCropMacroF1":
        raise ValueError("Prompt 008J selection metric changed")
    sampling_path = (config_path.parent / raw_config["samplingPolicy"]).resolve()
    augmentation_path = (config_path.parent / raw_config["augmentationPolicy"]).resolve()
    sampling_policy = json.loads(sampling_path.read_text(encoding="utf-8"))
    if sampling_policy["strategy"] != expected_strategy:
        raise ValueError("Prompt 008J frozen sampling policy changed")

    config = TrainingConfig.load(config_path)
    provenance = load_provenance(config.provenance_manifest)
    class_names = [str(item["className"]) for item in config.classes]
    class_crops = {
        str(item["className"]): str(item["cropCode"]) for item in config.classes
    }
    samples = load_samples(
        config.samples_manifest,
        config.dataset_root,
        class_crops,
        required_splits={"train", "validation"},
    )
    train_samples = [sample for sample in samples if sample.split == "train"]
    validation_samples = [sample for sample in samples if sample.split == "validation"]
    class_to_index = {name: index for index, name in enumerate(class_names)}
    seed_everything(config.seed)
    device = resolve_device(config.device)
    train_transform, evaluation_transform = build_transforms(config)
    train_dataset = build_dataset(train_samples, class_to_index, train_transform)
    validation_dataset = build_dataset(
        validation_samples, class_to_index, evaluation_transform
    )
    weights, weighting = hierarchical_sampling_weights(train_samples)
    generator = torch.Generator().manual_seed(config.seed)
    sampler = torch.utils.data.WeightedRandomSampler(
        weights,
        num_samples=int(sampling_policy["effectiveSamplesPerEpoch"]),
        replacement=bool(sampling_policy["replacement"]),
        generator=generator,
    )
    train_loader = torch.utils.data.DataLoader(
        train_dataset,
        batch_size=config.batch_size,
        sampler=sampler,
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
    criterion = torch.nn.CrossEntropyLoss()
    optimizer = torch.optim.AdamW(
        model.parameters(), lr=config.learning_rate, weight_decay=config.weight_decay
    )
    config.output_dir.mkdir(parents=True, exist_ok=True)
    report = distribution_report(samples)
    report["imbalanceHandling"] = {
        "strategy": expected_strategy,
        "loss": "unweighted cross-entropy",
        "weighting": weighting,
    }
    (config.output_dir / "class-distribution.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8"
    )

    best_score = -1.0
    best_epoch = 0
    stale_epochs = 0
    checkpoint_path = config.output_dir / "best-validation-checkpoint.pt"
    history: list[dict[str, object]] = []
    lookup = {sample.relative_path: sample for sample in validation_samples}
    for epoch in range(1, config.epochs + 1):
        model.train()
        total_loss = 0.0
        for images, labels, _paths in train_loader:
            images, labels = images.to(device), labels.to(device)
            optimizer.zero_grad(set_to_none=True)
            loss = criterion(model(images), labels)
            loss.backward()
            optimizer.step()
            total_loss += float(loss.detach().cpu()) * labels.size(0)
        validation = evaluate_loader(
            model,
            validation_loader,
            device,
            lookup,
            class_names,
            class_crops,
        )
        epoch_result = {
            "epoch": epoch,
            "trainingLoss": round(total_loss / len(train_dataset), 6),
            "validation": validation,
        }
        history.append(epoch_result)
        (config.output_dir / "training-history.json").write_text(
            json.dumps(history, indent=2) + "\n", encoding="utf-8"
        )
        score = float(validation["balancedFieldCropMacroF1"])
        if score > best_score:
            best_score = score
            best_epoch = epoch
            stale_epochs = 0
            torch.save(
                {
                    "modelState": model.state_dict(),
                    "architecture": config.architecture,
                    "classNames": class_names,
                    "epoch": epoch,
                    "validationMacroF1": validation["overall"]["cropAware"][
                        "macroF1"
                    ],
                    "balancedCropMacroF1": validation["balancedCropMacroF1"],
                    "balancedFieldCropMacroF1": score,
                    "datasetName": provenance.name,
                    "datasetVersion": provenance.version,
                },
                checkpoint_path,
            )
        else:
            stale_epochs += 1
            if stale_epochs >= config.early_stopping_patience:
                break
    summary = {
        "architecture": config.architecture,
        "pretrainedSource": "torchvision DEFAULT ImageNet weights",
        "seed": config.seed,
        "epochsAttempted": config.epochs,
        "epochsCompleted": len(history),
        "batchSize": config.batch_size,
        "learningRate": config.learning_rate,
        "weightDecay": config.weight_decay,
        "optimizer": "AdamW",
        "loss": "unweighted cross-entropy",
        "samplingStrategy": expected_strategy,
        "samplingPolicySha256": sha256_file(sampling_path),
        "augmentationPolicySha256": sha256_file(augmentation_path),
        "device": device,
        "cudaAvailable": torch.cuda.is_available(),
        "platform": platform.platform(),
        "durationSeconds": round(time.perf_counter() - started_at, 3),
        "bestEpoch": best_epoch,
        "bestBalancedFieldCropMacroF1": round(best_score, 6),
        "selectionMetric": "balancedFieldCropMacroF1",
        "checkpoint": str(checkpoint_path.resolve()),
        "heldOutBenchmarksEvaluated": False,
    }
    (config.output_dir / "training-summary.json").write_text(
        json.dumps(summary, indent=2) + "\n", encoding="utf-8"
    )
    return checkpoint_path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, required=True)
    args = parser.parse_args()
    print(f"Best validation checkpoint: {train(args.config)}")


if __name__ == "__main__":
    main()
