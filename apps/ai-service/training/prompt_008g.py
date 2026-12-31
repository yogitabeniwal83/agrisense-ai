"""Prepare Prompt 008G development data without accessing benchmark predictions."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from training.field_development import (
    ImageRecord,
    cross_overlap,
    duplicate_groups,
    inspect_image,
    load_reference_records,
    split_field_groups,
)


CLASS_FOLDERS = {
    "healthy": "Tomato___healthy",
    "early": "Tomato___Early_blight",
    "late": "Tomato___Late_blight",
}


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_official_records(source_root: Path, datasets_root: Path) -> tuple[list[ImageRecord], list[str]]:
    planned: list[tuple[Path, str, str]] = []
    corrupt: list[str] = []
    for folder, class_name in CLASS_FOLDERS.items():
        metadata = json.loads((source_root / f"{folder}-files.json").read_text(encoding="utf-8"))
        for item in metadata:
            path = source_root / "official" / folder / item["filename"]
            expected = item["content_details"]["sha256_hash"]
            if not path.is_file() or sha256_file(path) != expected:
                raise ValueError(f"OFFICIAL_DISTRIBUTION_CHECKSUM_MISMATCH:{item['id']}")
            planned.append((path, class_name, folder))

    def inspect(item: tuple[Path, str, str]) -> ImageRecord | None:
        path, class_name, _folder = item
        try:
            return inspect_image(
                path,
                path.relative_to(datasets_root).as_posix(),
                class_name,
                "mendeley-jttrv2w27r-v2",
            )
        except (OSError, ValueError):
            corrupt.append(path.relative_to(datasets_root).as_posix())
            return None

    with ThreadPoolExecutor(max_workers=8) as executor:
        records = [record for record in executor.map(inspect, planned) if record is not None]
    return records, sorted(corrupt)


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def prepare(args: argparse.Namespace) -> dict[str, Any]:
    datasets_root = args.datasets_root.resolve()
    records, corrupt = load_official_records(args.source_root.resolve(), datasets_root)
    union, exact_links, near_pairs = duplicate_groups(records, args.near_distance)

    benchmark_refs: list[ImageRecord] = []
    development_refs: list[ImageRecord] = []
    reference_corrupt: list[str] = []
    for root, source, target in [
        (args.tomato_benchmark, "prompt-008f-benchmark", benchmark_refs),
        (args.potato_benchmark, "prompt-008d-benchmark", benchmark_refs),
        (args.plantvillage, "plantvillage", development_refs),
        (args.potato_development, "prompt-008e-potato", development_refs),
        (args.other_tomato_development, "prior-tomato-development", development_refs),
    ]:
        loaded, failed = load_reference_records(root.resolve(), source)
        target.extend(loaded)
        reference_corrupt.extend(failed)

    benchmark_excluded, benchmark_exact, benchmark_near = cross_overlap(
        records, benchmark_refs, args.near_distance
    )
    development_excluded, development_exact, development_near = cross_overlap(
        records, development_refs, args.near_distance
    )
    excluded = benchmark_excluded | development_excluded
    assignments, conflicts = split_field_groups(records, union, excluded, args.seed)

    source_manifest = {
        "schemaVersion": 1,
        "dataset": "Tomato Leaf Disease Classification Dataset",
        "version": "2",
        "doi": "10.17632/jttrv2w27r.2",
        "seed": args.seed,
        "nearDuplicateDistance": args.near_distance,
        "samples": [
            {
                "sampleId": f"tomato-bd-v2-{record.sha256[:12]}-{hashlib.sha256(record.relative_path.encode()).hexdigest()[:8]}",
                "relativePath": record.relative_path,
                "className": record.class_name,
                "cropCode": "TOMATO",
                "sha256": record.sha256,
                "differenceHash": f"{record.dhash:016x}",
                "width": record.width,
                "height": record.height,
                "format": record.image_format,
                "eligible": index in assignments,
                "split": assignments.get(index),
                "groupId": f"tomato-bd:{union.find(index)}",
            }
            for index, record in enumerate(records)
        ],
    }
    args.output.mkdir(parents=True, exist_ok=True)
    manifest_path = args.output / "field-development-manifest.json"
    write_json(manifest_path, source_manifest)
    manifest_sha = sha256_file(manifest_path)
    (args.output / "field-development-manifest.json.sha256").write_text(
        f"{manifest_sha}  {manifest_path.name}\n", encoding="utf-8"
    )

    with args.existing_samples.open("r", encoding="utf-8", newline="") as source:
        rows = list(csv.DictReader(source))
    for index, record in enumerate(records):
        if index not in assignments:
            continue
        rows.append(
            {
                "relative_path": record.relative_path,
                "class_name": record.class_name,
                "crop_code": "TOMATO",
                "split": assignments[index],
                "group_id": f"tomato-bd:{union.find(index)}",
            }
        )
    rows.sort(key=lambda row: (row["split"], row["class_name"], row["relative_path"]))
    with (args.output / "samples.csv").open("w", encoding="utf-8", newline="") as target:
        writer = csv.DictWriter(target, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

    eligible = [sample for sample in source_manifest["samples"] if sample["eligible"]]
    audit = {
        "downloadedImages": len(records) + len(corrupt),
        "readableImages": len(records),
        "eligibleImages": len(eligible),
        "perClassDownloaded": dict(sorted(Counter(r.class_name for r in records).items())),
        "perClassEligible": dict(sorted(Counter(s["className"] for s in eligible).items())),
        "splitCounts": dict(sorted(Counter(s["split"] for s in eligible).items())),
        "splitPerClass": {
            split: dict(sorted(Counter(s["className"] for s in eligible if s["split"] == split).items()))
            for split in ("train", "validation")
        },
        "formats": dict(sorted(Counter(r.image_format for r in records).items())),
        "dimensions": dict(sorted(Counter(f"{r.width}x{r.height}" for r in records).items())),
        "corruptImages": corrupt,
        "exactDuplicateLinks": exact_links,
        "nearDuplicatePairs": near_pairs,
        "crossClassConflicts": conflicts,
        "benchmarkExactOverlaps": benchmark_exact,
        "benchmarkNearOverlaps": benchmark_near,
        "developmentExactOverlaps": development_exact,
        "developmentNearOverlaps": development_near,
        "referenceCorruptImages": reference_corrupt,
        "manifestSha256": manifest_sha,
        "benchmarkImagesNeverCopied": True,
    }
    write_json(args.output / "dataset-audit.json", audit)
    return audit


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--datasets-root", type=Path, required=True)
    parser.add_argument("--source-root", type=Path, required=True)
    parser.add_argument("--tomato-benchmark", type=Path, required=True)
    parser.add_argument("--potato-benchmark", type=Path, required=True)
    parser.add_argument("--plantvillage", type=Path, required=True)
    parser.add_argument("--potato-development", type=Path, required=True)
    parser.add_argument("--other-tomato-development", type=Path, required=True)
    parser.add_argument("--existing-samples", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=20261030)
    parser.add_argument("--near-distance", type=int, default=4)
    args = parser.parse_args()
    print(json.dumps(prepare(args), indent=2))


if __name__ == "__main__":
    main()
