"""Prepare the frozen Prompt 008J development-only training contract."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

from training.manifest import Sample, load_samples


EXPECTED_MANIFEST_SHA256 = (
    "151b0a1ec7066f3f33bd7eda37e4f4cc987ab61830de222ac685da628059ff71"
)
CLASS_ORDER = [
    "Tomato___healthy",
    "Tomato___Early_blight",
    "Tomato___Late_blight",
    "Potato___healthy",
    "Potato___Early_blight",
    "Potato___Late_blight",
]
CLASS_CROPS = {
    name: "TOMATO" if name.startswith("Tomato") else "POTATO"
    for name in CLASS_ORDER
}
SOURCE_NAMES = (
    "plantvillage",
    "existing-tomato-field",
    "new-tomato-field",
    "existing-potato-field",
    "new-potato-field",
)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def source_for(relative_path: str) -> str:
    normalized = relative_path.replace("\\", "/")
    if normalized.startswith("plantvillage-hf-9e975998/"):
        return "plantvillage"
    if "field-development/tomato-bangladesh-mendeley-v2/" in normalized:
        return "existing-tomato-field"
    if "field-development/irish-potato-zenodo" in normalized:
        return "existing-potato-field"
    if "prompt-008i/tomato-leaf-fruit-bangladesh-mendeley-v1/" in normalized:
        return "new-tomato-field"
    if "prompt-008i/potato-bangladesh-mendeley-v1/" in normalized:
        return "new-potato-field"
    raise ValueError(f"Unreviewed Prompt 008J source: {relative_path}")


def hierarchical_sampling_weights(
    samples: list[Sample],
) -> tuple[list[float], dict[str, Any]]:
    """Balance crop, then source in crop, then available classes in source."""

    crop_sources: dict[str, set[str]] = defaultdict(set)
    source_classes: dict[tuple[str, str], set[str]] = defaultdict(set)
    stratum_counts: Counter[tuple[str, str, str]] = Counter()
    for sample in samples:
        source = source_for(sample.relative_path)
        crop_sources[sample.crop_code].add(source)
        source_classes[(sample.crop_code, source)].add(sample.class_name)
        stratum_counts[(sample.crop_code, source, sample.class_name)] += 1
    crops = sorted(crop_sources)
    if crops != ["POTATO", "TOMATO"]:
        raise ValueError("Prompt 008J requires both frozen crops")

    weights: list[float] = []
    formula_rows: list[dict[str, Any]] = []
    for sample in samples:
        source = source_for(sample.relative_path)
        stratum = (sample.crop_code, source, sample.class_name)
        probability_mass = (
            1.0
            / len(crops)
            / len(crop_sources[sample.crop_code])
            / len(source_classes[(sample.crop_code, source)])
        )
        weights.append(probability_mass / stratum_counts[stratum])
    for crop, source, class_name in sorted(stratum_counts):
        count = stratum_counts[(crop, source, class_name)]
        probability_mass = (
            1.0
            / len(crops)
            / len(crop_sources[crop])
            / len(source_classes[(crop, source)])
        )
        formula_rows.append(
            {
                "cropCode": crop,
                "source": source,
                "className": class_name,
                "sampleCount": count,
                "stratumProbabilityMass": round(probability_mass, 12),
                "perSampleWeight": round(probability_mass / count, 12),
            }
        )
    return weights, {
        "formula": (
            "1 / crop_count / sources_in_crop / available_classes_in_source "
            "/ samples_in_crop_source_class"
        ),
        "cropCount": len(crops),
        "sourcesPerCrop": {
            crop: sorted(sources) for crop, sources in sorted(crop_sources.items())
        },
        "classesPerCropSource": {
            f"{crop}:{source}": sorted(classes)
            for (crop, source), classes in sorted(source_classes.items())
        },
        "strata": formula_rows,
    }


def prepare(
    frozen_manifest: Path,
    datasets_root: Path,
    output: Path,
    seed: int,
) -> dict[str, Any]:
    actual = sha256_file(frozen_manifest)
    if actual != EXPECTED_MANIFEST_SHA256:
        raise ValueError("PROMPT_008I_DEVELOPMENT_MANIFEST_CHANGED")
    payload = json.loads(frozen_manifest.read_text(encoding="utf-8"))
    included = [
        item for item in payload["samples"] if item["inclusionState"] == "INCLUDED"
    ]
    if len(included) != 9710:
        raise ValueError("PROMPT_008I_MEMBERSHIP_CHANGED")
    if Counter(item["split"] for item in included) != {
        "train": 7757,
        "validation": 1953,
    }:
        raise ValueError("PROMPT_008I_SPLIT_CHANGED")
    if set(item["className"] for item in included) != set(CLASS_ORDER):
        raise ValueError("PROMPT_008I_CLASS_SCOPE_CHANGED")

    output.mkdir(parents=True, exist_ok=True)
    samples_path = output / "samples.csv"
    rows = [
        {
            "relative_path": item["relativePath"],
            "class_name": item["className"],
            "crop_code": item["cropCode"],
            "split": item["split"],
            "group_id": item["duplicateGroup"],
        }
        for item in included
    ]
    rows.sort(
        key=lambda item: (
            item["split"],
            item["crop_code"],
            item["class_name"],
            item["relative_path"],
        )
    )
    with samples_path.open("w", encoding="utf-8", newline="") as target:
        writer = csv.DictWriter(target, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

    samples = load_samples(
        samples_path,
        datasets_root,
        CLASS_CROPS,
        required_splits={"train", "validation"},
    )
    train = [sample for sample in samples if sample.split == "train"]
    weights, sampling = hierarchical_sampling_weights(train)
    counts = Counter(
        (
            sample.split,
            sample.crop_code,
            sample.class_name,
            source_for(sample.relative_path),
        )
        for sample in samples
    )
    distribution = {
        "manifestSha256": actual,
        "classOrder": CLASS_ORDER,
        "total": len(samples),
        "train": len(train),
        "validation": len(samples) - len(train),
        "counts": [
            {
                "split": key[0],
                "cropCode": key[1],
                "className": key[2],
                "source": key[3],
                "count": count,
            }
            for key, count in sorted(counts.items())
        ],
    }
    sampling_policy = {
        "schemaVersion": 1,
        "declaredBeforeTraining": True,
        "seed": seed,
        "strategy": "hierarchical-crop-source-available-class-balanced",
        "replacement": True,
        "effectiveSamplesPerEpoch": len(train),
        "sourceShareLimit": (
            "each source receives at most one equal source share within its crop"
        ),
        "missingCombinationPolicy": (
            "only observed source/class strata receive weight; no examples fabricated"
        ),
        "weighting": sampling,
        "weightRange": {
            "minimum": min(weights),
            "maximum": max(weights),
            "maximumToMinimumRatio": round(max(weights) / min(weights), 6),
        },
        "datasetManifestSha256": actual,
        "samplesCsvSha256": sha256_file(samples_path),
    }
    distribution_path = output / "training-distribution.json"
    sampling_path = output / "sampling-policy.json"
    distribution_path.write_text(
        json.dumps(distribution, indent=2) + "\n", encoding="utf-8"
    )
    sampling_path.write_text(
        json.dumps(sampling_policy, indent=2) + "\n", encoding="utf-8"
    )
    return {
        "manifestSha256": actual,
        "samplesCsvSha256": sha256_file(samples_path),
        "distributionSha256": sha256_file(distribution_path),
        "samplingPolicySha256": sha256_file(sampling_path),
        "total": len(samples),
        "train": len(train),
        "validation": len(samples) - len(train),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--frozen-manifest", type=Path, required=True)
    parser.add_argument("--datasets-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=20261102)
    args = parser.parse_args()
    print(
        json.dumps(
            prepare(
                args.frozen_manifest,
                args.datasets_root,
                args.output,
                args.seed,
            ),
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
