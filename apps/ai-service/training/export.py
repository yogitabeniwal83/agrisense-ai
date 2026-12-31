import argparse
import hashlib
import json
import shutil
from datetime import UTC, datetime
from pathlib import Path

from app.disease.metadata import (
    ARTIFACT_FORMAT,
    METADATA_SCHEMA_VERSION,
    OUTPUT_CONTRACT,
    sha256_file,
    validate_metadata,
)
from training.config import TrainingConfig
from training.manifest import load_provenance
from training.model_factory import build_model, load_checkpoint, resolve_device


def export_model(
    config_path: Path,
    checkpoint_path: Path,
    metrics_path: Path,
    gate_path: Path,
    output_dir: Path,
    model_name: str,
    model_version: str,
    *,
    production_approved: bool = True,
    prediction_policy: str = "global-crop-match",
) -> tuple[Path, Path]:
    import torch

    config = TrainingConfig.load(config_path)
    provenance = load_provenance(config.provenance_manifest)
    metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
    gate = json.loads(gate_path.read_text(encoding="utf-8"))
    if production_approved and (
        gate.get("passed") is not True or gate.get("criteriaReviewed") is not True
    ):
        raise ValueError("MODEL NOT APPROVED FOR PRODUCTION")
    if prediction_policy not in {"global-crop-match", "crop-masked"}:
        raise ValueError("Unsupported prediction policy")
    class_names = [str(item["className"]) for item in config.classes]
    device = resolve_device(config.device)
    model = build_model(config.architecture, len(class_names), pretrained=False).to(device)
    checkpoint = load_checkpoint(model, checkpoint_path, device)
    if checkpoint.get("classNames") != class_names:
        raise ValueError("Checkpoint class order does not match training configuration")
    model.eval()
    output_dir.mkdir(parents=True, exist_ok=True)
    artifact_path = output_dir / "model.pt"
    metadata_path = output_dir / "metadata.json"
    evaluation_path = output_dir / "evaluation.json"
    acceptance_path = output_dir / "acceptance.json"
    shutil.copyfile(metrics_path, evaluation_path)
    shutil.copyfile(gate_path, acceptance_path)
    scripted = torch.jit.script(model.cpu())
    scripted.save(str(artifact_path))
    metadata = {
        "schemaVersion": METADATA_SCHEMA_VERSION,
        "modelName": model_name,
        "modelVersion": model_version,
        "architecture": config.architecture,
        "predictionPolicy": prediction_policy,
        "createdAt": datetime.now(UTC).isoformat(),
        "input": {
            "width": config.image_width,
            "height": config.image_height,
            "colorMode": "RGB",
            "resizeMode": config.resize_mode,
            "mean": config.mean,
            "std": config.std,
        },
        "classes": config.classes,
        "dataset": {
            "name": provenance.name,
            "version": provenance.version,
            "source": provenance.source,
            "sourceRepository": provenance.source_repository,
            "license": provenance.license,
            "licenseUrl": provenance.license_url,
            "reviewStatus": provenance.review_status,
            "provenanceReviewed": provenance.provenance_reviewed,
            "licenseReviewed": provenance.license_reviewed,
            "manifestSha256": combined_sha256(
                [config.provenance_manifest, config.samples_manifest]
            ),
        },
        "training": {
            "configSha256": sha256_file(config.source_path),
            "checkpointSha256": sha256_file(checkpoint_path),
            "checkpointEpoch": checkpoint.get("epoch"),
            "validationMacroF1": checkpoint.get("validationMacroF1"),
        },
        "evaluation": {
            "file": evaluation_path.name,
            "metricsSha256": sha256_file(evaluation_path),
            "testSampleCount": metrics.get("sampleCount"),
            "macroF1": metrics.get("macroF1"),
        },
        "artifact": {
            "format": ARTIFACT_FORMAT,
            "outputContract": OUTPUT_CONTRACT,
            "sha256": sha256_file(artifact_path),
        },
        "productionApproved": production_approved,
        "acceptance": {
            "file": acceptance_path.name,
            "sha256": sha256_file(acceptance_path),
        },
        "acceptanceGate": gate,
    }
    validate_metadata(
        metadata,
        artifact_path,
        require_production_approval=production_approved,
    )
    metadata_path.write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    return artifact_path, metadata_path


def combined_sha256(paths: list[Path]) -> str:
    digest = hashlib.sha256()
    for path in paths:
        digest.update(path.name.encode("utf-8"))
        digest.update(path.read_bytes())
    return digest.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description="Export an approved TorchScript disease model")
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--metrics", type=Path, required=True)
    parser.add_argument("--gate", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--model-name", required=True)
    parser.add_argument("--model-version", required=True)
    parser.add_argument(
        "--candidate",
        action="store_true",
        help="Export an unapproved candidate for explicit development evaluation",
    )
    parser.add_argument(
        "--prediction-policy",
        choices=("global-crop-match", "crop-masked"),
        default="global-crop-match",
    )
    args = parser.parse_args()
    artifact, metadata = export_model(
        args.config,
        args.checkpoint,
        args.metrics,
        args.gate,
        args.output_dir,
        args.model_name,
        args.model_version,
        production_approved=not args.candidate,
        prediction_policy=args.prediction_policy,
    )
    print(f"TorchScript artifact: {artifact}")
    print(f"Validated metadata: {metadata}")


if __name__ == "__main__":
    main()
